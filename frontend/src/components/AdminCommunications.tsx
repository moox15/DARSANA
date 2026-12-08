import { useEffect, useState } from 'react';
import { createAdminNotification, createAdminPost, deleteAdminNotification, deleteAdminPost, getAdminNotifications, getAdminPosts, updateAdminPost, type AdminNotification, type PublicPost } from '../subscriptionApi';

const panel: React.CSSProperties = { background: '#fff', border: '1px solid #e7e9ee', borderRadius: 16, padding: 18 };
const button: React.CSSProperties = { border: '1px solid #dce1e8', background: '#fff', borderRadius: 10, padding: '9px 13px', cursor: 'pointer', fontWeight: 600 };
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', marginTop: 7, padding: 11, border: '1px solid #dce1e8', borderRadius: 10, font: 'inherit' };

export default function AdminCommunications({ token }: { token: string }) {
  const [tab,setTab]=useState<'notifications'|'posts'>('notifications');
  const [notifications,setNotifications]=useState<AdminNotification[]>([]);
  const [posts,setPosts]=useState<PublicPost[]>([]);
  const [title,setTitle]=useState('');
  const [body,setBody]=useState('');
  const [kind,setKind]=useState('info');
  const [published,setPublished]=useState(true);
  const [editing,setEditing]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const refresh=async()=>{
    setBusy(true);setError('');
    try{const [n,p]=await Promise.all([getAdminNotifications(token),getAdminPosts(token)]);setNotifications(n);setPosts(p);}
    catch(e){setError(e instanceof Error?e.message:'تعذر تحميل بيانات التواصل');}
    finally{setBusy(false);}
  };
  useEffect(()=>{void refresh();},[token]);
  const reset=()=>{setTitle('');setBody('');setKind(tab==='notifications'?'info':'update');setPublished(true);setEditing(null);};
  const submit=async()=>{
    setBusy(true);setError('');
    try {
      if(tab==='notifications') await createAdminNotification(token,{title,body,audience:'all',type:kind});
      else {
        const payload={title,body,type:kind,published};
        if(editing!==null) await updateAdminPost(editing,token,payload);
        else await createAdminPost(token,payload);
      }
      reset();await refresh();
    } catch(e){setError(e instanceof Error?e.message:'تعذر الحفظ');}
    finally{setBusy(false);}
  };
  const edit=(post:PublicPost)=>{setTitle(post.title);setBody(post.body);setKind(post.type);setPublished(post.published);setEditing(post.id);setTab('posts');};
  return <div style={{display:'grid',gap:14}}>
    <nav style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      <button style={{...button,background:tab==='notifications'?'#244c82':'#fff',color:tab==='notifications'?'#fff':'#243044'}} onClick={()=>{setTab('notifications');reset();}}>الإشعارات</button>
      <button style={{...button,background:tab==='posts'?'#244c82':'#fff',color:tab==='posts'?'#fff':'#243044'}} onClick={()=>{setTab('posts');reset();}}>مركز درسنا</button>
      <button style={button} onClick={()=>void refresh()} disabled={busy}>تحديث</button>
    </nav>
    {error&&<div style={{...panel,color:'#b42318'}}>{error}</div>}
    <section style={panel}>
      <h2 style={{marginTop:0}}>{tab==='notifications'?'إرسال إشعار لجميع المدرسين':editing!==null?'تعديل منشور':'إضافة منشور جديد'}</h2>
      <label>العنوان<input style={input} value={title} maxLength={180} onChange={e=>setTitle(e.target.value)} placeholder="عنوان الرسالة"/></label>
      <label style={{display:'block',marginTop:12}}>المحتوى<textarea style={{...input,minHeight:120,resize:'vertical'}} value={body} maxLength={tab==='notifications'?2000:12000} onChange={e=>setBody(e.target.value)} placeholder="اكتب التفاصيل هنا..."/></label>
      <label style={{display:'block',marginTop:12}}>النوع<select style={input} value={kind} onChange={e=>setKind(e.target.value)}>{(tab==='notifications'?[['info','معلومة'],['success','نجاح'],['warning','تنبيه'],['offer','عرض']]:[['update','تحديث'],['guide','شرح'],['resource','مورد'],['offer','عرض']]).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
      {tab==='posts'&&<label style={{display:'flex',gap:8,alignItems:'center',marginTop:12}}><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)}/> نشر مباشرة لجميع المدرسين</label>}
      <div style={{display:'flex',gap:8,marginTop:14}}><button style={{...button,background:'#244c82',color:'#fff',border:0}} disabled={busy||!title.trim()||!body.trim()} onClick={()=>void submit()}>{busy?'جارٍ الحفظ...':tab==='notifications'?'إرسال الإشعار':editing!==null?'حفظ التعديلات':'إضافة المنشور'}</button>{editing!==null&&<button style={button} onClick={reset}>إلغاء التعديل</button>}</div>
    </section>
    {tab==='notifications'?<section style={panel}><h3>سجل الإشعارات ({notifications.length})</h3>{notifications.map(item=><article key={item.id} style={{padding:'12px 0',borderTop:'1px solid #edf0f4',display:'flex',justifyContent:'space-between',gap:12}}><div><b>{item.title}</b><p style={{margin:'5px 0'}}>{item.body}</p><small>{new Date(item.created_at).toLocaleString('ar-EG')}</small></div><button style={button} onClick={async()=>{await deleteAdminNotification(item.id,token);await refresh();}}>إيقاف</button></article>)}</section>:<section style={panel}><h3>المنشورات ({posts.length})</h3>{posts.map(post=><article key={post.id} style={{padding:'12px 0',borderTop:'1px solid #edf0f4'}}><div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><div><b>{post.title}</b><p style={{whiteSpace:'pre-wrap'}}>{post.body}</p><small>{post.published?'منشور':'مسودة'} · {post.type}</small></div><div style={{display:'flex',gap:6}}><button style={button} onClick={()=>edit(post)}>تعديل</button><button style={button} onClick={async()=>{await deleteAdminPost(post.id,token);await refresh();}}>حذف</button></div></div></article>)}</section>}
  </div>;
}
