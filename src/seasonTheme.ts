// Giao diện theo mùa: chọn mùa (tự động theo tháng hoặc thủ công), logo và favicon tương ứng.
export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
export type SeasonMode = 'auto' | 'off' | Season

export interface SeasonSettings {
  mode: SeasonMode
  /** Bật hiệu ứng động (hoa/lá/tuyết rơi, nắng biển) */
  effects: boolean
  /** Đổi bảng màu giao diện theo mùa (thay cho sáng/tối của hệ thống) */
  palette: boolean
  /** Trang trí động ở viền các khung (tuyết đọng, lá, hoa, nắng) */
  edges: boolean
}

export const SEASON_LABELS: Record<Season, string> = { spring: 'Xuân', summer: 'Hạ', autumn: 'Thu', winter: 'Đông' }
export const SEASON_EFFECT_HINT: Record<Season, string> = {
  spring: 'Hoa anh đào và hoa mai rơi',
  summer: 'Nắng, bãi biển và cây dừa',
  autumn: 'Lá thu rơi',
  winter: 'Tuyết rơi',
}
export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter']

// Mùa theo lịch ở Việt Nam, chỉ số là tháng JS (0 = tháng 1): Đông (11-1), Xuân (2-4), Hạ (5-7), Thu (8-10)
const MONTH_TABLE: Season[] = ['winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter', 'winter']

export const seasonForDate = (date: Date): Season => MONTH_TABLE[date.getMonth()]

const KEY = 'logtime_season_settings'
const DEFAULTS: SeasonSettings = { mode: 'auto', effects: true, palette: true, edges: true }

export function loadSeasonSettings(): SeasonSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    const valid: SeasonMode[] = ['auto', 'off', ...SEASONS]
    return {
      mode: valid.includes(raw.mode) ? raw.mode : DEFAULTS.mode,
      effects: typeof raw.effects === 'boolean' ? raw.effects : DEFAULTS.effects,
      palette: typeof raw.palette === 'boolean' ? raw.palette : DEFAULTS.palette,
      edges: typeof raw.edges === 'boolean' ? raw.edges : DEFAULTS.edges,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveSeasonSettings(settings: SeasonSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* localStorage không khả dụng */
  }
}

/** Mùa đang áp dụng; null khi người dùng tắt giao diện theo mùa */
export function resolveSeason(mode: SeasonMode, date: Date = new Date()): Season | null {
  if (mode === 'off') return null
  return mode === 'auto' ? seasonForDate(date) : mode
}

export const logoFor = (season: Season | null) => (season ? `/seasons/${season}.png` : '/logo.png')
export const faviconFor = (season: Season | null) => (season ? `/seasons/${season}-64.png` : '/favicon.png')
