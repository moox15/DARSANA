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
