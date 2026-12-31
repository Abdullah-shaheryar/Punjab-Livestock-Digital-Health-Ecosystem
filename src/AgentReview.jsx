import React, { useEffect, useRef, useState } from 'react'

const labels = {
  en: {
    ask: 'Confirm and ask the Saraiki agent',
    busy: 'Checking your question…',
    error: 'The agent is unavailable. Try again.',
    urgent: 'Urgent. Contact a veterinarian now.',
    review: 'Draft reply for veterinary review',
    source: 'Reference',
    edit: 'Edit question',
    suggest: 'Suggested spelling',
    intake: 'Check service type online',
    consent: 'This sends your confirmed text to the configured AI provider. Remove personal details first.',
    services: { sick_animal: 'Vet visit', vaccination: 'Vaccination', complaint: 'Complaint', unknown: 'More details needed' },
    limit: 'Enter 2 to 600 characters.'
  },
  ur: {
    ask: 'تصدیق کریں اور سرائیکی معاون سے پوچھیں',
    busy: 'سوال دیکھا جا رہا ہے…',
    error: 'معاون دستیاب نہیں۔ دوبارہ کوشش کریں۔',
    urgent: 'فوری طور پر جانوروں کے ڈاکٹر سے رابطہ کریں۔',
    review: 'ڈاکٹر کی تصدیق کے لیے ابتدائی جواب',
    source: 'حوالہ',
    edit: 'سوال بدلیں',
    suggest: 'تجویز کردہ املا',
    intake: 'آن لائن سہولت معلوم کریں',
    consent: 'تصدیق شدہ تحریر آن لائن معاون کو بھیجی جائے گی۔ پہلے ذاتی معلومات ہٹا دیں۔',
    services: { sick_animal: 'ڈاکٹر کا دورہ', vaccination: 'ویکسین', complaint: 'شکایت', unknown: 'مزید تفصیل درکار ہے' },
    limit: '۲ سے ۶۰۰ حروف لکھیں۔'
  }
}

export function AgentReview({ language, note, onEdit, label }) {
  const text = labels[language]
  const [answer, setAnswer] = useState(null)
  const [online, setOnline] = useState(false)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const request = useRef(null)
  const editor = useRef(null)
  const question = note.text.trim()
  const valid = question.length >= 2 && question.length <= 600

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/intake', { signal: controller.signal })
      .then(response => response.json())
      .then(data => setOnline(data.enabled === true))
      .catch(() => setOnline(false))
    return () => {
      controller.abort()
      request.current?.abort()
    }
  }, [])

  function reset() {
    request.current?.abort()
    setBusy(false)
    setError(false)
    setAnswer(null)
  }

  async function ask(intake = false) {
    if (!valid || busy) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(false)
    try {
      const response = await fetch(intake ? '/api/intake' : '/api/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: question, confirmed: true }),
        signal: controller.signal
      })
      if (!response.ok) throw new Error('Agent unavailable')
      const result = await response.json()
      if (intake ? !text.services[result.service] : !result.answer?.trim()) throw new Error('Invalid reply')
      if (!controller.signal.aborted) setAnswer(result)
    } catch {
      if (!controller.signal.aborted) setError(true)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <section className="agent-review">
    <textarea ref={editor} aria-label={label} dir="rtl" lang="skr-Arab" maxLength={600} value={note.text}
      onChange={event => { reset(); onEdit(event.target.value) }} />
    {(note.urgent || answer?.urgent) && <strong role="alert">{text.urgent}</strong>}
    {answer ? <div className="agent-reply" role="status">
      <span>{answer.service ? text.services[answer.service] : text.review}</span>
      <p dir="rtl" lang="skr-Arab">{answer.question || answer.answer}</p>
      {answer.source && <a href={answer.source} target="_blank" rel="noreferrer">{text.source}</a>}
      <button type="button" onClick={() => { reset(); editor.current.focus() }}>{text.edit}</button>
    </div> : <>
      {note.suggestions?.length > 0 && <div className="suggestions">
        {text.suggest}
        {note.suggestions.map(({ original, proposed }) =>
          <button type="button" key={original} dir="rtl" lang="skr-Arab"
            onClick={() => { reset(); onEdit(note.text.replace(original, proposed)) }}>
            {original} ← {proposed}
          </button>)}
      </div>}
      {error && <span role="alert">{text.error}</span>}
      {question && !valid && <span role="alert">{text.limit}</span>}
      <button type="button" className="ask-agent" disabled={busy || !valid} onClick={() => ask()}>
        {busy ? text.busy : text.ask}
      </button>
      {online && <>
        <small>{text.consent}</small>
        <button type="button" disabled={busy || !valid} onClick={() => ask(true)}>{text.intake}</button>
      </>}
    </>}
  </section>
}
