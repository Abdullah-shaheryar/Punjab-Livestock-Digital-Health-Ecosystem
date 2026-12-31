import React, { useEffect, useRef, useState } from 'react'
import { layouts } from './design.json'

const labels = {
  en: {
    hint: 'Use a photo of one cow. Show the whole body in good light.',
    choose: 'Choose a photo',
    frame: 'Frame the cow',
    capture: 'Capture photo',
    preview: 'Check the photo',
    check: 'Identify breed',
    processing: 'Checking the photo…',
    camera: 'Camera unavailable. Choose a photo from your gallery.',
    invalid_photo: 'Use a JPG, PNG or WebP photo up to 10 MB and 25 megapixels.',
    model_missing: 'The breed model file is missing. Ask the app administrator to install it.',
    failed: 'Could not check this photo. Please try again.',
    result: 'Breed estimate',
    unknown: 'Breed not confirmed',
    retry: 'Try a clearer photo of one cow from the side.',
    mix: 'Other possible breeds',
    scores: 'Scores show visual similarity, not ancestry.',
    milk: 'Estimated milk per day',
    litres: 'litres',
    guidance: 'Actual milk yield varies by animal.'
  },
  ur: {
    hint: 'اچھی روشنی میں ایک گائے کی پوری تصویر لیں۔',
    choose: 'تصویر چنیں',
    frame: 'پوری گائے دکھائیں',
    capture: 'تصویر لیں',
    preview: 'تصویر دیکھیں',
    check: 'نسل معلوم کریں',
    processing: 'تصویر دیکھی جا رہی ہے…',
    camera: 'کیمرا دستیاب نہیں۔ گیلری سے تصویر چنیں۔',
    invalid_photo: '۱۰ ایم بی اور ۲۵ میگا پکسل تک کی JPG، PNG یا WebP تصویر چنیں۔',
    model_missing: 'نسل کی شناخت کے لیے ماڈل فائل موجود نہیں۔ منتظم سے رابطہ کریں۔',
    failed: 'تصویر کی جانچ نہیں ہو سکی۔ دوبارہ کوشش کریں۔',
    result: 'نسل کا اندازہ',
    unknown: 'نسل کی تصدیق نہیں ہوئی',
    retry: 'ایک گائے کی پہلو سے صاف تصویر دوبارہ لیں۔',
    mix: 'دوسری ممکنہ نسلیں',
    scores: 'یہ شرح ظاہری مشابہت کی ہے، نسب کی نہیں۔',
    milk: 'روزانہ دودھ کا اندازہ',
    litres: 'لیٹر',
    guidance: 'ہر جانور کا دودھ مختلف ہو سکتا ہے۔'
  }
}

const urduNames = {
  'Friesian/HF type': 'فریزین / ایچ ایف',
  'Friesian cross': 'فریزین کراس',
  'Jersey cross': 'جرسی کراس',
  'Sahiwal zebu': 'ساہیوال',
  'Cholistani zebu': 'چولستانی',
  'Local zebu': 'مقامی زیبو',
  'Crossbred (mixed)': 'مخلوط نسل'
}

function Result({ result, language }) {
  const text = labels[language]
  const name = breed => language === 'ur' ? urduNames[breed] : breed
  return <section className="breed-result" aria-live="polite">
    <strong>{result.breed ? name(result.breed) : text.unknown} <bdi>{result.confidence}%</bdi></strong>
    {result.alternatives.length > 0 && <div>
      {text.mix}
      {result.alternatives.map(item => <div key={item.breed}>
        {name(item.breed)} <bdi>{item.score}%</bdi>
      </div>)}
    </div>}
    <small>{text.scores}</small>
    {result.milk ? <div>{text.milk} <strong><bdi>{result.milk}</bdi> {text.litres}</strong>
      <small>{text.guidance}</small></div> : <span>{text.retry}</span>}
  </section>
}

async function classify(photo, signal) {
  try {
    const { predictBreed } = await import('./breedModel.js')
    return await predictBreed(photo, signal)
  } catch {
    signal.throwIfAborted()
    const response = await fetch('/api/breed', {
      method: 'POST', headers: { 'Content-Type': photo.type }, body: photo, signal
    })
    if (!response.ok) throw new Error('Prediction failed')
    return response.json()
  }
}

export function BreedScreen({ screen, page, language, navigate, layer }) {
  const text = labels[language]
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const video = useRef(null)
  const input = useRef(null)
  const request = useRef(null)
  const previousPage = useRef(page)
  const content = screen.children.find(item => item.role === 'Content')
  const actions = screen.children.find(item => item.role === 'Actions')
  const [primary, secondary] = actions.children
  const camera = page === 16 && !photo
  const showResult = page === 18 && result && photo

  useEffect(() => {
    if (!photo) return
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  useEffect(() => {
    if (page === 15 || (page !== 18 && previousPage.current !== 18)) {
      setPhoto(null)
      setPreview('')
      setResult(null)
    }
    previousPage.current = page
    setReady(false)
    setError('')
    setBusy(false)
    return () => request.current?.abort()
  }, [page])

  useEffect(() => {
    if (!camera || error) return
    let stream
    let cancelled = false
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (cancelled || !video.current) return stream.getTracks().forEach(track => track.stop())
        video.current.srcObject = stream
        stream.getVideoTracks()[0].onended = () => {
          if (!cancelled) setError('camera')
        }
      } catch {
        if (!cancelled) setError('camera')
      }
    }
    open()
    return () => {
      cancelled = true
      stream?.getTracks().forEach(track => track.stop())
    }
  }, [camera, error])

  function choose(file) {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 10485760) {
      setError('invalid_photo')
      return
    }
    setPhoto(file)
    setError('')
    setResult(null)
  }

  function capture() {
    const feed = video.current
    if (!feed?.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = feed.videoWidth
    canvas.height = feed.videoHeight
    canvas.getContext('2d').drawImage(feed, 0, 0)
    canvas.toBlob(file => {
      if (video.current !== feed) return
      if (file) choose(file)
      else setError('failed')
    }, 'image/jpeg', 0.92)
  }

  async function identify() {
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const data = await classify(photo, controller.signal)
      if (controller.signal.aborted) return
      if (data.error) return setError(text[data.error] ? data.error : 'failed')
      if (!Array.isArray(data.alternatives) || !Number.isInteger(data.confidence) ||
          data.confidence < 0 || data.confidence > 100) throw new Error('Invalid response')
      setResult(data)
      navigate(language, 18)
    } catch {
      if (!controller.signal.aborted) setError('failed')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const title = showResult ? text.result : photo ? text.preview : camera && !error ? text.frame : text.choose
  const heading = content.children.find(item => item.text)
  const headingStyle = layouts[heading.layout]
  return <>
    {screen.children.filter(item => item !== content && item !== actions).map(item =>
      layer(item.role === 'Header' && page === 18
        ? { ...item, children: item.children.map(child => child.text ? { ...child, text: text.result } : child) }
        : item))}
    <div className="breed-content" style={layouts[content.layout]}>
      {page === 15 ? <>
        {content.children.slice(0, 3).map(layer)}
        <div className="breed-hint">{text.hint}</div>
      </> : <>
        <div className="copy" style={headingStyle}>{title}</div>
        {camera && !error && <video ref={video} onLoadedData={() => setReady(true)}
          autoPlay muted playsInline aria-label={text.frame} />}
        {photo && preview && error !== 'invalid_photo' && <img className={showResult ? 'result-photo' : ''} src={preview}
          alt={text.preview} onError={() => setError('invalid_photo')} />}
        {showResult ? <Result result={result} language={language} /> :
          <div className="breed-hint" role={error ? 'alert' : 'status'}>
            {error ? text[error] : busy ? text.processing : text.hint}
          </div>}
      </>}
    </div>
    <div style={layouts[actions.layout]}>
      {page === 15 || page === 18 ? layer(primary) : <button type="button" style={layouts[primary.layout]}
        disabled={busy || (camera && !error && !ready) || (photo && error === 'invalid_photo')}
        onClick={photo ? identify : camera && !error ? capture : () => input.current.click()}>
        {busy ? text.processing : photo ? text.check : camera && !error ? text.capture : text.choose}
      </button>}
      {photo && page !== 18 ? <button type="button" style={layouts[secondary.layout]}
        onClick={() => {
          setPhoto(null)
          setPreview('')
          setError('')
          setReady(false)
          setBusy(false)
          request.current?.abort()
        }}>{page === 16 ? text.capture : text.choose}</button> : layer(secondary)}
    </div>
    <input hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp"
      onChange={event => { choose(event.target.files[0]); event.target.value = '' }} />
  </>
}
