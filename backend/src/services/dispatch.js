'use strict';
const normalize=s=>String(s||'').replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/[\s‌\-،,]+/g,'').toLowerCase();
const distance=(a,b)=>{const r=Math.PI/180,dlat=(b.latitude-a.latitude)*r,dlon=(b.longitude-a.longitude)*r;return 6371*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(dlat/2)**2+Math.cos(a.latitude*r)*Math.cos(b.latitude*r)*Math.sin(dlon/2)**2)));};
function matchRegion(regions,text,city){const value=normalize(text);return regions.filter(r=>!city||normalize(r.city)===normalize(city)).flatMap(r=>[r.name,...r.aliases.split(/[،,\n]/)].filter(Boolean).map(alias=>({r,alias:normalize(alias)}))).filter(v=>v.alias&&value.includes(v.alias)).sort((a,b)=>b.alias.length-a.alias.length)[0]?.r||null;}
function rankRescuers(rows,regions,{address,cityName,zoneName,loadType},availability=new Map()){
 const origin=matchRegion(regions,[zoneName,address].filter(Boolean).join(' '),cityName);
 const items=rows.filter(row=>row.isActive&&row.busyCount===0&&(!row.appUserId||(availability.get(row.appUserId)?.eligible===true&&availability.get(row.appUserId)?.services?.includes(loadType==='transport'?'TOWING':'REPAIR')))).filter(row=>(row.workTypes||[row.workType]).some(type=>loadType==='transport'?['transport','both'].includes(type):['onsite_repair','both','garage'].includes(type))).map(row=>{
  const region=matchRegion(regions,row.appDistrict||row.zoneName,row.appCity||row.cityName);
  if(cityName&&normalize(row.appCity||row.cityName)!==normalize(cityName))return null;
  const samples=row.stats.confirmed+row.stats.cancelled,rating=samples?Math.round(5*row.stats.confirmed/samples*10)/10:null;
  const km=origin&&region?Math.round(distance(origin,region)*10)/10:null;
  return {...row,distanceKm:km,rating,ratingSamples:samples,matchedRegion:region?.name||null,reason:km===null?'موقعیت محدوده ثبت نشده':km===0?'در محدوده درخواست':`حدود ${km.toLocaleString('fa-IR')} کیلومتر تا مرکز محدوده`};
 }).filter(Boolean).sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity)||(b.rating??-1)-(a.rating??-1)||a.id-b.id);
 return {origin:origin?{name:origin.name,city:origin.city}:null,items:items.slice(0,20),unknownLocation:items.filter(v=>v.distanceKm===null).length};
}
module.exports={normalize,distance,matchRegion,rankRescuers};
