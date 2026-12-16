// Hợp nhất hoạt động trong ngày từ mọi nguồn (Claude Code, T3 Code, Codex...) thành một bản thống kê theo project.
// - Các khoảng làm việc của cùng một project được gộp (không cộng chồng khi nhiều agent chạy cùng lúc).
// - Khi nhiều project chạy song song, mỗi đoạn thời gian được chia đều cho các project đang hoạt động, nên tổng không vượt thời gian thực.
// - Đoạn thời gian khi máy AFK/khoá màn hình (theo tracker) được tách riêng thành "unattended" thay vì tính vào giờ làm việc.
import { clipIntervals, mergeIntervals, sumMinutes, toVnTime, type AgentActions, type AgentProjectActivity, type Interval } from './agents/common'
import type { ActivityEvent } from './activityTracker'

const SESSION_GAP_MS = 15 * 60 * 1000
const MAX_PROMPTS = 25

export interface DigestSession {
  from: string
  to: string
  minutes: number
}

export interface DigestProject {
  project: string
  name: string
  sources: string[]
  /** Giờ làm việc đã chia đều khi chạy song song và loại phần máy AFK */
  minutes: number
  /** Agent chạy nhưng máy không có người dùng (AFK/khoá màn hình) */
  unattendedMinutes: number
  sessions: DigestSession[]
  promptCount: number
  prompts: string[]
  actions: AgentActions
}

export interface DayDigest {
  date: string
  /** Tổng thời gian có làm việc (hợp của mọi project, không cộng chồng) */
  totalMinutes: number
  unattendedMinutes: number
  /** Thời gian nhiều project cùng hoạt động (đã được chia đều ở trên) */
  parallelMinutes: number
  /** Có dữ liệu AFK từ tracker để loại phần không có người dùng hay không */
  afkAware: boolean
  projects: DigestProject[]
}

interface Source {
  label: string
  projects: AgentProjectActivity[]
}

const inAny = (list: Interval[], t: number) => list.some(([a, b]) => t >= a && t < b)

export function buildDayDigest(date: string, sources: Source[], events: ActivityEvent[] = []): DayDigest {
  const groups = new Map<
    string,
    { name: string; sources: Set<string>; intervals: Interval[]; prompts: string[]; promptCount: number; actions: AgentActions }
  >()
  for (const source of sources) {
    for (const p of source.projects) {
      let g = groups.get(p.project)
      if (!g) {
        g = { name: p.name, sources: new Set(), intervals: [], prompts: [], promptCount: 0, actions: { commands: 0, fileChanges: 0, files: [], threads: [] } }
        groups.set(p.project, g)
      }
      g.sources.add(source.label)
      g.intervals.push(...(p.intervals ?? []))
      g.promptCount += p.promptCount
      for (const text of p.prompts) if (!g.prompts.includes(text)) g.prompts.push(text)
      if (p.actions) {
        g.actions.commands += p.actions.commands
        g.actions.fileChanges += p.actions.fileChanges
        g.actions.files = [...new Set([...g.actions.files, ...p.actions.files])]
        g.actions.threads = [...new Set([...g.actions.threads, ...p.actions.threads])]
      }
    }
  }

  const merged = new Map<string, Interval[]>()
  for (const [key, g] of groups) merged.set(key, mergeIntervals(g.intervals))

  // Chia các đoạn thời gian cho các project đang hoạt động
  const active = mergeIntervals(events.filter((e) => !e.afk).map((e) => [e.start, e.end] as Interval))
  const afk = mergeIntervals(events.filter((e) => e.afk).map((e) => [e.start, e.end] as Interval))
  const afkAware = events.length > 0
  const boundaries = [...new Set([...merged.values(), ...active, ...afk].flat(2))].sort((a, b) => a - b)
  const attended = new Map<string, number>()
  const unattended = new Map<string, number>()
  let total = 0
  let totalUnattended = 0
  let parallel = 0
  for (let i = 0; i + 1 < boundaries.length; i++) {
    const [a, b] = [boundaries[i], boundaries[i + 1]]
    const mid = (a + b) / 2
    const who = [...merged].filter(([, list]) => inAny(list, mid)).map(([key]) => key)
    if (who.length === 0) continue
    const minutes = (b - a) / 60000
    const away = afkAware && !inAny(active, mid) && inAny(afk, mid)
    const bucket = away ? unattended : attended
    for (const key of who) bucket.set(key, (bucket.get(key) ?? 0) + minutes / who.length)
    if (away) totalUnattended += minutes
    else {
      total += minutes
      if (who.length > 1) parallel += minutes
    }
  }

  const projects: DigestProject[] = [...groups].map(([key, g]) => ({
    project: key,
    name: g.name,
    sources: [...g.sources],
    minutes: Math.round(attended.get(key) ?? 0),
    unattendedMinutes: Math.round(unattended.get(key) ?? 0),
    sessions: mergeIntervals(merged.get(key) ?? [], SESSION_GAP_MS).map((s) => ({
      from: toVnTime(s[0]),
      to: toVnTime(s[1]),
      minutes: Math.round(sumMinutes(clipIntervals(merged.get(key) ?? [], s[0], s[1]))),
    })),
    promptCount: g.promptCount,
    prompts: g.prompts.slice(0, MAX_PROMPTS),
    actions: g.actions,
  }))
  projects.sort((a, b) => b.minutes + b.unattendedMinutes - (a.minutes + a.unattendedMinutes))

  return {
    date,
    totalMinutes: Math.round(total),
    unattendedMinutes: Math.round(totalUnattended),
    parallelMinutes: Math.round(parallel),
    afkAware,
    projects: projects.filter((p) => p.minutes + p.unattendedMinutes > 0 || p.promptCount > 0),
  }
}
