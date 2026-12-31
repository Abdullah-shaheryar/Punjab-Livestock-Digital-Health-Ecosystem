import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import { adminApi, intakeApi } from './server/adminApi.js'

const python = fileURLToPath(new URL(
  process.platform === 'win32' ? './.venv/Scripts/python.exe' : './.venv/bin/python',
  import.meta.url
))
const recognizer = fileURLToPath(new URL('./speech/transcribe.py', import.meta.url))
const predictor = fileURLToPath(new URL('./breed/predict.py', import.meta.url))

let busy = false

async function runModel(req, res, { args, types, maxBytes, audio }) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  const fail = status => {
    res.statusCode = status
    res.end('{}')
  }
  if (req.method !== 'POST') return fail(405)
  if (!types.includes(req.headers['content-type'])) return fail(415)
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
  if (!size || (audio && size % 4)) return fail(400)
  if (busy) return fail(503)
  busy = true
  const child = execFile(python, args, { timeout: 60000 }, (error, stdout) => {
    busy = false
    if (res.destroyed) return
    if (error) return fail(503)
    if (stdout.trim() === 'null') return fail(422)
    res.end(stdout)
  })
  res.once('close', () => {
    if (!res.writableEnded) child.kill()
  })
  child.stdin.on('error', () => child.kill())
  child.stdin.end(Buffer.concat(chunks))
}

function modelEndpoints(server) {
  const config = loadEnv(server.config.mode, process.cwd(), 'PLDHE_')
  server.middlewares.use('/api/admin', adminApi(config))
  server.middlewares.use('/api/intake', intakeApi(config))
  server.middlewares.use('/api/transcribe', (req, res) => runModel(req, res, {
    args: [recognizer], types: ['application/octet-stream'], maxBytes: 20 * 16000 * 4, audio: true
  }))
  server.middlewares.use('/api/answer', (req, res) => runModel(req, res, {
    args: [recognizer, '--answer'], types: ['application/json'], maxBytes: 8192
  }))
  server.middlewares.use('/api/breed', (req, res) => runModel(req, res, {
    args: [predictor], types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 10 * 1024 * 1024
  }))
}

export default defineConfig({
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.models/**', '**/.venv/**'] } },
  plugins: [{
    name: 'pldhe-local-models',
    configureServer: modelEndpoints,
    configurePreviewServer: modelEndpoints
  }]
})
