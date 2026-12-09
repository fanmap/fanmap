(function(root){
  'use strict';
  const leagueSites={
    'EFL Championship':'https://www.efl.com/competitions/efl-championship/',
    BBL:'https://www.cricket.com.au/matches/',CPL:'https://www.cplt20.com/',IPL:'https://www.iplt20.com/matches/fixtures',
    PSL:'https://psl-t20.com/','Major League Cricket':'https://www.majorleaguecricket.com/',
    'Japan Rugby League One':'https://league-one.jp/en/schedule/','Major League Rugby':'https://www.majorleague.rugby/',
    WNBA:'https://www.wnba.com/schedule','Top 14':'https://top14.lnr.fr/','Liga MX':'https://ligamx.net/'
  };
  const arkansasHomes={College:'Donald W. Reynolds Razorback Stadium',mbb:'Bud Walton Arena',wbb:'Bud Walton Arena',baseball:'Baum-Walker Stadium',softball:'Bogle Park',wsoc:'Razorback Field',volleyball:'Barnhill Arena'};
  const cache=new Map();
  function source(team){
    return leagueSites[team.league] || 'https://www.espn.com/search/_/q/'+encodeURIComponent(team.display+' schedule');
  }
  function readGames(data,id){
    if(String(data.team?.id)!==String(id)||!Array.isArray(data.events))throw new Error('Team schedule unavailable.');
    return data.events.flatMap(event=>{
      const c=event.competitions?.[0],sides=c?.competitors||[],side=sides.find(s=>String(s.team?.id)===String(id));
      const date=Date.parse(event.date);
      if(!side||!Number.isFinite(date))return [];
      const status=c.status?.type||{},v=c.venue||{},addr=v.address||{};
      const broadcasts=(c.broadcasts||[]).filter(b=>!/radio/i.test(b.type?.shortName||''));
      const networks=[...new Set(broadcasts.flatMap(b=>b.names||[b.media?.shortName]).filter(Boolean))];
      return [{id:String(event.id),name:event.name,date:event.date,timeKnown:c.timeValid!==false && c.dateValid!==false && !/TBD/i.test(status.detail||''),
        site:c.neutralSite?'Neutral site':side.homeAway==='away'?'Away':side.homeAway==='home'?'Home':'Site unconfirmed',
        live:status.state==='in',final:status.completed||status.state==='post',status:status.description||'',networks,
        venue:v.fullName||'',venuePoint:Number.isFinite(v.latitude)&&Number.isFinite(v.longitude)&&Math.abs(v.latitude)<=90&&Math.abs(v.longitude)<=180?[v.latitude,v.longitude]:null,city:[addr.city,addr.state||addr.country].filter(Boolean).join(', '),
        source:(event.links||[]).find(x=>x.href?.startsWith('https://www.espn.com/'))?.href||''}];
    }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  }
  async function load(path,id,year,period='next'){
    const params=new URLSearchParams();
    if(year)params.set('season',year);
    if(path.startsWith('soccer/') && period==='next')params.set('fixture','true');
    const query=params.toString();
    const url='https://site.api.espn.com/apis/site/v2/sports/'+path+'/teams/'+id+'/schedule'+(query?'?'+query:'');
    const previous=cache.get(url);
    if(previous && Date.now()-previous.at<600000)return previous.data;
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
    try{
      const response=await fetch(url,{signal:abort.signal});
      if(!response.ok)throw new Error('Schedule service unavailable.');
      const raw=await response.json(),data={season:raw.season?.displayName||String(raw.season?.year||year||''),games:readGames(raw,id)};
      cache.set(url,{at:Date.now(),data});return data;
    }finally{clearTimeout(timer);}
  }
  function mapLink(query){return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query);}
  function when(game){
    const date=new Date(game.date);
    return game.timeKnown?date.toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):date.toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'})+' · Time TBD';
  }
  function activityUrl(team,view,game){
    const params=new URLSearchParams({team,view,match:game.name,kickoff:game.date});
    if(!game.timeKnown)params.set('tbd','1');
    if(game.venue)params.set('ground',[game.venue,game.city].filter(Boolean).join(', '));
    if(game.venue && game.venuePoint)params.set('arenaCenter',game.venuePoint.join(','));
    return '/?'+params.toString();
  }
  // Month, day and weekday block that leads every dated row and card.
  function dateStub(date,zone){
    const stub=document.createElement('div');stub.className='stub';
    for(const [tag,part] of [['span',{month:'short'}],['strong',{day:'numeric'}],['span',{weekday:'short'}]]){
      const n=document.createElement(tag);n.textContent=date.toLocaleDateString(undefined,{...part,timeZone:zone});stub.append(n);
    }
    return stub;
  }
  const api={activityUrl,load,readGames,when,mapLink,source,arkansasHomes,dateStub};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.FanSchedules=api;
})(globalThis);
