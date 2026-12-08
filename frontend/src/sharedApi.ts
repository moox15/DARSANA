const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_BASE) throw new Error('لم يتم إعداد عنوان الخادم. أضف VITE_API_BASE_URL في إعدادات النشر.');
  const response = await fetch(API_BASE + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  if (!response.ok) {
    let message = 'حدث خطأ أثناء الاتصال بالخادم.';
    try { const body = await response.json(); message = body.detail || message; } catch { /* fallback */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}
