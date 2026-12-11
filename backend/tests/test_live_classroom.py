import hashlib
from datetime import datetime, timedelta, timezone
from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import create_app
from app.models import SubscriptionAccount


@pytest.fixture()
def live_client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app = create_app()

    @asynccontextmanager
    async def test_lifespan(_app):
        yield

    app.router.lifespan_context = test_lifespan
    app.dependency_overrides[get_db] = override_get_db
    with TestingSession() as db:
        db.add(SubscriptionAccount(
            access_token_hash=hashlib.sha256(b"teacher-secret").hexdigest(),
            full_name="Live Teacher",
        ))
        db.commit()

    with TestClient(app) as client:
        client.testing_session = TestingSession
        yield client

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def teacher_headers():
    return {"Authorization": "Bearer teacher-secret"}


def test_teacher_creates_student_joins_and_teacher_approves(live_client):
    created = live_client.post(
        "/api/live-classroom/sessions",
        json={"title": "Math lesson"},
        headers=teacher_headers(),
    )
    assert created.status_code == 201
    room = created.json()
    assert room["invite_token"]
    assert room["status"] == "waiting"

    joined = live_client.post(
        f"/api/live-classroom/invite/{room['invite_token']}/join",
        json={"student_name": "Student One"},
    )
    assert joined.status_code == 200
    assert joined.json()["student_name"] == "Student One"

    teacher_state = live_client.get(
        f"/api/live-classroom/sessions/{room['id']}",
        headers=teacher_headers(),
    )
    assert teacher_state.json()["student_name"] == "Student One"

    approved = live_client.post(
        f"/api/live-classroom/sessions/{room['id']}/action/approve",
        headers=teacher_headers(),
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "active"


def test_signaling_is_separated_by_sender_and_invite_is_revoked_on_end(live_client):
    created = live_client.post(
        "/api/live-classroom/sessions",
        json={},
        headers=teacher_headers(),
    )
    room = created.json()
    token = room["invite_token"]
    live_client.post(
        f"/api/live-classroom/invite/{token}/join",
        json={"student_name": "Student Two"},
    )
    live_client.post(
        f"/api/live-classroom/sessions/{room['id']}/action/approve",
        headers=teacher_headers(),
    )

    sent = live_client.post(
        f"/api/live-classroom/invite/{token}/signals",
        json={"kind": "chat", "payload": {"text": "Hello teacher"}},
    )
    assert sent.status_code == 200
    teacher_signals = live_client.get(
        f"/api/live-classroom/sessions/{room['id']}/signals",
        headers=teacher_headers(),
    ).json()["items"]
    assert len(teacher_signals) == 1
    assert teacher_signals[0]["sender"] == "student"
    assert teacher_signals[0]["payload"]["text"] == "Hello teacher"

    ended = live_client.post(
        f"/api/live-classroom/invite/{token}/end",
    )
    assert ended.status_code == 200
    revoked = live_client.get(f"/api/live-classroom/invite/{token}")
    assert revoked.status_code == 410


def test_live_classroom_requires_teacher_authentication(live_client):
    response = live_client.post("/api/live-classroom/sessions", json={})
    assert response.status_code == 401


def test_standard_plans_get_five_minutes_after_approval(live_client):
    created = live_client.post(
        "/api/live-classroom/sessions",
        json={},
        headers=teacher_headers(),
    )
    room = created.json()
    joined = live_client.post(
        f"/api/live-classroom/invite/{room['invite_token']}/join",
        json={"student_name": "Student One"},
    )
    assert joined.status_code == 200
    before = datetime.now(timezone.utc)
    approved = live_client.post(
        f"/api/live-classroom/sessions/{room['id']}/action/approve",
        headers=teacher_headers(),
    )
    assert approved.status_code == 200
    expiry = datetime.fromisoformat(approved.json()["expires_at"].replace("Z", "+00:00"))
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    remaining = (expiry - before).total_seconds()
    assert 295 <= remaining <= 301


def test_pro_live_session_has_no_practical_time_limit(live_client):
    with live_client.testing_session() as db:
        account = db.query(SubscriptionAccount).first()
        account.active_plan = "pro_live"
        account.expires_at = datetime.now(timezone.utc) + timedelta(days=30)
        db.commit()

    created = live_client.post(
        "/api/live-classroom/sessions",
        json={},
        headers=teacher_headers(),
    )
    room = created.json()
    joined = live_client.post(
        f"/api/live-classroom/invite/{room['invite_token']}/join",
        json={"student_name": "Student One"},
    )
    assert joined.status_code == 200
    approved = live_client.post(
        f"/api/live-classroom/sessions/{room['id']}/action/approve",
        headers=teacher_headers(),
    )
    assert approved.status_code == 200
    expiry = datetime.fromisoformat(approved.json()["expires_at"].replace("Z", "+00:00"))
    assert expiry.year == 9999
