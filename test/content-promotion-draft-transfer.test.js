'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const transfer=require('../src/services/content-promotion-draft-transfer.service');
const id=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const graph=()=>({exam:{id:'synthetic-exam',name:'Synthetic Exam',status:'published'},sy:{id:id(1),exam_id:'synthetic-exam',version:'1',source_url:'https://example.test/syllabus',verified_by:'editor'},topics:[
{id:id(2),syllabus_id:id(1),kind:'stage',name:'Stage',status:'published'},
{id:id(3),syllabus_id:id(1),parent_id:id(2),kind:'subject',name:'Subject',status:'published'},
{id:id(4),syllabus_id:id(1),parent_id:id(3),kind:'chapter',name:'Chapter',status:'published'},
{id:id(5),syllabus_id:id(1),parent_id:id(4),kind:'topic',name:'Topic',status:'published'},
{id:id(6),syllabus_id:id(1),parent_id:id(4),kind:'topic',name:'Another topic',status:'published'}],prereqs:[{topic_id:id(6),prerequisite_id:id(5)}]});
test('curriculum normalization never imports publication or verifier identity',()=>{
 const result=transfer.normalizeCurriculum(graph());
 assert.equal(result.exam.status,'draft');assert.ok(result.topics.every(t=>t.status==='draft'));
 assert.equal('verified_by' in result.sy,false);assert.equal('verified' in result.sy,false);
 assert.equal(transfer.digest(result),transfer.digest(transfer.normalizeCurriculum(result)));
});
test('blocks archived nodes, invalid hierarchy, duplicate nodes, cyclic prerequisites',()=>{
 let g=graph();g.topics[0].status='archived';assert.throws(()=>transfer.normalizeCurriculum(g),/Archived/);
 g=graph();g.topics[1].parent_id=id(5);assert.throws(()=>transfer.normalizeCurriculum(g),/hierarchy/);
 g=graph();g.topics.push(g.topics[0]);assert.throws(()=>transfer.normalizeCurriculum(g),/Duplicate/);
 g=graph();g.prereqs.push({topic_id:id(5),prerequisite_id:id(6)});assert.throws(()=>transfer.normalizeCurriculum(g),/Cyclic/);
});
test('fingerprint is independent of object key ordering but changes on content edit',()=>{
 assert.equal(transfer.digest({a:1,b:2}),transfer.digest({b:2,a:1}));
 assert.notEqual(transfer.digest({a:1,b:2}),transfer.digest({a:1,b:3}));
});

const fixtureMock=()=>({id:'synthetic-mock',name:'Synthetic mock',exam:'Training',level:'Practice',tier:'free',minutes:10,marks_per_correct:'1.00',negative_marks:'0.0000',pass_percent:70,active:false,sections:[{name:'Part one',parts:[{topic:'source-topic',from:3,to:5}]},{name:'Part two',parts:[{topic:'source-topic',from:5,to:6}]}]});
const fixtureQuestions=()=>[3,4,5].map((position,i)=>({id:id(10+i),topic_id:'source-topic',position,question:'Synthetic question number '+i,options:['Alpha','Beta','Gamma','Delta'],answer:i,explanation:'Synthetic rationale',difficulty:'Easy',active:true,topic_active:true,review_status:'published',reviewed_at:'2026-01-01T00:00:00.000Z',reviewed_by:'owner@example.test',access_tier:'free',reserved:false}));
test('linked mock fingerprint survives actual range remapping but rejects changed ordered content and scoring',()=>{
 const source=fixtureMock(),questions=fixtureQuestions();
 const destination={...source,active:true,sections:[{name:'Part one',parts:[{topic:'new-topic-a',from:0,to:2}]},{name:'Part two',parts:[{topic:'new-topic-b',from:0,to:1}]}]};
 const rows=questions.map((q,i)=>({...q,topic_id:i<2?'new-topic-a':'new-topic-b',position:i<2?i:0}));
 const expected=transfer.digest(transfer.canonicalMock(source,questions));
 const fingerprint=(d=destination,qs=rows)=>transfer.digest(transfer.canonicalMock(d,qs,{target:true}));
 assert.equal(fingerprint(),expected);
 assert.equal(fingerprint(destination,[...rows].reverse()),expected);
 for(const def of [{minutes:11},{marks_per_correct:'2'},{negative_marks:'0.25'},{pass_percent:80},{level:'Hard'},{tier:'premium'},{name:'Another mock'},{sections:[...destination.sections].reverse()}]){
  assert.notEqual(fingerprint({...destination,...def}),expected);
 }
 for(const change of [{question:'Changed question text'},{options:['Beta','Alpha','Gamma','Delta']},{answer:2},{explanation:'Different rationale'},{difficulty:'Hard'},{id:id(99)},{reviewed_at:'2026-02-01T00:00:00Z'},{reviewed_by:'another@example.test'}]){
  assert.notEqual(fingerprint(destination,[{...rows[0],...change},...rows.slice(1)]),expected);
 }
 assert.notEqual(fingerprint(destination,[{...rows[0],position:1},{...rows[1],position:0},rows[2]]),expected);
 for(const change of [{active:false},{topic_active:false},{review_status:'draft'},{reviewed_at:null},{reviewed_by:null},{access_tier:'premium'},{reserved:true}]){
  assert.throws(()=>fingerprint(destination,[{...rows[0],...change},...rows.slice(1)]),/reviewed, active and eligible/);
 }
 assert.throws(()=>fingerprint({...destination,active:false}),/not published/);
 assert.throws(()=>fingerprint(destination,rows.slice(1)),/Missing or duplicate/);
 assert.throws(()=>fingerprint(destination,[...rows,{...rows[0],id:id(99)}]),/Duplicate/);
 assert.throws(()=>fingerprint(destination,[rows[0],{...rows[1],id:rows[0].id},rows[2]]),/Missing or duplicate/);
});
