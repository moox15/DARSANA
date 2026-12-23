from datetime import datetime
from typing import Literal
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


class TeacherClassCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)


class StudentClassJoinInput(BaseModel):
    join_code: str = Field(min_length=4, max_length=12)


class ClassQuizAssignInput(BaseModel):
    class_id: int = Field(gt=0)
    share_code: str = Field(min_length=4, max_length=32)


class AssignedQuizSummary(BaseModel):
    id: int
    title: str
    subject: str
    share_code: str
    class_id: int
    class_name: str
    teacher_name: str
    assigned_at: datetime


class ClassQuizAttemptRecord(BaseModel):
    id: int
    student_name: str
    score: int
    total: int
    percentage: int
    submitted_at: datetime


class TeacherClassSummary(BaseModel):
    id: int
    name: str
    join_code: str
    student_count: int
    created_at: datetime


class StudentClassSummary(BaseModel):
    id: int
    name: str
    teacher_name: str
    joined_at: datetime


class ClassStudentRecord(BaseModel):
    id: int
    full_name: str
    email: str
    joined_at: datetime


class StudentAttemptRecord(BaseModel):
    id: int
    quiz_title: str
    subject: str
    score: int
    total: int
    percentage: int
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


class PaymentRequestCreate(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=8, max_length=32)
    plan: Literal["plus", "pro", "pro_live"]
    transaction_reference: str = Field(min_length=3, max_length=120)


class PaymentRequestCreated(BaseModel):
    request_id: int
    status: str
    plan: str
    amount_egp: int
    access_token: str | None = None


class SubscriptionStatus(BaseModel):
    plan: Literal["free", "plus", "pro", "pro_live"]
    status: str
    expires_at: datetime | None = None
    pending_request_id: int | None = None
    pending_plan: str | None = None
    welcome_trial_expires_at: datetime | None = None
    trial_request_status: str | None = None
    trial_request_created_at: datetime | None = None
    trial_request_expires_at: datetime | None = None
    trial_used: bool = False
    welcome_trial_review_status: str | None = None


class AdminPaymentRequest(BaseModel):
    id: int
    email: str
    full_name: str
    phone: str
    plan: str
    amount_egp: int
    transaction_reference: str
    status: str
    created_at: datetime


class RegisterInput(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    referral_code: str | None = Field(default=None, min_length=4, max_length=16)
    account_type: Literal["teacher", "student"] = "teacher"


class LoginInput(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)


class GoogleLoginInput(BaseModel):
    credential: str = Field(min_length=20)
    referral_code: str | None = Field(default=None, min_length=4, max_length=16)
    account_type: Literal["teacher", "student"] = "teacher"


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    id: int
    full_name: str
    email: str
    plan: Literal["free", "plus", "pro", "pro_live"]
    expires_at: datetime | None = None
    welcome_trial_expires_at: datetime | None = None
    trial_request_status: str | None = None
    trial_request_created_at: datetime | None = None
    trial_request_expires_at: datetime | None = None
    trial_used: bool = False
    welcome_trial_review_status: str | None = None
    referral_code: str | None = None
    account_type: Literal["teacher", "student"] = "teacher"


class ForgotPasswordInput(BaseModel):
    email: str = Field(min_length=5, max_length=254)


class ResetPasswordInput(BaseModel):
    token: str = Field(min_length=20)
    new_password: str = Field(min_length=8, max_length=128)


class AdminLoginInput(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=8, max_length=128)


class AdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class ClassQuizPendingStudent(BaseModel):
    id: int
    full_name: str
    email: str


class ClassQuizSummary(BaseModel):
    class_student_count: int
    submitted_student_count: int
    pending_student_count: int
    average_percentage: int
    pending_students: list[ClassQuizPendingStudent]


class TeacherOverviewClass(BaseModel):
    id: int
    name: str
    student_count: int
    assigned_quiz_count: int


class TeacherOverviewAttempt(BaseModel):
    id: int
    student_name: str
    quiz_title: str
    score: int
    total: int
    percentage: int
    submitted_at: datetime


class TeacherOverviewSummary(BaseModel):
    total_classes: int
    total_students: int
    total_quizzes: int
    assigned_quizzes: int
    total_attempts: int
    average_best_percentage: int
    classes: list[TeacherOverviewClass]
    recent_attempts: list[TeacherOverviewAttempt]


class StudentPerformanceSummary(BaseModel):
    student_id: int
    student_name: str
    class_name: str
    attempts_count: int
    average_percentage: int
    best_percentage: int
    attempts: list[StudentAttemptRecord]
