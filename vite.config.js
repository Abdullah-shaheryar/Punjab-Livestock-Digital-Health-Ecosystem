import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const python = fileURLToPath(new URL(
  process.platform === 'win32' ? './.venv/Scripts/python.exe' : './.venv/bin/python',
  import.meta.url
))
const recognizer = fileURLToPath(new URL('./speech/transcribe.py', import.meta.url))
const maxBytes = 40 * 16000 * 4

async function transcribe(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  const fail = status => {
    res.statusCode = status
    res.end('{}')
  }
  if (req.method !== 'POST') return fail(405)
  if (req.headers['content-type'] !== 'application/octet-stream') return fail(415)
  if (req.headers.origin && !['http://', 'https://'].some(protocol =>
    req.headers.origin === protocol + req.headers.host)) return fail(403)
  const chunks = []
  let size = 0
  try {
    for await (const chunk of req) {
      size += chunk.length
      if (size > maxBytes) return fail(413)
      chunks.push(chunk)
    }
  } catch {
    return fail(400)
  }
  if (!size || size % 4) return fail(400)
  const child = execFile(python, [recognizer], { timeout: 60000 }, (error, stdout) => {
    if (res.destroyed) return
    if (error) return fail(503)
    res.end(stdout)
  })
  res.once('close', () => {
    if (!res.writableEnded) child.kill()
  })
  child.stdin.on('error', () => child.kill())
  child.stdin.end(Buffer.concat(chunks))
}

function speechEndpoint(server) {
  server.middlewares.use('/api/transcribe', transcribe)
}

export default defineConfig({
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.models/**', '**/.venv/**'] } },
  plugins: [{
    name: 'saraiki-stt',
    configureServer: speechEndpoint,
    configurePreviewServer: speechEndpoint
  }]
})
