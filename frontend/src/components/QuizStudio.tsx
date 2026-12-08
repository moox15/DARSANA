import { useEffect, useMemo, useState } from 'react';
import { getTeacherResults, publishQuiz, type ApiAttempt, type PublishedQuiz } from '../quizApi';
import { ArrowRight, Check, CircleHelp, Download, Eye, FileQuestion, Plus, Save, Trash2, X, ClipboardList, Users, Trophy } from 'lucide-react';

type Question = { id: string; prompt: string; options: string[]; answer: number };
type Quiz = { id: string; title: string; subject: string; questions: Question[]; updatedAt: number };
type Attempt = { id: string; quizId: string; quizTitle: string; subject: string; studentName: string; score: number; total: number; submittedAt: number };
const DB = 'darsana-local';
const STORE = 'lessons';
const makeId = () => `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Storage unavailable'));
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
  });
}
async function listQuizzes(): Promise<Quiz[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as Quiz[]).filter(x => x && typeof x.id === 'string' && x.id.startsWith('quiz:')).sort((a,b) => b.updatedAt - a.updatedAt));
    req.onerror = () => reject(req.error || new Error('Could not load quizzes'));
  });
}
async function listAttempts(): Promise<Attempt[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as Attempt[]).filter(x => x && typeof x.id === 'string' && x.id.startsWith('attempt:')).sort((a,b) => b.submittedAt - a.submittedAt));
    req.onerror = () => reject(req.error || new Error('Could not load attempts'));
  });
}
async function saveQuiz(quiz: Quiz) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ ...quiz, id: quiz.id.startsWith('quiz:') ? quiz.id : 'quiz:' + quiz.id, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not save quiz'));
    tx.onabort = () => reject(tx.error || new Error('Quiz save interrupted'));
  });
}
async function saveAttempt(attempt: Attempt) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(attempt);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not save attempt'));
    tx.onabort = () => reject(tx.error || new Error('Attempt save interrupted'));
  });
}
async function removeQuiz(id: string) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not delete quiz'));
  });
}

export default function QuizStudio({ english, onBack, subscriptionToken }: { english: boolean; onBack: () => void; subscriptionToken: string }) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Quiz | null>(null);
  const [preview, setPreview] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [studentName, setStudentName] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingAttempt, setSavingAttempt] = useState(false);
  const [resultsMode, setResultsMode] = useState(false);
  const [attemptError, setAttemptError] = useState('');
  const [publishingId, setPublishingId] = useState('');
  const [publishedCodes, setPublishedCodes] = useState<Record<string, { share_code: string; server_id: number }>>(() => JSON.parse(localStorage.getItem('darsana-published-quizzes') || '{}'));
  const [remoteAttempts, setRemoteAttempts] = useState<Attempt[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteError, setRemoteError] = useState('');

  const refresh = async () => {
    setLoading(true);
    try {
      const [nextQuizzes, nextAttempts] = await Promise.all([listQuizzes(), listAttempts()]);
      setQuizzes(nextQuizzes); setAttempts(nextAttempts); setError('');
    } catch (e) { console.error(e); setError(t('تعذر فتح التخزين المحلي.', 'Could not access local storage.')); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    if (!resultsMode) return;
    let active = true;
    const loadRemote = async () => {
      setRemoteLoading(true); setRemoteError('');
      try {
        const codes = JSON.parse(localStorage.getItem('darsana-published-quizzes') || '{}') as Record<string, { share_code: string; server_id: number }>;
        const tokens = JSON.parse(localStorage.getItem('darsana-owner-tokens') || '{}') as Record<string, string>;
        const entries = await Promise.all(Object.entries(codes).map(async ([localId, meta]) => {
          const token = tokens[String(meta.server_id)];
          if (!token) return [] as Attempt[];
          const quiz = quizzes.find(item => item.id === localId);
          const rows: ApiAttempt[] = await getTeacherResults(meta.server_id, token, subscriptionToken);
          return rows.map(row => ({ id: 'remote:' + row.id, quizId: localId, quizTitle: quiz?.title || t('اختبار منشور','Published quiz'), subject: quiz?.subject || '', studentName: row.student_name, score: row.score, total: row.total, submittedAt: new Date(row.submitted_at).getTime() }));
        }));
        if (active) setRemoteAttempts(entries.flat().sort((a,b) => b.submittedAt - a.submittedAt));
      } catch (e) { if (active) setRemoteError(e instanceof Error ? e.message : t('تعذر تحميل النتائج المنشورة.','Could not load published results.')); }
      finally { if (active) setRemoteLoading(false); }
    };
    void loadRemote();
    return () => { active = false; };
  }, [resultsMode, quizzes, subscriptionToken]);

  const createQuiz = () => { setResultsMode(false); setEditing({ id: makeId(), title: '', subject: '', questions: [{ id: makeId(), prompt: '', options: ['', '', '', ''], answer: 0 }], updatedAt: Date.now() }); };
  const updateQuestion = (id: string, patch: Partial<Question>) => setEditing(q => q ? { ...q, questions: q.questions.map(item => item.id === id ? { ...item, ...patch } : item) } : q);
  const addQuestion = () => setEditing(q => q ? { ...q, questions: [...q.questions, { id: makeId(), prompt: '', options: ['', '', '', ''], answer: 0 }] } : q);
  const deleteQuestion = (id: string) => setEditing(q => q ? { ...q, questions: q.questions.filter(item => item.id !== id) } : q);
  const save = async () => {
    if (!editing || !editing.title.trim()) { alert(t('اكتب اسم الاختبار أولاً.', 'Enter a quiz title first.')); return; }
    if (!editing.questions.length || editing.questions.some(q => !q.prompt.trim() || q.options.some(o => !o.trim()))) { alert(t('أكمل نص كل سؤال والاختيارات الأربعة.', 'Complete every question and all four options.')); return; }
    setSaving(true);
    try {
      const normalized = { ...editing, title: editing.title.trim(), subject: editing.subject.trim(), updatedAt: Date.now() };
      await saveQuiz(normalized);
      await refresh();
      setEditing(null);
    } catch (e) { console.error(e); alert(t('تعذر حفظ الاختبار على هذا الجهاز.', 'Could not save the quiz on this device.')); }
    finally { setSaving(false); }
  };
  const remove = async (quiz: Quiz) => {
    if (!window.confirm(t(`تحذف اختبار "${quiz.title}"؟`, `Delete "${quiz.title}"?`))) return;
    try { await removeQuiz(quiz.id); setQuizzes(items => items.filter(x => x.id !== quiz.id)); }
    catch (e) { console.error(e); alert(t('تعذر حذف الاختبار.', 'Could not delete the quiz.')); }
  };
  const exportQuiz = (quiz: Quiz) => {
    const blob = new Blob([JSON.stringify({ format: 'darsana-quiz', version: 1, ...quiz }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${quiz.title || 'quiz'}.json`; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  const exportResults = () => {
    const rows = [[t('اسم الطالب','Student'), t('الاختبار','Quiz'), t('المادة','Subject'), t('الدرجة','Score'), t('النسبة %','Percentage'), t('تاريخ التسليم','Submitted')], ...allAttempts.map(a => [a.studentName, a.quizTitle, a.subject, `${a.score}/${a.total}`, String(Math.round(a.score / Math.max(a.total, 1) * 100)), new Date(a.submittedAt).toLocaleString(english ? 'en-US' : 'ar-EG')])];
    const csv = '\uFEFF' + rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'darsana-results.csv'; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  const score = useMemo(() => preview ? preview.questions.reduce((n, q) => n + (answers[q.id] === q.answer ? 1 : 0), 0) : 0, [preview, answers]);
  const beginPreview = (quiz: Quiz) => { setResultsMode(false); setPreview(quiz); setAnswers({}); setStudentName(''); setSubmitted(false); setAttemptError(''); };
  const submitAttempt = async () => {
    if (!preview || submitted || savingAttempt) return;
    if (!studentName.trim()) { setAttemptError(t('اكتب اسم الطالب قبل التسليم.','Enter the student name before submitting.')); return; }
    setSavingAttempt(true); setAttemptError('');
    const result: Attempt = { id: 'attempt:' + makeId(), quizId: preview.id, quizTitle: preview.title, subject: preview.subject, studentName: studentName.trim(), score, total: preview.questions.length, submittedAt: Date.now() };
    try {
      await saveAttempt(result);
      setAttempts(items => [result, ...items]);
      setSubmitted(true);
    } catch (e) { console.error(e); setAttemptError(t('تعذر حفظ المحاولة على هذا الجهاز. حاول مرة أخرى.','Could not save this attempt on this device. Please try again.')); }
    finally { setSavingAttempt(false); }
  };
  const allAttempts = [...attempts, ...remoteAttempts].sort((a, b) => b.submittedAt - a.submittedAt);
  const average = allAttempts.length ? Math.round(allAttempts.reduce((n, a) => n + a.score / Math.max(a.total, 1) * 100, 0) / allAttempts.length) : 0;
  const publish = async (quiz: Quiz) => {
    const existing = publishedCodes[quiz.id];
    if (existing) {
      const shareUrl = window.location.origin + '/quiz/' + existing.share_code;
      try { await navigator.clipboard.writeText(shareUrl); } catch { /* clipboard may be unavailable */ }
      alert(t('رابط الاختبار: ' + shareUrl, 'Quiz link: ' + shareUrl));
      return;
    }
    setPublishingId(quiz.id);
    try {
      const created: PublishedQuiz = await publishQuiz({ title: quiz.title, subject: quiz.subject, questions: quiz.questions.map(q => ({ prompt: q.prompt, options: q.options, answer: q.answer })) }, subscriptionToken);
      const owners = JSON.parse(localStorage.getItem('darsana-owner-tokens') || '{}') as Record<string, string>;
      owners[String(created.id)] = created.manage_token;
      localStorage.setItem('darsana-owner-tokens', JSON.stringify(owners));
      const links = { ...publishedCodes, [quiz.id]: { share_code: created.share_code, server_id: created.id } };
      setPublishedCodes(links);
      localStorage.setItem('darsana-published-quizzes', JSON.stringify(links));
      const shareUrl = window.location.origin + created.share_url_path;
      try { await navigator.clipboard.writeText(shareUrl); } catch { /* clipboard may be unavailable */ }
      alert(t('تم نشر الاختبار! رابط الطلاب:\n' + shareUrl + '\n\nتم حفظ رمز إدارة النتائج على هذا المتصفح. احتفظ بنسخة آمنة منه.', 'Quiz published! Student link:\n' + shareUrl + '\n\nThe teacher token is saved in this browser. Keep a secure backup.'));
    } catch (e) { alert(e instanceof Error ? e.message : t('تعذر نشر الاختبار.','Could not publish quiz.')); }
    finally { setPublishingId(''); }
  };

  return <section className="page-content quiz-page">
    <div className="welcome-row">
      <div><div className="eyebrow"><span className="eyebrow-dot"/>{t('أدوات التقييم','ASSESSMENT TOOLS')}</div><h1>{t('منشئ الاختبارات','Quiz Studio')}</h1><p>{t('أنشئ اختباراتك، جرّبها كطالب، وتابع النتائج المحفوظة على هذا الجهاز.','Create quizzes, take them as a student, and review results saved on this device.')}</p></div>
      <div className="quiz-heading-actions"><button className="outline-btn" onClick={onBack}><ArrowRight size={15}/>{t('رجوع','Back')}</button><button className={resultsMode ? 'outline-btn' : 'outline-btn'} onClick={() => { setEditing(null); setPreview(null); setResultsMode(v => !v); }}><ClipboardList size={15}/>{resultsMode ? t('الاختبارات','Quizzes') : t('النتائج','Results')}</button><button className="primary-btn" onClick={createQuiz}><Plus size={17}/>{t('اختبار جديد','New quiz')}</button></div>
    </div>

    {editing ? <div className="quiz-editor">
      <div className="quiz-editor-head"><div><span className="quiz-kicker">{t('محرر الاختبار','QUIZ EDITOR')}</span><h2>{t('إعداد الاختبار','Set up your quiz')}</h2></div><button className="icon-quiet" onClick={() => setEditing(null)}><X size={18}/></button></div>
      <div className="quiz-meta-grid">
        <label>{t('اسم الاختبار','Quiz title')}<input value={editing.title} onChange={e => setEditing(q => q ? { ...q, title: e.target.value } : q)} placeholder={t('مثال: أساسيات البرمجة','e.g. Programming basics')}/></label>
        <label>{t('المادة (اختياري)','Subject (optional)')}<input value={editing.subject} onChange={e => setEditing(q => q ? { ...q, subject: e.target.value } : q)} placeholder={t('مثال: برمجة','e.g. Programming')}/></label>
      </div>
      <div className="quiz-questions-head"><h3>{t('الأسئلة','Questions')} ({editing.questions.length})</h3><button className="outline-btn" onClick={addQuestion}><Plus size={14}/>{t('إضافة سؤال','Add question')}</button></div>
      {editing.questions.map((q, index) => <article className="quiz-question-editor" key={q.id}>
        <div className="quiz-question-title"><b>{t('السؤال','Question')} {index + 1}</b><button className="icon-quiet danger" disabled={editing.questions.length === 1} onClick={() => deleteQuestion(q.id)} title={t('حذف السؤال','Delete question')}><Trash2 size={15}/></button></div>
        <textarea value={q.prompt} onChange={e => updateQuestion(q.id, { prompt: e.target.value })} placeholder={t('اكتب السؤال هنا...','Write your question...')} rows={2}/>
        <div className="quiz-options-grid">{q.options.map((option, i) => <label className={q.answer === i ? 'quiz-option correct' : 'quiz-option'} key={i}><input type="radio" name={q.id} checked={q.answer === i} onChange={() => updateQuestion(q.id, { answer: i })}/><input value={option} onChange={e => updateQuestion(q.id, { options: q.options.map((v, j) => j === i ? e.target.value : v) })} placeholder={t(`الاختيار ${i + 1}`, `Option ${i + 1}`)}/><span>{q.answer === i ? t('الإجابة الصحيحة','Correct answer') : t('تحديد كإجابة صحيحة','Set as correct')}</span></label>)}</div>
      </article>)}
      <div className="quiz-editor-footer"><span>{t('كل الاختبارات تحفظ على هذا الجهاز فقط.','Quizzes are stored on this device only.')}</span><button className="primary-btn" onClick={() => void save()} disabled={saving}><Save size={16}/>{saving ? t('جاري الحفظ...','Saving...') : t('حفظ الاختبار','Save quiz')}</button></div>
    </div> : preview ? <div className="quiz-preview">
      <div className="quiz-editor-head"><div><span className="quiz-kicker">{t('وضع الطالب','STUDENT MODE')}</span><h2>{preview.title}</h2><p>{preview.subject} · {preview.questions.length} {t('سؤال','questions')}</p></div><button className="outline-btn" onClick={() => setPreview(null)}><X size={15}/>{t('إغلاق','Close')}</button></div>
      {!submitted && <label className="student-name-field">{t('اسم الطالب','Student name')}<input value={studentName} onChange={e => { setStudentName(e.target.value); setAttemptError(''); }} placeholder={t('اكتب اسمك هنا','Enter your name')}/></label>}
      {preview.questions.map((q, i) => <article className="quiz-preview-question" key={q.id}><b>{i + 1}. {q.prompt}</b><div>{q.options.map((option, j) => <label className={submitted && j === q.answer ? 'preview-answer correct' : answers[q.id] === j ? 'preview-answer selected' : 'preview-answer'} key={j}><input type="radio" name={q.id} disabled={submitted} checked={answers[q.id] === j} onChange={() => setAnswers(old => ({ ...old, [q.id]: j }))}/>{option}{submitted && j === q.answer && <Check size={15}/>}</label>)}</div></article>)}
      {attemptError && <p className="quiz-attempt-error" role="alert">{attemptError}</p>}
      {submitted ? <div className="quiz-result"><div><b>{t('تم تسجيل المحاولة','Attempt saved')}</b><p>{studentName} — {t('نتيجتك','Your score')}: {score} / {preview.questions.length} ({Math.round(score / preview.questions.length * 100)}%)</p></div><button className="outline-btn" onClick={() => beginPreview(preview)}>{t('محاولة جديدة','New attempt')}</button></div> : <button className="primary-btn" onClick={() => void submitAttempt()} disabled={savingAttempt}>{savingAttempt ? t('جاري تسجيل النتيجة...','Saving result...') : t('تسليم الاختبار','Submit quiz')}</button>}
    </div> : resultsMode ? <div className="quiz-results-panel">
      <div className="quiz-results-head"><div><span className="quiz-kicker">{t('متابعة الطلاب','STUDENT PERFORMANCE')}</span><h2>{t('نتائج المحاولات','Attempt results')}</h2></div><button className="outline-btn" onClick={exportResults} disabled={!allAttempts.length}><Download size={15}/>{t('تصدير CSV','Export CSV')}</button></div>
      <div className="quiz-stats"><div><Users/><b>{allAttempts.length}</b><span>{t('إجمالي المحاولات','Total attempts')}</span></div><div><Trophy/><b>{average}%</b><span>{t('متوسط الدرجات','Average score')}</span></div></div>
      {remoteLoading && <p>{t('جاري تحميل نتائج الاختبارات المنشورة...','Loading published quiz results...')}</p>}{remoteError && <p className="quiz-attempt-error">{remoteError}</p>}{allAttempts.length ? <div className="quiz-results-list">{allAttempts.map(a => <article className="quiz-result-row" key={a.id}><div className="quiz-result-avatar">{a.studentName.trim().slice(0,1).toUpperCase()}</div><div className="quiz-result-student"><b>{a.studentName}</b><span>{a.quizTitle}{a.subject ? ' · ' + a.subject : ''}</span><small>{new Date(a.submittedAt).toLocaleString(english ? 'en-US' : 'ar-EG')}</small></div><div className="quiz-result-grade"><b>{a.score}/{a.total}</b><span>{Math.round(a.score / Math.max(a.total, 1) * 100)}%</span></div></article>)}</div> : <div className="empty-state"><div className="empty-illustration"><ClipboardList size={27}/></div><b>{t('لا توجد نتائج حتى الآن','No results yet')}</b><p>{t('عندما يحل طالب اختبارًا من هذا الجهاز، ستظهر محاولته هنا.','When a student completes a quiz on this device, their attempt will appear here.')}</p></div>}
    </div> : <>
      <div className="quiz-stats"><div><FileQuestion/><b>{quizzes.length}</b><span>{t('اختبار محفوظ','Saved quizzes')}</span></div><div><CircleHelp/><b>{quizzes.reduce((n, q) => n + q.questions.length, 0)}</b><span>{t('سؤال','Questions')}</span></div></div>
      {loading ? <div className="empty-state">{t('جاري تحميل الاختبارات...','Loading quizzes...')}</div> : error ? <div className="empty-state"><b>{error}</b><button className="outline-btn" onClick={() => void refresh()}>{t('إعادة المحاولة','Retry')}</button></div> : quizzes.length === 0 ? <div className="empty-state"><div className="empty-illustration"><FileQuestion size={27}/></div><b>{t('لسه معندكش اختبارات','No quizzes yet')}</b><p>{t('أنشئ أول اختبار وأضف أسئلتك وحدد الإجابات الصحيحة.','Create your first quiz, add questions, and set the correct answers.')}</p><button className="primary-btn" onClick={createQuiz}><Plus size={16}/>{t('إنشاء أول اختبار','Create first quiz')}</button></div> : <div className="quiz-list">{quizzes.map(quiz => <article className="quiz-card" key={quiz.id}><div className="quiz-card-icon"><FileQuestion size={20}/></div><div className="quiz-card-copy"><b>{quiz.title}</b><span>{quiz.subject || t('بدون مادة محددة','No subject')} · {quiz.questions.length} {t('سؤال','questions')}</span><small>{new Date(quiz.updatedAt).toLocaleString(english ? 'en-US' : 'ar-EG')}</small></div><div className="quiz-card-actions"><button onClick={() => beginPreview(quiz)} title={t('فتح وضع الطالب','Open student mode')}><Eye size={16}/></button><button onClick={() => void publish(quiz)} disabled={publishingId === quiz.id} title={t('نشر ومشاركة رابط','Publish and share')}><span>{publishingId === quiz.id ? '…' : publishedCodes[quiz.id] ? '↗' : '🌐'}</span></button><button onClick={() => { setResultsMode(true); setEditing(null); setPreview(null); }} title={t('عرض النتائج','View results')}><ClipboardList size={16}/></button><button onClick={() => setEditing(quiz)} title={t('تعديل','Edit')}><PencilIcon/></button><button onClick={() => exportQuiz(quiz)} title={t('تصدير JSON','Export JSON')}><Download size={16}/></button><button className="danger" onClick={() => void remove(quiz)} title={t('حذف','Delete')}><Trash2 size={16}/></button></div></article>)}</div>}
    </>}
    <div className="local-privacy-note">{t('الاختبارات المحلية محفوظة على جهازك. الاختبارات المنشورة ونتائج الطلاب محفوظة على الخادم.','Quizzes and attempts are stored locally in this browser. Sharing links and collecting answers from other devices requires a backend in a later phase.')}</div>
  </section>;
}

function PencilIcon() { return <span className="quiz-pencil">✎</span>; }
