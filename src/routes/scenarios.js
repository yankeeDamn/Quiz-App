'use strict';
const { Router } = require('express');
const db = require('../config/database');
const monetization = require('../services/monetization.service');
const { authenticateNextAuth } = require('../middleware/nextauth');
const router = Router();
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next);
const optionalIdentity = (req,res,next) => req.headers.authorization ? authenticateNextAuth(req,res,next) : next();
router.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
router.get('/',wrap(async(_req,res)=>{
 const rows=(await db.query("SELECT slug,track,domain,title,difficulty,is_free,created_at FROM scenarios WHERE track='GH-300' ORDER BY created_at,slug")).rows;
 res.json({success:true,data:{scenarios:rows}});
}));
router.get('/:slug',optionalIdentity,wrap(async(req,res)=>{
 const row=(await db.query("SELECT * FROM scenarios WHERE slug=$1 AND track='GH-300'",[req.params.slug])).rows[0];
 if(!row)return res.status(404).json({success:false,error:{message:'Scenario not found'}});
 let unlocked=Boolean(row.is_free);
 if(!unlocked&&req.user?.id) unlocked=await monetization.entitlement(req.user,'GH300_SCENARIOS_99');
 const steps=Array.isArray(row.steps_json)?row.steps_json:[];
 res.json({success:true,data:{scenario:{...row,unlocked,steps:unlocked?steps:steps.slice(0,1),lockedStepCount:unlocked?0:Math.max(0,steps.length-1)}}});
}));
module.exports=router;
