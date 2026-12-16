// Thống kê ticket Redmine cho dashboard: việc cần làm theo ngày và số liệu bug/task/trễ/đúng hạn.
// Redmine không trả closed_on trong danh sách, nên với ticket đã xong lấy ngày cập nhật cuối (updated_on) làm ngày hoàn thành.

export interface RedmineTicket {
  id: number
  subject?: string
  project?: { name?: string }
  tracker?: { name?: string }
  status?: { name?: string }
  priority?: { name?: string }
  due_date?: string
  start_date?: string
  created_on?: string
  updated_on?: string
  estimated_hours?: number
}

const CLOSED_STATUSES = new Set(['closed', 'resolved', 'rejected', 'done', 'completed', 'cancelled', 'canceled', 'đã đóng', 'hoàn thành', 'đã xong', 'từ chối', 'đã hủy'])
const IN_PROGRESS_STATUSES = new Set(['in progress', 'đang thực hiện', 'đang làm'])
const PRIORITY_RANK: Record<string, number> = { immediate: 0, 'khẩn cấp': 0, urgent: 1, high: 2, cao: 2, normal: 3, 'trung bình': 3, low: 4, thấp: 4 }

const lower = (s?: string) => (s || '').trim().toLowerCase()
/** Lấy phần ngày YYYY-MM-DD của chuỗi ngày/giờ Redmine (đã ở múi giờ người dùng) */
const dayOf = (s?: string) => (s || '').slice(0, 10)

export const isClosed = (t: RedmineTicket) => CLOSED_STATUSES.has(lower(t.status?.name))
export const isBug = (t: RedmineTicket) => lower(t.tracker?.name) === 'bug'
export const priorityRank = (t: RedmineTicket) => PRIORITY_RANK[lower(t.priority?.name)] ?? 5

export type DueReason = 'due' | 'overdue' | 'in_progress'
export interface DayTicket {
  ticket: RedmineTicket
  reason: DueReason
}

/**
 * Việc cần làm trong ngày: chưa xong và (đến hạn đúng ngày, đã quá hạn trước ngày đó, hoặc đang thực hiện mà chưa có hạn).
 * Sắp theo độ ưu tiên rồi tới hạn.
 */
export function ticketsForDay(tickets: RedmineTicket[], date: string): DayTicket[] {
  const out: DayTicket[] = []
  for (const ticket of tickets) {
    if (isClosed(ticket)) continue
    const due = dayOf(ticket.due_date)
    if (due === date) out.push({ ticket, reason: 'due' })
    else if (due && due < date) out.push({ ticket, reason: 'overdue' })
    else if (!due && IN_PROGRESS_STATUSES.has(lower(ticket.status?.name))) out.push({ ticket, reason: 'in_progress' })
  }
  const order: Record<DueReason, number> = { overdue: 0, due: 1, in_progress: 2 }
  return out.sort(
    (a, b) => priorityRank(a.ticket) - priorityRank(b.ticket) || order[a.reason] - order[b.reason] || dayOf(a.ticket.due_date).localeCompare(dayOf(b.ticket.due_date))
  )
}

export function priorityDistribution(items: RedmineTicket[]): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const t of items) {
    const name = t.priority?.name || 'Không rõ'
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => (PRIORITY_RANK[lower(a.name)] ?? 5) - (PRIORITY_RANK[lower(b.name)] ?? 5))
}

export interface RangeStats {
  total: number
  bugs: number
  tasks: number
  /** Ticket có hạn: chưa xong mà đã quá hạn, hoặc xong sau hạn */
  late: number
  /** Ticket có hạn: xong trước hoặc đúng hạn */
  onTime: number
  /** Ticket có hạn, chưa xong, chưa tới hạn */
  upcoming: number
  /** Không có hạn nên không đánh giá được trễ/đúng hạn */
  noDueDate: number
  done: number
}

/** Thống kê các ticket tạo từ ngày `from` trở đi; `today` dùng để xét ticket chưa xong đã quá hạn */
export function rangeStats(tickets: RedmineTicket[], from: string, today: string): RangeStats {
  const stats: RangeStats = { total: 0, bugs: 0, tasks: 0, late: 0, onTime: 0, upcoming: 0, noDueDate: 0, done: 0 }
  for (const t of tickets) {
    if (dayOf(t.created_on) < from) continue
    stats.total++
    if (isBug(t)) stats.bugs++
    else stats.tasks++
    const closed = isClosed(t)
    if (closed) stats.done++
    const due = dayOf(t.due_date)
    if (!due) {
      stats.noDueDate++
      continue
    }
    if (closed) {
      if (dayOf(t.updated_on) > due) stats.late++
      else stats.onTime++
    } else if (due < today) stats.late++
    else stats.upcoming++
  }
  return stats
}
