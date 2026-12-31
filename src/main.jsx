import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-arabic'
import './app.css'
import { BreedScreen } from './BreedScreen.jsx'
import { AgentReview } from './AgentReview.jsx'
import { useVoiceNote } from './useVoiceNote.js'
import { layouts, screens } from './design.json'
import { readRoute, saveDraft, routeFor } from './navigation.js'

const localAssets = import.meta.glob('/src/assets/*', { eager: true, query: '?url', import: 'default' })
const imageNames = {
  PhotoHero: ['Livestock care', 'مویشیوں کی دیکھ بھال'],
  PhotoDoctor: ['Vet visit', 'ڈاکٹر کا دورہ'],
  PhotoVaccine: ['Vaccination', 'ویکسین'],
  PhotoComplaint: ['Report a problem', 'شکایت درج کریں'],
  PhotoWeight: ['Cattle weight', 'مویشی کا وزن'],
  PhotoBreed: ['Cattle breed', 'مویشی کی نسل'],
  PhotoFarmer: ['Guest farmer', 'مہمان کسان']
}

function Artwork({ item, language, style }) {
  const src = localAssets['/src/assets/' + item.asset]
  const name = item.asset.split('.')[0]
  const description = imageNames[name]?.[language === 'ur' ? 1 : 0]
  const photo = Boolean(description)
  if (!src) throw new Error('Missing V4 asset ' + item.asset)
  return <span className="artwork" data-role={item.role} style={style}>
    <img alt={description ?? ''} src={src} style={item.offset == null
      ? { objectFit: photo ? 'cover' : 'contain' }
      : { height: (100 * style.width / style.height) + '%', top: item.offset + '%' }} />
  </span>
}

function Layer({ item, language, navigate, parent, transcript }) {
  const style = layouts[item.layout]
  const rtl = language === 'ur'
  const isLanguage = item.text === 'Urdu' || (item.text === 'English' && parent === 'Header')
  const action = item.to !== undefined || isLanguage
  const label = {
    Back: rtl ? 'واپس جائیں' : 'Back',
    'Open service menu': rtl ? 'سہولتیں' : 'Services',
    'Floating Saraiki assistant': rtl ? 'سرائیکی مدد' : 'Saraiki assistant'
  }[item.role]
  if (item.asset) return <Artwork item={item} language={language} style={style} />
  if (item.role === 'What you said' && transcript) {
    const [label, sample] = item.children
    return <div style={style} data-role={item.role}>
      <Layer item={label} language={language} navigate={navigate} />
      <div className="review-transcript" style={layouts[sample.layout]} tabIndex={0}
        lang="skr-Arab" dir="rtl">{transcript}</div>
    </div>
  }
  const children = item.children?.map((child, index) =>
    <Layer key={index} item={child} language={language} navigate={navigate} parent={item.role} transcript={transcript} />)
  const content = parent === 'Notice' && transcript && item.text
    ? (rtl ? 'یہ مسودہ صرف اس سیشن میں رہے گا۔ درخواست نہیں بھیجی گئی۔'
      : 'This draft stays in this session. No request has been sent.')
    : item.text ?? children
  const textStyle = rtl && item.text && /^[A-Za-z]+$/.test(item.text)
    ? { ...style, fontFamily: "'Inter Variable', sans-serif" }
    : style
  const className = item.text ? 'copy' : 'group'
  if (action) {
    const voiceEntry = ['Voice CTA', 'Tab · Voice', 'Floating Saraiki assistant'].includes(item.role)
    const target = isLanguage ? 32 : voiceEntry ? 2 : item.to
    const nextLang = isLanguage ? (rtl ? 'en' : 'ur') : language
    return <button type="button" className={className} data-role={item.role} style={textStyle} aria-label={label}
      data-target={target} onClick={() => navigate(nextLang, target)}>
      {content}
      {label && <span className="control-label">{label}</span>}
    </button>
  }
  const Tag = item.role === 'Bottom bar' || item.role === 'Bottom navigation' ? 'nav' : 'div'
  return <Tag style={textStyle} className={className} data-role={item.role}>{content}</Tag>
}

function VoiceScreen({ screen, language, navigate, note, setNote, review }) {
  const voice = useVoiceNote(language, result => {
    setNote(result)
    navigate(language, 3)
  })
  const { text } = voice
  const content = screen.children.find(item => item.role === 'Content')
  const actions = screen.children.find(item => item.role === 'Actions')
  const [primary, secondary] = actions.children
  const [title, description, panel, notice] = content.children
  const layer = item => <Layer item={item} language={language} navigate={navigate} />

  return <>
    {screen.children.filter(item => item !== content && item !== actions).map(item =>
      <Layer key={item.role} item={item} language={language} navigate={navigate} />)}
    <div style={layouts[content.layout]} className="voice-content">
      {layer(title)}
      {review ? <AgentReview language={language} note={note} label={text.label}
        onEdit={value => setNote({ text: value })} /> : <>
        {layer(description)}
        <button type="button" style={layouts[panel.layout]} onClick={voice.action}
          disabled={voice.busy} aria-label={voice.button} aria-pressed={voice.recording}>
          {layer(panel.children[0])}
          <span role="status" style={layouts[panel.children[1].layout]}>{voice.title}</span>
        </button>
        <div style={layouts[notice.layout]} role={voice.error ? 'alert' : 'status'}>
          <div style={layouts[notice.children[0].layout]} className="copy">{voice.notice}</div>
        </div>
      </>}
    </div>
    <div style={layouts[actions.layout]}>
      <button type="button" style={layouts[primary.layout]}
        disabled={review ? !note.text.trim() : voice.busy}
        onClick={review ? () => navigate(language, 4) : voice.action}>
        {review ? layer(primary.children[0]) : voice.button}
      </button>
      {review ? <button type="button" style={layouts[secondary.layout]}
        onClick={() => navigate(language, 2)}>{text.retry}</button> : !voice.busy && !voice.recording
        ? <button type="button" style={layouts[secondary.layout]}
            onClick={() => { setNote({ text: '' }); navigate(language, 3) }}>{text.type}</button>
        : layer(secondary)}
    </div>
  </>
}

function App() {
  const [route, setRoute] = useState(readRoute)
  const [note, setNote] = useState({ text: '' })
  const [voiceDrafts, setVoiceDrafts] = useState({})
  const [storageError, setStorageError] = useState(false)
  const { language, page } = route
  const screen = screens[language][page]
  const reviewNote = [5, 25].includes(page) ? note.text
    : voiceDrafts[page === 6 ? 8 : page === 30 ? 31 : page]
  const width = page === 32 ? 375 : 360
  const height = page === 32 ? 812 : 800

  useEffect(() => {
    const change = () => setRoute(readRoute())
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])

  useEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr'
    document.title = screen.role + ' | PLDHE'
    window.scrollTo(0, 0)
    document.querySelector('main')?.focus({ preventScroll: true })
  }, [screen, language])

  function navigate(lang, target) {
    if (target === 1 || target === 32 || target === 0) setNote({ text: '' })
    if (target === 24 && page === 31) setNote({ text: voiceDrafts[31] ?? '' })
    const draft = target === 6 ? 8 : target === 30 ? 31 : null
    const saved = draft && note.text ? true : saveDraft(target)
    if (draft && saved) setVoiceDrafts(previous => ({ ...previous, [draft]: note.text }))
    setStorageError(saved === false)
    if (saved === false) return
    window.location.hash = routeFor(lang, target)
  }

  return <main tabIndex={-1} className="phone" aria-label={screen.role}
    style={{ '--width': width, '--height': height }}>
    <div className="screen" style={{ ...layouts[screen.layout], width, height }}>
      {page >= 15 && page <= 18
        ? <BreedScreen screen={screen} page={page} language={language} navigate={navigate}
            layer={item => <Layer key={item.role ?? item.layout} item={item} language={language} navigate={navigate} />} />
        : page === 2 || page === 3
        ? <VoiceScreen key={page} screen={screen} language={language} navigate={navigate}
            note={note} setNote={setNote} review={page === 3} />
        : screen.children.map((item, index) =>
            <Layer key={index} item={item} language={language} navigate={navigate} transcript={reviewNote} />)}
      {storageError && <output className="storage-error" role="alert">
        {language === 'ur' ? 'مسودہ محفوظ نہیں ہوا۔ دوبارہ کوشش کریں۔' : 'Draft could not be saved. Try again.'}
      </output>}

    </div>
  </main>
}

const root = createRoot(document.getElementById('root'))
if (window.location.pathname === '/admin' || window.location.pathname === '/admin/') {
  import('./AdminPanel.jsx').then(({ default: AdminPanel }) => root.render(<AdminPanel />))
} else {
  root.render(<App />)
}
