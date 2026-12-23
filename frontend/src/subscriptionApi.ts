import { apiRequest } from './sharedApi';

export type Plan = 'free' | 'plus' | 'pro' | 'pro_live';
export type SubscriptionInfo = { plan: Plan; status: string; expires_at: string | null; pending_request_id: number | null; pending_plan: string | null; welcome_trial_expires_at?: string | null; trial_request_status?: string | null; trial_request_created_at?: string | null; trial_request_expires_at?: string | null; trial_used?: boolean; welcome_trial_review_status?: string | null };
export type PaymentRequestInput = { email: string; full_name: string; phone: string; plan: 'plus' | 'pro' | 'pro_live'; transaction_reference: string };
export type PaymentRequestResult = { request_id: number; status: string; plan: string; amount_egp: number; access_token: string | null };
export type AdminPaymentRequest = { id: number; email: string; full_name: string; phone: string; plan: string; amount_egp: number; transaction_reference: string; status: string; created_at: string };

export type ReferralSummary = { referral_code: string; referral_link: string; qualified_referrals: number; pending_referrals: number; total_referrals: number; next_reward_at: number; rewards: { milestone: number; days: number; created_at: string }[] };
export async function getReferralSummary(token: string): Promise<ReferralSummary> {
  return apiRequest<ReferralSummary>('/api/referrals/me', { headers: { Authorization: 'Bearer ' + token } });
}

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
export type TeacherClass = { id: number; name: string; join_code: string; student_count: number; created_at: string };
export type StudentClass = { id: number; name: string; teacher_name: string; joined_at: string };
export type ClassStudent = { id: number; full_name: string; email: string; joined_at: string };
export async function getTeacherClasses(token: string): Promise<TeacherClass[]> { return apiRequest('/api/teacher/classes', { headers: { Authorization: 'Bearer ' + token } }); }
export async function createTeacherClass(token: string, name: string): Promise<TeacherClass> { return apiRequest('/api/teacher/classes', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ name }) }); }
export async function getClassStudents(token: string, classId: number): Promise<ClassStudent[]> { return apiRequest('/api/teacher/classes/' + classId + '/students', { headers: { Authorization: 'Bearer ' + token } }); }
export async function getStudentClasses(token: string): Promise<StudentClass[]> { return apiRequest('/api/student/classes', { headers: { Authorization: 'Bearer ' + token } }); }
export async function joinStudentClass(token: string, joinCode: string): Promise<StudentClass> { return apiRequest('/api/student/classes/join', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ join_code: joinCode }) }); }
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
  referral_code?: string | null;
  referred_by_id?: number | null;
  welcome_trial_expires_at?: string | null;
};
export async function getAdminOverview(token: string): Promise<AdminOverview> {
  return apiRequest<AdminOverview>('/api/admin/overview', { headers: { Authorization: 'Bearer ' + token } });
}
export type AdminWelcomeTrial = { id: number; full_name: string; email: string; status: string; expires_at: string; created_at: string; referral_code?: string | null; referred_by_id?: number | null };
export async function getAdminWelcomeTrials(token: string): Promise<AdminWelcomeTrial[]> {
  return apiRequest<AdminWelcomeTrial[]>('/api/admin/welcome-trials', { headers: { Authorization: 'Bearer ' + token } });
}
export async function reviewAdminWelcomeTrial(id: number, token: string, action: 'approve' | 'reject') {
  return apiRequest<{ status: string; plan: Plan }>('/api/admin/welcome-trials/' + id + '/' + action, { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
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
  teacher_name?: string; teacher_email?: string; unread_count?: number; priority?: 'normal' | 'high' | 'urgent'; rating?: number | null;
};
export type SupportMessage = { id: number; sender: 'teacher' | 'admin'; body: string; created_at: string; attachment_data?: string | null; attachment_name?: string | null; attachment_type?: string | null };
export type SupportStats = { open: number; waiting_teacher: number; urgent: number; unread: number; resolved: number; average_response_minutes: number | null };
export type SupportAttachment = { attachment_data: string; attachment_name: string; attachment_type: string };
const teacherHeaders = (token: string) => ({ Authorization: 'Bearer ' + token });
const adminHeaders = (token: string) => ({ Authorization: 'Bearer ' + token });
export async function getSupportConversations(token: string): Promise<SupportConversation[]> {
  return apiRequest('/api/support/conversations', { headers: teacherHeaders(token) });
}
export async function createSupportConversation(payload: { subject: string; message: string } & Partial<SupportAttachment>, token: string): Promise<{ id: number }> {
  return apiRequest('/api/support/conversations', { method: 'POST', headers: teacherHeaders(token), body: JSON.stringify(payload) });
}
export async function getSupportMessages(id: number, token: string): Promise<SupportMessage[]> {
  return apiRequest('/api/support/conversations/' + id + '/messages', { headers: teacherHeaders(token) });
}
export async function sendSupportMessage(id: number, body: string, token: string, attachment?: SupportAttachment) {
  return apiRequest('/api/support/conversations/' + id + '/messages', { method: 'POST', headers: teacherHeaders(token), body: JSON.stringify({ body, ...attachment }) });
}
export async function rateSupportConversation(id: number, rating: number, comment: string, token: string) {
  return apiRequest('/api/support/conversations/' + id + '/rating', { method: 'POST', headers: teacherHeaders(token), body: JSON.stringify({ rating, comment }) });
}
export async function getAdminSupportConversations(token: string, filters: { q?: string; status?: string; priority?: string } = {}): Promise<SupportConversation[]> {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.status && filters.status !== 'all') params.set('status_filter', filters.status);
  if (filters.priority && filters.priority !== 'all') params.set('priority', filters.priority);
  return apiRequest('/api/admin/support/conversations' + (params.size ? '?' + params.toString() : ''), { headers: adminHeaders(token) });
}
export async function getAdminSupportStats(token: string): Promise<SupportStats> {
  return apiRequest('/api/admin/support/stats', { headers: adminHeaders(token) });
}
export async function getTeacherSupportUnread(token: string): Promise<{ unread_count: number }> {
  return apiRequest('/api/support/unread', { headers: teacherHeaders(token) });
}
export async function getAdminSupportMessages(id: number, token: string): Promise<SupportMessage[]> {
  return apiRequest('/api/admin/support/conversations/' + id + '/messages', { headers: adminHeaders(token) });
}
export async function sendAdminSupportMessage(id: number, body: string, token: string, attachment?: SupportAttachment) {
  return apiRequest('/api/admin/support/conversations/' + id + '/messages', { method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ body, ...attachment }) });
}
export async function setAdminSupportPriority(id: number, priority: 'normal' | 'high' | 'urgent', token: string) {
  return apiRequest('/api/admin/support/conversations/' + id + '/priority', { method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ priority }) });
}
export async function getAdminSupportNote(id: number, token: string): Promise<{ note: string }> {
  return apiRequest('/api/admin/support/conversations/' + id + '/notes', { headers: adminHeaders(token) });
}
export async function saveAdminSupportNote(id: number, note: string, token: string) {
  return apiRequest('/api/admin/support/conversations/' + id + '/notes', { method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ note }) });
}
export async function setAdminSupportStatus(id: number, status: 'open' | 'waiting_teacher' | 'resolved', token: string) {
  return apiRequest('/api/admin/support/conversations/' + id + '/status', { method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ status }) });
}


export type InstallAnnouncement = { enabled: boolean; message: string };
export async function getInstallAnnouncement(): Promise<InstallAnnouncement> {
  return apiRequest<InstallAnnouncement>('/api/public/install-announcement');
}
export async function getAdminInstallAnnouncement(token: string): Promise<InstallAnnouncement> {
  return apiRequest<InstallAnnouncement>('/api/admin/install-announcement', { headers: { Authorization: 'Bearer ' + token } });
}
export async function saveAdminInstallAnnouncement(token: string, payload: InstallAnnouncement): Promise<InstallAnnouncement> {
  return apiRequest<InstallAnnouncement>('/api/admin/install-announcement', { method: 'PUT', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(payload) });
}


export type TeacherNotification = { id: number; title: string; body: string; type: string; created_at: string; read: boolean };
export type NotificationList = { items: TeacherNotification[]; unread_count: number };
export async function getTeacherNotifications(token: string): Promise<NotificationList> {
  return apiRequest('/api/teacher/notifications', { headers: { Authorization: 'Bearer ' + token } });
}
export async function markTeacherNotificationRead(id: number, token: string) {
  return apiRequest('/api/teacher/notifications/' + id + '/read', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
}
export type AdminNotification = { id: number; title: string; body: string; audience: string; type: string; active: boolean; created_at: string };
export async function getAdminNotifications(token: string): Promise<AdminNotification[]> {
  return apiRequest('/api/admin/notifications', { headers: { Authorization: 'Bearer ' + token } });
}
export async function createAdminNotification(token: string, payload: { title: string; body: string; audience: 'all'; type: string }) {
  return apiRequest<AdminNotification>('/api/admin/notifications', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(payload) });
}
export async function deleteAdminNotification(id: number, token: string) {
  return apiRequest('/api/admin/notifications/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
}
export type PublicPost = { id: number; title: string; body: string; type: string; published: boolean; created_at: string; updated_at: string };
export async function getPublicPosts(): Promise<PublicPost[]> {
  return apiRequest('/api/public/posts');
}
export async function getAdminPosts(token: string): Promise<PublicPost[]> {
  return apiRequest('/api/admin/posts', { headers: { Authorization: 'Bearer ' + token } });
}
export async function createAdminPost(token: string, payload: Pick<PublicPost, 'title' | 'body' | 'type' | 'published'>) {
  return apiRequest<PublicPost>('/api/admin/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(payload) });
}
export async function updateAdminPost(id: number, token: string, payload: Pick<PublicPost, 'title' | 'body' | 'type' | 'published'>) {
  return apiRequest<PublicPost>('/api/admin/posts/' + id, { method: 'PUT', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(payload) });
}
export async function deleteAdminPost(id: number, token: string) {
  return apiRequest('/api/admin/posts/' + id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
}
export async function activateAdminWeeklyTrial(token: string) {
  return apiRequest<{ affected: number; expires_at: string }>('/api/admin/weekly-trial/activate', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({}) });
}
export type WeeklyTrialState = { id: number; title: string; body: string; expires_at: string; active: boolean };
export async function getWeeklyTrialState(): Promise<WeeklyTrialState | null> {
  return apiRequest('/api/public/weekly-trial');
}

export type AssignedQuiz = { id: number; title: string; subject: string; share_code: string; class_id: number; class_name: string; teacher_name: string; assigned_at: string };
export async function assignQuizToClass(token: string, classId: number, shareCode: string) {
  return apiRequest<{ status: string; assignment_id: number }>('/api/teacher/classes/' + classId + '/quizzes', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ class_id: classId, share_code: shareCode.trim().toUpperCase() }) });
}
export async function getStudentAssignedQuizzes(token: string): Promise<AssignedQuiz[]> {
  return apiRequest('/api/student/assigned-quizzes', { headers: { Authorization: 'Bearer ' + token } });
}

export type ClassQuizAttempt = { id: number; student_name: string; score: number; total: number; percentage: number; submitted_at: string };
export async function getClassAssignedQuizzes(token: string, classId: number): Promise<AssignedQuiz[]> {
  return apiRequest('/api/teacher/classes/' + classId + '/quizzes', { headers: { Authorization: 'Bearer ' + token } });
}
export async function getClassQuizResults(token: string, classId: number, quizId: number): Promise<ClassQuizAttempt[]> {
  return apiRequest('/api/teacher/classes/' + classId + '/quizzes/' + quizId + '/results', { headers: { Authorization: 'Bearer ' + token } });
}


export type ClassQuizSummary = {
  class_student_count: number;
  submitted_student_count: number;
  pending_student_count: number;
  average_percentage: number;
  pending_students: { id: number; full_name: string; email: string }[];
};
export async function getClassQuizSummary(token: string, classId: number, quizId: number): Promise<ClassQuizSummary> {
  return apiRequest('/api/teacher/classes/' + classId + '/quizzes/' + quizId + '/summary', { headers: { Authorization: 'Bearer ' + token } });
}


export type TeacherOverview = {
  total_classes: number;
  total_students: number;
  total_quizzes: number;
  assigned_quizzes: number;
  total_attempts: number;
  average_best_percentage: number;
  classes: { id: number; name: string; student_count: number; assigned_quiz_count: number }[];
  recent_attempts: { id: number; student_name: string; quiz_title: string; score: number; total: number; percentage: number; submitted_at: string }[];
};
export async function getTeacherOverview(token: string): Promise<TeacherOverview> {
  return apiRequest('/api/teacher/overview', { headers: { Authorization: 'Bearer ' + token } });
}


export type StudentPerformance = {
  student_id: number; student_name: string; class_name: string;
  attempts_count: number; average_percentage: number; best_percentage: number;
  attempts: { id: number; quiz_title: string; subject: string; score: number; total: number; percentage: number; submitted_at: string }[];
};
export async function getClassStudentPerformance(token: string, classId: number, studentId: number): Promise<StudentPerformance> {
  return apiRequest('/api/teacher/classes/' + classId + '/students/' + studentId + '/performance', { headers: { Authorization: 'Bearer ' + token } });
}
