'use strict';
// Explicit public-mode allowlist; never copy backend credentials or private imports.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),dest=path.join(root,'public-build');
const files=['reset/index.html','privacy/index.html','terms/index.html','sitemap.xml','index.html','app.html','app/index.html','site.webmanifest','favicon.ico','CNAME','robots.txt','404.html','assets/access.js','assets/sponsors.js','assets/access.css','assets/access-config.js','assets/member-app.js','assets/gatherings.js','assets/arena-planner.js','assets/schedule-teams.json','assets/schedule-data.js','assets/schedule-view.js','assets/local-network.js','assets/nearby.js','assets/us-states.json','assets/vendor/supabase-2.115.0.js','assets/web-app.css','assets/web-launch.css','assets/vendor/leaflet.js','assets/vendor/leaflet.css','assets/vendor/leaflet.LICENSE.txt'];
fs.rmSync(dest,{recursive:true,force:true});fs.mkdirSync(dest,{recursive:true});
for(const p of files){if(!fs.existsSync(path.join(root,p)))throw new Error('Missing public asset: '+p);fs.mkdirSync(path.dirname(path.join(dest,p)),{recursive:true});fs.copyFileSync(path.join(root,p),path.join(dest,p));}
fs.cpSync(path.join(root,'assets/brand'),path.join(dest,'assets/brand'),{recursive:true});
console.log('Built member website. Directory data is supplied after sign-in.');
