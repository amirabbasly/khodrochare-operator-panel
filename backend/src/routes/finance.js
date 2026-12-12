'use strict';
const express = require('express');
const { z } = require('zod');
const { authRequired } = require('../middleware/auth');
const { getDb } = require('../db');
const { ApiError, asyncHandler } = require('../utils/http');
const { callOperator } = require('../services/superAppClient');
const config = require('../config');
const router = express.Router();
const PAYMENT_LINK_SMS_TEMPLATE = [
  '{customer_name} عزیز، از همکاری شما با خودرو چاره سپاسگزاریم.',
  'مبلغ {amount} تومان بابت {note} ثبت شده است.',
  'مهلت پرداخت: {expires_at}',
  'لینک پرداخت:',
  '{payment_link}',
  'سوپراپلیکیشن خودرو چاره: https://khodrochare.ir/app',
].join('\n');
router.use(authRequired);

router.get('/drivers', asyncHandler(async(req,res)=>{
  const items=[];let page=1,totalPages=1;
  do{
    const result=await callOperator(req.user,`/driver-verifications?status=APPROVED&limit=50&page=${page}`);
    items.push(...(result.items||[]).filter(driver=>driver.isActive&&/^09\d{9}$/.test(String(driver.phone||''))).map(driver=>({id:driver.id,fullName:driver.fullName,phone:driver.phone})));
    totalPages=result.pagination?.totalPages||1;page+=1;
  }while(page<=totalPages&&page<=201);
  res.set('Cache-Control','no-store').json({items,total:items.length});
}));

router.get('/payment-links', asyncHandler(async (req, res) => {
  const result = await callOperator(req.user, '/finance/payment-links');
  const db = await getDb();
  const ids = result.items.map(item => item.id);
  const sms = ids.length ? await db.many(`SELECT link_id,status,provider_id,error_code,created_at FROM operator_payment_sms WHERE link_id IN (${ids.map((_,i)=>'$'+(i+1)).join(',')})`, ids) : [];
  res.json({ items: result.items.map(item => ({ ...item, sms: sms.find(row => row.link_id === item.id) || null })) });
}));

router.get('/payment-links/:id', asyncHandler(async (req, res) => {
  const result = await callOperator(req.user, `/finance/payment-links/${encodeURIComponent(req.params.id)}`);
  const db = await getDb();
  const sms = await db.one('SELECT link_id,status,provider_id,error_code,created_at FROM operator_payment_sms WHERE link_id=$1', [req.params.id]);
  res.json({ item: { ...result.item, sms } });
}));

router.post('/payment-links', asyncHandler(async (req, res) => {
  if (!['admin','operator'].includes(req.user.role)) throw ApiError.forbidden();
  const input = z.object({ driverId:z.string().uuid(), amountToman:z.number().int().min(10000).max(100000000), note:z.string().trim().min(2).max(160), durationMinutes:z.number().int().min(30).max(45*24*60) }).strict().parse(req.body);
  const { item } = await callOperator(req.user, '/finance/payment-links', { method:'POST', body:input, timeoutMs:30000 });
  const db = await getDb();
  let smsStatus='FAILED', providerId=null, errorCode=null;
  const phone = require('../services/loadSms').mobile(item.phone);
  const diagnosis = require('../check-load-sms').diagnoseSms(config.loadSms);
  if (!phone) errorCode='INVALID_PHONE';
  else if (!diagnosis.ready) errorCode=diagnosis.errorCode;
  else {
    const values={customer_name:item.driverName,amount:Number(item.amountToman).toLocaleString('fa-IR'),note:item.note,expires_at:new Date(item.expiresAt).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}),payment_link:item.paymentUrl};
    const message=PAYMENT_LINK_SMS_TEMPLATE.replace(/\{([a-z_]+)\}/g,(_match,key)=>values[key]||'');
    try {
      const result=await require('../services/smsHttps').createHttpsSmsClient(config.loadSms.key,{baseUrl:config.loadSms.baseUrl,timeout:10000}).send(config.loadSms.sender,phone,message);
      if(result?.resultCode!==0||!(Number(result.batchSmsId)>0)) throw new Error('PROVIDER_REJECTED');
      smsStatus='SENT';providerId=String(result.batchSmsId);
    } catch (error) { errorCode=error.message==='PROVIDER_REJECTED'?'PROVIDER_REJECTED':'DELIVERY_UNCERTAIN'; }
  }
  await db.query('INSERT INTO operator_payment_sms(link_id,phone,status,provider_id,error_code) VALUES($1,$2,$3,$4,$5)',[item.id,phone||item.phone,smsStatus,providerId,errorCode]);
  res.status(201).json({ item:{...item,sms:{status:smsStatus,providerId,errorCode}}, notice:smsStatus==='SENT'?null:'لینک پرداخت ساخته شد اما ارسال پیامک تأیید نشد؛ وضعیت پیامک را بررسی و لینک را دستی ارسال کنید.' });
}));
module.exports=router;
module.exports.PAYMENT_LINK_SMS_TEMPLATE=PAYMENT_LINK_SMS_TEMPLATE;
