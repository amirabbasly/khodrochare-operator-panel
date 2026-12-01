'use strict';
const {createHash,createHmac,randomUUID}=require('node:crypto');
const config=require('../config');
const {ApiError}=require('../utils/http');
async function callOperator(actor,path,{timeoutMs=20000,method='GET',body}={}){
 if(!config.superApp.secret||config.superApp.secret.length<32)throw new ApiError(503,'اتصال سوپر اپلیکیشن هنوز تنظیم نشده است.');
 const url=new URL(config.superApp.url);
 if(url.username||url.password||url.search||url.hash||!['https:','http:'].includes(url.protocol)||(url.protocol==='http:'&&!['localhost','127.0.0.1','app-api','superapp-api'].includes(url.hostname)))throw new ApiError(503,'آدرس اتصال امن معتبر نیست.');
 url.pathname=url.pathname.replace(/\/+$/,'')+'/api/v1/operator'+path.split('?')[0];url.search=path.includes('?')?path.slice(path.indexOf('?')):'';
 const time=String(Date.now()),nonce=randomUUID(),identity=Buffer.from(JSON.stringify({id:String(actor.id),role:actor.role,name:[actor.first_name,actor.last_name].filter(Boolean).join(' ')})).toString('base64url');
 const signature=createHmac('sha256',config.superApp.secret).update([method,url.pathname+url.search,time,nonce,identity,createHash('sha256').update(JSON.stringify(body??null)).digest('hex')].join('\n')).digest('hex');
 let response;try{response=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(timeoutMs),...(body?{body:JSON.stringify(body)}:{}),headers:{'Content-Type':'application/json','X-Operator-Time':time,'X-Operator-Nonce':nonce,'X-Operator-Actor':identity,'X-Operator-Signature':signature}});}catch{throw new ApiError(502,'ارتباط با اپلیکیشن برقرار نشد.');}
 if(!response.ok){const data=await response.json().catch(()=>null);throw new ApiError([400,403,404,409,503].includes(response.status)?response.status:502,typeof data?.error==='string'?data.error.slice(0,300):'دریافت اطلاعات اپلیکیشن انجام نشد.');}return response.json();
}
module.exports={callOperator};
