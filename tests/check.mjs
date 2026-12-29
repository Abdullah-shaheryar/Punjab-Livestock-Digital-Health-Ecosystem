import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
await server.listen()
let browser
try {
 browser = await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true, args: ["--use-fake-device-for-media-stream"]})
 const page = await browser.newPage({viewport:{width:390,height:850}})
 const errors = []
 page.on('pageerror', e => errors.push(e.message))
 await page.goto(server.resolvedUrls.local[0])
 await page.waitForSelector('main')
 await page.evaluate(() => document.fonts.ready)
 const results=[]
 for (const language of ['en','ur']) {
   for(let id=0; id<36; id++){
     await page.evaluate(hash=>location.hash=hash,'/'+language+'/'+id)
     await page.waitForFunction(({language,id})=>document.documentElement.lang===language && document.title.startsWith(String(id).padStart(2,'0')), {language,id}, {timeout:2500})
     await page.evaluate(()=>document.fonts.ready)
     await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())))
     const findings=await page.evaluate(()=>{
       const root=document.querySelector('.screen')
       const bounds=root.getBoundingClientRect()
       const overflow=[...document.querySelectorAll('.copy')].filter(n=>n.scrollHeight>n.clientHeight+Math.ceil(parseFloat(getComputedStyle(n).fontSize)*0.55)||n.scrollWidth>n.clientWidth+2).map(n=>n.innerText)
       const outside=[...document.querySelectorAll('button')].filter(n=>{const r=n.getBoundingClientRect();return r.left<bounds.left-1||r.right>bounds.right+1||r.bottom>bounds.bottom+1}).map(n=>n.innerText)
       const artwork = [...document.images].filter(img => {
         const slot = img.parentElement.getBoundingClientRect()
         const actual = img.getBoundingClientRect()
         return !img.naturalWidth || Math.abs(actual.width - slot.width) > 1 ||
           (img.src.endsWith('.svg') && Math.abs(actual.height - slot.height) > 1)
       }).map(img => img.src)
       return {overflow,outside,artwork}
     })
     if (process.env.V4_PREVIEW && [0, 20, 32].includes(id)) {
       await page.locator('.screen').screenshot({path: 'tests/' + language + id + '.png', animations: 'disabled'})
     }
     if (id === 32) {
       assert.equal(await page.locator('nav').evaluate(n => getComputedStyle(n).backgroundColor), 'rgb(255, 255, 255)')
       assert.equal(await page.getByRole('button', {name: language === 'en' ? 'Urdu' : 'English', exact: true}).count(), 1)
     }
     if(findings.overflow.length||findings.outside.length||findings.artwork.length)results.push([language,id,findings])

   }
 }
 page.setDefaultTimeout(4000)
 await page.evaluate(() => location.hash = '/ur/32')
 await page.waitForFunction(() => document.title.startsWith('32'))
 for (const lang of ['en', 'ur']) {
   await page.getByRole('button', { name: lang === 'en' ? 'English' : 'Urdu', exact: true }).click()
   await page.waitForURL('**/#/' + lang + '/32')
   await page.waitForFunction(lang => document.documentElement.lang === lang, lang)
   await page.locator('[data-role="Help and complaints"]').click()
   await page.waitForURL('**/#/' + lang + '/0')
   for (const target of [1, 4, 5, 6, 8, 7]) {
     await page.locator('button[data-target="' + target + '"]').last().click()
     await page.waitForURL('**/#/' + lang + '/' + target)
   }
   await page.reload()
   await page.waitForSelector('nav')
   assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('pldhe:v4:sample-drafts'))), [8])
   await page.locator('nav button[data-target="32"]').click()
   await page.waitForURL('**/#/' + lang + '/32')
 }
 // A denied permission should leave the farmer on the recording screen with a way to retry.
 await page.evaluate(() => {
   location.hash = '/en/2'
   navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError') }
 })
 await page.locator('button[aria-pressed]').click()
 await page.waitForSelector('[role="alert"]')
 assert.match(await page.locator('[role="alert"]').innerText(), /microphone access/)
 await page.reload()
 // Use Chromium's synthetic microphone so tests never record the user's surroundings.
 await page.context().grantPermissions(['microphone'])
 for (const lang of ['en', 'ur']) {
   await page.evaluate(lang => location.hash = '/' + lang + '/32', lang)
   await page.waitForFunction(lang => document.documentElement.lang === lang, lang)
   await page.locator('[data-role="Voice CTA"]').click()
   await page.waitForURL('**/#/' + lang + '/2')
   const mic = page.locator('button[aria-pressed]')
   await mic.click()
   await page.waitForSelector('button[aria-pressed="true"]')
   await page.locator('[data-role="Back"]').click()
   await page.waitForURL('**/#/' + lang + '/1')
   await page.locator('button[data-target="2"]').click()
   await page.waitForURL('**/#/' + lang + '/2')
   await page.route('**/api/transcribe', route => route.fulfill({json: {text: ''}}))
   await mic.click()
   await page.waitForSelector('button[aria-pressed="true"]')
   await page.waitForFunction(() => document.querySelector('.voice-content button').innerText.includes('1 / 40'))
   await mic.click()
   await page.waitForSelector('[role="alert"]')
   await page.unroute('**/api/transcribe')
   const sample = 'میݙی ڳاں بیمار ہے'
   await page.route('**/api/transcribe', async route => {
     const request = route.request()
     assert.equal(request.method(), 'POST')
     assert.equal(request.headers()['content-type'], 'application/octet-stream')
     const samples = request.postDataBuffer()
     assert.ok(samples.length > 16000 && samples.length <= 2560000)
     await route.fulfill({json: {text: sample}})
   })
   await mic.click()
   await page.waitForSelector('button[aria-pressed="true"]')
   await page.waitForFunction(() => document.querySelector('.voice-content button').innerText.includes('1 / 40'))
   await mic.click()
   await page.waitForURL('**/#/' + lang + '/3')
   const note = page.locator('textarea')
   assert.equal(await note.inputValue(), sample)
   assert.equal(await note.getAttribute('dir'), 'rtl')
   await note.fill('')
   assert.ok(await page.locator('button:disabled').isVisible())
   await note.fill(sample + '۔')
   await page.locator('.voice-content + div button').first().click()
   await page.waitForURL('**/#/' + lang + '/4')
   await page.locator('button[data-target="5"]').click()
   await page.waitForURL('**/#/' + lang + '/5')
   assert.equal(await page.locator('.review-transcript').innerText(), sample + '۔')
   await page.unroute('**/api/transcribe')
 }
 await page.setViewportSize({width:320,height:740})
 await page.evaluate(()=>location.hash='/en/32')
 await page.waitForFunction(()=>document.documentElement.lang==='en')
 const small = await page.evaluate(() => [document.body.scrollWidth, document.querySelector('.screen').getBoundingClientRect().width])
 assert.deepEqual(small, [320, 320])
 assert.deepEqual(errors, [])
 assert.deepEqual(results, [])
 console.log('Passed 72 screen checks, bilingual vet and voice flows and 320px layout check.')
} finally {await browser?.close(); await server.close()}
