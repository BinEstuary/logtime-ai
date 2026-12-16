// Hiệu ứng theo mùa vẽ bằng canvas, phủ toàn màn hình, không chặn thao tác chuột.
import { useEffect, useRef } from 'react'
import type { Season } from './seasonTheme'

interface Props {
  season: Season | null
  themeMode: 'dark' | 'light'
  enabled: boolean
}

interface Particle {
  x: number
  y: number
  size: number
  vy: number
  sway: number
  phase: number
  rot: number
  vr: number
  color: string
  kind: number
}

const COUNTS: Record<Season, number> = { winter: 70, autumn: 26, spring: 34, summer: 0 }
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

const LEAF_COLORS = ['#d9694a', '#e08a2e', '#b8651f', '#c0442b', '#e0b25a']
const SAKURA_COLORS = ['#f4b6c8', '#f8c9d6', '#f0a3b9']

function spawn(season: Season, w: number, h: number, initial: boolean): Particle {
  const base: Particle = {
    x: rand(0, w),
    y: initial ? rand(0, h) : rand(-40, -8),
    size: 4,
    vy: 1,
    sway: rand(10, 40),
    phase: rand(0, Math.PI * 2),
    rot: rand(0, Math.PI * 2),
    vr: rand(-0.02, 0.02),
    color: '#fff',
    kind: 0,
  }
  if (season === 'winter') return { ...base, size: rand(1.5, 4.2), vy: rand(0.35, 1.1), sway: rand(6, 24) }
  if (season === 'autumn') return { ...base, size: rand(9, 17), vy: rand(0.5, 1.3), color: pick(LEAF_COLORS), vr: rand(-0.03, 0.03) }
  // Xuân: 60% hoa anh đào, 40% hoa mai
  const mai = Math.random() < 0.4
  return { ...base, size: mai ? rand(6, 10) : rand(7, 12), vy: rand(0.4, 1), color: mai ? '#f2c230' : pick(SAKURA_COLORS), kind: mai ? 1 : 0, vr: rand(-0.025, 0.025) }
}

function drawLeaf(ctx: CanvasRenderingContext2D, s: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, -s)
  ctx.bezierCurveTo(s * 0.9, -s * 0.5, s * 0.7, s * 0.6, 0, s)
  ctx.bezierCurveTo(-s * 0.7, s * 0.6, -s * 0.9, -s * 0.5, 0, -s)
  ctx.fill()
  ctx.strokeStyle = 'rgba(80,30,10,0.35)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, -s * 0.9)
  ctx.lineTo(0, s)
  ctx.stroke()
}

function drawPetal(ctx: CanvasRenderingContext2D, s: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, s)
  ctx.bezierCurveTo(s * 1.1, s * 0.3, s * 0.8, -s, s * 0.15, -s * 0.8)
  ctx.lineTo(0, -s * 0.55)
  ctx.lineTo(-s * 0.15, -s * 0.8)
  ctx.bezierCurveTo(-s * 0.8, -s, -s * 1.1, s * 0.3, 0, s)
  ctx.fill()
}

function drawMai(ctx: CanvasRenderingContext2D, s: number, color: string) {
  ctx.fillStyle = color
  for (let i = 0; i < 5; i++) {
    ctx.save()
    ctx.rotate((i * Math.PI * 2) / 5)
    ctx.beginPath()
    ctx.arc(0, -s * 0.55, s * 0.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  ctx.fillStyle = '#d98a1b'
  ctx.beginPath()
  ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2)
  ctx.fill()
}

function drawSnow(ctx: CanvasRenderingContext2D, p: Particle, dark: boolean) {
  ctx.fillStyle = dark ? 'rgba(255,255,255,0.85)' : 'rgba(110,150,200,0.8)'
  ctx.beginPath()
  ctx.arc(0, 0, p.size, 0, Math.PI * 2)
  ctx.fill()
}

function drawPalm(ctx: CanvasRenderingContext2D, x: number, baseY: number, height: number, t: number, phase: number, dark: boolean) {
  const sway = Math.sin(t * 0.0011 + phase) * 0.05
  const topX = x + height * (0.18 + sway)
  const topY = baseY - height
  ctx.strokeStyle = dark ? 'rgba(120,85,50,0.75)' : 'rgba(110,80,45,0.8)'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x, baseY)
  ctx.quadraticCurveTo(x + height * 0.02, baseY - height * 0.55, topX, topY)
  ctx.stroke()
  const leaf = dark ? 'rgba(70,160,90,0.8)' : 'rgba(40,130,70,0.85)'
  ctx.fillStyle = leaf
  const fronds = 7
  for (let i = 0; i < fronds; i++) {
    const a = Math.PI * (1.08 + (i / (fronds - 1)) * 0.84) + sway * 1.5
    const len = height * 0.5
    const tx = topX + Math.cos(a) * len
    const ty = topY + Math.sin(a) * len * 0.7 + len * 0.28
    const cx = topX + Math.cos(a) * len * 0.55
    const cy = topY + Math.sin(a) * len * 0.55 - len * 0.2
    const w = height * 0.07
    ctx.beginPath()
    ctx.moveTo(topX, topY)
    ctx.quadraticCurveTo(cx, cy - w, tx, ty)
    ctx.quadraticCurveTo(cx, cy + w, topX, topY)
    ctx.fill()
  }
  ctx.fillStyle = 'rgba(90,60,30,0.9)'
  ctx.beginPath()
  ctx.arc(topX - 4, topY + 6, 4, 0, Math.PI * 2)
  ctx.arc(topX + 4, topY + 7, 4, 0, Math.PI * 2)
  ctx.fill()
}

function drawSummer(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, dark: boolean) {
  // Mặt trời góc trên phải: quầng sáng + tia xoay chậm
  const sx = w - 56
  const sy = 48
  const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150)
  glow.addColorStop(0, dark ? 'rgba(255,210,90,0.32)' : 'rgba(255,200,70,0.4)')
  glow.addColorStop(1, 'rgba(255,210,90,0)')
  ctx.fillStyle = glow
  ctx.fillRect(sx - 160, sy - 160, 320, 320)
  ctx.strokeStyle = 'rgba(255,200,70,0.5)'
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + t * 0.0002
    const pulse = Math.sin(t * 0.002 + i) * 4
    ctx.beginPath()
    ctx.moveTo(sx + Math.cos(a) * 30, sy + Math.sin(a) * 30)
    ctx.lineTo(sx + Math.cos(a) * (42 + pulse), sy + Math.sin(a) * (42 + pulse))
    ctx.stroke()
  }
  ctx.fillStyle = 'rgba(255,210,90,0.6)'
  ctx.beginPath()
  ctx.arc(sx, sy, 22, 0, Math.PI * 2)
  ctx.fill()

  // Cây dừa ở hai góc dưới
  ctx.globalAlpha = 0.5
  drawPalm(ctx, 56, h, 190, t, 0, dark)
  drawPalm(ctx, w - 150, h, 120, t, 1.7, dark)
  ctx.globalAlpha = 1

  // Cát và sóng biển
  ctx.fillStyle = 'rgba(232,211,162,0.35)'
  ctx.fillRect(0, h - 12, w, 12)
  for (let layer = 0; layer < 2; layer++) {
    const base = h - 20 - layer * 14
    ctx.fillStyle = layer === 0 ? 'rgba(64,170,200,0.3)' : 'rgba(90,190,220,0.2)'
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w; x += 8) {
      ctx.lineTo(x, base + Math.sin(x * 0.012 + t * 0.0015 * (layer ? -1 : 1) + layer) * 6)
    }
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()
  }
}

export default function SeasonEffects({ season, themeMode, enabled }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !season || !enabled) return
    // Người dùng yêu cầu giảm chuyển động: không chạy hiệu ứng
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    let w = 0
    let h = 0
    let particles: Particle[] = []
    const dark = themeMode === 'dark'

    const resize = () => {
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const target = Math.round(COUNTS[season] * Math.min(1, (w * h) / (1280 * 800)))
      particles = Array.from({ length: target }, () => spawn(season, w, h, true))
    }
    resize()
    window.addEventListener('resize', resize)

    let raf = 0
    let last = performance.now()
    let tick = 0
    let modalOpen = false
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      // Giới hạn ~30fps và tạm dừng khi đang mở hộp thoại để tiết kiệm CPU/pin và không gây xao nhãng khi nhập liệu
      if (now - last < 30) return
      if (tick++ % 30 === 0) modalOpen = !!document.querySelector('.ant-modal-wrap:not([style*="display: none"])')
      const dt = Math.min(now - last, 50) / 16.67
      last = now
      ctx.clearRect(0, 0, w, h)
      if (modalOpen) return
      if (season === 'summer') {
        drawSummer(ctx, w, h, now, dark)
        return
      }
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        p.y += p.vy * dt
        p.phase += 0.012 * dt
        p.rot += p.vr * dt
        const x = p.x + Math.sin(p.phase) * p.sway
        if (p.y > h + 20) particles[i] = spawn(season, w, h, false)
        ctx.save()
        ctx.translate(x, p.y)
        ctx.rotate(p.rot)
        ctx.globalAlpha = season === 'winter' ? 0.9 : 0.8
        if (season === 'winter') drawSnow(ctx, p, dark)
        else if (season === 'autumn') drawLeaf(ctx, p.size, p.color)
        else if (p.kind === 1) drawMai(ctx, p.size, p.color)
        else drawPetal(ctx, p.size, p.color)
        ctx.restore()
      }
    }
    raf = requestAnimationFrame(frame)

    // Dừng vẽ khi tab bị ẩn để không tốn CPU
    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf)
      else {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [season, themeMode, enabled])

  if (!season || !enabled) return null
  return <canvas ref={canvasRef} aria-hidden="true" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 998 }} />
}
