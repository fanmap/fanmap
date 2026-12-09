'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {jsonbText,fingerprint}=require('../scripts/directory-fingerprint.cjs');

test('values are printed the way Postgres prints jsonb',()=>{
  assert.equal(jsonbText({b:1,ab:{},a:[true,null,'x"y\\z',-80.843,0]}),'{"a": [true, null, "x\\"y\\\\z", -80.843, 0], "b": 1, "ab": {}}');
  assert.equal(jsonbText({'한국':'대한민국',z:'line\nbreak\ttab'}),'{"z": "line\\nbreak\\ttab", "한국": "대한민국"}');
  assert.equal(jsonbText({skip:undefined,keep:[]}),'{"keep": []}');
  assert.throws(()=>jsonbText({tiny:1e-9}),/manual handling/);
});

test('the fingerprint depends on content, not on key order',()=>{
  const a={x:{display:'X',chapters:[{id:'1'}]},y:{display:'Y',chapters:[]}};
  const b={y:{chapters:[],display:'Y'},x:{chapters:[{id:'1'}],display:'X'}};
  assert.deepEqual(fingerprint(a,Object.keys(a)),fingerprint(b,Object.keys(b)));
  b.x.chapters[0].id='2';
  assert.notEqual(fingerprint(a,Object.keys(a)).teams_md5,fingerprint(b,Object.keys(b)).teams_md5);
});
