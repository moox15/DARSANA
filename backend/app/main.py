import hashlib
import os
import secrets
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import Attempt, Quiz
from .schemas import (
    AttemptCreate, AttemptRecord, AttemptResult, PublicQuestion, PublicQuiz,
    QuizCreate, TeacherQuizCreated, TeacherQuizSummary,
)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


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
        yield

    app = FastAPI(title="DARSANA API", version="0.1.0", lifespan=lifespan)
    origins = [item.strip() for item in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if item.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    def require_quiz_owner(
        quiz_id: int,
        authorization: str | None,
        db: Session,
    ) -> Quiz:
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Owner token required")
        quiz = db.get(Quiz, quiz_id)
        if quiz is None:
            raise HTTPException(status_code=404, detail="Quiz not found")
        supplied = authorization.removeprefix("Bearer ").strip()
        if not secrets.compare_digest(token_hash(supplied), quiz.manage_token_hash):
            raise HTTPException(status_code=403, detail="Invalid owner token")
        return quiz

    @app.get("/health")
    def health():
        return {"status": "ok", "app": "DARSANA API", "version": "0.1.0"}

    @app.post("/api/quizzes", response_model=TeacherQuizCreated, status_code=201)
    def create_quiz(payload: QuizCreate, db: Session = Depends(get_db)):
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
            manage_token_hash=token_hash(owner_token),
            questions=[q.model_dump() for q in payload.questions],
        )
        db.add(quiz)
        db.commit()
        db.refresh(quiz)
        return TeacherQuizCreated(
            id=quiz.id,
            title=quiz.title,
            subject=quiz.subject,
            share_code=quiz.share_code,
            share_url_path=f"/quiz/{quiz.share_code}",
            manage_token=owner_token,
            created_at=quiz.created_at,
        )

    @app.get("/api/public/quizzes/{share_code}", response_model=PublicQuiz)
    def get_public_quiz(share_code: str, db: Session = Depends(get_db)):
        quiz = db.scalar(select(Quiz).where(Quiz.share_code == share_code))
        if quiz is None:
            raise HTTPException(status_code=404, detail="Quiz not found")
        return public_quiz(quiz)

    @app.post("/api/public/quizzes/{share_code}/attempts", response_model=AttemptResult, status_code=201)
    def submit_attempt(share_code: str, payload: AttemptCreate, db: Session = Depends(get_db)):
        quiz = db.scalar(select(Quiz).where(Quiz.share_code == share_code))
        if quiz is None:
            raise HTTPException(status_code=404, detail="Quiz not found")
        if not payload.student_name.strip():
            raise HTTPException(status_code=422, detail="Student name is required")
        total = len(quiz.questions)
        score = 0
        for index, question in enumerate(quiz.questions):
            selected = payload.answers.get(index)
            if selected is not None and 0 <= selected < len(question["options"]) and selected == question["answer"]:
                score += 1
        attempt = Attempt(
            quiz_id=quiz.id,
            student_name=payload.student_name.strip(),
            answers={str(k): v for k, v in payload.answers.items()},
            score=score,
            total=total,
        )
        db.add(attempt)
        db.commit()
        db.refresh(attempt)
        return AttemptResult(
            score=score,
            total=total,
            percentage=round(score / total * 100),
            submitted_at=attempt.submitted_at,
        )

    @app.get("/api/teacher/quizzes/{quiz_id}/results", response_model=list[AttemptRecord])
    def get_results(
        quiz_id: int,
        authorization: str | None = Header(default=None),
        db: Session = Depends(get_db),
    ):
        require_quiz_owner(quiz_id, authorization, db)
        return db.scalars(
            select(Attempt).where(Attempt.quiz_id == quiz_id).order_by(Attempt.submitted_at.desc())
        ).all()

    @app.get("/api/teacher/quizzes", response_model=list[TeacherQuizSummary])
    def list_teacher_quizzes(
        authorization: str | None = Header(default=None),
        db: Session = Depends(get_db),
    ):
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Owner token required")
        token = authorization.removeprefix("Bearer ").strip()
        quizzes = db.scalars(select(Quiz).order_by(Quiz.created_at.desc())).all()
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
