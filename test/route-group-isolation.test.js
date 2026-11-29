'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root=path.join(__dirname,'..','exam-practice-pro','app');
const file=(name)=>fs.readFileSync(path.join(root,name),'utf8');
test('student and admin route groups preserve canonical URL source routes',()=>{
  for(const route of ['page.tsx','certifications/page.tsx','india-mocks/[id]/page.tsx','study-plans/[slug]/day/[day]/page.tsx','pricing/page.tsx','account/payments/page.tsx','quiz/[id]/take/page.tsx']){
    assert.ok(fs.existsSync(path.join(root,'(student)',route)),route);
    assert.equal(fs.existsSync(path.join(root,route)),false,route+' duplicate');
  }
  for(const route of ['page.tsx','questions/page.tsx','mocks/page.tsx','study-plans/page.tsx','ebooks/page.tsx','monetization/page.tsx','draft-test/[id]/page.tsx','study-plans/preview/[id]/page.tsx']){
    assert.ok(fs.existsSync(path.join(root,'(admin)','admin',route)),route);
  }
  assert.ok(fs.existsSync(path.join(root,'api/auth/[...nextauth]/route.ts')));
  assert.ok(fs.existsSync(path.join(root,'api/admin/ebooks/route.ts')));
  assert.match(file('(student)/layout.tsx'),/FloatingWhatsApp/);
  assert.doesNotMatch(file('layout.tsx'),/FloatingWhatsApp|ThemeProvider/);
  assert.match(file('(admin)/admin/layout.tsx'),/AdminStudioShell/);
  assert.doesNotMatch(file('(admin)/admin/layout.tsx'),/FloatingWhatsApp/);
});
