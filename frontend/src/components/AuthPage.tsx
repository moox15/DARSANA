import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GraduationCap, Mail, LockKeyhole, UserRound, ArrowLeft, Chrome } from 'lucide-react';
import { apiRequest } from '../sharedApi';

type AuthResult = { access_token: string; id: number; full_name: string; email: string; plan: 'free' | 'plus' | 'pro'; account_type: 'teacher' | 'student' };
declare global {
  interface Window {
    google?: { accounts: { id: {
      initialize: (config: { client_id: string; callback: (response: { credential: string }) => void }) => void;
      renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
    } } };
  }
}

export default function AuthPage({ onAuthenticated, english = false, initialRole = 'teacher', initialMode = 'login' }: { onAuthenticated: (token: string, accountType: 'teacher' | 'student') => void; english?: boolean; initialRole?: 'teacher' | 'student'; initialMode?: 'login' | 'register' }) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>(() => window.location.pathname === '/reset-password' ? 'reset' : initialMode);
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<'teacher' | 'student'>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [resetToken] = useState(() => new URLSearchParams(window.location.search).get('token') || '');
  const [referralCode] = useState(() => (new URLSearchParams(window.location.search).get('ref') || '').trim().toUpperCase());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const googleButton = useRef<HTMLDivElement>(null);
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
  const t = (ar: string, en: string) => english ? en : ar;

  useEffect(() => {
    if (!clientId || mode === 'forgot') return;
    let cancelled = false;
    const render = () => {
      if (cancelled || !window.google || !googleButton.current) return;
      googleButton.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async response => {
          setBusy(true); setError('');
          try {
            const result = await apiRequest<AuthResult>('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential: response.credential, referral_code: referralCode || null, account_type: accountType }) });
            onAuthenticated(result.access_token, result.account_type || 'teacher');
          } catch (e) { setError(e instanceof Error ? e.message : 'Google sign-in failed'); }
          finally { setBusy(false); }
        },
      });
      window.google.accounts.id.renderButton(googleButton.current, { theme: 'outline', size: 'large', shape: 'pill', width: 320, text: 'continue_with', locale: english ? 'en' : 'ar' });
    };
    if (window.google) { render(); return () => { cancelled = true; }; }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true; script.defer = true;
    script.onload = render;
    document.head.appendChild(script);
    return () => { cancelled = true; };
  }, [clientId, mode, english]);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      if (mode === 'forgot') {
        const result = await apiRequest<{ message: string }>('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
        setMessage(result.message);
      } else if (mode === 'reset') {
        const result = await apiRequest<{ message: string }>('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: resetToken, new_password: password }) });
        setMessage(result.message); setPassword(''); setMode('login'); window.history.replaceState({}, '', '/');
      } else {
        const result = await apiRequest<AuthResult>(mode === 'register' ? '/api/auth/register' : '/api/auth/login', {
          method: 'POST', body: JSON.stringify(mode === 'register' ? { full_name: name, email, password, referral_code: referralCode || null, account_type: accountType } : { email, password }),
        });
        onAuthenticated(result.access_token, result.account_type || 'teacher');
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'حدث خطأ، حاول مرة أخرى'); }
    finally { setBusy(false); }
  };

  return <main className="auth-shell" dir={english ? 'ltr' : 'rtl'}>
    <section className="auth-card">
      <div className="auth-brand"><span className="auth-mark"><GraduationCap size={27}/></span><b>DARSANA</b><small>{t('منصة تعليمية للطلاب والمدرسين','Learning platform for students and teachers')}</small></div>
      <h1>{mode === 'register' ? t('أنشئ حسابك','Create your account') : mode === 'forgot' || mode === 'reset' ? t('استعادة كلمة المرور','Reset your password') : t('أهلاً بعودتك','Welcome back')}</h1>
      <p>{t(initialRole === 'student' ? 'سجّل دخولك وكمّل رحلتك التعليمية.' : 'سجّل دخولك وكمّل رحلتك في التدريس.', initialRole === 'student' ? 'Sign in and continue your learning journey.' : 'Sign in and continue your teaching journey.')}</p>
      <form onSubmit={submit}>
        {mode === 'register' && <><label><UserRound size={16}/><input required minLength={2} maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder={t('الاسم الكامل','Full name')}/></label><div className="auth-role-choice"><span>{t('أنا هنا بصفتي','I am joining as')}</span><button type="button" className={accountType === 'student' ? 'selected' : ''} onClick={() => setAccountType('student')}>{t('طالب','Student')}</button><button type="button" className={accountType === 'teacher' ? 'selected' : ''} onClick={() => setAccountType('teacher')}>{t('مدرس','Teacher')}</button></div></>}
        <label><Mail size={16}/><input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t('البريد الإلكتروني','Email address')}/></label>
        {mode !== 'forgot' && <label><LockKeyhole size={16}/><input required minLength={8} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={t('كلمة المرور (8 أحرف على الأقل)','Password (8+ characters)')}/></label>}
        {mode === 'login' && <button type="button" className="auth-link" onClick={() => { setMode('forgot'); setError(''); setMessage(''); }}>{t('نسيت كلمة المرور؟','Forgot password?')}</button>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        {message && <div className="auth-success">{message}</div>}
        <button className="primary-btn auth-submit" disabled={busy}>{busy ? t('لحظة من فضلك...','Please wait...') : mode === 'register' ? t('إنشاء الحساب','Create account') : mode === 'forgot' ? t('إرسال رابط الاستعادة','Send reset link') : mode === 'reset' ? t('حفظ كلمة المرور الجديدة','Save new password') : t('تسجيل الدخول','Sign in')} <ArrowLeft size={16}/></button>
      </form>
      {mode !== 'forgot' && mode !== 'reset' && <><div className="auth-divider"><span>{t('أو','OR')}</span></div>{clientId ? <div className="google-signin" ref={googleButton}/> : <div className="google-not-ready"><Chrome size={17}/>{t('تسجيل Google يتطلب ضبط Google Client ID في إعدادات النشر.','Google sign-in needs a Google Client ID in deployment settings.')}</div>}</>}
      <button className="auth-switch" onClick={() => { setMode(mode === 'register' || mode === 'forgot' || mode === 'reset' ? 'login' : 'register'); setError(''); setMessage(''); }}>
        {mode === 'register' ? t('لديك حساب بالفعل؟ تسجيل الدخول','Already have an account? Sign in') : mode === 'forgot' || mode === 'reset' ? t('العودة لتسجيل الدخول','Back to sign in') : t('ليس لديك حساب؟ أنشئ حسابًا','New to DARSANA? Create an account')}
      </button>
    </section>
    <footer className="auth-footer">DARSANA · {t(initialRole === 'student' ? 'رحلتك التعليمية في مكان واحد' : 'كل أدوات المدرس في مكان واحد', initialRole === 'student' ? 'Your learning journey in one place' : 'Every teaching tool in one place')}</footer>
  </main>;
}
