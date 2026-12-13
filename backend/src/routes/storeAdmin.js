'use strict';
const express=require('express');
const {authRequired}=require('../middleware/auth');
const {asyncHandler,ApiError}=require('../utils/http');
const {callOperator}=require('../services/superAppClient');
const router=express.Router();
router.use(authRequired);
router.use((req,_res,next)=>['admin','operator'].includes(req.user.role)?next():next(ApiError.forbidden()));
// Preserve multipart boundaries end-to-end; the core API verifies the signed
// empty body before Multer reads the uploaded file.
router.post('/images',express.raw({type:'multipart/form-data',limit:'5.2mb'}),asyncHandler(async(req,res)=>{
 const type=req.get('content-type')||'';
 if(!type.toLowerCase().startsWith('multipart/form-data;')||!Buffer.isBuffer(req.body))throw ApiError.badRequest('یک تصویر معتبر انتخاب کنید.');
 res.status(201).json(await callOperator(req.user,'/store/images',{method:'POST',rawBody:req.body,contentType:type,timeoutMs:30000}));
}));
router.get('/products',asyncHandler(async(req,res)=>res.json(await callOperator(req.user,'/store/products?'+new URLSearchParams(req.query)))));
router.post('/products',asyncHandler(async(req,res)=>res.status(201).json(await callOperator(req.user,'/store/products',{method:'POST',body:req.body}))));
router.patch('/products/:id',asyncHandler(async(req,res)=>res.json(await callOperator(req.user,`/store/products/${encodeURIComponent(req.params.id)}`,{method:'PATCH',body:req.body}))));
router.get('/orders',asyncHandler(async(req,res)=>res.json(await callOperator(req.user,'/store/orders?'+new URLSearchParams(req.query)))));
router.patch('/orders/:id',asyncHandler(async(req,res)=>res.json(await callOperator(req.user,`/store/orders/${encodeURIComponent(req.params.id)}`,{method:'PATCH',body:req.body}))));
module.exports=router;
