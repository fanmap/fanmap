// Build local team palettes and accessible UI tokens. No runtime color API is needed.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const teamPalette=require('./team-palette.cjs');
const records=JSON.parse(fs.readFileSync(path.join(root,'research/team-color-palettes.json'),'utf8'));
const context={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'assets/data/team-catalog.js'),'utf8'),context);
const expected=Object.keys(context.window.FANMAP_CATALOG.metadata).sort();
const colors={};
for(const r of records){
 assert(expected.includes(r.key),'Unknown team '+r.key);
 assert(!colors[r.key],'Duplicate palette '+r.key);
 assert(/^#[0-9a-f]{6}$/i.test(r.primary)&&/^#[0-9a-f]{6}$/i.test(r.secondary),'Invalid palette '+r.key);
 assert(r.primary.toUpperCase()!==r.secondary.toUpperCase(),'Invisible pin color '+r.key);
 assert(r.source&&r.basis,'Missing color provenance '+r.key);
 colors[r.key]=teamPalette(r.primary,r.secondary);
}
assert.deepEqual(Object.keys(colors).sort(),expected,'Every selectable team needs a palette');
// Source-reviewed palettes are authoritative; old embedded demo themes may be stale.
const apply=function(schools){
 for(const [key,p] of Object.entries(window.FANMAP_TEAM_COLORS))if(schools[key]){
  schools[key].theme={...schools[key].theme,team:p.primary,teamDark:p.dark,secondary:p.secondary,swatchText:p.secondary,soft:p.soft,onPrimary:p.onPrimary,readable:p.readable};
 }
};
fs.writeFileSync(path.join(root,'assets/data/team-colors.js'),'/* Team colors. Sources: research/team-color-palettes.json. */\nwindow.FANMAP_TEAM_COLORS='+JSON.stringify(colors)+';\nwindow.applyFanMapTeamColors='+apply.toString()+';\n');
console.log('Built '+records.length+' primary/secondary team palettes.');
