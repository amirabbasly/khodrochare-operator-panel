'use strict';
const config=require('../config');
function mobile(value=''){
 let number=String(value).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s()-]/g,'');
 number=number.replace(/^(?:\+98|0098|98)(9\d{9})$/,'0$1');return /^09\d{9}$/.test(number)?number:null;
}
const clean=(value,max)=>String(value||'').replace(/[\r\n\t]+/g,' ').slice(0,max);
function messages(load){
 const name=clean(load.customer_name,120),driver=clean(load.rescuer_name,120);
 const closing='برای استفاده از مزایا و تخفیفات ویژه، اپلیکیشن را دانلود کنید.';
 return {
  customer:`${name} عزیز، از اعتماد شما و استفاده از خدمات خودرو چاره سپاسگزاریم. سوپراپلیکیشن خودرو چاره را از تمامی بازارهای اپلیکیشن دانلود کنید. لینک دانلود مستقیم: https://khodrochare.ir/app ${closing}`,
  driver:`${driver||'امدادگر'} عزیز، از همکاری شما با خودرو چاره سپاسگزاریم. اطلاعات امدادخواه: نام: ${name} شماره تماس: ${load.customer_phone} خودرو: ${clean(load.vehicle_name,120)} مشکل خودرو: ${clean(load.car_problem,200)} نشانی: ${clean(load.address,500)||'ثبت نشده'} دانلود اپلیکیشن سفیران خودرو چاره: https://khodrochare.ir/safir ${closing}`,
 };
}
async function enqueueLoadSms(db,loadId,{customer=true}={}){
 const load=await db.one('SELECT l.*, r.phone AS rescuer_phone FROM loads l LEFT JOIN rescuers r ON r.id=l.rescuer_id WHERE l.id=$1',[loadId]);
 if(!load||load.status==='cancelled')return;
 const texts=messages(load),recipients=[...(customer?[['customer',mobile(load.customer_phone)]]:[]),['driver',mobile(load.rescuer_phone)]];
 for(const [role,phone] of recipients)if(phone)await db.query('INSERT INTO load_sms_outbox(load_id,recipient_role,phone,message) VALUES($1,$2,$3,$4) ON CONFLICT(load_id,recipient_role,phone) DO NOTHING',[loadId,role,phone,texts[role]]);
}
function createLoadSmsWorker(db,{settings=config.loadSms,send}={}){
 settings={...config.loadSms,...settings};
 let running=false;
 send ||= async(phone,message)=>{
  const result=await require('./smsHttps').createHttpsSmsClient(settings.key,{baseUrl:settings.baseUrl,timeout:10000}).send(settings.sender,phone,message);
    const resultCode=Number(result?.resultCode),batchSmsId=Number(result?.batchSmsId);
    if(resultCode!==0||!(batchSmsId>0)){const error=new Error('REJECTED');error.definitelyRejected=Number.isFinite(resultCode)&&resultCode!==0;throw error;}
    return String(batchSmsId);
 };
 return async function flush(){
  if(running||!require('../check-load-sms').diagnoseSms(settings).ready)return;running=true;
  try{
   // A crash after provider acceptance is ambiguous: do not resend automatically.
   await db.query("UPDATE load_sms_outbox SET status='UNKNOWN',error_code='INTERRUPTED',updated_at=NOW() WHERE status='SENDING' AND updated_at < $1",[new Date(Date.now()-120000)]);
   const rows=await db.many("SELECT * FROM load_sms_outbox WHERE status='PENDING' ORDER BY created_at,id LIMIT 20");
   for(const row of rows){
    const owned=await db.one("UPDATE load_sms_outbox SET status='SENDING',updated_at=NOW() WHERE id=$1 AND status='PENDING' RETURNING id",[row.id]);if(!owned)continue;
    // Do not notify a former assignee or dispatch a cancelled/deleted load.
    const current=await db.one('SELECT l.*,r.phone AS rescuer_phone FROM loads l LEFT JOIN rescuers r ON r.id=l.rescuer_id WHERE l.id=$1',[row.load_id]);
    if(!current||current.status==='cancelled'||row.recipient_role==='driver'&&mobile(current.rescuer_phone)!==row.phone||row.recipient_role==='customer'&&mobile(current.customer_phone)!==row.phone||Date.now()-Date.parse(row.created_at)>86400000){await db.query("UPDATE load_sms_outbox SET status='SKIPPED',updated_at=NOW() WHERE id=$1",[row.id]);continue;}
    try{const text=messages(current)[row.recipient_role];await db.query('UPDATE load_sms_outbox SET message=$2 WHERE id=$1',[row.id,text]);const id=await send(row.phone,text);await db.query("UPDATE load_sms_outbox SET status='SENT',provider_id=$2,error_code=NULL,updated_at=NOW() WHERE id=$1",[row.id,id]);}
    catch(error){await db.query('UPDATE load_sms_outbox SET status=$2,error_code=$3,updated_at=NOW() WHERE id=$1',[row.id,error.definitelyRejected?'FAILED':'UNKNOWN',error.definitelyRejected?'PROVIDER_REJECTED':'DELIVERY_UNCERTAIN']);}
   }
  }finally{running=false;}
 };
}
async function loadSmsStatuses(db,loads,settings=config.loadSms){
 const configuration=require('../check-load-sms').diagnoseSms({...config.loadSms,...settings});
 const summaries=new Map();if(!loads.length)return summaries;
 const rows=await db.many(`SELECT load_id,recipient_role,phone,status,provider_id,error_code,updated_at,created_at FROM load_sms_outbox WHERE load_id IN (${loads.map((_,i)=>'$'+(i+1)).join(',')}) ORDER BY id DESC`,loads.map(load=>load.id));
 for(const load of loads){
  const result={};for(const role of ['customer','driver']){
   const phone=mobile(role==='customer'?load.customer_phone:load.rescuer_phone),row=rows.find(item=>item.load_id===load.id&&item.recipient_role===role&&item.phone===phone);
   let status=row?.status||(phone?'NOT_QUEUED':'NO_NUMBER');
   if(status==='PENDING'&&Date.now()-Date.parse(row.created_at)>86400000)status='SKIPPED';
   else if(status==='PENDING'&&!configuration.ready)status='NOT_CONFIGURED';
   result[role]={status,phone,updatedAt:row?.updated_at||null,providerId:row?.provider_id||null,errorCode:status==='NOT_CONFIGURED'?configuration.errorCode:(row?.error_code||null)};
  }summaries.set(load.id,result);
 }return summaries;
}
module.exports={mobile,messages,enqueueLoadSms,createLoadSmsWorker,loadSmsStatuses};
