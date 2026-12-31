'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { auth } from '@/lib/api';
import { normalizePhoneInput } from '@/lib/format';

const ROLES = [
  { value: 'admin', title: 'ورود مدیر', desc: 'مدیریت کاربران، تنظیمات و گزارش‌ها', icon: '👤' },
  { value: 'operator', title: 'ورود اپراتور', desc: 'ثبت و پیگیری درخواست‌های خدمت', icon: '🎧' },
];

export default function LoginPage() {
  const router = useRouter();
  const { login, user, loading } = useAuth();
  const [role, setRole] = useState('operator');
  const [method, setMethod] = useState('otp');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [tick, setTick] = useState(Date.now());
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const secondsLeft = Math.max(0, Math.ceil((retryAt - tick) / 1000));
  const normalizedPhone = normalizePhoneInput(phone);

  useEffect(() => {
    if (!loading && user) router.replace('/dashboard');
  }, [loading, user, router]);

  useEffect(() => {
    if (!retryAt) return undefined;
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  const requestCode = async (event) => {
    event?.preventDefault();
    setError('');
    if (!/^09\d{9}$/.test(normalizedPhone)) {
      setError('شماره تماس معتبر را وارد کنید.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await auth.requestOtp({ phone: normalizedPhone, role });
      setCodeSent(true);
      setCode('');
      setRetryAt(Date.now() + Number(result.retryAfterSeconds || 60) * 1000);
      setTick(Date.now());
    } catch (requestError) {
      setError(requestError.message || 'ارسال کد ورود انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  };

  const verifyCode = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login({ phone: normalizedPhone, code: code.replace(/\D/g, ''), role });
      router.replace('/dashboard');
    } catch (requestError) {
      setError(requestError.message || 'کد ورود معتبر نیست.');
    } finally {
      setSubmitting(false);
    }
  };

  const passwordLogin = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login({ username: username.trim(), password, role });
      router.replace('/dashboard');
    } catch (requestError) {
      setError(requestError.message || 'ورود انجام نشد.');
    } finally {
      setSubmitting(false);
    }
  };

  const chooseRole = (nextRole) => {
    setRole(nextRole);
    setError('');
    setCodeSent(false);
    setCode('');
    setRetryAt(0);
  };

  return (
    <main className="login-shell login-otp-shell" dir="rtl">
      <section className="login-brand">
        <div className="login-brand-content">
          <div className="login-logo">
            <span className="login-logo-mark" aria-hidden="true">🚗</span>
            <div>
              <div className="brand-title" style={{ fontSize: 16 }}>خودرو چاره</div>
              <div className="brand-subtitle">پنل مدیریت و عملیات</div>
            </div>
          </div>
          <h1>ورود امن به پنل</h1>
          <p>ورود مدیر و اپراتور جداست؛ با کد پیامکی یا نام کاربری و رمز عبور وارد شوید.</p>
          <div className="login-features">
            <div className="login-feature"><span className="mark" aria-hidden="true">✓</span><span>هر حساب فقط به بخش متناسب با نقش خودش دسترسی دارد.</span></div>
            <div className="login-feature"><span className="mark" aria-hidden="true">✓</span><span>کد ورود یک‌بارمصرف پس از زمان کوتاه منقضی می‌شود.</span></div>
            <div className="login-feature"><span className="mark" aria-hidden="true">✓</span><span>ورود با نام کاربری و رمز عبور نیز در دسترس است.</span></div>
          </div>
        </div>
        <div className="login-brand-footer">خودرو چاره · سامانه مدیریت عملیات</div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <h2>{codeSent ? 'تأیید شماره تماس' : 'ورود به پنل'}</h2>
          <p className="login-desc">{codeSent ? `کد شش‌رقمی ارسال‌شده به ${normalizedPhone} را وارد کنید.` : 'ابتدا نقش خود و روش ورود را انتخاب کنید.'}</p>

          {!codeSent && <div className="role-picker" role="tablist" aria-label="نوع حساب">
            {ROLES.map((item) => <button key={item.value} type="button" role="tab" aria-selected={role === item.value} className={`role-option ${role === item.value ? 'active' : ''}`} onClick={() => chooseRole(item.value)}>
              <span className="role-option-icon" aria-hidden="true">{item.icon}</span>
              <span className="role-option-title">{item.title}</span>
              <span className="role-option-desc">{item.desc}</span>
            </button>)}
          </div>}

          {!codeSent && <div className="login-method-picker" role="tablist" aria-label="روش ورود">
            <button type="button" role="tab" aria-selected={method === 'otp'} className={method === 'otp' ? 'active' : ''} onClick={() => { setMethod('otp'); setError(''); }}>ورود با شماره تماس</button>
            <button type="button" role="tab" aria-selected={method === 'password'} className={method === 'password' ? 'active' : ''} onClick={() => { setMethod('password'); setError(''); }}>نام کاربری و رمز عبور</button>
          </div>}

          {error ? <div className="login-error" role="alert">{error}</div> : null}

          {codeSent ? (
            <form onSubmit={verifyCode}>
              <div className="field">
                <label htmlFor="operator-code">کد فعال‌سازی</label>
                <input id="operator-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" placeholder="______" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} minLength={6} maxLength={6} pattern="[0-9]{6}" required autoFocus />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting || code.length !== 6}>{submitting ? <span className="spinner light" /> : null}{submitting ? 'در حال بررسی…' : 'تأیید و ورود'}</button>
              <div className="login-otp-actions">
                <button type="button" className="btn btn-outline btn-block" onClick={requestCode} disabled={submitting || (role === 'operator' && secondsLeft > 0)}>{role === 'operator' && secondsLeft > 0 ? `ارسال دوباره کد تا ${secondsLeft} ثانیه` : 'ارسال دوباره کد'}</button>
                <button type="button" className="btn btn-ghost btn-block" onClick={() => { setCodeSent(false); setCode(''); setError(''); }}>ویرایش شماره تماس</button>
              </div>
            </form>
          ) : method === 'otp' ? (
            <form onSubmit={requestCode}>
              <div className="field">
                <label htmlFor="operator-phone">شماره تماس {role === 'admin' ? 'مدیر' : 'اپراتور'}</label>
                <input id="operator-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="09123456789" value={phone} onChange={(event) => setPhone(event.target.value)} required />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>{submitting ? <span className="spinner light" /> : null}{submitting ? 'در حال ارسال کد…' : 'دریافت کد ورود'}</button>
            </form>
          ) : (
            <form onSubmit={passwordLogin}>
              <div className="field">
                <label htmlFor="operator-username">نام کاربری {role === 'admin' ? 'مدیر' : 'اپراتور'}</label>
                <input id="operator-username" name="username" type="text" autoComplete="username" dir="ltr" value={username} onChange={(event) => setUsername(event.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="operator-password">رمز عبور</label>
                <input id="operator-password" name="password" type="password" autoComplete="current-password" dir="ltr" value={password} onChange={(event) => setPassword(event.target.value)} required />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>{submitting ? <span className="spinner light" /> : null}{submitting ? 'در حال ورود…' : 'ورود با رمز عبور'}</button>
            </form>
          )}
          <p className="login-security-note">حساب مدیر و اپراتور باید از قبل توسط مدیر سیستم فعال شده باشد. ورود هر روش فقط با نقش انتخاب‌شده انجام می‌شود.</p>
        </div>
      </section>
    </main>
  );
}
