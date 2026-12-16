// Đóng gói bundle web (thư mục dist) thành tar.gz và ký manifest Ed25519 để app desktop cập nhật OTA.
// Dùng trong CI: node scripts/ota-pack.mjs <thư-mục-ra>   (khóa riêng lấy từ biến môi trường OTA_SIGNING_KEY, định dạng PEM)
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, sign } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import path from 'node:path'

const outDir = process.argv[2] || 'ota-out'
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const key = process.env.OTA_SIGNING_KEY
if (!key) throw new Error('Thiếu biến môi trường OTA_SIGNING_KEY')

mkdirSync(outDir, { recursive: true })
const file = `web-bundle-${pkg.version}.tar.gz`
const archive = path.join(outDir, file)
// ustar để trình giải nén trong app (không phụ thuộc thư viện) đọc được
execFileSync('tar', ['--format=ustar', '-czf', archive, '-C', 'dist', '.'])

const data = readFileSync(archive)
const manifest = {
  version: pkg.version,
  minShell: pkg.otaMinShell || '1.0.0',
  file,
  size: statSync(archive).size,
  sha256: createHash('sha256').update(data).digest('hex'),
}
// Chữ ký trên chuỗi chuẩn hóa cố định thứ tự để bên kiểm tra tái tạo đúng từng byte
const payload = `${manifest.version}\n${manifest.minShell}\n${manifest.file}\n${manifest.size}\n${manifest.sha256}`
manifest.signature = sign(null, Buffer.from(payload), createPrivateKey(key)).toString('base64')
writeFileSync(path.join(outDir, 'ota.json'), JSON.stringify(manifest, null, 2))
console.log(`OTA ${manifest.version}: ${file} (${manifest.size} bytes)`)
