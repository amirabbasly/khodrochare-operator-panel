'use client';
import {useEffect,useState} from 'react';
import {api} from '@/lib/api';
import {jalaliDateTimeLabel} from '@/lib/jalali';
import {Badge,Modal} from './ui';
const states={
 SENT:['ارسال موفق','success','سرویس پیامک، ارسال را پذیرفته است؛ این وضعیت تأیید تحویل به گوشی نیست.'],
 FAILED:['ارسال ناموفق','danger','سرویس پیامک ارسال را رد کرده است. تنظیمات خط و اعتبار سرویس را بررسی کنید.'],
 UNKNOWN:['نتیجه ارسال نامشخص','warning','پاسخ قطعی دریافت نشده است. برای جلوگیری از پیام تکراری، ارسال مجدد خودکار انجام نمی‌شود.'],
 PENDING:['در صف ارسال','warning','پیام در صف ارسال قرار دارد.'],
 SENDING:['در حال ارسال','brand','در انتظار پاسخ سرویس پیامک هستیم.'],
 SKIPPED:['ارسال نشد','neutral','گیرنده یا تخصیص تغییر کرده، بار لغو شده یا مهلت ارسال گذشته است.'],
 NOT_CONFIGURED:['ارسال غیرفعال','warning','ارسال پیامک غیرفعال است یا کلید سرویس روی سرور پنل تنظیم نشده است.'],
 NOT_QUEUED:['ثبت نشده','neutral','برای این گیرنده پیامکی در صف ثبت نشده است. بارهای قدیمی ممکن است سابقه پیامک نداشته باشند.'],
 NO_NUMBER:['شماره معتبر ندارد','danger','شماره همراه معتبر برای این گیرنده ثبت نشده است.'],
};
function describe(status){return states[status]||['وضعیت دریافت نشده','neutral','برای دریافت وضعیت، جزئیات را باز کنید.'];}
const configErrors={SMS_DISABLED:'ارسال پیامک با تنظیم LOAD_SMS_ENABLED در API پنل غیرفعال شده است.',SMS_KEY_MISSING:'کلید NIAZPARDAZ_API_KEY به کانتینر API پنل نرسیده است. تأیید پترن‌ها جای تنظیم کلید روی سرور را نمی‌گیرد.',SMS_KEY_INVALID:'قالب کلید پیامک معتبر نیست؛ فاصله، خط جدید یا بک‌اسلش اضافی را از مقدار کلید حذف کنید.',SMS_SENDER_INVALID:'شماره خط ارسال NIAZPARDAZ_SENDER باید فقط شامل ارقام شماره خط باشد.',SMS_URL_INVALID:'آدرس سرویس پیامک معتبر نیست. آدرس را بدون بک‌اسلش و با https:// در NIAZPARDAZ_BASE_URL وارد کنید.'};
export function LoadSmsBadge({value,onClick,recipient,showRecipient=false}){
 const [title,tone]=describe(value?.status);
 return <button type="button" className="load-sms-badge" onClick={onClick} aria-label={`وضعیت پیامک ${recipient}: ${title}`}><Badge tone={tone}>{showRecipient?`${recipient}: `:'پیامک: '}{title}</Badge></button>;
}
export default function LoadSmsStatus({load,onClose,onUpdated}){
 const[data,setData]=useState(load.sms),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 useEffect(()=>{let alive=true,inflight=false;async function refresh(){if(inflight)return;inflight=true;setLoading(true);try{const result=await api.get(`/loads/${load.id}`);if(alive){setData(result.item.sms);setError('');onUpdated(result.item);}}catch(e){if(alive)setError(e.message||'دریافت وضعیت پیامک انجام نشد.');}finally{inflight=false;if(alive)setLoading(false);}}
 void refresh();const resume=()=>{if(document.visibilityState==='visible')void refresh();};const timer=setInterval(resume,5000);window.addEventListener('focus',resume);return()=>{alive=false;clearInterval(timer);window.removeEventListener('focus',resume);};},[load.id,onUpdated]);
 return <Modal open title="وضعیت ارسال پیامک" subtitle={`${load.customerName} · ${load.vehicleName}`} onClose={onClose}><div className="load-sms-grid">{[['customer','امدادخواه'],['driver','امدادگر']].map(([role,label])=>{const value=data?.[role],[title,tone,detail]=describe(value?.status);return <section className="load-sms-card" key={role} aria-label={`پیامک ${label}`}><header><h3>{label}</h3><Badge tone={tone}>{title}</Badge></header>{value?.phone&&<p dir="ltr">{value.phone}</p>}<p>{configErrors[value?.errorCode]||detail}</p>{value?.updatedAt&&<small>آخرین وضعیت: {jalaliDateTimeLabel(value.updatedAt)}</small>}{value?.providerId&&<small>کد پیگیری سرویس: <bdi>{value.providerId}</bdi></small>}</section>;})}</div>{error&&<p className="banner danger" role="alert">{error}</p>}<p className="muted" role="status">{loading?'در حال به‌روزرسانی…':'وضعیت هر ۵ ثانیه به‌روز می‌شود.'}</p></Modal>;
}
