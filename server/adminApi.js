// Server-only adapter for PLDHE_Saraiki_AI_Agent at 0a833cf.
const routes = {
  queue: () => '/internal/automation/health',
  case: id => '/cases/' + id,
  status: id => '/internal/tracking/demo/' + id,
  referral: id => '/internal/veterinary/demo/referrals/' + id
}

function localRequest(req) {
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  const host = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host)
  return local && host && req.headers['sec-fetch-site'] !== 'cross-site' &&
    (!req.headers.origin || req.headers.origin === 'http://' + req.headers.host ||
      req.headers.origin === 'https://' + req.headers.host)
}

function trustedBackend(target) {
  return target.protocol === 'https:' || (target.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
}

export function adminApi(config) {
  const base = config.PLDHE_BACKEND_URL
  const key = config.PLDHE_AUTOMATION_API_KEY
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    function finish(status, body) {
      res.statusCode = status
      res.end(JSON.stringify(body))
    }
    if (!localRequest(req)) return finish(403, { error: 'local_only' })
    if (req.method !== 'GET') return finish(405, { error: 'read_only' })
    const match = req.url.match(/^\/(queue|case|status|referral)(?:\/([A-Za-z0-9_-]{1,100}))?$/)
    if (!match || (match[1] === 'queue') === Boolean(match[2])) return finish(400, { error: 'invalid_request' })
    if (!base || !key) return finish(503, { error: 'configuration' })
    try {
      const target = new URL(routes[match[1]](match[2]), base)
      if (!trustedBackend(target)) {
        return finish(503, { error: 'configuration' })
      }
      const reply = await fetch(target, {
        headers: { 'X-PLDHE-Automation-Key': key },
        redirect: 'error',
        signal: AbortSignal.timeout(10000)
      })
      if (!reply.ok) return finish(reply.status, { error: 'backend' })
      const data = await reply.json()
      if (match[1] === 'case') {
        const { service_type, tracking_id, status, created_at, updated_at } = data.case
        return finish(200, { case: { service_type, tracking_id, status, created_at, updated_at },
          history: data.history, jobs: data.jobs })
      }
      finish(200, data)
    } catch {
      finish(502, { error: 'unavailable' })
    }
  }
}


// Optional, explicitly enabled intake using the repository's /internal/ai/extract contract.
export function intakeApi(config) {
  const enabled = config.PLDHE_AI_INTAKE === 'true' &&
    Boolean(config.PLDHE_BACKEND_URL && config.PLDHE_AUTOMATION_API_KEY)
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json')
    const send = (status, body) => {
      res.statusCode = status
      res.end(JSON.stringify(body))
    }
    if (!localRequest(req)) return send(403, {})
    if (req.method === 'GET') return send(200, { enabled })
    if (!enabled || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
      return send(403, {})
    }
    try {
      let size = 0
      const chunks = []
      for await (const chunk of req) {
        size += chunk.length
        if (size > 8192) return send(413, {})
        chunks.push(chunk)
      }
      const { transcript, confirmed } = JSON.parse(Buffer.concat(chunks).toString())
      if (confirmed !== true || typeof transcript !== 'string' ||
          transcript.trim().length < 2 || transcript.length > 600) return send(422, {})
      const target = new URL('/internal/ai/extract', config.PLDHE_BACKEND_URL)
      if (!trustedBackend(target)) return send(503, {})
      const response = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-PLDHE-Automation-Key': config.PLDHE_AUTOMATION_API_KEY },
        body: JSON.stringify({ text: transcript.trim(), language_code: 'skr' }),
        redirect: 'error',
        signal: AbortSignal.timeout(30000)
      })
      if (!response.ok) return send(503, {})
      const data = await response.json()
      if (!['sick_animal', 'vaccination', 'complaint', 'unknown'].includes(data.service_type)) return send(502, {})
      return send(200, {
        service: data.service_type,
        urgent: data.urgency === 'emergency',
        question: typeof data.next_question_saraiki === 'string' ? data.next_question_saraiki : ''
      })
    } catch {
      return send(502, {})
    }
  }
}
