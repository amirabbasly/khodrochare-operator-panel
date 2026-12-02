'use client';
import './working-hours.css';
const days=['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
const defaults=()=>days.map((_,day)=>({day,closed:day===6,allDay:false,start:'09:00',end:'18:00'}));
export function HoursSummary({value}){
 if(!value)return <p className="text-muted">ساعت کاری ثبت نشده</p>;
 return <details className="hours-summary"><summary>مشاهده ساعت کاری</summary><ul>{[...value].sort((a,b)=>a.day-b.day).map(row=><li key={row.day}><span>{days[row.day]}</span><strong>{row.closed?'تعطیل':row.allDay?'۲۴ ساعته':`${row.start} تا ${row.end}${row.end<row.start?' روز بعد':''}`}</strong></li>)}</ul></details>;
}
export default function WorkingHours({value,onChange,disabled=false}){
 function change(day,key,next){onChange(value.map(row=>row.day===day?{...row,[key]:next}:row));}
 return <fieldset className="working-hours full" disabled={disabled}><legend>ساعت کاری هفتگی</legend><label className="checkbox-row"><input type="checkbox" checked={!!value} onChange={e=>onChange(e.target.checked?defaults():null)}/> ثبت برنامه کاری (به وقت ایران)</label>{value&&<><p className="text-muted">برای شیفت شب، ساعت پایان را در روز بعد در نظر بگیرید.</p><div className="hours-grid">{[...value].sort((a,b)=>a.day-b.day).map(row=><div className="hours-row" key={row.day}><strong>{days[row.day]}</strong><label><input type="checkbox" checked={row.closed} onChange={e=>change(row.day,'closed',e.target.checked)}/> تعطیل</label><label><input type="checkbox" checked={row.allDay} disabled={row.closed} onChange={e=>change(row.day,'allDay',e.target.checked)}/> ۲۴ ساعته</label><label>از<input aria-label={`شروع ${days[row.day]}`} type="time" value={row.start} disabled={row.closed||row.allDay} onChange={e=>change(row.day,'start',e.target.value)} required/></label><label>تا<input aria-label={`پایان ${days[row.day]}`} type="time" value={row.end} disabled={row.closed||row.allDay} onChange={e=>change(row.day,'end',e.target.value)} required/></label></div>)}</div></>}</fieldset>;
}
