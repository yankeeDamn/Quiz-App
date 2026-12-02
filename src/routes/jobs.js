'use strict';
const {Router}=require('express');
const jobs=require('../services/jobs.service');
const router=Router(),adminRouter=Router();
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
const ok=(res,data)=>res.json({success:true,data});
router.get('/',wrap(async(_req,res)=>{res.set('Cache-Control','no-store');ok(res,await jobs.list());}));
// Mounted only after existing adminLimiter and requireAdmin.
adminRouter.get('/',wrap(async(_req,res)=>ok(res,{jobs:await jobs.list(true),sync:await jobs.syncState()})));
adminRouter.post('/sync',wrap(async(_req,res)=>ok(res,await jobs.sync())));
adminRouter.post('/',wrap(async(req,res)=>{res.status(201);ok(res,await jobs.create(req.body));}));
adminRouter.put('/:id',wrap(async(req,res)=>ok(res,await jobs.update(req.params.id,req.body))));
adminRouter.delete('/:id',wrap(async(req,res)=>ok(res,await jobs.remove(req.params.id))));
module.exports={router,adminRouter};
