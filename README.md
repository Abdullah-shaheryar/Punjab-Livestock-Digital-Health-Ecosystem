# Punjab Livestock Digital Health Ecosystem

This React frontend implements the V4 farmer screens in English and Urdu. The welcome screen offers Saraiki voice recording, transcription and a supervised veterinary assistant. The interface includes vet visits, vaccination requests, complaints, cattle weight and breed examples, and a farmer profile.

## Run locally

Install Node.js 22.12 or later and run these commands in the project folder.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Choose Urdu or English in the welcome header. The offline draft demonstration is available at `/#/en/23` and `/#/ur/23`.

## Saraiki veterinary agent

Use Python 3.12 and [uv](https://docs.astral.sh/uv/) to set up the local agent once. From the project folder in PowerShell, run the following commands. Adjust the ZIP path if needed.

```powershell
uv venv --python 3.12 .venv
uv pip install --python .venv/Scripts/python.exe -r speech/requirements.txt
.venv/Scripts/python.exe speech/install_agent.py "$env:USERPROFILE/Downloads/Saraiki-Automated-Agent.zip"
npm run dev
```

The installer verifies the ONNX weights, token map and decoder against the supplied Livestock v2 Agricultural hashes. It stores these files and the original license and attribution notices under `.models/livestock-v2-agri/`. The model remains local. The agent uses the provided glossary and ten veterinary cards for local retrieval. The optional Qwen selector, experimental Whisper adapter and speech synthesis are outside this setup.

Tap **Speak Saraiki** or **Record a voice note**. Record up to 20 seconds, or choose **Type your note**. On **Check voice note**, correct the text and verify the animal, symptoms and any negation. Select **Confirm and ask the Saraiki agent** to get a draft reply. Editing clears the reply. You can continue to the vet request review. The agent's clinical review is pending and its accuracy on spontaneous farmer speech is unmeasured. Use it under veterinary supervision.

The Vite development and preview servers process one request at a time. Audio and text stay in memory. Microphone access requires localhost or HTTPS. A static deployment needs a separate backend for these endpoints.

- `POST /api/transcribe` accepts 0.5–20 seconds of mono 16 kHz little-endian float32 audio and returns the transcript, suggestions and urgency flag.
- `POST /api/answer` accepts JSON with a 2–600 character `transcript` and `confirmed: true`. It returns a Saraiki reply, urgency flag, source and review status.

## Cattle breed identification

The browser runs the supplied seven-class ONNX graph and its companion weights from `public/models/` with ONNX Runtime Web. Both are bundled in the app. The first prediction loads the runtime and model. The browser uses the same 224 × 224 antialiased resize, channel normalization, class ordering and confidence rules as the PyTorch predictor.

The optional CPU fallback uses the [PLDHE breed model](https://github.com/syedMoeenhaider/Pldhe/tree/89469289f92db4657565a9624af4abde734fc4d9/breed-model). Install the CPU dependencies in the same Python environment.

```powershell
uv pip install --python .venv/Scripts/python.exe --index https://download.pytorch.org/whl/cpu -r breed/requirements.txt
```

Place the trained checkpoint at `.models/PLDHE-Breed-Model-94.9.pt` or `.models/breed_model.pt`. The GitHub folder contains the predictor and instructions. The [PyTorch checkpoint](https://drive.google.com/file/d/111920ITheoR3Q-YdYboIdDz4qFzA8hPv/view) is available separately. The [ONNX archive](https://drive.google.com/file/d/1IcO_D_ft2aXTwGpzmnGOmwn91lvEvLre/view) contains the graph and external weights. A future nine-class model will require checking the class order and updating the label and milk-range maps before use. The endpoint checks the files on each request.

Choose **Cattle breed**, then take a picture or choose a gallery photo of one cow. Select **Identify breed** after checking the preview. The browser and local `POST /api/breed` fallback accept a JPEG, PNG or WebP up to 10 MB and 25 megapixels. It processes the image in memory. Camera access requires localhost or HTTPS.

The classifier uses EfficientNet-B0 and the source model's seven classes. Confirmation requires a rounded score of at least 55% and a lead of at least 15 percentage points over the next class. Up to two alternatives with scores of at least 3% show visual similarity. These scores cannot establish ancestry. The app shows the source's breed-based milk range only for a confirmed result. These estimates apply to cows and vary by animal.

## Automation admin and Saraiki intake

The local [admin panel](http://127.0.0.1:5173/admin) reads the [PLDHE Saraiki AI Agent backend](https://github.com/syedMoeenhaider/Pldhe/tree/0a833cf97cbf3636de655a50498d5925125a4301/PLDHE_Saraiki_AI_Agent). Start the existing backend and configure these server-side variables in the Vite process environment or an ignored `.env.local` file. Restart Vite after changing them.

- `PLDHE_BACKEND_URL` is the backend origin, for example `http://127.0.0.1:8001` for the repository launcher. Remote backends require HTTPS.
- `PLDHE_AUTOMATION_API_KEY` is the existing backend's automation key. Keep it on the server. Never use a `VITE_` prefix.
- `PLDHE_AI_INTAKE=true` optionally enables online service classification through `/internal/ai/extract`. It requires explicit farmer confirmation. Only use this with an approved provider. The default Saraiki assistant continues to run locally.

The admin panel reads the routing queue, case history, demo tracking and demo referral assignments. It is a local, read-only monitoring interface. The n8n workflows handle job processing. The panel does not claim jobs, assign staff or dispatch cases. A public deployment requires a separately authenticated administrative backend.

## Scope

The app uses sample data. It stores sample draft IDs in browser local storage. Location, weight and submission flows use demonstration screens.

The original V4 photos, icons and animated mascot are bundled in `src/assets/`. The two language layouts and their prototype links are defined in `src/design.json`.

## Verification

Run `npm run build` for a production build. Run `npm test` to check all 72 screens and the bilingual vet, voice, agent and breed flows in Chrome. Browser tests use a synthetic microphone, controlled transcripts, a synthetic camera, controlled fallback responses, actual browser ONNX inference, simulated admin API responses and the real local answer endpoint. The test uses the default Windows Chrome installation. Set `CHROME_PATH` to your browser executable if installed elsewhere.
