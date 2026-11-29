'use strict';
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hexColor=parts=>'#'+parts.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('').toUpperCase();
const luminance=color=>rgb(color).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;}).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
function teamPalette(primary, secondary){
 const p={primary:primary.toUpperCase(),secondary:secondary.toUpperCase()};
 p.dark=hexColor(rgb(p.primary).map(n=>n*.7));
 p.onPrimary=contrast(p.primary,p.secondary)>=4.5?p.secondary:contrast(p.primary,'#FFFFFF')>=contrast(p.primary,'#000000')?'#FFFFFF':'#000000';
 // Keep the exact primary/secondary swatches; tint small text only when needed on the dark app surface.
 p.readable=p.primary;
 for(let i=1;contrast(p.readable,'#1C1C22')<4.5&&i<=20;i++)p.readable=hexColor(rgb(p.primary).map(n=>n+(255-n)*i/20));
 p.soft='rgba('+rgb(p.primary).join(',')+',.16)';
 return p;
}
module.exports=teamPalette;
