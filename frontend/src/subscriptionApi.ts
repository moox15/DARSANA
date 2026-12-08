import { apiRequest } from './sharedApi';

export type Plan = 'free' | 'plus' | 'pro';
export type SubscriptionInfo = { plan: Plan; status: string; expires_at: string | null; pending_request_id: number | null; pending_plan: string | null };
export type PaymentRequestInput = { full_name: string; phone: string; plan: 'plus' | 'pro'; transaction_reference: string };
export type PaymentRequestResult = { request_id: number; status: string; plan: string; amount_egp: number; access_token: string | null };
export type AdminPaymentRequest = { id: number; full_name: string; phone: string; plan: string; amount_egp: number; transaction_reference: string; status: string; created_at: string };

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
export async function getAdminPaymentRequests(key: string): Promise<AdminPaymentRequest[]> {
  return apiRequest<AdminPaymentRequest[]>('/api/admin/payment-requests', { headers: { 'X-Admin-Key': key } });
}
export async function reviewPaymentRequest(id: number, key: string, action: 'approve' | 'reject') {
  return apiRequest<{ status: string }>('/api/admin/payment-requests/' + id + '/' + action, { method: 'POST', headers: { 'X-Admin-Key': key } });
}
