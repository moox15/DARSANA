# DARSANA | درسنا

**Teach Smarter. Inspire More.**

DARSANA is a bilingual (Arabic/English) teaching workspace for educators. The MVP focuses on a multi-page interactive whiteboard, PDF annotation, annotated PDF export, and local lesson recording with microphone audio.

## MVP features
- Arabic-first responsive dashboard with English/RTL-LTR toggle.
- Local lesson library that lists saved lessons, page counts, and last-updated times, with open, rename, search, sorting, and delete actions.
- Multi-page lesson board with numbered page tabs, add/delete, and previous/next navigation.
- Each page keeps its own drawings while switching between pages.
- Whiteboard tools: pen, highlighter, eraser, undo/redo, clear, and PNG export.
- Import a PDF as editable lesson pages and draw over each original page.
- Export the complete lesson as one PDF, combining every page background with its annotations.
- Download and restore a versioned JSON lesson backup containing all pages, drawings, and imported PDF page images.
- Quiz Studio for creating and editing multiple-choice quizzes, student-mode attempts with student names, locally saved scores, a results dashboard, CSV results export, and quiz JSON export.
- Optional microphone audio can be enabled or disabled before recording.
- Record the current board page and optional microphone audio locally as WebM.
- No camera capture and no recording upload or cloud video storage.

## Backend API (shareable quizzes)

A FastAPI service now provides public quiz links and centralized student submissions. See [backend setup](backend/README.md).

```bash
cd backend
python -m venv .venv
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API uses SQLite for local development and supports PostgreSQL through `DATABASE_URL`. Teacher creation returns a one-time management token; public student endpoints never expose correct answers. Quiz Studio now includes a Publish action. Set `VITE_API_BASE_URL` in the frontend environment to the deployed API URL; the app creates a public `/quiz/{share_code}` student page and records submissions centrally. The teacher management token is shown once at publish time and stored in this browser's local storage. The Results dashboard fetches published quiz attempts from the API and combines them with local attempts; CSV export includes both sets. Configure `VITE_API_BASE_URL` using `frontend/.env.example`.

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
- This is the frontend MVP; authentication, persistent cloud lessons, subscriptions, student accounts, and backend APIs are not implemented yet.
- Quiz Studio keeps local drafts and local attempts in IndexedDB. Publishing creates a server-side quiz and a public student page; student submissions are scored and stored by the API. The Results dashboard combines local attempts with centralized submissions from published quizzes using the saved owner tokens. Owner tokens are browser-local credentials; keep the browser profile secure and retain a private backup.
- Multi-page lesson state is automatically saved to IndexedDB in the current browser, keyed by lesson title, and restored when the same lesson is reopened in that browser profile. Teachers can also trigger an immediate save with the Save now control or Ctrl/Cmd+S; leaving the board through its back control waits for a successful save.
- Local saving is debounced briefly after changes. If browser storage is unavailable or full, the board displays a save warning; the app does not upload lesson data to a server.
- Teachers can export a portable JSON backup and restore it later. Imported backups are validated before replacing the current lesson.
- New lessons receive a distinct title when the entered title already exists, avoiding accidental overwrites in the local library. Renaming also checks for duplicate names and moves the stored lesson record in one IndexedDB transaction.
- PDF pages are rendered locally. Annotations are overlaid and the imported source PDF is not modified.
- PDF export creates a flattened, shareable PDF containing all lesson pages, their rendered backgrounds, and annotations.
- Recording uses browser MediaRecorder and WebM where supported. Browser support and maximum recording duration vary by device.
- Recording captures the current board page with optional microphone audio only. Camera capture is intentionally out of scope.
- The browser may ask for microphone permission. The app never uploads recorded media.

## Roadmap
1. Add lesson identity/organization and a teacher-facing local lesson library.
2. Improve microphone recording controls and recording reliability.
3. Connect centralized teacher results to the Quiz Studio dashboard.
4. Add teacher accounts and persistent cloud lesson metadata (never recordings).
5. Add Free/Pro entitlements and payment integration.
6. Add accessibility, cross-browser testing, and production deployment.

## Product principles
- Fast to open and easy to use during a live class.
- Arabic and English are first-class experiences.
- Privacy by default: recordings and exported files stay on the teacher's device until they share them.
- Simple recording setup: whiteboard plus optional microphone, without camera.
- No paid cloud dependencies in the initial MVP.
