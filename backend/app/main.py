import hashlib
import hmac
import base64
import os
import secrets
from datetime import datetime, timedelta, timezone
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import Attempt, PaymentRequest, Quiz, SubscriptionAccount, TrialRequest, SupportConversation, SupportMessage, ReferralReward, AppSetting, AdminNotification, TeacherNotificationRead, PublicPost, TeacherClass, ClassMembership, ClassQuizAssignment
from .auth import router as auth_router
from .live_classroom import router as live_classroom_router
from .schemas import (
    AdminPaymentRequest, AttemptCreate, AttemptRecord, AttemptResult,
    PaymentRequestCreate, PaymentRequestCreated, PublicQuestion, PublicQuiz,
    QuizCreate, SubscriptionStatus, TeacherQuizCreated, TeacherQuizSummary,
    AdminLoginInput, AdminLoginResponse, StudentAttemptRecord,
    TeacherClassCreate, TeacherClassSummary, StudentClassSummary, ClassStudentRecord, StudentClassJoinInput, ClassQuizAssignInput, AssignedQuizSummary, ClassQuizAttemptRecord, ClassQuizSummary, ClassQuizPendingStudent, TeacherOverviewSummary, TeacherOverviewClass, TeacherOverviewAttempt, StudentPerformanceSummary,
)


PLAN_PRICES = {"plus": 50, "pro": 100, "pro_live": 150}


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def public_quiz(quiz: Quiz) -> PublicQuiz:
    return PublicQuiz(
        title=quiz.title,
        subject=quiz.subject,
        questions=[
            PublicQuestion(id=index, prompt=item["prompt"], options=item["options"])
            for index, item in enumerate(quiz.questions)
        ],
    )


def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI):
        Base.metadata.create_all(bind=engine)
        # Add nullable identity columns to existing deployments.
        from sqlalchemy import inspect, text
        inspector = inspect(engine)
        if "subscription_accounts" in inspector.get_table_names():
            cols = {item["name"] for item in inspector.get_columns("subscription_accounts")}
            additions = {"email": "VARCHAR(254)", "password_hash": "VARCHAR(256)", "google_sub": "VARCHAR(128)", "reset_token_hash": "VARCHAR(64)", "reset_expires_at": "TIMESTAMP", "trial_used": "BOOLEAN NOT NULL DEFAULT FALSE", "referral_code": "VARCHAR(16)", "referred_by_id": "INTEGER", "welcome_trial_expires_at": "TIMESTAMP", "welcome_trial_review_status": "VARCHAR(16) NOT NULL DEFAULT 'pending'", "welcome_trial_reviewed_at": "TIMESTAMP", "account_type": "VARCHAR(16) NOT NULL DEFAULT 'teacher'"}
            with engine.begin() as connection:
                for name, kind in additions.items():
                    if name not in cols:
                        connection.execute(text(f"ALTER TABLE subscription_accounts ADD COLUMN IF NOT EXISTS {name} {kind}"))
                connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ux_subscription_accounts_email ON subscription_accounts (email)"))
                connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ux_subscription_accounts_referral_code ON subscription_accounts (referral_code)"))
                connection.execute(text("CREATE INDEX IF NOT EXISTS ix_subscription_accounts_referred_by_id ON subscription_accounts (referred_by_id)"))
                connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ux_subscription_accounts_google_sub ON subscription_accounts (google_sub)"))
        if "quizzes" in inspector.get_table_names():
            cols = {item["name"] for item in inspector.get_columns("quizzes")}
            if "account_id" not in cols:
                with engine.begin() as connection:
                    connection.execute(text("ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS account_id INTEGER"))
        if "quiz_attempts" in inspector.get_table_names():
            cols = {item["name"] for item in inspector.get_columns("quiz_attempts")}
            with engine.begin() as connection:
                if "student_account_id" not in cols:
                    connection.execute(text("ALTER TABLE quiz_attempts ADD COLUMN student_account_id INTEGER REFERENCES subscription_accounts(id) ON DELETE SET NULL"))
                connection.execute(text("CREATE INDEX IF NOT EXISTS ix_quiz_attempts_student_account_id ON quiz_attempts (student_account_id)"))
        # Backfill support chat fields for existing deployments.
        inspector = inspect(engine)
        with engine.begin() as connection:
            if "support_conversations" in inspector.get_table_names():
                cols = {item["name"] for item in inspector.get_columns("support_conversations")}
                additions = {
                    "priority": "VARCHAR(16) NOT NULL DEFAULT 'normal'",
                    "admin_unread": "INTEGER NOT NULL DEFAULT 0",
                    "teacher_unread": "INTEGER NOT NULL DEFAULT 0",
                    "admin_note": "VARCHAR(2000) NOT NULL DEFAULT ''",
                    "rating": "INTEGER",
                    "rating_comment": "VARCHAR(1000) NOT NULL DEFAULT ''",
                }
                for name, kind in additions.items():
                    if name not in cols: connection.execute(text(f"ALTER TABLE support_conversations ADD COLUMN IF NOT EXISTS {name} {kind}"))
            if "support_messages" in inspector.get_table_names():
                cols = {item["name"] for item in inspector.get_columns("support_messages")}
                additions = {"attachment_data": "TEXT", "attachment_name": "VARCHAR(255)", "attachment_type": "VARCHAR(100)"}
                for name, kind in additions.items():
                    if name not in cols: connection.execute(text(f"ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS {name} {kind}"))
        yield

    app = FastAPI(title="DARSANA API", version="0.2.0", lifespan=lifespan)
    app.include_router(auth_router)
    app.include_router(live_classroom_router)
    origins = [item.strip() for item in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if item.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Admin-Key", "X-Subscription-Token"],
    )

    def require_quiz_owner(quiz_id: int, authorization: str | None, db: Session) -> Quiz:
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Owner token required")
        quiz = db.get(Quiz, quiz_id)
        if quiz is None:
            raise HTTPException(status_code=404, detail="Quiz not found")
        supplied = authorization.removeprefix("Bearer ").strip()
        if not secrets.compare_digest(token_hash(supplied), quiz.manage_token_hash):
            raise HTTPException(status_code=403, detail="Invalid owner token")
        return quiz

    def require_account(authorization: str | None, db: Session) -> SubscriptionAccount:
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Subscription access token required")
        token = authorization.removeprefix("Bearer ").strip()
        account = db.scalar(select(SubscriptionAccount).where(
            SubscriptionAccount.access_token_hash == token_hash(token)
        ))
        if account is None:
            raise HTTPException(status_code=401, detail="Invalid subscription access token")
        return account

    def make_admin_token(email: str) -> str:
        expires = int((utc_now() + timedelta(hours=8)).timestamp())
        payload = base64.urlsafe_b64encode((email + "|" + str(expires)).encode()).decode().rstrip("=")
        secret = os.getenv("DARSANA_AUTH_SECRET", "")
        signature = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
        return payload + "." + signature

    def valid_admin_token(token: str) -> bool:
        try:
            payload, signature = token.split(".", 1)
            secret = os.getenv("DARSANA_AUTH_SECRET", "")
            expected = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
            raw = base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)).decode()
            email, expires = raw.rsplit("|", 1)
            return bool(secret and hmac.compare_digest(signature, expected) and email.lower() == os.getenv("DARSANA_ADMIN_EMAIL", "").lower() and int(expires) > int(utc_now().timestamp()))
        except (ValueError, TypeError):
            return False

    def require_admin(x_admin_key: str | None, authorization: str | None = None) -> None:
        expected = os.getenv("DARSANA_ADMIN_KEY", "")
        bearer = authorization.removeprefix("Bearer ").strip() if authorization and authorization.startswith("Bearer ") else ""
        if (expected and x_admin_key and secrets.compare_digest(x_admin_key, expected)) or (bearer and valid_admin_token(bearer)):
            return
        if not expected and not os.getenv("DARSANA_ADMIN_EMAIL"):
            raise HTTPException(status_code=503, detail="Admin actions are not configured")
        raise HTTPException(status_code=401, detail="Invalid admin credentials")

    def current_plan(account: SubscriptionAccount) -> str:
        if account.active_plan == "free" or not account.expires_at:
            return "free"
        return account.active_plan if as_utc(account.expires_at) > utc_now() else "free"

    def require_active_paid(subscription_token: str | None, db: Session) -> SubscriptionAccount:
        account = require_account(
            f"Bearer {subscription_token}" if subscription_token else None,
            db,
        )
        if current_plan(account) not in {"plus", "pro", "pro_live"}:
            raise HTTPException(status_code=402, detail="An active Plus or Pro subscription is required")
        return account

    @app.get("/health")
    def health():
        return {"status": "ok", "app": "DARSANA API", "version": "0.2.0"}

    @app.post("/api/subscriptions/requests", response_model=PaymentRequestCreated, status_code=201)
    def create_payment_request(
        payload: PaymentRequestCreate,
        authorization: str | None = Header(default=None),
        db: Session = Depends(get_db),
    ):
        account = require_account(authorization, db)
        submitted_email = payload.email.strip().lower()
        registered_email = (account.email or "").strip().lower()
        if not registered_email:
            raise HTTPException(status_code=400, detail="لا يوجد بريد إلكتروني مسجل لهذا الحساب")
        if submitted_email != registered_email:
            raise HTTPException(status_code=403, detail="البريد الإلكتروني لا يطابق البريد المسجل بالحساب")
        account.full_name = payload.full_name.strip()
        account.phone = payload.phone.strip()
        access_token = None

        pending = db.scalar(select(PaymentRequest).where(
            PaymentRequest.account_id == account.id,
            PaymentRequest.status == "pending",
        ))
        if pending:
            raise HTTPException(status_code=409, detail="You already have a pending payment request")

        payment = PaymentRequest(
            account_id=account.id,
            plan=payload.plan,
            amount_egp=PLAN_PRICES[payload.plan],
            transaction_reference=payload.transaction_reference.strip(),
        )
        db.add(payment)
        db.commit()
        db.refresh(payment)
        return PaymentRequestCreated(
            request_id=payment.id,
            status=payment.status,
            plan=payment.plan,
            amount_egp=payment.amount_egp,
            access_token=access_token,
        )

    @app.get("/api/referrals/me")
    def referral_summary(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        if not account.referral_code:
            account.referral_code = secrets.token_hex(5).upper()
            db.commit()
        count = db.scalar(select(func.count(SubscriptionAccount.id)).where(SubscriptionAccount.referred_by_id == account.id, SubscriptionAccount.welcome_trial_review_status == "approved")) or 0
        rewards = db.scalars(select(ReferralReward).where(ReferralReward.referrer_id == account.id).order_by(ReferralReward.milestone)).all()
        base_url = os.getenv("FRONTEND_URL", "https://darsana-orpin.vercel.app").rstrip("/")
        return {"referral_code": account.referral_code, "referral_link": f"{base_url}/?ref={account.referral_code}",
                "qualified_referrals": count,
                "pending_referrals": db.scalar(select(func.count(SubscriptionAccount.id)).where(SubscriptionAccount.referred_by_id == account.id, SubscriptionAccount.welcome_trial_review_status == "pending")) or 0,
                "total_referrals": db.scalar(select(func.count(SubscriptionAccount.id)).where(SubscriptionAccount.referred_by_id == account.id)) or 0,
                "next_reward_at": (len(rewards) + 1) * 10,
                "rewards": [{"milestone": r.milestone, "days": r.rewarded_days, "created_at": r.created_at} for r in rewards]}

    @app.get("/api/subscriptions/me", response_model=SubscriptionStatus)
    def get_subscription(
        authorization: str | None = Header(default=None),
        db: Session = Depends(get_db),
    ):
        account = require_account(authorization, db)
        plan = current_plan(account)
        state = "active" if plan != "free" else "free"
        pending = db.scalar(select(PaymentRequest).where(
            PaymentRequest.account_id == account.id,
            PaymentRequest.status == "pending",
        ).order_by(PaymentRequest.created_at.desc()))
        trial_request = db.scalar(select(TrialRequest).where(
            TrialRequest.account_id == account.id,
        ).order_by(TrialRequest.created_at.desc()))
        return SubscriptionStatus(
            plan=plan, status=state,
            expires_at=account.expires_at if plan != "free" else None,
            pending_request_id=pending.id if pending else None,
            pending_plan=pending.plan if pending else None,
            welcome_trial_expires_at=account.welcome_trial_expires_at,
            trial_request_status=trial_request.status if trial_request else None,
            trial_request_created_at=trial_request.created_at if trial_request else None,
            trial_request_expires_at=(as_utc(trial_request.created_at) + timedelta(days=5)) if trial_request else None,
            trial_used=account.trial_used,
            welcome_trial_review_status=account.welcome_trial_review_status if account.welcome_trial_expires_at else None,
        )

    @app.post("/api/admin/login", response_model=AdminLoginResponse)
    def admin_login(payload: AdminLoginInput):
        email = os.getenv("DARSANA_ADMIN_EMAIL", "").strip().lower()
        password = os.getenv("DARSANA_ADMIN_PASSWORD", "")
        if not email or not password or not os.getenv("DARSANA_AUTH_SECRET"):
            raise HTTPException(status_code=503, detail="Admin account is not configured")
        if payload.email.strip().lower() != email or not secrets.compare_digest(payload.password, password):
            raise HTTPException(status_code=401, detail="بيانات دخول الأدمن غير صحيحة")
        return AdminLoginResponse(access_token=make_admin_token(email))
    @app.post("/api/subscriptions/trial-request", status_code=201)
    def request_trial(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        if current_plan(account) != "free":
            raise HTTPException(status_code=409, detail="الفترة التجريبية متاحة للحسابات المجانية فقط")
        # A trial request is a one-time benefit: lock it as used as soon as it is submitted,
        # even if the admin later rejects it or the five-day request window expires.
        existing = db.scalar(select(TrialRequest).where(TrialRequest.account_id == account.id))
        if account.trial_used or existing:
            raise HTTPException(status_code=409, detail="تم تقديم طلب التجربة لهذا الحساب بالفعل ولا يمكن تكراره")
        row = TrialRequest(account_id=account.id)
        account.trial_used = True
        db.add(row); db.commit(); db.refresh(row)
        return {"request_id": row.id, "status": row.status, "trial_days": 5}

    @app.get("/api/admin/trial-requests")
    def admin_trial_requests(authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        rows = db.scalars(select(TrialRequest).order_by(TrialRequest.created_at.desc())).all()
        return [{"id": r.id, "full_name": r.account.full_name, "email": r.account.email or "", "status": ("expired" if r.status == "pending" and as_utc(r.created_at) + timedelta(days=5) <= utc_now() else r.status), "created_at": r.created_at} for r in rows]

    @app.post("/api/admin/trial-requests/{request_id}/{action}")
    def review_trial_request(request_id: int, action: str, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        if action not in {"approve", "reject"}:
            raise HTTPException(status_code=400, detail="Invalid action")
        row = db.get(TrialRequest, request_id)
        if row is None: raise HTTPException(status_code=404, detail="Trial request not found")
        if row.status != "pending": raise HTTPException(status_code=409, detail="Trial request already reviewed")
        now = utc_now()
        if as_utc(row.created_at) + timedelta(days=5) <= now:
            row.status = "expired"; row.reviewed_at = now; db.commit()
            raise HTTPException(status_code=409, detail="انتهت صلاحية طلب التجربة بعد 5 أيام")
        row.status = "approved" if action == "approve" else "rejected"; row.reviewed_at = now
        if action == "approve":
            row.account.active_plan = "plus"; row.account.expires_at = now + timedelta(days=5); row.account.trial_used = True
        db.commit()
        return {"status": row.status, "trial_days": 5 if action == "approve" else None}

    @app.post("/api/admin/teachers/{account_id}/assign-plan")
    def assign_teacher_plan(account_id: int, payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        plan = payload.get("plan"); days = payload.get("days", 30)
        if plan not in {"plus", "pro", "pro_live", "free"} or not isinstance(days, int) or not 1 <= days <= 3650:
            raise HTTPException(status_code=422, detail="Invalid plan or duration")
        account = db.get(SubscriptionAccount, account_id)
        if account is None: raise HTTPException(status_code=404, detail="Teacher not found")
        now = utc_now(); account.active_plan = plan; account.expires_at = None if plan == "free" else now + timedelta(days=days)
        db.commit()
        return {"status": "assigned", "plan": account.active_plan, "expires_at": account.expires_at}


    # Persistent support inbox, private per teacher account.
    def support_message_dict(message: SupportMessage):
        return {"id": message.id, "sender": message.sender, "body": message.body,
                "attachment_data": message.attachment_data, "attachment_name": message.attachment_name,
                "attachment_type": message.attachment_type, "created_at": message.created_at}

    def validate_attachment(payload: dict):
        data = payload.get("attachment_data")
        name = payload.get("attachment_name")
        mime = payload.get("attachment_type")
        if data is None and name is None and mime is None: return None, None, None
        if not isinstance(data, str) or not data.startswith("data:") or len(data) > 3_500_000:
            raise HTTPException(status_code=413, detail="المرفق غير صالح أو أكبر من الحد المسموح (2.5MB)")
        if not isinstance(name, str) or len(name) > 255 or not isinstance(mime, str) or mime not in {"image/png", "image/jpeg", "image/webp", "application/pdf"}:
            raise HTTPException(status_code=422, detail="نوع الملف غير مدعوم")
        if not data.startswith("data:" + mime + ";base64,"):
            raise HTTPException(status_code=422, detail="بيانات المرفق غير متطابقة")
        return data, name, mime

    @app.post("/api/support/conversations", status_code=201)
    def create_support_conversation(payload: dict, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        subject = str(payload.get("subject", "")).strip()[:180]
        body = str(payload.get("message", "")).strip()
        if len(subject) < 3 or (not body and not payload.get("attachment_data")) or len(body) > 4000:
            raise HTTPException(status_code=422, detail="اكتب عنوانًا ورسالة واضحة")
        attachment = validate_attachment(payload)
        row = SupportConversation(account_id=account.id, subject=subject, admin_unread=1)
        db.add(row); db.flush()
        db.add(SupportMessage(conversation_id=row.id, sender="teacher", body=body, attachment_data=attachment[0], attachment_name=attachment[1], attachment_type=attachment[2]))
        db.commit(); db.refresh(row)
        return {"id": row.id, "subject": row.subject, "status": row.status, "created_at": row.created_at}

    @app.get("/api/support/conversations")
    def teacher_support_conversations(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        rows = db.scalars(select(SupportConversation).where(SupportConversation.account_id == account.id).order_by(SupportConversation.updated_at.desc())).all()
        return [{"id": r.id, "subject": r.subject, "status": r.status, "priority": r.priority, "updated_at": r.updated_at,
                 "unread_count": r.teacher_unread, "last_message": max(r.messages, key=lambda x: x.id).body if r.messages else "",
                 "rating": r.rating} for r in rows]

    @app.get("/api/support/unread")
    def teacher_support_unread(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        return {"unread_count": db.scalar(select(func.coalesce(func.sum(SupportConversation.teacher_unread), 0)).where(SupportConversation.account_id == account.id)) or 0}

    @app.get("/api/support/conversations/{conversation_id}/messages")
    def teacher_support_messages(conversation_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        row = db.get(SupportConversation, conversation_id)
        if row is None or row.account_id != account.id: raise HTTPException(status_code=404, detail="Conversation not found")
        row.teacher_unread = 0; db.commit()
        return [support_message_dict(m) for m in sorted(row.messages, key=lambda x: x.id)]

    @app.post("/api/support/conversations/{conversation_id}/messages", status_code=201)
    def teacher_send_support_message(conversation_id: int, payload: dict, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        row = db.get(SupportConversation, conversation_id)
        if row is None or row.account_id != account.id: raise HTTPException(status_code=404, detail="Conversation not found")
        body = str(payload.get("body", "")).strip()
        if (not body and not payload.get("attachment_data")) or len(body) > 4000: raise HTTPException(status_code=422, detail="الرسالة مطلوبة")
        attachment = validate_attachment(payload)
        row.status = "open"; row.admin_unread += 1; row.updated_at = utc_now()
        msg = SupportMessage(conversation_id=row.id, sender="teacher", body=body, attachment_data=attachment[0], attachment_name=attachment[1], attachment_type=attachment[2])
        db.add(msg); db.commit(); db.refresh(msg)
        return support_message_dict(msg)

    @app.post("/api/support/conversations/{conversation_id}/rating")
    def teacher_rate_support(conversation_id: int, payload: dict, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        row = db.get(SupportConversation, conversation_id)
        if row is None or row.account_id != account.id: raise HTTPException(status_code=404, detail="Conversation not found")
        if row.status != "resolved": raise HTTPException(status_code=409, detail="يمكن تقييم المحادثة بعد حلها فقط")
        rating = payload.get("rating")
        if not isinstance(rating, int) or not 1 <= rating <= 5: raise HTTPException(status_code=422, detail="التقييم من 1 إلى 5")
        row.rating = rating; row.rating_comment = str(payload.get("comment", "")).strip()[:1000]; db.commit()
        return {"rating": row.rating}

    @app.get("/api/admin/support/conversations")
    def admin_support_conversations(status_filter: str | None = None, priority: str | None = None, q: str | None = None,
        authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        query = select(SupportConversation).join(SubscriptionAccount)
        if status_filter in {"open", "waiting_teacher", "resolved"}: query = query.where(SupportConversation.status == status_filter)
        if priority in {"normal", "high", "urgent"}: query = query.where(SupportConversation.priority == priority)
        if q:
            term = "%" + q.strip().lower() + "%"
            query = query.where((SupportConversation.subject.ilike(term)) | (SubscriptionAccount.full_name.ilike(term)) | (SubscriptionAccount.email.ilike(term)))
        rows = db.scalars(query.order_by(SupportConversation.updated_at.desc())).all()
        return [{"id": r.id, "subject": r.subject, "status": r.status, "priority": r.priority, "updated_at": r.updated_at,
                 "unread_count": r.admin_unread, "teacher_name": r.account.full_name, "teacher_email": r.account.email or "",
                 "last_message": max(r.messages, key=lambda x: x.id).body if r.messages else "", "rating": r.rating} for r in rows]

    @app.get("/api/admin/support/stats")
    def admin_support_stats(authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        conversations = db.scalars(select(SupportConversation)).all()
        response_minutes = []
        for conversation in conversations:
            thread = sorted(conversation.messages, key=lambda message: message.id)
            for index, message in enumerate(thread):
                if message.sender == "teacher":
                    reply = next((candidate for candidate in thread[index + 1:] if candidate.sender == "admin"), None)
                    if reply:
                        response_minutes.append(max(0, (as_utc(reply.created_at) - as_utc(message.created_at)).total_seconds() / 60))
                        break
        average_response = round(sum(response_minutes) / len(response_minutes), 1) if response_minutes else None
        return {"open": db.scalar(select(func.count(SupportConversation.id)).where(SupportConversation.status == "open")) or 0,
                "waiting_teacher": db.scalar(select(func.count(SupportConversation.id)).where(SupportConversation.status == "waiting_teacher")) or 0,
                "urgent": db.scalar(select(func.count(SupportConversation.id)).where(SupportConversation.priority == "urgent", SupportConversation.status != "resolved")) or 0,
                "unread": db.scalar(select(func.coalesce(func.sum(SupportConversation.admin_unread), 0))) or 0,
                "resolved": db.scalar(select(func.count(SupportConversation.id)).where(SupportConversation.status == "resolved")) or 0,
                "average_response_minutes": average_response}

    @app.get("/api/admin/support/conversations/{conversation_id}/messages")
    def admin_support_messages(conversation_id: int, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(SupportConversation, conversation_id)
        if row is None: raise HTTPException(status_code=404, detail="Conversation not found")
        row.admin_unread = 0; db.commit()
        return [support_message_dict(m) for m in sorted(row.messages, key=lambda x: x.id)]

    @app.post("/api/admin/support/conversations/{conversation_id}/messages", status_code=201)
    def admin_send_support_message(conversation_id: int, payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(SupportConversation, conversation_id)
        if row is None: raise HTTPException(status_code=404, detail="Conversation not found")
        body = str(payload.get("body", "")).strip()
        if (not body and not payload.get("attachment_data")) or len(body) > 4000: raise HTTPException(status_code=422, detail="Message or attachment is required")
        attachment = validate_attachment(payload)
        row.status = "waiting_teacher"; row.teacher_unread += 1; row.updated_at = utc_now()
        msg = SupportMessage(conversation_id=row.id, sender="admin", body=body, attachment_data=attachment[0], attachment_name=attachment[1], attachment_type=attachment[2])
        db.add(msg); db.commit(); db.refresh(msg)
        return support_message_dict(msg)

    @app.post("/api/admin/support/conversations/{conversation_id}/status")
    def admin_set_support_status(conversation_id: int, payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(SupportConversation, conversation_id)
        if row is None: raise HTTPException(status_code=404, detail="Conversation not found")
        next_status = payload.get("status")
        if next_status not in {"open", "waiting_teacher", "resolved"}: raise HTTPException(status_code=422, detail="Invalid status")
        row.status = next_status; row.updated_at = utc_now(); db.commit()
        return {"status": row.status}

    @app.post("/api/admin/support/conversations/{conversation_id}/priority")
    def admin_set_support_priority(conversation_id: int, payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(SupportConversation, conversation_id)
        if row is None: raise HTTPException(status_code=404, detail="Conversation not found")
        priority = payload.get("priority")
        if priority not in {"normal", "high", "urgent"}: raise HTTPException(status_code=422, detail="Invalid priority")
        row.priority = priority; db.commit()
        return {"priority": row.priority}

    @app.post("/api/admin/support/conversations/{conversation_id}/notes")
    def admin_set_support_note(conversation_id: int, payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(SupportConversation, conversation_id)
        if row is None: raise HTTPException(status_code=404, detail="Conversation not found")
        row.admin_note = str(payload.get("note", ""))[:2000]; db.commit()
        return {"note": row.admin_note}

    @app.get("/api/admin/support/conversations/{conversation_id}/notes")
    def admin_get_support_note(conversation_id: int, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(SupportConversation, conversation_id)
        if row is None: raise HTTPException(status_code=404, detail="Conversation not found")
        return {"note": row.admin_note}

    @app.get("/api/public/install-announcement")
    def public_install_announcement(db: Session = Depends(get_db)):
        enabled = db.get(AppSetting, "install_announcement_enabled")
        message = db.get(AppSetting, "install_announcement_message")
        return {"enabled": bool(enabled and enabled.value == "true"), "message": message.value if message else ""}

    @app.get("/api/admin/install-announcement")
    def admin_get_install_announcement(authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        enabled = db.get(AppSetting, "install_announcement_enabled")
        message = db.get(AppSetting, "install_announcement_message")
        return {"enabled": bool(enabled and enabled.value == "true"), "message": message.value if message else ""}

    @app.put("/api/admin/install-announcement")
    def admin_set_install_announcement(payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        message_text = str(payload.get("message", "")).strip()
        enabled_value = bool(payload.get("enabled", False))
        if len(message_text) > 1000:
            raise HTTPException(status_code=422, detail="Announcement message is too long")
        enabled = db.get(AppSetting, "install_announcement_enabled")
        message = db.get(AppSetting, "install_announcement_message")
        if enabled is None:
            enabled = AppSetting(key="install_announcement_enabled", value="false")
            db.add(enabled)
        if message is None:
            message = AppSetting(key="install_announcement_message", value="")
            db.add(message)
        enabled.value = "true" if enabled_value else "false"
        message.value = message_text
        db.commit()
        return {"enabled": enabled_value, "message": message_text}


    @app.get("/api/teacher/notifications")
    def teacher_notifications(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        rows = db.scalars(select(AdminNotification).where(
            AdminNotification.active.is_(True), AdminNotification.audience == "all"
        ).order_by(AdminNotification.created_at.desc()).limit(100)).all()
        read_ids = set(db.scalars(select(TeacherNotificationRead.notification_id).where(
            TeacherNotificationRead.account_id == account.id
        )).all())
        return {"items": [{"id": row.id, "title": row.title, "body": row.body,
                           "type": row.notification_type, "created_at": row.created_at,
                           "read": row.id in read_ids} for row in rows],
                "unread_count": sum(1 for row in rows if row.id not in read_ids)}

    @app.post("/api/teacher/notifications/{notification_id}/read")
    def teacher_mark_notification_read(notification_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        notification = db.get(AdminNotification, notification_id)
        if notification is None or not notification.active or notification.audience != "all":
            raise HTTPException(status_code=404, detail="Notification not found")
        existing = db.scalar(select(TeacherNotificationRead).where(
            TeacherNotificationRead.notification_id == notification_id,
            TeacherNotificationRead.account_id == account.id
        ))
        if existing is None:
            db.add(TeacherNotificationRead(notification_id=notification_id, account_id=account.id))
            db.commit()
        return {"read": True}

    @app.get("/api/admin/notifications")
    def admin_notifications(authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        rows = db.scalars(select(AdminNotification).order_by(AdminNotification.created_at.desc()).limit(100)).all()
        return [{"id": row.id, "title": row.title, "body": row.body, "audience": row.audience,
                 "type": row.notification_type, "active": row.active, "created_at": row.created_at}
                for row in rows]

    @app.post("/api/admin/notifications")
    def admin_create_notification(payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        title = str(payload.get("title", "")).strip()
        body = str(payload.get("body", "")).strip()
        audience = str(payload.get("audience", "all"))
        kind = str(payload.get("type", "info"))
        if not title or len(title) > 180 or not body or len(body) > 2000:
            raise HTTPException(status_code=422, detail="العنوان والنص مطلوبان وبحد أقصى 180 و2000 حرف")
        if audience != "all" or kind not in {"info", "success", "warning", "offer"}:
            raise HTTPException(status_code=422, detail="قيمة نوع الإشعار غير صالحة")
        row = AdminNotification(title=title, body=body, audience=audience, notification_type=kind)
        db.add(row)
        db.commit()
        db.refresh(row)
        return {"id": row.id, "title": row.title, "body": row.body, "audience": row.audience,
                "type": row.notification_type, "active": row.active, "created_at": row.created_at}

    @app.delete("/api/admin/notifications/{notification_id}")
    def admin_delete_notification(notification_id: int, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(AdminNotification, notification_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Notification not found")
        row.active = False
        db.commit()
        return {"deleted": True}

    @app.get("/api/public/posts")
    def public_posts(db: Session = Depends(get_db)):
        rows = db.scalars(select(PublicPost).where(PublicPost.published.is_(True)).order_by(PublicPost.created_at.desc()).limit(100)).all()
        return [{"id": row.id, "title": row.title, "body": row.body, "type": row.post_type,
                 "created_at": row.created_at, "updated_at": row.updated_at} for row in rows]

    @app.get("/api/admin/posts")
    def admin_posts(authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        rows = db.scalars(select(PublicPost).order_by(PublicPost.created_at.desc()).limit(200)).all()
        return [{"id": row.id, "title": row.title, "body": row.body, "type": row.post_type,
                 "published": row.published, "created_at": row.created_at, "updated_at": row.updated_at} for row in rows]

    @app.post("/api/admin/posts")
    def admin_create_post(payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        title = str(payload.get("title", "")).strip()
        body = str(payload.get("body", "")).strip()
        kind = str(payload.get("type", "update"))
        if not title or len(title) > 180 or not body or len(body) > 12000:
            raise HTTPException(status_code=422, detail="العنوان والنص مطلوبان وبحد أقصى 180 و12000 حرف")
        if kind not in {"update", "guide", "resource", "offer"}:
            raise HTTPException(status_code=422, detail="نوع المنشور غير صالح")
        row = PublicPost(title=title, body=body, post_type=kind, published=bool(payload.get("published", False)))
        db.add(row)
        db.commit()
        db.refresh(row)
        return {"id": row.id, "title": row.title, "body": row.body, "type": row.post_type,
                "published": row.published, "created_at": row.created_at, "updated_at": row.updated_at}

    @app.put("/api/admin/posts/{post_id}")
    def admin_update_post(post_id: int, payload: dict, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(PublicPost, post_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Post not found")
        title = str(payload.get("title", row.title)).strip()
        body = str(payload.get("body", row.body)).strip()
        kind = str(payload.get("type", row.post_type))
        if not title or len(title) > 180 or not body or len(body) > 12000 or kind not in {"update", "guide", "resource", "offer"}:
            raise HTTPException(status_code=422, detail="بيانات المنشور غير صالحة")
        row.title = title
        row.body = body
        row.post_type = kind
        if "published" in payload:
            row.published = bool(payload["published"])
        row.updated_at = utc_now()
        db.commit()
        return {"id": row.id, "title": row.title, "body": row.body, "type": row.post_type,
                "published": row.published, "created_at": row.created_at, "updated_at": row.updated_at}

    @app.delete("/api/admin/posts/{post_id}")
    def admin_delete_post(post_id: int, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        row = db.get(PublicPost, post_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Post not found")
        db.delete(row)
        db.commit()
        return {"deleted": True}

    @app.post("/api/admin/weekly-trial/activate")
    def admin_activate_weekly_trial(payload: dict = {}, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        title_text = str(payload.get("title", "أسبوع Pro مجاني ليك 🎉")).strip()[:180]
        body_text = str(payload.get("body", "الأدمن فعّل لك أسبوعًا مجانيًا لتجربة مميزات DARSANA Pro.")).strip()[:1000]
        expiry = utc_now() + timedelta(days=7)
        values = {"weekly_trial_active": "true", "weekly_trial_expires_at": expiry.isoformat(),
                  "weekly_trial_title": title_text, "weekly_trial_body": body_text}
        for key, value in values.items():
            setting = db.get(AppSetting, key)
            if setting is None:
                db.add(AppSetting(key=key, value=value))
            else:
                setting.value = value
        db.commit()
        return {"affected": db.scalar(select(func.count(SubscriptionAccount.id))) or 0, "expires_at": expiry}

    @app.get("/api/public/weekly-trial")
    def public_weekly_trial(db: Session = Depends(get_db)):
        active = db.get(AppSetting, "weekly_trial_active")
        expires = db.get(AppSetting, "weekly_trial_expires_at")
        title = db.get(AppSetting, "weekly_trial_title")
        body = db.get(AppSetting, "weekly_trial_body")
        if not active or active.value != "true" or not expires or not expires.value:
            return None
        try:
            expiry = datetime.fromisoformat(expires.value)
        except ValueError:
            return None
        if as_utc(expiry) <= utc_now():
            return None
        return {"id": 1, "title": title.value if title else "أسبوع مجاني",
                "body": body.value if body else "جرّب مميزات DARSANA Pro مجانًا لمدة أسبوع.",
                "expires_at": expiry, "active": True}

    @app.get("/api/admin/overview")
    def admin_overview(
        authorization: str | None = Header(default=None),
        x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"),
        db: Session = Depends(get_db),
    ):
        require_admin(x_admin_key, authorization)
        total_teachers = db.scalar(select(func.count(SubscriptionAccount.id))) or 0
        active_subscriptions = sum(
            1 for account in db.scalars(select(SubscriptionAccount)).all()
            if current_plan(account) in {"plus", "pro", "pro_live"}
        )
        pending_payments = db.scalar(select(func.count(PaymentRequest.id)).where(PaymentRequest.status == "pending")) or 0
        approved_revenue = db.scalar(select(func.coalesce(func.sum(PaymentRequest.amount_egp), 0)).where(PaymentRequest.status == "approved")) or 0
        total_quizzes = db.scalar(select(func.count(Quiz.id))) or 0
        total_attempts = db.scalar(select(func.count(Attempt.id))) or 0
        return {
            "total_teachers": total_teachers,
            "active_subscriptions": active_subscriptions,
            "pending_payments": pending_payments,
            "approved_revenue_egp": int(approved_revenue),
            "total_quizzes": total_quizzes,
            "total_attempts": total_attempts,
        }

    @app.get("/api/admin/welcome-trials")
    def admin_welcome_trials(authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        rows = db.scalars(select(SubscriptionAccount).where(SubscriptionAccount.welcome_trial_expires_at.is_not(None)).order_by(SubscriptionAccount.created_at.desc())).all()
        return [{"id": a.id, "full_name": a.full_name, "email": a.email or "", "status": a.welcome_trial_review_status,
                 "expires_at": a.welcome_trial_expires_at, "created_at": a.created_at, "referral_code": a.referral_code,
                 "referred_by_id": a.referred_by_id} for a in rows]

    @app.post("/api/admin/welcome-trials/{account_id}/{action}")
    def review_welcome_trial(account_id: int, action: str, authorization: str | None = Header(default=None), x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"), db: Session = Depends(get_db)):
        require_admin(x_admin_key, authorization)
        if action not in {"approve", "reject"}:
            raise HTTPException(status_code=400, detail="Invalid action")
        account = db.get(SubscriptionAccount, account_id)
        if account is None or account.welcome_trial_expires_at is None:
            raise HTTPException(status_code=404, detail="Welcome trial not found")
        if account.welcome_trial_review_status != "pending":
            raise HTTPException(status_code=409, detail="Welcome trial already reviewed")
        account.welcome_trial_review_status = "approved" if action == "approve" else "rejected"
        account.welcome_trial_reviewed_at = utc_now()
        db.flush()
        if action == "reject":
            account.active_plan = "free"
            account.expires_at = None
        elif account.referred_by_id:
            referrer = db.get(SubscriptionAccount, account.referred_by_id)
            if referrer:
                qualified = db.scalar(select(func.count(SubscriptionAccount.id)).where(SubscriptionAccount.referred_by_id == referrer.id, SubscriptionAccount.welcome_trial_review_status == "approved")) or 0
                rewarded = db.scalar(select(func.count(ReferralReward.id)).where(ReferralReward.referrer_id == referrer.id)) or 0
                milestone = (rewarded + 1) * 10
                if qualified >= milestone:
                    now = utc_now()
                    base = as_utc(referrer.expires_at) if referrer.expires_at and as_utc(referrer.expires_at) > now else now
                    referrer.active_plan = "pro"
                    referrer.expires_at = base + timedelta(days=30)
                    db.add(ReferralReward(referrer_id=referrer.id, milestone=milestone, rewarded_days=30))
        db.commit()
        return {"status": account.welcome_trial_review_status, "plan": current_plan(account)}

    @app.get("/api/admin/teachers")
    def admin_teachers(
        authorization: str | None = Header(default=None),
        x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"),
        db: Session = Depends(get_db),
    ):
        require_admin(x_admin_key, authorization)
        accounts = db.scalars(select(SubscriptionAccount).order_by(SubscriptionAccount.created_at.desc())).all()
        return [{
            "id": account.id,
            "full_name": account.full_name,
            "email": account.email or "",
            "phone": account.phone,
            "plan": current_plan(account),
            "expires_at": account.expires_at,
            "created_at": account.created_at,
            "referral_code": account.referral_code,
            "referred_by_id": account.referred_by_id,
            "welcome_trial_expires_at": account.welcome_trial_expires_at,
            "welcome_trial_review_status": account.welcome_trial_review_status,
            "referral_code": account.referral_code,
            "referred_by_id": account.referred_by_id,
            "welcome_trial_expires_at": account.welcome_trial_expires_at,
        } for account in accounts]

    @app.get("/api/admin/payment-requests", response_model=list[AdminPaymentRequest])
    def list_payment_requests(
        x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"),
        authorization: str | None = Header(default=None),
        db: Session = Depends(get_db),
    ):
        require_admin(x_admin_key, authorization)
        rows = db.scalars(select(PaymentRequest).order_by(PaymentRequest.created_at.desc())).all()
        return [
            AdminPaymentRequest(
                id=row.id, email=row.account.email or "", full_name=row.account.full_name, phone=row.account.phone,
                plan=row.plan, amount_egp=row.amount_egp,
                transaction_reference=row.transaction_reference, status=row.status,
                created_at=row.created_at,
            ) for row in rows
        ]

    @app.post("/api/admin/payment-requests/{request_id}/approve")
    def approve_payment_request(
        request_id: int,
        x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"),
        authorization: str | None = Header(default=None),
        db: Session = Depends(get_db),
    ):
        require_admin(x_admin_key, authorization)
        payment = db.get(PaymentRequest, request_id)
        if payment is None:
            raise HTTPException(status_code=404, detail="Payment request not found")
        if payment.status != "pending":
            raise HTTPException(status_code=409, detail="Payment request was already reviewed")
        account = payment.account
        now = utc_now()
        base = as_utc(account.expires_at) if account.expires_at and as_utc(account.expires_at) > now else now
        account.active_plan = payment.plan
        account.expires_at = base + timedelta(days=30)
        payment.status = "approved"
        payment.reviewed_at = now
        db.commit()
        return {"status": "approved", "plan": account.active_plan, "expires_at": account.expires_at}

    @app.post("/api/admin/payment-requests/{request_id}/reject")
    def reject_payment_request(
        request_id: int,
        x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"),
        authorization: str | None = Header(default=None),
        db: Session = Depends(get_db),
    ):
        require_admin(x_admin_key, authorization)
        payment = db.get(PaymentRequest, request_id)
        if payment is None:
            raise HTTPException(status_code=404, detail="Payment request not found")
        if payment.status != "pending":
            raise HTTPException(status_code=409, detail="Payment request was already reviewed")
        payment.status = "rejected"
        payment.reviewed_at = utc_now()
        db.commit()
        return {"status": "rejected"}

    @app.post("/api/quizzes", response_model=TeacherQuizCreated, status_code=201)
    def create_quiz(
        payload: QuizCreate,
        x_subscription_token: str | None = Header(default=None, alias="X-Subscription-Token"),
        db: Session = Depends(get_db),
    ):
        account = require_active_paid(x_subscription_token, db)
        for question in payload.questions:
            if question.answer >= len(question.options):
                raise HTTPException(status_code=422, detail="Correct answer index is outside the options")
            if any(not option.strip() for option in question.options):
                raise HTTPException(status_code=422, detail="Options cannot be empty")
        code = secrets.token_urlsafe(9).replace("-", "").replace("_", "")[:12]
        owner_token = secrets.token_urlsafe(32)
        quiz = Quiz(
            title=payload.title.strip(),
            subject=payload.subject.strip(),
            share_code=code,
            account_id=account.id,
            manage_token_hash=token_hash(owner_token),
            questions=[q.model_dump() for q in payload.questions],
        )
        db.add(quiz)
        db.commit()
        db.refresh(quiz)
        return TeacherQuizCreated(
            id=quiz.id, title=quiz.title, subject=quiz.subject,
            share_code=quiz.share_code, share_url_path=f"/quiz/{quiz.share_code}",
            manage_token=owner_token, created_at=quiz.created_at,
        )

    @app.get("/api/public/quizzes/{share_code}", response_model=PublicQuiz)
    def get_public_quiz(share_code: str, db: Session = Depends(get_db)):
        quiz = db.scalar(select(Quiz).where(Quiz.share_code == share_code))
        if quiz is None:
            raise HTTPException(status_code=404, detail="Quiz not found")
        return public_quiz(quiz)

    @app.post("/api/public/quizzes/{share_code}/attempts", response_model=AttemptResult, status_code=201)
    def submit_attempt(share_code: str, payload: AttemptCreate, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        quiz = db.scalar(select(Quiz).where(Quiz.share_code == share_code))
        if quiz is None:
            raise HTTPException(status_code=404, detail="Quiz not found")
        if not payload.student_name.strip():
            raise HTTPException(status_code=422, detail="Student name is required")
        student_account = require_account(authorization, db) if authorization else None
        if student_account is not None and (student_account.account_type or "teacher") != "student":
            raise HTTPException(status_code=403, detail="Only student accounts can link quiz attempts")
        total = len(quiz.questions)
        score = 0
        for index, question in enumerate(quiz.questions):
            selected = payload.answers.get(index)
            if selected is not None and 0 <= selected < len(question["options"]) and selected == question["answer"]:
                score += 1
        attempt = Attempt(
            quiz_id=quiz.id,
            student_account_id=student_account.id if student_account else None,
            student_name=student_account.full_name if student_account else payload.student_name.strip(),
            answers={str(k): v for k, v in payload.answers.items()}, score=score, total=total,
        )
        db.add(attempt)
        db.commit()
        db.refresh(attempt)
        return AttemptResult(
            score=score, total=total, percentage=round(score / total * 100),
            submitted_at=attempt.submitted_at,
        )

    @app.post("/api/teacher/classes", response_model=TeacherClassSummary, status_code=201)
    def create_teacher_class(payload: TeacherClassCreate, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        name = payload.name.strip()
        code = secrets.token_hex(3).upper()
        while db.scalar(select(TeacherClass.id).where(TeacherClass.join_code == code)) is not None:
            code = secrets.token_hex(3).upper()
        row = TeacherClass(teacher_account_id=teacher.id, name=name, join_code=code)
        db.add(row); db.commit(); db.refresh(row)
        return TeacherClassSummary(id=row.id, name=row.name, join_code=row.join_code, student_count=0, created_at=row.created_at)

    @app.get("/api/teacher/overview", response_model=TeacherOverviewSummary)
    def get_teacher_overview(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")

        classrooms = db.scalars(
            select(TeacherClass).where(TeacherClass.teacher_account_id == teacher.id)
            .order_by(TeacherClass.created_at.desc())
        ).all()
        total_students = db.scalar(
            select(func.count(func.distinct(ClassMembership.student_account_id)))
            .join(TeacherClass, ClassMembership.class_id == TeacherClass.id)
            .where(TeacherClass.teacher_account_id == teacher.id)
        ) or 0
        quizzes = db.scalars(select(Quiz).where(Quiz.account_id == teacher.id)).all()
        quiz_ids = [quiz.id for quiz in quizzes]
        assigned_quizzes = db.scalar(
            select(func.count(ClassQuizAssignment.id))
            .join(TeacherClass, ClassQuizAssignment.class_id == TeacherClass.id)
            .where(TeacherClass.teacher_account_id == teacher.id, ClassQuizAssignment.assigned_by_id == teacher.id)
        ) or 0
        total_attempts = db.scalar(
            select(func.count(Attempt.id)).join(Quiz, Attempt.quiz_id == Quiz.id)
            .where(Quiz.account_id == teacher.id)
        ) or 0

        class_summaries = []
        for classroom in classrooms:
            student_count = db.scalar(
                select(func.count(ClassMembership.id)).where(ClassMembership.class_id == classroom.id)
            ) or 0
            assigned_count = db.scalar(
                select(func.count(ClassQuizAssignment.id)).where(
                    ClassQuizAssignment.class_id == classroom.id,
                    ClassQuizAssignment.assigned_by_id == teacher.id,
                )
            ) or 0
            class_summaries.append(TeacherOverviewClass(
                id=classroom.id, name=classroom.name,
                student_count=student_count, assigned_quiz_count=assigned_count,
            ))

        recent_rows = db.execute(
            select(Attempt, Quiz).join(Quiz, Attempt.quiz_id == Quiz.id)
            .where(Quiz.account_id == teacher.id)
            .order_by(Attempt.submitted_at.desc()).limit(8)
        ).all()
        recent_attempts = [TeacherOverviewAttempt(
            id=attempt.id, student_name=attempt.student_name, quiz_title=quiz.title,
            score=attempt.score, total=attempt.total,
            percentage=round(attempt.score / max(attempt.total, 1) * 100),
            submitted_at=attempt.submitted_at,
        ) for attempt, quiz in recent_rows]

        best_by_student_quiz = {}
        if classrooms and quiz_ids:
            linked_rows = db.execute(
                select(Attempt, SubscriptionAccount)
                .join(Quiz, Attempt.quiz_id == Quiz.id)
                .join(SubscriptionAccount, Attempt.student_account_id == SubscriptionAccount.id)
                .join(ClassMembership, ClassMembership.student_account_id == SubscriptionAccount.id)
                .join(TeacherClass, TeacherClass.id == ClassMembership.class_id)
                .where(Quiz.account_id == teacher.id, TeacherClass.teacher_account_id == teacher.id)
            ).all()
            for attempt, student in linked_rows:
                key = (attempt.quiz_id, student.id)
                percentage = round(attempt.score / max(attempt.total, 1) * 100)
                if key not in best_by_student_quiz or percentage > best_by_student_quiz[key]:
                    best_by_student_quiz[key] = percentage
        average_best = round(sum(best_by_student_quiz.values()) / len(best_by_student_quiz)) if best_by_student_quiz else 0

        return TeacherOverviewSummary(
            total_classes=len(classrooms), total_students=total_students,
            total_quizzes=len(quizzes), assigned_quizzes=assigned_quizzes,
            total_attempts=total_attempts, average_best_percentage=average_best,
            classes=class_summaries, recent_attempts=recent_attempts,
        )

    @app.get("/api/teacher/classes", response_model=list[TeacherClassSummary])
    def list_teacher_classes(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        rows = db.scalars(select(TeacherClass).where(TeacherClass.teacher_account_id == teacher.id).order_by(TeacherClass.created_at.desc())).all()
        return [TeacherClassSummary(id=row.id, name=row.name, join_code=row.join_code,
            student_count=db.scalar(select(func.count(ClassMembership.id)).where(ClassMembership.class_id == row.id)) or 0,
            created_at=row.created_at) for row in rows]

    @app.get("/api/teacher/classes/{class_id}/students", response_model=list[ClassStudentRecord])
    def list_class_students(class_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        row = db.get(TeacherClass, class_id)
        if row is None or row.teacher_account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Class not found")
        joined = db.execute(select(ClassMembership, SubscriptionAccount).join(SubscriptionAccount, ClassMembership.student_account_id == SubscriptionAccount.id)
            .where(ClassMembership.class_id == class_id).order_by(ClassMembership.joined_at.desc())).all()
        return [ClassStudentRecord(id=student.id, full_name=student.full_name, email=student.email or "", joined_at=membership.joined_at)
            for membership, student in joined]

    @app.get("/api/teacher/classes/{class_id}/students/{student_id}/performance", response_model=StudentPerformanceSummary)
    def get_class_student_performance(class_id: int, student_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        classroom = db.get(TeacherClass, class_id)
        if classroom is None or classroom.teacher_account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Class not found")
        student = db.get(SubscriptionAccount, student_id)
        if student is None or (student.account_type or "teacher") != "student":
            raise HTTPException(status_code=404, detail="Student not found")
        membership = db.scalar(select(ClassMembership).where(
            ClassMembership.class_id == class_id,
            ClassMembership.student_account_id == student_id,
        ))
        if membership is None:
            raise HTTPException(status_code=404, detail="Student is not a member of this class")
        rows = db.execute(
            select(Attempt, Quiz)
            .join(Quiz, Attempt.quiz_id == Quiz.id)
            .join(ClassQuizAssignment, ClassQuizAssignment.quiz_id == Quiz.id)
            .where(
                Attempt.student_account_id == student_id,
                ClassQuizAssignment.class_id == class_id,
                ClassQuizAssignment.assigned_by_id == teacher.id,
                Quiz.account_id == teacher.id,
            )
            .order_by(Attempt.submitted_at.asc())
        ).all()
        attempts = [StudentAttemptRecord(
            id=attempt.id, quiz_title=quiz.title, subject=quiz.subject or "",
            score=attempt.score, total=attempt.total,
            percentage=round(attempt.score / max(attempt.total, 1) * 100),
            submitted_at=attempt.submitted_at,
        ) for attempt, quiz in rows]
        percentages = [item.percentage for item in attempts]
        return StudentPerformanceSummary(
            student_id=student.id, student_name=student.full_name, class_name=classroom.name,
            attempts_count=len(attempts),
            average_percentage=round(sum(percentages) / len(percentages)) if percentages else 0,
            best_percentage=max(percentages) if percentages else 0,
            attempts=attempts,
        )

    @app.post("/api/student/classes/join", response_model=StudentClassSummary, status_code=201)
    def join_student_class(payload: StudentClassJoinInput, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        student = require_account(authorization, db)
        if (student.account_type or "teacher") != "student":
            raise HTTPException(status_code=403, detail="Student account required")
        code = payload.join_code.strip().upper()
        if not code or len(code) > 12:
            raise HTTPException(status_code=422, detail="Enter a valid class code")
        row = db.scalar(select(TeacherClass).where(TeacherClass.join_code == code))
        if row is None:
            raise HTTPException(status_code=404, detail="Class code not found")
        existing = db.scalar(select(ClassMembership).where(ClassMembership.class_id == row.id, ClassMembership.student_account_id == student.id))
        if existing is None:
            existing = ClassMembership(class_id=row.id, student_account_id=student.id)
            db.add(existing); db.commit(); db.refresh(existing)
        teacher = db.get(SubscriptionAccount, row.teacher_account_id)
        return StudentClassSummary(id=row.id, name=row.name, teacher_name=teacher.full_name if teacher else "", joined_at=existing.joined_at)

    @app.get("/api/student/classes", response_model=list[StudentClassSummary])
    def list_student_classes(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        student = require_account(authorization, db)
        if (student.account_type or "teacher") != "student":
            raise HTTPException(status_code=403, detail="Student account required")
        joined = db.execute(select(ClassMembership, TeacherClass, SubscriptionAccount)
            .join(TeacherClass, ClassMembership.class_id == TeacherClass.id)
            .join(SubscriptionAccount, TeacherClass.teacher_account_id == SubscriptionAccount.id)
            .where(ClassMembership.student_account_id == student.id).order_by(ClassMembership.joined_at.desc())).all()
        return [StudentClassSummary(id=cls.id, name=cls.name, teacher_name=teacher.full_name, joined_at=membership.joined_at)
            for membership, cls, teacher in joined]

    @app.post("/api/teacher/classes/{class_id}/quizzes", status_code=201)
    def assign_quiz_to_class(class_id: int, payload: ClassQuizAssignInput, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        if payload.class_id != class_id:
            raise HTTPException(status_code=422, detail="Class id mismatch")
        classroom = db.get(TeacherClass, class_id)
        if classroom is None or classroom.teacher_account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Class not found")
        quiz = db.scalar(select(Quiz).where(Quiz.share_code == payload.share_code.strip().upper()))
        if quiz is None or quiz.account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Published quiz not found")
        existing = db.scalar(select(ClassQuizAssignment).where(ClassQuizAssignment.class_id == class_id, ClassQuizAssignment.quiz_id == quiz.id))
        if existing:
            return {"status": "already_assigned", "assignment_id": existing.id}
        assignment = ClassQuizAssignment(class_id=class_id, quiz_id=quiz.id, assigned_by_id=teacher.id)
        db.add(assignment); db.commit(); db.refresh(assignment)
        return {"status": "assigned", "assignment_id": assignment.id}

    @app.get("/api/teacher/classes/{class_id}/quizzes", response_model=list[AssignedQuizSummary])
    def list_class_assigned_quizzes(class_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        classroom = db.get(TeacherClass, class_id)
        if classroom is None or classroom.teacher_account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Class not found")
        rows = db.execute(select(ClassQuizAssignment, Quiz).join(Quiz, ClassQuizAssignment.quiz_id == Quiz.id)
            .where(ClassQuizAssignment.class_id == class_id, ClassQuizAssignment.assigned_by_id == teacher.id)
            .order_by(ClassQuizAssignment.assigned_at.desc())).all()
        return [AssignedQuizSummary(id=quiz.id, title=quiz.title, subject=quiz.subject,
            share_code=quiz.share_code, class_id=class_id, class_name=classroom.name,
            teacher_name=teacher.full_name, assigned_at=assignment.assigned_at)
            for assignment, quiz in rows]

    @app.get("/api/teacher/classes/{class_id}/quizzes/{quiz_id}/results", response_model=list[ClassQuizAttemptRecord])
    def get_class_quiz_results(class_id: int, quiz_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        classroom = db.get(TeacherClass, class_id)
        if classroom is None or classroom.teacher_account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Class not found")
        assignment = db.scalar(select(ClassQuizAssignment).where(
            ClassQuizAssignment.class_id == class_id, ClassQuizAssignment.quiz_id == quiz_id,
            ClassQuizAssignment.assigned_by_id == teacher.id,
        ))
        if assignment is None:
            raise HTTPException(status_code=404, detail="Quiz assignment not found")
        quiz = db.get(Quiz, quiz_id)
        if quiz is None or quiz.account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Quiz not found")
        rows = db.execute(
            select(Attempt, SubscriptionAccount)
            .join(SubscriptionAccount, Attempt.student_account_id == SubscriptionAccount.id)
            .join(ClassMembership, ClassMembership.student_account_id == SubscriptionAccount.id)
            .where(Attempt.quiz_id == quiz_id, ClassMembership.class_id == class_id)
            .order_by(Attempt.submitted_at.desc())
        ).all()
        return [ClassQuizAttemptRecord(
            id=attempt.id, student_name=student.full_name, score=attempt.score,
            total=attempt.total, percentage=round(attempt.score / max(attempt.total, 1) * 100),
            submitted_at=attempt.submitted_at,
        ) for attempt, student in rows]

    @app.get("/api/teacher/classes/{class_id}/quizzes/{quiz_id}/summary", response_model=ClassQuizSummary)
    def get_class_quiz_summary(class_id: int, quiz_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        teacher = require_account(authorization, db)
        if (teacher.account_type or "teacher") != "teacher":
            raise HTTPException(status_code=403, detail="Teacher account required")
        classroom = db.get(TeacherClass, class_id)
        if classroom is None or classroom.teacher_account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Class not found")
        assignment = db.scalar(select(ClassQuizAssignment).where(
            ClassQuizAssignment.class_id == class_id, ClassQuizAssignment.quiz_id == quiz_id,
            ClassQuizAssignment.assigned_by_id == teacher.id,
        ))
        if assignment is None:
            raise HTTPException(status_code=404, detail="Quiz assignment not found")
        quiz = db.get(Quiz, quiz_id)
        if quiz is None or quiz.account_id != teacher.id:
            raise HTTPException(status_code=404, detail="Quiz not found")

        members = db.execute(
            select(SubscriptionAccount.id, SubscriptionAccount.full_name, SubscriptionAccount.email)
            .join(ClassMembership, ClassMembership.student_account_id == SubscriptionAccount.id)
            .where(ClassMembership.class_id == class_id)
            .order_by(SubscriptionAccount.full_name.asc())
        ).all()
        attempts = db.execute(
            select(Attempt, SubscriptionAccount)
            .join(SubscriptionAccount, Attempt.student_account_id == SubscriptionAccount.id)
            .join(ClassMembership, ClassMembership.student_account_id == SubscriptionAccount.id)
            .where(Attempt.quiz_id == quiz_id, ClassMembership.class_id == class_id)
            .order_by(Attempt.submitted_at.desc())
        ).all()

        # Use each student's best attempt for the class average; retain latest attempt on ties.
        best_by_student = {}
        for attempt, student in attempts:
            percentage = round(attempt.score / max(attempt.total, 1) * 100)
            previous = best_by_student.get(student.id)
            if previous is None or percentage > previous["percentage"]:
                best_by_student[student.id] = {"percentage": percentage}

        pending = [
            ClassQuizPendingStudent(id=member.id, full_name=member.full_name, email=member.email or "")
            for member in members if member.id not in best_by_student
        ]
        submitted_count = len(best_by_student)
        average = round(sum(item["percentage"] for item in best_by_student.values()) / submitted_count) if submitted_count else 0
        return ClassQuizSummary(
            class_student_count=len(members),
            submitted_student_count=submitted_count,
            pending_student_count=len(pending),
            average_percentage=average,
            pending_students=pending,
        )

    @app.get("/api/student/assigned-quizzes", response_model=list[AssignedQuizSummary])
    def list_student_assigned_quizzes(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        student = require_account(authorization, db)
        if (student.account_type or "teacher") != "student":
            raise HTTPException(status_code=403, detail="Student account required")
        rows = db.execute(
            select(ClassQuizAssignment, TeacherClass, Quiz, SubscriptionAccount)
            .join(TeacherClass, ClassQuizAssignment.class_id == TeacherClass.id)
            .join(Quiz, ClassQuizAssignment.quiz_id == Quiz.id)
            .join(SubscriptionAccount, TeacherClass.teacher_account_id == SubscriptionAccount.id)
            .join(ClassMembership, ClassMembership.class_id == TeacherClass.id)
            .where(ClassMembership.student_account_id == student.id)
            .order_by(ClassQuizAssignment.assigned_at.desc())
        ).all()
        return [AssignedQuizSummary(id=quiz.id, title=quiz.title, subject=quiz.subject,
            share_code=quiz.share_code, class_id=classroom.id, class_name=classroom.name,
            teacher_name=teacher.full_name, assigned_at=assignment.assigned_at)
            for assignment, classroom, quiz, teacher in rows]

    @app.get("/api/student/attempts", response_model=list[StudentAttemptRecord])
    def get_student_attempts(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
        account = require_account(authorization, db)
        if (account.account_type or "teacher") != "student":
            raise HTTPException(status_code=403, detail="Student account required")
        rows = db.execute(
            select(Attempt, Quiz).join(Quiz, Attempt.quiz_id == Quiz.id)
            .where(Attempt.student_account_id == account.id)
            .order_by(Attempt.submitted_at.desc())
            .limit(100)
        ).all()
        return [StudentAttemptRecord(
            id=attempt.id, quiz_title=quiz.title, subject=quiz.subject,
            score=attempt.score, total=attempt.total,
            percentage=round(attempt.score / max(attempt.total, 1) * 100),
            submitted_at=attempt.submitted_at,
        ) for attempt, quiz in rows]

    @app.get("/api/teacher/quizzes/{quiz_id}/results", response_model=list[AttemptRecord])
    def get_results(
        quiz_id: int,
        authorization: str | None = Header(default=None),
        x_subscription_token: str | None = Header(default=None, alias="X-Subscription-Token"),
        db: Session = Depends(get_db),
    ):
        account = require_active_paid(x_subscription_token, db)
        quiz = require_quiz_owner(quiz_id, authorization, db)
        if quiz.account_id is not None and quiz.account_id != account.id:
            raise HTTPException(status_code=403, detail="This quiz belongs to another teacher")
        return db.scalars(
            select(Attempt).where(Attempt.quiz_id == quiz_id).order_by(Attempt.submitted_at.desc())
        ).all()

    @app.get("/api/teacher/quizzes", response_model=list[TeacherQuizSummary])
    def list_teacher_quizzes(
        authorization: str | None = Header(default=None),
        x_subscription_token: str | None = Header(default=None, alias="X-Subscription-Token"),
        db: Session = Depends(get_db),
    ):
        account = require_active_paid(x_subscription_token, db)
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Owner token required")
        token = authorization.removeprefix("Bearer ").strip()
        quizzes = db.scalars(select(Quiz).where(Quiz.account_id == account.id).order_by(Quiz.created_at.desc())).all()
        owned = [quiz for quiz in quizzes if secrets.compare_digest(token_hash(token), quiz.manage_token_hash)]
        summaries = []
        for quiz in owned:
            attempts = quiz.attempts
            average = round(sum(a.score / max(a.total, 1) * 100 for a in attempts) / len(attempts)) if attempts else 0
            summaries.append(TeacherQuizSummary(
                id=quiz.id, title=quiz.title, subject=quiz.subject, share_code=quiz.share_code,
                attempts_count=len(attempts), average_percentage=average, created_at=quiz.created_at,
            ))
        return summaries

    return app


app = create_app()
