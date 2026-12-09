(() => {
  const $=id=>document.getElementById(id), api=window.FanSchedules;
  let catalogPromise,team,key='',sport='',season='',generation=0,rows=[],venueList=[];
  function catalog(){
    if(!catalogPromise)catalogPromise=fetch('/assets/schedule-teams.json?v=championship1').then(r=>{if(!r.ok)throw Error();return r.json();}).catch(e=>{catalogPromise=null;throw e;});
    return catalogPromise;
  }
  function el(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
  function link(label,url){const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.className='button secondary small';return a;}
  function btn(label,fn,style='button secondary small'){const b=el('button',label);b.type='button';b.className=style;b.onclick=fn;return b;}
  function viewVenue(query,game){
    const pane=$('gameVenuePreview');pane.replaceChildren();$('homePinWorkspace').hidden=true;
    const frame=document.createElement('iframe');frame.title='Map search for '+query;frame.className='venue-embed';
    frame.referrerPolicy='strict-origin';frame.src='https://maps.google.com/maps?output=embed&z=16&q='+encodeURIComponent(query);
    pane.append(el('h3',query),frame,link('Open venue in Maps',api.mapLink(query)),btn('Close venue map',()=>{pane.replaceChildren();$('sportVenue').value='';$('homePinWorkspace').hidden=false;window.dispatchEvent(new Event('resize'));}));
    const host=el('a','Plan a tailgate here');host.className='button small';host.dataset.gamePage='';
    host.href=game?api.activityUrl(key,'tailgate',game):'/?'+new URLSearchParams({team:key,view:'tailgate',ground:query});
    if(!game || !game.final)pane.append(host);
    pane.scrollIntoView({block:'nearest'});
  }
  function drawGames(){
    const now=Date.now(),past=$('gamePeriod').value==='past';
    const games=rows.filter(g=>past?(g.final||Date.parse(g.date)<now && !g.live):!g.final&&(Date.parse(g.date)>=now||g.live));
    if(past)games.reverse();
    const list=$('fixtureList');list.replaceChildren();
    for(const g of games){
      const card=el('article',''),body=el('div',''),date=new Date(g.date);card.className='fixture';
      const time=g.timeKnown?date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'Time TBD';
      body.append(el('small',g.site+' · '+time),el('h3',g.name),el('p',[g.venue,g.city].filter(Boolean).join(' · ')||'Venue to be announced'),el('p',g.networks.length?'TV / stream · '+g.networks.join(', '):'TV / stream not listed'));
      if(g.status&&!/scheduled/i.test(g.status))body.append(el('small',g.status));
      const actions=el('div','');actions.className='actions';
      if(!past&&!/cancel|postpon/i.test(g.status)){
        for(const [view,label] of [['watch','Watch parties'],['tailgate','Tailgates']]){
          const a=el('a',label);a.href=api.activityUrl(key,view,g);a.className='button secondary small';
          a.dataset.gamePage='';actions.append(a);
        }
      }
      if(g.venue)actions.append(btn('Venue map',()=>viewVenue([g.venue,g.city].filter(Boolean).join(', '),g),'link-action'));
      if(g.source){const details=link('Game details ↗',g.source);details.className='link-action';actions.append(details);}
      body.append(actions);card.append(api.dateStub(date,g.timeKnown?undefined:'UTC'),body);list.append(card);
    }
    if(!games.length)list.append(el('p',past?'No results listed for this season.':'No upcoming games listed for this season.'));
  }
  function venues(){
    const options=new Set(rows.filter(g=>g.site==='Home'&&g.venue).map(g=>[g.venue,g.city].filter(Boolean).join(', ')));
    if(key==='arkansas' && api.arkansasHomes[sport]) options.add(api.arkansasHomes[sport]+', Fayetteville, AR');
    venueList=[...options];const select=$('sportVenue');select.replaceChildren(new Option('Choose a home venue',''));
    venueList.forEach(v=>select.add(new Option(v,v)));$('sportVenueField').hidden=!venueList.length;
  }
  async function refresh(){
    const run=++generation;$('homePinWorkspace').hidden=false;rows=[];venues();$('fixtureList').replaceChildren();$('gameVenuePreview').replaceChildren();$('fixtureStatus').textContent='Loading schedule…';
    try{
      const c=await catalog();if(run!==generation)return;
      const supported=c.teams[key]||{}, codes=Object.keys(supported);
      sport=supported[sport]?sport:codes[0]||'';
      const selector=$('gameSport');selector.replaceChildren(...codes.map(k=>new Option(c.sports[k].label,k)));selector.value=sport;selector.parentElement.hidden=codes.length<2;
      $('fixtureControls').hidden=!codes.length;venues();
      const fallback=$('fixtureSource');fallback.href=api.source(team);fallback.textContent='Find fixtures and broadcasts ↗';
      if(!codes.length){$('fixtureStatus').textContent='Use the league or team listing for current fixtures and broadcast details.';return;}
      const data=await api.load(c.sports[sport].path,supported[sport],season,$('gamePeriod').value);if(run!==generation)return;
      rows=data.games;venues();drawGames();$('fixtureStatus').textContent='ESPN · '+data.season+' · Times in your time zone. Broadcast availability varies by region.';
    }catch{if(run===generation){$('fixtureStatus').textContent='Schedule unavailable. Check the source or try again.';venues();}}
  }
  $('gamePeriod').onchange=refresh;
  $('gameSport').onchange=e=>{sport=e.target.value;refresh();};
  $('gameSeason').onchange=e=>{season=e.target.value;refresh();};
  $('sportVenue').onchange=e=>{if(e.target.value)viewVenue(e.target.value);};
  $('reloadFixtures').onclick=refresh;
  const year=new Date().getFullYear();
  [year+1,year,year-1].forEach(y=>$('gameSeason').add(new Option(y,y)));
  window.showGameSchedule=(newKey,t,view)=>{
    const section=$('scheduleSection'), visible=t&&['home','schedule','tailgate'].includes(view);
    section.hidden=!visible;if(!visible)return;
    $(view==='tailgate'?'tailgateScheduleSlot':'homeScheduleSlot').append(section);
    if(key===newKey)return;
    key=newKey;team=t;sport='';season='';$('gamePeriod').value='next';$('gameSeason').value='';
    $('fixtureSource').href=api.source(t);refresh();
  };
})();
