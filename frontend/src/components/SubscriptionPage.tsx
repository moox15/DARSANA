import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Clock3, CreditCard, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { createPaymentRequest, getSubscription, type Plan, type SubscriptionInfo } from '../subscriptionApi';

const cashNumber = import.meta.env.VITE_VODAFONE_CASH_NUMBER || '';

export default function SubscriptionPage({ english, token, onToken, onBack, onRefresh }: {
  english: boolean; token: string; onToken: (value: string) => void; onBack: () => void;
  onRefresh: () => Promise<void>;
}) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [info, setInfo] = useState<SubscriptionInfo>({ plan: 'free', status: 'free', expires_at: null, pending_request_id: null, pending_plan: null });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [plan, setPlan] = useState<'plus' | 'pro'>('plus');
  const [reference, setReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = async () => {
    if (!token) return;
    try { setInfo(await getSubscription(token)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load subscription'); }
  };
  useEffect(() => { void refresh(); }, [token]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true); setError(''); setMessage('');
    try {
      const result = await createPaymentRequest({
        full_name: name.trim(), phone: phone.trim(), plan, transaction_reference: reference.trim(),
      }, token || undefined);
      if (result.access_token) onToken(result.access_token);
      setMessage(t('تم استلام طلبك رقم ' + result.request_id + '. هنراجع التحويل ونفعّل الباقة بعد التأكد من وصول المبلغ.', 'Request #' + result.request_id + ' received. We will verify the transfer and activate your plan.'));
      if (!result.access_token) await refresh();
      setReference('');
    } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إرسال الطلب.','Could not submit request.')); }
    finally { setLoading(false); }
  };

  const planLabel = (value: Plan) => value === 'pro' ? 'PRO' : value === 'plus' ? 'PLUS' : 'FREE';
  return <section className="page-content subscription-page">
    <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> DARSANA MEMBERSHIP</div><h1>{t('الاشتراك والباقات','Plans & subscription')}</h1><p>{t('اختار الباقة المناسبة واطلب تفعيلها بعد التحويل.','Choose a plan and request activation after payment.')}</p></div><button className="outline-btn" onClick={onBack}><ArrowRight size={15}/>{t('رجوع','Back')}</button></div>
    <div className="subscription-current"><div><span>{t('باقتك الحالية','Current plan')}</span><strong>{planLabel(info.plan)}</strong><small>{info.expires_at ? t('تنتهي في ','Expires on ') + new Date(info.expires_at).toLocaleDateString(english ? 'en-US' : 'ar-EG') : t('لا يوجد اشتراك مدفوع نشط','No active paid subscription')}</small>{info.pending_request_id && <small className="pending-payment">{t('طلب دفع قيد المراجعة رقم ','Payment request pending #') + info.pending_request_id + ' · ' + info.pending_plan?.toUpperCase()}</small>}</div><button className="outline-btn" onClick={() => { void refresh(); void onRefresh(); }}><RefreshCw size={14}/>{t('تحديث الحالة','Refresh status')}</button></div>
    <div className="subscription-plans">
      <article className={plan === 'plus' ? 'subscription-plan selected' : 'subscription-plan'} onClick={() => setPlan('plus')}><span className="plan-name">DARSANA PLUS</span><strong>50 <small>{t('جنيه / شهر','EGP / month')}</small></strong><p>{t('كل أدوات التدريس والاختبارات والتقييم.','Teaching, quizzes, PDF tools, exports, and assessment.')}</p><button type="button" className="outline-btn">{t('اختيار Plus','Choose Plus')}</button></article>
      <article className="subscription-plan pro"><span className="plan-name"><Sparkles size={14}/> DARSANA PRO</span><strong>100 <small>{t('جنيه / شهر','EGP / month')}</small></strong><p>{t('قريبًا: تسجيل الشرح بالصوت والمايك، وأدوات AI والتحليلات وإدارة الفصول المتقدمة. لن يتم تحصيل رسوم Pro قبل إطلاق مميزاتها.','Coming soon: lesson recording with microphone, AI tools, analytics, and advanced classroom management. Pro will not be charged before its features launch.')}</p><button type="button" className="outline-btn" disabled>{t('قريبًا','Coming soon')}</button></article>
    </div>
    <form className="subscription-form" onSubmit={submit}>
      <h2><CreditCard size={18}/>{t('طلب تفعيل الاشتراك','Request subscription activation')}</h2>
      <p>{t('حوّل المبلغ إلى رقم فودافون كاش التالي، ثم اكتب بيانات التحويل. لا يتم التفعيل إلا بعد مراجعة الإدارة.', 'Transfer the amount to the Vodafone Cash number below, then enter the transfer details. Activation happens only after admin verification.')}</p>
      <div className="cash-number"><span>{t('رقم فودافون كاش','Vodafone Cash number')}</span><strong>{cashNumber || t('سيتم إعلانه قريبًا','To be configured')}</strong></div>
      {!cashNumber && <p className="subscription-warning">{t('رقم المحفظة لم يتم ضبطه بعد. أضف VITE_VODAFONE_CASH_NUMBER في إعدادات الواجهة قبل استقبال المدفوعات.', 'Wallet number is not configured yet. Set VITE_VODAFONE_CASH_NUMBER before accepting payments.')}</p>}
      <div className="subscription-fields">
        <label>{t('الاسم الكامل','Full name')}<input required minLength={2} value={name} onChange={e => setName(e.target.value)} placeholder={t('اسم المدرس','Teacher name')}/></label>
        <label>{t('رقم الموبايل','Mobile number')}<input required minLength={8} value={phone} onChange={e => setPhone(e.target.value)} placeholder="01xxxxxxxxx"/></label>
        <label className="wide">{t('رقم العملية / مرجع التحويل','Transaction reference')}<input required minLength={3} value={reference} onChange={e => setReference(e.target.value)} placeholder={t('اكتب رقم العملية الظاهر في رسالة التحويل','Enter the transaction reference from the transfer message')}/></label>
      </div>
      {error && <p className="subscription-error" role="alert">{error}</p>}
      {message && <p className="subscription-success"><CheckCircle2 size={16}/>{message}</p>}
      <button className="primary-btn" type="submit" disabled={loading || !cashNumber}>{loading ? t('جاري إرسال الطلب...','Submitting...') : t('إرسال طلب التفعيل','Submit activation request')}</button>
      <small className="subscription-note"><ShieldCheck size={14}/>{t('لا تشارك أي رمز سري أو OTP. الإدارة تحتاج رقم العملية فقط للتحقق من التحويل.', 'Never share your PIN or OTP. Admin only needs the transaction reference to verify the transfer.')}</small>
    </form>
    <div className="subscription-international"><Clock3 size={16}/>{t('الدفع الدولي للمستخدمين خارج مصر قيد التجهيز. الأسعار ستظل معروضة بالجنيه المصري.', 'International payment options are being prepared. Prices will remain displayed in EGP.')}</div>
  </section>;
}
