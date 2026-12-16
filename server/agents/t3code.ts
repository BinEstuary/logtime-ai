// Đọc lịch sử chat của T3 Code từ ~/.t3/userdata/statev2.sqlite (bảng orchestration_v2_*).
// - Prompt thật của người dùng: message role 'user' do createdBy = 'user' (bỏ tin do agent/provider tự sinh).
// - Thời gian làm việc: khoảng [requested_at, completed_at] của từng run + các mốc prompt, không chỉ ước lượng theo khoảng cách prompt.
// - Hành động: số lệnh đã chạy, file đã sửa (turn_items) theo project.
import fs from 'fs'
import os from 'os'
import path from 'path'
import {
  clipIntervals,
  groupPromptsByProject,
  mergeIntervals,
  parseTime,
  sumMinutes,
  type AgentActions,
  type AgentProjectActivity,
  type AgentSourceResult,
  type Interval,
} from './common'

const ID = 't3code'
const LABEL = 'T3 Code'
const DB_DISPLAY = '~/.t3/userdata/statev2.sqlite'
const UNKNOWN_PROJECT = 'Không rõ project'
const DAY_MS = 24 * 60 * 60 * 1000
// Một run dài bất thường (treo, quên đóng) không được tính quá mức này
const MAX_RUN_MS = 90 * 60 * 1000
// Prompt đứng một mình vẫn tính tối thiểu từng này; hai khoảng cách nhau không quá BRIDGE được coi là liền mạch (người dùng đọc kết quả rồi nhắn tiếp)
const MIN_PROMPT_MS = 2 * 60 * 1000
const BRIDGE_MS = 10 * 60 * 1000
const MAX_FILES = 12
const MAX_THREADS = 6

type Row = Record<string, unknown>
type Db = { prepare: (sql: string) => { all: (...params: unknown[]) => unknown[] }; close: () => void }

const dayStart = (date: string) => Date.parse(`${date}T00:00:00+07:00`)

async function openDb(file: string): Promise<{ db: Db; cleanup: () => void }> {
  const { DatabaseSync } = await import('node:sqlite')
  try {
    // T3 dùng WAL nên đọc trực tiếp ở chế độ chỉ-đọc không chặn T3 đang chạy
    return { db: new DatabaseSync(file, { readOnly: true }) as Db, cleanup: () => undefined }
  } catch {
    // Dự phòng: copy ra thư mục tạm (ví dụ thư mục chỉ-đọc, không tạo được file -shm)
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'logtime-t3-'))
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(file + suffix)) fs.copyFileSync(file + suffix, path.join(tmpDir, 'db' + suffix))
    }
    return {
      db: new DatabaseSync(path.join(tmpDir, 'db'), { readOnly: true }) as Db,
      cleanup: () => fs.rmSync(tmpDir, { recursive: true, force: true }),
    }
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

function collect(db: Db, date: string): AgentProjectActivity[] {
  const start = dayStart(date)
  const end = start + DAY_MS
  const startIso = new Date(start).toISOString()
  const endIso = new Date(end).toISOString()

  const projectOfThread = new Map<string, { project: string; title: string }>()
  const threads = db
    .prepare(
      `SELECT t.thread_id, t.title, p.workspace_root
       FROM orchestration_v2_projection_threads t
       LEFT JOIN projection_projects p ON p.project_id = t.project_id`
    )
    .all() as Row[]
  for (const t of threads) {
    projectOfThread.set(str(t.thread_id), { project: str(t.workspace_root) || UNKNOWN_PROJECT, title: str(t.title) })
  }
  const projectOf = (threadId: string) => projectOfThread.get(threadId)?.project ?? UNKNOWN_PROJECT

  const messages = db
    .prepare(
      `SELECT thread_id, created_at, json_extract(payload_json, '$.text') AS text
       FROM orchestration_v2_projection_messages
       WHERE role = 'user' AND json_extract(payload_json, '$.createdBy') = 'user'
         AND created_at >= ? AND created_at < ?`
    )
    .all(startIso, endIso) as Row[]

  const runs = db
    .prepare(
      `SELECT run_id, thread_id, requested_at, completed_at FROM orchestration_v2_projection_runs
       WHERE requested_at < ? AND (completed_at IS NULL OR completed_at >= ?)`
    )
    .all(endIso, startIso) as Row[]

  const items = db
    .prepare(
      `SELECT thread_id, run_id, type, updated_at,
              json_extract(payload_json, '$.fileName') AS file_name,
              json_extract(payload_json, '$.title') AS title
       FROM orchestration_v2_projection_turn_items
       WHERE updated_at >= ? AND updated_at < ? AND type IN ('command_execution', 'file_change')`
    )
    .all(startIso, endIso) as Row[]

  // Run chưa có completed_at (đang chạy hoặc bị bỏ dở): lấy mốc hoạt động cuối của run
  const lastItemAt = new Map<string, number>()
  for (const it of items) {
    const ts = parseTime(it.updated_at)
    const key = str(it.run_id)
    if (ts > (lastItemAt.get(key) ?? 0)) lastItemAt.set(key, ts)
  }

  const intervals = new Map<string, Interval[]>()
  const addInterval = (project: string, a: number, b: number) => {
    const list = intervals.get(project) ?? []
    list.push([a, b])
    intervals.set(project, list)
  }
  for (const run of runs) {
    const from = parseTime(run.requested_at)
    const to = parseTime(run.completed_at) || lastItemAt.get(str(run.run_id)) || from
    addInterval(projectOf(str(run.thread_id)), from, Math.min(to, from + MAX_RUN_MS))
  }
  for (const m of messages) {
    const ts = parseTime(m.created_at)
    addInterval(projectOf(str(m.thread_id)), ts, ts + MIN_PROMPT_MS)
  }

  const actions = new Map<string, AgentActions & { fileSet: Set<string> }>()
  const actionsOf = (project: string) => {
    let a = actions.get(project)
    if (!a) {
      a = { commands: 0, fileChanges: 0, files: [], threads: [], fileSet: new Set() }
      actions.set(project, a)
    }
    return a
  }
  for (const it of items) {
    const a = actionsOf(projectOf(str(it.thread_id)))
    if (it.type === 'file_change') {
      a.fileChanges++
      const file = str(it.file_name)
      if (file) {
        // Rút gọn: đường dẫn tương đối theo project nếu nằm trong project, không thì chỉ tên file
        const rel = path.relative(projectOf(str(it.thread_id)), file)
        a.fileSet.add(rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : path.basename(file))
      }
    } else if (str(it.title) !== 'Workspace ready') {
      // Bước chuẩn bị workspace do T3 tự chạy, không phải lệnh của agent
      a.commands++
    }
  }

  const entries = messages.map((m) => ({ project: projectOf(str(m.thread_id)), text: str(m.text), ts: parseTime(m.created_at) }))
  const result = groupPromptsByProject(date, entries)

  // Thread có hoạt động trong ngày (có prompt hoặc run) theo project, để AI biết chủ đề từng cuộc chat
  const activeThreads = new Map<string, Set<string>>()
  for (const row of [...messages, ...runs]) {
    const id = str(row.thread_id)
    const info = projectOfThread.get(id)
    if (!info?.title) continue
    const set = activeThreads.get(info.project) ?? new Set<string>()
    set.add(info.title)
    activeThreads.set(info.project, set)
  }

  // Project chỉ có run (không có prompt trong ngày, ví dụ run kéo dài qua đêm) vẫn phải xuất hiện
  const known = new Set(result.map((p) => p.project))
  for (const project of intervals.keys()) {
    if (known.has(project)) continue
    result.push({
      project,
      name: project.split(/[\\/]/).filter(Boolean).pop() || project,
      prompts: [],
      promptCount: 0,
      firstAt: '',
      lastAt: '',
      estimatedMinutes: 0,
    })
  }

  for (const p of result) {
    const merged = clipIntervals(mergeIntervals(intervals.get(p.project) ?? [], BRIDGE_MS), start, end)
    if (merged.length) {
      p.intervals = merged
      p.estimatedMinutes = Math.round(sumMinutes(merged))
      if (!p.firstAt) {
        const toTime = (ms: number) => new Date(ms + 7 * 60 * 60 * 1000).toISOString().slice(11, 16)
        p.firstAt = toTime(merged[0][0])
        p.lastAt = toTime(merged[merged.length - 1][1])
      }
    }
    const a = actions.get(p.project)
    p.actions = {
      commands: a?.commands ?? 0,
      fileChanges: a?.fileChanges ?? 0,
      files: [...(a?.fileSet ?? [])].slice(0, MAX_FILES),
      threads: [...(activeThreads.get(p.project) ?? [])].slice(0, MAX_THREADS),
    }
  }
  return result.filter((p) => p.promptCount > 0 || p.estimatedMinutes > 0).sort((a, b) => b.estimatedMinutes - a.estimatedMinutes)
}

export async function readT3CodeHistory(date: string, homeDir: string): Promise<AgentSourceResult> {
  const base = { id: ID, label: LABEL }
  const dbFile = path.join(homeDir, '.t3', 'userdata', 'statev2.sqlite')
  if (!fs.existsSync(dbFile)) {
    return { ...base, available: false, error: `Không tìm thấy ${DB_DISPLAY}`, projects: [] }
  }
  try {
    await import('node:sqlite')
  } catch {
    return { ...base, available: false, error: 'Cần Node.js >= 22.13 (node:sqlite) để đọc lịch sử T3 Code', projects: [] }
  }
  let opened: { db: Db; cleanup: () => void } | undefined
  try {
    opened = await openDb(dbFile)
    return { ...base, available: true, projects: collect(opened.db, date) }
  } catch (e) {
    return { ...base, available: false, error: `Không đọc được ${DB_DISPLAY}: ${(e as Error).message}`, projects: [] }
  } finally {
    try {
      opened?.db.close()
    } finally {
      opened?.cleanup()
    }
  }
}
