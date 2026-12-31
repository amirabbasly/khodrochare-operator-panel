'use strict';
const {z}=require('zod');
const {parse}=require('../utils/validation');
const {cityKey,createAreaMatcher}=require('./coverageMatching');
const {decodeHours}=require('./workingHours');
function rankWorkshops(rows,query,catalog){
 const matcher=catalog?createAreaMatcher(catalog):null;
 return rows.filter(row=>row.kind==='WORKSHOP'&&row.is_active&&cityKey(row.city)===cityKey(query.cityName)).map(row=>{
  // Resolve the most specific neighborhood from the address before a broad district.
  const location=matcher?.resolve({cityName:row.city,zoneName:'',address:row.address});
  const district=location?.recognized?location.name:row.district;
  const match=matcher?.match(query,{activityDistrict:district,activityCity:row.city});
  return {id:row.id,name:row.name,phone:row.phone,landline:row.landline,city:row.city,district:row.district,address:row.address,services:row.services,workingHours:decodeHours(row.working_hours),priority:match?.priority||0,proximityRank:match?.proximityRank??99,reason:match?.priority?match.reason:'هم‌شهر؛ نزدیکی این نشانی مشخص نیست',locationKnown:!!location?.recognized};
 }).sort((a,b)=>b.priority-a.priority||a.proximityRank-b.proximityRank||a.id-b.id);
}
async function suggestWorkshops(db,actor,input){
 const query=parse(z.object({cityName:z.string().trim().min(1).max(100),zoneName:z.string().trim().max(100).default(''),address:z.string().trim().max(500).default('')}),input);
 let catalog=null,warning='';
 try{const result=await require('./superAppClient').callOperator(actor,'/driver-suggestions?'+new URLSearchParams({...query,loadType:'garage_dispatch'}));catalog=result.catalog;}
 catch{warning='دیتابیس پوشش مناطق اپلیکیشن در دسترس نیست؛ فقط تعمیرگاه‌های هم‌شهر نمایش داده می‌شوند.';}
 const rows=await db.many("SELECT * FROM partner_locations WHERE kind='WORKSHOP' AND is_active=TRUE");
 const ranked=rankWorkshops(rows,query,catalog),known=ranked.filter(row=>row.priority>0),items=(known.length?known:ranked).slice(0,20);
 return {items,origin:catalog?createAreaMatcher(catalog).resolve(query):null,rankingBasis:'neighborhood_adjacency',proximityKnown:known.length>0,warning:warning||(!known.length?'نزدیکی این آدرس در داده‌های مناطق مشخص نیست؛ فهرست زیر فقط تعمیرگاه‌های هم‌شهر است.':'')};
}
module.exports={rankWorkshops,suggestWorkshops};
