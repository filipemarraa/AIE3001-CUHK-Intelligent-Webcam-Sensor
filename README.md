# Intelligent Webcam Sensor

Estimate **heart rate** and **breathing rate** from an ordinary webcam, in the browser, with an explicit **confidence level**, and use those signals to drive a guided breathing exercise.

Everything runs on the user's device. No video frame leaves the browser, nothing is recorded, and no one is identified.

Course project for **AIE 3001 · AI and Human-Computer Interaction**, The Chinese University of Hong Kong, Shenzhen (Term 1, 2026-27).

## Team

| Member | Owns |
|---|---|
| Tiago de Jesus Chehab | Signal processing and system architecture |
| Vinicius Borges de Alencar | Interface and validation study |
| Filipe Jacobson Marra | Privacy and consent, exhibition safety, user testing |

Every area has one owner and one reviewer from the other two members.

> **Not a medical device.** The values are wellness estimates for a breathing exercise. They are not a diagnosis and must not be used for clinical decisions.

## Status

| Part | State |
|---|---|
| Signal core (`engine/`): resampling, band-pass filter, spectrum, POS heart rate | done, tested on synthetic signals |
| Breathing rate and phase from shoulder movement (`engine/resp`) | done, tested on synthetic signals |
| Signal quality, confidence and reason (`engine/quality`), stateful session (`engine/session`) | done, tested on synthetic signals |
| WebAssembly bridge for the engine (`engine/cmd/wasm`) | done, under 1.5 MB with brotli |
| Module contract, simulated module and real module `createVitals` (`packages/vitals-web/`) | done |
| Camera capture and sensor worker (face and pose landmarks, one worker) | done |
| Demo app (Angular) with consent, calibration, exercise, summary, transparency panel and exhibition mode | done |
| End-to-end test with a fake camera, CI job and exhibition checklist | done; the fake camera does not establish measurement accuracy ([checklist](docs/exhibition-checklist.md)) |
| Validation tool against a reference device: lab page with a Bluetooth heart-rate reference (`tools/lab`) and replay with MAE, Bland-Altman and error by SNR band (`go run ./cmd/validate -replay`) | tool done; participant recordings and accuracy results are not included in this repository ([protocol](docs/validation-protocol.md)) |
| Showcase poster | done ([PDF](docs/poster/AIE3001-Poster.pdf)) |

## What it measures, and what it does not

| Measured | Never measured or inferred |
|---|---|
| Heart rate (beats per minute), from skin colour changes (remote photoplethysmography) | Blood pressure, SpO2, glucose, temperature |
| Breathing rate and phase (in, out, hold), from shoulder movement | Heart rate variability as a number, "stress" scores |
| Signal quality: face position, motion, light, talking, frame timing, spectral SNR | Emotion, mood or any psychological state |

When the signal is not good enough the module reports **no value and a reason** (for example `too_much_motion` or `low_light`) instead of a guess.

## How it works

```
main thread (vitals-web)                    sensor.worker
┌──────────────────────────┐   VideoFrame  ┌──────────────────────────────────────┐
│ camera.ts                │ ───────────►  │ sensor.worker.ts  face + pose        │
│  getUserMedia + rVFC     │  (transfer,   │                   landmarkers        │
│  at most 1 frame in      │   closed in   │ vision/roi, skin  forehead, cheeks   │
│  flight, others dropped  │   the worker) │ vision/metrics    motion, light,     │
│ vitals.ts (createVitals) │               │        │          mouth → Sample     │
│  state machine, events   │  ◄─────────── │ engine/engine.ts → Go WASM           │
│                          │   Estimate    │   push(sample) / estimate(nowMs)     │
└──────────────────────────┘    1 per s    └──────────────────────────────────────┘
```

One worker holds both the vision step (MediaPipe) and the Go/WebAssembly engine, as separate modules in code. Frames exist only in the `<video>` element and inside the worker; only numbers come back.

1. **Capture.** `getUserMedia` with `requestVideoFrameCallback`, using the frame capture time so that irregular frame intervals do not distort the spectrum.
2. **Vision.** In the sensor worker, MediaPipe Face Landmarker selects the forehead and cheeks; MediaPipe Pose Landmarker tracks the shoulders. Each frame becomes one numeric sample: timestamp, mean R, G, B of the skin region and a few quality metrics.
3. **Heart rate.** Samples are resampled to a uniform 30 Hz grid (a gap of up to 500 ms is bridged by interpolation; a longer one restarts the warm-up). The POS method (Wang et al., 2017) projects the normalised colour signal onto the plane orthogonal to skin tone, which removes changes in light intensity that affect all channels equally. The pulse signal is filtered to 0.7 to 3 Hz (42 to 180 bpm) and the spectrum of a 15 s window gives the candidate, together with its signal-to-noise ratio. A peak sitting on the band edge is rejected instead of reported. The candidate at half the strongest frequency wins when it holds enough of the power, so a slow pulse is not reported as its harmonic, and the reported rate is the SNR-weighted median of the last 5 s, moving at most 10 bpm per second (decision 23). Below 0 dB of SNR there is no heart rate and the reason is `weak_pulse` (decision 20).
4. **Breathing.** The vertical position of the shoulders, normalised by shoulder width, is filtered to the breathing band; its spectrum gives the rate, and a sinusoid fitted at that rate over the last cycle gives the phase. A rate is reported only when the signal repeats at its own period, so shoulder noise never becomes a breathing rate.
5. **Confidence.** Face, motion, light, talking, frame timing and SNR combine into a quality score and a confidence level (`high`, `medium`, `low`, `invalid`). Frames with fast head motion are left out of the heart-rate window.

## Repository layout

```
engine/                 Go signal core, compiled to WebAssembly for the browser and natively for tests
  dsp/                  resampling, detrending, band-pass filter, FFT, spectral peak and SNR
  rppg/                 POS projection and heart-rate estimation
  resp/                 breathing rate and phase from shoulder movement
  quality/              signal quality, confidence level and reason
  session/              stateful session: 30 s ring buffer, combined estimate once per second
  sim/, eval/           simulated sessions with known values, metrics, and replay of lab recordings
  cmd/wasm/             syscall/js entry point (push and estimate)
  cmd/validate/         benchmark on the simulation, or on lab recordings with -replay
packages/vitals-web/    framework-agnostic TypeScript module: contract, simulated module, real module, sensor worker
apps/demo/              Angular demo app, production server with the exact CSP (serve.mjs), end-to-end tests (e2e/)
tools/lab/              lab page for A/B recordings against a reference heart rate (not part of the demo)
scripts/                WebAssembly build, pinned MediaPipe assets, fake camera video for the tests
docs/                   design decisions, exhibition checklist, validation protocol, poster and AI-use statement
```

## Getting started

Requirements: Go 1.25 or newer, Node.js 24.15 or newer (Angular 22; `.nvmrc` says 24), `brotli` for the WebAssembly size check.

```bash
(cd engine && go test ./...)              # signal core
(cd engine && go run ./cmd/validate)      # benchmark on simulated sessions
npm ci
npm test                                # TypeScript module and demo app; builds the WASM engine first
./scripts/fetch-assets.sh                # download and verify the pinned vision assets
npm run build                            # module, demo and lab bundles
```

## Running the demo

The demo is a production build served by a small Node server that applies the exact Content Security Policy. Chrome on a laptop is the only supported target.

```bash
npm ci
npm run build:wasm --workspace packages/vitals-web   # Go to WebAssembly, size check with brotli
./scripts/fetch-assets.sh                            # MediaPipe models and runtime, checked against assets.sha256
npm run build --workspace packages/vitals-web
npm run build --workspace apps/demo
node apps/demo/serve.mjs                             # http://127.0.0.1:4300/ (PORT overrides the port)
```

Open `http://127.0.0.1:4300/` in Chrome. Add `?mock=1` to use the simulated module (no camera needed), for interface work and as the fallback at the exhibition.

End-to-end tests use Chrome's fake camera (a synthetic video without a face):

```bash
node scripts/make-fake-video.mjs
npx playwright install chromium
npx playwright test --config apps/demo/playwright.config.ts
```

Notes on the setup:

- `apps/demo/vitals-assets` is a committed symlink to `packages/vitals-web/assets`; the Angular build copies it to `assets/vitals`.
- The toolchain is pinned exactly so that builds are repeatable: Angular and its build tooling at 22.2.3, `vite` 8.3.0 and `rolldown` 1.2.8 (root `devDependencies`), `playwright` 1.64.1, `@mediapipe/tasks-vision` 0.10.35.
- The exhibition laptop procedure is in [docs/exhibition-checklist.md](docs/exhibition-checklist.md).

## Presentation mode (`?story=1`)

For the final presentation, `?story=1` opens a chat screen before the demo. The camera, the measurements and every number are real. The student's lines are written in advance, from the product's real chat guidelines and tested with students (the badge "Tested with students" says so). The AI's replies are live when the server has an OpenRouter key, and scripted otherwise; a chip next to the badge says where the latest AI message came from ("Live AI" when the model wrote it, "Scripted" when it is the fixed script, a fallback line or the fixed crisis reply).

The chat opens empty with a "Start conversation" button. Pressing it (or Enter on the focused button) plays a short exchange with a stressed university student: the typing indicator shows before the AI lines, and the student's lines appear in the input before they are sent. When the exchange ends, the chat invites a breathing pause.

### Live AI replies

Start the server with the key in the environment of the shell that runs it:

```sh
npm run build --workspace apps/demo
OPENROUTER_API_KEY=... node apps/demo/serve.mjs
```

- The key stays in the server process (`apps/demo/chat-proxy.mjs`). It is never in the browser bundle, never in the repository and never logged. Without it, `GET /api/chat` answers `{"live": false}` and the chat plays the fixed script.
- `POST /api/chat` accepts only `application/json` and, when an `Origin` header is present, only a loopback one; no CORS headers are sent, so another site cannot spend the key.
- The model is `meta-llama/llama-4-maverick`, pinned to one provider with zero data retention and no data collection (`provider: {only: ["parasail"], zdr: true, data_collection: "deny"}`).
- Only the chat text is sent: the last 16 messages, 500 characters each. Camera data and the measured numbers never leave the device: the closing message is written locally and is left out of the history the model receives. In live mode the chat says that its messages go to an external AI model. The system prompts live on the server; the browser cannot inject one.
- The AI decides when to offer the breathing pause. If it has not offered it by the third reply, the invite shows anyway. It shows by itself once per conversation; after "Not now" or the exercise only the "Try the breathing pause" button brings it back.
- Every failure (no key, network, timeout of 8 s, a reply that is not valid JSON, empty or over 60 words) falls back to the fixed script, so the presentation never depends on the network or the model.
- A small "Type your own" button under the input lets a guest type instead of the scripted student lines (live mode only, once the first AI line has landed).
- A short English self-harm term list (kill myself, suicide, end my life, self-harm, hurt myself, want to die, cut myself) is checked on the latest message in the browser and again on the server. A match never reaches the model, and neither it nor the fixed reply is sent to the model afterwards: the reply points to a local crisis line or someone the person trusts, and the breathing invite is withdrawn and not shown again on its own. From then on the model is not called again in that conversation: every later message gets a fixed follow-up line.

The flow: chat, then "Start breathing", consent, calibration, the breathing exercise and the summary. "Back to chat" returns to the conversation, where the closing message quotes only the values the exercise measured, or says no steady reading was obtained. Exit on the chat restarts the conversation.

To rehearse without a camera, use `?story=1&mock=1`: the simulated module drives the same flow and the banner says the numbers are not yours. Without `?story=1` the demo is unchanged. With `ng serve`, `apps/demo/proxy.conf.json` forwards `/api` to the server on port 4300.

## Using the module

The real camera pipeline and the simulated module share one interface, so the interface can be developed and tested before the camera pipeline is finished.

```ts
import { createMockVitals, type Estimate } from 'vitals-web';

const vitals = createMockVitals({ seed: 1 });
vitals.on('state', (s) => console.log('state', s));
vitals.on('estimate', (e: Estimate) => console.log(e.hrBpm, e.rrRpm, e.confidence, e.reason));
vitals.on('error', (e) => console.error(e.code));

await vitals.start({ video: document.querySelector('video')! });
// ...
vitals.stop();
console.log(vitals.summary());
```

One `Estimate` is emitted per second:

| Field | Meaning |
|---|---|
| `tMs` | end of the analysis window, in milliseconds |
| `hrBpm` | heart rate, or `null` when it cannot be measured |
| `rrRpm` | breathing rate, or `null`; breathing has its own test, so it can be present while `confidence` (which describes the heart rate) is `invalid` |
| `breathPhase` | `in`, `out`, `hold` or `null` |
| `quality` | 0 to 1 |
| `confidence` | `high`, `medium`, `low` or `invalid` |
| `reason` | why there is no value: `no_face`, `too_much_motion`, `low_light`, `talking`, `warming_up`, `weak_pulse` (the pulse is too weak to tell from noise), or `null` |
| `method` | `pos`; `chrom` is reserved in the type but not implemented |

Capture options under evaluation, all off by default: `capture.skin` (`'boxes'` or `'anatomical'`: polygons of the lower forehead, glabella and cheeks that follow the head), `capture.minFaceConfidence`, `capture.robustPixels` and `capture.lockExposure`. Each becomes the default only after it wins an A/B against a reference device. `capture.landmarkEvery` is 2 by default: face landmarks on every second frame, the skin colour on every frame from the last landmarks; set it to 1 for landmarks on every frame.

The simulated module follows the same rules as the real one: 10 s of warm-up with no values, then values with a confidence, and periodic motion episodes with no value and a reason. `createMockVitals({ failWith: 'camera_denied' })` simulates a start failure.

## Privacy and ethics

- Video frames never leave the sensor worker; only numbers do. Nothing is stored or sent over the network.
- No face recognition and no biometric template: the face is located, never identified.
- The camera starts only after explicit consent, with a visible indicator and a one-tap way out.
- Feedback is abstract by default; the number appears on request.
- Accuracy will be measured against a reference device and reported per skin tone (Monk scale) and lighting condition. Until then, the only evidence is the unit tests on synthetic signals.

## Validation plan

Recorded sessions keep only the numeric samples and estimates, never frames. Each session is compared with a reference device (finger pulse oximeter, optionally a chest strap) using mean absolute error, Bland-Altman limits of agreement and a bootstrap over participants, reported per skin-tone group and lighting condition.

The lab page records such sessions. It runs the real module with the chosen capture options, draws the skin regions over the video (both the boxes and the anatomical regions), reads the reference heart rate from a Bluetooth chest strap or oximeter (Heart Rate Service, about one reading a second on the same clock as the samples) or, as a fallback, typed from a watch (timed when typing starts), and downloads a JSON-lines file with only numbers: every sample carries the colour of both skin regions, so one recording compares them on the same frames.

```bash
npm run build --workspace packages/vitals-web   # after build:wasm and fetch-assets, as for the demo
npm run build --workspace tools/lab
npm run serve --workspace tools/lab             # http://127.0.0.1:4301/
cd engine && go run ./cmd/validate -replay ~/lab-P1-good-light.jsonl,~/lab-P2-low-light.jsonl
```

The replay runs the same engine session once per skin region and compares each estimate with the mean of the reference over the same 15 s window (`-ref-window`, at least `-min-refs` readings). It prints, per recording, the effective frame rate, the share of samples with a face (near zero for an empty scene), coverage, MAE, RMSE, share within ±5 bpm, Bland-Altman bias and limits of agreement, harmonic errors, mean SNR and time to the first heart rate, then the same errors by SNR band over all recordings. The full procedure (reference device, what to log, sessions) is in [docs/validation-protocol.md](docs/validation-protocol.md).

## References

- W. Wang, A. C. den Brinker, S. Stuijk, G. de Haan. *Algorithmic Principles of Remote PPG.* IEEE Transactions on Biomedical Engineering 64(7), 2017.
- G. de Haan, V. Jeanne. *Robust Pulse Rate From Chrominance-Based rPPG.* IEEE Transactions on Biomedical Engineering 60(10), 2013.
- MediaPipe Tasks Vision: Face Landmarker and Pose Landmarker (Apache-2.0).

## AI use

The course allows AI tools with explicit acknowledgement. How they were used is described in [docs/ai-use.md](docs/ai-use.md).

## License

This repository is licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for attribution and the separate license files for bundled third-party components.
