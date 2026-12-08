# DARSANA | درسنا — Product Requirements Document

**Product:** DARSANA (درسنا)  
**Tagline:** Teach Smarter. Inspire More.  
**Status:** MVP development  
**Primary audience:** Teachers across subjects and grade levels  
**Markets:** Egypt and the Gulf first; bilingual product for broader reach

## 1. Product vision
DARSANA is a digital teaching workspace that helps educators prepare lessons, teach on an interactive board, annotate learning materials, and keep their teaching resources organized.

## 2. Product principles
- Arabic and English are first-class experiences with RTL/LTR support.
- A teacher should be able to start a lesson quickly without onboarding friction.
- The whiteboard must remain responsive on desktop, tablet, and mobile.
- Privacy by default: recordings and lesson exports remain on the teacher's device unless the teacher shares them.
- Recording is intentionally simple: capture the teaching board with optional microphone audio. Camera capture is not part of the product.
- No cloud storage of lesson recordings or PDFs in the initial product.

## 3. MVP scope
### Included
- Responsive teacher dashboard and Arabic/English language switch.
- Create a lesson workspace.
- Provide a local lesson library listing saved lessons with page counts and last-updated timestamps.
- Open a saved lesson or delete it from local browser storage.
- Avoid accidental overwrites by assigning a unique title when a new lesson title already exists.
- Multi-page whiteboard with numbered tabs, add/delete, and previous/next navigation.
- Each lesson page keeps its own drawing state.
- Pen, highlighter, eraser, undo, redo, and clear.
- PDF upload, local page rendering, and page navigation.
- Drawing overlay on top of imported PDF pages without changing the source file.
- Export the current board page as PNG.
- Export all lesson pages into one flattened PDF with original page backgrounds and annotations.
- Local browser recording of the current board page with optional microphone capture.
- A microphone on/off control before recording.
- Download recording as a WebM file to the teacher's device.

### Explicitly not included
- Camera capture or camera overlay.
- Authentication and account management.
- Cloud storage or synchronization of lesson files.
- Quiz Studio and student management.
- Subscription billing and payment processing.
- Multi-user live collaboration.
- AI lesson generation.

## 4. Recording requirements
- Capture the visible current whiteboard/PDF page as video.
- Capture microphone audio only when the teacher enables it and grants explicit browser permission.
- Provide a clear microphone on/off control before recording.
- Export the recording to the local device (WebM where supported).
- Do not capture camera video.
- Do not upload audio or video to backend storage.
- Show recording state, elapsed time, pause/resume, and stop controls.
- Stop all media tracks after recording ends or the workspace is closed.

## 5. Multi-page lesson and PDF requirements
- A new blank lesson starts with one numbered page.
- Teachers can add, delete, and navigate numbered pages.
- Each page preserves its own drawings when the teacher navigates away and returns.
- An imported PDF becomes a sequence of lesson pages.
- Drawings are layered over each PDF page; source PDF content remains unchanged.
- Export all pages into one shareable PDF, flattening each page background and its annotations together.
- Export and rendering happen in the browser; no server-side PDF processing is required.
- Automatically save page drawings, imported PDF page backgrounds, and the selected page to browser IndexedDB, keyed by lesson title.
- Provide manual backup export/import so teachers can move a lesson or protect it before clearing browser data.
- Restore the saved lesson when the same lesson is reopened in the same browser profile.
- Debounce writes and expose saving/saved/error/unavailable status; never upload local lesson content to the backend.

## 6. Proposed packaging
### Free
- Multi-page interactive whiteboard.
- PDF import and annotation.
- Local PDF and image export.
- Basic lesson organization.

### Pro (hypothesis)
- Board + optional microphone recording.
- Advanced exports.
- Expanded lesson library and subject-specific toolkits.
- AI credits/usage limits when AI features ship.

Pricing and usage limits must be validated with teachers before launch.

## 7. Technical architecture
- Frontend: React, TypeScript, Vite.
- Whiteboard: Konva + react-konva.
- PDF rendering: PDF.js.
- PDF creation/export: pdf-lib.
- Local recording: MediaRecorder + Canvas captureStream + optional microphone getUserMedia.
- Local persistence: IndexedDB in the browser.
- Backend (future): FastAPI + PostgreSQL + SQLAlchemy + Alembic for accounts and metadata only.
- No DARSANA cloud storage for audio/video recordings or lesson PDFs.

## 8. Roadmap
1. Stabilize multi-page whiteboard, PDF rendering/export, microphone recording, and responsive layouts.
2. Expand local lesson organization with search, rename, and sorting.
3. Build Quiz Studio and classroom tools.
4. Add optional accounts and cloud lesson metadata (not media files).
5. Add Free/Pro entitlement checks and payment integration.
6. Run a teacher pilot, fix usability issues, and prepare production launch.

## 9. Risks and mitigations
- Browser media support differs: feature-detect MediaRecorder and supported MIME types.
- Long recordings can consume memory: document practical limits and consider chunked downloads later.
- Large PDFs can use substantial browser memory: render pages on demand in a future performance pass.
- Mobile canvas interactions can be difficult: test touch drawing and responsive stage sizing on real devices.
- Privacy expectations: keep lesson files and recordings local and state this clearly in the UI and documentation.
