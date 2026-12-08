# DARSANA | درسنا — Product Requirements Document

**Product:** DARSANA (درسنا)  
**Tagline:** Teach Smarter. Inspire More.  
**Status:** MVP development  
**Primary audience:** Teachers across subjects and grade levels  
**Markets:** Egypt and the Gulf first; bilingual product for broader reach

## 1. Product vision
DARSANA is a digital teaching workspace that helps educators prepare lessons, teach on an interactive board, annotate learning materials, engage students, and keep their teaching resources organized.

## 2. Product principles
- Arabic and English are first-class languages; RTL/LTR must be supported throughout.
- A teacher should be able to start a lesson quickly without onboarding friction.
- The whiteboard must remain responsive on desktop, tablet, and mobile.
- Privacy by default: recordings are saved to the teacher's device and are never uploaded to DARSANA cloud storage.
- The Free plan must be genuinely useful; Pro should unlock clear time-saving capabilities.

## 3. MVP scope
### Included in the initial frontend MVP
- Responsive teacher dashboard.
- Arabic/English language switch.
- Create a lesson workspace.
- Whiteboard drawing tools: pen, highlighter, eraser, undo, redo, clear.
- PDF upload, page rendering, and page navigation.
- Drawing overlay on top of PDF pages.
- Export the board as PNG.
- Local browser recording of the board with optional microphone capture.
- Download recording as a WebM file to the teacher's device.

### Explicitly not included yet
- Authentication and account management.
- Persistent cloud lesson storage.
- Quiz Studio and student management.
- Subscription billing and payment processing.
- Camera overlay in the recorder.
- Multi-user live collaboration.
- AI lesson generation.

## 4. Recording requirements
- Recording is a Pro entitlement in the commercial product.
- Capture the visible whiteboard and PDF page as video.
- Capture microphone audio only after explicit browser permission.
- Camera is optional and should be an opt-in source in a later recorder enhancement.
- Export the recording to the local device (WebM where supported).
- Do not upload audio or video to backend storage.
- Show clear recording state, elapsed time, pause/resume, and stop controls.
- Stop all media tracks after recording ends or the workspace is closed.
- Explain browser compatibility and secure-context requirements.

## 5. PDF requirements
- Accept PDF files selected by the teacher.
- Render pages locally in the browser.
- Support page navigation.
- Keep annotations as an overlay so the source PDF remains unchanged.
- Allow export of the annotated board as an image in the MVP.
- Future: export a flattened annotated PDF and save page-specific annotations.

## 6. Free and Pro packaging (proposed)
### Free
- Interactive whiteboard.
- PDF import and annotation.
- Basic classroom tools and quizzes as they ship.
- Local board image export.
- Limited lesson organization.

### Pro
- Board + microphone recording.
- Optional camera recording when implemented.
- Advanced exports.
- Expanded lesson library and subject-specific toolkits.
- AI credits/usage limits when AI features ship.

Pricing and usage limits are hypotheses and must be validated with teachers before launch.

## 7. Technical architecture
- Frontend: React, TypeScript, Vite.
- UI: custom CSS design system, responsive RTL/LTR layouts.
- Whiteboard: Konva + react-konva.
- PDF rendering: PDF.js.
- Local recording: MediaRecorder + Canvas captureStream + getUserMedia.
- Local persistence: IndexedDB (next milestone).
- Backend (future): FastAPI + PostgreSQL + SQLAlchemy + Alembic.
- Hosting (future): Vercel for frontend; a separate API host for backend.
- Video/audio storage: none on the DARSANA backend.

## 8. Success metrics for the pilot
- 100 teacher signups.
- 40 weekly active teachers.
- 200 lessons created.
- 100 quizzes created after Quiz Studio ships.
- At least 10 teachers willing to pay for Pro.
- Average teacher satisfaction of 4/5 or higher.

## 9. Roadmap
1. Stabilize whiteboard drawing, PDF rendering, recording, and responsive layouts.
2. Add local lesson persistence with IndexedDB and restore recent work.
3. Add optional camera picture-in-picture recording and verify audio/video synchronization.
4. Build Quiz Studio and classroom tools.
5. Add FastAPI authentication and cloud lesson metadata (not media files).
6. Add Free/Pro entitlement checks and payment integration.
7. Run a teacher pilot, fix usability issues, and prepare production launch.

## 10. Risks and mitigations
- Browser media support differs: feature-detect MediaRecorder and supported MIME types.
- Long recordings can consume memory: document practical limits and consider chunked downloads later.
- Mobile canvas interactions can be difficult: test touch drawing and responsive stage sizing on real devices.
- PDF files can be large: render pages on demand in a later performance pass.
- Privacy expectations: keep recordings local and state this clearly in the UI and documentation.
