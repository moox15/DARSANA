import base64
import hashlib
import os
import secrets
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from fastapi import APIRouter, Depends, Header, HTTPException
from google.oauth2 import id_token
from google.auth.transport import requests as google_requests
from sqlalchemy import select, func
from sqlalchemy.orm import Session

from .database import get_db
from .models import SubscriptionAccount, ReferralReward
def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def utc_now():
    return datetime.now(timezone.utc)


def as_utc(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def current_plan_for_auth(account):
    if account.active_plan == "free" or not account.expires_at:
        return "free"
    return account.active_plan if as_utc(account.expires_at) > utc_now() else "free"
from .schemas import (
    RegisterInput, LoginInput, GoogleLoginInput, AuthResponse,
    ForgotPasswordInput, ResetPasswordInput,
)

router = APIRouter(prefix="/api/auth", tags=["authentication"])


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000)
    return "pbkdf2_sha256$310000$" + base64.urlsafe_b64encode(salt).decode() + "$" + base64.urlsafe_b64encode(digest).decode()


def verify_password(password: str, encoded: str | None) -> bool:
    if not encoded:
        return False
    try:
        _, rounds, salt, expected = encoded.split("$", 3)
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), base64.urlsafe_b64decode(salt), int(rounds))
        return secrets.compare_digest(base64.urlsafe_b64encode(digest).decode(), expected)
    except (ValueError, TypeError):
        return False


def session_response(account: SubscriptionAccount, db: Session) -> AuthResponse:
    token = secrets.token_urlsafe(48)
    account.access_token_hash = token_hash(token)
    db.commit()
    return AuthResponse(
        access_token=token, id=account.id, full_name=account.full_name,
        email=account.email or "", plan=current_plan_for_auth(account),
        expires_at=account.expires_at,
        welcome_trial_expires_at=account.welcome_trial_expires_at,
        referral_code=account.referral_code,
    )


def send_reset_email(email: str, token: str) -> None:
    host = os.getenv("SMTP_HOST", "")
    if not host:
        raise RuntimeError("SMTP is not configured")
    message = EmailMessage()
    message["Subject"] = "Reset your DARSANA password"
    message["From"] = os.getenv("SMTP_FROM", os.getenv("SMTP_USER", ""))
    message["To"] = email
    frontend = os.getenv("FRONTEND_URL", "").rstrip("/")
    message.set_content(
        f"Reset your DARSANA password using this one-time link: "
        f"{frontend}/reset-password?token={token}\nExpires in 30 minutes."
    )
    with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587"))) as server:
        server.starttls()
        user = os.getenv("SMTP_USER", "")
        if user:
            server.login(user, os.getenv("SMTP_PASSWORD", ""))
        server.send_message(message)


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterInput, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.scalar(select(SubscriptionAccount).where(SubscriptionAccount.email == email)):
        raise HTTPException(status_code=409, detail="البريد الإلكتروني مسجل بالفعل")
    referrer = None
    supplied_code = (payload.referral_code or "").strip().upper()
    if supplied_code:
        referrer = db.scalar(select(SubscriptionAccount).where(SubscriptionAccount.referral_code == supplied_code))
        if referrer is None:
            raise HTTPException(status_code=400, detail="كود الدعوة غير صالح")
    now = utc_now()
    code = secrets.token_hex(5).upper()
    while db.scalar(select(SubscriptionAccount.id).where(SubscriptionAccount.referral_code == code)) is not None:
        code = secrets.token_hex(5).upper()
    account = SubscriptionAccount(
        access_token_hash=token_hash(secrets.token_urlsafe(48)),
        full_name=payload.full_name.strip(), email=email,
        password_hash=hash_password(payload.password), phone="",
        referral_code=code, referred_by_id=referrer.id if referrer else None,
        active_plan="pro", expires_at=now + timedelta(days=7),
        welcome_trial_expires_at=now + timedelta(days=7), trial_used=True,
    )
    db.add(account)
    db.flush()
    if referrer:
        count = db.scalar(select(func.count(SubscriptionAccount.id)).where(SubscriptionAccount.referred_by_id == referrer.id)) or 0
        rewards = db.scalar(select(func.count(ReferralReward.id)).where(ReferralReward.referrer_id == referrer.id)) or 0
        milestone = (rewards + 1) * 10
        if count >= milestone:
            base = as_utc(referrer.expires_at) if referrer.expires_at and as_utc(referrer.expires_at) > now else now
            referrer.active_plan = "pro"
            referrer.expires_at = base + timedelta(days=30)
            db.add(ReferralReward(referrer_id=referrer.id, milestone=milestone, rewarded_days=30))
    db.commit()
    db.refresh(account)
    return session_response(account, db)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginInput, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    account = db.scalar(select(SubscriptionAccount).where(SubscriptionAccount.email == email))
    if account is None or not verify_password(payload.password, account.password_hash):
        raise HTTPException(status_code=401, detail="البريد الإلكتروني أو كلمة المرور غير صحيحة")
    return session_response(account, db)


@router.post("/google", response_model=AuthResponse)
def google_login(payload: GoogleLoginInput, db: Session = Depends(get_db)):
    client_id = os.getenv("GOOGLE_CLIENT_ID", "")
    if not client_id:
        raise HTTPException(status_code=503, detail="Google sign-in is not configured")
    try:
        claims = id_token.verify_oauth2_token(payload.credential, google_requests.Request(), client_id)
    except Exception:
        raise HTTPException(status_code=401, detail="تعذر التحقق من حساب Google")
    email = str(claims.get("email", "")).lower()
    google_sub = str(claims.get("sub", ""))
    if not email or not google_sub or claims.get("email_verified") is not True:
        raise HTTPException(status_code=401, detail="Google account email is not verified")
    account = db.scalar(select(SubscriptionAccount).where(SubscriptionAccount.google_sub == google_sub))
    if account is None:
        account = db.scalar(select(SubscriptionAccount).where(SubscriptionAccount.email == email))
    if account is None:
        referrer = None
        supplied_code = (payload.referral_code or "").strip().upper()
        if supplied_code:
            referrer = db.scalar(select(SubscriptionAccount).where(SubscriptionAccount.referral_code == supplied_code))
            if referrer is None:
                raise HTTPException(status_code=400, detail="كود الدعوة غير صالح")
        now = utc_now()
        code = secrets.token_hex(5).upper()
        while db.scalar(select(SubscriptionAccount.id).where(SubscriptionAccount.referral_code == code)) is not None:
            code = secrets.token_hex(5).upper()
        account = SubscriptionAccount(
            access_token_hash=token_hash(secrets.token_urlsafe(48)),
            full_name=str(claims.get("name") or email.split("@")[0])[:120],
            email=email, google_sub=google_sub, phone="", referral_code=code,
            referred_by_id=referrer.id if referrer else None, active_plan="pro",
            expires_at=now + timedelta(days=7), welcome_trial_expires_at=now + timedelta(days=7), trial_used=True,
        )
        db.add(account)
        db.flush()
        if referrer:
            count = db.scalar(select(func.count(SubscriptionAccount.id)).where(SubscriptionAccount.referred_by_id == referrer.id)) or 0
            rewards = db.scalar(select(func.count(ReferralReward.id)).where(ReferralReward.referrer_id == referrer.id)) or 0
            milestone = (rewards + 1) * 10
            if count >= milestone:
                base = as_utc(referrer.expires_at) if referrer.expires_at and as_utc(referrer.expires_at) > now else now
                referrer.active_plan = "pro"
                referrer.expires_at = base + timedelta(days=30)
                db.add(ReferralReward(referrer_id=referrer.id, milestone=milestone, rewarded_days=30))
    else:
        account.google_sub = google_sub
        account.email = email
    db.commit()
    db.refresh(account)
    return session_response(account, db)


@router.get("/me", response_model=AuthResponse)
def auth_me(authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Login required")
    token = authorization.removeprefix("Bearer ").strip()
    account = db.scalar(select(SubscriptionAccount).where(
        SubscriptionAccount.access_token_hash == token_hash(token)
    ))
    if account is None:
        raise HTTPException(status_code=401, detail="Session expired")
    return AuthResponse(
        access_token="", id=account.id, full_name=account.full_name,
        email=account.email or "", plan=current_plan_for_auth(account),
        expires_at=account.expires_at,
        welcome_trial_expires_at=account.welcome_trial_expires_at,
        referral_code=account.referral_code,
    )


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordInput, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    account = db.scalar(select(SubscriptionAccount).where(SubscriptionAccount.email == email))
    if account and account.password_hash:
        token = secrets.token_urlsafe(40)
        account.reset_token_hash = token_hash(token)
        account.reset_expires_at = utc_now() + timedelta(minutes=30)
        db.commit()
        try:
            send_reset_email(email, token)
        except Exception:
            raise HTTPException(status_code=503, detail="خدمة البريد غير مهيأة؛ تواصل مع الدعم")
    return {"message": "إذا كان البريد مسجلًا، ستصلك رسالة لإعادة تعيين كلمة المرور."}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordInput, db: Session = Depends(get_db)):
    account = db.scalar(select(SubscriptionAccount).where(
        SubscriptionAccount.reset_token_hash == token_hash(payload.token)
    ))
    if not account or not account.reset_expires_at or as_utc(account.reset_expires_at) <= utc_now():
        raise HTTPException(status_code=400, detail="رابط إعادة التعيين غير صالح أو انتهت صلاحيته")
    account.password_hash = hash_password(payload.new_password)
    account.reset_token_hash = None
    account.reset_expires_at = None
    account.access_token_hash = token_hash(secrets.token_urlsafe(48))
    db.commit()
    return {"message": "تم تغيير كلمة المرور. سجل الدخول مرة أخرى."}
