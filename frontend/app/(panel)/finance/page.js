'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {api} from '@/lib/api';
import {Card,Loader,Badge,EmptyState} from '@/components/ui';
import AmountInput from '@/components/AmountInput';
import {formatAmount} from '@/lib/money';
import {faDate} from '@/lib/format';
import './finance.css';

const statusLabel={PENDING:'در انتظار پرداخت',PAID:'پرداخت‌شده',EXPIRED:'منقضی‌شده',FAILED:'خطا در ایجاد درگاه'};
const tone={PENDING:'warning',PAID:'success',EXPIRED:'neutral',FAILED:'danger'};
const driverStatus={PENDING:'در انتظار تأیید',APPROVED:'تأییدشده',NEEDS_CORRECTION:'نیازمند اصلاح'};
const inputStyle={width:'100%',minHeight:44,padding:'10px 12px',border:'1px solid var(--line-strong)',borderRadius:12,background:'var(--surface)',color:'var(--ink)',font:'inherit'};
const fa2=value=>Number(value).toLocaleString('fa-IR',{minimumIntegerDigits:2,useGrouping:false});
function remainingTime(expiresAt,now){
 if(now===null)return 'در حال محاسبه…';
 const deadline=Date.parse(expiresAt||'');if(!Number.isFinite(deadline))return 'زمان نامشخص';
 const seconds=Math.floor((deadline-now)/1000);if(seconds<=0)return 'مهلت پرداخت به پایان رسیده';
 const days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60),rest=seconds%60;
 return `${days?`${days.toLocaleString('fa-IR')} روز و `:''}${fa2(hours)}:${fa2(minutes)}:${fa2(rest)}`;
}
export default function FinancePage(){
 const [items,setItems]=useState([]),[drivers,setDrivers]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[statusFilter,setStatusFilter]=useState('ALL');
 const [now,setNow]=useState(null);
 const [form,setForm]=useState({driverId:'',amountToman:'',note:'',durationMinutes:'30'});
 const load=useCallback(async()=>{setLoading(true);try{const [linksResult,driversResult]=await Promise.allSettled([api.get('/finance/payment-links'),api.get('/finance/drivers')]);if(linksResult.status==='fulfilled')setItems(linksResult.value.items||[]);if(driversResult.status==='fulfilled')setDrivers(driversResult.value.items||[]);const errors=[linksResult,driversResult].filter(x=>x.status==='rejected').map(x=>x.reason?.message).filter(Boolean);setError(errors.join(' — '));}finally{setLoading(false);}},[]);
 useEffect(()=>{load();},[load]);
 useEffect(()=>{const timer=setInterval(async()=>{try{const latest=await api.get('/finance/payment-links');setItems(latest.items||[]);}catch{}},20000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{const tick=()=>setNow(Date.now());tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);},[]);
 const filtered=useMemo(()=>items.filter(item=>statusFilter==='ALL'||item.status===statusFilter),[items,statusFilter]);
 async function create(e){e.preventDefault();const amountToman=Number(form.amountToman);if(!Number.isSafeInteger(amountToman)||amountToman<10000||amountToman>100000000){setError('مبلغ باید بین ۱۰٬۰۰۰ تا ۱۰۰٬۰۰۰٬۰۰۰ تومان باشد.');return;}setBusy(true);setError('');setNotice('');try{const result=await api.post('/finance/payment-links',{...form,amountToman,durationMinutes:Number(form.durationMinutes)});setNotice(result.notice||'لینک درگاه ساخته و پیامک ارسال شد.');setForm({driverId:'',amountToman:'',note:'',durationMinutes:'30'});await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const count=state=>items.filter(item=>item.status===state).length;
 return <div className="finance-page" dir="rtl"><div className="page-heading"><div><h1>مالی</h1><p>ساخت لینک دریافت وجه برای امدادگر و پیگیری وضعیت پرداخت و پیامک</p></div><button className="btn btn-outline" onClick={load} disabled={loading}>به‌روزرسانی</button></div>
 {error&&<p className="banner danger" role="alert">{error}</p>}{notice&&<p className="banner info" role="status">{notice}</p>}
 <div className="finance-stats"><Card title="همه لینک‌ها"><strong>{items.length.toLocaleString('fa-IR')}</strong></Card><Card title="در انتظار پرداخت"><strong>{count('PENDING').toLocaleString('fa-IR')}</strong></Card><Card title="پرداخت‌شده"><strong>{count('PAID').toLocaleString('fa-IR')}</strong></Card><Card title="منقضی یا ناموفق"><strong>{(count('EXPIRED')+count('FAILED')).toLocaleString('fa-IR')}</strong></Card></div>
 <Card title="ساخت لینک پرداخت" hint="مبلغ به تومان است. لینک درگاه واقعی زرین‌پال ساخته و همراه پیام تشکر برای امدادگر پیامک می‌شود."><form className="finance-form" onSubmit={create}>
 <label>امدادگر<select style={inputStyle} required value={form.driverId} onChange={e=>setForm({...form,driverId:e.target.value})}><option value="">انتخاب امدادگر…</option>{drivers.map(row=><option key={row.id} value={row.id}>{row.fullName} · {row.phone||'بدون شماره'} · {row.isActive?'فعال':'غیرفعال'} · {driverStatus[row.verificationStatus]||row.verificationStatus||'وضعیت نامشخص'}</option>)}</select></label>
 <label>مبلغ (تومان)<AmountInput ariaLabel="مبلغ پرداخت (تومان)" placeholder="مثلاً ۵۰۰٬۰۰۰" value={form.amountToman} onChange={amount=>setForm({...form,amountToman:amount?String(amount):''})}/></label>
 <label>شرح پرداخت<input style={inputStyle} required maxLength={160} value={form.note} onChange={e=>setForm({...form,note:e.target.value})} placeholder="مثلاً تسویه هزینه قطعه"/></label>
 <label>اعتبار لینک<select style={inputStyle} value={form.durationMinutes} onChange={e=>setForm({...form,durationMinutes:e.target.value})}>{[30,60,180,360,720,1440].map(n=><option key={n} value={n}>{n<60?`${n} دقیقه`:n%60?`${Math.floor(n/60)} ساعت`:n===1440?'۱ روز':`${n/60} ساعت`}</option>)}</select><small>کمترین زمان مجاز درگاه: ۳۰ دقیقه</small></label>
 <button className="btn btn-primary" disabled={busy||!drivers.length}>{busy?'در حال ساخت و ارسال…':'ساخت لینک و ارسال پیامک'}</button>{!drivers.length&&<small>امدادگر متصل به حساب اپلیکیشن یافت نشد.</small>}
 </form></Card>
 <Card title="لینک‌های پرداخت" hint="برای مشاهده جزئیات کامل هر لینک، کارت آن را باز کنید." action={<div className="finance-filters">{[['ALL','همه'],['PENDING','در انتظار'],['PAID','پرداخت‌شده'],['EXPIRED','منقضی'],['FAILED','ناموفق']].map(([value,label])=><button key={value} className={statusFilter===value?'active':''} onClick={()=>setStatusFilter(value)}>{label}</button>)}</div>}>
 {loading?<Loader/>:!filtered.length?<EmptyState title="لینکی در این وضعیت وجود ندارد"/>:<div className="finance-cards">{filtered.map(item=>{const left=now===null?null:Date.parse(item.expiresAt)-now;return <Link href={`/finance/${item.id}`} key={item.id} className="finance-card"><div className="finance-card-top"><strong>{item.driverName}</strong><Badge tone={tone[item.status]||'neutral'}>{statusLabel[item.status]||item.status}</Badge></div><div className="finance-amount">{formatAmount(item.amountToman)} <small>تومان</small></div>{item.status==='PENDING'&&<div className={`finance-countdown${left!==null&&left<=10*60*1000?' urgent':''}`} aria-live="off"><span>زمان باقی‌مانده تا انقضا</span><strong>{remainingTime(item.expiresAt,now)}</strong></div>}<p>{item.note}</p><div className="finance-meta"><span>اعتبار تا {faDate(item.expiresAt)}</span><span>پیامک: {item.sms?.status==='SENT'?'ارسال شد':item.sms?'ناموفق':'نامشخص'}</span></div><span className="finance-open">نمایش جزئیات ←</span></Link>})}</div>}
 </Card></div>;
}
