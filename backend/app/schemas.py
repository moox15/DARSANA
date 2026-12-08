from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class QuestionInput(BaseModel):
    prompt: str = Field(min_length=1, max_length=2000)
    options: list[str] = Field(min_length=2, max_length=6)
    answer: int = Field(ge=0, le=5)


class QuizCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    subject: str = Field(default="", max_length=120)
    questions: list[QuestionInput] = Field(min_length=1, max_length=100)


class PublicQuestion(BaseModel):
    id: int
    prompt: str
    options: list[str]


class PublicQuiz(BaseModel):
    title: str
    subject: str
    questions: list[PublicQuestion]


class AttemptCreate(BaseModel):
    student_name: str = Field(min_length=1, max_length=120)
    answers: dict[int, int]


class AttemptResult(BaseModel):
    score: int
    total: int
    percentage: int
    submitted_at: datetime


class AttemptRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    student_name: str
    score: int
    total: int
    submitted_at: datetime


class TeacherQuizCreated(BaseModel):
    id: int
    title: str
    subject: str
    share_code: str
    share_url_path: str
    manage_token: str
    created_at: datetime


class TeacherQuizSummary(BaseModel):
    id: int
    title: str
    subject: str
    share_code: str
    attempts_count: int
    average_percentage: int
    created_at: datetime
