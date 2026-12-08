import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Send, RefreshCw, Plus, ArrowRight, CheckCircle2 } from 'lucide-react';
import {
  getSupportConversations, createSupportConversation, getSupportMessages, sendSupportMessage,
  getAdminSupportConversations, getAdminSupportMessages, sendAdminSupportMessage, setAdminSupportStatus,
  type SupportConversation, type SupportMessage,
} from '../subscriptionApi';

type Props = { mode: 'teacher' | 'admin'; token: string };
const panel: React.CSSProperties = { background: '#fff', border: '1px solid #e7eaf0', borderRadius: 16, padding: 18 };
const btn: React.CSSProperties = { border: 0, borderRadius: 10, padding: '10px 14px', background: '#244c82', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700 };
const muted: React.CSSProperties = { color: '#6b7280', fontSize: 13 };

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

  const refreshRows = useCallback(async () => {
    try { setRows(admin ? await getAdminSupportConversations(token) : await getSupportConversations(token)); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل المحادثات'); }
  }, [admin, token]);

  const refreshMessages = useCallback(async (id: number) => {
    try { setMessages(admin ? await getAdminSupportMessages(id, token) : await getSupportMessages(id, token)); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل الرسائل'); }
  }, [admin, token]);

  useEffect(() => { void refreshRows(); const timer = window.setInterval(() => { void refreshRows(); }, 8000); return () => window.clearInterval(timer); }, [refreshRows]);
  useEffect(() => { if (selected !== null) { void refreshMessages(selected); const timer = window.setInterval(() => { void refreshMessages(selected); }, 5000); return () => window.clearInterval(timer); } }, [selected, refreshMessages]);

  const startConversation = async () => {
    if (subject.trim().length < 3 || draft.trim().length === 0) return;
    setLoading(true); setError('');
    try {
      const row = await createSupportConversation({ subject: subject.trim(), message: draft.trim() }, token);
      setSubject(''); setDraft(''); setCreating(false); await refreshRows(); setSelected(row.id);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر إرسال الطلب'); }
    finally { setLoading(false); }
  };

  const send = async () => {
    if (selected === null || !newMessage.trim()) return;
    setLoading(true); setError('');
    try {
      if (admin) await sendAdminSupportMessage(selected, newMessage.trim(), token);
      else await sendSupportMessage(selected, newMessage.trim(), token);
      setNewMessage(''); await refreshMessages(selected); await refreshRows();
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر إرسال الرسالة'); }
    finally { setLoading(false); }
  };

  const changeStatus = async (status: 'open' | 'waiting_teacher' | 'resolved') => {
    if (selected === null) return;
    try { await setAdminSupportStatus(selected, status, token); await refreshRows(); }
    catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحديث الحالة'); }
  };

  const statusLabel = (status: string) => status === 'resolved' ? 'تم الحل' : status === 'waiting_teacher' ? 'بانتظار المدرس' : 'مفتوحة';
  const date = (value: string) => new Date(value).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' });

  return <section className="page-content" dir="rtl" style={{ maxWidth: 1150, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 18 }}>
      <div><div style={{ color: '#315b91', fontWeight: 800, fontSize: 12 }}>DARSANA / SUPPORT</div><h1 style={{ margin: '6px 0' }}>{admin ? 'محادثات الدعم الفني' : 'مركز المساعدة'}</h1><p style={muted}>{admin ? 'تابع رسائل المدرسين ورد عليهم من مكان واحد.' : 'ابعتلنا مشكلتك وتابع الردود من نفس المحادثة.'}</p></div>
      <button style={{ ...btn, background: '#fff', color: '#244c82', border: '1px solid #dce1e8' }} onClick={() => { void refreshRows(); if (selected !== null) void refreshMessages(selected); }}><RefreshCw size={15}/> تحديث</button>
    </div>
    {error && <div style={{ ...panel, color: '#b42318', marginBottom: 12 }}>{error}</div>}
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 0.8fr) minmax(300px, 1.5fr)', gap: 14 }}>
      <div style={{ ...panel, minHeight: 430 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><b>{admin ? 'كل المحادثات' : 'محادثاتي'}</b>
          {!admin && <button style={{ ...btn, padding: '8px 10px' }} onClick={() => setCreating(v => !v)}><Plus size={15}/> محادثة جديدة</button>}
        </div>
        {creating && <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
          <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="عنوان المشكلة" maxLength={180} style={{ padding: 11, border: '1px solid #dce1e8', borderRadius: 9 }}/>
          <textarea value={draft} onChange={e => setDraft(e.target.value)} placeholder="اكتب تفاصيل المشكلة..." rows={4} maxLength={4000} style={{ padding: 11, border: '1px solid #dce1e8', borderRadius: 9, resize: 'vertical' }}/>
          <button style={btn} disabled={loading || subject.trim().length < 3 || !draft.trim()} onClick={() => void startConversation()}><Send size={15}/> إرسال</button>
        </div>}
        <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
          {rows.map(row => <button key={row.id} onClick={() => setSelected(row.id)} style={{ textAlign: 'right', padding: 12, borderRadius: 11, border: selected === row.id ? '1px solid #315b91' : '1px solid #e8ebf0', background: selected === row.id ? '#f2f6fc' : '#fff', cursor: 'pointer' }}>
            <b style={{ display: 'block', color: '#1f2937' }}>{row.subject}</b>
            {admin && <small style={muted}>{row.teacher_name} · {row.teacher_email}</small>}
            <span style={{ display: 'block', ...muted, marginTop: 5 }}>{row.last_message || 'لا توجد رسائل'}</span>
            <small style={{ color: row.status === 'resolved' ? '#16804a' : '#64748b' }}>{statusLabel(row.status)}</small>
          </button>)}
          {rows.length === 0 && <p style={muted}>لا توجد محادثات حتى الآن.</p>}
        </div>
      </div>
      <div style={{ ...panel, minHeight: 430, display: 'flex', flexDirection: 'column' }}>
        {selected === null ? <div style={{ margin: 'auto', textAlign: 'center', color: '#7b8798' }}><MessageCircle size={36}/><p>اختار محادثة لعرض الرسائل</p></div> : <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderBottom: '1px solid #edf0f4', paddingBottom: 12 }}>
            <b>{rows.find(r => r.id === selected)?.subject || 'محادثة الدعم'}</b>
            {admin && <select value={rows.find(r => r.id === selected)?.status || 'open'} onChange={e => void changeStatus(e.target.value as 'open' | 'waiting_teacher' | 'resolved')} style={{ padding: 8, border: '1px solid #dce1e8', borderRadius: 8 }}>
              <option value="open">مفتوحة</option><option value="waiting_teacher">بانتظار المدرس</option><option value="resolved">تم الحل</option>
            </select>}
          </div>
          <div style={{ flex: 1, minHeight: 280, maxHeight: 470, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 2px' }}>
            {messages.map(message => <div key={message.id} style={{ alignSelf: (admin ? message.sender === 'admin' : message.sender === 'teacher') ? 'flex-start' : 'flex-end', maxWidth: '85%', background: (admin ? message.sender === 'admin' : message.sender === 'teacher') ? '#eaf1fb' : '#f2f4f7', padding: 12, borderRadius: 13 }}>
              <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.body}</div><small style={{ ...muted, display: 'block', marginTop: 6 }}>{message.sender === 'admin' ? 'إدارة DARSANA' : 'المدرس'} · {date(message.created_at)}</small>
            </div>)}
            {messages.length === 0 && <p style={muted}>لا توجد رسائل.</p>}
          </div>
          <div style={{ display: 'flex', gap: 8, borderTop: '1px solid #edf0f4', paddingTop: 12 }}>
            <input value={newMessage} onChange={e => setNewMessage(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} placeholder="اكتب ردك هنا..." maxLength={4000} style={{ flex: 1, minWidth: 0, padding: 12, border: '1px solid #dce1e8', borderRadius: 10 }}/>
            <button style={btn} disabled={loading || !newMessage.trim()} onClick={() => void send()}><Send size={15}/> إرسال</button>
          </div>
          {admin && <button onClick={() => void changeStatus('resolved')} style={{ ...btn, alignSelf: 'flex-start', marginTop: 10, background: '#edf8f1', color: '#167044' }}><CheckCircle2 size={15}/> تم حل المشكلة</button>}
        </>}
      </div>
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, ...muted, marginTop: 12 }}><ArrowRight size={14}/> الرسائل بتتحدث تلقائيًا كل عدة ثوانٍ.</div>
  </section>;
}
