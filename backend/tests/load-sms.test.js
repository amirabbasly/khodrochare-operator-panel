'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {bootstrap,tokenFor,shutdown,request}=require('./helpers');
const {enqueueLoadSms,createLoadSmsWorker,mobile,messages,loadSmsStatuses}=require('../src/services/loadSms');
let app,db,token,loadId,rescuerId;
test.before(async()=>{({app,db}=await bootstrap());token=await tokenFor(app,'admin','admin12345','admin');rescuerId=(await db.one('SELECT id FROM rescuers LIMIT 1')).id;await db.query('UPDATE rescuers SET phone=$2 WHERE id=$1',[rescuerId,'09121112222']);});
test.after(shutdown);
test('mobile normalization and both SMS templates contain the requested recipients, thanks and links',()=>{
 assert.equal(mobile('+98 912 111 2222'),'09121112222');assert.equal(mobile('۰۹۱۲۱۱۱۲۲۲۲'),'09121112222');assert.equal(mobile('02191006662'),null);
 const text=messages({customer_name:'مشتری',customer_phone:'09123334444',rescuer_name:'امدادگر',vehicle_name:'تیبا',car_problem:'استارت',address:'مرزداران'});
 assert.match(text.driver,/09123334444/);assert.match(text.driver,/مرزداران/);assert.match(text.driver,/https:\/\/khodrochare.ir\/safir/);assert.match(text.customer,/تمامی بازارهای اپلیکیشن/);assert.match(text.customer,/https:\/\/khodrochare.ir\/app/);for(const value of Object.values(text)){assert.match(value,/سپاسگزاریم/);assert.ok(value.endsWith('برای استفاده از مزایا و تخفیفات ویژه، اپلیکیشن را دانلود کنید.'));}
 assert.equal(text.driver,'امدادگر عزیز، از همکاری شما با خودرو چاره سپاسگزاریم. اطلاعات امدادخواه: نام: مشتری شماره تماس: 09123334444 خودرو: تیبا مشکل خودرو: استارت نشانی: مرزداران دانلود اپلیکیشن سفیران خودرو چاره: https://khodrochare.ir/safir برای استفاده از مزایا و تخفیفات ویژه، اپلیکیشن را دانلود کنید.');
 assert.equal(text.customer,'مشتری عزیز، از اعتماد شما و استفاده از خدمات خودرو چاره سپاسگزاریم. سوپراپلیکیشن خودرو چاره را از تمامی بازارهای اپلیکیشن دانلود کنید. لینک دانلود مستقیم: https://khodrochare.ir/app برای استفاده از مزایا و تخفیفات ویژه، اپلیکیشن را دانلود کنید.');
});
test('new-load HTTP saves two durable messages; edits and duplicate enqueue do not send twice',async()=>{
 const cityId=(await db.one('SELECT id FROM cities LIMIT 1')).id;
 const response=await request(app).post('/api/loads').set('Authorization','Bearer '+token).send({vehicleName:'تیبا',confirmExistingCustomer:true,customerPhone:'09123334444',carProblem:'استارت',customerName:'مشتری تست',rescuerId,cityId,address:'مرزداران',status:'pending',followUp:'not_done'});
 assert.equal(response.status,201,JSON.stringify(response.body));loadId=response.body.item.id;
 const rows=await db.many('SELECT * FROM load_sms_outbox WHERE load_id=$1',[loadId]);assert.equal(rows.length,2);assert.equal(rows.find(row=>row.recipient_role==='driver').phone,'09121112222');
 await enqueueLoadSms(db,loadId);await request(app).patch('/api/loads/'+loadId).set('Authorization','Bearer '+token).send({description:'ویرایش'}).expect(200);assert.equal(Number(await db.scalar('SELECT COUNT(*) FROM load_sms_outbox WHERE load_id=$1',[loadId])),2);
 const calls=[],settings={enabled:true,key:'test'};const work=()=>createLoadSmsWorker(db,{settings,send:async(phone,text)=>{calls.push({phone,text});await new Promise(r=>setTimeout(r,5));return '123';}});
 await Promise.all([work()(),work()()]);await work()();assert.equal(calls.length,2);assert.ok((await db.many('SELECT * FROM load_sms_outbox WHERE load_id=$1',[loadId])).every(row=>row.status==='SENT'&&row.provider_id==='123'));
 const detail=await request(app).get('/api/loads/'+loadId).set('Authorization','Bearer '+token).expect(200);assert.equal(detail.body.item.sms.customer.status,'SENT');assert.equal(detail.body.item.sms.driver.status,'SENT');assert.equal(detail.body.item.sms.driver.providerId,'123');assert.equal(detail.body.item.sms.driver.message,undefined);
 const list=await request(app).get('/api/loads?limit=200').set('Authorization','Bearer '+token).expect(200);assert.equal(list.body.items.find(item=>item.id===loadId).sms.customer.status,'SENT');
 await request(app).get('/api/loads/'+loadId).expect(401);
});
test('disabled configuration preserves pending messages, stale assignees are skipped, uncertain sends never auto-repeat',async()=>{
 await db.query("UPDATE load_sms_outbox SET status='PENDING' WHERE load_id=$1",[loadId]);let sends=0;
 await createLoadSmsWorker(db,{settings:{enabled:true,key:''},send:async()=>{sends++;}})();assert.equal(sends,0);
 await db.query('UPDATE rescuers SET phone=$2 WHERE id=$1',[rescuerId,'09125556666']);
 const flush=createLoadSmsWorker(db,{settings:{enabled:true,key:'test'},send:async()=>{sends++;throw new Error('timeout after acceptance');}});await flush();await flush();assert.equal(sends,1);
 let rows=await db.many('SELECT * FROM load_sms_outbox WHERE load_id=$1',[loadId]);assert.equal(rows.find(row=>row.recipient_role==='customer').status,'UNKNOWN');assert.equal(rows.find(row=>row.recipient_role==='driver').status,'SKIPPED');
 await enqueueLoadSms(db,loadId,{customer:false});await db.query("UPDATE loads SET status='cancelled' WHERE id=$1",[loadId]);await flush();assert.equal(sends,1);
});
test('definite provider rejection is tracked without marking the SMS as sent',async()=>{
 await db.query("UPDATE loads SET status='pending' WHERE id=$1",[loadId]);await db.query("UPDATE load_sms_outbox SET status='PENDING' WHERE load_id=$1 AND recipient_role='customer'",[loadId]);
 await createLoadSmsWorker(db,{settings:{enabled:true,key:'test'},send:async()=>{const error=new Error('rejected');error.definitelyRejected=true;throw error;}})();
 assert.equal((await db.one("SELECT * FROM load_sms_outbox WHERE load_id=$1 AND recipient_role='customer'",[loadId])).status,'FAILED');
});
test('changing the assigned rescuer enqueues only the new driver, with no second customer message',async()=>{
 const next=(await db.one('SELECT id FROM rescuers WHERE id<>$1 LIMIT 1',[rescuerId])).id;await db.query('UPDATE rescuers SET phone=$2 WHERE id=$1',[next,'09127778888']);
 await request(app).patch('/api/loads/'+loadId).set('Authorization','Bearer '+token).send({rescuerId:next}).expect(200);
 const rows=await db.many('SELECT * FROM load_sms_outbox WHERE load_id=$1',[loadId]);assert.equal(rows.filter(row=>row.recipient_role==='customer').length,1);assert.equal(rows.find(row=>row.phone==='09127778888').status,'PENDING');
});
test('HTTPS transport uses the existing provider contract and returns its acknowledgement',async()=>{
 const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');let captured;
 const http=(url,options,callback)=>{const req=new EventEmitter();req.destroy=()=>{};req.end=body=>{captured={url:String(url),options,body:JSON.parse(body)};const response=new PassThrough();response.statusCode=200;callback(response);response.end(JSON.stringify({success:true,result:{resultCode:0,batchSmsId:12345}}));};return req;};
 const client=require('../src/services/smsHttps').createHttpsSmsClient('test-api-key',{timeout:100},http);
 const result=await client.send('10009611','09121112222','متن پیامک');assert.equal(result.batchSmsId,12345);assert.equal(captured.url,'https://login.niazpardaz.ir/api/v2/RestWebApi/SendBatchSms');assert.equal(captured.options.headers['X-API-Key'],'test-api-key');assert.deepEqual(captured.body,{fromNumber:'10009611',messageContent:'متن پیامک',toNumbers:'09121112222',isFlash:false});
});
test('status summaries distinguish disabled settings, uncertain/failed sends and changed assignees without exposing text',async()=>{
 const load=await db.one('SELECT l.*,r.phone AS rescuer_phone FROM loads l LEFT JOIN rescuers r ON r.id=l.rescuer_id WHERE l.id=$1',[loadId]);
 const current=(await loadSmsStatuses(db,[load],{enabled:true,key:'test'})).get(loadId);assert.equal(current.customer.status,'FAILED');assert.equal(current.driver.status,'PENDING');assert.equal(current.driver.phone,'09127778888');assert.equal(current.driver.message,undefined);
 assert.equal((await loadSmsStatuses(db,[load],{enabled:false,key:'test'})).get(loadId).driver.status,'NOT_CONFIGURED');
 await db.query("UPDATE load_sms_outbox SET status='UNKNOWN' WHERE load_id=$1 AND recipient_role='customer'",[loadId]);assert.equal((await loadSmsStatuses(db,[load],{enabled:false,key:''})).get(loadId).customer.status,'UNKNOWN');
 const old={...load,id:-1};assert.equal((await loadSmsStatuses(db,[old])).get(-1).customer.status,'NOT_QUEUED');assert.equal((await loadSmsStatuses(db,[{...old,rescuer_phone:null}])).get(-1).driver.status,'NO_NUMBER');
});
