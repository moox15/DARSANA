import { useMemo, useState } from 'react';
import { BookOpen, ChevronLeft, CircleHelp, Clock3, FilePlus2, FolderOpen, GraduationCap, Home, Languages, LayoutDashboard, Menu, Plus, Settings, Sparkles, WandSparkles, X } from 'lucide-react';
import Whiteboard from './components/Whiteboard';

type View = 'home' | 'board';

export default function App() {
  const [view, setView] = useState<View>('home');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [english, setEnglish] = useState(false);
  const [lessonName, setLessonName] = useState('درس جديد');
  const [showNew, setShowNew] = useState(false);
  const t = (ar: string, en: string) => english ? en : ar;
  const nav = useMemo(() => [
    { label: t('الرئيسية', 'Overview'), icon: Home, action: () => setView('home'), active: view === 'home' },
    { label: t('السبورة الذكية', 'Smart Board'), icon: LayoutDashboard, action: () => setView('board'), active: view === 'board' },
    { label: t('دروسي', 'My Lessons'), icon: BookOpen, action: () => setView('home'), active: false },
    { label: t('مكتبتي', 'My Library'), icon: FolderOpen, action: () => setView('home'), active: false },
  ], [english, view]);

  return <div className={english ? 'app english' : 'app'} dir={english ? 'ltr' : 'rtl'}>
    <aside className={`sidebar ${mobileMenu ? 'open' : ''}`}>
      <div className="brand"><div className="brand-mark">د</div><div><b>DARSANA</b><small>{t('مساحة عمل المدرس', 'Teacher workspace')}</small></div><button className="close-menu" onClick={() => setMobileMenu(false)}><X size={18}/></button></div>
      <button className="workspace-switch"><div className="avatar">م</div><span><b>{t('مساحة محمد', "Mohamed's workspace")}</b><small>{t('الحساب الشخصي', 'Personal account')}</small></span><ChevronLeft size={16}/></button>
      <div className="nav-label">{t('مساحة العمل', 'WORKSPACE')}</div>
      <nav>{nav.map(item => <button key={item.label} className={`nav-item ${item.active ? 'active' : ''}`} onClick={() => { item.action(); setMobileMenu(false); }}><item.icon size={18}/><span>{item.label}</span></button>)}</nav>
      <div className="nav-label tools-label">{t('أدوات المدرس', 'TEACHING TOOLS')}</div>
      <nav>
        <button className="nav-item" onClick={() => setView('board')}><FilePlus2 size={18}/><span>{t('استيراد PDF', 'Import PDF')}</span></button>
        <button className="nav-item" onClick={() => setView('home')}><WandSparkles size={18}/><span>{t('منشئ الاختبارات', 'Quiz Studio')}</span><span className="soon">قريبًا</span></button>
        <button className="nav-item" onClick={() => setView('home')}><Clock3 size={18}/><span>{t('أدوات الفصل', 'Classroom tools')}</span></button>
      </nav>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={18}/></div><b>{t('محتاج مساعدة؟', 'Need a hand?')}</b><p>{t('اكتشف طريقة استخدام أدوات درسنا.', 'Learn how to use Darsana tools.')}</p><button>{t('مركز المساعدة', 'Help center')} <ChevronLeft size={14}/></button></div><button className="nav-item"><Settings size={18}/><span>{t('الإعدادات', 'Settings')}</span></button><div className="profile"><div className="avatar profile-avatar">م</div><div><b>{t('محمد حسين', 'Mohamed Hussein')}</b><small>Free Plan</small></div><span className="online-dot"/></div></div>
    </aside>
    {mobileMenu && <button className="scrim" aria-label="close menu" onClick={() => setMobileMenu(false)}/>}
    <main className="main">
      <header className="topbar"><div className="topbar-start"><button className="mobile-menu" onClick={() => setMobileMenu(true)}><Menu/></button><span className="breadcrumb">{t('مساحة العمل', 'Workspace')} <ChevronLeft size={14}/> <b>{view === 'home' ? t('الرئيسية', 'Overview') : t('السبورة الذكية', 'Smart Board')}</b></span></div><div className="top-actions"><button className="language-btn" onClick={() => setEnglish(!english)}><Languages size={17}/>{english ? 'العربية' : 'English'}</button><button className="upgrade-btn" onClick={() => alert(t('باقات Pro ستكون متاحة قريبًا.', 'Pro plans are coming soon.'))}><Sparkles size={16}/>{t('اكتشف Pro', 'Explore Pro')}</button><div className="top-avatar">م</div></div></header>
      {view === 'home' ? <section className="page-content">
        <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>{t('مساحتك جاهزة للإبداع', 'YOUR SPACE IS READY')}</div><h1>{t('أهلاً بيك يا محمد 👋', 'Welcome back, Mohamed 👋')}</h1><p>{t('جاهز تبدأ حصة مميزة النهارده؟ كل أدواتك في مكان واحد.', 'Ready for a great lesson today? All your tools, in one place.')}</p></div><button className="primary-btn" onClick={() => setShowNew(true)}><Plus size={18}/>{t('إنشاء درس جديد', 'Create new lesson')}</button></div>
        <div className="hero-card"><div className="hero-copy"><span className="hero-kicker"><Sparkles size={14}/> DARSANA WORKSPACE</span><h2>{t('كل فكرة تستاهل', 'Every idea deserves')}<br/><em>{t('شرح يليق بيها.', 'a great lesson.')}</em></h2><p>{t('حضّر، اشرح، وتفاعل مع طلابك — من مساحة عمل واحدة.', 'Plan, teach, and engage your students from one simple workspace.')}</p><button className="hero-button" onClick={() => setView('board')}>{t('افتح السبورة الذكية', 'Open smart board')} <ChevronLeft size={16}/></button></div><div className="hero-art"><div className="art-sheet sheet-back"/><div className="art-sheet sheet-front"><div className="sheet-top"><span/><span/><span/></div><div className="sheet-line wide"/><div className="sheet-line"/><div className="sheet-equation">x² + y² = r²</div><div className="sheet-doodle"><span/><i/></div></div><div className="floating-pencil">✎</div><div className="floating-star">✦</div></div></div>
        <div className="section-heading"><div><h3>{t('ابدأ من هنا', 'Quick start')}</h3><p>{t('اختار الأداة اللي محتاجها دلوقتي.', 'Pick the tool you need right now.')}</p></div></div>
        <div className="quick-grid"><button className="quick-card" onClick={() => setView('board')}><div className="quick-icon green"><LayoutDashboard size={21}/></div><b>{t('سبورة جديدة', 'New whiteboard')}</b><span>{t('اكتب وارسم واشرح بحرية', 'Write, draw, and explain')}</span><ChevronLeft className="quick-arrow" size={17}/></button><button className="quick-card" onClick={() => setView('board')}><div className="quick-icon orange"><FilePlus2 size={21}/></div><b>{t('شرح ملف PDF', 'Explain a PDF')}</b><span>{t('ارفع ملفك وابدأ الشرح', 'Upload a file and annotate')}</span><ChevronLeft className="quick-arrow" size={17}/></button><button className="quick-card" onClick={() => alert(t('منشئ الاختبارات قادم قريبًا.', 'Quiz Studio is coming soon.'))}><div className="quick-icon purple"><WandSparkles size={21}/></div><b>{t('إنشاء اختبار', 'Create a quiz')}</b><span>{t('اختبر فهم طلابك', 'Check your students’ learning')}</span><span className="coming-tag">{t('قريبًا', 'COMING SOON')}</span></button></div>
        <div className="section-heading recent-heading"><div><h3>{t('آخر دروسك', 'Recent lessons')}</h3><p>{t('الدروس اللي اشتغلت عليها مؤخرًا.', 'Lessons you worked on recently.')}</p></div><button className="text-link">{t('عرض الكل', 'View all')} <ChevronLeft size={15}/></button></div>
        <div className="empty-state"><div className="empty-illustration"><BookOpen size={27}/><span>✦</span></div><b>{t('لسه مفيش دروس هنا', 'No lessons here yet')}</b><p>{t('أول درس ليك مستنيك. ابدأ وأنشئ مساحة شرح جديدة.', 'Your first lesson is waiting. Create a new teaching space.')}</p><button className="outline-btn" onClick={() => setShowNew(true)}><Plus size={16}/>{t('أنشئ أول درس', 'Create your first lesson')}</button></div>
        <footer className="footer-note"><GraduationCap size={16}/> {t('درسنا — كل أدوات المدرس، في مكان واحد.', 'Darsana — every teaching tool, in one place.')}</footer>
      </section> : <Whiteboard title={lessonName} onBack={() => setView('home')} english={english}/>}
    </main>
    {showNew && <div className="modal-backdrop" onClick={() => setShowNew(false)}><div className="modal" onClick={e => e.stopPropagation()}><button className="modal-close" onClick={() => setShowNew(false)}><X size={18}/></button><div className="modal-icon"><BookOpen/></div><h2>{t('هنبدأ درس جديد؟', 'Start a new lesson?')}</h2><p>{t('اكتب اسم الدرس عشان تقدر تلاقيه بسهولة بعدين.', 'Give your lesson a name so you can find it later.')}</p><label>{t('اسم الدرس', 'Lesson name')}</label><input autoFocus value={lessonName} onChange={e => setLessonName(e.target.value)} placeholder={t('مثال: مقدمة في الجبر', 'e.g. Introduction to algebra')}/><button className="primary-btn full" onClick={() => { setShowNew(false); setView('board'); }}>{t('ابدأ الشرح', 'Start teaching')} <ChevronLeft size={16}/></button></div></div>}
  </div>;
}
