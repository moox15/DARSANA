import { useEffect, useMemo, useState } from 'react';
import { BookOpen, LogOut, ChevronLeft, CircleHelp, Clock3, FilePlus2, FolderOpen, GraduationCap, Home, Languages, LayoutDashboard, Menu, Plus, Settings, Sparkles, WandSparkles, X, Trash2, CalendarDays, FileText, RefreshCw, Search, Pencil, Bell, Newspaper, Wifi } from 'lucide-react';
import Whiteboard from './components/Whiteboard';
import QuizStudio from './components/QuizStudio';
import PublicQuizPage from './components/PublicQuizPage';
import SubscriptionPage from './components/SubscriptionPage';
import AdminSubscriptionsPage from './components/AdminSubscriptionsPage';
import AuthPage from './components/AuthPage';
import SupportCenter from './components/SupportCenter';
import LiveClassroom from './components/LiveClassroom';
import { getSubscription, getTeacherAccount, getTeacherSupportUnread, getInstallAnnouncement, getTeacherNotifications, markTeacherNotificationRead, getPublicPosts, getWeeklyTrialState, type Plan, type TeacherNotification, type PublicPost, type WeeklyTrialState } from './subscriptionApi';

import StudentPortal from './components/StudentPortal';
import ClassroomsPage from './components/ClassroomsPage';
import TeacherOverviewPage from './components/TeacherOverviewPage';
import WelcomePage from './components/WelcomePage';

type View = 'home' | 'board' | 'library' | 'quiz' | 'subscriptions' | 'support' | 'settings' | 'notifications' | 'news' | 'live' | 'classes';
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
type LocalLesson = { id: string; pages: { items?: unknown[]; background?: string }[]; activePageIndex: number; updatedAt: number };

async function getLocalLessons(): Promise<LocalLesson[]> {
  if (!('indexedDB' in window)) return [];
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open('darsana-local', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local lessons'));
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('lessons')) request.result.createObjectStore('lessons', { keyPath: 'id' });
    };
  });
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lessons', 'readonly');
    const request = tx.objectStore('lessons').getAll();
    request.onsuccess = () => resolve((request.result as LocalLesson[]).filter(item => item && typeof item.id === 'string' && item.id.startsWith('lesson:')).sort((a, b) => b.updatedAt - a.updatedAt));
    request.onerror = () => reject(request.error || new Error('Could not list local lessons'));
    tx.onabort = () => reject(tx.error || new Error('Local lesson listing was interrupted'));
  });
}

async function renameLocalLesson(id: string, nextTitle: string): Promise<void> {
  const title = nextTitle.trim();
  if (!title) throw new Error('Lesson name cannot be empty');
  const nextId = 'lesson:' + title;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open('darsana-local', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local lessons'));
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('lessons', 'readwrite');
    const store = tx.objectStore('lessons');
    const get = store.get(id);
    get.onsuccess = () => {
      const current = get.result as LocalLesson | undefined;
      if (!current) { tx.abort(); reject(new Error('Lesson not found')); return; }
      if (nextId !== id) {
        const collision = store.getKey(nextId);
        collision.onsuccess = () => {
          if (collision.result !== undefined) { tx.abort(); reject(new Error('A lesson with this name already exists')); return; }
          store.put({ ...current, id: nextId, updatedAt: Date.now() });
          store.delete(id);
        };
        collision.onerror = () => { tx.abort(); reject(collision.error || new Error('Could not check lesson name')); };
      }
    };
    get.onerror = () => { tx.abort(); reject(get.error || new Error('Could not read lesson')); };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not rename local lesson'));
    tx.onabort = () => reject(tx.error || new Error('Lesson rename was interrupted'));
  });
}
async function deleteLocalLesson(id: string): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open('darsana-local', 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local lessons'));
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('lessons', 'readwrite');
    tx.objectStore('lessons').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not delete local lesson'));
    tx.onabort = () => reject(tx.error || new Error('Local lesson deletion was interrupted'));
  });
}

export default function App() {
  const [view, setView] = useState<View>('board');
  const [showAuth, setShowAuth] = useState(() => /\/(student|teacher)\/(login|register)$/.test(window.location.pathname));
  const [authRole, setAuthRole] = useState<'teacher' | 'student'>(() => window.location.pathname.startsWith('/student/') ? 'student' : 'teacher');
  const [authMode, setAuthMode] = useState<'login' | 'register'>(() => window.location.pathname.endsWith('/register') ? 'register' : 'login');
  const [showGuestBoard, setShowGuestBoard] = useState(false);
  const [subscriptionToken, setSubscriptionToken] = useState(() => localStorage.getItem('darsana-subscription-token') || '');
  const [plan, setPlan] = useState<Plan>('free');
  const [accountType, setAccountType] = useState<'teacher' | 'student'>(() => localStorage.getItem('darsana-account-type') === 'student' ? 'student' : 'teacher');
  const [welcomeTrialExpiresAt, setWelcomeTrialExpiresAt] = useState<string | null>(null);
  const [showWelcomeTrialModal, setShowWelcomeTrialModal] = useState(false);
  const [accountName, setAccountName] = useState(() => localStorage.getItem('darsana-account-name') || '');
  const [supportUnread, setSupportUnread] = useState(0);
  const [notifications, setNotifications] = useState<TeacherNotification[]>([]);
  const [notificationUnread, setNotificationUnread] = useState(0);
  const [publicPosts, setPublicPosts] = useState<PublicPost[]>([]);
  const [weeklyTrial, setWeeklyTrial] = useState<WeeklyTrialState | null>(null);
  const [weeklyTrialDismissed, setWeeklyTrialDismissed] = useState(() => sessionStorage.getItem('darsana-weekly-trial-dismissed') === '1');
  const [communicationsError, setCommunicationsError] = useState('');
  const [publicInstallAnnouncement, setPublicInstallAnnouncement] = useState<{enabled:boolean;message:string}>({enabled:false,message:''});
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  useEffect(() => { getInstallAnnouncement().then(setPublicInstallAnnouncement).catch(() => {}); getWeeklyTrialState().then(setWeeklyTrial).catch(() => {}); getPublicPosts().then(setPublicPosts).catch(() => {}); }, []);
  const isAdminRoute = window.location.pathname === '/admin/subscriptions';
  const classroomInviteToken = window.location.pathname.startsWith('/classroom/') ? window.location.pathname.split('/')[2] || '' : '';
  const refreshSubscription = async () => {
    if (!subscriptionToken) { setPlan('free'); return; }
    try { const status = await getSubscription(subscriptionToken); setPlan(status.plan); setWelcomeTrialExpiresAt(status.welcome_trial_expires_at || null); const expiry = status.welcome_trial_expires_at || ''; const dismissed = expiry ? localStorage.getItem('darsana-welcome-dismissed-' + expiry) === '1' : true; setShowWelcomeTrialModal(Boolean(expiry && new Date(expiry).getTime() > Date.now() && status.welcome_trial_review_status === 'pending' && !dismissed)); }
    catch { setPlan('free'); setWelcomeTrialExpiresAt(null); setShowWelcomeTrialModal(false); }
  };
  const saveSubscriptionToken = (value: string, role: 'teacher' | 'student' = 'teacher') => { localStorage.setItem('darsana-subscription-token', value); localStorage.setItem('darsana-account-type', role); setAccountType(role); setSubscriptionToken(value); };
  const [publicQuizCode, setPublicQuizCode] = useState(() => { const parts = window.location.pathname.split('/').filter(Boolean); return parts[0] === 'quiz' ? parts[1] || '' : ''; });
  useEffect(() => { const syncPath = () => { const parts = window.location.pathname.split('/').filter(Boolean); setPublicQuizCode(parts[0] === 'quiz' ? parts[1] || '' : ''); }; window.addEventListener('popstate', syncPath); return () => window.removeEventListener('popstate', syncPath); }, []);
  useEffect(() => { void refreshSubscription(); if (subscriptionToken) void getTeacherAccount(subscriptionToken).then(account => { setAccountName(account.full_name); localStorage.setItem('darsana-account-name', account.full_name); localStorage.setItem('darsana-account-email', account.email || ''); }).catch(() => setAccountName('')); }, [subscriptionToken]);
  useEffect(() => {
    if (!subscriptionToken) { setSupportUnread(0); return; }
    const refreshUnread = () => getTeacherSupportUnread(subscriptionToken).then(data => setSupportUnread(data.unread_count)).catch(() => {});
    void refreshUnread();
    const timer = window.setInterval(refreshUnread, 15000);
    return () => window.clearInterval(timer);
  }, [subscriptionToken]);

  useEffect(() => {
    if (!subscriptionToken) { setNotifications([]); setNotificationUnread(0); return; }
    let cancelled = false;
    const refresh = () => getTeacherNotifications(subscriptionToken).then(data => {
      if (!cancelled) { setNotifications(data.items); setNotificationUnread(data.unread_count); }
    }).catch(() => {});
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [subscriptionToken]);
  const [localLessons, setLocalLessons] = useState<LocalLesson[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [english, setEnglish] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installMessage, setInstallMessage] = useState('');
  useEffect(() => {
    const onBeforeInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);
  const installApp = async () => {
    if (!installPrompt) {
      setInstallMessage(t('على iPhone: افتح قائمة المشاركة في Safari ثم اختر «إضافة إلى الشاشة الرئيسية». على Android: افتح قائمة المتصفح واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».', 'On iPhone: open Safari Share and choose “Add to Home Screen”. On Android: open the browser menu and choose “Install app” or “Add to Home screen”.'));
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    setInstallMessage(choice.outcome === 'accepted' ? t('تم طلب تثبيت درسنا. هتلاقي التطبيق على جهازك.', 'DARSANA installation was accepted.') : t('تقدر تثبت درسنا في أي وقت من قائمة المتصفح.', 'You can install DARSANA later from your browser menu.'));
  };
  const [lessonName, setLessonName] = useState('درس جديد');
  const [showNew, setShowNew] = useState(false);
  const [lessonSearch, setLessonSearch] = useState('');
  const [lessonSort, setLessonSort] = useState<'updated-desc' | 'updated-asc' | 'name-asc' | 'name-desc'>('updated-desc');
  const t = (ar: string, en: string) => english ? en : ar;
  const refreshLessons = async () => {
    setLibraryLoading(true);
    try {
      setLocalLessons(await getLocalLessons());
      setLibraryError(false);
    } catch (error) {
      console.error('Could not load DARSANA local lessons:', error);
      setLibraryError(true);
    } finally {
      setLibraryLoading(false);
    }
  };
  useEffect(() => {
    const delay = view === 'board' ? 0 : 650;
    const timer = window.setTimeout(() => { void refreshLessons(); }, delay);
    return () => window.clearTimeout(timer);
  }, [view]);
  const openLesson = (id: string) => {
    setLessonName(id.replace(/^lesson:/, ''));
    setView('board');
  };
  const startNewLesson = () => {
    const base = lessonName.trim() || t('درس جديد', 'New lesson');
    const existing = new Set(localLessons.map(item => item.id));
    let uniqueName = base;
    let suffix = 2;
    while (existing.has('lesson:' + uniqueName)) {
      uniqueName = base + ' (' + suffix + ')';
      suffix += 1;
    }
    setLessonName(uniqueName);
    setShowNew(false);
    setView('board');
  };
  const renameLesson = async (id: string) => {
    const currentName = id.replace(/^lesson:/, '');
    const nextName = window.prompt(t('اكتب الاسم الجديد للدرس:', 'Enter a new lesson name:'), currentName);
    if (nextName === null || !nextName.trim() || nextName.trim() === currentName) return;
    try { await renameLocalLesson(id, nextName); await refreshLessons(); }
    catch (error) { console.error('Could not rename local lesson:', error); alert(t('الاسم مستخدم بالفعل أو تعذر تغيير الاسم.', 'That name is already in use or the lesson could not be renamed.')); }
  };
  const visibleLessons = useMemo(() => {
    const query = lessonSearch.trim().toLocaleLowerCase();
    return localLessons.filter(lesson => lesson.id.replace(/^lesson:/, '').toLocaleLowerCase().includes(query)).sort((a, b) => {
      if (lessonSort === 'name-asc') return a.id.localeCompare(b.id);
      if (lessonSort === 'name-desc') return b.id.localeCompare(a.id);
      return lessonSort === 'updated-asc' ? a.updatedAt - b.updatedAt : b.updatedAt - a.updatedAt;
    });
  }, [localLessons, lessonSearch, lessonSort]);
  const removeLesson = async (id: string) => {
    const name = id.replace(/^lesson:/, '');
    if (!window.confirm(t(`تحذف درس "${name}" من هذا الجهاز؟`, `Delete "${name}" from this device?`))) return;
    try {
      await deleteLocalLesson(id);
      setLocalLessons(current => current.filter(item => item.id !== id));
    } catch (error) {
      console.error('Could not delete local lesson:', error);
      alert(t('تعذر حذف الدرس. حاول مرة أخرى.', 'Could not delete this lesson. Please try again.'));
    }
  };
  const nav = useMemo(() => [
    { label: t('الرئيسية', 'Overview'), icon: Home, action: () => setView('home'), active: view === 'home' },
    { label: t('السبورة الذكية', 'Smart Board'), icon: LayoutDashboard, action: () => setView('board'), active: view === 'board' },
    { label: t('دروسي', 'My Lessons'), icon: BookOpen, action: () => setView('library'), active: view === 'library' },
    { label: t('منشئ الاختبارات', 'Quiz Studio'), icon: WandSparkles, action: () => setView('quiz'), active: view === 'quiz' },
    { label: t('الفصول الدراسية', 'Classrooms'), icon: GraduationCap, action: () => setView('classes'), active: view === 'classes' },
    { label: t('الفصل المباشر', 'Live Classroom'), icon: Wifi, action: () => setView('live'), active: view === 'live' },
    { label: t('مكتبتي', 'My Library'), icon: FolderOpen, action: () => setView('library'), active: false },
    { label: t('الباقات والاشتراك', 'Plans & subscription'), icon: Sparkles, action: () => setView('subscriptions'), active: view === 'subscriptions' },
    { label: t('مركز المساعدة', 'Help center') + (supportUnread ? ' · ' + supportUnread : ''), icon: CircleHelp, action: () => subscriptionToken ? setView('support') : setShowAuth(true), active: view === 'support' },
    { label: t('الإشعارات', 'Notifications') + (notificationUnread ? ' · ' + notificationUnread : ''), icon: Bell, action: () => setView('notifications'), active: view === 'notifications' },
    { label: t('مركز درسنا', 'DARSANA Hub'), icon: Newspaper, action: () => setView('news'), active: view === 'news' },
  ], [english, view, supportUnread, notificationUnread]);

  if (publicQuizCode) return <><PublicQuizPage shareCode={publicQuizCode} initialStudentName={accountName} studentToken={accountType === 'student' ? subscriptionToken : ''}/>{publicInstallAnnouncement.enabled && !announcementDismissed && <div style={{position:'fixed',bottom:12,left:12,right:12,zIndex:1000,background:'#173b35',color:'#fff',padding:14,borderRadius:14,boxShadow:'0 8px 30px #0003',display:'flex',gap:12,alignItems:'center',justifyContent:'space-between'}}><span>{publicInstallAnnouncement.message}</span><button onClick={()=>setAnnouncementDismissed(true)} style={{background:'transparent',border:0,color:'#fff',fontSize:20}}>×</button></div>}</>;
  if (isAdminRoute) return <AdminSubscriptionsPage/>;
  if (classroomInviteToken) return <LiveClassroom mode="student" inviteToken={decodeURIComponent(classroomInviteToken)} english={english}/>;
  if (window.location.pathname === '/reset-password') return <AuthPage onAuthenticated={saveSubscriptionToken} english={english}/>;
  if (!subscriptionToken) {
    if (showAuth) return <AuthPage initialRole={authRole} initialMode={authMode} onAuthenticated={(value, role) => { saveSubscriptionToken(value, role); setShowAuth(false); setView(role === 'student' ? 'home' : 'board'); window.history.replaceState({}, '', role === 'student' ? '/student' : '/teacher'); }} english={english}/>;
    if (showGuestBoard) return <div className={english ? 'app english guest-app' : 'app guest-app'} dir={english ? 'ltr' : 'rtl'}>
      <header className="guest-topbar"><div className="brand"><div className="brand-mark">د</div><div><b>DARSANA</b><small>{t('سبورة ذكية مجانية','Free smart whiteboard')}</small></div></div><button className="primary-btn" onClick={() => setShowGuestBoard(false)}>{t('العودة','Back')}</button></header>
      <main className="guest-board"><Whiteboard title={t('سبورة جديدة','New whiteboard')} onBack={() => setShowGuestBoard(false)} english={english} plan="free" guestMode onLogin={() => { setAuthRole('teacher'); setAuthMode('register'); setShowAuth(true); }}/></main>
    </div>;
    return <WelcomePage english={english} onTryBoard={() => setShowGuestBoard(true)} onEnter={(role, mode) => { setAuthRole(role); setAuthMode(mode); setShowAuth(true); window.history.pushState({}, '', '/' + role + '/' + (mode === 'register' ? 'register' : 'login')); }}/>;
  }
  if (accountType === 'student') return <StudentPortal studentName={accountName} token={subscriptionToken} english={english} onLanguage={() => setEnglish(value => !value)} onLogout={() => { localStorage.removeItem('darsana-subscription-token'); localStorage.removeItem('darsana-account-type'); localStorage.removeItem('darsana-account-name'); setAccountName(''); setSubscriptionToken(''); setAccountType('teacher'); setPlan('free'); }} />;
  return <div className={english ? 'app english' : 'app'} dir={english ? 'ltr' : 'rtl'}>
    <aside className={`sidebar ${mobileMenu ? 'open' : ''}`}>
      <div className="brand"><div className="brand-mark">د</div><div><b>DARSANA</b><small>{t('مساحة عمل المدرس', 'Teacher workspace')}</small></div><button className="close-menu" onClick={() => setMobileMenu(false)}><X size={18}/></button></div>
      <button className="workspace-switch"><div className="avatar">م</div><span><b>{t('مساحة محمد', "Mohamed's workspace")}</b><small>{t('الحساب الشخصي', 'Personal account')}</small></span><ChevronLeft size={16}/></button>
      <div className="nav-label">{t('مساحة العمل', 'WORKSPACE')}</div>
      <nav>{nav.map(item => <button key={item.label} className={`nav-item ${item.active ? 'active' : ''}`} onClick={() => { item.action(); setMobileMenu(false); }}><item.icon size={18}/><span>{item.label}</span></button>)}</nav>
      <div className="nav-label tools-label">{t('أدوات المدرس', 'TEACHING TOOLS')}</div>
      <nav>
        <button className="nav-item" onClick={() => setView('board')}><FilePlus2 size={18}/><span>{t('استيراد PDF', 'Import PDF')}</span></button>
        <button className={`nav-item ${view === 'quiz' ? 'active' : ''}`} onClick={() => { setView('quiz'); setMobileMenu(false); }}><WandSparkles size={18}/><span>{t('منشئ الاختبارات', 'Quiz Studio')}</span></button>
        <button className="nav-item" onClick={() => setView('home')}><Clock3 size={18}/><span>{t('أدوات الفصل', 'Classroom tools')}</span></button>
      </nav>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={18}/></div><b>{t('محتاج مساعدة؟', 'Need a hand?')}</b><p>{t('اكتشف طريقة استخدام أدوات درسنا.', 'Learn how to use Darsana tools.')}</p><button onClick={() => subscriptionToken ? setView('support') : setShowAuth(true)}>{t('مركز المساعدة', 'Help center')} <ChevronLeft size={14}/></button></div><button className={`nav-item ${view === 'settings' ? 'active' : ''}`} onClick={() => { setView('settings'); setMobileMenu(false); }}><Settings size={18}/><span>{t('الإعدادات', 'Settings')}</span></button><div className="profile"><div className="avatar profile-avatar">م</div><div><b>{accountName || t('حساب المدرس', 'Teacher account')}</b><small>{plan.toUpperCase()} Plan</small></div><span className="online-dot"/></div><button className="nav-item" onClick={() => { localStorage.removeItem('darsana-subscription-token'); localStorage.removeItem('darsana-account-type'); localStorage.removeItem('darsana-account-name'); setAccountName(''); setSubscriptionToken(''); setPlan('free'); }}><LogOut size={17}/><span>{t('تسجيل الخروج', 'Sign out')}</span></button></div>
    </aside>
    {mobileMenu && <button className="scrim" aria-label="close menu" onClick={() => setMobileMenu(false)}/>}
    <main className="main">
      {publicInstallAnnouncement.enabled && !announcementDismissed && <div style={{margin:'14px 20px 0',padding:'12px 16px',borderRadius:12,background:'#173b35',color:'#fff',display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><span>{publicInstallAnnouncement.message}</span><div style={{display:'flex',gap:8}}><button className="outline-btn" onClick={() => void installApp()}>{t('تثبيت التطبيق','Install app')}</button><button className="outline-btn" onClick={() => setAnnouncementDismissed(true)} aria-label="إغلاق">×</button></div>{installMessage && <p role="status" style={{margin:'8px 0 0',width:'100%',fontSize:13}}>{installMessage}</p>}</div>}
      {welcomeTrialExpiresAt && new Date(welcomeTrialExpiresAt).getTime() > Date.now() && <div style={{margin:'14px 20px 0',padding:'12px 16px',borderRadius:12,background:'#eef6ff',border:'1px solid #c8def8',color:'#173b67'}}><b>{t('🎉 مبروك! حسابك اتفعل عليه DARSANA PRO مجانًا لمدة 7 أيام.','🎉 Congratulations! DARSANA PRO is active for 7 days for free.')}</b><span> {t('ينتهي في ','Expires on ')}{new Date(welcomeTrialExpiresAt).toLocaleDateString(english?'en-US':'ar-EG')}.</span></div>}
      <header className="topbar"><div className="topbar-start"><button className="mobile-menu" onClick={() => setMobileMenu(true)}><Menu/></button><span className="breadcrumb">{t('مساحة العمل', 'Workspace')} <ChevronLeft size={14}/> <b>{view === 'settings' ? t('الإعدادات', 'Settings') : view === 'notifications' ? t('الإشعارات','Notifications') : view === 'news' ? t('مركز درسنا','DARSANA Hub') : view === 'live' ? t('الفصل المباشر','Live Classroom') : view === 'classes' ? t('الفصول الدراسية','Classrooms') : view === 'home' ? t('الرئيسية', 'Overview') : view === 'library' ? t('دروسي', 'My Lessons') : view === 'quiz' ? t('منشئ الاختبارات', 'Quiz Studio') : t('السبورة الذكية', 'Smart Board')}</b></span></div><div className="top-actions"><button className="language-btn" onClick={() => setEnglish(!english)}><Languages size={17}/>{english ? 'العربية' : 'English'}</button><button className="upgrade-btn" onClick={() => void installApp()}><Sparkles size={16}/>{t('تثبيت التطبيق','Install app')}</button><button className="upgrade-btn" onClick={() => setView('subscriptions')}><Sparkles size={16}/>{t('الباقات والاشتراك', 'Plans & subscription')}</button><div className="top-avatar">م</div></div></header>

      <nav className="mobile-bottom-nav" aria-label={t('التنقل الرئيسي','Main navigation')}>
        <button className={view === 'home' ? 'active' : ''} onClick={() => setView('home')}><Home size={19}/><span>{t('الرئيسية','Home')}</span></button>
        <button className={view === 'library' ? 'active' : ''} onClick={() => setView('library')}><BookOpen size={19}/><span>{t('دروسي','Lessons')}</span></button>
        <button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><LayoutDashboard size={19}/><span>{t('السبورة','Board')}</span></button>
        <button className={view === 'quiz' ? 'active' : ''} onClick={() => setView('quiz')}><WandSparkles size={19}/><span>{t('الاختبارات','Quizzes')}</span></button>
        <button className={view === 'live' ? 'active' : ''} onClick={() => setView('live')}><Wifi size={19}/><span>{t('مباشر','Live')}</span></button>
      </nav>
      {view === 'live' && <LiveClassroom mode="teacher" token={subscriptionToken} english={english} boardTitle={lessonName} plan={plan} onBack={() => setView('home')}/>}
      {view === 'classes' && <ClassroomsPage token={subscriptionToken} english={english}/>}
      {view === 'notifications' && <section className="page-content"><div className="welcome-row"><div><div className="eyebrow">DARSANA / NOTIFICATIONS</div><h1>{t('الإشعارات','Notifications')}</h1><p>{t('آخر رسائل وإعلانات إدارة درسنا.','Updates from the DARSANA team.')}</p></div></div>{communicationsError && <div className="empty-state">{communicationsError}</div>}{notifications.length===0 ? <div className="empty-state"><Bell size={28}/><b>{t('مفيش إشعارات جديدة','No notifications yet')}</b></div> : <div style={{display:'grid',gap:12,maxWidth:850}}>{notifications.map(n=><article key={n.id} className="empty-state" style={{textAlign:'right',alignItems:'stretch',border:n.read?'1px solid #e7eaf0':'1px solid #bdd4c9'}}><b>{n.title}</b><p>{n.body}</p><small>{new Date(n.created_at).toLocaleString(english?'en-US':'ar-EG')}</small>{!n.read&&<button className="outline-btn" onClick={async()=>{try{await markTeacherNotificationRead(n.id,subscriptionToken);setNotifications(rows=>rows.map(row=>row.id===n.id?{...row,read:true}:row));setNotificationUnread(v=>Math.max(0,v-1));}catch(e){setCommunicationsError(e instanceof Error?e.message:'تعذر تحديث الإشعار');}}}>{t('تحديد كمقروء','Mark as read')}</button>}</article>)}</div>}</section>}
      {view === 'news' && <section className="page-content"><div className="welcome-row"><div><div className="eyebrow">DARSANA / HUB</div><h1>{t('مركز درسنا','DARSANA Hub')}</h1><p>{t('التحديثات والشروحات والموارد من إدارة المنصة.','News, guides and resources from the platform team.')}</p></div></div>{publicPosts.length===0?<div className="empty-state"><Newspaper size={28}/><b>{t('لسه مفيش منشورات','No posts yet')}</b><p>{t('تابع المركز هنا لمعرفة الجديد.','Check back for updates.')}</p></div>:<div style={{display:'grid',gap:14,maxWidth:900}}>{publicPosts.map(post=><article className="empty-state" key={post.id} style={{textAlign:'right',alignItems:'stretch'}}><small>{post.type.toUpperCase()} · {new Date(post.created_at).toLocaleDateString(english?'en-US':'ar-EG')}</small><h2 style={{margin:'8px 0'}}>{post.title}</h2><p style={{whiteSpace:'pre-wrap'}}>{post.body}</p></article>)}</div>}</section>}
      {view === 'settings' ? <section className="page-content"><div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>{t('تخصيص تجربتك','PERSONALIZE YOUR EXPERIENCE')}</div><h1>{t('الإعدادات','Settings')}</h1><p>{t('تحكم في حسابك وتجربتك على درسنا.','Manage your account and DARSANA experience.')}</p></div></div><div className="settings-grid" style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:14,maxWidth:900,margin:'20px 0'}}>
        <div className="empty-state" style={{textAlign:'right',alignItems:'stretch'}}><b>{t('لغة المنصة','Interface language')}</b><p>{t('اختار اللغة المناسبة ليك.','Choose your preferred language.')}</p><button className="outline-btn" onClick={() => setEnglish(!english)}><Languages size={16}/>{english ? 'العربية' : 'English'}</button></div>
        <div className="empty-state" style={{textAlign:'right',alignItems:'stretch'}}><b>{t('تثبيت تطبيق درسنا','Install DARSANA')}</b><p>{t('ثبّت درسنا على الموبايل وافتحه من الشاشة الرئيسية كتطبيق مستقل.','Install DARSANA on your phone and launch it from your home screen.')}</p><button className="primary-btn" onClick={() => void installApp()}><Sparkles size={16}/>{t('تثبيت التطبيق / طريقة التثبيت','Install app / How to install')}</button>{installMessage && <p role="status">{installMessage}</p>}</div>
        <div className="empty-state" style={{textAlign:'right',alignItems:'stretch'}}><b>{t('بيانات الحساب','Account details')}</b><p>{t('الاسم','Name')}: {accountName || '—'}</p><p>{t('نوع الاشتراك','Plan')}: {plan.toUpperCase()}</p><p>{t('البريد الإلكتروني','Email')}: {localStorage.getItem('darsana-account-email') || '—'}</p></div>
        <div className="empty-state" style={{textAlign:'right',alignItems:'stretch'}}><b>{t('الإشعارات','Notifications')}</b><p>{t('إشعارات غير مقروءة','Unread notifications')}: {notificationUnread}</p><button className="outline-btn" onClick={() => setView('notifications')}>{t('عرض الإشعارات','View notifications')} <Bell size={15}/></button></div>
      </div></section> : view === 'support' ? <SupportCenter mode="teacher" token={subscriptionToken}/> : view === 'home' ? <section className="page-content">
        <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>{t('مساحتك جاهزة للإبداع', 'YOUR SPACE IS READY')}</div><h1>{t('أهلاً بيك يا محمد 👋', 'Welcome back, Mohamed 👋')}</h1><p>{t('جاهز تبدأ حصة مميزة النهارده؟ كل أدواتك في مكان واحد.', 'Ready for a great lesson today? All your tools, in one place.')}</p></div><button className="primary-btn" onClick={() => setShowNew(true)}><Plus size={18}/>{t('إنشاء درس جديد', 'Create new lesson')}</button></div>
        <div className="hero-card"><div className="hero-copy"><span className="hero-kicker"><Sparkles size={14}/> DARSANA WORKSPACE</span><h2>{t('كل فكرة تستاهل', 'Every idea deserves')}<br/><em>{t('شرح يليق بيها.', 'a great lesson.')}</em></h2><p>{t('حضّر، اشرح، وتفاعل مع طلابك — من مساحة عمل واحدة.', 'Plan, teach, and engage your students from one simple workspace.')}</p><button className="hero-button" onClick={() => setView('board')}>{t('افتح السبورة الذكية', 'Open smart board')} <ChevronLeft size={16}/></button></div><div className="hero-art"><div className="art-sheet sheet-back"/><div className="art-sheet sheet-front"><div className="sheet-top"><span/><span/><span/></div><div className="sheet-line wide"/><div className="sheet-line"/><div className="sheet-equation">x² + y² = r²</div><div className="sheet-doodle"><span/><i/></div></div><div className="floating-pencil">✎</div><div className="floating-star">✦</div></div></div>
        {subscriptionToken && accountType === 'teacher' && <TeacherOverviewPage token={subscriptionToken} english={english} onOpenClasses={() => setView('classes')}/>}
        <div className="section-heading"><div><h3>{t('ابدأ من هنا', 'Quick start')}</h3><p>{t('اختار الأداة اللي محتاجها دلوقتي.', 'Pick the tool you need right now.')}</p></div></div>
        <div className="quick-grid"><button className="quick-card" onClick={() => setView('board')}><div className="quick-icon green"><LayoutDashboard size={21}/></div><b>{t('سبورة جديدة', 'New whiteboard')}</b><span>{t('اكتب وارسم واشرح بحرية', 'Write, draw, and explain')}</span><ChevronLeft className="quick-arrow" size={17}/></button><button className="quick-card" onClick={() => setView('board')}><div className="quick-icon orange"><FilePlus2 size={21}/></div><b>{t('شرح ملف PDF', 'Explain a PDF')}</b><span>{t('ارفع ملفك وابدأ الشرح', 'Upload a file and annotate')}</span><ChevronLeft className="quick-arrow" size={17}/></button><button className="quick-card" onClick={() => setView(plan === 'free' ? 'subscriptions' : 'quiz')}><div className="quick-icon purple"><WandSparkles size={21}/></div><b>{t('إنشاء اختبار', 'Create a quiz')}</b><span>{t('اختبر فهم طلابك', 'Check your students’ learning')}</span><span className="coming-tag">{t('جديد', 'NEW')}</span></button></div>
        <div className="section-heading recent-heading"><div><h3>{t('آخر دروسك', 'Recent lessons')}</h3><p>{t('الدروس اللي اشتغلت عليها مؤخرًا.', 'Lessons you worked on recently.')}</p></div><button className="text-link" onClick={() => setView('library')}>{t('عرض الكل', 'View all')} <ChevronLeft size={15}/></button></div>
        {libraryError ? <div className="empty-state"><b>{t('تعذر قراءة مكتبة الدروس المحلية', 'Could not read the local lesson library')}</b><button className="outline-btn" onClick={() => void refreshLessons()}><RefreshCw size={15}/>{t('إعادة المحاولة', 'Retry')}</button></div> : localLessons.length === 0 ? <div className="empty-state"><div className="empty-illustration"><BookOpen size={27}/><span>✦</span></div><b>{t('لسه مفيش دروس محفوظة', 'No saved lessons yet')}</b><p>{t('ابدأ درس جديد، وهيظهر هنا تلقائيًا بعد أول حفظ.', 'Start a lesson and it will appear here after its first save.')}</p><button className="outline-btn" onClick={() => setShowNew(true)}><Plus size={16}/>{t('أنشئ أول درس', 'Create your first lesson')}</button></div> : <div className="lesson-grid">{localLessons.slice(0, 3).map(lesson => <article className="lesson-card" key={lesson.id}><div className="lesson-card-top"><div className="lesson-card-icon"><BookOpen size={19}/></div><button className="lesson-delete" onClick={() => void removeLesson(lesson.id)} title={t('حذف الدرس','Delete lesson')}><Trash2 size={15}/></button></div><b>{lesson.id.replace(/^lesson:/, '')}</b><span><FileText size={13}/> {lesson.pages.length} {t('صفحة','pages')}</span><small>{new Date(lesson.updatedAt).toLocaleString(english ? 'en-US' : 'ar-EG')}</small><button className="lesson-open" onClick={() => openLesson(lesson.id)}>{t('فتح الدرس','Open lesson')} <ChevronLeft size={14}/></button></article>)}</div>}
        <footer className="footer-note"><GraduationCap size={16}/> {t('درسنا — كل أدوات المدرس، في مكان واحد.', 'Darsana — every teaching tool, in one place.')}</footer>
      </section> : view === 'library' ? <section className="page-content library-page">
        <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>{t('مساحة دروسك المحلية', 'YOUR LOCAL WORKSPACE')}</div><h1>{t('دروسي', 'My lessons')}</h1><p>{t('كل الدروس دي محفوظة على جهازك ومتاحة من نفس المتصفح.', 'These lessons are stored on this device and available in this browser.')}</p></div><button className="primary-btn" onClick={() => setShowNew(true)}><Plus size={18}/>{t('درس جديد','New lesson')}</button></div>
        <div className="library-toolbar">
          <span><FolderOpen size={16}/> {localLessons.length} {t('درس محفوظ','saved lessons')}</span>
          <div className="library-controls">
            <label className="library-search"><Search size={15}/><input value={lessonSearch} onChange={e => setLessonSearch(e.target.value)} placeholder={t('ابحث باسم الدرس...', 'Search lessons...')}/></label>
            <select className="library-sort" value={lessonSort} onChange={e => setLessonSort(e.target.value as typeof lessonSort)} aria-label={t('ترتيب الدروس','Sort lessons')}>
              <option value="updated-desc">{t('الأحدث أولاً','Newest first')}</option>
              <option value="updated-asc">{t('الأقدم أولاً','Oldest first')}</option>
              <option value="name-asc">{t('الاسم: أ - ي','Name: A - Z')}</option>
              <option value="name-desc">{t('الاسم: ي - أ','Name: Z - A')}</option>
            </select>
            <button className="outline-btn" onClick={() => void refreshLessons()}><RefreshCw size={14}/>{t('تحديث','Refresh')}</button>
          </div>
        </div>
        {libraryLoading ? <div className="empty-state"><RefreshCw size={22}/><b>{t('جاري تحميل الدروس...', 'Loading lessons...')}</b></div> : libraryError ? <div className="empty-state"><b>{t('تعذر الوصول للتخزين المحلي.', 'Local storage could not be accessed.')}</b><button className="outline-btn" onClick={() => void refreshLessons()}>{t('حاول مرة أخرى','Try again')}</button></div> : localLessons.length === 0 ? <div className="empty-state"><div className="empty-illustration"><BookOpen size={27}/></div><b>{t('مكتبتك لسه فاضية','Your library is empty')}</b><p>{t('أنشئ درس أو استورد نسخة احتياطية من داخل السبورة.', 'Create a lesson or restore a backup from the whiteboard.')}</p><button className="outline-btn" onClick={() => setShowNew(true)}><Plus size={16}/>{t('إنشاء درس','Create lesson')}</button></div> : visibleLessons.length === 0 ? <div className="empty-state"><b>{t('مفيش دروس مطابقة للبحث','No lessons match your search')}</b><p>{t('جرّب كلمة تانية أو امسح البحث.','Try another name or clear the search.')}</p><button className="outline-btn" onClick={() => setLessonSearch('')}>{t('مسح البحث','Clear search')}</button></div> : <div className="lesson-grid">{visibleLessons.map(lesson => <article className="lesson-card" key={lesson.id}><div className="lesson-card-top"><div className="lesson-card-icon"><BookOpen size={19}/></div><div className="lesson-card-tools"><button className="lesson-rename" onClick={() => void renameLesson(lesson.id)} title={t('إعادة تسمية الدرس','Rename lesson')}><Pencil size={14}/></button><button className="lesson-delete" onClick={() => void removeLesson(lesson.id)} title={t('حذف الدرس','Delete lesson')}><Trash2 size={15}/></button></div></div><b>{lesson.id.replace(/^lesson:/, '')}</b><span><FileText size={13}/> {lesson.pages.length} {t('صفحة','pages')}</span><small><CalendarDays size={12}/> {new Date(lesson.updatedAt).toLocaleString(english ? 'en-US' : 'ar-EG')}</small><button className="lesson-open" onClick={() => openLesson(lesson.id)}>{t('فتح الدرس','Open lesson')} <ChevronLeft size={14}/></button></article>)}</div>}
        <div className="local-privacy-note">{t('ملاحظة: حذف بيانات المتصفح قد يؤدي إلى فقدان الدروس. استخدم النسخة الاحتياطية للاحتفاظ بنسخة خارج المتصفح.', 'Note: Clearing browser data may remove lessons. Use lesson backups to keep a copy outside the browser.')}</div>
      </section> : view === 'subscriptions' ? <SubscriptionPage english={english} token={subscriptionToken} onToken={saveSubscriptionToken} onBack={() => setView('home')} onRefresh={refreshSubscription}/> : view === 'quiz' ? (plan === 'free' ? <section className="page-content"><div className="empty-state"><div className="empty-illustration"><Sparkles size={27}/></div><b>{t('منشئ الاختبارات متاح في Plus وPro','Quiz Studio is included in Plus and Pro')}</b><p>{t('اشترك في Plus أو Pro لإنشاء الاختبارات وتجربتها ومتابعة النتائج.','Upgrade to Plus or Pro to create quizzes, preview them, and track results.')}</p><button className="primary-btn" onClick={() => setView('subscriptions')}>{t('عرض الباقات','View plans')}</button></div></section> : <QuizStudio english={english} onBack={() => setView('home')} subscriptionToken={subscriptionToken}/>) : view === 'board' ? <Whiteboard title={lessonName} onBack={() => setView('home')} english={english} plan={plan}/> : null }
    </main>

    {weeklyTrial && !weeklyTrialDismissed && new Date(weeklyTrial.expires_at).getTime()>Date.now() && <div className="modal-backdrop"><div className="modal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>{sessionStorage.setItem('darsana-weekly-trial-dismissed','1');setWeeklyTrialDismissed(true);}}><X size={18}/></button><div className="modal-icon"><Sparkles/></div><h2>{weeklyTrial.title}</h2><p>{weeklyTrial.body}</p><p>{t('العرض متاح حتى ','Offer valid until ')}{new Date(weeklyTrial.expires_at).toLocaleString(english?'en-US':'ar-EG')}</p><button className="primary-btn full" onClick={()=>{sessionStorage.setItem('darsana-weekly-trial-dismissed','1');setWeeklyTrialDismissed(true);}}>{t('ابدأ التجربة','Start exploring')}</button></div></div>}
    {showWelcomeTrialModal && welcomeTrialExpiresAt && <div className="modal-backdrop" onClick={() => { localStorage.setItem('darsana-welcome-dismissed-' + welcomeTrialExpiresAt, '1'); setShowWelcomeTrialModal(false); }}><div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => { localStorage.setItem('darsana-welcome-dismissed-' + welcomeTrialExpiresAt, '1'); setShowWelcomeTrialModal(false); }}><X size={18}/></button><div className="modal-icon"><Sparkles/></div><h2>{t('مبروك! أسبوع Pro مجاني ليك 🎉','Congratulations! 7 days of Pro are yours 🎉')}</h2><p>{t('اتفعّل لحسابك اشتراك DARSANA Pro مجاني لمدة 7 أيام. حسابك بانتظار مراجعة الإدارة، وتقدر تبدأ تستخدم المميزات دلوقتي.','Your 7-day DARSANA Pro trial is active. Your account is awaiting admin review, and you can start using Pro features now.')}</p><p>{t('ينتهي الاشتراك في: ','Your trial ends on: ')}{new Date(welcomeTrialExpiresAt).toLocaleDateString(english ? 'en-US' : 'ar-EG')}</p><button className="primary-btn full" onClick={() => { localStorage.setItem('darsana-welcome-dismissed-' + welcomeTrialExpiresAt, '1'); setShowWelcomeTrialModal(false); }}>{t('ابدأ الاستخدام','Get started')}</button></div></div>}
    {showNew && <div className="modal-backdrop" onClick={() => setShowNew(false)}><div className="modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setShowNew(false)}><X size={18}/></button><div className="modal-icon"><BookOpen/></div><h2>{t('هنبدأ درس جديد؟', 'Start a new lesson?')}</h2><p>{t('اكتب اسم الدرس عشان تقدر تلاقيه بسهولة بعدين.', 'Give your lesson a name so you can find it later.')}</p><label>{t('اسم الدرس', 'Lesson name')}</label><input autoFocus value={lessonName} onChange={e => setLessonName(e.target.value)} placeholder={t('مثال: مقدمة في الجبر', 'e.g. Introduction to algebra')}/><button className="primary-btn full" onClick={startNewLesson}>{t('ابدأ الشرح', 'Start teaching')} <ChevronLeft size={16}/></button></div></div>}
  </div>;
}
