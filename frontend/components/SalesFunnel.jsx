'use client';
import {faNumber} from '@/lib/format';
import {Card} from './ui';
export default function SalesFunnel({totals}){
 const steps=[['ثبت شده',totals.loads],['تأیید شده',totals.confirmed],['تکمیل شده',totals.completed||0],['پرداخت شده',totals.completedPaid||0]];
 return <Card title="قیف فروش" hint="تکمیل: بار تأییدشده با پیگیری انجام‌شده؛ پرداخت: تسویه سهم شرکت برای همان بار تکمیل‌شده."><ol className="sales-funnel">{steps.map(([label,value],index)=><li key={label}><div><strong>{label}</strong><b>{faNumber(value)}</b></div><div className="funnel-track"><span style={{width:`${totals.loads?100*value/totals.loads:0}%`}}/></div><small>{index===0?'کل بارهای بازه':`${faNumber(steps[index-1][1]?Math.round(100*value/steps[index-1][1]):0)}٪ از مرحله قبل`}</small></li>)}</ol></Card>;
}
