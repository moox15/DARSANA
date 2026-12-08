const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function readableErrorDetail(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((item) => {
      if (item && typeof item === 'object') {
        const entry = item as { msg?: unknown; loc?: unknown };
        const where = Array.isArray(entry.loc) ? entry.loc.filter(Boolean).join(' → ') : '';
        const message = typeof entry.msg === 'string' ? entry.msg : JSON.stringify(item);
        return where ? `${where}: ${message}` : message;
      }
      return String(item);
    }).join(' | ');
  }
  if (detail && typeof detail === 'object') {
    const value = detail as { message?: unknown; error?: unknown };
    if (typeof value.message === 'string') return value.message;
    if (typeof value.error === 'string') return value.error;
    return JSON.stringify(detail);
  }
  return 'حدث خطأ أثناء الاتصال بالخادم.';
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(API_BASE + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  });
  if (!response.ok) {
    let message = 'حدث خطأ أثناء الاتصال بالخادم.';
    try {
      const body = await response.json();
      message = readableErrorDetail(body?.detail ?? body?.message ?? body);
    } catch { /* fallback */ }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}
