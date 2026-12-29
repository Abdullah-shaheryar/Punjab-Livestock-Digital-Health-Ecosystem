import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/noto-sans-arabic'
import './app.css'
import { layouts, screens } from './design.json'
import { readRoute, saveDraft, savedDrafts, routeFor } from './navigation.js'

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

function Artwork({ item, language, style, navigate }) {
  const src = localAssets['/src/assets/' + item.asset]
  const name = item.asset.split('.')[0]
  const description = imageNames[name]?.[language === 'ur' ? 1 : 0]
  const photo = Boolean(description)
  if (!src) {
    if (name === 'PhotoHero') {
      const services = screens[language][0].children.find(node => node.role === 'Content')
      return <div className="quick-actions" style={style}>
        {services.children.filter(node => [1, 9].includes(node.to)).map(node =>
          <button key={node.to} type="button" onClick={() => navigate(language, node.to)}>
            {node.children.find(child => child.text).text}
          </button>)}
      </div>
    }
    return <span aria-hidden="true" data-role={item.role}
      className={photo ? 'photo-fallback' : 'missing-art'} style={style} />
  }
  return <span className="artwork" data-role={item.role} style={style}>
    <img alt={description ?? ''} src={src} style={item.offset == null
      ? { objectFit: photo ? 'cover' : 'contain' }
      : { height: 'auto', top: item.offset + '%' }} />
  </span>
}

function Layer({ item, language, navigate, parent }) {
  const style = layouts[item.layout]
  const rtl = language === 'ur'
  const isLanguage = item.text === 'Urdu' || (item.text === 'English' && parent === 'Header')
  const action = item.to !== undefined || isLanguage
  const label = {
    Back: rtl ? 'واپس جائیں' : 'Back',
    'Open service menu': rtl ? 'سہولتیں' : 'Services',
    'Floating Saraiki assistant': rtl ? 'سرائیکی مدد' : 'Saraiki assistant'
  }[item.role]
  if (item.asset) return <Artwork item={item} language={language} style={style} navigate={navigate} />
  const children = item.children?.map((child, index) =>
    <Layer key={index} item={child} language={language} navigate={navigate} parent={item.role} />)
  const content = item.text ?? children
  const className = item.text ? 'copy' : 'group'
  if (action) {
    const target = isLanguage ? 32 : item.to
    const nextLang = isLanguage ? (rtl ? 'en' : 'ur') : language
    return <button type="button" className={className} data-role={item.role} style={style} aria-label={label}
      data-target={target} onClick={() => navigate(nextLang, target)}>
      {content}
      {label && <span className="control-label">{label}</span>}
    </button>
  }
  const Tag = item.role === 'Bottom bar' || item.role === 'Bottom navigation' ? 'nav' : 'div'
  return <Tag style={style} className={className} data-role={item.role}>{content}</Tag>
}

function App() {
  const [route, setRoute] = useState(readRoute)
  const [drafts, setDrafts] = useState(savedDrafts)
  const [storageError, setStorageError] = useState(false)
  const { language, page } = route
  const screen = screens[language][page]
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
    const saved = saveDraft(target)
    setStorageError(saved === false)
    if (saved === false) return
    if (saved) setDrafts(saved)
    window.location.hash = routeFor(lang, target)
  }

  return <main tabIndex={-1} className="phone" aria-label={screen.role}
    style={{ '--width': width, '--height': height }}>
    <div className={Object.keys(localAssets).length ? "screen" : "screen text-only"} style={{ ...layouts[screen.layout], width, height }}>
      {screen.children.map((item, index) =>
        <Layer key={index} item={item} language={language} navigate={navigate} />)}
      {storageError && <output className="storage-error" role="alert">
        {language === 'ur' ? 'مسودہ محفوظ نہیں ہوا۔ دوبارہ کوشش کریں۔' : 'Draft could not be saved. Try again.'}
      </output>}
      {page === 7 && drafts.length > 0 && <output className="draft-count">
        {language === 'ur' ? 'اس فون پر محفوظ' : 'Saved on this device'} · {drafts.length}
      </output>}
    </div>
  </main>
}

createRoot(document.getElementById('root')).render(<App />)
