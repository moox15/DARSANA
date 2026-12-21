import { useEffect, useState } from 'react';
import { BarChart3, BookOpen, ClipboardList, RefreshCw, School, Users } from 'lucide-react';
import { getTeacherOverview, type TeacherOverview } from '../subscriptionApi';

type Props = { token: string; english: boolean; onOpenClasses: () => void };

export default function TeacherOverviewPage({ token, english, onOpenClasses }: Props) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [data, setData] = useState<TeacherOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = async () => {
    setLoading(true);
    setError('');
    try { setData(await getTeacherOverview(token)); }
    catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل لوحة الإحصائيات.','Could not load dashboard analytics.')); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [token]);

  const metrics = data ? [
    { label: t('الفصول الدراسية','Classrooms'), value: data.total_classes, icon: School },
    { label: t('الطلاب','Students'), value: data.total_students, icon: Users },
    { label: t('الاختبارات','Quizzes'), value: data.total_quizzes, icon: BookOpen },
    { label: t('اختبارات موزعة','Assigned quizzes'), value: data.assigned_quizzes, icon: ClipboardList },
    { label: t('كل المحاولات','All attempts'), value: data.total_attempts, icon: BarChart3 },
    { label: t('متوسط أفضل النتائج','Average best score'), value: data.average_best_percentage + '%', icon: BarChart3 },
  ] : [];

  return <section className="page-content" style={{ paddingTop: 8 }}>
    <div className="section-heading">
      <div><h3>{t('نظرة عامة على التدريس','Teaching overview')}</h3><p>{t('ملخص نشاط الفصول والاختبارات ونتائج الطلاب.','A summary of your classrooms, quizzes, and student results.')}</p></div>
      <button className="outline-btn" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''}/>{t('تحديث','Refresh')}</button>
    </div>
    {error && <p role="alert" className="class-error">{error}</p>}
    {loading && !data ? <div className="empty-state"><RefreshCw className="spin"/>{t('جاري تحميل الإحصائيات...','Loading analytics...')}</div> : data && <>
      <div className="quick-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        {metrics.map(item => { const Icon = item.icon; return <article className="quick-card" key={item.label} style={{ cursor: 'default', textAlign: 'start' }}><div className="quick-ic"><Icon size={20}/></div><small>{item.label}</small><h2 style={{ margin: '10px 0 0', fontSize: 28 }}>{item.value}</h2></article>; })}
      </div>
      <div className="section-heading" style={{ marginTop: 28 }}><div><h3>{t('ملخص الفصول','Classroom summary')}</h3><p>{t('عدد الطلاب والاختبارات الموزعة في كل فصل.','Students and assigned quizzes in each classroom.')}</p></div><button className="outline-btn" onClick={onOpenClasses}>{t('إدارة الفصول','Manage classrooms')}</button></div>
      {data.classes.length === 0 ? <div className="empty-state"><School size={26}/><b>{t('لسه ما أنشأتش فصول','No classrooms yet')}</b><button className="primary-btn" onClick={onOpenClasses}>{t('إنشاء أول فصل','Create your first class')}</button></div> : <div className="class-grid">{data.classes.map(item => <article className="class-card" key={item.id}><div className="class-card-icon"><School size={21}/></div><h3>{item.name}</h3><p><Users size={15}/> {item.student_count} {t('طالب','students')}</p><p><ClipboardList size={15}/> {item.assigned_quiz_count} {t('اختبار موزع','assigned quizzes')}</p></article>)}</div>}
      <div className="section-heading" style={{ marginTop: 28 }}><div><h3>{t('أحدث المحاولات','Recent submissions')}</h3><p>{t('آخر إجابات تم إرسالها على اختباراتك.','The latest submissions on your quizzes.')}</p></div></div>
      {data.recent_attempts.length === 0 ? <div className="empty-state">{t('لا توجد محاولات حتى الآن.','No submissions yet.')}</div> : <div className="class-students-panel">{data.recent_attempts.map(row => <div className="class-student-row" key={row.id}><b>{row.student_name}</b><small>{row.quiz_title} · {row.score}/{row.total} · {row.percentage}% · {new Date(row.submitted_at).toLocaleString(english ? 'en-US' : 'ar-EG')}</small></div>)}</div>}
    </>}
  </section>;
}
