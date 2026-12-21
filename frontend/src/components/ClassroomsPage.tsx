import { useEffect, useState } from 'react';
import { Copy, Users, Plus, RefreshCw, School } from 'lucide-react';
import { assignQuizToClass, createTeacherClass, getClassStudents, getTeacherClasses, type TeacherClass, type ClassStudent } from '../subscriptionApi';

export default function ClassroomsPage({ token, english }: { token: string; english: boolean }) {
  const t = (ar: string, en: string) => english ? en : ar;
  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [students, setStudents] = useState<ClassStudent[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [quizCodes, setQuizCodes] = useState<Record<number, string>>({});
  const [assigning, setAssigning] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [quizClassId, setQuizClassId] = useState<number | null>(null);
  const [classQuizzes, setClassQuizzes] = useState<AssignedQuiz[]>([]);
  const [resultQuiz, setResultQuiz] = useState<AssignedQuiz | null>(null);
  const [quizResults, setQuizResults] = useState<ClassQuizAttempt[]>([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const refresh = async () => { setLoading(true); try { setClasses(await getTeacherClasses(token)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل الفصول','Could not load classes')); } finally { setLoading(false); } };
  useEffect(() => { void refresh(); }, [token]);
  const create = async () => { if (name.trim().length < 2) return; try { await createTeacherClass(token, name.trim()); setName(''); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إنشاء الفصل','Could not create class')); } };
  const open = async (id: number) => { setSelected(id); try { setStudents(await getClassStudents(token, id)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل الطلاب','Could not load students')); } };
  const copy = (code: string) => { void navigator.clipboard?.writeText(code); };
  const openClassQuizzes = async (classId: number) => { setQuizClassId(classId); setResultQuiz(null); setError(''); try { setClassQuizzes(await getClassAssignedQuizzes(token, classId)); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل اختبارات الفصل','Could not load class quizzes')); } };
  const openResults = async (quiz: AssignedQuiz) => { setResultQuiz(quiz); setResultsLoading(true); setError(''); try { setQuizResults(await getClassQuizResults(token, quiz.class_id, quiz.id)); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل النتائج','Could not load results')); } finally { setResultsLoading(false); } };
  const assign = async (classId: number) => { const code = (quizCodes[classId] || '').trim(); if (!code || assigning !== null) return; setAssigning(classId); setError(''); setNotice(''); try { const result = await assignQuizToClass(token, classId, code); setNotice(result.status === 'already_assigned' ? t('الاختبار مضاف للفصل بالفعل.','Quiz is already assigned to this class.') : t('تم إضافة الاختبار للفصل بنجاح.','Quiz assigned to the class.')); setQuizCodes(items => ({...items, [classId]: ''})); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إضافة الاختبار.','Could not assign quiz.')); } finally { setAssigning(null); } };
  return <section className="page-content">
    <div className="welcome-row"><div><div className="eyebrow">DARSANA / CLASSROOMS</div><h1>{t('فصولي الدراسية','My classrooms')}</h1><p>{t('أنشئ فصلًا وشارك كود الانضمام مع طلابك.','Create a class and share its join code with your students.')}</p></div></div>
    <div className="class-create-card"><label>{t('اسم الفصل','Class name')}<input value={name} onChange={e=>setName(e.target.value)} maxLength={120} placeholder={t('مثال: رياضيات الصف الثالث','e.g. Grade 3 Mathematics')}/></label><button className="primary-btn" disabled={name.trim().length<2} onClick={()=>void create()}><Plus size={16}/>{t('إنشاء فصل','Create class')}</button></div>
    {error && <p role="alert" className="class-error">{error}</p>}{notice && <p role="status" className="class-success">{notice}</p>}
    {loading ? <div className="empty-state"><RefreshCw className="spin"/>{t('جاري تحميل الفصول...','Loading classes...')}</div> : classes.length===0 ? <div className="empty-state"><School size={28}/><b>{t('لسه ما أنشأتش فصول','No classrooms yet')}</b><p>{t('أنشئ أول فصل وشارك الكود مع طلابك.','Create your first classroom and share its code.')}</p></div> : <div className="class-grid">{classes.map(cls=><article className="class-card" key={cls.id}><div className="class-card-icon"><School size={22}/></div><h3>{cls.name}</h3><p><Users size={15}/>{cls.student_count} {t('طالب','students')}</p><div className="class-code-row"><span>{cls.join_code}</span><button onClick={()=>copy(cls.join_code)} aria-label={t('نسخ الكود','Copy code')}><Copy size={15}/></button></div><label className="class-assign-quiz">{t('كود الاختبار المنشور','Published quiz code')}<input value={quizCodes[cls.id] || ''} onChange={e=>setQuizCodes(items=>({...items,[cls.id]:e.target.value.toUpperCase()}))} placeholder={t('أدخل كود الاختبار','Enter quiz code')} maxLength={32}/></label><button className="outline-btn" disabled={!(quizCodes[cls.id] || '').trim() || assigning!==null} onClick={()=>void assign(cls.id)}>{assigning===cls.id?t('جاري الإضافة...','Assigning...'):t('إضافة الاختبار للفصل','Assign quiz to class')}</button><button className="outline-btn" onClick={()=>void open(cls.id)}>{t('عرض الطلاب','View students')}</button><button className="outline-btn" onClick={()=>void openClassQuizzes(cls.id)}>{t('اختبارات الفصل ونتائجها','Class quizzes & results')}</button></article>)}</div>}
    {selected!==null && <div className="class-students-panel"><div className="class-panel-heading"><h2>{t('طلاب الفصل','Class students')}</h2><button className="outline-btn" onClick={()=>setSelected(null)}>{t('إغلاق','Close')}</button></div>{students.length===0?<p>{t('لم ينضم أي طالب لهذا الفصل بعد.','No students have joined this class yet.')}</p>:students.map(student=><div className="class-student-row" key={student.id}><b>{student.full_name}</b><small>{student.email}</small></div>)}</div>}
  </section>;
}
