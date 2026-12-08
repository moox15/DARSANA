const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
export type ApiQuestion = { prompt: string; options: string[]; answer: number };
export type PublicQuiz = { title: string; subject: string; questions: { id: number; prompt: string; options: string[] }[] };
export type PublishedQuiz = { id: number; title: string; subject: string; share_code: string; share_url_path: string; manage_token: string; created_at: string };
export type ApiAttempt = { id: number; student_name: string; score: number; total: number; submitted_at: string };
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_BASE) throw new Error('لم يتم إعداد عنوان الخادم. أضف VITE_API_BASE_URL في إعدادات النشر.');
  const response = await fetch(API_BASE + path, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  if (!response.ok) { let message = 'حدث خطأ أثناء الاتصال بالخادم.'; try { const body = await response.json(); message = body.detail || message; } catch { /* fallback */ } throw new Error(message); }
  return response.json() as Promise<T>;
}
export function publishQuiz(quiz: { title: string; subject: string; questions: ApiQuestion[] }) { return request<PublishedQuiz>('/api/quizzes', { method: 'POST', body: JSON.stringify(quiz) }); }
export function getPublicQuiz(code: string) { return request<PublicQuiz>('/api/public/quizzes/' + encodeURIComponent(code)); }
export function submitPublicAttempt(code: string, studentName: string, answers: Record<number, number>) { return request<{ score: number; total: number; percentage: number; submitted_at: string }>('/api/public/quizzes/' + encodeURIComponent(code) + '/attempts', { method: 'POST', body: JSON.stringify({ student_name: studentName, answers }) }); }
export function getTeacherResults(quizId: number, token: string) { return request<ApiAttempt[]>('/api/teacher/quizzes/' + quizId + '/results', { headers: { Authorization: 'Bearer ' + token } }); }
