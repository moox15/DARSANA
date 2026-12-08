import { useState } from 'react';
import { Check, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { getAdminPaymentRequests, reviewPaymentRequest, type AdminPaymentRequest } from '../subscriptionApi';

export default function AdminSubscriptionsPage() {
  const [key, setKey] = useState('');
  const [rows, setRows] = useState<AdminPaymentRequest[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = async () => {
    setLoading(true); setError('');
    try { setRows(await getAdminPaymentRequests(key)); setLoaded(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load requests'); }
    finally { setLoading(false); }
  };
  const review = async (id: number, action: 'approve' | 'reject') => {
    if (!window.confirm(action === 'approve' ? 'Confirm that the transfer arrived and activate this subscription?' : 'Reject this payment request?')) return;
    try { await reviewPaymentRequest(id, key, action); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not review request'); }
  };
  return <section className="page-content subscription-page">
    <div className="welcome-row"><div><div className="eyebrow"><ShieldCheck size={14}/> ADMIN</div><h1>إدارة طلبات الاشتراك</h1><p>راجع التحويل يدويًا قبل تفعيل أي باقة.</p></div></div>
    <div className="subscription-form">
      <label>مفتاح الإدارة (DARSANA_ADMIN_KEY)<input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="Admin key"/></label>
      <button className="primary-btn" disabled={!key || loading} onClick={() => void load()}><RefreshCw size={15}/> {loading ? 'جاري التحميل...' : 'تحميل الطلبات'}</button>
      {error && <p className="subscription-error">{error}</p>}
      {loaded && <div className="admin-payment-list">{rows.map(row => <article className="admin-payment-row" key={row.id}>
        <div><b>#{row.id} · {row.full_name}</b><span>{row.phone} · {row.plan.toUpperCase()} · {row.amount_egp} EGP</span><small>مرجع العملية: {row.transaction_reference}</small><small>{new Date(row.created_at).toLocaleString('ar-EG')} · {row.status}</small></div>
        {row.status === 'pending' && <div className="admin-payment-actions"><button className="outline-btn" onClick={() => void review(row.id, 'approve')}><Check size={14}/> تفعيل</button><button className="outline-btn" onClick={() => void review(row.id, 'reject')}><X size={14}/> رفض</button></div>}
      </article>)}{rows.length === 0 && <p>لا توجد طلبات دفع حتى الآن.</p>}</div>}
    </div>
  </section>;
}
