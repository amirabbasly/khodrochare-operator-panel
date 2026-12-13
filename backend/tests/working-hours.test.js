const test=require('node:test'),assert=require('node:assert/strict');
const {bootstrap,tokenFor,shutdown,request}=require('./helpers');
const {rankWorkshops}=require('../src/services/workshopSuggestions');
const hours=Array.from({length:7},(_,day)=>({day,closed:day===6,allDay:day===0,start:'20:00',end:'06:00'}));
let app,operator,db;
test.before(async()=>{({app,db}=await bootstrap());operator=await tokenFor(app,'ali.rezaei','operator12345','operator');});test.after(shutdown);
const headers=()=>({'Authorization':'Bearer '+operator});
const center={name:'مرکز ساعت کاری',kind:'WORKSHOP',phone:'09121112222',landline:'',city:'تهران',district:'غرب',address:'مرزداران خیابان نمونه',workingHours:hours};
test('weekly hours persist for workshops and dealers, validate, preserve legacy edits and allow clearing',async()=>{
 for(const kind of ['WORKSHOP','PARTS_DEALER']){
  const made=await request(app).post('/api/partners').set(headers()).send({...center,kind});assert.equal(made.status,201,JSON.stringify(made.body));assert.deepEqual(made.body.item.workingHours,hours);
  const updated=await request(app).patch('/api/partners/'+made.body.item.id).set(headers()).send({...center,kind,workingHours:undefined,version:0});assert.equal(updated.status,200,JSON.stringify(updated.body));assert.deepEqual(updated.body.item.workingHours,hours);
  const cleared=await request(app).patch('/api/partners/'+made.body.item.id).set(headers()).send({...center,kind,workingHours:null,version:1});assert.equal(cleared.status,200);assert.equal(cleared.body.item.workingHours,null);
 }
 for(const workingHours of [hours.slice(0,6),hours.map(row=>({...row,day:0})),hours.map(row=>({...row,start:'25:00'})),hours.map(row=>({...row,allDay:false,start:'09:00',end:'09:00'}))])assert.equal((await request(app).post('/api/partners').set(headers()).send({...center,workingHours})).status,400);
});
test('rescuer hours persist on creation/edit and appear for local and linked app suggestions',async()=>{
 const made=await request(app).post('/api/rescuers').set(headers()).send({firstName:'ساعت',lastName:'کاری',vehicle:'نیسان',plate:'۱۲۳',phone:'09127773333',cityName:'تهران',zoneName:'غرب',workType:'both',workingHours:hours});assert.equal(made.status,201,JSON.stringify(made.body));assert.deepEqual(made.body.item.workingHours,hours);
 const source=require('../src/services/superAppClient'),old=source.callOperator,catalog=require('../../../khodrochare-backend/src/operator/dispatch-area-data').buildCatalog();
 try{
  source.callOperator=async()=>({catalog,items:[],pagination:{totalPages:1}});
  const list=await request(app).get('/api/rescuers/suggestions').query({cityName:'تهران',zoneName:'مرزداران'}).set(headers());assert.equal(list.status,200);assert.deepEqual(list.body.items.find(row=>row.id===made.body.item.id).workingHours,hours);
  source.callOperator=async()=>({catalog,items:[{id:'app-user',appUserId:'app-user',phone:'09127773333',priority:4}],pagination:{totalPages:1}});
  const linked=await request(app).get('/api/rescuers/suggestions').query({cityName:'تهران',zoneName:'مرزداران'}).set(headers());assert.deepEqual(linked.body.items.find(row=>row.id===made.body.item.id).workingHours,hours);
 }finally{source.callOperator=old;}
 const updated=await request(app).patch('/api/rescuers/'+made.body.item.id).set(headers()).send({notes:'ویرایش بدون تغییر ساعت'});assert.deepEqual(updated.body.item.workingHours,hours);
 const cleared=await request(app).patch('/api/rescuers/'+made.body.item.id).set(headers()).send({workingHours:null});assert.equal(cleared.body.item.workingHours,null);
});
test('workshops rank exact addresses before nearby areas, exclude dealers, inactive and other cities',async()=>{
 const catalog=require('../../../khodrochare-backend/src/operator/dispatch-area-data').buildCatalog();
 const row={kind:'WORKSHOP',is_active:true,city:'تهران',district:'غرب',working_hours:JSON.stringify(hours)};
 const rows=[{...row,id:1,address:'پاسداران'},{...row,id:2,address:'مرزداران خیابان نمونه'},{...row,id:3,address:'غرب'},{...row,id:4,address:'مرزداران',kind:'PARTS_DEALER'},{...row,id:5,address:'مرزداران',is_active:false},{...row,id:6,address:'مرزداران',city:'کرج'}];
 const ranked=rankWorkshops(rows,{cityName:'تهران',zoneName:'',address:'مرزداران'},catalog);assert.equal(ranked[0].id,2);assert.equal(ranked.length,3);assert.deepEqual(ranked[0].workingHours,hours);assert.ok(ranked[0].priority>ranked.find(r=>r.id===3).priority);
 const made=await request(app).post('/api/partners').set(headers()).send(center);assert.equal(made.status,201);
 const source=require('../src/services/superAppClient'),old=source.callOperator;
 try{
  source.callOperator=async()=>({catalog});
  const response=await request(app).get('/api/partners/suggestions').query({cityName:'تهران',address:'مرزداران'}).set(headers());assert.equal(response.status,200,JSON.stringify(response.body));assert.equal(response.body.proximityKnown,true);assert.ok(response.body.items.some(r=>r.id===made.body.item.id));assert.deepEqual(response.body.items.find(r=>r.id===made.body.item.id).workingHours,hours);
  source.callOperator=async()=>{throw Error('offline');};
  const offline=await request(app).get('/api/partners/suggestions').query({cityName:'تهران',address:'مرزداران'}).set(headers());assert.equal(offline.status,200);assert.equal(offline.body.proximityKnown,false);assert.ok(offline.body.warning);
 }finally{source.callOperator=old;}
 assert.equal((await request(app).get('/api/partners/suggestions').query({cityName:'تهران'})).status,401);
});
