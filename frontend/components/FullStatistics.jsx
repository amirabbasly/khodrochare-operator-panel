'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {api} from '@/lib/api';
import {faNumber,todayISO,addDaysISO} from '@/lib/format';
import {Card,Loader} from './ui';
const categories={zones:'آمار محدوده‌ها',cities:'آمار شهرها',cancelReasons:'دلایل کنسلی',problems:'مشکلات خودرو',rescuers:'آمار امدادگران'};
export default function FullStatistics({category='zones',from,to}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[page,setPage]=useState(1),[search,setSearch]=useState('');
 useEffect(()=>{const c=new AbortController();api.get('/stats/overview',{from:from||addDaysISO(todayISO(),-29),to:to||todayISO()},{signal:c.signal}).then(setData).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[from,to]);
 const rows=(data?.[category]||[]).filter(v=>String(v.name||v.fullName||v.reason||v.problem||'').includes(search)),items=rows.slice((page-1)*20,page*20);
 return <><header className="page-header"><h1 className="page-title">{categories[category]||categories.zones}</h1><Link href="/dashboard" className="btn btn-outline">بازگشت به داشبورد</Link></header>{error?<p role="alert">{error}</p>:!data?<Loader/>:<Card title={`${faNumber(rows.length)} نتیجه`}><label>جست‌وجو<input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><div className="table-wrap"><table className="data"><thead><tr><th>عنوان</th><th>کل بارها</th><th>تأیید</th><th>کنسلی</th></tr></thead><tbody>{items.map((v,index)=><tr key={v.id||v.reason||v.problem||index}><td>{v.name||v.fullName||v.reason||v.problem}</td><td>{faNumber(v.total)}</td><td>{v.confirmed===undefined?'—':faNumber(v.confirmed)}</td><td>{v.cancelled===undefined?'—':faNumber(v.cancelled)}</td></tr>)}</tbody></table></div>{!rows.length&&<p>آماری در این بازه وجود ندارد.</p>}<div className="page-actions"><button className="btn btn-outline" disabled={page<=1} onClick={()=>setPage(v=>v-1)}>قبلی</button><span>{faNumber(page)} / {faNumber(Math.max(1,Math.ceil(rows.length/20)))}</span><button className="btn btn-outline" disabled={page*20>=rows.length} onClick={()=>setPage(v=>v+1)}>بعدی</button></div></Card>}</>;
}
