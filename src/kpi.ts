// KPI cá nhân từ ticket Redmine: ngày bắt đầu/kết thúc + estimate so với giờ thực tế đã log.
import { isClosed, type RedmineTicket } from './ticketStats'

export interface KpiTicket extends RedmineTicket {
  estimated_hours?: number
}
export interface TimeEntry {
  issue?: { id?: number }
  hours?: number
}

export interface KpiSettings {
  /** Tỉ lệ ticket xong đúng hạn tối thiểu (%) */
  onTimeTarget: number
  /** Tỉ lệ ticket có giờ thực tế sát estimate tối thiểu (%) */
  estimateTarget: number
  /** Độ lệch cho phép giữa giờ thực tế và estimate (%) */
  estimateTolerance: number
  /** Tỉ lệ ticket đã tới hạn mà đã xong tối thiểu (%) */
  progressTarget: number
  /** Tỉ lệ ticket nhập đủ ngày bắt đầu, kết thúc và estimate tối thiểu (%) */
  completenessTarget: number
}

export const DEFAULT_KPI_SETTINGS: KpiSettings = {
  onTimeTarget: 90,
  estimateTarget: 80,
  estimateTolerance: 20,
  progressTarget: 85,
  completenessTarget: 90,
}

const SETTINGS_KEY = 'logtime_kpi_settings'

export function loadKpiSettings(): KpiSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
    const out = { ...DEFAULT_KPI_SETTINGS }
    for (const key of Object.keys(out) as (keyof KpiSettings)[]) {
      const v = Number(raw[key])
      if (Number.isFinite(v) && v > 0 && v <= 1000) out[key] = v
    }
    return out
  } catch {
    return { ...DEFAULT_KPI_SETTINGS }
  }
}

export function saveKpiSettings(settings: KpiSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    /* localStorage không khả dụng */
  }
}

export type KpiKey = 'onTime' | 'estimate' | 'progress' | 'completeness'
export type KpiLevel = 'good' | 'near' | 'bad' | 'none'

export interface KpiIndicator {
  key: KpiKey
  label: string
  hint: string
  /** Giá trị đạt được (%), undefined nếu chưa đủ dữ liệu */
  value?: number
  target: number
  /** Số ticket đạt / số ticket được đánh giá */
  passed: number
  evaluated: number
  weight: number
  level: KpiLevel
}

export interface KpiResult {
  indicators: KpiIndicator[]
  /** Điểm tổng 0-100 (trung bình có trọng số của mức đạt so với ngưỡng); undefined nếu chưa có chỉ số nào đủ dữ liệu */
  score?: number
  level: KpiLevel
  scope: number
}

const dayOf = (s?: string) => (s || '').slice(0, 10)
const WEIGHTS: Record<KpiKey, number> = { onTime: 35, estimate: 25, progress: 25, completeness: 15 }

const levelOf = (value: number | undefined, target: number): KpiLevel => {
  if (value === undefined) return 'none'
  if (value >= target) return 'good'
  return value >= target * 0.8 ? 'near' : 'bad'
}

/** Ticket thuộc phạm vi KPI: ngày bắt đầu (hoặc ngày tạo nếu chưa có) từ `from` trở đi */
export const inKpiScope = (t: KpiTicket, from: string) => (dayOf(t.start_date) || dayOf(t.created_on)) >= from

export function computeKpi(tickets: KpiTicket[], entries: TimeEntry[], from: string, today: string, settings: KpiSettings): KpiResult {
  const scope = tickets.filter((t) => inKpiScope(t, from))
  const actual = new Map<number, number>()
  for (const e of entries) {
    const id = e.issue?.id
    if (id) actual.set(id, (actual.get(id) ?? 0) + (Number(e.hours) || 0))
  }

  let onTimePassed = 0
  let onTimeTotal = 0
  let estPassed = 0
  let estTotal = 0
  let dueTotal = 0
  let dueDone = 0
  let completePassed = 0
  for (const t of scope) {
    const closed = isClosed(t)
    const due = dayOf(t.due_date)
    const est = Number(t.estimated_hours) || 0
    if (dayOf(t.start_date) && due && est > 0) completePassed++
    if (due && (closed || due < today)) {
      onTimeTotal++
      if (closed && dayOf(t.updated_on) <= due) onTimePassed++
    }
    if (due && due <= today) {
      dueTotal++
      if (closed) dueDone++
    }
    const hours = actual.get(t.id) ?? 0
    if (closed && est > 0 && hours > 0) {
      estTotal++
      if (Math.abs(hours - est) / est <= settings.estimateTolerance / 100) estPassed++
    }
  }

  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : undefined)
  const make = (key: KpiKey, label: string, hint: string, passed: number, evaluated: number, target: number): KpiIndicator => {
    const value = pct(passed, evaluated)
    return { key, label, hint, value, target, passed, evaluated, weight: WEIGHTS[key], level: levelOf(value, target) }
  }
  const indicators = [
    make('onTime', 'Đúng hạn', 'Ticket đã tới hạn hoặc đã xong: xong trước/đúng ngày kết thúc', onTimePassed, onTimeTotal, settings.onTimeTarget),
    make('estimate', 'Chính xác estimate', `Ticket đã xong có giờ thực tế lệch estimate ≤ ${settings.estimateTolerance}%`, estPassed, estTotal, settings.estimateTarget),
    make('progress', 'Tiến độ', 'Ticket đã tới hạn mà đã xong', dueDone, dueTotal, settings.progressTarget),
    make('completeness', 'Đủ dữ liệu', 'Ticket có đủ ngày bắt đầu, ngày kết thúc và estimate (cơ sở để tính KPI)', completePassed, scope.length, settings.completenessTarget),
  ]

  const scored = indicators.filter((i) => i.value !== undefined)
  // "Đủ dữ liệu" chỉ là điều kiện của KPI, không phản ánh hiệu suất: chưa có chỉ số hiệu suất nào thì chưa chấm điểm
  const hasPerformance = scored.some((i) => i.key !== 'completeness')
  const totalWeight = scored.reduce((s, i) => s + i.weight, 0)
  const score = hasPerformance && totalWeight > 0 ? Math.round(scored.reduce((s, i) => s + Math.min(1, (i.value as number) / i.target) * i.weight, 0) / totalWeight * 100) : undefined
  const level: KpiLevel = score === undefined ? 'none' : score >= 100 ? 'good' : score >= 80 ? 'near' : 'bad'
  return { indicators, score, level, scope: scope.length }
}

/** Ngày bắt đầu/kết thúc mặc định cho ticket tạo mới từ estimate: 8 giờ/ngày, kết thúc không sớm hơn ngày bắt đầu */
export function defaultSchedule(startDate: string, estimateHours?: number): { startDate: string; dueDate: string } {
  const days = estimateHours && estimateHours > 0 ? Math.max(1, Math.ceil(estimateHours / 8)) : 1
  const d = new Date(`${startDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days - 1)
  return { startDate, dueDate: d.toISOString().slice(0, 10) }
}
