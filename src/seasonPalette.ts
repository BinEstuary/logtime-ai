// Bảng màu riêng của từng mùa, thay cho bảng sáng/tối mặc định khi bật "Đổi màu theo mùa".
import type { Season } from './seasonTheme'

interface Core {
  base: 'dark' | 'light'
  body: string
  card: string
  header: string
  border: string
  text: string
  textSecondary: string
  primary: string
  primaryHover: string
  accent: string
  link: string
  linkHover: string
  success: string
  warning: string
  danger: string
  /** Chữ nằm trên nền màu primary */
  onPrimary: string
}

const CORES: Record<Season, Core> = {
  // Xuân: nền hồng phấn, điểm nhấn hoa đào
  spring: {
    base: 'light', body: '#fdf3f5', card: '#ffffff', header: '#fbe6ec', border: '#f0cbd6',
    text: '#3b2a30', textSecondary: '#85636e', primary: '#d9567a', primaryHover: '#b83e62', accent: '#e58aa5',
    link: '#c2406a', linkHover: '#9d2f52', success: '#6f9f6b', warning: '#d9972a', danger: '#c2403a', onPrimary: '#ffffff',
  },
  // Hạ: nền trời nắng, điểm nhấn xanh biển và vàng nắng
  summer: {
    base: 'light', body: '#eefaff', card: '#ffffff', header: '#d8f0fa', border: '#b6dfee',
    text: '#0f3345', textSecondary: '#4a7186', primary: '#0e8fb8', primaryHover: '#0a6f91', accent: '#f2a22b',
    link: '#0a77a0', linkHover: '#075b7a', success: '#2f9e75', warning: '#e8a317', danger: '#d4483b', onPrimary: '#ffffff',
  },
  // Thu: nền nâu ấm tối, điểm nhấn cam lá phong
  autumn: {
    base: 'dark', body: '#1b110b', card: '#281a11', header: '#21150d', border: '#4b3120',
    text: '#f8e9d5', textSecondary: '#c2a688', primary: '#e8913a', primaryHover: '#f5aa5c', accent: '#d9694a',
    link: '#f0aa63', linkHover: '#f7c18a', success: '#a9b66c', warning: '#ebc66f', danger: '#e87a62', onPrimary: '#241508',
  },
  // Đông: nền xanh đêm, điểm nhấn xanh băng
  winter: {
    base: 'dark', body: '#0c1522', card: '#13213a', header: '#0f1b2f', border: '#27425f',
    text: '#eaf3fb', textSecondary: '#9bb5cf', primary: '#8ec5f0', primaryHover: '#b4d9f6', accent: '#c4e3f8',
    link: '#9ccef3', linkHover: '#c1e1f8', success: '#8fcfb0', warning: '#e8cf8a', danger: '#f09c9c', onPrimary: '#0c1522',
  },
}

const mix = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`

export function paletteFor(season: Season) {
  const c = CORES[season]
  const dark = c.base === 'dark'
  const overlay = dark ? '255, 255, 255' : '0, 0, 0'
  const vars: Record<string, string> = {
    '--primary-color': c.primary,
    '--primary-hover': c.primaryHover,
    '--primary-light': mix(c.primary, 14),
    '--body-bg': c.body,
    '--glass-bg': c.card,
    '--glass-border': c.border,
    '--glass-shadow': dark ? `0px 0px 0px 1px ${c.border}` : `0px 4px 24px 0px ${mix(c.primary, 10)}`,
    '--text-primary': c.text,
    '--text-secondary': c.textSecondary,
    '--success-color': c.success,
    '--warning-color': c.warning,
    '--header-bg': c.header,
    '--chat-messages-bg': c.body,
    '--bubble-assistant-bg': dark ? c.card : c.header,
    '--table-header-bg': c.header,
    '--bubble-user-text': c.onPrimary,
    '--glow-shadow-1': `0 0 15px ${mix(c.primary, 18)}`,
    '--glow-border-1': mix(c.primary, 35),
    '--glow-shadow-2': `0 0 25px ${mix(c.primary, 35)}`,
    '--glow-border-2': mix(c.primary, 60),
    '--card-bg': c.card,
    '--surface-subtle': `rgba(${overlay}, 0.025)`,
    '--surface-muted': `rgba(${overlay}, 0.05)`,
    '--danger-color': c.danger,
    '--danger-bg': mix(c.danger, 10),
    '--danger-border': mix(c.danger, 40),
    '--accent-color': c.accent,
    '--chart-grid': `rgba(${overlay}, 0.08)`,
  }
  const antd = {
    colorPrimary: c.primary,
    colorTextLightSolid: c.onPrimary,
    colorBgBase: c.body,
    colorBgLayout: c.body,
    colorBgContainer: c.card,
    colorBgElevated: c.card,
    colorBorder: c.border,
    colorBorderSecondary: c.border,
    colorText: c.text,
    colorTextSecondary: c.textSecondary,
    colorLink: c.link,
    colorLinkHover: c.linkHover,
  }
  return { base: c.base, vars, antd }
}

/** Tên mọi biến CSS mà bảng màu mùa ghi đè, để gỡ khi tắt */
export const PALETTE_VAR_NAMES = Object.keys(paletteFor('spring').vars)
