import { useEffect, useState } from 'react';
import SupportCenter from './SupportCenter';
import AdminCommunications from './AdminCommunications';
import { Activity, BookOpen, Check, CreditCard, GraduationCap, LayoutDashboard, LogOut, MessageCircle, RefreshCw, ShieldCheck, Users, X, Sparkles } from 'lucide-react';
import {
  getAdminPaymentRequests, reviewPaymentRequest, loginAdmin,
  getAdminOverview, getAdminTeachers, getAdminTrialRequests, reviewTrialRequest, assignTeacherPlan,
  getAdminWelcomeTrials, reviewAdminWelcomeTrial,
  type AdminPaymentRequest, type AdminOverview, type AdminTeacher, type AdminTrialRequest, type AdminWelcomeTrial,
  getAdminInstallAnnouncement, saveAdminInstallAnnouncement, activateAdminWeeklyTrial, type InstallAnnouncement,
} from '../subscriptionApi';

type Tab = 'overview' | 'teachers' | 'payments' | 'trials' | 'welcome' | 'support' | 'communications';
const panel: React.CSSProperties = { background: '#fff', border: '1px solid #e7e9ee', borderRadius: 16, padding: 18 };
const button: React.CSSProperties = { border: '1px solid #dce1e8', background: '#fff', borderRadius: 10, padding: '9px 13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 7, color: '#243044', fontWeight: 600 };
const muted: React.CSSProperties = { color: '#687386', fontSize: 13 };
const date = (value: string | null) => value ? new Date(value).toLocaleDateString('ar-EG') : '—';

export default function AdminSubscriptionsPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem('darsana-admin-session') || '');
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [teachers, setTeachers] = useState<AdminTeacher[]>([]);
  const [rows, setRows] = useState<AdminPaymentRequest[]>([]);
  const [trials, setTrials] = useState<AdminTrialRequest[]>([]);
  const [welcomeTrials, setWelcomeTrials] = useState<AdminWelcomeTrial[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [installAnnouncement, setInstallAnnouncement] = useState<InstallAnnouncement>({ enabled: false, message: 'تقدر تثبّت درسنا على موبايلك وتفتحه مباشرة من الشاشة الرئيسية، زي أي تطبيق.' });
  const [announcementSaving, setAnnouncementSaving] = useState(false);

  const loadDashboard = async (token = adminToken) => {
    setLoading(true); setError('');
    try {
      const [stats, teacherRows, paymentRows, trialRows] = await Promise.all([
        getAdminOverview(token), getAdminTeachers(token), getAdminPaymentRequests(token), getAdminTrialRequests(token),
      ]);
      const [welcomeRows, announcement] = await Promise.all([getAdminWelcomeTrials(token), getAdminInstallAnnouncement(token)]);
      setOverview(stats); setTeachers(teacherRows); setRows(paymentRows); setTrials(trialRows); setWelcomeTrials(welcomeRows); setInstallAnnouncement(announcement); setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات لوحة التحكم');
      if (String(e).includes('401')) { sessionStorage.removeItem('darsana-admin-session'); setAdminToken(''); }
    } finally { setLoading(false); }
  };

  useEffect(() => { if (adminToken) void loadDashboard(adminToken); }, []);

  const signIn = async () => {
    setLoading(true); setError('');
    try {
      const result = await loginAdmin(email, password);
      sessionStorage.setItem('darsana-admin-session', result.access_token);
      setAdminToken(result.access_token);
      await loadDashboard(result.access_token);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تسجيل الدخول'); }
    finally { setLoading(false); }
  };

  const review = async (id: number, action: 'approve' | 'reject') => {
    if (!window.confirm(action === 'approve' ? 'تأكدت من وصول التحويل؟ سيتم تفعيل الاشتراك.' : 'هل تريد رفض طلب الدفع؟')) return;
    setLoading(true); setError('');
    try { await reviewPaymentRequest(id, adminToken, action); await loadDashboard(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر مراجعة الطلب'); setLoading(false); }
  };


  const reviewTrial = async (id: number, action: 'approve' | 'reject') => {
    if (!window.confirm(action === 'approve' ? 'تفعيل تجربة مجانية لمدة 5 أيام لهذا المدرس؟' : 'رفض طلب التجربة؟')) return;
    setLoading(true); setError('');
    try { await reviewTrialRequest(id, adminToken, action); await loadDashboard(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر مراجعة طلب التجربة'); setLoading(false); }
  };

  const reviewWelcomeTrial = async (id: number, action: 'approve' | 'reject') => {
    if (!window.confirm(action === 'approve' ? 'تأكيد حساب Pro المجاني لهذا المستخدم؟' : 'رفض الحساب وإلغاء Pro المجاني فورًا؟')) return;
    setLoading(true); setError('');
    try { await reviewAdminWelcomeTrial(id, adminToken, action); await loadDashboard(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر مراجعة الحساب'); setLoading(false); }
  };

  const assignPlan = async (teacher: AdminTeacher) => {
    const plan = window.prompt('اكتب الباقة: plus أو pro أو pro_live أو free', teacher.plan === 'free' ? 'plus' : teacher.plan);
    if (!plan || !['plus', 'pro', 'pro_live', 'free'].includes(plan)) return;
    const daysText = plan === 'free' ? '0' : window.prompt('مدة الاشتراك بالأيام (مثلاً 30)', '30');
    const days = Number(daysText);
    if (plan !== 'free' && (!Number.isInteger(days) || days < 1 || days > 3650)) return;
    if (!window.confirm('تأكيد تعيين الباقة لهذا المدرس؟')) return;
    setLoading(true); setError('');
    try { await assignTeacherPlan(teacher.id, adminToken, plan as 'free' | 'plus' | 'pro' | 'pro_live', plan === 'free' ? 30 : days); await loadDashboard(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تعيين الباقة'); setLoading(false); }
  };

  const signOut = () => {
    sessionStorage.removeItem('darsana-admin-session');
    setAdminToken(''); setOverview(null); setTeachers([]); setRows([]); setTrials([]); setWelcomeTrials([]); setLoaded(false);
  };

  if (!adminToken) return <section className="page-content subscription-page" dir="rtl">
    <div style={{ ...panel, maxWidth: 460, margin: '40px auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#244c82' }}><ShieldCheck size={24}/><b>DARSANA ADMIN</b></div>
      <h1 style={{ fontSize: 26, marginBottom: 6 }}>دخول لوحة الإدارة</h1>
      <p style={muted}>سجّل الدخول بحساب الأدمن لمتابعة المنصة.</p>
      <label style={{ display: 'block', margin: '16px 0' }}>البريد الإلكتروني
        <input style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 7, padding: 12, border: '1px solid #dce1e8', borderRadius: 10 }} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@example.com"/>
      </label>
      <label style={{ display: 'block', marginBottom: 16 }}>كلمة المرور
        <input style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 7, padding: 12, border: '1px solid #dce1e8', borderRadius: 10 }} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="كلمة مرور الأدمن"/>
      </label>
      <button style={{ ...button, width: '100%', justifyContent: 'center', background: '#244c82', color: '#fff', border: 0 }} disabled={!email || !password || loading} onClick={() => void signIn()}><ShieldCheck size={16}/>{loading ? 'جاري الدخول...' : 'تسجيل الدخول'}</button>
      {error && <p style={{ color: '#b42318', marginTop: 12 }}>{error}</p>}
    </div>
  </section>;

  const stats = overview ? [
    { label: 'إجمالي المدرسين', value: overview.total_teachers, icon: Users },
    { label: 'اشتراكات نشطة', value: overview.active_subscriptions, icon: GraduationCap },
    { label: 'طلبات معلّقة', value: overview.pending_payments, icon: CreditCard },
    { label: 'إيرادات معتمدة', value: overview.approved_revenue_egp.toLocaleString('en-US') + ' ج.م', icon: Activity },
    { label: 'الاختبارات', value: overview.total_quizzes, icon: BookOpen },
    { label: 'محاولات الطلاب', value: overview.total_attempts, icon: LayoutDashboard },
  ] : [];

  return <section className="page-content subscription-page" dir="rtl" style={{ maxWidth: 1200, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 22 }}>
      <div><div style={{ color: '#315b91', fontWeight: 800, fontSize: 12, letterSpacing: 1 }}>DARSANA / ADMIN</div><h1 style={{ fontSize: 28, margin: '6px 0' }}>لوحة تحكم درسنا</h1><p style={muted}>نظرة عامة على المدرسين والاشتراكات ونشاط المنصة.</p></div>
      <div style={{ display: 'flex', gap: 8 }}><button style={button} onClick={() => void loadDashboard()} disabled={loading}><RefreshCw size={15}/> تحديث</button><button style={button} onClick={signOut}><LogOut size={15}/> خروج</button></div>
    </div>
    <nav style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
      {([{ id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard }, { id: 'teachers', label: 'المدرسون', icon: Users }, { id: 'payments', label: 'طلبات الاشتراك', icon: CreditCard }, { id: 'trials', label: 'طلبات التجربة', icon: ShieldCheck }, { id: 'welcome', label: 'تجارب Pro الجديدة', icon: Sparkles }, { id: 'support', label: 'مركز المساعدة', icon: MessageCircle }, { id: 'communications', label: 'الإشعارات والمحتوى', icon: MessageCircle }] as const).map(item => <button key={item.id} style={{ ...button, background: tab === item.id ? '#244c82' : '#fff', color: tab === item.id ? '#fff' : '#243044', borderColor: tab === item.id ? '#244c82' : '#dce1e8' }} onClick={() => setTab(item.id)}><item.icon size={16}/>{item.label}{item.id === 'welcome' && welcomeTrials.filter(row => row.status === 'pending').length > 0 ? <span style={{background:'#b42318',color:'#fff',borderRadius:20,padding:'1px 7px',fontSize:11}}>{welcomeTrials.filter(row => row.status === 'pending').length}</span> : null}</button>)}
    </nav>
    {error && <div style={{ ...panel, color: '#b42318', marginBottom: 14 }}>{error}</div>}
    {welcomeTrials.some(row => row.status === 'pending') && <div style={{ ...panel, borderColor: '#f0c36d', background: '#fffaf0', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}><div><b>فيه {welcomeTrials.filter(row => row.status === 'pending').length} حساب جديد مستني موافقتك على تجربة Pro</b><p style={{ ...muted, margin: '5px 0 0' }}>راجع الحسابات ووافق أو ارفض تفعيل الفترة المجانية.</p></div><button style={{ ...button, background: '#244c82', color: '#fff' }} onClick={() => setTab('welcome')}>مراجعة الطلبات</button></div>}
    {loading && <p style={muted}>جاري تحديث البيانات...</p>}
    {tab === 'welcome' && <div style={{ display: 'grid', gap: 12 }}>{welcomeTrials.map(row => <article key={row.id} style={{ ...panel, display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}><div><b>#{row.id} · {row.full_name}</b><p style={muted}>{row.email || '—'} · {date(row.created_at)} · تنتهي التجربة: {date(row.expires_at)}</p><small style={muted}>الحالة: {row.status} · {row.referred_by_id ? 'Referrer #' + row.referred_by_id : 'بدون إحالة'}</small></div>{row.status === 'pending' && <div style={{display:'flex',gap:8}}><button style={{...button,background:'#e9f7ef',color:'#176b3a'}} disabled={loading} onClick={()=>void reviewWelcomeTrial(row.id,'approve')}><Check size={15}/> تأكيد</button><button style={{...button,color:'#b42318'}} disabled={loading} onClick={()=>void reviewWelcomeTrial(row.id,'reject')}><X size={15}/> رفض</button></div>}</article>)}{welcomeTrials.length===0 && <div style={panel}>لا توجد حسابات جديدة للمراجعة.</div>}</div>}
    {tab === 'support' && <SupportCenter mode="admin" token={adminToken}/>} 
    {tab === 'communications' && <AdminCommunications token={adminToken}/>} 
    {tab === 'overview' && <div style={{ ...panel, marginBottom: 14, borderColor: '#b9d6c7' }}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <div><b>🎁 تفعيل أسبوع مجاني لجميع المدرسين</b><p style={muted}>يعرض نافذة عرض للجميع لمدة 7 أيام من لحظة التفعيل. لا يغيّر الاشتراكات أو تواريخ انتهاء الباقات الحالية.</p></div>
        <button style={{...button,background:'#176b4d',color:'#fff',border:0}} disabled={loading} onClick={async()=>{if(!window.confirm('تفعيل عرض الأسبوع المجاني لجميع المدرسين الآن؟'))return;setLoading(true);setError('');try{const result=await activateAdminWeeklyTrial(adminToken);setError('تم تفعيل العرض حتى: '+date(result.expires_at));}catch(e){setError(e instanceof Error?e.message:'تعذر تفعيل العرض');}finally{setLoading(false);}}}>تفعيل أسبوع مجاني</button>
      </div>
    </div>}
    {tab === 'overview' && <div style={{ ...panel, marginBottom: 14 }}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <div><b>رسالة تثبيت التطبيق للمستخدمين</b><p style={muted}>فعّل الرسالة لعرضها داخل حسابات المستخدمين، أو أوقفها في أي وقت.</p></div>
        <label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={installAnnouncement.enabled} onChange={e=>setInstallAnnouncement(current=>({...current,enabled:e.target.checked}))}/> إظهار الرسالة</label>
      </div>
      <textarea value={installAnnouncement.message} onChange={e=>setInstallAnnouncement(current=>({...current,message:e.target.value}))} maxLength={1000} rows={3} style={{width:'100%',boxSizing:'border-box',margin:'12px 0',padding:12,border:'1px solid #dce1e8',borderRadius:10,font:'inherit'}}/>
      <button style={{...button,background:'#244c82',color:'#fff',border:0}} disabled={announcementSaving||loading||!installAnnouncement.message.trim()} onClick={async()=>{setAnnouncementSaving(true);setError('');try{const saved=await saveAdminInstallAnnouncement(adminToken,installAnnouncement);setInstallAnnouncement(saved);}catch(e){setError(e instanceof Error?e.message:'تعذر حفظ رسالة التثبيت');}finally{setAnnouncementSaving(false);}}}>{announcementSaving?'جاري الحفظ...':'حفظ وإرسال للمستخدمين'}</button>
    </div>}
    {tab === 'overview' && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(175px,1fr))', gap: 12 }}>
      {stats.map(item => <div key={item.label} style={panel}><div style={{ display: 'flex', justifyContent: 'space-between', color: '#687386' }}><span style={{ fontSize: 13 }}>{item.label}</span><item.icon size={19}/></div><strong style={{ display: 'block', fontSize: 27, marginTop: 14, color: '#172b4d' }}>{item.value}</strong></div>)}
      <div style={{ ...panel, gridColumn: '1 / -1' }}><b>آخر طلبات الاشتراك</b><div style={{ overflowX: 'auto', marginTop: 12 }}><table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}><thead><tr><th style={{ padding: 9 }}>المدرس</th><th>البريد الإلكتروني</th><th>الباقة</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody>{rows.slice(0,5).map(row => <tr key={row.id}><td style={{ padding: 9, borderTop: '1px solid #edf0f4' }}>{row.full_name}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{row.email || '—'}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{row.plan.toUpperCase()}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{row.amount_egp} ج.م</td><td style={{ borderTop: '1px solid #edf0f4' }}>{row.status}</td></tr>)}</tbody></table>{rows.length === 0 && <p style={muted}>لا توجد طلبات حتى الآن.</p>}</div></div>
    </div>}
    {tab === 'teachers' && <div style={{ ...panel, overflowX: 'auto' }}><h2 style={{ marginTop: 0 }}>حسابات المدرسين ({teachers.length})</h2><table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right', minWidth: 650 }}><thead><tr><th style={{ padding: 10 }}>الاسم</th><th>البريد</th><th>الهاتف</th><th>الباقة</th><th>انتهاء الاشتراك</th><th>تاريخ التسجيل</th><th>الإحالة / تجربة الترحيب</th><th>إجراء</th></tr></thead><tbody>{teachers.map(t => <tr key={t.id}><td style={{ padding: 10, borderTop: '1px solid #edf0f4' }}>{t.full_name}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{t.email || '—'}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{t.phone || '—'}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{t.plan.toUpperCase()}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{date(t.expires_at)}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{date(t.created_at)}</td><td style={{ borderTop: '1px solid #edf0f4' }}>{t.referred_by_id ? 'Referrer #' + t.referred_by_id : '—'}{t.welcome_trial_expires_at ? <div style={muted}>Pro 7 days: {date(t.welcome_trial_expires_at)}</div> : null}</td><td style={{ borderTop: '1px solid #edf0f4' }}><button style={button} onClick={() => void assignPlan(t)} disabled={loading}>تعيين باقة</button></td></tr>)}</tbody></table>{teachers.length === 0 && <p style={muted}>لا توجد حسابات مدرسين حتى الآن.</p>}</div>}
    {tab === 'trials' && <div style={{ display: 'grid', gap: 12 }}>{trials.map(row => <article key={row.id} style={{ ...panel, display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}><div><b>#{row.id} · {row.full_name}</b><p style={muted}>{row.email || '—'} · {date(row.created_at)} · الحالة: {row.status}</p><small style={muted}>تجربة Plus مجانية لمدة 5 أيام</small></div>{row.status === 'pending' && <div style={{ display: 'flex', gap: 8 }}><button style={{ ...button, color: '#087443' }} onClick={() => void reviewTrial(row.id, 'approve')} disabled={loading}><Check size={15}/> موافقة وتفعيل</button><button style={{ ...button, color: '#b42318' }} onClick={() => void reviewTrial(row.id, 'reject')} disabled={loading}><X size={15}/> رفض</button></div>}</article>)}{trials.length === 0 && <div style={panel}>لا توجد طلبات تجربة.</div>}</div>}
    {tab === 'payments' && <div style={{ display: 'grid', gap: 12 }}>{rows.map(row => <article key={row.id} style={{ ...panel, display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div><b>#{row.id} · {row.full_name}</b><p style={{ margin: '6px 0', ...muted }}>{row.email || '—'}</p><p style={{ margin: '6px 0', ...muted }}>{row.phone} · {row.plan.toUpperCase()} · {row.amount_egp} جنيه</p><div style={muted}>مرجع العملية: {row.transaction_reference}</div><div style={muted}>{date(row.created_at)} · الحالة: {row.status}</div></div>
      {row.status === 'pending' && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><button style={{ ...button, color: '#087443' }} onClick={() => void review(row.id, 'approve')} disabled={loading}><Check size={15}/> تفعيل</button><button style={{ ...button, color: '#b42318' }} onClick={() => void review(row.id, 'reject')} disabled={loading}><X size={15}/> رفض</button></div>}
    </article>)}{rows.length === 0 && <div style={panel}>لا توجد طلبات دفع حتى الآن.</div>}</div>}
    {!loaded && !loading && <p style={muted}>اضغط تحديث لتحميل بيانات لوحة التحكم.</p>}
  </section>;
}
