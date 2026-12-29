# Punjab Livestock Digital Health Ecosystem

This React frontend implements the V4 farmer screens in English and Urdu. The welcome screen offers Saraiki voice recording and transcription. The interface includes vet visits, vaccination requests, complaints, cattle weight and breed examples, and a farmer profile.

## Run locally

Install Node.js 22.12 or later and run these commands in the project folder.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Choose Urdu or English in the welcome header. The offline draft demonstration is available at `/#/en/23` and `/#/ur/23`.

## Saraiki voice notes

Use Python 3.12 and [uv](https://docs.astral.sh/uv/) to set up the local speech recognizer once. From the project folder in PowerShell, run

```powershell
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe -r speech/requirements.txt
.venv/Scripts/python.exe speech/transcribe.py --download
npm run dev
```

The download checks the SHA-256 of the 292 MB int8 ONNX archive before unpacking it into `.models/`. The runtime uses the original Python recognition modules from `saraiki-stt.zip` and Meta's omniASR CTC 300M v2 weights. The decoder restricts output to Saraiki characters. Accuracy varies, so review the text before continuing.

Open the app on localhost or HTTPS. Tap **Speak Saraiki** or choose **Record a voice note** in the vet flow. Allow microphone access, speak for up to 40 seconds and tap **Stop and transcribe**. Check voice note shows the editable, right-to-left transcript. The app sends audio to the same-origin Vite server for CPU inference. It does not write recordings or transcripts to disk. The corrected text stays in memory during request review. The existing demo draft stores only a sample ID.

The voice endpoint runs with `npm run dev` and `npm run preview`. A static deployment of `dist/` needs a separate server for `POST /api/transcribe`, which accepts mono 16 kHz little-endian float32 samples and returns JSON with a `text` field.

## Scope

The app uses sample data. It stores sample draft IDs in browser local storage. Location, camera, weight, breed and submission flows use demonstration screens.

The original V4 photos, icons and animated mascot are bundled in `src/assets/`. The two language layouts and their prototype links are defined in `src/design.json`.

## Verification

Run `npm run build` for a production build. Run `npm test` to check all 72 screens and the bilingual vet and voice flows in Chrome. Browser tests use a synthetic microphone and controlled responses. The test uses the default Windows Chrome installation. Set `CHROME_PATH` to your browser executable if installed elsewhere.
