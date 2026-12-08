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

1. An active Plus/Pro teacher creates a quiz with `POST /api/quizzes`, sending `X-Subscription-Token: <subscription_access_token>`.
2. The response includes `share_url_path` and a one-time `manage_token`. Save the token securely; it cannot be recovered.
3. Students load `GET /api/public/quizzes/{share_code}`. Correct answers are never returned.
4. Students submit `POST /api/public/quizzes/{share_code}/attempts`.
5. Teacher reads `GET /api/teacher/quizzes/{quiz_id}/results` with both `Authorization: Bearer <manage_token>` and `X-Subscription-Token: <subscription_access_token>`; results access ends when the subscription expires.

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


## Manual subscriptions (Vodafone Cash MVP)

- Set `DARSANA_ADMIN_KEY` to a long random secret in the API host environment. Never put this key in the frontend.
- Set `VITE_VODAFONE_CASH_NUMBER` in the frontend host to the real receiving wallet number. Leave it unset until the wallet is ready; the payment form remains disabled without it.
- Teachers submit their name, phone, selected plan, and transfer reference from the Plans page. The API stores a hashed browser access token and creates a pending request.
- Plus costs 50 EGP per 30-day period; Pro costs 100 EGP per 30-day period. Prices are enforced by the API, not accepted from the browser.
- Admin review screen: open `/admin/subscriptions` on the deployed frontend and enter the `DARSANA_ADMIN_KEY`. Verify the money arrived in the wallet before approving.
- API admin endpoints: `GET /api/admin/payment-requests`, `POST /api/admin/payment-requests/{id}/approve`, and `POST /api/admin/payment-requests/{id}/reject`. All require the `X-Admin-Key` header.
- A newly created subscription token is shown to the browser once and stored in local storage. Clearing browser data can lose access; account login/recovery is not implemented yet.
- This initial manual flow supports Vodafone Cash in Egypt. International payment gateway support is not implemented yet, although all prices are displayed in EGP.

The current frontend enforces the Free vs paid feature boundary for the quiz studio, PDF tools, exports, and backups; lesson recording is reserved for Pro. Pro currently receives the Plus feature set; the planned AI and advanced classroom tools are not advertised as active features until implemented. For a production commercial launch, add teacher accounts/recovery and server-side authorization to every paid API operation before relying on client-side feature gating alone.


Plan feature boundary: lesson recording and microphone controls are Pro-exclusive. Plus includes quiz creation/results and PDF import/export, image export, and backup/restore. Pro remains marked as coming soon in the frontend until its complete feature set is ready.


## Teacher accounts and Google sign-in

- Teacher accounts can register with email/password at `POST /api/auth/register`, sign in at `POST /api/auth/login`, or use Google Identity Services at `POST /api/auth/google`.
- Set `GOOGLE_CLIENT_ID` on the API and `VITE_GOOGLE_CLIENT_ID` on the frontend to the same Google OAuth Web Client ID. Add the deployed frontend origin and localhost development origin to the OAuth Authorized JavaScript origins in Google Cloud.
- Password reset uses SMTP. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and `FRONTEND_URL`.
- The admin login at `/admin/subscriptions` uses `DARSANA_ADMIN_EMAIL`, `DARSANA_ADMIN_PASSWORD`, and `DARSANA_AUTH_SECRET`. Admin sessions are signed and expire after eight hours. Keep these values server-side only.
- New quizzes are associated with the authenticated teacher account. Existing quizzes created before account ownership was introduced remain legacy records and are not automatically assigned to a teacher.
- Existing SQLite/PostgreSQL databases receive additive nullable identity columns at API startup. Back up production data before deploying schema changes.
