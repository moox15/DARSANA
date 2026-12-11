from __future__ import annotations

import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import DateTime, ForeignKey, Integer, JSON, String, delete, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from .database import Base, get_db
from .models import SubscriptionAccount

router = APIRouter(prefix="/api/live-classroom", tags=["live-classroom"])


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def _end_room(room: LiveClassroomSession, db: Session) -> None:
    room.status = "ended"
    room.ended_at = _now()
    db.execute(delete(LiveClassroomSignal).where(LiveClassroomSignal.session_id == room.id))
    db.commit()


class LiveClassroomSession(Base):
    __tablename__ = "live_classroom_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    teacher_id: Mapped[int] = mapped_column(ForeignKey("subscription_accounts.id", ondelete="CASCADE"), index=True, nullable=False)
    invite_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(160), default="حصة مباشرة", nullable=False)
    student_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="waiting", index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class LiveClassroomSignal(Base):
    __tablename__ = "live_classroom_signals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("live_classroom_sessions.id", ondelete="CASCADE"), index=True, nullable=False)
    sender: Mapped[str] = mapped_column(String(12), nullable=False)
    kind: Mapped[str] = mapped_column(String(12), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, nullable=False)


class CreateSessionInput(BaseModel):
    title: str = Field(default="حصة مباشرة", max_length=160)


class JoinSessionInput(BaseModel):
    student_name: str = Field(min_length=1, max_length=100)


class SignalInput(BaseModel):
    kind: str
    payload: dict


def _teacher_id(authorization: str | None, db: Session) -> int:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="تسجيل دخول المدرس مطلوب")
    token = authorization.removeprefix("Bearer ").strip()
    account = db.scalar(select(SubscriptionAccount).where(
        SubscriptionAccount.access_token_hash == _hash(token)
    ))
    if account is None:
        raise HTTPException(status_code=401, detail="جلسة المدرس غير صالحة")
    return account.id

def _active_plan(account: SubscriptionAccount) -> str:
    if account.active_plan == "free" or not account.expires_at:
        return "free"
    return account.active_plan if _as_utc(account.expires_at) > _now() else "free"


_OPEN_ENDED_AT = datetime(9999, 12, 31, 23, 59, 59, tzinfo=timezone.utc)


def _room_by_invite(invite_token: str, db: Session) -> LiveClassroomSession:
    room = db.scalar(select(LiveClassroomSession).where(
        LiveClassroomSession.invite_hash == _hash(invite_token)
    ))
    if room is None:
        raise HTTPException(status_code=404, detail="رابط الدعوة غير صالح أو انتهى")
    if room.status == "ended" or _as_utc(room.expires_at) <= _now():
        if room.status != "ended":
            _end_room(room, db)
        raise HTTPException(status_code=410, detail="انتهت هذه الحصة")
    return room


def _teacher_room(session_id: int, authorization: str | None, db: Session) -> LiveClassroomSession:
    owner_id = _teacher_id(authorization, db)
    room = db.get(LiveClassroomSession, session_id)
    if room is None or room.teacher_id != owner_id:
        raise HTTPException(status_code=404, detail="الحصة غير موجودة")
    if room.status == "ended" or _as_utc(room.expires_at) <= _now():
        if room.status != "ended":
            _end_room(room, db)
        raise HTTPException(status_code=410, detail="انتهت هذه الحصة")
    return room


def _room_state(room: LiveClassroomSession) -> dict:
    return {
        "id": room.id,
        "title": room.title,
        "student_name": room.student_name,
        "status": room.status,
        "expires_at": room.expires_at,
    }


def _add_signal(room: LiveClassroomSession, sender: str, payload: SignalInput, db: Session) -> dict:
    if room.status != "active":
        raise HTTPException(status_code=409, detail="لا يمكن إرسال بيانات قبل موافقة المدرس")
    if payload.kind not in {"offer", "answer", "ice", "chat", "board"}:
        raise HTTPException(status_code=422, detail="نوع الإشارة غير مدعوم")
    if payload.kind == "chat":
        message = str(payload.payload.get("text", "")).strip()
        if not message or len(message) > 2000:
            raise HTTPException(status_code=422, detail="الرسالة مطلوبة وبحد أقصى 2000 حرف")
    if len(json.dumps(payload.payload, ensure_ascii=False)) > 250_000:
        raise HTTPException(status_code=413, detail="حجم بيانات الاتصال أكبر من المسموح")
    if payload.kind == "board":
        db.execute(delete(LiveClassroomSignal).where(
            LiveClassroomSignal.session_id == room.id,
            LiveClassroomSignal.kind == "board",
        ))
    row = LiveClassroomSignal(session_id=room.id, sender=sender, kind=payload.kind, payload=payload.payload)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id}


def _signals(room: LiveClassroomSession, receiver: str, after_id: int, db: Session) -> list[dict]:
    rows = db.scalars(select(LiveClassroomSignal).where(
        LiveClassroomSignal.session_id == room.id,
        LiveClassroomSignal.sender != receiver,
        LiveClassroomSignal.id > max(0, after_id),
    ).order_by(LiveClassroomSignal.id.asc()).limit(100)).all()
    return [{"id": row.id, "sender": row.sender, "kind": row.kind, "payload": row.payload} for row in rows]


@router.post("/sessions", status_code=201)
def create_session(payload: CreateSessionInput, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    teacher_id = _teacher_id(authorization, db)
    teacher = db.get(SubscriptionAccount, teacher_id)
    plan = _active_plan(teacher) if teacher else "free"
    invite_token = secrets.token_urlsafe(32)
    room = LiveClassroomSession(
        teacher_id=teacher_id,
        invite_hash=_hash(invite_token),
        title=payload.title.strip() or "حصة مباشرة",
        status="waiting",
        # Pro Live invitations stay open; other plans have a four-hour waiting window.
        expires_at=_OPEN_ENDED_AT if plan == "pro_live" else _now() + timedelta(hours=4),
    )
    db.add(room)
    db.commit()
    db.refresh(room)
    frontend_url = __import__("os").getenv("FRONTEND_URL", "https://darsana-orpin.vercel.app").rstrip("/")
    return {**_room_state(room), "invite_token": invite_token, "invite_url": f"{frontend_url}/classroom/{invite_token}"}


@router.get("/sessions/{session_id}")
def get_teacher_session(session_id: int, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    return _room_state(_teacher_room(session_id, authorization, db))


@router.post("/sessions/{session_id}/action/{action}")
def teacher_session_action(session_id: int, action: str, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    room = _teacher_room(session_id, authorization, db)
    if action == "approve":
        if room.status != "waiting" or not room.student_name:
            raise HTTPException(status_code=409, detail="لا يوجد طالب ينتظر الموافقة")
        teacher = db.get(SubscriptionAccount, room.teacher_id)
        plan = _active_plan(teacher) if teacher else "free"
        room.status = "active"
        # Start the five-minute limit only once the teacher approves the student.
        room.expires_at = _OPEN_ENDED_AT if plan == "pro_live" else _now() + timedelta(minutes=5)
    elif action == "decline":
        if room.status != "waiting":
            raise HTTPException(status_code=409, detail="لا يوجد طلب انتظار")
        _end_room(room, db)
        return _room_state(room)
    elif action == "end":
        _end_room(room, db)
        return _room_state(room)
    else:
        raise HTTPException(status_code=404, detail="الإجراء غير موجود")
    db.commit()
    return _room_state(room)


@router.post("/sessions/{session_id}/signals")
def teacher_send_signal(session_id: int, payload: SignalInput, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    room = _teacher_room(session_id, authorization, db)
    return _add_signal(room, "teacher", payload, db)


@router.get("/sessions/{session_id}/sync")
def teacher_sync(session_id: int, after_id: int = 0, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    room = _teacher_room(session_id, authorization, db)
    return {"room": _room_state(room), "items": _signals(room, "teacher", after_id, db)}


@router.get("/sessions/{session_id}/signals")
def teacher_get_signals(session_id: int, after_id: int = 0, authorization: str | None = Header(default=None), db: Session = Depends(get_db)):
    room = _teacher_room(session_id, authorization, db)
    return {"items": _signals(room, "teacher", after_id, db)}


@router.get("/invite/{invite_token}")
def get_invite_state(invite_token: str, db: Session = Depends(get_db)):
    return _room_state(_room_by_invite(invite_token, db))


@router.post("/invite/{invite_token}/join")
def join_session(invite_token: str, payload: JoinSessionInput, db: Session = Depends(get_db)):
    room = _room_by_invite(invite_token, db)
    name = payload.student_name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="اكتب اسمك")
    if room.status == "waiting":
        if room.student_name and room.student_name != name:
            raise HTTPException(status_code=409, detail="يوجد طالب آخر ينتظر الدخول")
        room.student_name = name
        db.commit()
    elif room.status == "active" and room.student_name != name:
        raise HTTPException(status_code=409, detail="هذه الحصة مرتبطة بطالب آخر")
    return _room_state(room)


@router.post("/invite/{invite_token}/signals")
def student_send_signal(invite_token: str, payload: SignalInput, db: Session = Depends(get_db)):
    room = _room_by_invite(invite_token, db)
    return _add_signal(room, "student", payload, db)


@router.get("/invite/{invite_token}/sync")
def student_sync(invite_token: str, after_id: int = 0, db: Session = Depends(get_db)):
    room = _room_by_invite(invite_token, db)
    return {"room": _room_state(room), "items": _signals(room, "student", after_id, db)}


@router.get("/invite/{invite_token}/signals")
def student_get_signals(invite_token: str, after_id: int = 0, db: Session = Depends(get_db)):
    room = _room_by_invite(invite_token, db)
    return {"items": _signals(room, "student", after_id, db)}


@router.post("/invite/{invite_token}/end")
def student_end_session(invite_token: str, db: Session = Depends(get_db)):
    room = _room_by_invite(invite_token, db)
    _end_room(room, db)
    return {"status": "ended"}
