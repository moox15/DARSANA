from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import create_app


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
    return TestClient(app)


def test_public_quiz_hides_answer_and_attempt_is_saved():
    client = build_client()
    created = client.post("/api/quizzes", json={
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
        headers={"Authorization": f"Bearer {quiz['manage_token']}"},
    )
    assert results.status_code == 200
    assert results.json()[0]["student_name"] == "Student One"


def test_results_require_owner_token():
    client = build_client()
    created = client.post("/api/quizzes", json={
        "title": "Quiz",
        "questions": [{"prompt": "Q?", "options": ["A", "B"], "answer": 0}],
    }).json()
    response = client.get(f"/api/teacher/quizzes/{created['id']}/results")
    assert response.status_code == 401


def test_postgres_urls_are_normalized_for_psycopg():
    from app.database import normalize_database_url

    assert normalize_database_url("postgres://user:pass@host/db") == "postgresql+psycopg://user:pass@host/db"
    assert normalize_database_url("postgresql://user:pass@host/db") == "postgresql+psycopg://user:pass@host/db"
    assert normalize_database_url("sqlite:///./test.db") == "sqlite:///./test.db"
