# Punjab Livestock Digital Health Ecosystem

This React frontend implements the V4 farmer screens in English and Urdu. The welcome screen offers Saraiki voice guidance through a demonstration flow. The interface includes vet visits, vaccination requests, complaints, cattle weight and breed examples, and a farmer profile.

## Run locally

Install Node.js 22.12 or later and run these commands in the project folder.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Choose Urdu or English in the welcome header. The offline draft demonstration is available at `/#/en/23` and `/#/ur/23`.

## Scope

The app uses sample data. It stores sample draft IDs in browser local storage. Voice, location, camera, weight, breed and submission flows use demonstration screens. Backend services and machine learning models are planned for a later phase.

The original Figma assets were unavailable during export. The interface uses text controls in their place. To restore the artwork, place the original images and icons in `src/assets/` using the filenames listed as keys under `files` in `src/design.json`.

## Verification

Run `npm run build` for a production build. Run `npm test` to check all 72 screens and both vet draft flows in Chrome. The test uses the default Windows Chrome installation. Set `CHROME_PATH` to your browser executable if installed elsewhere.
