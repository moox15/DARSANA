import { useEffect, useMemo, useState } from 'react';
import { getStudentAttempts, type StudentAttempt } from '../quizApi';
import { getStudentAssignedQuizzes, getStudentClasses, joinStudentClass, type AssignedQuiz, type StudentClass } from '../subscriptionApi';
import { Home, Trophy, BookOpen, UserRound, Gamepad2, Map, Presentation, PenLine, Zap, Award, FlaskConical, BookMarked, Star, Play, ChevronLeft, CheckCircle2, Lock, Languages, LogOut, Sparkles, School } from 'lucide-react';

type Props = { studentName: string; token: string; english: boolean; onLanguage: () => void; onLogout: () => void };
type Module = { id: string; ar: string; en: string; subAr: string; subEn: string; icon: typeof Gamepad2; tone: string; ready?: boolean };

const modules: Module[] = [
  { id: 'maps', ar: 'الخرائط', en: 'Mind maps', subAr: 'لخّص أي درس بصريًا', subEn: 'Explore visual lesson maps', icon: Map, tone: 'green' },
  { id: 'presentations', ar: 'العروض', en: 'Presentations', subAr: 'دروسك بأسلوب ممتع', subEn: 'Learn through visual stories', icon: Presentation, tone: 'teal' },
  { id: 'board', ar: 'السبورة', en: 'Smart board', subAr: 'اشرح وارسم وراجع', subEn: 'Explain, draw and revise', icon: PenLine, tone: 'purple' },
  { id: 'challenges', ar: 'التحديات', en: 'Challenges', subAr: 'ترتيب وتحديات لحظية', subEn: 'Quick learning challenges', icon: Zap, tone: 'gold' },
  { id: 'achievements', ar: 'كنز طالبك', en: 'My achievements', subAr: 'شهادات وشخصيات', subEn: 'Certificates and rewards', icon: Award, tone: 'sand' },
  { id: 'experiments', ar: 'التجارب', en: 'Experiments', subAr: 'جرّب واكتشف', subEn: 'Try and discover', icon: FlaskConical, tone: 'blue' },
  { id: 'foundation', ar: 'ركن التأسيس', en: 'Foundation', subAr: 'حروف وأرقام ومهارات', subEn: 'Letters, numbers and skills', icon: Star, tone: 'pink' },
  { id: 'quran', ar: 'القرآن الكريم', en: 'Holy Quran', subAr: 'مصحف وتسميع وحفظ', subEn: 'Read, listen and memorize', icon: BookMarked, tone: 'green' },
  { id: 'league', ar: 'الفصل اللطيف', en: 'Class league', subAr: 'مسابقة وتصويت', subEn: 'Class contests and polls', icon: Trophy, tone: 'pink' },
];

const questions = [
  { q: 'ما ناتج 7 × 8؟', en: 'What is 7 × 8?', options: ['54', '56', '64'], answer: 1, explain: '7 × 8 = 56' },
  { q: 'أي كوكب يُعرف بالكوكب الأحمر؟', en: 'Which planet is known as the Red Planet?', options: ['المريخ', 'الزهرة', 'المشتري'], answer: 0, explain: 'المريخ يبدو أحمر بسبب أكاسيد الحديد على سطحه.' },
  { q: 'ما جمع كلمة كتاب؟', en: 'What is the plural of book in Arabic?', options: ['كاتب', 'مكتبة', 'كتب'], answer: 2, explain: 'جمع كتاب هو كتب.' },
];

export default function StudentPortal({ studentName, token, english, onLanguage, onLogout }: Props) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [tab, setTab] = useState<'home' | 'league' | 'library' | 'profile'>('home');
  const [activeModule, setActiveModule] = useState<Module | null>(null);
  const [gameOpen, setGameOpen] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [points, setPoints] = useState(() => Number(localStorage.getItem('darsana-student-points') || 0));
  const [completed, setCompleted] = useState<string[]>(() => JSON.parse(localStorage.getItem('darsana-student-completed') || '[]'));
  const [quizCode, setQuizCode] = useState('');
  const [quizCodeError, setQuizCodeError] = useState('');
  const [attempts, setAttempts] = useState<StudentAttempt[]>([]);
  const [attemptsError, setAttemptsError] = useState('');
  const [classes, setClasses] = useState<StudentClass[]>([]);
  const [assignedQuizzes, setAssignedQuizzes] = useState<AssignedQuiz[]>([]);
  const [assignedQuizError, setAssignedQuizError] = useState('');
  const [classCode, setClassCode] = useState('');
  const [classMessage, setClassMessage] = useState('');
  const [classError, setClassError] = useState('');
  const [joiningClass, setJoiningClass] = useState(false);
  useEffect(() => {
    let active = true;
    getStudentAttempts(token).then(rows => { if (active) { setAttempts(rows); setAttemptsError(''); } })
      .catch(error => { if (active) setAttemptsError(error instanceof Error ? error.message : t('تعذر تحميل النتائج','Could not load results')); });
    return () => { active = false; };
  }, [token]);
  const refreshClasses = async () => { try { setClasses(await getStudentClasses(token)); } catch (error) { setClassError(error instanceof Error ? error.message : t('تعذر تحميل الفصول','Could not load classes')); } };
  useEffect(() => { void refreshClasses(); getStudentAssignedQuizzes(token).then(setAssignedQuizzes).catch(error => setAssignedQuizError(error instanceof Error ? error.message : t('تعذر تحميل اختبارات الفصل','Could not load class quizzes'))); }, [token]);
  const joinClass = async () => { if (!classCode.trim() || joiningClass) return; setJoiningClass(true); setClassError(''); setClassMessage(''); try { const joined = await joinStudentClass(token, classCode.trim().toUpperCase()); setClassMessage(t('انضممت إلى فصل: ','You joined: ') + joined.name); setClassCode(''); await refreshClasses(); try { setAssignedQuizzes(await getStudentAssignedQuizzes(token)); } catch { /* keep existing assigned quizzes */ } } catch (error) { setClassError(error instanceof Error ? error.message : t('تعذر الانضمام للفصل','Could not join class')); } finally { setJoiningClass(false); } };
  const openTeacherQuiz = () => { const code = quizCode.trim().toUpperCase(); if (!/^[A-Z0-9-]{4,32}$/.test(code)) { setQuizCodeError(t('اكتب كود الاختبار بشكل صحيح.','Enter a valid quiz code.')); return; } window.location.assign('/quiz/' + encodeURIComponent(code)); };
  const percent = useMemo(() => Math.round((completed.length / modules.length) * 100), [completed]);
  const performanceSummary = useMemo(() => ({
    attempts: attempts.length,
    average: attempts.length ? Math.round(attempts.reduce((sum, item) => sum + item.percentage, 0) / attempts.length) : 0,
    best: attempts.length ? Math.max(...attempts.map(item => item.percentage)) : 0,
  }), [attempts]);
  const selectModule = (item: Module) => {
    setActiveModule(item);
    setTab('library');
  };
  const startGame = () => { setGameOpen(true); setQuestionIndex(0); setAnswer(null); setScore(0); setFinished(false); };
  const submitAnswer = () => {
    if (answer === null) return;
    const nextScore = score + (answer === questions[questionIndex].answer ? 1 : 0);
    setScore(nextScore);
    if (questionIndex === questions.length - 1) {
      setFinished(true);
      const reward = nextScore * 5;
      const nextPoints = points + reward;
      setPoints(nextPoints);
      localStorage.setItem('darsana-student-points', String(nextPoints));
    } else {
      setQuestionIndex(value => value + 1);
      setAnswer(null);
    }
  };
  const markDone = (id: string) => {
    if (completed.includes(id)) return;
    const next = [...completed, id];
    setCompleted(next);
    localStorage.setItem('darsana-student-completed', JSON.stringify(next));
  };

  return <div className={`student-app ${english ? 'student-english' : ''}`} dir={english ? 'ltr' : 'rtl'}>
    <header className="student-topbar">
      <div className="student-brand"><span>د</span><div><b>DARSANA</b><small>{t('رحلتك في التعلّم','Your learning journey')}</small></div></div>
      <div className="student-top-actions"><span className="student-points"><Star size={16} fill="currentColor"/>{points} {t('نقطة','pts')}</span><button aria-label="Language" onClick={onLanguage}><Languages size={18}/></button><button aria-label="Sign out" onClick={onLogout}><LogOut size={18}/></button></div>
    </header>
    <main className="student-content">
      {tab === 'home' && <>
        <section className="student-hero">
          <div className="student-hero-copy"><span className="student-kicker"><Sparkles size={14}/>{t('مستعد لمغامرة جديدة؟','READY FOR A NEW ADVENTURE?')}</span><h1>{t('أهلاً بيك','Welcome')}{studentName ? `، ${studentName.split(' ')[0]}` : ''} 👋</h1><p>{t('كل يوم فرصة تتعلم حاجة جديدة وتثبت لنفسك إنك تقدر!','Every day is a chance to learn something new.')}</p><button onClick={startGame}>{t('العب دقيقتي','Play a quick game')} <Play size={16} fill="currentColor"/></button></div>
          <div className="student-hero-art"><div className="student-dice">🎲</div><span>✦</span></div>
        </section>
        <section className="student-progress-card"><div><b>{t('كمّل من حيث وقفت','Continue where you left off')}</b><span>{t('تقدّمك في استكشاف المنصة','Your platform exploration')}</span></div><strong>{percent}%</strong><div className="student-progress-track"><i style={{width:percent+'%'}}/></div></section>
        <section className="student-learning-stats">
          <article><span>{t('اختبارات تم حلها','Quizzes completed')}</span><b>{performanceSummary.attempts}</b></article>
          <article><span>{t('متوسط درجاتك','Average score')}</span><b>{performanceSummary.average}%</b></article>
          <article><span>{t('أفضل نتيجة','Best result')}</span><b>{performanceSummary.best}%</b></article>
        </section>
        <div className="student-section-heading"><div><h2>{t('اختار هتتعلم إيه','What would you like to explore?')}</h2><p>{t('مساحات ممتعة للتعلّم والاكتشاف','Fun spaces to learn and discover')}</p></div></div>
        <section className="student-module-grid">{modules.map(item => <button className="student-module-card" key={item.id} onClick={() => selectModule(item)}><span className={`student-module-icon ${item.tone}`}>{<item.icon size={27}/>}</span><b>{t(item.ar,item.en)}</b><small>{t(item.subAr,item.subEn)}</small>{completed.includes(item.id) && <CheckCircle2 className="student-done" size={17}/>}</button>)}</section>
        <div className="student-section-heading student-game-heading"><div><h2>{t('اختبارات المدرسين','Teacher quizzes')}</h2><p>{t('ادخل كود الاختبار اللي المدرس شاركه معاك','Enter the quiz code shared by your teacher')}</p></div></div>
        <section className="student-join-quiz"><label>{t('كود الاختبار','Quiz code')}<input value={quizCode} onChange={e => {setQuizCode(e.target.value.toUpperCase());setQuizCodeError('')}} placeholder={t('مثال: ABC123','Example: ABC123')} maxLength={32}/></label><button onClick={openTeacherQuiz} disabled={!quizCode.trim()}>{t('دخول الاختبار','Open quiz')} <ChevronLeft size={17}/></button>{quizCodeError && <small role="alert">{quizCodeError}</small>}</section>
        <div className="student-section-heading student-game-heading"><div><h2>{t('فصولي الدراسية','My classrooms')}</h2><p>{t('انضم لفصل المدرس باستخدام كود الدعوة','Join your teacher’s class with an invite code')}</p></div></div>
        <section className="student-join-quiz student-class-join"><label>{t('كود الفصل','Class code')}<input value={classCode} onChange={e=>{setClassCode(e.target.value.toUpperCase());setClassError('');setClassMessage('')}} placeholder={t('مثال: A1B2C3','Example: A1B2C3')} maxLength={12}/></label><button onClick={()=>void joinClass()} disabled={!classCode.trim() || joiningClass}>{joiningClass?t('جاري الانضمام...','Joining...'):t('انضمام للفصل','Join class')}</button>{classError&&<small role="alert">{classError}</small>}{classMessage&&<small className="class-success" role="status">{classMessage}</small>}</section>
        <section className="student-class-list">{classes.length===0?<p>{t('لسه ما انضمتش لأي فصل.','You have not joined a class yet.')}</p>:classes.map(cls=><article key={cls.id}><span><b>{cls.name}</b><small>{t('المدرس: ','Teacher: ')}{cls.teacher_name}</small></span><School size={20}/></article>)}</section>
        <div className="student-section-heading student-game-heading"><div><h2>{t('اختبارات فصولي','Class assignments')}</h2><p>{t('الاختبارات التي أضافها مدرسوك للفصول المنضم إليها','Quizzes assigned by your teachers to your classrooms')}</p></div></div>
        <section className="student-results-list">
          {assignedQuizError ? <p role="alert">{assignedQuizError}</p> : assignedQuizzes.length === 0 ? <p>{t('لا توجد اختبارات مضافة لفصولك حاليًا.','No quizzes have been assigned to your classes yet.')}</p> : assignedQuizzes.map(item => <article key={item.id + '-' + item.class_id}><div><b>{item.title}</b><small>{item.subject || t('اختبار','Quiz')} · {item.class_name} · {t('المدرس: ','Teacher: ')}{item.teacher_name}</small></div><button className="outline-btn" onClick={()=>window.location.assign('/quiz/' + encodeURIComponent(item.share_code))}>{t('ابدأ الاختبار','Start quiz')} <ChevronLeft size={16}/></button></article>)}
        </section>
        <div className="student-section-heading student-game-heading"><div><h2>{t('نتائجي','My results')}</h2><p>{t('درجات الاختبارات التي سلّمتها من حسابك','Your submitted quiz results')}</p></div></div>
        <section className="student-results-list">
          {attemptsError ? <p role="alert">{attemptsError}</p> : attempts.length === 0 ? <p>{t('لسه ما حلّتش اختبارات مرتبطة بحسابك.','No account-linked quiz attempts yet.')}</p> : attempts.slice(0, 5).map(item => <article key={item.id}><div><b>{item.quiz_title}</b><small>{item.subject || t('اختبار','Quiz')} · {new Date(item.submitted_at).toLocaleDateString(english ? 'en-US' : 'ar-EG')}</small></div><strong>{item.score}/{item.total}<small>{item.percentage}%</small></strong></article>)}
        </section>
        <div className="student-section-heading student-game-heading"><div><h2>{t('العب واتعلم','Play and learn')}</h2><p>{t('تحديات قصيرة تكسبك نقاط','Short challenges earn you points')}</p></div></div>
        <button className="student-game-card" onClick={startGame}><span className="student-game-icon"><Gamepad2 size={30}/></span><span><b>{t('لعبة دقيقتي','Two-minute game')}</b><small>{t('3 أسئلة سريعة في معلومات متنوعة','3 quick general knowledge questions')}</small></span><ChevronLeft size={20}/></button>
      </>}
      {tab === 'library' && <section className="student-inner-page"><button className="student-back" onClick={() => {setActiveModule(null);setTab('home')}}><ChevronLeft size={18}/>{t('الرئيسية','Home')}</button>{activeModule ? <><span className={`student-module-icon large ${activeModule.tone}`}>{<activeModule.icon size={30}/>}</span><h1>{t(activeModule.ar,activeModule.en)}</h1><p>{t(activeModule.subAr,activeModule.subEn)}</p><div className="student-coming-card"><Lock size={22}/><b>{t('المحتوى بيتجهّز ليك','Content is being prepared')}</b><span>{t('القسم ده اتضاف لواجهة الطالب، وربطه بمحتوى المدرسين والدروس هيتم في المرحلة التالية.','This student area is ready. Connecting it to teacher lessons and curriculum content is the next development phase.')}</span><button onClick={() => markDone(activeModule.id)}>{completed.includes(activeModule.id) ? t('تم الاستكشاف','Explored') : t('علّم كمستكشف','Mark as explored')}</button></div></> : <><h1>{t('مساحات التعلّم','Learning spaces')}</h1><div className="student-module-grid">{modules.map(item => <button className="student-module-card" key={item.id} onClick={() => selectModule(item)}><span className={`student-module-icon ${item.tone}`}><item.icon size={25}/></span><b>{t(item.ar,item.en)}</b><small>{t(item.subAr,item.subEn)}</small></button>)}</div></>}</section>}
      {tab === 'league' && <section className="student-inner-page"><h1>{t('الدوري والتحديات','League & challenges')}</h1><p>{t('اجمع النقاط من الألعاب القصيرة واستعد للمنافسات الصفية.','Earn points from quick games and get ready for class competitions.')}</p><div className="student-coming-card"><Trophy size={30}/><b>{t('لوحة الصدارة قريبًا','Leaderboard coming soon')}</b><span>{t('هنربط ترتيب الفصل بنتائج الاختبارات والتحديات لما تتوفر بيانات الفصول.','Class rankings will be connected to quiz and challenge results when classroom data is available.')}</span><button onClick={startGame}>{t('ابدأ تحدي سريع','Start a quick challenge')}</button></div></section>}
      {tab === 'profile' && <section className="student-inner-page"><h1>{t('حسابي','My account')}</h1><div className="student-profile-card"><span className="student-avatar"><UserRound size={28}/></span><b>{studentName || t('طالب درسنا','DARSANA student')}</b><small>{t('حساب طالب','Student account')}</small><div><strong>{points}</strong><span>{t('نقطة مكتسبة','points earned')}</span></div><div><strong>{completed.length}</strong><span>{t('أقسام استكشفتها','spaces explored')}</span></div></div></section>}
    </main>
    <nav className="student-bottom-nav">
      <button className={tab==='home'?'active':''} onClick={() => {setTab('home');setActiveModule(null)}}><Home size={21}/><span>{t('الرئيسية','Home')}</span></button>
      <button className={tab==='league'?'active':''} onClick={() => setTab('league')}><Trophy size={21}/><span>{t('الدوري','League')}</span></button>
      <button className={tab==='library'?'active':''} onClick={() => {setTab('library');setActiveModule(null)}}><BookOpen size={21}/><span>{t('المكتبة','Library')}</span></button>
      <button className={tab==='profile'?'active':''} onClick={() => setTab('profile')}><UserRound size={21}/><span>{t('حسابي','Profile')}</span></button>
    </nav>
    {gameOpen && <div className="student-game-overlay"><section className="student-game-modal"><button className="student-game-close" onClick={() => setGameOpen(false)}>×</button>{finished ? <><span className="student-game-result">🏆</span><h2>{t('أحسنت!','Well done!')}</h2><p>{t(`جاوبت صح على ${score} من 3 وكسبت ${score*5} نقطة.`,`You got ${score} out of 3 and earned ${score*5} points.`)}</p><button onClick={() => setGameOpen(false)}>{t('رجوع للرئيسية','Back home')}</button></> : <><span className="student-game-count">{t('السؤال','Question')} {questionIndex+1} / 3</span><h2>{t(questions[questionIndex].q,questions[questionIndex].en)}</h2><div className="student-answer-list">{questions[questionIndex].options.map((option,index)=><button key={option} className={answer===index?'selected':''} onClick={()=>setAnswer(index)}>{option}</button>)}</div><button disabled={answer===null} onClick={submitAnswer}>{t(questionIndex===2?'إنهاء اللعبة':'السؤال التالي',questionIndex===2?'Finish':'Next question')}</button></>}</section></div>}
  </div>;
}
