'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { auth } from '@/lib/api';
import { normalizePhoneInput } from '@/lib/format';

export default function LoginPage() {
  const router = useRouter();
  const { login, user, loading } = useAuth();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [tick, setTick] = useState(Date.now());
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const secondsLeft = Math.max(0, Math.ceil((retryAt - tick) / 1000));

  useEffect(() => {
    if (!loading && user) router.replace('/dashboard');
  }, [loading, user, router]);

  useEffect(() => {
    if (!retryAt) return undefined;
    const timer = window.setInterval(() => setTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  const normalizedPhone = normalizePhoneInput(phone);

  const requestCode = async (event) => {
    event.preventDefault();
    setError('');
    if (!/^09\d{9}$/.test(normalizedPhone)) {
      setError('شماره تماس معتبر را وارد کنید.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await auth.requestOtp({ phone: normalizedPhone });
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
      await login({ phone: normalizedPhone, code: code.replace(/\D/g, '') });
      router.replace('/dashboard');
    } catch (requestError) {
      setError(requestError.message || 'کد ورود معتبر نیست.');
    } finally {
      setSubmitting(false);
    }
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
          <p>کد یک‌بارمصرف فقط به شماره‌ای ارسال می‌شود که مدیر برای حساب فعال ثبت کرده است.</p>
          <div className="login-features">
            <div className="login-feature"><span className="mark" aria-hidden="true">✓</span><span>مدیریت، شماره تماس و دسترسی حساب را تعیین می‌کند.</span></div>
            <div className="login-feature"><span className="mark" aria-hidden="true">✓</span><span>کد ورود پس از زمان کوتاه منقضی می‌شود.</span></div>
            <div className="login-feature"><span className="mark" aria-hidden="true">✓</span><span>نقش مدیر یا اپراتور از حساب شما خوانده می‌شود.</span></div>
          </div>
        </div>
        <div className="login-brand-footer">خودرو چاره · سامانه مدیریت عملیات</div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <h2>{codeSent ? 'تأیید شماره تماس' : 'ورود به پنل'}</h2>
          <p className="login-desc">{codeSent ? `کد شش‌رقمی ارسال‌شده به ${normalizedPhone} را وارد کنید.` : 'برای دریافت کد ورود، شماره تماس ثبت‌شده در حساب خود را وارد کنید.'}</p>
          {error ? <div className="login-error" role="alert">{error}</div> : null}

          {!codeSent ? (
            <form onSubmit={requestCode}>
              <div className="field">
                <label htmlFor="operator-phone">شماره تماس</label>
                <input id="operator-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="09123456789" value={phone} onChange={(event) => setPhone(event.target.value)} required />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>{submitting ? <span className="spinner light" /> : null}{submitting ? 'در حال ارسال کد…' : 'دریافت کد ورود'}</button>
            </form>
          ) : (
            <form onSubmit={verifyCode}>
              <div className="field">
                <label htmlFor="operator-code">کد فعال‌سازی</label>
                <input id="operator-code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" placeholder="______" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} minLength={6} maxLength={6} pattern="[0-9]{6}" required autoFocus />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting || code.length !== 6}>{submitting ? <span className="spinner light" /> : null}{submitting ? 'در حال بررسی…' : 'تأیید و ورود'}</button>
              <div className="login-otp-actions">
                <button type="button" className="btn btn-outline btn-block" onClick={requestCode} disabled={submitting || secondsLeft > 0}>{secondsLeft > 0 ? `ارسال دوباره کد تا ${secondsLeft} ثانیه` : 'ارسال دوباره کد'}</button>
                <button type="button" className="btn btn-ghost btn-block" onClick={() => { setCodeSent(false); setCode(''); setError(''); }}>ویرایش شماره تماس</button>
              </div>
            </form>
          )}
          <p className="login-security-note">ورود فقط برای حساب‌های فعال مدیر و اپراتور که شماره تماس آن‌ها در پنل ثبت شده باشد امکان‌پذیر است.</p>
        </div>
      </section>
    </main>
  );
}
