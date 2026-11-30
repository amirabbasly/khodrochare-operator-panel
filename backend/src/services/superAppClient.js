'use strict';
const {createHash,createHmac,randomUUID}=require('node:crypto');
const config=require('../config');
const {ApiError}=require('../utils/http');
async function callOperator(actor,path,{timeoutMs=20000}={}){
 if(!config.superApp.secret||config.superApp.secret.length<32)throw new ApiError(503,'اتصال سوپر اپلیکیشن هنوز تنظیم نشده است.');
 const url=new URL(config.superApp.url);
 if(url.username||url.password||url.search||url.hash||!['https:','http:'].includes(url.protocol)||(url.protocol==='http:'&&!['localhost','127.0.0.1','app-api','superapp-api'].includes(url.hostname)))throw new ApiError(503,'آدرس اتصال امن معتبر نیست.');
 url.pathname=url.pathname.replace(/\/+$/,'')+'/api/v1/operator'+path.split('?')[0];url.search=path.includes('?')?path.slice(path.indexOf('?')):'';
 const time=String(Date.now()),nonce=randomUUID(),identity=Buffer.from(JSON.stringify({id:String(actor.id),role:actor.role,name:[actor.first_name,actor.last_name].filter(Boolean).join(' ')})).toString('base64url');
 const signature=createHmac('sha256',config.superApp.secret).update(['GET',url.pathname+url.search,time,nonce,identity,createHash('sha256').update('null').digest('hex')].join('\n')).digest('hex');
 let response;try{response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(timeoutMs),headers:{'X-Operator-Time':time,'X-Operator-Nonce':nonce,'X-Operator-Actor':identity,'X-Operator-Signature':signature}});}catch{throw new ApiError(502,'ارتباط با اپلیکیشن برقرار نشد.');}
 if(!response.ok){if(response.status===503){const data=await response.json().catch(()=>null);throw new ApiError(503,typeof data?.error==='string'?data.error.slice(0,300):'سرویس اپلیکیشن آماده نیست.');}throw new ApiError(502,'دریافت اطلاعات اپلیکیشن انجام نشد.');}return response.json();
}
module.exports={callOperator};
