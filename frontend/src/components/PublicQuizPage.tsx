import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, LoaderCircle } from 'lucide-react';
import { getPublicQuiz, submitPublicAttempt, type PublicQuiz } from '../quizApi';
export default function PublicQuizPage({ shareCode, initialStudentName = '', studentToken = '' }: { shareCode: string; initialStudentName?: string; studentToken?: string }) {
  const [quiz, setQuiz] = useState<PublicQuiz | null>(null);
  const [name, setName] = useState(initialStudentName);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<{ score: number; total: number; percentage: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { let active = true; getPublicQuiz(shareCode).then(data => { if (active) setQuiz(data); }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'تعذر تحميل الاختبار.'); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [shareCode]);
  const submit = async () => {
    if (!quiz || !name.trim() || sending || result) return;
    setSending(true); setError('');
    try { setResult(await submitPublicAttempt(shareCode, name.trim(), answers, studentToken || undefined)); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تسليم الإجابات.'); }
    finally { setSending(false); }
  };
  return <main className="public-quiz-shell" dir="rtl">
    <header className="public-quiz-brand"><span>د</span><b>DARSANA</b><small>اختبار إلكتروني</small></header>
    {loading ? <div className="public-quiz-panel"><LoaderCircle className="spin"/><p>جاري تحميل الاختبار...</p></div>
    : error && !quiz ? <div className="public-quiz-panel"><h1>تعذر فتح الاختبار</h1><p>{error}</p></div>
    : quiz ? <section className="public-quiz-panel">
      <div className="public-quiz-kicker">اختبار من درسنا</div><h1>{quiz.title}</h1><p className="public-quiz-subtitle">{quiz.subject || 'اختبار تعليمي'} · {quiz.questions.length} سؤال</p>
      {!result ? <>
        <label className="public-student-name">اسم الطالب<input value={name} onChange={e => setName(e.target.value)} placeholder="اكتب اسمك بالكامل" maxLength={120}/></label>
        {quiz.questions.map((q, index) => <article className="public-question" key={q.id}><h3>{index + 1}. {q.prompt}</h3><div className="public-options">{q.options.map((option, choice) => <label key={choice} className={answers[q.id] === choice ? 'chosen' : ''}><input type="radio" name={String(q.id)} checked={answers[q.id] === choice} onChange={() => setAnswers(old => ({ ...old, [q.id]: choice }))}/>{option}</label>)}</div></article>)}
        {error && <p className="public-quiz-error">{error}</p>}
        <button className="primary-btn public-submit" disabled={!name.trim() || sending} onClick={() => void submit()}>{sending ? 'جاري التسليم...' : 'تسليم الإجابات'} <ArrowRight size={16}/></button>
      </> : <div className="public-quiz-result"><CheckCircle2 size={42}/><h2>تم تسجيل إجابتك بنجاح</h2><b>{result.score} / {result.total}</b><p>نسبتك: {result.percentage}%</p><small>تقدر ترجع لواجهة الطالب دلوقتي.</small>{studentToken && <button className="primary-btn public-submit" onClick={() => window.location.assign('/')}>العودة لواجهة الطالب</button>}</div>}
      <footer className="public-quiz-footer">تم إنشاء الاختبار باستخدام DARSANA</footer>
    </section> : null}
  </main>;
}
