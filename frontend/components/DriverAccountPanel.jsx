'use client';
import {useEffect,useRef,useState} from 'react';
import {api} from '@/lib/api';
import {faNumber,faDateTime,initials} from '@/lib/format';
import {DriverReviewEditor} from './DriverVerificationReview';
import AccountDeletion from './AccountDeletion';
const tabs=[['review','احراز و مدارک'],['security','حساب و امنیت'],['history','سوابق و کیف پول']];
export default function DriverAccountPanel({userId,onChanged,onDeleted}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[tab,setTab]=useState('review'),[password,setPassword]=useState(''),[reason,setReason]=useState(''),[passwordReason,setPasswordReason]=useState(''),lock=useRef(false);
 useEffect(()=>{const c=new AbortController();setData(null);setTab('review');api.get(`/super-app/users/${userId}`,{},{signal:c.signal}).then(value=>{if(!c.signal.aborted)setData(value);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[userId]);
 async function action(work,deleted=false){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await work();if(deleted){onDeleted?.();return;}setData(await api.get(`/super-app/users/${userId}`));setPassword('');onChanged?.();}catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}}
 if(!data)return <p role={error?'alert':'status'}>{error||'در حال دریافت حساب اپلیکیشن…'}</p>;
 const user=data.user;
 return <div className="driver-account">
  <header className="driver-account-hero"><span className="driver-account-avatar" aria-hidden="true">{initials(user.fullName)}</span><div><h3>{user.fullName}</h3><a href={`tel:${user.phone}`} dir="ltr">{user.phone}</a></div><span className={`driver-account-state ${user.isActive?'is-active':''}`}>{user.isActive?'حساب فعال':'حساب غیرفعال'}</span></header>
  <div className="driver-account-metrics"><div><span>موجودی واقعی</span><strong className={data.balanceToman<0?'text-danger':''}>{faNumber(data.balanceToman??0)} <small>تومان</small></strong></div><div><span>درآمد ثبت‌شده</span><strong>{faNumber(data.driverEarningsToman??0)} <small>تومان</small></strong></div><div><span>تاریخ ثبت حساب</span><strong>{faDateTime(user.createdAt)}</strong></div></div>
  <nav className="driver-account-tabs" aria-label="بخش‌های حساب امدادگر">{tabs.map(([key,label])=><button type="button" key={key} aria-current={tab===key?'page':undefined} onClick={()=>setTab(key)}>{label}</button>)}</nav>
  {error&&<p role="alert" className="driver-account-error">{error}</p>}
  <div hidden={tab!=='review'}><DriverReviewEditor userId={userId} onChanged={updated=>{setData(old=>({...old,user:{...old.user,...updated}}));onChanged?.();}}/></div>
  <div hidden={tab!=='security'} className="driver-security-grid">
   <form className="driver-account-card" onSubmit={e=>{e.preventDefault();action(()=>api.patch(`/super-app/users/${userId}/active`,{isActive:!user.isActive,reason}));}}><h3>وضعیت دسترسی</h3><p>با غیرفعال‌سازی، دسترسی و نشست‌های حساب بسته می‌شود و سوابق باقی می‌ماند.</p><label>علت تغییر وضعیت<textarea required minLength={3} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/></label><button className="btn btn-outline" disabled={busy}>{user.isActive?'غیرفعال کردن حساب':'فعال کردن حساب'}</button></form>
   <form className="driver-account-card" onSubmit={e=>{e.preventDefault();action(()=>api.post(`/super-app/users/${userId}/password`,{password,reason:passwordReason}));}}><h3>تغییر رمز عبور</h3><label>علت تغییر رمز<input required minLength={3} maxLength={1000} value={passwordReason} onChange={e=>setPasswordReason(e.target.value)} disabled={busy}/></label><label>رمز جدید<input required type="password" minLength={8} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy} autoComplete="new-password"/></label><button className="btn btn-primary" disabled={busy}>ثبت رمز جدید و خروج نشست‌های قبلی</button></form>
   <div className="driver-account-danger"><AccountDeletion user={user} busy={busy} onDelete={payload=>action(()=>api.post(`/super-app/users/${userId}/delete`,payload),true)}/></div>
  </div>
  <div hidden={tab!=='history'} className="driver-account-history">
   <section className="driver-account-card"><h3>بارها و سوابق اپلیکیشن</h3>{(data.requests||[]).length?data.requests.map(row=><p className="driver-history-row" key={row.id}>{row.vehicleName} · {row.status}<time>{faDateTime(row.createdAt)}</time></p>):<p className="driver-empty">هنوز درخواستی ثبت نشده است.</p>}</section>
   <section className="driver-account-card"><h3>خودروها، کیف پول و پشتیبانی</h3>{(user.vehicles||[]).map(car=><p className="driver-history-row" key={car.id}>{car.name} · {car.plate} · {faNumber(car.mileage)} کیلومتر · {faNumber(car.maintenanceRecords?.length||0)} سابقه سرویس</p>)}{(data.wallet||[]).map(row=><p className="driver-history-row" key={row.mode}>{row.mode==='live'?'موجودی واقعی':'موجودی آزمایشی'}: {faNumber(row._sum?.amountToman||0)} تومان</p>)}{(data.tickets||[]).map(row=><p className="driver-history-row" key={row.id}>{row.subject} · {row.status}</p>)}{!(user.vehicles?.length||data.wallet?.length||data.tickets?.length)&&<p className="driver-empty">سابقه‌ای ثبت نشده است.</p>}</section>
   <section className="driver-account-card"><h3>رویدادهای مدیریتی</h3>{(data.activity||[]).length?data.activity.map(row=><p className="driver-history-row" key={row.id}>{row.actorName} · {row.action}<time>{faDateTime(row.createdAt)}</time></p>):<p className="driver-empty">رویدادی ثبت نشده است.</p>}</section>
  </div>
 </div>;
}
