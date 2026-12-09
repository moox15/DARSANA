from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session
from datetime import datetime, timedelta, timezone
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import create_app
from app.models import SubscriptionAccount, TrialRequest


def build_client():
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
    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    client.test_engine = engine
    return client


def make_paid_token(client, monkeypatch, plan="pro"):
    account = client.post("/api/auth/register", json={
        "full_name": "Teacher One", "email": f"teacher-{plan}@example.com", "password": "StrongPass123",
    }).json()
    assert account["plan"] == "pro"
    return account["access_token"]


def test_public_quiz_hides_answer_and_attempt_is_saved(monkeypatch):
    client = build_client()
    subscription_token = make_paid_token(client, monkeypatch)
    created = client.post("/api/quizzes", headers={"X-Subscription-Token": subscription_token}, json={
        "title": "Python Basics",
        "subject": "Programming",
        "questions": [{"prompt": "2 + 2?", "options": ["3", "4", "5", "6"], "answer": 1}],
    })
    assert created.status_code == 201
    quiz = created.json()
    public = client.get(f"/api/public/quizzes/{quiz['share_code']}")
    assert public.status_code == 200
    assert "answer" not in public.json()["questions"][0]

    submitted = client.post(f"/api/public/quizzes/{quiz['share_code']}/attempts", json={
        "student_name": "Student One",
        "answers": {"0": 1},
    })
    assert submitted.status_code == 201
    assert submitted.json()["score"] == 1

    results = client.get(
        f"/api/teacher/quizzes/{quiz['id']}/results",
        headers={"Authorization": f"Bearer {quiz['manage_token']}", "X-Subscription-Token": subscription_token},
    )
    assert results.status_code == 200
    assert results.json()[0]["student_name"] == "Student One"


def test_results_require_owner_token(monkeypatch):
    client = build_client()
    subscription_token = make_paid_token(client, monkeypatch)
    created = client.post("/api/quizzes", headers={"X-Subscription-Token": subscription_token}, json={
        "title": "Quiz",
        "questions": [{"prompt": "Q?", "options": ["A", "B"], "answer": 0}],
    }).json()
    response = client.get(
        f"/api/teacher/quizzes/{created['id']}/results",
        headers={"X-Subscription-Token": subscription_token},
    )
    assert response.status_code == 401


def test_postgres_urls_are_normalized_for_psycopg():
    from app.database import normalize_database_url

    assert normalize_database_url("postgres://user:pass@host/db") == "postgresql+psycopg://user:pass@host/db"
    assert normalize_database_url("postgresql://user:pass@host/db") == "postgresql+psycopg://user:pass@host/db"
    assert normalize_database_url("sqlite:///./test.db") == "sqlite:///./test.db"

def test_manual_subscription_request_requires_admin_approval(monkeypatch):
    monkeypatch.setenv("DARSANA_ADMIN_KEY", "test-admin-secret")
    client = build_client()
    account = client.post("/api/auth/register", json={
        "full_name": "Teacher One", "email": "teacher-payment@example.com", "password": "StrongPass123",
    }).json()
    created = client.post("/api/subscriptions/requests", headers={
        "Authorization": f"Bearer {account['access_token']}",
    }, json={
        "email": "teacher-payment@example.com",
        "full_name": "Teacher One",
        "phone": "01000000000",
        "plan": "plus",
        "transaction_reference": "TX-12345",
    })
    assert created.status_code == 201
    request_data = created.json()
    assert request_data["amount_egp"] == 50
    token = account["access_token"]
    assert client.get("/api/subscriptions/me", headers={"Authorization": f"Bearer {token}"}).json()["plan"] == "pro"

    pending = client.get("/api/admin/payment-requests", headers={"X-Admin-Key": "test-admin-secret"})
    assert pending.status_code == 200
    assert pending.json()[0]["status"] == "pending"

    approved = client.post(
        f"/api/admin/payment-requests/{request_data['request_id']}/approve",
        headers={"X-Admin-Key": "test-admin-secret"},
    )
    assert approved.status_code == 200
    status_response = client.get("/api/subscriptions/me", headers={"Authorization": f"Bearer {token}"})
    assert status_response.status_code == 200
    assert status_response.json()["plan"] == "plus"
    assert status_response.json()["status"] == "active"


def test_admin_endpoints_reject_wrong_key(monkeypatch):
    monkeypatch.setenv("DARSANA_ADMIN_KEY", "real-secret")
    client = build_client()
    response = client.get("/api/admin/payment-requests", headers={"X-Admin-Key": "wrong"})
    assert response.status_code == 401

def test_free_plan_cannot_publish_quiz():
    client = build_client()
    response = client.post("/api/quizzes", json={
        "title": "Blocked Quiz",
        "questions": [{"prompt": "Q?", "options": ["A", "B"], "answer": 0}],
    })
    assert response.status_code == 401


def test_new_registration_gets_pro_trial_and_can_publish():
    client = build_client()
    account = client.post("/api/auth/register", json={
        "full_name": "New Teacher", "email": "new-teacher@example.com", "password": "StrongPass123",
    }).json()
    assert account["plan"] == "pro"
    assert account["welcome_trial_expires_at"] is not None
    response = client.post(
        "/api/quizzes",
        headers={"X-Subscription-Token": account["access_token"]},
        json={"title": "Trial Quiz", "questions": [{"prompt": "Q?", "options": ["A", "B"], "answer": 0}]},
    )
    assert response.status_code == 201


def test_teacher_registration_and_password_login():
    client = build_client()
    registered = client.post("/api/auth/register", json={
        "full_name": "Teacher Auth", "email": "teacher@example.com", "password": "StrongPass123",
    })
    assert registered.status_code == 201
    token = registered.json()["access_token"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()["email"] == "teacher@example.com"
    logged_in = client.post("/api/auth/login", json={
        "email": "TEACHER@example.com", "password": "StrongPass123",
    })
    assert logged_in.status_code == 200
    assert logged_in.json()["access_token"]
    assert client.post("/api/auth/login", json={
        "email": "teacher@example.com", "password": "wrong-password",
    }).status_code == 401


def test_teacher_registration_rejects_duplicate_email():
    client = build_client()
    payload = {"full_name": "Teacher", "email": "duplicate@example.com", "password": "StrongPass123"}
    assert client.post("/api/auth/register", json=payload).status_code == 201
    assert client.post("/api/auth/register", json=payload).status_code == 409


def test_admin_account_login_and_signed_session(monkeypatch):
    monkeypatch.setenv("DARSANA_ADMIN_EMAIL", "admin@darsana.test")
    monkeypatch.setenv("DARSANA_ADMIN_PASSWORD", "AdminPassword123")
    monkeypatch.setenv("DARSANA_AUTH_SECRET", "test-secret-that-is-long-enough-for-signing")
    client = build_client()
    login = client.post("/api/admin/login", json={
        "email": "admin@darsana.test", "password": "AdminPassword123",
    })
    assert login.status_code == 200
    token = login.json()["access_token"]
    assert client.get("/api/admin/payment-requests", headers={"Authorization": f"Bearer {token}"}).status_code == 200
    assert client.get("/api/admin/payment-requests", headers={"Authorization": "Bearer invalid"}).status_code == 401


def test_referrals_count_only_admin_approved_accounts_and_reward_at_ten(monkeypatch):
    monkeypatch.setenv("DARSANA_ADMIN_KEY", "test-admin-secret")
    client = build_client()
    owner = client.post("/api/auth/register", json={
        "full_name": "Referrer", "email": "referrer@example.com", "password": "StrongPass123",
    }).json()
    assert owner["referral_code"]

    referred = []
    for index in range(10):
        result = client.post("/api/auth/register", json={
            "full_name": f"Invited {index}", "email": f"invited-{index}@example.com",
            "password": "StrongPass123", "referral_code": owner["referral_code"],
        })
        assert result.status_code == 201
        referred.append(result.json())

    headers = {"Authorization": f"Bearer {owner['access_token']}"}
    before = client.get("/api/referrals/me", headers=headers).json()
    assert before["qualified_referrals"] == 0
    assert before["pending_referrals"] == 10
    assert before["total_referrals"] == 10
    assert before["rewards"] == []

    for account in referred:
        approved = client.post(
            f"/api/admin/welcome-trials/{account['id']}/approve",
            headers={"X-Admin-Key": "test-admin-secret"},
        )
        assert approved.status_code == 200

    after = client.get("/api/referrals/me", headers=headers).json()
    assert after["qualified_referrals"] == 10
    assert len(after["rewards"]) == 1
    assert after["rewards"][0]["milestone"] == 10
    assert after["rewards"][0]["days"] == 30

    duplicate = client.post(
        f"/api/admin/welcome-trials/{referred[-1]['id']}/approve",
        headers={"X-Admin-Key": "test-admin-secret"},
    )
    assert duplicate.status_code == 409


def test_invalid_referral_code_is_rejected():
    client = build_client()
    result = client.post("/api/auth/register", json={
        "full_name": "Invited User", "email": "invalid-ref@example.com",
        "password": "StrongPass123", "referral_code": "NOT-A-REAL-CODE",
    })
    assert result.status_code == 400



def test_five_day_trial_request_is_one_time_even_after_rejection(monkeypatch):
    monkeypatch.setenv('DARSANA_ADMIN_KEY', 'test-admin-secret')
    client = build_client()
    account = client.post("/api/auth/register", json={
        "full_name": "Legacy Teacher", "email": "legacy-trial@example.com", "password": "StrongPass123",
    }).json()
    # Simulate a legacy account that has not consumed the older 5-day trial.
    with Session(client.test_engine) as db:
        row = db.query(SubscriptionAccount).filter_by(email="legacy-trial@example.com").one()
        row.trial_used = False
        row.active_plan = 'free'
        row.expires_at = None
        db.commit()

    headers = {"Authorization": f"Bearer {account['access_token']}"}
    first = client.post("/api/subscriptions/trial-request", headers=headers)
    assert first.status_code == 201
    status = client.get("/api/subscriptions/me", headers=headers).json()
    assert status["trial_request_status"] == "pending"
    assert status["trial_used"] is True
    assert status["trial_request_expires_at"] is not None

    repeated = client.post("/api/subscriptions/trial-request", headers=headers)
    assert repeated.status_code == 409

    rejected = client.post(
        f"/api/admin/trial-requests/{first.json()['request_id']}/reject",
        headers={"X-Admin-Key": "test-admin-secret"},
    )
    assert rejected.status_code == 200
    after_rejection = client.post("/api/subscriptions/trial-request", headers=headers)
    assert after_rejection.status_code == 409


def test_five_day_trial_request_expires_from_admin_review_after_five_days(monkeypatch):
    monkeypatch.setenv('DARSANA_ADMIN_KEY', 'test-admin-secret')
    client = build_client()
    account = client.post("/api/auth/register", json={
        "full_name": "Old Trial Teacher", "email": "old-trial@example.com", "password": "StrongPass123",
    }).json()
    with Session(client.test_engine) as db:
        row = db.query(SubscriptionAccount).filter_by(email="old-trial@example.com").one()
        row.trial_used = False
        row.active_plan = 'free'
        row.expires_at = None
        db.add(TrialRequest(account_id=row.id, created_at=datetime.now(timezone.utc) - timedelta(days=6)))
        db.commit()

    headers = {"Authorization": f"Bearer {account['access_token']}"}
    status = client.get("/api/subscriptions/me", headers=headers).json()
    assert status["trial_request_status"] == "pending"
    assert datetime.fromisoformat(status["trial_request_expires_at"].replace("Z", "+00:00")) < datetime.now(timezone.utc)

    admin_rows = client.get("/api/admin/trial-requests", headers={"X-Admin-Key": "test-admin-secret"})
    assert admin_rows.status_code == 200
    assert admin_rows.json()[0]["status"] == "expired"
    review = client.post(
        f"/api/admin/trial-requests/{admin_rows.json()[0]['id']}/approve",
        headers={"X-Admin-Key": "test-admin-secret"},
    )
    assert review.status_code == 409


def test_admin_notifications_are_private_to_authenticated_teacher_and_read_state_is_per_account(monkeypatch):
    monkeypatch.setenv("DARSANA_ADMIN_KEY", "test-admin-secret")
    client = build_client()
    first = client.post("/api/auth/register", json={
        "full_name": "Teacher First", "email": "first-notify@example.com", "password": "StrongPass123",
    }).json()
    second = client.post("/api/auth/register", json={
        "full_name": "Teacher Second", "email": "second-notify@example.com", "password": "StrongPass123",
    }).json()
    assert client.get("/api/teacher/notifications").status_code == 401
    created = client.post("/api/admin/notifications", headers={"X-Admin-Key": "test-admin-secret"}, json={
        "title": "Platform update", "body": "A new feature is available.", "audience": "all", "type": "info",
    })
    assert created.status_code == 200
    notification_id = created.json()["id"]
    first_headers = {"Authorization": f"Bearer {first['access_token']}"}
    second_headers = {"Authorization": f"Bearer {second['access_token']}"}
    first_items = client.get("/api/teacher/notifications", headers=first_headers).json()
    assert first_items["unread_count"] == 1
    assert first_items["items"][0]["read"] is False
    assert client.post(f"/api/teacher/notifications/{notification_id}/read", headers=first_headers).status_code == 200
    assert client.get("/api/teacher/notifications", headers=first_headers).json()["unread_count"] == 0
    second_items = client.get("/api/teacher/notifications", headers=second_headers).json()
    assert second_items["unread_count"] == 1
    assert client.delete(f"/api/admin/notifications/{notification_id}", headers={"X-Admin-Key": "test-admin-secret"}).status_code == 200
    assert client.get("/api/teacher/notifications", headers=second_headers).json()["items"] == []


def test_public_hub_only_exposes_published_posts_and_admin_can_manage(monkeypatch):
    monkeypatch.setenv("DARSANA_ADMIN_KEY", "test-admin-secret")
    client = build_client()
    assert client.post("/api/admin/posts", json={"title": "No auth", "body": "blocked"}).status_code == 401
    headers = {"X-Admin-Key": "test-admin-secret"}
    draft = client.post("/api/admin/posts", headers=headers, json={
        "title": "Draft", "body": "Hidden draft", "type": "guide", "published": False,
    })
    assert draft.status_code == 200
    assert client.get("/api/public/posts").json() == []
    published = client.post("/api/admin/posts", headers=headers, json={
        "title": "Welcome", "body": "Public lesson tips", "type": "guide", "published": True,
    })
    assert published.status_code == 200
    posts = client.get("/api/public/posts").json()
    assert len(posts) == 1 and posts[0]["title"] == "Welcome"
    updated = client.put(f"/api/admin/posts/{published.json()['id']}", headers=headers, json={
        "title": "Welcome updated", "body": "New text", "type": "update", "published": True,
    })
    assert updated.status_code == 200
    assert client.get("/api/public/posts").json()[0]["title"] == "Welcome updated"
    assert client.delete(f"/api/admin/posts/{published.json()['id']}", headers=headers).status_code == 200
    assert client.get("/api/public/posts").json() == []


def test_admin_weekly_promo_is_seven_days_and_does_not_mutate_subscriptions(monkeypatch):
    monkeypatch.setenv("DARSANA_ADMIN_KEY", "test-admin-secret")
    client = build_client()
    account = client.post("/api/auth/register", json={
        "full_name": "Promo Teacher", "email": "promo-teacher@example.com", "password": "StrongPass123",
    }).json()
    before = client.get("/api/subscriptions/me", headers={"Authorization": f"Bearer {account['access_token']}"}).json()
    unauth = client.post("/api/admin/weekly-trial/activate", json={})
    assert unauth.status_code == 401
    activated = client.post("/api/admin/weekly-trial/activate", headers={"X-Admin-Key": "test-admin-secret"}, json={})
    assert activated.status_code == 200
    assert activated.json()["affected"] == 1
    promo = client.get("/api/public/weekly-trial").json()
    assert promo["active"] is True
    remaining = datetime.fromisoformat(promo["expires_at"].replace("Z", "+00:00")) - datetime.now(timezone.utc)
    assert timedelta(days=6, hours=23) <= remaining <= timedelta(days=7, seconds=2)
    after = client.get("/api/subscriptions/me", headers={"Authorization": f"Bearer {account['access_token']}"}).json()
    assert after["plan"] == before["plan"]
    assert after["expires_at"] == before["expires_at"]
