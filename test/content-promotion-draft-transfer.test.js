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
