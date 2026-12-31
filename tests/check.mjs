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
 await page.goto(server.resolvedUrls.local[0], { timeout: 60000 })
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
     if (id === 2 || id === 17) {
       const action = page.locator('.voice-content + div, .breed-content + div').locator('button').first()
       assert.equal(await action.evaluate(n => getComputedStyle(n).color), 'rgb(255, 255, 255)')
     }
     if (id === 18) assert.ok(await page.locator('[data-role="Header"]').isVisible())
     if (id === 32) {
       assert.equal(await page.locator('nav').evaluate(n => getComputedStyle(n).backgroundColor), 'rgb(255, 255, 255)')
       assert.equal(await page.getByRole('button', {name: language === 'en' ? 'Urdu' : 'English', exact: true}).count(), 1)
     }
     if(findings.overflow.length||findings.outside.length||findings.artwork.length)results.push([language,id,findings])

   }
 }
 page.setDefaultTimeout(12000)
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
   await page.waitForFunction(() => document.querySelector('.voice-content button').innerText.includes('1 / 20'))
   await mic.click()
   await page.waitForSelector('[role="alert"]')
   await page.unroute('**/api/transcribe')
   const sample = 'میݙی ڳاں بیمار ہے'
   await page.route('**/api/transcribe', async route => {
     const request = route.request()
     assert.equal(request.method(), 'POST')
     assert.equal(request.headers()['content-type'], 'application/octet-stream')
     const samples = request.postDataBuffer()
     assert.ok(samples.length > 16000 && samples.length <= 1280000)
     await route.fulfill({json: {text: sample}})
   })
   await mic.click()
   await page.waitForSelector('button[aria-pressed="true"]')
   await page.waitForFunction(() => document.querySelector('.voice-content button').innerText.includes('1 / 20'))
   await mic.click()
   await page.waitForURL('**/#/' + lang + '/3')
   const note = page.locator('textarea')
   assert.equal(await note.inputValue(), sample)
   assert.equal(await note.getAttribute('dir'), 'rtl')
   await note.fill('')
   assert.equal(await page.locator('button:disabled').count(), 2)
   await note.fill(sample + '۔')
   await page.locator('.ask-agent').click()
   await page.waitForSelector('.agent-reply', {timeout: 12000})
   assert.equal(await page.locator('.agent-reply p').getAttribute('lang'), 'skr-Arab')
   await note.fill('ساہ نئیں')
   assert.equal(await page.locator('.agent-reply').count(), 0)
   await page.locator('.ask-agent').click()
   await page.waitForSelector('.agent-reply', {timeout: 12000})
   assert.ok(await page.locator('.agent-review strong[role="alert"]').isVisible())
   await note.fill(sample + '۔')
   await page.locator('.voice-content + div button').first().click()
   await page.waitForURL('**/#/' + lang + '/4')
   await page.locator('button[data-target="5"]').click()
   await page.waitForURL('**/#/' + lang + '/5')
   assert.equal(await page.locator('.review-transcript').innerText(), sample + '۔')
   await page.locator('button[data-target="6"]').click()
   await page.locator('button[data-target="8"]').click()
   assert.equal(await page.locator('.review-transcript').innerText(), sample + '۔')
   assert.ok(await page.evaluate(() => !JSON.stringify(localStorage).includes('بیمار')))
   await page.unroute('**/api/transcribe')
 }
 const unconfirmed = await page.request.post(server.resolvedUrls.local[0] + 'api/answer', {
   data: { transcript: 'بیمار', confirmed: false }
 })
 assert.equal(unconfirmed.status(), 422)
 await page.context().grantPermissions(['camera'])
 // Check real browser inference before exercising the server fallback.
 const browserPage = await browser.newPage({viewport: {width: 360, height: 800}})
 await browserPage.goto(server.resolvedUrls.local[0] + '#/en/17')
 await browserPage.route('**/api/breed', route => route.abort())
 await browserPage.locator('input[type="file"]').setInputFiles('src/assets/PhotoWeight.png')
 await browserPage.waitForSelector('.breed-content img')
 await browserPage.locator('.breed-content + div button').first().click()
 await browserPage.waitForSelector('.breed-result', {timeout: 45000})
 assert.match(await browserPage.locator('.breed-result').innerText(), /Sahiwal zebu 63%/)
 await browserPage.close()
 await page.route('**/models/breed_model.onnx', route => route.abort())
 page.setDefaultTimeout(12000)
 for (const language of ['en', 'ur']) {
   await page.evaluate(lang => location.hash = '/' + lang + '/15', language)
   await page.waitForFunction(lang => document.documentElement.lang === lang && document.title.startsWith('15'), language)
   await page.locator('button[data-target="17"]').click()
   await page.locator('input[type="file"]').setInputFiles('src/assets/PhotoWeight.png')
   await page.waitForSelector('.breed-content img')
   const submit = page.locator('.breed-content + div button').first()
   await page.route('**/api/breed', route => route.fulfill({json: {error: 'model_missing'}}))
   await submit.click()
   await page.waitForSelector('.breed-hint[role="alert"]')
   await page.unroute('**/api/breed')
   await page.locator('.breed-content + div button').last().click()
   await page.locator('input[type="file"]').setInputFiles('src/assets/PhotoWeight.png')
   await page.waitForSelector('.breed-content img')
   await page.route('**/api/breed', async route => {
     assert.equal(route.request().headers()['content-type'], 'image/png')
     await route.fulfill({json: { breed: 'Crossbred (mixed)', confidence: 70,
       alternatives: [{breed: 'Friesian cross', score: 15}], milk: '15-20' }})
   })
   await submit.click()
   await page.waitForSelector('.breed-result')
   assert.match(await page.locator('.breed-result').innerText(), /15-20/)
   await page.unroute('**/api/breed')
   await page.locator('button[data-target="15"]').first().click()
   await page.locator('button[data-target="16"]').click()
   await page.waitForSelector('.breed-content video')
   await submit.click()
   await page.waitForSelector('.breed-content img')
   await page.route('**/api/breed', async route => {
     assert.equal(route.request().headers()['content-type'], 'image/jpeg')
     await route.fulfill({json: {breed: null, confidence: 51, alternatives: [], milk: null}})
   })
   await submit.click()
   await page.waitForSelector('.breed-result')
   assert.match(await page.locator('.breed-result').innerText(), /51%/)
   await page.unroute('**/api/breed')
 }
 await page.unroute('**/models/breed_model.onnx')
 await page.setViewportSize({width:320,height:740})
 await page.evaluate(()=>location.hash='/en/32')
 await page.waitForFunction(()=>document.documentElement.lang==='en')
 const small = await page.evaluate(() => [document.body.scrollWidth, document.querySelector('.screen').getBoundingClientRect().width])
 assert.deepEqual(small, [320, 320])
 assert.deepEqual(errors, [])
 assert.deepEqual(results, [])
 const admin = await browser.newPage({viewport: {width: 320, height: 760}})
 await admin.route('**/api/admin/queue', route => route.fulfill({json: {
   queue: {queued: 1, running: 2, retrying: 0, succeeded: 5, failed: 1}
 }}))
 await admin.route('**/api/admin/case/TEST-1', route => route.fulfill({json: {
   case: {service_type: 'sick_animal', tracking_id: 'TEST-1', status: 'routed'},
   jobs: [], history: []
 }}))
 await admin.route('**/api/admin/status/TEST-1', route => route.fulfill({json: {
   status_message: 'Routed', next_action: 'Awaiting review'
 }}))
 await admin.goto(server.resolvedUrls.local[0] + 'admin')
 await admin.waitForSelector('.queue-grid [data-stage="queued"] strong')
 await admin.locator('input').fill('TEST-1')
 await admin.getByRole('button', {name: 'Look up'}).click()
 await admin.waitForSelector('.tracking')
 assert.equal(await admin.locator('.queue-grid [data-stage="queued"] strong').innerText(), '1')
 assert.ok(await admin.evaluate(() => document.body.scrollWidth <= innerWidth))
 await admin.close()
 console.log('Passed 72 screen checks, bilingual vet, voice, agent and breed flows and 320px layout check. Verified browser ONNX inference and admin tracking.')
} finally {await browser?.close(); await server.close()}
