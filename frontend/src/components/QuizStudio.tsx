import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, CircleHelp, Download, Eye, FileQuestion, Plus, Save, Trash2, X } from 'lucide-react';

type Question = { id: string; prompt: string; options: string[]; answer: number };
type Quiz = { id: string; title: string; subject: string; questions: Question[]; updatedAt: number };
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
async function removeQuiz(id: string) {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not delete quiz'));
  });
}

export default function QuizStudio({ english, onBack }: { english: boolean; onBack: () => void }) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Quiz | null>(null);
  const [preview, setPreview] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try { setQuizzes(await listQuizzes()); setError(''); }
    catch (e) { console.error(e); setError(t('تعذر فتح التخزين المحلي.', 'Could not access local storage.')); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);

  const createQuiz = () => setEditing({ id: makeId(), title: '', subject: '', questions: [{ id: makeId(), prompt: '', options: ['', '', '', ''], answer: 0 }], updatedAt: Date.now() });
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
  const score = useMemo(() => preview ? preview.questions.reduce((n, q) => n + (answers[q.id] === q.answer ? 1 : 0), 0) : 0, [preview, answers]);
  const beginPreview = (quiz: Quiz) => { setPreview(quiz); setAnswers({}); setSubmitted(false); };

  return <section className="page-content quiz-page">
    <div className="welcome-row">
      <div><div className="eyebrow"><span className="eyebrow-dot"/>{t('أدوات التقييم','ASSESSMENT TOOLS')}</div><h1>{t('منشئ الاختبارات','Quiz Studio')}</h1><p>{t('أنشئ اختبارات اختيار من متعدد وجرّبها قبل مشاركتها مع طلابك.','Build multiple-choice quizzes and preview them before sharing with students.')}</p></div>
      <div className="quiz-heading-actions"><button className="outline-btn" onClick={onBack}><ArrowRight size={15}/>{t('رجوع','Back')}</button><button className="primary-btn" onClick={createQuiz}><Plus size={17}/>{t('اختبار جديد','New quiz')}</button></div>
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
      <div className="quiz-editor-head"><div><span className="quiz-kicker">{t('معاينة الاختبار','QUIZ PREVIEW')}</span><h2>{preview.title}</h2><p>{preview.subject}</p></div><button className="outline-btn" onClick={() => setPreview(null)}><X size={15}/>{t('إغلاق','Close')}</button></div>
      {preview.questions.map((q, i) => <article className="quiz-preview-question" key={q.id}><b>{i + 1}. {q.prompt}</b><div>{q.options.map((option, j) => <label className={submitted && j === q.answer ? 'preview-answer correct' : answers[q.id] === j ? 'preview-answer selected' : 'preview-answer'} key={j}><input type="radio" name={q.id} disabled={submitted} checked={answers[q.id] === j} onChange={() => setAnswers(old => ({ ...old, [q.id]: j }))}/>{option}{submitted && j === q.answer && <Check size={15}/>}</label>)}</div></article>)}
      {submitted ? <div className="quiz-result"><b>{t('نتيجتك','Your score')}: {score} / {preview.questions.length}</b><button className="outline-btn" onClick={() => beginPreview(preview)}>{t('إعادة المحاولة','Try again')}</button></div> : <button className="primary-btn" onClick={() => setSubmitted(true)}>{t('إنهاء وحساب النتيجة','Submit and score')}</button>}
    </div> : <>
      <div className="quiz-stats"><div><FileQuestion/><b>{quizzes.length}</b><span>{t('اختبار محفوظ','Saved quizzes')}</span></div><div><CircleHelp/><b>{quizzes.reduce((n, q) => n + q.questions.length, 0)}</b><span>{t('سؤال','Questions')}</span></div></div>
      {loading ? <div className="empty-state">{t('جاري تحميل الاختبارات...','Loading quizzes...')}</div> : error ? <div className="empty-state"><b>{error}</b><button className="outline-btn" onClick={() => void refresh()}>{t('إعادة المحاولة','Retry')}</button></div> : quizzes.length === 0 ? <div className="empty-state"><div className="empty-illustration"><FileQuestion size={27}/></div><b>{t('لسه معندكش اختبارات','No quizzes yet')}</b><p>{t('أنشئ أول اختبار وأضف أسئلتك وحدد الإجابات الصحيحة.','Create your first quiz, add questions, and set the correct answers.')}</p><button className="primary-btn" onClick={createQuiz}><Plus size={16}/>{t('إنشاء أول اختبار','Create first quiz')}</button></div> : <div className="quiz-list">{quizzes.map(quiz => <article className="quiz-card" key={quiz.id}><div className="quiz-card-icon"><FileQuestion size={20}/></div><div className="quiz-card-copy"><b>{quiz.title}</b><span>{quiz.subject || t('بدون مادة محددة','No subject')} · {quiz.questions.length} {t('سؤال','questions')}</span><small>{new Date(quiz.updatedAt).toLocaleString(english ? 'en-US' : 'ar-EG')}</small></div><div className="quiz-card-actions"><button onClick={() => beginPreview(quiz)} title={t('معاينة','Preview')}><Eye size={16}/></button><button onClick={() => setEditing(quiz)} title={t('تعديل','Edit')}><PencilIcon/></button><button onClick={() => exportQuiz(quiz)} title={t('تصدير JSON','Export JSON')}><Download size={16}/></button><button className="danger" onClick={() => void remove(quiz)} title={t('حذف','Delete')}><Trash2 size={16}/></button></div></article>)}</div>}
    </>}
    <div className="local-privacy-note">{t('الاختبارات محفوظة محليًا داخل متصفحك. مشاركة الاختبارات عبر رابط أو جمع إجابات الطلاب تحتاج مرحلة خادم لاحقة.','Quizzes are stored locally in this browser. Sharing links or collecting student responses requires a future backend phase.')}</div>
  </section>;
}

function PencilIcon() { return <span className="quiz-pencil">✎</span>; }
