'use strict';
// Checks whether the live member directory matches what this repository builds.
// It reproduces the text Postgres prints for jsonb values, so the same checksum can be
// computed here and in the database without downloading the directory.
//   node scripts/build-member-data.cjs && node scripts/directory-fingerprint.cjs
const crypto=require('node:crypto'),fs=require('node:fs');
const md5=s=>crypto.createHash('md5').update(Buffer.from(s,'utf8')).digest('hex');
const cmpC=(a,b)=>Buffer.compare(Buffer.from(a,'utf8'),Buffer.from(b,'utf8'));
function num(n){const s=String(n);if(!Number.isFinite(n)||/e/i.test(s))throw new Error('Number needs manual handling: '+s);return Object.is(n,-0)?'0':s;}
function str(s){let o='"';for(const ch of s){const c=ch.codePointAt(0);
  if(ch==='"')o+='\\"';else if(ch==='\\')o+='\\\\';else if(c===8)o+='\\b';else if(c===12)o+='\\f';else if(c===10)o+='\\n';else if(c===13)o+='\\r';else if(c===9)o+='\\t';
  else if(c<32)o+='\\u'+c.toString(16).padStart(4,'0');else o+=ch;}return o+'"';}
function jsonbText(v){
  if(v===null)return 'null';
  if(typeof v==='boolean')return v?'true':'false';
  if(typeof v==='number')return num(v);
  if(typeof v==='string')return str(v);
  if(Array.isArray(v))return '['+v.map(jsonbText).join(', ')+']';
  const keys=Object.keys(v).filter(k=>v[k]!==undefined).sort((a,b)=>{const la=Buffer.byteLength(a),lb=Buffer.byteLength(b);return la-lb||cmpC(a,b);});
  return '{'+keys.map(k=>str(k)+': '+jsonbText(v[k])).join(', ')+'}';
}
function fingerprint(teams,keys){const ks=[...keys].sort(cmpC);
  return {n:ks.length,keys_md5:md5(ks.join(',')),teams_md5:md5(ks.map(k=>k+':'+md5(jsonbText(teams[k]))).join(','))};}
const SQL=`select count(*) as teams,
  md5(string_agg(key||':'||md5(value::text), ',' order by key collate "C")) as teams_md5
from public.fanmap_member_payload p, jsonb_each(p.payload->'teams')
where p.id='directory';`;
module.exports={jsonbText,fingerprint,SQL};
if(require.main===module){
  const file=process.argv[2]||require('node:path').join(__dirname,'..','_private','member-payload.json');
  if(!fs.existsSync(file)){console.error('Run node scripts/build-member-data.cjs first.');process.exit(1);}
  const payload=JSON.parse(fs.readFileSync(file,'utf8')),result=fingerprint(payload.teams,Object.keys(payload.teams));
  console.log('Repository build: '+result.n+' teams, teams_md5 '+result.teams_md5);
  console.log('\nRun this in the Supabase SQL editor. The live directory is current when both values match:\n\n'+SQL);
  console.log('\nDated listings change status once their date passes, so a build made on a later day can differ\nfrom an older import even when no data was edited. Import again to bring the two back in step.');
}
