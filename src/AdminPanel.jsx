import React, { useEffect, useState } from 'react'
import logo from './assets/PldheSymbol.svg'
import './admin.css'

const stages = ['queued', 'running', 'retrying', 'succeeded', 'failed']
const services = { sick_animal: 'Veterinary visit', vaccination: 'Vaccination', complaint: 'Complaint' }
const format = value => String(value ?? '—').replaceAll('_', ' ')
const date = value => value ? new Date(value).toLocaleString('en-GB', {
  dateStyle: 'medium', timeStyle: 'short'
}) : '—'

async function read(path, signal) {
  const response = await fetch('/api/admin/' + path, { signal, cache: 'no-store' })
  const data = await response.json()
  if (response.ok) return data
  if (data.error === 'configuration') throw new Error('Backend connection is not configured.')
  if (response.status === 404) throw new Error('No record found for this ID.')
  if (response.status === 401 || response.status === 403) throw new Error('Access denied by the backend.')
  throw new Error('The backend is unavailable. Try again.')
}

function Queue() {
  const [queue, setQueue] = useState(null)
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setError('')
    read('queue', controller.signal).then(data => {
      if (!data.queue || !stages.every(key => Number.isInteger(data.queue[key]))) {
        throw new Error('The backend returned an invalid queue.')
      }
      setQueue(data.queue)
    }).catch(error => {
      if (!controller.signal.aborted) {
        setQueue(null)
        setError(error.message)
      }
    })
    return () => controller.abort()
  }, [revision])

  return <section className="queue">
    <div className="admin-heading">
      <h2>Case routing</h2>
      <button onClick={() => refresh(revision + 1)}>Refresh</button>
    </div>
    {error ? <p role="alert">{error}</p> : <div className="queue-grid" aria-live="polite">
      {stages.map(stage => <div key={stage} data-stage={stage}>
        <span>{stage}</span><strong>{queue?.[stage] ?? '—'}</strong>
      </div>)}
    </div>}
  </section>
}

function History({ events }) {
  return <div className="events">
    <h3>Status history</h3>
    {events.length ? events.map((event, index) => <div key={index}>
      <strong>{format(event.new_status)}</strong>
      <span>{format(event.changed_by ?? event.actor_role)}</span>
      <time>{date(event.created_at)}</time>
    </div>) : <p>No status changes recorded.</p>}
  </div>
}

function Details({ data, type }) {
  if (type === 'referral') return <>
    <h3>Referral {data.referral.referral_id}</h3>
    <p>Status <strong>{format(data.referral.status)}</strong></p>
    <h3>Doctor assignments</h3>
    {data.assignments.length ? data.assignments.map(item => <div key={item.assignment_id} className="assignment">
      <strong>{format(item.status)}</strong>
      <span>Assigned {date(item.assigned_at)}</span>
      <span>Response {date(item.responded_at)}</span>
      <span>Completed {date(item.completed_at)}</span>
    </div>) : <p>No doctor assigned.</p>}
    <History events={data.events} />
  </>
  const record = data.case
  return <>
    <div className="admin-heading">
      <h3>{services[record.service_type] ?? format(record.service_type)}</h3>
      <strong>{format(record.status)}</strong>
    </div>
    <p>{record.tracking_id} · Updated {date(record.updated_at)}</p>
    {data.tracking && <div className="tracking">
      <h3>Service progress</h3>
      <p>{data.tracking.status_message}</p>
      <p>{data.tracking.next_action}</p>
      {data.tracking.doctor_assignment_status && <strong>{format(data.tracking.doctor_assignment_status)}</strong>}
    </div>}
    <h3>Routing jobs</h3>
    {data.jobs.length ? data.jobs.map(job => <p key={job.job_id}>
      {format(job.status)} · {job.attempts} attempts
    </p>) : <p>No routing jobs recorded.</p>}
    <History events={data.history} />
  </>
}

function Lookup() {
  const [type, setType] = useState('case')
  const [id, setId] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = React.useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  function clear() {
    request.current?.abort()
    setData(null)
    setError('')
    setBusy(false)
  }

  async function search(event) {
    event.preventDefault()
    clear()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const path = encodeURIComponent(id.trim())
      const result = await read(type + '/' + path, controller.signal)
      if (type === 'case') {
        result.tracking = await read('status/' + path, controller.signal).catch(() => null)
      }
      const valid = type === 'case' ? result.case && Array.isArray(result.history) && Array.isArray(result.jobs)
        : result.referral && Array.isArray(result.assignments) && Array.isArray(result.events)
      if (!valid) throw new Error('Unexpected backend response.')
      if (!controller.signal.aborted) setData(result)
    } catch (error) {
      if (!controller.signal.aborted) setError(error.message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <section className="lookup">
    <div className="admin-heading">
      <h2>Track a request</h2>
      <div className="lookup-tabs">
        {['case', 'referral'].map(value => <button key={value} aria-pressed={type === value}
          onClick={() => { clear(); setType(value); setId('') }}>
          {value === 'case' ? 'Case' : 'Demo referral'}
        </button>)}
      </div>
    </div>
    <form onSubmit={search}>
      <label>{type === 'case' ? 'Tracking ID' : 'Referral ID'}
        <input value={id} required maxLength={100} autoComplete="off" pattern="[A-Za-z0-9_-]+"
          onChange={event => { clear(); setId(event.target.value) }} />
      </label>
      <button disabled={busy || !id.trim()}>{busy ? 'Searching…' : 'Look up'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {data && <Details data={data} type={type} />}
  </section>
}

export default function AdminPanel() {
  document.title = 'Automation | PLDHE'
  return <div className="admin">
    <header><div><img src={logo} alt="" />PLDHE <span>Admin</span></div><a href="/">Farmer app</a></header>
    <main>
      <h1>Automation</h1>
      <Queue />
      <Lookup />
    </main>
  </div>
}
