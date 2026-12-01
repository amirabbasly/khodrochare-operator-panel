const test=require('node:test'),assert=require('node:assert/strict');const {bootstrap,tokenFor,shutdown,request}=require('./helpers');let app,operator,admin;
test.before(async()=>{({app}=await bootstrap());operator=await tokenFor(app,'ali.rezaei','operator12345','operator');admin=await tokenFor(app,'admin','admin12345','admin');});test.after(shutdown);
test('partner locations persist both kinds, normalize phones, validate, filter, version edits and restrict deletion to admins',async()=>{
 const base={kind:'PARTS_DEALER',name:'نمایندگی قطعات نمونه',contactName:'مسئول نمونه',phone:'۰۹۱۲۲۲۲۲۲۲۲',landline:'',city:'تهران',district:'غرب',address:'خیابان نمونه پلاک ۱۰',services:'قطعات پژو',isActive:true};
 assert.equal((await request(app).get('/api/partners')).status,401);
 assert.equal((await request(app).post('/api/partners').set('Authorization','Bearer '+operator).send({...base,phone:''})).status,400);
 const created=await request(app).post('/api/partners').set('Authorization','Bearer '+operator).send(base);assert.equal(created.status,201,JSON.stringify(created.body));assert.equal(created.body.item.phone,'09122222222');
 const workshop=await request(app).post('/api/partners').set('Authorization','Bearer '+admin).send({...base,kind:'WORKSHOP',name:'تعمیرگاه نمونه'});assert.equal(workshop.status,201);
 const list=await request(app).get('/api/partners?kind=PARTS_DEALER&q='+encodeURIComponent('قطعات')).set('Authorization','Bearer '+operator);assert.equal(list.status,200);assert.equal(list.body.items.length,1);assert.equal(list.body.items[0].id,created.body.item.id);
 const update=await request(app).patch('/api/partners/'+created.body.item.id).set('Authorization','Bearer '+operator).send({...base,version:0,isActive:false});assert.equal(update.status,200);assert.equal(update.body.item.version,1);assert.equal(update.body.item.isActive,false);
 assert.equal((await request(app).patch('/api/partners/'+created.body.item.id).set('Authorization','Bearer '+operator).send({...base,version:0})).status,409);
 assert.equal((await request(app).delete('/api/partners/'+created.body.item.id+'?version=1').set('Authorization','Bearer '+operator)).status,403);
 assert.equal((await request(app).delete('/api/partners/'+created.body.item.id+'?version=0').set('Authorization','Bearer '+admin)).status,409);
 assert.equal((await request(app).delete('/api/partners/'+created.body.item.id+'?version=1').set('Authorization','Bearer '+admin)).status,200);
 const shops=await request(app).get('/api/partners?kind=WORKSHOP').set('Authorization','Bearer '+operator);assert.equal(shops.body.items.length,1);
});
