// Cập nhật OTA cho phần giao diện web (dist) của bản desktop.
// - Bundle + manifest nằm ở GitHub Release của repo (công khai); manifest được ký Ed25519, khóa công khai nhúng trong app,
//   nên dù repo public và ai cũng đọc được thì chỉ bundle do chủ repo ký mới được chấp nhận.
// - Chỉ thay phần web; thay đổi ở electron/server (API, tiến trình chính) vẫn cần phát hành bản cài đặt mới (xem minShell).
import { createHash, createPublicKey, verify } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const REPO = 'BinEstuary/logtime-ai'
// Khóa công khai Ed25519 (32 byte, base64). Khóa riêng nằm ở GitHub Secret OTA_SIGNING_KEY.
const PUBLIC_KEY_B64 = '5YeHH7i0FEJanJPOcd2V+TitKtbwGsIjYfYWPADIxZY='
const MAX_BUNDLE_BYTES = 60 * 1024 * 1024
const MAX_UNPACKED_BYTES = 200 * 1024 * 1024

export interface OtaManifest {
  version: string
  minShell: string
  file: string
  size: number
  sha256: string
  signature: string
}

export interface OtaState {
  /** Phiên bản bundle đã tải và sẵn sàng dùng ở lần khởi động tới */
  current?: string
}

export interface OtaStatus {
  shellVersion: string
  bundleVersion: string
  /** Bản mới đã tải xong, cần khởi động lại để áp dụng */
  pendingVersion?: string
  checking: boolean
  lastCheck?: string
  error?: string
}

const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d < 0 ? -1 : 1
  }
  return 0
}

const isVersion = (v: unknown): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v)

export function verifyManifest(m: OtaManifest): boolean {
  if (!m || !isVersion(m.version) || !isVersion(m.minShell) || typeof m.file !== 'string' || typeof m.sha256 !== 'string' || typeof m.signature !== 'string') return false
  if (!Number.isInteger(m.size) || m.size <= 0 || m.size > MAX_BUNDLE_BYTES) return false
  if (m.file !== `web-bundle-${m.version}.tar.gz`) return false
  const payload = `${m.version}\n${m.minShell}\n${m.file}\n${m.size}\n${m.sha256}`
  try {
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, Buffer.from(PUBLIC_KEY_B64, 'base64')]), format: 'der', type: 'spki' })
    return verify(null, Buffer.from(payload), key, Buffer.from(m.signature, 'base64'))
  } catch {
    return false
  }
}

/** Giải nén tar (ustar) vào thư mục đích; từ chối đường dẫn thoát khỏi thư mục, link và file đặc biệt. */
export function extractTar(tar: Buffer, dest: string) {
  const root = path.resolve(dest)
  let offset = 0
  let total = 0
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every((b) => b === 0)) break
    const str = (from: number, len: number) => header.toString('utf8', from, from + len).replace(/\0.*$/, '')
    const name = str(345, 155) ? `${str(345, 155)}/${str(0, 100)}` : str(0, 100)
    const size = parseInt(str(124, 12).trim() || '0', 8)
    const type = String.fromCharCode(header[156] || 48)
    offset += 512
    const target = path.resolve(root, name)
    if (target !== root && !target.startsWith(root + path.sep)) throw new Error(`Đường dẫn không hợp lệ trong bundle: ${name}`)
    if (type === '5') {
      fs.mkdirSync(target, { recursive: true })
    } else if (type === '0' || type === '\0') {
      total += size
      if (total > MAX_UNPACKED_BYTES) throw new Error('Bundle giải nén quá lớn')
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, tar.subarray(offset, offset + size))
    } else if (type !== 'x' && type !== 'g') {
      throw new Error(`Loại mục không được hỗ trợ trong bundle: ${type}`)
    }
    offset += Math.ceil(size / 512) * 512
  }
}

export class OtaUpdater {
  private status: OtaStatus
  private timer?: NodeJS.Timeout
  /** Gốc web đang phục vụ — cố định suốt phiên chạy; bản mới chỉ có hiệu lực sau khi khởi động lại */
  private readonly running: { root: string; version: string } | null

  private readonly dir: string
  private readonly shellVersion: string
  private readonly bundledWebRoot: string
  private readonly bundledVersion: string

  constructor(dir: string, shellVersion: string, bundledWebRoot: string, bundledVersion: string) {
    this.dir = dir
    this.shellVersion = shellVersion
    this.bundledWebRoot = bundledWebRoot
    this.bundledVersion = bundledVersion
    fs.mkdirSync(dir, { recursive: true })
    this.running = this.activeDir()
    this.status = { shellVersion, bundleVersion: this.running ? this.running.version : bundledVersion, checking: false }
  }

  private statePath = () => path.join(this.dir, 'state.json')

  private readState(): OtaState {
    try {
      return JSON.parse(fs.readFileSync(this.statePath(), 'utf8'))
    } catch {
      return {}
    }
  }

  private writeState(s: OtaState) {
    const tmp = this.statePath() + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(s))
    fs.renameSync(tmp, this.statePath())
  }

  /** Bundle OTA đang dùng nếu hợp lệ và mới hơn bản đi kèm; ngược lại null (dùng bản trong app). */
  private activeDir(): { root: string; version: string } | null {
    const { current } = this.readState()
    if (!current || !isVersion(current)) return null
    const root = path.join(this.dir, current)
    if (!fs.existsSync(path.join(root, 'index.html'))) return null
    if (compareVersions(current, this.bundledVersion) <= 0) return null
    return { root, version: current }
  }

  /** Đang chạy bằng bundle OTA (không phải bản đi kèm) */
  isRunningOta(): boolean {
    return !!this.running
  }

  webRoot(): string {
    return this.running?.root || this.bundledWebRoot
  }

  getStatus(): OtaStatus {
    return { ...this.status }
  }

  /** Gỡ bundle OTA khi nó hỏng (ví dụ cửa sổ không tải được) để lần mở sau quay về bản trong app. */
  discardActive() {
    this.writeState({})
  }

  start() {
    setTimeout(() => void this.check(), 15_000)
    this.timer = setInterval(() => void this.check(), 6 * 60 * 60 * 1000)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
  }

  async check(): Promise<OtaStatus> {
    if (this.status.checking) return this.getStatus()
    this.status = { ...this.status, checking: true, error: undefined }
    try {
      const base = `https://github.com/${REPO}/releases/latest/download`
      const res = await fetch(`${base}/ota.json`, { redirect: 'follow', signal: AbortSignal.timeout(20_000) })
      if (!res.ok) throw new Error(`Không tải được manifest (${res.status})`)
      const manifest = (await res.json()) as OtaManifest
      if (!verifyManifest(manifest)) throw new Error('Manifest không hợp lệ hoặc sai chữ ký')

      const have = this.status.pendingVersion || this.status.bundleVersion
      if (compareVersions(manifest.version, have) > 0) {
        if (compareVersions(this.shellVersion, manifest.minShell) < 0) {
          throw new Error(`Bản ${manifest.version} cần cài lại ứng dụng (tối thiểu ${manifest.minShell})`)
        }
        await this.install(manifest)
      }
      this.status = { ...this.status, checking: false, lastCheck: new Date().toISOString() }
    } catch (e) {
      this.status = { ...this.status, checking: false, lastCheck: new Date().toISOString(), error: e instanceof Error ? e.message : String(e) }
    }
    return this.getStatus()
  }

  private async install(m: OtaManifest) {
    const url = `https://github.com/${REPO}/releases/download/v${m.version}/${m.file}`
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(120_000) })
    if (!res.ok) throw new Error(`Không tải được bundle (${res.status})`)
    const data = Buffer.from(await res.arrayBuffer())
    if (data.length !== m.size || createHash('sha256').update(data).digest('hex') !== m.sha256) throw new Error('Bundle sai kích thước hoặc mã băm')

    const finalDir = path.join(this.dir, m.version)
    const tmpDir = `${finalDir}.tmp`
    fs.rmSync(tmpDir, { recursive: true, force: true })
    extractTar(zlib.gunzipSync(data, { maxOutputLength: MAX_UNPACKED_BYTES }), tmpDir)
    if (!fs.existsSync(path.join(tmpDir, 'index.html'))) throw new Error('Bundle thiếu index.html')
    fs.rmSync(finalDir, { recursive: true, force: true })
    fs.renameSync(tmpDir, finalDir)
    this.writeState({ current: m.version })
    this.status = { ...this.status, pendingVersion: m.version }
    this.cleanup([m.version, this.running?.version])
  }

  /** Giữ bản mới và bản đang chạy (file của nó vẫn đang được phục vụ) */
  private cleanup(keep: (string | undefined)[]) {
    for (const name of fs.readdirSync(this.dir)) {
      if (!keep.includes(name) && name !== 'state.json' && /^\d+\.\d+\.\d+(\.tmp)?$/.test(name)) fs.rmSync(path.join(this.dir, name), { recursive: true, force: true })
    }
  }
}
