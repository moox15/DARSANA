import { useEffect, useState } from 'react';
import { Copy, Users, Plus, RefreshCw, School } from 'lucide-react';
import { assignQuizToClass, createTeacherClass, getClassStudents, getTeacherClasses, getClassAssignedQuizzes, getClassQuizResults, getClassQuizSummary, getClassStudentPerformance, type StudentPerformance, type TeacherClass, type ClassStudent, type AssignedQuiz, type ClassQuizAttempt, type ClassQuizSummary } from '../subscriptionApi';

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
  const [quizSummary, setQuizSummary] = useState<ClassQuizSummary | null>(null);
  const [performance, setPerformance] = useState<StudentPerformance | null>(null);
  const [performanceLoading, setPerformanceLoading] = useState(false);
  const refresh = async () => { setLoading(true); try { setClasses(await getTeacherClasses(token)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل الفصول','Could not load classes')); } finally { setLoading(false); } };
  useEffect(() => { void refresh(); }, [token]);
  const create = async () => { if (name.trim().length < 2) return; try { await createTeacherClass(token, name.trim()); setName(''); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إنشاء الفصل','Could not create class')); } };
  const open = async (id: number) => { setSelected(id); try { setStudents(await getClassStudents(token, id)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل الطلاب','Could not load students')); } };
  const copy = (code: string) => { void navigator.clipboard?.writeText(code); };
  const openPerformance = async (classId: number, studentId: number) => {
    setPerformance(null); setPerformanceLoading(true); setError('');
    try { setPerformance(await getClassStudentPerformance(token, classId, studentId)); }
    catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل أداء الطالب','Could not load student performance')); }
    finally { setPerformanceLoading(false); }
  };
  const openClassQuizzes = async (classId: number) => { setQuizClassId(classId); setResultQuiz(null); setError(''); try { setClassQuizzes(await getClassAssignedQuizzes(token, classId)); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل اختبارات الفصل','Could not load class quizzes')); } };
  const openResults = async (quiz: AssignedQuiz) => { setResultQuiz(quiz); setResultsLoading(true); setQuizSummary(null); setError(''); try { const [attempts, summary] = await Promise.all([getClassQuizResults(token, quiz.class_id, quiz.id), getClassQuizSummary(token, quiz.class_id, quiz.id)]); setQuizResults(attempts); setQuizSummary(summary); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر تحميل النتائج','Could not load results')); } finally { setResultsLoading(false); } };
  const exportResults = () => {
    if (!resultQuiz || !quizSummary) return;
    const safe = (value: string | number) => {
      const raw = String(value);
      const protectedValue = ['=', '+', '-', '@'].includes(raw[0]) ? "'" + raw : raw;
      return '"' + protectedValue.replace(/"/g, '""') + '"';
    };
    const rows: (string | number)[][] = [[t('اسم الطالب','Student'), t('الحالة','Status'), t('الدرجة','Score'), t('النهاية','Total'), t('النسبة','Percentage'), t('تاريخ التسليم','Submitted at')]];
    for (const row of quizResults) rows.push([row.student_name, t('تم التسليم','Submitted'), row.score, row.total, row.percentage + '%', new Date(row.submitted_at).toLocaleString(english ? 'en-US' : 'ar-EG')]);
    for (const student of quizSummary.pending_students) rows.push([student.full_name, t('لم يسلم','Not submitted'), '', '', '', '']);
    const csv = '\uFEFF' + rows.map(row => row.map(value => safe(value)).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'DARSANA-' + resultQuiz.share_code + '-results.csv';
    link.click();
    URL.revokeObjectURL(url);
  };
  const assign = async (classId: number) => { const code = (quizCodes[classId] || '').trim(); if (!code || assigning !== null) return; setAssigning(classId); setError(''); setNotice(''); try { const result = await assignQuizToClass(token, classId, code); setNotice(result.status === 'already_assigned' ? t('الاختبار مضاف للفصل بالفعل.','Quiz is already assigned to this class.') : t('تم إضافة الاختبار للفصل بنجاح.','Quiz assigned to the class.')); setQuizCodes(items => ({...items, [classId]: ''})); } catch (e) { setError(e instanceof Error ? e.message : t('تعذر إضافة الاختبار.','Could not assign quiz.')); } finally { setAssigning(null); } };
  return <section className="page-content">
    <div className="welcome-row"><div><div className="eyebrow">DARSANA / CLASSROOMS</div><h1>{t('فصولي الدراسية','My classrooms')}</h1><p>{t('أنشئ فصلًا وشارك كود الانضمام مع طلابك.','Create a class and share its join code with your students.')}</p></div></div>
    <div className="class-create-card"><label>{t('اسم الفصل','Class name')}<input value={name} onChange={e=>setName(e.target.value)} maxLength={120} placeholder={t('مثال: رياضيات الصف الثالث','e.g. Grade 3 Mathematics')}/></label><button className="primary-btn" disabled={name.trim().length<2} onClick={()=>void create()}><Plus size={16}/>{t('إنشاء فصل','Create class')}</button></div>
    {error && <p role="alert" className="class-error">{error}</p>}{notice && <p role="status" className="class-success">{notice}</p>}
    {loading ? <div className="empty-state"><RefreshCw className="spin"/>{t('جاري تحميل الفصول...','Loading classes...')}</div> : classes.length===0 ? <div className="empty-state"><School size={28}/><b>{t('لسه ما أنشأتش فصول','No classrooms yet')}</b><p>{t('أنشئ أول فصل وشارك الكود مع طلابك.','Create your first classroom and share its code.')}</p></div> : <div className="class-grid">{classes.map(cls=><article className="class-card" key={cls.id}><div className="class-card-icon"><School size={22}/></div><h3>{cls.name}</h3><p><Users size={15}/>{cls.student_count} {t('طالب','students')}</p><div className="class-code-row"><span>{cls.join_code}</span><button onClick={()=>copy(cls.join_code)} aria-label={t('نسخ الكود','Copy code')}><Copy size={15}/></button></div><label className="class-assign-quiz">{t('كود الاختبار المنشور','Published quiz code')}<input value={quizCodes[cls.id] || ''} onChange={e=>setQuizCodes(items=>({...items,[cls.id]:e.target.value.toUpperCase()}))} placeholder={t('أدخل كود الاختبار','Enter quiz code')} maxLength={32}/></label><button className="outline-btn" disabled={!(quizCodes[cls.id] || '').trim() || assigning!==null} onClick={()=>void assign(cls.id)}>{assigning===cls.id?t('جاري الإضافة...','Assigning...'):t('إضافة الاختبار للفصل','Assign quiz to class')}</button><button className="outline-btn" onClick={()=>void open(cls.id)}>{t('عرض الطلاب','View students')}</button><button className="outline-btn" onClick={()=>void openClassQuizzes(cls.id)}>{t('اختبارات الفصل ونتائجها','Class quizzes & results')}</button></article>)}</div>}
    {selected!==null && <div className="class-students-panel"><div className="class-panel-heading"><h2>{t('طلاب الفصل','Class students')}</h2><button className="outline-btn" onClick={()=>setSelected(null)}>{t('إغلاق','Close')}</button></div>{students.length===0?<p>{t('لم ينضم أي طالب لهذا الفصل بعد.','No students have joined this class yet.')}</p>:students.map(student=><div className="class-student-row" key={student.id}><b>{student.full_name}</b><small>{student.email}</small><button className="outline-btn" onClick={()=>void openPerformance(selected,student.id)}>{t('متابعة الأداء','View performance')}</button></div>)}</div>}
    {performanceLoading && <div className="class-students-panel"><p>{t('جاري تحميل أداء الطالب...','Loading student performance...')}</p></div>}
    {performance && <div className="class-students-panel">
      <div className="class-panel-heading"><div><h2>{t('أداء الطالب: ','Student performance: ')}{performance.student_name}</h2><small>{performance.class_name}</small></div><button className="outline-btn" onClick={()=>setPerformance(null)}>{t('إغلاق','Close')}</button></div>
      <div className="class-grid">
        <article className="class-card"><b>{t('عدد المحاولات','Attempts')}</b><h3>{performance.attempts_count}</h3></article>
        <article className="class-card"><b>{t('متوسط الدرجات','Average score')}</b><h3>{performance.average_percentage}%</h3></article>
        <article className="class-card"><b>{t('أفضل نتيجة','Best score')}</b><h3>{performance.best_percentage}%</h3></article>
      </div>
      <h3>{t('تطور النتائج في الاختبارات المسندة','Progress across assigned quizzes')}</h3>
      {performance.attempts.length===0 ? <p>{t('لا توجد محاولات مسجلة لهذا الطالب في اختبارات هذا الفصل بعد.','No submissions from this student for this class yet.')}</p> :
        <div className="class-result-list">{performance.attempts.map((attempt,index)=><div className="class-student-row" key={attempt.id}>
          <div style={{flex:1,minWidth:0}}><b>{attempt.quiz_title}</b><small>{attempt.subject || t('اختبار','Quiz')} · {new Date(attempt.submitted_at).toLocaleDateString(english?'en-US':'ar-EG')}</small><div style={{height:7,background:'#e9efeb',borderRadius:20,overflow:'hidden',marginTop:8}}><div style={{height:'100%',width:attempt.percentage+'%',background:attempt.percentage>=70?'#2f8666':attempt.percentage>=50?'#c28a3e':'#c45e5e',borderRadius:20}}/></div></div>
          <strong>{attempt.percentage}%</strong>
        </div>)}</div>}
    </div>
    {quizClassId!==null && <div className="class-students-panel"><div className="class-panel-heading"><h2>{t('اختبارات الفصل','Class quizzes')}</h2><button className="outline-btn" onClick={()=>{setQuizClassId(null);setResultQuiz(null)}}>{t('إغلاق','Close')}</button></div>{classQuizzes.length===0?<p>{t('لم تتم إضافة اختبارات لهذا الفصل بعد.','No quizzes assigned to this class yet.')}</p>:classQuizzes.map(quiz=><div className="class-student-row" key={quiz.id}><b>{quiz.title}</b><small>{quiz.subject || t('اختبار','Quiz')} · {quiz.share_code}</small><button className="outline-btn" onClick={()=>void openResults(quiz)}>{t('عرض النتائج','View results')}</button></div>)}</div>}
    {resultQuiz && <div className="class-students-panel"><div className="class-panel-heading"><h2>{t('نتائج: ','Results: ')}{resultQuiz.title}</h2><div><button className="outline-btn" disabled={!quizSummary || resultsLoading} onClick={exportResults}>{t('تصدير CSV لبرنامج Excel','Export CSV for Excel')}</button><button className="outline-btn" onClick={()=>{setResultQuiz(null);setQuizSummary(null)}}>{t('رجوع','Back')}</button></div></div>{resultsLoading?<p>{t('جاري تحميل النتائج...','Loading results...')}</p>:quizSummary && <><div className="class-grid"><article className="class-card"><b>{t('عدد الطلاب','Students')}</b><h3>{quizSummary.class_student_count}</h3></article><article className="class-card"><b>{t('سلّموا الاختبار','Submitted')}</b><h3>{quizSummary.submitted_student_count}</h3></article><article className="class-card"><b>{t('لم يسلّموا','Not submitted')}</b><h3>{quizSummary.pending_student_count}</h3></article><article className="class-card"><b>{t('متوسط أفضل نتيجة','Average best score')}</b><h3>{quizSummary.average_percentage}%</h3></article></div><h3>{t('نتائج المحاولات','Submission history')}</h3>{quizResults.length===0?<p>{t('لا توجد محاولات مسجلة من طلاب هذا الفصل حتى الآن.','No submissions from this class yet.')}</p>:<div className="class-result-list">{quizResults.map(row=><div className="class-student-row" key={row.id}><b>{row.student_name}</b><small>{row.score}/{row.total} · {row.percentage}% · {new Date(row.submitted_at).toLocaleString(english?'en-US':'ar-EG')}</small></div>)}</div>}<h3>{t('طلاب لم يسلّموا الاختبار','Students who have not submitted')}</h3>{quizSummary.pending_students.length===0?<p>{t('كل طلاب الفصل سلّموا الاختبار.','Every student in this class has submitted.')}</p>:quizSummary.pending_students.map(student=><div className="class-student-row" key={student.id}><b>{student.full_name}</b><small>{student.email}</small></div>)}</>}</div>}
  </section>;
}
