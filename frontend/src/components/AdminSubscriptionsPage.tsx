import { useState } from 'react';
import { Check, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { getAdminPaymentRequests, reviewPaymentRequest, loginAdmin, type AdminPaymentRequest } from '../subscriptionApi';

export default function AdminSubscriptionsPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('darsana-admin-session') || '');
  const [rows, setRows] = useState<AdminPaymentRequest[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = async () => {
    setLoading(true); setError('');
    try { setRows(await getAdminPaymentRequests(adminToken)); setLoaded(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load requests'); }
    finally { setLoading(false); }
  };
  const review = async (id: number, action: 'approve' | 'reject') => {
    if (!window.confirm(action === 'approve' ? 'Confirm that the transfer arrived and activate this subscription?' : 'Reject this payment request?')) return;
    try { await reviewPaymentRequest(id, adminToken, action); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not review request'); }
  };
  return <section className="page-content subscription-page">
    <div className="welcome-row"><div><div className="eyebrow"><ShieldCheck size={14}/> ADMIN</div><h1>إدارة طلبات الاشتراك</h1><p>راجع التحويل يدويًا قبل تفعيل أي باقة.</p></div></div>
    <div className="subscription-form">
      <label>البريد الإلكتروني للأدمن<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@example.com"/></label>
      <label>كلمة المرور<input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Admin password"/></label>
      <button className="primary-btn" disabled={!email || !password || loading} onClick={async () => { setLoading(true); setError(''); try { const result = await loginAdmin(email, password); sessionStorage.setItem('darsana-admin-session', result.access_token); setAdminToken(result.access_token); } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تسجيل الدخول'); } finally { setLoading(false); } }}><ShieldCheck size={15}/> {loading ? 'جاري تسجيل الدخول...' : 'تسجيل دخول الأدمن'}</button>
      {adminToken && <button className="outline-btn" onClick={() => void load()}><RefreshCw size={15}/> تحميل الطلبات</button>}
      {error && <p className="subscription-error">{error}</p>}
      {loaded && <div className="admin-payment-list">{rows.map(row => <article className="admin-payment-row" key={row.id}>
        <div><b>#{row.id} · {row.full_name}</b><span>{row.phone} · {row.plan.toUpperCase()} · {row.amount_egp} EGP</span><small>مرجع العملية: {row.transaction_reference}</small><small>{new Date(row.created_at).toLocaleString('ar-EG')} · {row.status}</small></div>
        {row.status === 'pending' && <div className="admin-payment-actions"><button className="outline-btn" onClick={() => void review(row.id, 'approve')}><Check size={14}/> تفعيل</button><button className="outline-btn" onClick={() => void review(row.id, 'reject')}><X size={14}/> رفض</button></div>}
      </article>)}{rows.length === 0 && <p>لا توجد طلبات دفع حتى الآن.</p>}</div>}
    </div>
  </section>;
}
