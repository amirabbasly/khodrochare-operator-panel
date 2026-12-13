'use client';
import {useRef,useState} from 'react';
import {api} from '@/lib/api';
import {Modal} from './ui';
import {HoursSummary} from './WorkingHours';
export default function SuggestedWorkshops({form}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[data,setData]=useState(null),[error,setError]=useState('');const lock=useRef(false);
 async function suggest(){if(lock.current)return;lock.current=true;setBusy(true);setOpen(true);setData(null);setError('');try{setData(await api.get('/partners/suggestions',{cityName:form.cityName,zoneName:form.zoneName,address:form.address}));}catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}}
 return <div className="field full"><button type="button" className="btn btn-outline" disabled={busy||!form.cityName.trim()||!(form.address.trim()||form.zoneName.trim())} onClick={suggest}>تعمیرگاه پیشنهادی</button><Modal open={open} title="تعمیرگاه‌های پیشنهادی" onClose={()=>setOpen(false)}>{busy?<p role="status">در حال بررسی تعمیرگاه‌های نزدیک…</p>:error?<p className="text-danger" role="alert">{error}</p>:data&&<><p className="text-muted">اولویت با تعمیرگاه‌های هم‌محله و سپس محله‌ها و محدوده‌های نزدیک است. این ترتیب بر اساس دیتابیس مناطق است و فاصله مسیر رانندگی محسوب نمی‌شود.</p>{data.warning&&<p role="status">{data.warning}</p>}{!data.items.length&&<p>تعمیرگاه فعال در این شهر ثبت نشده است.</p>}<div className="dispatch-candidates">{data.items.map((item,index)=><article key={item.id}><div>{index===0&&data.proximityKnown&&<strong className="coverage-match-reason">پیشنهاد اول بر اساس محدوده</strong>}<h3>{item.name}</h3><p>{item.city} · {item.district}</p><p>{item.address}</p><p>{item.reason}</p>{item.services&&<p>خدمات: {item.services}</p>}<HoursSummary value={item.workingHours}/>{[item.phone,item.landline].filter(Boolean).map(number=><p key={number}><a className="btn btn-outline" href={`tel:${number}`} dir="ltr">{number}</a></p>)}</div></article>)}</div></>}</Modal></div>;
}
