'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {api} from '@/lib/api';
import {Card,Loader,Badge} from '@/components/ui';
import {formatAmount} from '@/lib/money';
import {faDate} from '@/lib/format';
import '../finance.css';
const labels={PENDING:'در انتظار پرداخت',PAID:'پرداخت‌شده',EXPIRED:'منقضی‌شده',FAILED:'ناموفق'};
export default function FinancePaymentDetail(){const {id}=useParams();const [item,setItem]=useState(null),[error,setError]=useState(''),[copied,setCopied]=useState(false);
 useEffect(()=>{if(!id)return;let alive=true;const refresh=()=>api.get(`/finance/payment-links/${encodeURIComponent(id)}`).then(data=>{if(alive)setItem(data.item)}).catch(e=>{if(alive)setError(e.message)});void refresh();const timer=setInterval(refresh,15000);return()=>{alive=false;clearInterval(timer)}},[id]);
 async function copy(){if(!item?.paymentUrl)return;try{await navigator.clipboard.writeText(item.paymentUrl);setCopied(true);setTimeout(()=>setCopied(false),1800)}catch{setError('کپی خودکار ممکن نشد؛ لینک را دستی انتخاب کنید.')}}
 if(error)return <div className="finance-page" dir="rtl"><p className="banner danger">{error}</p><Link className="btn btn-outline" href="/finance">بازگشت به مالی</Link></div>;
 if(!item)return <Loader/>;
 const state=item.status==='PENDING'&&new Date(item.expiresAt)<=new Date()?'EXPIRED':item.status;
 return <div className="finance-page" dir="rtl"><div className="page-heading"><div><Link href="/finance" className="finance-back">← بازگشت به فهرست مالی</Link><h1>جزئیات لینک پرداخت</h1><p>شناسه: <bdi>{item.id}</bdi></p></div><Badge tone={state==='PAID'?'success':state==='PENDING'?'warning':'neutral'}>{labels[state]||state}</Badge></div>
 <Card title="مشخصات پرداخت"><dl className="finance-detail-grid"><div><dt>امدادگر</dt><dd>{item.driverName}</dd></div><div><dt>شماره همراه</dt><dd dir="ltr">{item.phone}</dd></div><div><dt>مبلغ</dt><dd>{formatAmount(item.amountToman)} تومان</dd></div><div><dt>شرح</dt><dd>{item.note}</dd></div><div><dt>ایجادکننده</dt><dd>{item.createdByName}</dd></div><div><dt>زمان ساخت</dt><dd>{faDate(item.createdAt)}</dd></div><div><dt>مهلت پرداخت</dt><dd>{faDate(item.expiresAt)}</dd></div><div><dt>زمان پرداخت</dt><dd>{item.paidAt?faDate(item.paidAt):'—'}</dd></div><div><dt>وضعیت درگاه</dt><dd>{item.gatewayStatus||'ثبت نشده'}</dd></div><div><dt>کد پیگیری درگاه</dt><dd><bdi>{item.refId||'—'}</bdi></dd></div><div><dt>وضعیت پیامک</dt><dd>{item.sms?.status==='SENT'?'ارسال شد':item.sms?'ارسال ناموفق':'نامشخص'}</dd></div><div><dt>شناسه پیامک</dt><dd><bdi>{item.sms?.provider_id||item.sms?.providerId||'—'}</bdi></dd></div></dl>
 {item.paymentUrl&&<div className="finance-link-tools"><label>لینک امن پرداخت<input readOnly value={item.paymentUrl} dir="ltr" onFocus={e=>e.target.select()}/></label><button className="btn btn-outline" onClick={copy}>{copied?'کپی شد':'کپی لینک'}</button><a className="btn btn-primary" href={item.paymentUrl} target="_blank" rel="noreferrer">بازکردن درگاه</a></div>}
 {state==='PAID'&&<p className="banner success">پرداخت توسط درگاه تأیید شده و این لینک بسته شده است.</p>}{state==='EXPIRED'&&<p className="banner warning">مهلت این لینک تمام شده است.</p>}
 </Card></div>;
}
