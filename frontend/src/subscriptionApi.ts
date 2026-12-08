import { apiRequest } from './sharedApi';

export type Plan = 'free' | 'plus' | 'pro';
export type SubscriptionInfo = { plan: Plan; status: string; expires_at: string | null; pending_request_id: number | null; pending_plan: string | null };
export type PaymentRequestInput = { email: string; full_name: string; phone: string; plan: 'plus' | 'pro'; transaction_reference: string };
export type PaymentRequestResult = { request_id: number; status: string; plan: string; amount_egp: number; access_token: string | null };
export type AdminPaymentRequest = { id: number; email: string; full_name: string; phone: string; plan: string; amount_egp: number; transaction_reference: string; status: string; created_at: string };

export async function getSubscription(token: string): Promise<SubscriptionInfo> {
  return apiRequest<SubscriptionInfo>('/api/subscriptions/me', { headers: { Authorization: 'Bearer ' + token } });
}
export async function createPaymentRequest(payload: PaymentRequestInput, token?: string): Promise<PaymentRequestResult> {
  return apiRequest<PaymentRequestResult>('/api/subscriptions/requests', {
    method: 'POST',
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: JSON.stringify(payload),
  });
}
export async function loginAdmin(email: string, password: string): Promise<{ access_token: string }> {
  return apiRequest<{ access_token: string }>('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}
export async function getAdminPaymentRequests(token: string): Promise<AdminPaymentRequest[]> {
  return apiRequest<AdminPaymentRequest[]>('/api/admin/payment-requests', { headers: { Authorization: 'Bearer ' + token } });
}
export async function reviewPaymentRequest(id: number, token: string, action: 'approve' | 'reject') {
  return apiRequest<{ status: string }>('/api/admin/payment-requests/' + id + '/' + action, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
}


export type TeacherAccount = { id: number; full_name: string; email: string; plan: Plan; expires_at: string | null };
export async function getTeacherAccount(token: string): Promise<TeacherAccount> {
  return apiRequest<TeacherAccount>('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } });
}

export type AdminOverview = {
  total_teachers: number;
  active_subscriptions: number;
  pending_payments: number;
  approved_revenue_egp: number;
  total_quizzes: number;
  total_attempts: number;
};
export type AdminTeacher = {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  plan: Plan;
  expires_at: string | null;
  created_at: string;
};
export async function getAdminOverview(token: string): Promise<AdminOverview> {
  return apiRequest<AdminOverview>('/api/admin/overview', { headers: { Authorization: 'Bearer ' + token } });
}
export async function getAdminTeachers(token: string): Promise<AdminTeacher[]> {
  return apiRequest<AdminTeacher[]>('/api/admin/teachers', { headers: { Authorization: 'Bearer ' + token } });
}

export type AdminTrialRequest = { id: number; full_name: string; email: string; status: string; created_at: string };
export async function requestTrial(token: string) {
  return apiRequest<{ request_id: number; status: string; trial_days: number }>('/api/subscriptions/trial-request', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
}
export async function getAdminTrialRequests(token: string): Promise<AdminTrialRequest[]> {
  return apiRequest<AdminTrialRequest[]>('/api/admin/trial-requests', { headers: { Authorization: 'Bearer ' + token } });
}
export async function reviewTrialRequest(id: number, token: string, action: 'approve' | 'reject') {
  return apiRequest<{ status: string }>('/api/admin/trial-requests/' + id + '/' + action, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
}
export async function assignTeacherPlan(id: number, token: string, plan: Plan, days: number) {
  return apiRequest<{ status: string }>('/api/admin/teachers/' + id + '/assign-plan', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ plan, days }) });
}


export type SupportConversation = {
  id: number; subject: string; status: string; updated_at: string; last_message: string;
  teacher_name?: string; teacher_email?: string;
};
export type SupportMessage = { id: number; sender: 'teacher' | 'admin'; body: string; created_at: string };
const teacherHeaders = (token: string) => ({ Authorization: 'Bearer ' + token });
const adminHeaders = (token: string) => ({ Authorization: 'Bearer ' + token });
export async function getSupportConversations(token: string): Promise<SupportConversation[]> {
  return apiRequest('/api/support/conversations', { headers: teacherHeaders(token) });
}
export async function createSupportConversation(payload: { subject: string; message: string }, token: string): Promise<{ id: number }> {
  return apiRequest('/api/support/conversations', { method: 'POST', headers: teacherHeaders(token), body: JSON.stringify(payload) });
}
export async function getSupportMessages(id: number, token: string): Promise<SupportMessage[]> {
  return apiRequest('/api/support/conversations/' + id + '/messages', { headers: teacherHeaders(token) });
}
export async function sendSupportMessage(id: number, body: string, token: string) {
  return apiRequest('/api/support/conversations/' + id + '/messages', { method: 'POST', headers: teacherHeaders(token), body: JSON.stringify({ body }) });
}
export async function getAdminSupportConversations(token: string): Promise<SupportConversation[]> {
  return apiRequest('/api/admin/support/conversations', { headers: adminHeaders(token) });
}
export async function getAdminSupportMessages(id: number, token: string): Promise<SupportMessage[]> {
  return apiRequest('/api/admin/support/conversations/' + id + '/messages', { headers: adminHeaders(token) });
}
export async function sendAdminSupportMessage(id: number, body: string, token: string) {
  return apiRequest('/api/admin/support/conversations/' + id + '/messages', { method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ body }) });
}
export async function setAdminSupportStatus(id: number, status: 'open' | 'waiting_teacher' | 'resolved', token: string) {
  return apiRequest('/api/admin/support/conversations/' + id + '/status', { method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ status }) });
}
