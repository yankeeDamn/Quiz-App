'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const release=require('../src/services/content-mock-release.service'),workflow=require('../src/services/question-workflow.service');
const question=(tier='free',position=0)=>{const q={id:crypto.randomUUID(),topic_id:'fixture-topic',position,question:'Synthetic mock question '+position,options:['One','Two','Three','Four'],answer:0,explanation:'Synthetic explanation.',difficulty:'Easy',active:true,topic_active:true,review_status:'published',reviewed_at:'2026-01-01T00:00:00Z',reviewed_by:'reviewer@example.test',access_tier:tier};return {...q,revision:workflow.revision(q)};};
const pack=(tier='free')=>({sourceId:'fixture-new-mock',definition:{name:'New fixture mock',exam:'Banking',tier,level:'Easy',minutes:15,marksPerCorrect:2,negativeMarks:0.5,passPercent:50,sections:[{name:'Reasoning',parts:[{topic:'fixture-topic',from:0,to:1}]}]},questions:[question(tier)]});
test('accept complete reviewed Free and Pro packages with stable fingerprint',()=>{for(const tier of ['free','premium']){const p=pack(tier);assert.equal(release.validate(p).definition.tier,tier);assert.equal(release.summary(p).questionCount,1);assert.equal(release.summary(p).revision.length,64);}});
test('reject missing, stale, duplicate, unreviewed and wrong-tier questions',()=>{
 let p=pack();p.questions=[];assert.throws(()=>release.validate(p));
 p=pack();p.questions[0].answer=2;assert.throws(()=>release.validate(p),/review/);
 p=pack();p.questions[0]=question('premium');assert.throws(()=>release.validate(p),/tier/);
 p=pack();p.questions[0].review_status='draft';p.questions[0].revision=workflow.revision(p.questions[0]);assert.throws(()=>release.validate(p),/review/);
 p=pack();p.definition.sections[0].parts[0].to=2;p.questions.push({...p.questions[0],position:1});assert.throws(()=>release.validate(p),/Duplicate/);
 p=pack();p.sourceId='ssc-cgl-2026-mock-12';assert.throws(()=>release.validate(p),/academic/);
});
