import { XMLParser } from 'npm:fast-xml-parser@5.12.1';

const permitted = new Set(['https://fanmap.com','https://www.fanmap.com']);
const parser = new XMLParser({ignoreAttributes:true, processEntities:false});
type Article = {title:string, publisher:string, link:string, published:string};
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
  const feed=new URL('https://news.google.com/rss/search');
  feed.search=new URLSearchParams({q:team+' sports when:14d',hl:'en-US',gl:'US',ceid:'US:en'}).toString();
  try {
    const response=await fetch(feed,{signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('Feed unavailable');
    const xml=await response.text();
    if (xml.length>2000000 || /<!DOCTYPE/i.test(xml)) throw new Error('Invalid feed');
    const channel=parser.parse(xml)?.rss?.channel;
    if (!channel) throw new Error('Invalid feed');
    const articles:Article[]=[];
    for (const item of [].concat(channel.item || []).slice(0,12)) {
      const link=String(item.link || ''), title=label(item.title), publisher=label(item.source);
      if (!link.startsWith('https://news.google.com/rss/articles/') || !title) continue;
      articles.push({title:publisher && title.endsWith(' - '+publisher)?title.slice(0,-publisher.length-3):title,publisher,link,published:label(item.pubDate)});
      if (articles.length===5) break;
    }
    if (cache.size>=650) cache.delete(cache.keys().next().value!);
    cache.set(key,{at:Date.now(),articles});return reply({articles});
  } catch { return stored?reply({articles:stored.articles}):reply({error:'Headlines are temporarily unavailable.'},503); }
});
