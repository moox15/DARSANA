import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Send, RefreshCw, Plus, ArrowRight, CheckCircle2, Paperclip, Search, Star, AlertCircle } from 'lucide-react';
import {
  getSupportConversations, createSupportConversation, getSupportMessages, sendSupportMessage,
  getAdminSupportConversations, getAdminSupportMessages, sendAdminSupportMessage, setAdminSupportStatus,
  setAdminSupportPriority, getAdminSupportNote, saveAdminSupportNote, getAdminSupportStats,
  rateSupportConversation, getTeacherSupportUnread,
  type SupportConversation, type SupportMessage, type SupportAttachment, type SupportStats,
} from '../subscriptionApi';

type Props = { mode: 'teacher' | 'admin'; token: string };
const panel: React.CSSProperties = { background: '#fff', border: '1px solid #e7eaf0', borderRadius: 16, padding: 18 };
const btn: React.CSSProperties = { border: 0, borderRadius: 10, padding: '10px 14px', background: '#244c82', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700 };
const muted: React.CSSProperties = { color: '#6b7280', fontSize: 13 };
const toAttachment = (file: File): Promise<SupportAttachment> => new Promise((resolve, reject) => {
  if (file.size > 2.5 * 1024 * 1024) return reject(new Error('الحد الأقصى للمرفق 2.5MB'));
  if (!['image/png','image/jpeg','image/webp','application/pdf'].includes(file.type)) return reject(new Error('المسموح صور PNG/JPG/WEBP أو PDF فقط'));
  const reader = new FileReader();
  reader.onload = () => resolve({ attachment_data: String(reader.result), attachment_name: file.name, attachment_type: file.type });
  reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
  reader.readAsDataURL(file);
});

export default function SupportCenter({ mode, token }: Props) {
  const admin = mode === 'admin';
  const [rows, setRows] = useState<SupportConversation[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [subject, setSubject] = useState('');
  const [draft, setDraft] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [attachment, setAttachment] = useState<SupportAttachment | undefined>();
  const [newAttachment, setNewAttachment] = useState<SupportAttachment | undefined>();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [stats, setStats] = useState<SupportStats | null>(null);
  const [note, setNote] = useState('');
  const [rating, setRating] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [unread, setUnread] = useState(0);

  const refreshRows = useCallback(async () => {
    try {
      setRows(admin
        ? await getAdminSupportConversations(token, { q: query, status: statusFilter, priority: priorityFilter })
        : await getSupportConversations(token));
      if (admin) setStats(await getAdminSupportStats(token));
      else setUnread((await getTeacherSupportUnread(token)).unread_count);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل المحادثات'); }
  }, [admin, token, query, statusFilter, priorityFilter]);

  const refreshMessages = useCallback(async (id: number) => {
    try {
      setMessages(admin ? await getAdminSupportMessages(id, token) : await getSupportMessages(id, token));
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل الرسائل'); }
  }, [admin, token]);

  useEffect(() => { void refreshRows(); const timer = window.setInterval(() => { void refreshRows(); }, 8000); return () => window.clearInterval(timer); }, [refreshRows]);
  useEffect(() => { if (selected !== null) { void refreshMessages(selected); const timer = window.setInterval(() => { void refreshMessages(selected); }, 5000); return () => window.clearInterval(timer); } }, [selected, refreshMessages]);
  useEffect(() => {
    if (admin && selected !== null) getAdminSupportNote(selected, token).then(data => setNote(data.note)).catch(() => {});
    else setNote('');
  }, [admin, selected, token]);

  const startConversation = async () => {
    if (subject.trim().length < 3 || (!draft.trim() && !attachment)) return;
    setLoading(true); setError('');
    try {
      const row = await createSupportConversation({ subject: subject.trim(), message: draft.trim(), ...attachment }, token);
      setSubject(''); setDraft(''); setAttachment(undefined); setCreating(false); await refreshRows(); setSelected(row.id);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر إرسال الطلب'); }
    finally { setLoading(false); }
  };

  const send = async () => {
    if (selected === null || (!newMessage.trim() && !newAttachment)) return;
    setLoading(true); setError('');
    try {
      if (admin) await sendAdminSupportMessage(selected, newMessage.trim(), token, newAttachment);
      else await sendSupportMessage(selected, newMessage.trim(), token, newAttachment);
      setNewMessage(''); setNewAttachment(undefined); await refreshMessages(selected); await refreshRows();
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر إرسال الرسالة'); }
    finally { setLoading(false); }
  };

  const changeStatus = async (status: 'open' | 'waiting_teacher' | 'resolved') => {
    if (selected === null) return;
    try { await setAdminSupportStatus(selected, status, token); await refreshRows(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحديث الحالة'); }
  };
  const changePriority = async (priority: 'normal' | 'high' | 'urgent') => {
    if (selected === null) return;
    try { await setAdminSupportPriority(selected, priority, token); await refreshRows(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحديث الأولوية'); }
  };
  const upload = async (file?: File, target: 'new' | 'reply' = 'reply') => {
    if (!file) return;
    try { const value = await toAttachment(file); target === 'new' ? setAttachment(value) : setNewAttachment(value); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'ملف غير صالح'); }
  };
  const saveNote = async () => {
    if (selected === null) return;
    try { await saveAdminSupportNote(selected, note, token); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر حفظ الملاحظة'); }
  };
  const submitRating = async () => {
    if (selected === null) return;
    try { await rateSupportConversation(selected, rating, ratingComment, token); await refreshRows(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر إرسال التقييم'); }
  };
  const statusLabel = (status: string) => status === 'resolved' ? 'تم الحل' : status === 'waiting_teacher' ? 'بانتظار المدرس' : 'مفتوحة';
  const priorityLabel = (priority?: string) => priority === 'urgent' ? 'عاجلة' : priority === 'high' ? 'مهمة' : 'عادية';
  const date = (value: string) => new Date(value).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });
  const attachmentInput = (target: 'new' | 'reply') => <label style={{ ...btn, background: '#f2f5fa', color: '#315b91', cursor: 'pointer', padding: '9px 11px' }}><Paperclip size={16}/><input type="file" hidden accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e => { void upload(e.target.files?.[0], target); e.currentTarget.value = ''; }}/></label>;

  return <section className="page-content" dir="rtl" style={{ maxWidth: 1250, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
      <div><div style={{ color: '#315b91', fontWeight: 800, fontSize: 12 }}>DARSANA / SUPPORT</div><h1 style={{ margin: '6px 0' }}>{admin ? 'محادثات الدعم الفني' : 'مركز المساعدة'}</h1><p style={muted}>{admin ? 'تابع رسائل المدرسين ورد عليهم من مكان واحد.' : 'ابعتلنا مشكلتك وتابع الردود من نفس المحادثة.'}</p></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {!admin && <span style={{ ...muted, background: '#eef4ff', color: '#315b91', padding: '8px 12px', borderRadius: 20 }}>رسائل جديدة: {unread}</span>}
        <button style={{ ...btn, background: '#fff', color: '#244c82', border: '1px solid #dce1e8' }} onClick={() => { void refreshRows(); if (selected !== null) void refreshMessages(selected); }}><RefreshCw size={15}/> تحديث</button>
      </div>
    </div>
    {admin && stats && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: 10, marginBottom: 14 }}>
      {[['مفتوحة',stats.open],['بانتظار المدرس',stats.waiting_teacher],['عاجلة',stats.urgent],['غير مقروءة',stats.unread],['تم حلها',stats.resolved],['متوسط أول رد',stats.average_response_minutes === null ? '—' : stats.average_response_minutes + ' د']].map(([label,value]) => <div key={String(label)} style={{ ...panel, padding: 13 }}><div style={muted}>{label}</div><b style={{ fontSize: 23 }}>{value}</b></div>)}
    </div>}
    {error && <div style={{ ...panel, color: '#b42318', marginBottom: 12 }}>{error}</div>}
    <div style={{ display: 'grid', gridTemplateColumns: window.innerWidth < 760 ? '1fr' : 'minmax(240px, 0.8fr) minmax(300px, 1.5fr)', gap: 14 }}>
      <div style={{ ...panel, minHeight: 430 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><b>{admin ? 'كل المحادثات' : 'محادثاتي'}</b>
          {!admin && <button style={{ ...btn, padding: '8px 10px' }} onClick={() => setCreating(v => !v)}><Plus size={15}/> محادثة جديدة</button>}
        </div>
        {admin && <div style={{ display: 'grid', gap: 7, marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', border: '1px solid #e1e6ee', borderRadius: 9, padding: '0 9px' }}><Search size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث بالاسم أو البريد أو العنوان..." style={{ border: 0, outline: 0, padding: 10, width: '100%' }}/></div>
          <div style={{ display: 'flex', gap: 6 }}><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ flex: 1, padding: 8, border: '1px solid #e1e6ee', borderRadius: 8 }}><option value="all">كل الحالات</option><option value="open">مفتوحة</option><option value="waiting_teacher">بانتظار المدرس</option><option value="resolved">تم الحل</option></select>
          <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} style={{ flex: 1, padding: 8, border: '1px solid #e1e6ee', borderRadius: 8 }}><option value="all">كل الأولويات</option><option value="normal">عادية</option><option value="high">مهمة</option><option value="urgent">عاجلة</option></select></div>
        </div>}
        {creating && <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
          <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="عنوان المشكلة" maxLength={180} style={{ padding: 11, border: '1px solid #dce1e8', borderRadius: 9 }}/>
          <textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder="اكتب تفاصيل المشكلة..." rows={4} maxLength={4000} style={{ padding: 11, border: '1px solid #dce1e8', borderRadius: 9, resize: 'vertical' }}/>
          {attachment && <small>{attachment.attachment_name}</small>}
          <div style={{ display: 'flex', gap: 8 }}>{attachmentInput('new')}<button style={btn} disabled={loading || subject.trim().length < 3 || (!draft.trim() && !attachment)} onClick={() => void startConversation()}><Send size={15}/> إرسال</button></div>
        </div>}
        <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
          {rows.map(row => <button key={row.id} onClick={() => setSelected(row.id)} style={{ textAlign: 'right', padding: 12, borderRadius: 11, border: selected === row.id ? '1px solid #315b91' : '1px solid #e8ebf0', background: selected === row.id ? '#f2f6fc' : '#fff', cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 5 }}><b style={{ color: '#1f2937' }}>{row.subject}</b>{!!row.unread_count && <b style={{ background: '#d92d20', color: '#fff', borderRadius: 20, padding: '2px 7px', fontSize: 11 }}>{row.unread_count}</b>}</div>
            {admin && <small style={muted}>{row.teacher_name} · {row.teacher_email}</small>}
            <span style={{ display: 'block', ...muted, marginTop: 5 }}>{row.last_message || 'لا توجد رسائل'}</span>
            <small style={{ color: row.status === 'resolved' ? '#16804a' : '#64748b' }}>{statusLabel(row.status)} · {priorityLabel(row.priority)}</small>
          </button>)}
          {rows.length === 0 && <p style={muted}>لا توجد محادثات مطابقة.</p>}
        </div>
      </div>
      <div style={{ ...panel, minHeight: 430, display: 'flex', flexDirection: 'column' }}>
        {selected === null ? <div style={{ margin: 'auto', textAlign: 'center', color: '#7b8798' }}><MessageCircle size={36}/><p>اختار محادثة لعرض الرسائل</p></div> : <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid #edf0f4', paddingBottom: 12 }}>
            <b>{rows.find(r => r.id === selected)?.subject || 'محادثة الدعم'}</b>
            {admin && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <select value={rows.find(r => r.id === selected)?.status || 'open'} onChange={e => void changeStatus(e.target.value as 'open' | 'waiting_teacher' | 'resolved')} style={{ padding: 8, border: '1px solid #dce1e8', borderRadius: 8 }}><option value="open">مفتوحة</option><option value="waiting_teacher">بانتظار المدرس</option><option value="resolved">تم الحل</option></select>
              <select value={rows.find(r => r.id === selected)?.priority || 'normal'} onChange={e => void changePriority(e.target.value as 'normal' | 'high' | 'urgent')} style={{ padding: 8, border: '1px solid #dce1e8', borderRadius: 8 }}><option value="normal">أولوية عادية</option><option value="high">مهمة</option><option value="urgent">عاجلة</option></select>
            </div>}
          </div>
          <div style={{ flex: 1, minHeight: 280, maxHeight: 470, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 2px' }}>
            {messages.map(message => <div key={message.id} style={{ alignSelf: (admin ? message.sender === 'admin' : message.sender === 'teacher') ? 'flex-start' : 'flex-end', maxWidth: '85%', background: (admin ? message.sender === 'admin' : message.sender === 'teacher') ? '#eaf1fb' : '#f2f4f7', padding: 12, borderRadius: 13 }}>
              {message.body && <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.body}</div>}
              {message.attachment_data && <a href={message.attachment_data} target="_blank" rel="noreferrer" style={{ display: 'block', marginTop: 8, color: '#315b91' }}>{message.attachment_type?.startsWith('image/') ? <img src={message.attachment_data} alt={message.attachment_name || 'مرفق'} style={{ maxWidth: 230, maxHeight: 180, display: 'block', borderRadius: 8, marginBottom: 5 }}/> : <Paperclip size={15}/>} {message.attachment_name || 'عرض المرفق'}</a>}
              <small style={{ ...muted, display: 'block', marginTop: 6 }}>{message.sender === 'admin' ? 'إدارة DARSANA' : 'المدرس'} · {date(message.created_at)}</small>
            </div>)}
            {messages.length === 0 && <p style={muted}>لا توجد رسائل.</p>}
          </div>
          <div style={{ display: 'flex', gap: 8, borderTop: '1px solid #edf0f4', paddingTop: 12 }}>
            <input value={newMessage} onChange={e => setNewMessage(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="اكتب ردك هنا..." maxLength={4000} style={{ flex: 1, minWidth: 0, padding: 12, border: '1px solid #dce1e8', borderRadius: 10 }}/>
            {attachmentInput('reply')}<button style={btn} disabled={loading || (!newMessage.trim() && !newAttachment)} onClick={() => void send()}><Send size={15}/> إرسال</button>
          </div>
          {newAttachment && <small style={muted}>المرفق: {newAttachment.attachment_name}</small>}
          {admin && <div style={{ display: 'grid', gap: 7, marginTop: 12, borderTop: '1px solid #edf0f4', paddingTop: 12 }}>
            <b style={{ fontSize: 13 }}>ملاحظة داخلية (لا تظهر للمدرس)</b><textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="اكتب ملاحظة خاصة بالإدارة..." style={{ border: '1px solid #dce1e8', borderRadius: 9, padding: 10 }}/><button style={{ ...btn, justifyContent: 'center', background: '#edf2f8', color: '#315b91' }} onClick={() => void saveNote()}>حفظ الملاحظة</button>
          </div>}
          {!admin && rows.find(r => r.id === selected)?.status === 'resolved' && <div style={{ display: 'grid', gap: 8, marginTop: 12, borderTop: '1px solid #edf0f4', paddingTop: 12 }}>
            <b style={{ fontSize: 13 }}>قيّم تجربتك مع الدعم</b><div style={{ display: 'flex', gap: 5 }}>{[1,2,3,4,5].map(n => <button key={n} onClick={() => setRating(n)} style={{ border: 0, background: 'transparent', color: n <= rating ? '#e5a000' : '#cbd5e1', cursor: 'pointer' }}><Star fill={n <= rating ? 'currentColor' : 'none'}/></button>)}</div><input value={ratingComment} onChange={e => setRatingComment(e.target.value)} placeholder="تعليق اختياري..." style={{ padding: 9, border: '1px solid #dce1e8', borderRadius: 8 }}/><button style={btn} onClick={() => void submitRating()}>إرسال التقييم</button>
          </div>}
          {admin && rows.find(r => r.id === selected)?.rating && <div style={{ ...muted, marginTop: 8 }}>تقييم المدرس: {rows.find(r => r.id === selected)?.rating} / 5 ⭐</div>}
        </>}
      </div>
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, ...muted, marginTop: 12 }}><ArrowRight size={14}/> الرسائل والإشعارات بتتحدث تلقائيًا كل عدة ثوانٍ. <AlertCircle size={14}/> المرفقات حتى 2.5MB.</div>
  </section>;
}
