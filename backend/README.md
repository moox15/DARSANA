# DARSANA API

FastAPI service for shareable quizzes and centrally stored student attempts.

## Local setup

```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env  # Windows PowerShell: Copy-Item .env.example .env
uvicorn app.main:app --reload
```

API docs: http://127.0.0.1:8000/docs

## Environment

- `DATABASE_URL`: SQLite by default; use PostgreSQL in production, e.g. `postgresql+psycopg://user:password@host:5432/darsana`.
- `CORS_ORIGINS`: comma-separated exact frontend origins.

## Quiz flow

1. Teacher creates a quiz with `POST /api/quizzes`.
2. The response includes `share_url_path` and a one-time `manage_token`. Save the token securely; it cannot be recovered.
3. Students load `GET /api/public/quizzes/{share_code}`. Correct answers are never returned.
4. Students submit `POST /api/public/quizzes/{share_code}/attempts`.
5. Teacher reads `GET /api/teacher/quizzes/{quiz_id}/results` with `Authorization: Bearer <manage_token>`.

The owner token is stored only as a SHA-256 hash. This MVP does not yet provide teacher accounts, password reset, rate limiting, quiz editing/deletion, or anti-cheat controls. Use HTTPS and a managed PostgreSQL database before production.


## Deploy with Docker

The backend includes a portable Dockerfile. Build it from the repository root:

```bash
docker build -t darsana-api -f backend/Dockerfile backend
docker run --rm -p 8000:8000 \
  -e DATABASE_URL="postgresql+psycopg://USER:PASSWORD@HOST:5432/DATABASE" \
  -e CORS_ORIGINS="https://your-frontend-domain.example" \
  darsana-api
``

The container listens on the host-provided `PORT` (or 8000 locally). Configure a managed PostgreSQL database for production; container-local SQLite is not persistent across many hosting redeployments. Set `CORS_ORIGINS` to the exact deployed frontend origin, with no trailing slash. Verify the service at `/health` and review `/docs` only if you intend to expose interactive API documentation publicly.

## Frontend deployment (Vercel)

Import the repository into Vercel and set the project Root Directory to `frontend`. Add the environment variable `VITE_API_BASE_URL` with the public HTTPS URL of the deployed API (no trailing slash), then deploy. The `frontend/vercel.json` file configures client-side routes such as `/quiz/{share_code}` to load the SPA.

After deploying the frontend, update the backend's `CORS_ORIGINS` to its exact production domain and redeploy/restart the API.
