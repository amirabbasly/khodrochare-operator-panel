'use strict';
const {z}=require('zod');const {parse}=require('../utils/validation');
const {normalizePhone}=require('./rescuerMerge');const {createAreaMatcher,normalize}=require('./coverageMatching');
const geography=require('./iranGeography');
const cityKey=value=>geography.canonicalCity(String(value||'').trim()).replace(/[آأإ]/g,'ا');
const citySql=[['استان ',''],['شهرستان ',''],['شهر ',''],['ي','ی'],['ك','ک'],['آ','ا'],['أ','ا'],['إ','ا'],[' ',''],['‌','']].reduce((sql,[from,to])=>`REPLACE(${sql},'${from}','${to}')`,"COALESCE(CASE WHEN al.activity_city IS NULL OR al.activity_city='' THEN c.name ELSE al.activity_city END,'')");
async function suggest(db,actor,input){
 const query=parse(z.object({cityName:z.string().trim().min(1).max(100),zoneName:z.string().trim().max(100).default(''),address:z.string().trim().max(500).default(''),q:z.string().trim().max(100).default(''),loadType:z.enum(['transport','onsite_repair','garage_dispatch']).default('transport')}),input);
 const local=await db.many(`SELECT r.*,al.app_user_id,c.name AS city_name,z.name AS zone_name FROM rescuers r LEFT JOIN rescuer_app_links al ON al.rescuer_id=r.id LEFT JOIN cities c ON c.id=r.city_id LEFT JOIN zones z ON z.id=r.zone_id WHERE r.is_active=TRUE`);
 const groups=new Map();for(const row of local){const phone=normalizePhone(row.phone);if(phone&&!groups.has(phone))groups.set(phone,row);}
 let origin=null,catalog,warning='',page=1;const items=[];
 try{while(true){const result=await require('./superAppClient').callOperator(actor,'/driver-suggestions?'+new URLSearchParams({...query,page:String(page)}));origin=result.origin;if(result.catalog)catalog=result.catalog;for(const item of result.items){const matching=groups.get(normalizePhone(item.phone));items.push({...item,id:matching?.id||item.id,source:'application',workingHours:require('./workingHours').decodeHours(matching?.working_hours)});}if(items.length>=20||page>=result.pagination.totalPages)break;page++;}}
 catch(error){warning=error.message||'بررسی وضعیت اپلیکیشن ممکن نشد.';}
 const matcher=catalog?createAreaMatcher(catalog):null;if(!origin)origin=matcher?.resolve(query)||{city:query.cityName,name:query.zoneName||query.address||'',recognized:false};
 const stats=await db.many("SELECT rescuer_id,SUM(CASE WHEN status='confirmed' THEN 1 ELSE 0 END)::int AS confirmed,SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END)::int AS cancelled FROM loads GROUP BY rescuer_id");
 const selectedPhones=new Set(items.map(v=>normalizePhone(v.phone)).filter(Boolean));
 for(const row of local){if(row.app_user_id||selectedPhones.has(normalizePhone(row.phone))||cityKey(row.city_name)!==cityKey(query.cityName))continue;
  if(query.loadType==='transport'&&!['transport','both'].includes(row.work_type)||query.loadType!=='transport'&&!['onsite_repair','both','garage'].includes(row.work_type))continue;
  const fullName=[row.first_name,row.last_name].filter(Boolean).join(' ');if(query.q&&!normalize(fullName+' '+row.phone).includes(normalize(query.q)))continue;
  const match=!query.zoneName&&!query.address?{priority:1,proximityRank:99,reason:'هم‌شهر؛ محدوده دقیق وارد نشده است'}:matcher?.match(query,{activityDistrict:row.zone_name,activityCity:row.city_name})||{priority:normalize(row.zone_name)&&normalize(query.zoneName+' '+query.address).includes(normalize(row.zone_name))?2:0,proximityRank:99,reason:'تطبیق نام محدوده ثبت‌شده در پنل'};
  if(!match.priority)continue;const history=stats.find(v=>v.rescuer_id===row.id)||{confirmed:0,cancelled:0},samples=Number(history.confirmed)+Number(history.cancelled);
  items.push({...match,id:row.id,fullName,phone:row.phone,vehicle:row.vehicle,plate:row.plate,zoneName:row.zone_name,declaredCoverage:row.zone_name,source:'panel',workingHours:require('./workingHours').decodeHours(row.working_hours),needsLocationConfirmation:true,rating:samples?Math.round(Number(history.confirmed)*50/samples)/10:null,ratingSamples:samples});
 }
 items.sort((a,b)=>b.priority-a.priority||(a.proximityRank??99)-(b.proximityRank??99)||(b.rating??-1)-(a.rating??-1));
 return {origin,items:items.slice(0,30),source:'application',appAvailabilityUnavailable:!!warning,warning};
}
module.exports={cityKey,citySql,suggest};
