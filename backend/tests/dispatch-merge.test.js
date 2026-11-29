'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {bootstrap,tokenFor,shutdown,request}=require('./helpers');
const {normalizePhone,mergeRescuers}=require('../src/services/rescuerMerge');
const {rankRescuers}=require('../src/services/dispatch');
let app,db,admin,operator;
test.before(async()=>{({app,db}=await bootstrap());admin=await tokenFor(app,'admin','admin12345','admin');operator=await tokenFor(app,'ali.rezaei','operator12345','operator');});
test.after(shutdown);
test('existing customer requires explicit confirmation and cancellation does not create a record',async()=>{
 const body={customerPhone:'09129990007',customerName:'مشتری تکراری',vehicleName:'پژو',carProblem:'خرابی',rescuerName:'امدادگر آزمایشی'};
 const first=await request(app).post('/api/loads').set('Authorization',`Bearer ${operator}`).send(body);assert.equal(first.status,201);
 const again=await request(app).post('/api/loads').set('Authorization',`Bearer ${operator}`).send(body);assert.equal(again.status,409);assert.equal(again.body.error.code,'DUPLICATE_CUSTOMER');
 assert.equal(Number(await db.scalar('SELECT COUNT(*) FROM loads WHERE customer_phone=$1',[body.customerPhone])),1);
 assert.equal((await request(app).post('/api/loads').set('Authorization',`Bearer ${operator}`).send({...body,confirmExistingCustomer:true})).status,201);
});
test('merge canonical phone variants preserves all loads, notes, app identity and archive; repeat is idempotent',async()=>{
 assert.equal(normalizePhone('+98 912 999 0008'),'09129990008');assert.equal(normalizePhone('۰۹۱۲۹۹۹۰۰۰۸'),'09129990008');
 const a=await db.one("INSERT INTO rescuers(first_name,last_name,phone,vehicle,plate,work_type,notes) VALUES('اول','آزمایش','09129990008','نیسان','الف','transport','یادداشت اول') RETURNING id");
 const b=await db.one("INSERT INTO rescuers(first_name,last_name,phone,vehicle,plate,work_type,notes) VALUES('دوم','آزمایش','+989129990008','تویوتا','ب','onsite_repair','یادداشت دوم') RETURNING id");
 await db.query("INSERT INTO loads(vehicle_name,customer_phone,car_problem,customer_name,rescuer_id,rescuer_name) VALUES('پژو','09129990009','خرابی','نمونه',$1,'نام تاریخی')",[b.id]);
 const drivers=[{id:'00000000-0000-4000-8000-000000000008',phone:'09129990008',fullName:'مالک نمونه',isActive:true,verificationStatus:'APPROVED'}];
 const result=await mergeRescuers(db,drivers,{id:1});assert.ok(result.merged>=1);assert.equal(result.linked,1);
 assert.equal(Number(await db.scalar('SELECT COUNT(*) FROM rescuers WHERE id=$1',[b.id])),0);
 assert.equal(Number(await db.scalar('SELECT rescuer_id FROM loads WHERE customer_phone=$1',['09129990009'])),a.id);
 const keep=await db.one('SELECT * FROM rescuers WHERE id=$1',[a.id]);assert.ok(keep.notes.includes('یادداشت دوم'));assert.equal(keep.work_type,'both');
 assert.deepEqual(JSON.parse(keep.merged_work_types),['transport','onsite_repair']);
 assert.equal((await db.one('SELECT * FROM rescuer_app_links WHERE rescuer_id=$1',[a.id])).verification_status,'APPROVED');
 assert.equal((await db.one('SELECT * FROM rescuer_merge_audit WHERE removed_id=$1',[b.id])).snapshot.includes('تویوتا'),true);
 assert.equal((await mergeRescuers(db,drivers,{id:1})).merged,0);
 const changedPhone='09129990018';await mergeRescuers(db,[{...drivers[0],phone:changedPhone}],{id:1});assert.equal((await db.one('SELECT * FROM rescuers WHERE id=$1',[a.id])).phone,changedPhone);
 assert.equal(Number(await db.scalar('SELECT rescuer_id FROM loads WHERE customer_phone=$1',['09129990009'])),a.id);
});
test('suggestions prioritize nearest free compatible rescuer and require live app eligibility',()=>{
 const regions=[{id:1,name:'جماران',city:'تهران',aliases:'جمـاران',latitude:35.81,longitude:51.46},{id:2,name:'نیاوران',city:'تهران',aliases:'نياوران',latitude:35.81,longitude:51.47},{id:3,name:'تجریش',city:'تهران',aliases:'',latitude:35.8,longitude:51.43}];
 const row=(id,zone,busy=0)=>({id,fullName:'امدادگر',cityName:'تهران',zoneName:zone,isActive:true,workType:'transport',busyCount:busy,stats:{confirmed:9,cancelled:1}});
 const options={address:'خیابان جماران',cityName:'تهران',loadType:'transport'};
 let value=rankRescuers([row(1,'نیاوران'),row(2,'تجریش'),row(3,'نیاوران',1)],regions,options);assert.equal(value.origin.name,'جماران');assert.deepEqual(value.items.map(v=>v.id),[1,2]);assert.equal(value.items[0].rating,4.5);
 value=rankRescuers([{...row(1,'نیاوران'),appUserId:'app'},row(2,'تجریش')],regions,options,new Map([['app',{eligible:false}]]));assert.deepEqual(value.items.map(v=>v.id),[2]);
 assert.equal(rankRescuers([row(1,'نامشخص')],regions,options).items[0].distanceKm,null);
 assert.equal(rankRescuers([{...row(1,'نیاوران'),workType:'garage',workTypes:['garage','transport']}],regions,options).items.length,1);
 assert.equal(rankRescuers([{...row(1,'نیاوران'),appUserId:'app'}],regions,options,new Map([['app',{eligible:true,services:['TOWING']}]] )).items.length,1);
 assert.equal(rankRescuers([{...row(1,'نیاوران'),appUserId:'app'}],regions,options,new Map([['app',{eligible:true,services:['REPAIR']}]] )).items.length,0);
});
test('region administration is restricted, supports updates and sales funnel is monotonic',async()=>{
 const body={city:'تهران',name:'محدوده تست',aliases:'نام جایگزین',latitude:35.8,longitude:51.4};
 assert.equal((await request(app).post('/api/dispatch/regions').set('Authorization',`Bearer ${operator}`).send(body)).status,403);
 assert.equal((await request(app).post('/api/dispatch/regions').set('Authorization',`Bearer ${admin}`).send(body)).status,201);
 assert.equal((await request(app).post('/api/rescuers/merge-duplicates').set('Authorization',`Bearer ${operator}`).send({})).status,403);
 assert.equal((await request(app).get('/api/rescuers/suggestions?cityName=تهران&zoneName=جماران&loadType=transport').set('Authorization',`Bearer ${operator}`)).status,200);
 const summary=await request(app).get('/api/stats/overview').set('Authorization',`Bearer ${operator}`);assert.equal(summary.status,200);const v=summary.body.totals;assert.ok(v.loads>=v.confirmed&&v.confirmed>=v.completed&&v.completed>=v.completedPaid);
});
test('admin sync reads every signed application page, imports new drivers once and refreshes verification in the unified list',async()=>{
 const {createServer}=require('node:http'),config=require('../src/config'),{createHash,createHmac}=require('node:crypto');
 const old={...config.superApp},calls=[];
 const drivers=[1,2].map(n=>({id:`00000000-0000-4000-8000-00000000001${n}`,phone:`0912777000${n}`,fullName:`امدادگر وارداتی ${n}`,vehicleType:'نیسان',vehiclePlate:'نمونه',services:['TOWING'],isActive:true,verificationStatus:'APPROVED',activityCity:'تهران',activityDistrict:'نیاوران'}));
 config.superApp.secret='test-only-signed-operator-secret-at-least-32-characters';
 const server=createServer((req,res)=>{const h=req.headers,actor=JSON.parse(Buffer.from(h['x-operator-actor'],'base64url').toString());assert.equal(actor.role,'admin');
  assert.equal(h['x-operator-signature'],createHmac('sha256',config.superApp.secret).update(['GET',req.url,h['x-operator-time'],h['x-operator-nonce'],h['x-operator-actor'],createHash('sha256').update('null').digest('hex')].join('\n')).digest('hex'));
  const url=new URL(req.url,'http://localhost');calls.push(url.pathname+url.search);res.setHeader('Content-Type','application/json');
  if(url.pathname.endsWith('/driver-verifications'))return res.end(JSON.stringify({items:[drivers[Number(url.searchParams.get('page'))-1]],pagination:{totalPages:2}}));
  return res.end(JSON.stringify({items:drivers.map(v=>({id:v.id,verificationStatus:v.verificationStatus,isActive:true,services:v.services}))}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));config.superApp.url=`http://127.0.0.1:${server.address().port}`;
 try{const result=await request(app).post('/api/rescuers/merge-duplicates').set('Authorization',`Bearer ${admin}`).send({});assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.created,2);assert.equal(result.body.linked,2);assert.equal(calls.filter(v=>v.includes('/driver-verifications?')).length,2);
  const list=await request(app).get('/api/rescuers?q=09127770001').set('Authorization',`Bearer ${admin}`);assert.equal(list.status,200);assert.equal(list.body.items.length,1);assert.equal(list.body.items[0].appVerified,true);
  const duplicate=await request(app).post('/api/rescuers').set('Authorization',`Bearer ${admin}`).send({firstName:'نام',lastName:'نمونه',phone:drivers[0].phone,vehicle:'خودرو',plate:'پلاک',workType:'transport'});assert.equal(duplicate.status,409);
 }finally{Object.assign(config.superApp,old);await new Promise(resolve=>server.close(resolve));}
});
