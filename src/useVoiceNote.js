import { useEffect, useRef, useState } from 'react'

const secondsLimit = 20
const sampleRate = 16000

const messages = {
  en: {
    ready: 'Speak in Saraiki',
    start: 'Start recording',
    opening: 'Allow microphone access',
    recording: 'Recording',
    stop: 'Stop and transcribe',
    processing: 'Transcribing your voice…',
    hint: 'Speak clearly for up to 20 seconds. Check the text before continuing.',
    denied: 'Allow microphone access in your browser, then try again.',
    unavailable: 'Use a browser with a microphone on HTTPS or localhost.',
    empty: 'No speech detected. Please speak closer to the microphone and try again.',
    failed: 'Transcription is unavailable. Please try again or type your note.',
    edit: 'Check the Saraiki text. You can correct mistakes here.',
    type: 'Type your note',
    retry: 'Record again',
    label: 'Saraiki transcript'
  },
  ur: {
    ready: 'سرائیکی میں بات کریں',
    start: 'ریکارڈنگ شروع کریں',
    opening: 'مائیک کی اجازت دیں',
    recording: 'ریکارڈنگ جاری ہے',
    stop: 'روکیں اور تحریر دیکھیں',
    processing: 'آواز کو تحریر میں بدلا جا رہا ہے…',
    hint: 'بیس سیکنڈ تک صاف بولیں۔ آگے بڑھنے سے پہلے تحریر دیکھیں۔',
    denied: 'براؤزر میں مائیک کی اجازت دیں اور دوبارہ کوشش کریں۔',
    unavailable: 'مائیک والا براؤزر محفوظ کنکشن پر کھولیں۔',
    empty: 'آواز سنائی نہیں دی۔ مائیک کے قریب بول کر دوبارہ کوشش کریں۔',
    failed: 'آواز کو تحریر میں نہیں بدل سکے۔ دوبارہ کوشش کریں یا پیغام لکھیں۔',
    edit: 'سرائیکی تحریر دیکھیں۔ غلطی ہو تو یہاں درست کریں۔',
    type: 'پیغام لکھیں',
    retry: 'دوبارہ ریکارڈ کریں',
    label: 'سرائیکی تحریر'
  }
}

async function transcribe(blob, signal) {
  const context = new AudioContext()
  let audio
  try {
    audio = await context.decodeAudioData(await blob.arrayBuffer())
  } finally {
    await context.close()
  }
  const frames = Math.min(secondsLimit * sampleRate, Math.ceil(audio.duration * sampleRate))
  const mono = new OfflineAudioContext(1, frames, sampleRate)
  const source = mono.createBufferSource()
  source.buffer = audio
  source.connect(mono.destination)
  source.start()
  const samples = (await mono.startRendering()).getChannelData(0)
  const response = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: samples,
    signal
  })
  if (!response.ok) throw new Error('Transcription failed')
  const result = await response.json()
  return { ...result, text: result.text.trim() }
}

export function useVoiceNote(language, onTranscript) {
  const [status, setStatus] = useState('ready')
  const [seconds, setSeconds] = useState(0)
  const active = useRef(null)
  const text = messages[language]

  function release(session) {
    clearInterval(session.timer)
    session.stream?.getTracks().forEach(track => track.stop())
  }

  useEffect(() => () => {
    const session = active.current
    if (!session) return
    active.current = null
    session.controller.abort()
    release(session)
  }, [])

  function fail(session, reason) {
    if (active.current !== session) return
    active.current = null
    release(session)
    setStatus(reason)
  }

  function stop() {
    const session = active.current
    if (session?.recorder?.state !== 'recording') return
    setStatus('processing')
    session.recorder.stop()
    release(session)
  }

  async function start() {
    if (active.current) return
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setStatus('unavailable')
      return
    }
    const session = { controller: new AbortController() }
    active.current = session
    setStatus('opening')
    setSeconds(0)
    try {
      session.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (active.current !== session) return release(session)
      const recorder = new MediaRecorder(session.stream)
      session.recorder = recorder
      const chunks = []
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data)
      }
      recorder.onerror = () => fail(session, 'failed')
      recorder.onstop = async () => {
        if (active.current !== session) return
        release(session)
        setStatus('processing')
        try {
          if (!chunks.length) return fail(session, 'empty')
          const result = await transcribe(new Blob(chunks, { type: recorder.mimeType }), session.controller.signal)
          if (active.current !== session) return
          if (!result.text) return fail(session, 'empty')
          active.current = null
          onTranscript(result)
        } catch {
          fail(session, 'failed')
        }
      }
      recorder.start()
      setStatus('recording')
      const started = performance.now()
      session.timer = setInterval(() => {
        const elapsed = Math.floor((performance.now() - started) / 1000)
        setSeconds(elapsed)
        if (elapsed >= secondsLimit) stop()
      }, 250)
    } catch (error) {
      fail(session, error.name === 'NotAllowedError' ? 'denied' : 'unavailable')
    }
  }

  const recording = status === 'recording'
  const busy = status === 'opening' || status === 'processing'
  const error = !busy && !recording && status !== 'ready'
  return {
    text,
    recording,
    busy,
    action: recording ? stop : start,
    button: recording ? text.stop : busy ? text[status] : text.start,
    title: recording ? text.recording + ' · ' + seconds + ' / ' + secondsLimit : busy ? text[status] : text.ready,
    notice: error ? text[status] : text.hint,
    error
  }
}
