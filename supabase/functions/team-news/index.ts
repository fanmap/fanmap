import { XMLParser } from 'npm:fast-xml-parser@5.12.1';
import { createLimiter, createMatcher, readRequest } from './match.mjs';

const permitted = new Set(['https://fanmap.com','https://www.fanmap.com']);
const parser = new XMLParser({ignoreAttributes:false, processEntities:false});
type Article = {title:string, publisher:string, link:string, published:string, image:string};
const cache = new Map<string,{at:number, articles:Article[]}>();
const allow = createLimiter();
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
    if (!allow(String(user.id))) return reply({error:'Too many requests. Please try again shortly.'},429);
  } catch {return reply({error:'Unable to verify session.'},503);}
  const request=readRequest(new URL(req.url).searchParams);
  if (!request) return reply({error:'Choose a team.'},400);
  const {team,sport,ignore,strict}=request;
  const key=team.toLowerCase(), cacheKey=[key,sport.toLowerCase(),strict?'strict':''].join('|'), stored=cache.get(cacheKey);
  if (stored && Date.now()-stored.at<900000) return reply({articles:stored.articles});
  const terms=key==='arkansas'?['arkansas','razorbacks','razorback','hogs']:[team];
  // Whole-word matching that sets aside longer names containing this one, such as Georgia Tech for Georgia.
  const mentionsTeam=createMatcher(terms,ignore);
  // The sport keeps a search for "Chiefs" on rugby or on the NFL. Arkansas keeps its tuned query.
  const topic=key==='arkansas'?'sports':(sport||'sports');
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
    const search=new URL('https://www.bing.com/news/search');
    search.search=new URLSearchParams({q:team+' '+topic+' site:'+outlet.site,format:'rss',sortbydate:'1'}).toString();
    const feeds=await Promise.allSettled([items(outlet.rss),items(search.href)]);
    const candidates:Article[]=[];
    feeds.forEach((feed,index)=>{
      if(feed.status!=='fulfilled')return;
      // A name shared across sports is trusted only in the sport-specific search, not the outlet's general feed.
      if(strict && index===0)return;
      for(const row of feed.value) {
        const title=label(row.title),time=Date.parse(row.pubDate);
        let link=String(row.link||'').replace(/&amp;/g,'&');
        const headline=title.toLowerCase();
        if(!mentionsTeam(title) || (key==='arkansas' && /arkansas[–— -]+(?:state|st\b|pine bluff|little rock|monticello|fort smith|tech)|central arkansas|southern arkansas/i.test(headline) && !headline.includes('razorback')))continue;
        if(/\bbox score\b|\blive score\b|\bplay-by-play\b/i.test(title))continue;
        if(!title || !Number.isFinite(time) || time>Date.now()+300000)continue;
        let dest;
        try {
          dest=new URL(link);
          if(index===1 && dest.hostname==='www.bing.com')dest=new URL(dest.searchParams.get('url')||'');
        } catch {continue;}
        const [domain,...path]=outlet.site.split('/');
        if(dest.protocol!=='https:' || !(dest.hostname===domain || dest.hostname.endsWith('.'+domain)))continue;
        if(path.length && !dest.pathname.startsWith('/'+path.join('/')+'/'))continue;
        link=dest.href;
        const media=[row['media:thumbnail'],row['media:content'],row.enclosure].flat().find(m=>m && /^https:\/\//.test(m['@_url']) && !/audio|video/.test(m['@_type']||m['@_medium']||''));
        const source=label(row.source?.['#text']||row.source);
        candidates.push({title:source && title.endsWith(' - '+source)?title.slice(0,-source.length-3):title,link,publisher:outlet.name,published:new Date(time).toISOString(),image:media?.['@_url']||String(row['News:Image']||'').replace(/&amp;/g,'&').replace(/^http:\/\/www\.bing\.com\//,'https://www.bing.com/')});
      }
    });
    if(key==='arkansas' && outlet.name==='ESPN'){
      try {
        const response=await fetch('https://site.api.espn.com/apis/site/v2/sports/football/college-football/news?team=8',{signal:AbortSignal.timeout(4000)});
        if(response.ok)for(const story of (await response.json()).articles||[]){
          const link=story.links?.web?.href, time=Date.parse(story.published);
          if(/^https:\/\/(?:www\.)?espn\.com\//.test(link) && Number.isFinite(time) && terms.some(term=>String(story.headline).toLowerCase().includes(term)))
            candidates.push({title:label(story.headline),link,publisher:outlet.name,published:new Date(time).toISOString(),image:story.images?.[0]?.url||''});
        }
      } catch { /* The RSS feeds also carry ESPN coverage. */ }
    }
    candidates.sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
    const story=candidates[0];
    if(story && (!story.image || story.image.includes('bing.com/th?'))){
      try {
        // The destination was restricted to this publisher above. Never follow redirects to other hosts.
        const response=await fetch(story.link,{redirect:'error',signal:AbortSignal.timeout(3500)});
        if(response.ok && response.headers.get('content-type')?.includes('text/html')){
          const reader=response.body?.getReader(), decoder=new TextDecoder();let head='';
          if(reader)try {
            while(head.length<160000 && !/<\/head>/i.test(head)){
              const {done,value}=await reader.read();if(done)break;
              head+=decoder.decode(value,{stream:true});
            }
          } finally {await reader.cancel();}
          for(const tag of head.match(/<meta\b[^>]+>/gi)||[]){
            if(!/\b(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["']/i.test(tag))continue;
            const value=tag.match(/\bcontent\s*=\s*(["'])(.*?)\1/i)?.[2];
            if(value){const image=new URL(value.replace(/&amp;/g,'&'),story.link);if(image.protocol==='https:'){story.image=image.href;break;}}
          }
        }
      } catch { /* Retain the exact story's feed thumbnail when its page cannot be read. */ }
    }
    return story || (feeds.some(f=>f.status==='rejected')?stored?.articles.find(a=>a.publisher===outlet.name):null);
  }));
  const articles=results.filter((row):row is Article=>!!row).sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  if(!articles.length)return reply({articles:[],message:'No matching stories available.'});
  if(cache.size>=650)cache.delete(cache.keys().next().value!);
  cache.set(cacheKey,{at:Date.now(),articles});return reply({articles});
});
