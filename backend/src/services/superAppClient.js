'use strict';
const {createHash,createHmac,randomUUID}=require('node:crypto');
const config=require('../config');
const {ApiError}=require('../utils/http');
async function callOperator(actor,path,{timeoutMs=20000,method='GET',body,rawBody,contentType}={}){
 if(!config.superApp.secret||config.superApp.secret.length<32)throw new ApiError(503,'اتصال سوپر اپلیکیشن هنوز تنظیم نشده است.');
 const url=new URL(config.superApp.url);
 if(url.username||url.password||url.search||url.hash||!['https:','http:'].includes(url.protocol)||(url.protocol==='http:'&&!['localhost','127.0.0.1','app-api','superapp-api'].includes(url.hostname)))throw new ApiError(503,'آدرس اتصال امن معتبر نیست.');
 url.pathname=url.pathname.replace(/\/+$/,'')+'/api/v1/operator'+path.split('?')[0];url.search=path.includes('?')?path.slice(path.indexOf('?')):'';
 const time=String(Date.now()),nonce=randomUUID(),identity=Buffer.from(JSON.stringify({id:String(actor.id),role:actor.role,name:[actor.first_name,actor.last_name].filter(Boolean).join(' ')})).toString('base64url');
 const signedBody=rawBody===undefined?body??null:null;
 const signature=createHmac('sha256',config.superApp.secret).update([method,url.pathname+url.search,time,nonce,identity,createHash('sha256').update(JSON.stringify(signedBody)).digest('hex')].join('\n')).digest('hex');
 const headers={'X-Operator-Time':time,'X-Operator-Nonce':nonce,'X-Operator-Actor':identity,'X-Operator-Signature':signature};
 if(rawBody!==undefined)headers['Content-Type']=contentType||'application/octet-stream';else headers['Content-Type']='application/json';
 let response;try{response=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(timeoutMs),...(rawBody!==undefined?{body:rawBody}:body!==undefined?{body:JSON.stringify(body)}:{}),headers});}catch{throw new ApiError(502,'ارتباط با اپلیکیشن برقرار نشد.');}
 if(!response.ok){const data=await response.json().catch(()=>null),message=typeof data?.error==='string'?data.error:data?.error?.message||data?.message;throw new ApiError(response.status>=400&&response.status<500||response.status===503?response.status:502,typeof message==='string'?message.slice(0,300):'دریافت اطلاعات اپلیکیشن انجام نشد.');}return response.json();
}
module.exports={callOperator};
