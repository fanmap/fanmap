import { XMLParser } from 'npm:fast-xml-parser@5.12.1';

const permitted = new Set(['https://fanmap.com','https://www.fanmap.com']);
const parser = new XMLParser({ignoreAttributes:false, processEntities:false});
type Article = {title:string, publisher:string, link:string, published:string, image:string};
const cache = new Map<string,{at:number, articles:Article[]}>();
function label(value:unknown) {
  return typeof value === 'string' ? value.replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').slice(0,250) : '';
}
Deno.serve(async req => {
  const origin = req.headers.get('Origin');
  const headers = new Headers({'Content-Type':'application/json',Vary:'Origin'});
  if (origin && !permitted.has(origin)) return new Response(null,{status:403,headers});
  if (origin) headers.set('Access-Control-Allow-Origin',origin);
  headers.set('Access-Control-Allow-Headers','authorization, apikey, content-type');
  headers.set('Access-Control-Allow-Methods','GET, OPTIONS');
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers});
  const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
  if (req.method!=='GET') return reply({error:'Expected GET.'},405);
  const bearer=req.headers.get('Authorization');
  if (!bearer?.startsWith('Bearer ')) return reply({error:'Sign in to read team news.'},401);
  try {
    const auth=await fetch(Deno.env.get('SUPABASE_URL')+'/auth/v1/user',{
      headers:{Authorization:bearer, apikey:Deno.env.get('SUPABASE_ANON_KEY')!},signal:AbortSignal.timeout(5000)});
    if (!auth.ok) return reply({error:'Please sign in again.'},401);
    const user=await auth.json();
    if (!user.email_confirmed_at || user.is_anonymous) return reply({error:'Verify your email to continue.'},403);
  } catch {return reply({error:'Unable to verify session.'},503);}
  const team=new URL(req.url).searchParams.get('team')?.trim();
  if (!team || !/^[\p{L}\p{M}\p{N} .&'’()/-]{2,100}$/u.test(team)) return reply({error:'Choose a team.'},400);
  const key=team.toLowerCase(), stored=cache.get(key);
  if (stored && Date.now()-stored.at<900000) return reply({articles:stored.articles});
  const outlets=[
    {name:'ESPN',site:'espn.com',rss:'https://www.espn.com/espn/rss/news'},
    {name:'Yahoo Sports',site:'sports.yahoo.com',rss:'https://sports.yahoo.com/rss/'},
    {name:'CBS Sports',site:'cbssports.com',rss:'https://www.cbssports.com/rss/headlines/'},
  ];
  if(key==='arkansas')outlets.push({name:'HawgSports',site:'247sports.com/college/arkansas',rss:'https://247sports.com/college/arkansas/content.rss'});
  async function items(url:string) {
    const r=await fetch(url,{signal:AbortSignal.timeout(6500)});
    if(!r.ok)throw new Error('Feed unavailable');
    const xml=await r.text();
    if(xml.length>2000000 || /<!DOCTYPE/i.test(xml))throw new Error('Invalid feed');
    const channel=parser.parse(xml)?.rss?.channel;
    if(!channel) throw new Error('Invalid feed');
    return [channel.item||[]].flat();
  }
  const results=await Promise.all(outlets.map(async outlet=>{
    const search=new URL('https://news.google.com/rss/search');
    const terms=key==='arkansas'?['arkansas','razorbacks','razorback','hogs']:[key];
    const subject=terms.map(term=>'intitle:"'+term+'"').join(' OR ');
    search.search=new URLSearchParams({q:'('+subject+') site:'+outlet.site,hl:'en-US',gl:'US',ceid:'US:en'}).toString();
    const feeds=await Promise.allSettled([items(outlet.rss),items(search.href)]);
    const candidates:Article[]=[];
    feeds.forEach((feed,index)=>{
      if(feed.status!=='fulfilled')return;
      for(const row of feed.value) {
        const title=label(row.title),link=String(row.link||''),time=Date.parse(row.pubDate);
        const headline=title.toLowerCase();
        if(!terms.some(term=>headline.includes(term)) || (key==='arkansas' && /arkansas[–— -]+(?:state|st\b|pine bluff|little rock|monticello|fort smith|tech)|central arkansas|southern arkansas/i.test(headline) && !headline.includes('razorback')))continue;
        if(!title || !Number.isFinite(time) || time>Date.now()+300000)continue;
        let dest;try {dest=new URL(link);}catch{continue;}
        const domain=outlet.site.split('/')[0];
        if(dest.protocol!=='https:')continue;
        if(index===0 && (!(dest.hostname===domain || dest.hostname.endsWith('.'+domain)) || !title.toLowerCase().includes(key)))continue;
        if(index===1 && !link.startsWith('https://news.google.com/rss/articles/'))continue;
        const media=[row['media:thumbnail'],row['media:content'],row.enclosure].flat().find(m=>m && /^https:\/\//.test(m['@_url']) && !/audio|video/.test(m['@_type']||m['@_medium']||''));
        const source=label(row.source?.['#text']||row.source);
        candidates.push({title:source && title.endsWith(' - '+source)?title.slice(0,-source.length-3):title,link,publisher:outlet.name,published:new Date(time).toISOString(),image:media?.['@_url']||''});
      }
    });
    candidates.sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
    return candidates[0] || (feeds.some(f=>f.status==='rejected')?stored?.articles.find(a=>a.publisher===outlet.name):null);
  }));
  const articles=results.filter((row):row is Article=>!!row).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  if(!articles.length)return reply({articles:[],message:'No matching stories available.'});
  if(cache.size>=650)cache.delete(cache.keys().next().value!);
  cache.set(key,{at:Date.now(),articles});return reply({articles});
});
