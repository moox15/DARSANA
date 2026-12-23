import { ArrowLeft, BookOpenCheck, GraduationCap, LayoutDashboard, PenTool, Sparkles, Users, ClipboardCheck, ShieldCheck } from 'lucide-react';

type Props = { english: boolean; onEnter: (role: 'student' | 'teacher', mode: 'login' | 'register') => void; onTryBoard: () => void };

export default function WelcomePage({ english, onEnter, onTryBoard }: Props) {
  const t = (ar: string, en: string) => english ? en : ar;
  return <main className={`welcome-page ${english ? 'is-english' : ''}`} dir={english ? 'ltr' : 'rtl'}>
    <header className="welcome-nav">
      <a className="welcome-brand" href="/"><span className="welcome-brand-mark">د</span><span><b>DARSANA</b><small>{t('منصة واحدة… تجربة تعليم مختلفة','One platform. A better way to teach and learn.')}</small></span></a>
      <div className="welcome-nav-actions"><button className="welcome-ghost" onClick={onTryBoard}><PenTool size={17}/>{t('جرّب السبورة','Try the board')}</button><button className="welcome-nav-login" onClick={() => onEnter('teacher','login')}>{t('تسجيل الدخول','Sign in')}</button></div>
    </header>
    <section className="welcome-hero">
      <div className="welcome-copy">
        <span className="welcome-eyebrow"><Sparkles size={15}/>{t('مساحة تعليمية متكاملة','THE COMPLETE LEARNING SPACE')}</span>
        <h1>{t('التعليم مش مجرد شرح…','Learning is more than a lesson…')}<em>{t('دي رحلة بتكبر كل يوم.','it’s a journey that grows every day.')}</em></h1>
        <p>{t('درسنا بتجمع المدرس والطالب في تجربة واحدة: حضّر دروسك، اشرح بتفاعل، اختبر الفهم، وتابع التقدم من مكان واحد.','DARSANA brings teachers and students together: create lessons, teach interactively, check understanding and track progress in one place.')}</p>
        <div className="welcome-proof"><span><ShieldCheck size={17}/>{t('مساحات مستقلة لكل دور','Separate spaces for every role')}</span><span><BookOpenCheck size={17}/>{t('تعلم ومتابعة في مكان واحد','Learning and progress in one place')}</span></div>
      </div>
      <div className="welcome-art" aria-hidden="true"><div className="welcome-orbit orbit-one"/><div className="welcome-orbit orbit-two"/><div className="welcome-art-card"><div className="welcome-art-top"><span/><span/><span/></div><div className="welcome-art-symbol">د</div><div className="welcome-art-lines"><i/><i/><i/></div><div className="welcome-art-stamp"><Sparkles size={18}/></div></div><span className="welcome-float float-book"><BookOpenCheck size={23}/></span><span className="welcome-float float-users"><Users size={23}/></span><span className="welcome-float float-check"><ClipboardCheck size={23}/></span></div>
    </section>
    <section className="welcome-roles">
      <div className="welcome-section-heading"><span>{t('ابدأ من مساحتك','CHOOSE YOUR SPACE')}</span><h2>{t('إنت هنا علشان إيه؟','What brings you to DARSANA?')}</h2><p>{t('كل شخص له تجربة وأدوات مناسبة لرحلته.','A dedicated experience and the right tools for your journey.')}</p></div>
      <div className="welcome-role-grid">
        <article className="welcome-role-card student-role"><div className="welcome-role-icon"><GraduationCap size={27}/></div><span className="welcome-role-label">{t('للطلبة','FOR STUDENTS')}</span><h3>{t('أنا طالب','I’m a student')}</h3><p>{t('انضم لفصولك، تابع واجباتك واختباراتك، وشوف تقدمك خطوة بخطوة.','Join your classes, complete assignments and quizzes, and see your progress.')}</p><ul><li>{t('فصولك ومدرسوك في مكان واحد','Your classes and teachers')}</li><li>{t('الاختبارات والنتائج','Assignments and results')}</li><li>{t('رحلتك وإنجازاتك التعليمية','Your learning journey')}</li></ul><button onClick={() => onEnter('student','login')}>{t('دخول الطالب','Student sign in')}<ArrowLeft size={17}/></button><button className="welcome-create-link" onClick={() => onEnter('student','register')}>{t('إنشاء حساب طالب','Create a student account')}</button></article>
        <article className="welcome-role-card teacher-role"><div className="welcome-role-icon"><LayoutDashboard size={27}/></div><span className="welcome-role-label">{t('للمدرسين','FOR TEACHERS')}</span><h3>{t('أنا مدرس','I’m a teacher')}</h3><p>{t('جهّز دروسك، استخدم السبورة التفاعلية، أنشئ الاختبارات، وأدر فصولك.','Prepare lessons, use the interactive board, create quizzes and manage classrooms.')}</p><ul><li>{t('سبورة ذكية ومكتبة دروس','Smart board and lesson library')}</li><li>{t('منشئ اختبارات وفصول','Quiz studio and classrooms')}</li><li>{t('تحليلات ومتابعة الطلاب','Student analytics')}</li></ul><button onClick={() => onEnter('teacher','login')}>{t('دخول المدرس','Teacher sign in')}<ArrowLeft size={17}/></button><button className="welcome-create-link" onClick={() => onEnter('teacher','register')}>{t('إنشاء حساب مدرس','Create a teacher account')}</button></article>
      </div>
    </section>
    <footer className="welcome-footer"><b>DARSANA</b><span>{t('كل خطوة تعلم… تستاهل مساحة أفضل.','Every learning step deserves a better space.')}</span></footer>
  </main>;
}
