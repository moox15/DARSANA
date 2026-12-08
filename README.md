# DARSANA | درسنا

**Teach Smarter. Inspire More.**

DARSANA is a bilingual (Arabic/English) teaching workspace for educators. The first MVP focuses on an interactive whiteboard, PDF annotation, and local lesson recording with microphone audio.

## MVP features
- Arabic-first responsive dashboard with English/RTL-LTR toggle.
- Interactive board: pen, highlighter, eraser, undo/redo, clear, and PNG export.
- PDF import and page navigation using PDF.js.
- Draw over PDF pages without changing the original file.
- Microphone audio can be enabled or disabled before recording.
- Record the whiteboard and optional microphone audio locally, then download the WebM file to the teacher's device.
- No camera capture and no recording upload or cloud video storage.

## Run locally
```bash
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite. Microphone access requires HTTPS or localhost and explicit browser permission.

## Build
```bash
npm run build
npm run preview
```

## Current scope and honest limitations
- This is the frontend MVP; authentication, persistent cloud lessons, subscriptions, and backend APIs are not implemented yet.
- Board drawing is currently session-based. Export the board as PNG to keep a snapshot.
- PDF annotations are an overlay and do not modify the original PDF.
- Recording uses browser MediaRecorder and WebM where supported. Browser support and maximum recording duration vary by device.
- Recording captures the board/PDF with optional microphone audio only. Camera capture is intentionally out of scope.
- The browser may ask for microphone permission. The app never uploads recorded media.

## Roadmap
1. Improve board serialization and local lesson persistence with IndexedDB.
2. Improve microphone recording controls and recording reliability.
3. Add subject-specific teaching tools and quiz studio.
4. Add FastAPI + PostgreSQL for accounts and lesson metadata (never recordings).
5. Add Free/Pro entitlements and payment integration.
6. Add accessibility, cross-browser testing, and production deployment.

## Product principles
- Fast to open and easy to use during a live class.
- Arabic and English are first-class experiences.
- Privacy by default: recordings stay on the teacher's device.
- Simple recording setup: whiteboard plus optional microphone, without camera.
- No paid cloud dependencies in the initial MVP.
