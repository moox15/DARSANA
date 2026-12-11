import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Check, CheckCircle2, Clock3, CreditCard, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { createPaymentRequest, getSubscription, requestTrial, getReferralSummary, type ReferralSummary, type Plan, type SubscriptionInfo } from '../subscriptionApi';

const cashNumber = '01022012702';

export default function SubscriptionPage({ english, token, onToken, onBack, onRefresh }: {
  english: boolean; token: string; onToken: (value: string) => void; onBack: () => void;
  onRefresh: () => Promise<void>;
}) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [info, setInfo] = useState<SubscriptionInfo>({ plan: 'free', status: 'free', expires_at: null, pending_request_id: null, pending_plan: null });
  const [referral, setReferral] = useState<ReferralSummary | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [plan, setPlan] = useState<'plus' | 'pro' | 'pro_live'>('plus');
  const [reference, setReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [trialLoading, setTrialLoading] = useState(false);

  const refresh = async () => {
    if (!token) return;
    try { setInfo(await getSubscription(token)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not load subscription'); }
    try { setReferral(await getReferralSummary(token)); } catch { setReferral(null); }
  };
  useEffect(() => { void refresh(); }, [token]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true); setError(''); setMessage('');
    try {
      const result = await createPaymentRequest({
        email: email.trim().toLowerCase(), full_name: name.trim(), phone: phone.trim(), plan, transaction_reference: reference.trim(),
      }, token || undefined);
      if (result.access_token) onToken(result.access_token);
      setMessage(t('تم استلام طلبك رقم ' + result.request_id + '. هنراجع التحويل ونفعّل الباقة بعد التأكد من وصول المبلغ.', 'Request #' + result.request_id + ' received. We will verify the transfer and activate your plan.'));
      if (!result.access_token) await refresh();
      setReference('');
    } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إرسال الطلب.','Could not submit request.')); }
    finally { setLoading(false); }
  };

  const submitTrial = async () => {
    setTrialLoading(true); setError(''); setMessage('');
    try { const result = await requestTrial(token); setMessage(t('تم إرسال طلب التجربة لمدة 5 أيام. سيتم تفعيله بعد موافقة الإدارة.', 'Your 5-day trial request was submitted and awaits admin approval.')); }
    catch (e) { setError(e instanceof Error ? e.message : t('تعذر إرسال طلب التجربة.','Could not request trial.')); }
    finally { setTrialLoading(false); }
  };

  const planLabel = (value: Plan) => value === 'pro_live' ? 'PRO LIVE' : value === 'pro' ? 'PRO' : value === 'plus' ? 'PLUS' : 'FREE';
  return <section className="page-content subscription-page">
    {info.welcome_trial_expires_at && new Date(info.welcome_trial_expires_at).getTime() > Date.now() && <div style={{background:'#eef6ff',border:'1px solid #c8def8',borderRadius:14,padding:16,marginBottom:16}}><b>{t('🎉 مبروك! حصلت على Pro مجانًا لمدة 7 أيام','🎉 You got 7 days of Pro for free!')}</b><p style={{margin:'6px 0 0'}}>{t('تنتهي الفترة المجانية في ','Your free Pro period ends on ')}{new Date(info.welcome_trial_expires_at).toLocaleDateString(english?'en-US':'ar-EG')}. {t('سيتم مراجعة الحساب من الإدارة.','Your account will be reviewed by the admin.')}</p></div>}
    {referral && <div style={{background:'#fff',border:'1px solid #e5e9f0',borderRadius:14,padding:16,marginBottom:16}}><h3 style={{marginTop:0}}>{t('ادعُ أصدقاءك واكسب Pro','Invite friends and earn Pro')}</h3><p>{t('شارك رابطك. كل 10 تسجيلات جديدة مؤهلة تمنحك 30 يوم Pro مجانًا.','Share your link. Every 10 eligible new signups earn you 30 days of Pro.')}</p><div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><code dir="ltr" style={{padding:10,background:'#f5f7fa',borderRadius:8,overflowWrap:'anywhere'}}>{referral.referral_link}</code><button className="primary-btn" type="button" onClick={()=>void navigator.clipboard.writeText(referral.referral_link)}>{t('نسخ الرابط','Copy link')}</button></div><p>{t('إجمالي التسجيلات من رابطك: ','Total signups from your link: ')}<b>{referral.total_referrals}</b> · {t('بانتظار موافقتك/مراجعة الإدارة: ','Pending admin approval: ')}<b>{referral.pending_referrals}</b> · {t('المقبول: ','Approved: ')}<b>{referral.qualified_referrals}</b> / {referral.next_reward_at} · {t('المتبقي للمكافأة بعد الموافقات: ','Remaining after approvals: ')}{Math.max(0,referral.next_reward_at-referral.qualified_referrals)}</p>{referral.rewards.length>0 && <small>{t('مكافآت Pro المستلمة: ','Pro rewards earned: ')}{referral.rewards.length}</small>}</div>}
    <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/> DARSANA MEMBERSHIP</div><h1>{t('الاشتراك والباقات','Plans & subscription')}</h1><p>{t('اختار الباقة المناسبة واطلب تفعيلها بعد التحويل.','Choose a plan and request activation after payment.')}</p></div><button className="outline-btn" onClick={onBack}><ArrowRight size={15}/>{t('رجوع','Back')}</button></div>
    <div className="subscription-current"><div><span>{t('باقتك الحالية','Current plan')}</span><strong>{planLabel(info.plan)}</strong><small>{info.expires_at ? t('تنتهي في ','Expires on ') + new Date(info.expires_at).toLocaleDateString(english ? 'en-US' : 'ar-EG') : t('لا يوجد اشتراك مدفوع نشط','No active paid subscription')}</small>{info.pending_request_id && <small className="pending-payment">{t('طلب دفع قيد المراجعة رقم ','Payment request pending #') + info.pending_request_id + ' · ' + info.pending_plan?.toUpperCase()}</small>}</div><button className="outline-btn" onClick={() => { void refresh(); void onRefresh(); }}><RefreshCw size={14}/>{t('تحديث الحالة','Refresh status')}</button></div>
    {(!info.trial_used && !info.trial_request_status) && <div className="subscription-current" style={{ marginTop: 14 }}><div><strong>{t("فترة تجريبية مجانية","Free trial")}</strong><small>{t("اطلب تجربة Plus لمدة 5 أيام مرة واحدة فقط لكل حساب. الطلب صالح لمدة 5 أيام، وبعدها يختفي ولا يمكن تقديم طلب جديد.","Request a one-time 5-day Plus trial. The request stays available for 5 days, then disappears and cannot be submitted again.")}</small></div><button className="outline-btn" type="button" disabled={trialLoading || info.plan !== "free"} onClick={() => void submitTrial()}>{trialLoading ? t("جاري الإرسال...","Submitting...") : t("طلب تجربة 5 أيام","Request 5-day trial")}</button></div>}
    {info.trial_request_status && info.trial_request_expires_at && new Date(info.trial_request_expires_at).getTime() > Date.now() && <div className="subscription-current" style={{ marginTop: 14 }}><div><strong>{t("طلب التجربة المجانية","Free trial request")}</strong><small>{info.trial_request_status === "pending" ? t("طلبك قيد مراجعة الإدارة.","Your request is waiting for admin review.") : info.trial_request_status === "approved" ? t("تمت الموافقة على طلب التجربة لمدة 5 أيام.","Your 5-day trial has been approved.") : t("تم رفض طلب التجربة. لا يمكن تقديم طلب آخر من نفس الحساب.","Your trial request was rejected. This account cannot submit another request.")}</small><small>{t("ينتهي عرض الطلب في: ","Request window ends: ")}{new Date(info.trial_request_expires_at).toLocaleDateString(english ? "en-US" : "ar-EG")}</small></div><span className="pending-payment">{t("تم استخدام فرصة التجربة","Trial request used")}</span></div>}
    <div className="subscription-plans">
      <article className="subscription-plan free-plan">
        <span className="plan-name">DARSANA FREE</span>
        <strong>0 <small>{t('جنيه / شهر','EGP / month')}</small></strong>
        <p>{t('ابدأ باستخدام أدوات درسنا الأساسية مجانًا.','Get started with the essential DARSANA tools for free.')}</p>
        <ul className="plan-features">
          <li>{t('سبورة ذكية للكتابة والرسم بالقلم والممحاة','Smart whiteboard with pen and eraser')}</li>
          <li>{t('إنشاء الدروس وحفظها تلقائيًا على جهازك','Create lessons with automatic local saving')}</li>
          <li>{t('تصدير الصفحات كصور أو ملف PDF','Export pages as images or PDF')}</li>
          <li>{t('فصل مباشر لمدة 5 دقائق لكل حصة','5 minutes per live classroom session')}</li>
        </ul>
        <span className="plan-current-label">{t('متاحة مجانًا','Free forever')}</span>
      </article>
      <article className={plan === 'plus' ? 'subscription-plan selected' : 'subscription-plan'} onClick={() => setPlan('plus')}>
        <span className="plan-name">DARSANA PLUS {plan === 'plus' && <Check size={15}/>}</span>
        <strong>50 <small>{t('جنيه / شهر','EGP / month')}</small></strong>
        <p>{t('كل الأدوات الأساسية مع أدوات تجهيز الدروس والتقييم.','Everything in Free, plus lesson preparation and assessment tools.')}</p>
        <ul className="plan-features">
          <li>{t('كل مميزات الباقة المجانية','Everything in Free')}</li>
          <li>{t('فتح ملفات PDF والشرح عليها','Open and annotate PDF files')}</li>
          <li>{t('استيراد واستعادة النسخ الاحتياطية','Import and restore lesson backups')}</li>
          <li>{t('إنشاء الاختبارات وتجربتها ومتابعة النتائج','Create quizzes, preview tests, and track results')}</li>
          <li>{t('فصل مباشر لمدة 5 دقائق لكل حصة','5 minutes per live classroom session')}</li>
        </ul>
        <button type="button" className="outline-btn" onClick={() => setPlan('plus')}>{plan === 'plus' ? t('تم اختيار Plus ✓','Plus selected ✓') : t('اختيار Plus','Choose Plus')}</button>
      </article>
      <article className={plan === 'pro' ? 'subscription-plan pro selected' : 'subscription-plan pro'} onClick={() => setPlan('pro')}>
        <span className="plan-name"><Sparkles size={14}/> DARSANA PRO {plan === 'pro' && <Check size={15}/>}</span>
        <strong>100 <small>{t('جنيه / شهر','EGP / month')}</small></strong>
        <p>{t('للمدرس اللي عايز يسجل شرحه ويضيف الصوت للحصة.','For teachers who want to record lessons and add voice.')}</p>
        <ul className="plan-features">
          <li>{t('كل مميزات باقة Plus','Everything in Plus')}</li>
          <li>{t('تسجيل شرح السبورة بالصوت','Record whiteboard explanations with audio')}</li>
          <li>{t('التحكم في المايك أثناء التسجيل','Microphone controls while recording')}</li>
          <li>{t('إيقاف التسجيل مؤقتًا واستكماله','Pause and resume recordings')}</li>
          <li>{t('فصل مباشر لمدة 5 دقائق لكل حصة','5 minutes per live classroom session')}</li>
        </ul>
        <button type="button" className="outline-btn" onClick={() => setPlan('pro')}>{plan === 'pro' ? t('تم اختيار Pro ✓','Pro selected ✓') : t('اختيار Pro','Choose Pro')}</button>
      </article>
      <article className={plan === 'pro_live' ? 'subscription-plan pro selected pro-live-plan' : 'subscription-plan pro pro-live-plan'} onClick={() => setPlan('pro_live')}>
        <span className="plan-name"><Sparkles size={14}/> DARSANA PRO LIVE {plan === 'pro_live' && <Check size={15}/>}</span>
        <strong>150 <small>{t('جنيه / شهر','EGP / month')}</small></strong>
        <p>{t('التجربة الكاملة للتدريس المباشر بدون حد زمني.','The complete live teaching experience with no time limit.')}</p>
        <ul className="plan-features">
          <li>{t('كل مميزات باقة Pro','Everything in Pro')}</li>
          <li>{t('حصص مباشرة بدون حد زمني','Unlimited-duration live classroom sessions')}</li>
          <li>{t('مشاركة السبورة مع الطالب بشكل مباشر','Share your whiteboard live with students')}</li>
          <li>{t('تواصل صوتي ومحادثة نصية داخل الفصل','Two-way audio and in-class text chat')}</li>
        </ul>
        <button type="button" className="outline-btn" onClick={() => setPlan('pro_live')}>{plan === 'pro_live' ? t('تم اختيار Pro Live ✓','Pro Live selected ✓') : t('اختيار Pro Live','Choose Pro Live')}</button>
      </article>
    </div>
    <div className="subscription-current" style={{ marginTop: 14 }}><div><strong>{t('مدة الحصة المباشرة','Live classroom duration')}</strong><small>{t('في FREE وPLUS وPRO: 5 دقائق لكل حصة، ثم تُغلق تلقائيًا. في PRO LIVE: الحصة مفتوحة بدون حد زمني.','FREE, PLUS and PRO: 5 minutes per session, then it closes automatically. PRO LIVE: no session time limit.')}</small></div></div>
    <form className="subscription-form" onSubmit={submit}>
      <h2><CreditCard size={18}/>{t('طلب تفعيل الاشتراك','Request subscription activation')}</h2>
      <p>{t('حوّل المبلغ إلى رقم فودافون كاش التالي، ثم اكتب بيانات التحويل وأرسل الطلب للتأكيد. سيتم تفعيل الباقة يدويًا بعد مراجعة التحويل.', 'Transfer the amount to the Vodafone Cash number below, enter the transfer details, and submit your confirmation. Your plan will be activated manually after payment verification.')}</p>
      <div className="cash-number"><span>{t('رقم فودافون كاش','Vodafone Cash number')}</span><strong>{cashNumber || t('01022012702','To be configured')}</strong></div>
      {!cashNumber && <p className="subscription-warning">{t('حوّل قيمة الاشتراك على الرقم الموضح، ثم أدخل رقم العملية لتأكيد طلبك. التفعيل بعد مراجعة التحويل.', 'Transfer the subscription amount to the displayed number, then enter the transaction reference to confirm your request. Activation follows payment review.')}</p>}
      <div className="subscription-fields">
        <label className="wide">{t('البريد الإلكتروني المسجل بالحساب','Registered account email')}<input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email"/></label>
        <label>{t('الاسم الكامل','Full name')}<input required minLength={2} value={name} onChange={e => setName(e.target.value)} placeholder={t('اسم المدرس','Teacher name')}/></label>
        <label>{t('رقم الموبايل','Mobile number')}<input required minLength={8} value={phone} onChange={e => setPhone(e.target.value)} placeholder="01xxxxxxxxx"/></label>
        <label className="wide">{t('رقم العملية / مرجع التحويل','Transaction reference')}<input required minLength={3} value={reference} onChange={e => setReference(e.target.value)} placeholder={t('اكتب رقم العملية الظاهر في رسالة التحويل','Enter the transaction reference from the transfer message')}/></label>
      </div>
      {error && <p className="subscription-error" role="alert">{error}</p>}
      {message && <p className="subscription-success"><CheckCircle2 size={16}/>{message}</p>}
      <button className="primary-btn" type="submit" disabled={loading}>{loading ? t('جاري إرسال الطلب...','Submitting...') : t('إرسال طلب التفعيل','Submit activation request')}</button>
      <small className="subscription-note"><ShieldCheck size={14}/>{t('لا تشارك أي رمز سري أو OTP. الإدارة تحتاج رقم العملية فقط للتحقق من التحويل.', 'Never share your PIN or OTP. Admin only needs the transaction reference to verify the transfer.')}</small>
    </form>
    <div className="subscription-international"><Clock3 size={16}/>{t('الدفع الدولي للمستخدمين خارج مصر قيد التجهيز. الأسعار ستظل معروضة بالجنيه المصري.', 'International payment options are being prepared. Prices will remain displayed in EGP.')}</div>
  </section>;
}
