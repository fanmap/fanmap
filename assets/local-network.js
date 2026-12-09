/* Fans near me: one team's local network, introductions, conversations and reports.
   Only the city a member chooses is sent or stored. Other fans see a first name and that city,
   and only after the member introduces themselves. */
(() => {
  const $=id=>document.getElementById(id);
  const section=$('localNetwork'),actions=$('localActions'),manage=$('localManage'),cityForm=$('cityForm'),options=$('cityChoices'),joinForm=$('joinForm');
  const rpc=(name,args)=>window.FANMAP_ACCESS.networkRpc(name,args);
  const MAIN='button small',QUIET='link-action',FAINT='link-action subtle';
  let team='',display='',page='',version=0,sequence=0,network=null,chosen=null;
  let waiting={},waitingAt=0,thread=null,reporting=null;

  function add(parent,tag,text,style){
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(style)n.className=style;
    parent.append(n);return n;
  }
  function button(parent,label,handler,style='button secondary small'){
    const b=add(parent,'button',label,style);b.type='button';b.onclick=handler;return b;
  }
  const go=view=>document.querySelector('nav [data-view="'+view+'"]').click();
  const firstName=()=>window.FANMAP_ACCESS.firstName?.()||'';

  // Distances are between city centres and rounded on the server. Miles where people use miles.
  const metric=()=>!['US','GB','LR','MM'].includes(network?.country);
  function distance(miles){
    if(!miles)return 'Same city';
    return 'about '+(metric()?Math.max(5,Math.round(miles*1.609/5)*5)+' km':miles+(miles===1?' mile':' miles'));
  }
  function bandTitle(band,state){
    if(band===0)return 'Near '+state.city.split(',')[0];
    if(band===1)return metric()?'Within 160 km':'Within 100 miles';
    if(band===2)return metric()?'Within 400 km':'Within 250 miles';
    const article=/^(United|Netherlands|Philippines|Bahamas|Gambia|Dominican|Central African|Maldives|Seychelles|Comoros|Isle of|Caribbean|British|U\.S\.)|(Islands|Territories)$/.test(state.country_name)?'the ':'';
    return 'Elsewhere in '+article+state.country_name;
  }

  function chooseCity(){
    // A member choosing a first city needs only the form. One changing city keeps the page around it.
    actions.hidden=!network?.joined;
    cityForm.hidden=false;joinForm.hidden=true;options.replaceChildren();$('localNotice').textContent='';$('cityName').focus();
  }
  function reset(){
    for(const id of ['fanIntroductions','localPlans','localPlaces','localInvites','localElsewhere'])$(id).replaceChildren();
    actions.replaceChildren();manage.replaceChildren();options.replaceChildren();actions.hidden=false;
    $('localNotice').textContent='';cityForm.hidden=true;joinForm.hidden=true;chosen=null;sequence++;
  }

  async function load(operation='read',extra={}){
    const current=++version,key=team;
    reset();$('localSummary').textContent='Loading local network…';
    try{
      const state=await rpc('fanmap_local_network',{team_key:key,operation,...extra});
      if(current!==version)return;
      network=state;
      if(state.follow){
        $('localSummary').textContent='Add this team to My teams to join its local network.';
        button(actions,'Manage my teams',()=>{go('home');$('myTeams').scrollIntoView({block:'center'});});return;
      }
      if(!state.joined){
        $('localSummary').textContent='Find other '+display+' fans near you, even before someone hosts a game.';
        button(actions,'Choose my city',chooseCity,MAIN);return;
      }
      $('localSummary').textContent=(state.members?state.members+' '+display+' fans near '+state.city:'Your '+display+' network near '+state.city)+'.';
      drawWaiting();
      // On the Fans page the people come first, so the planning buttons sit below the list.
      let plans=actions;
      if(page==='fans'){
        button(actions,'Invite fans you know',invite,MAIN);
        add($('localPlans'),'h3','Make a plan');
        const wanted=[state.watch?state.watch+' fans near you would join a watch party.':'',state.tailgate?state.tailgate+' would join a tailgate.':''].filter(Boolean).join(' ');
        if(wanted)add($('localPlans'),'p',wanted,'muted');
        plans=add($('localPlans'),'div',null,'actions');
      }else button(actions,'Meet local fans',()=>go('fans'),MAIN);
      for(const kind of ['Watch party','Tailgate']){
        const chosenKind=state.interest===kind;
        const b=button(plans,(chosenKind?'✓ ':'')+'I’d join a '+kind.toLowerCase(),()=>load('interest',{preference:chosenKind?null:kind}));
        b.setAttribute('aria-pressed',String(chosenKind));
      }
      if(page==='fans'){
        for(const [view,label] of [['watch','watch party'],['tailgate','tailgate']]){
          button(plans,'Create a '+label,()=>{go(view);window.createLocalGathering();});
        }
        button(manage,'Change city',chooseCity,QUIET);button(manage,'Leave local network',()=>load('leave'),QUIET);
        button(manage,'Refresh',()=>load(),QUIET);
      }
      drawPlaces(state,key);
      if(page==='fans')loadIntros();
      const events=await rpc('fanmap_local_invitations',{team_key:key});
      if(current!==version)return;
      if(events.length)add($('localInvites'),'h3','Shared with local fans');
      for(const e of events){
        const p=add($('localInvites'),'p'),a=add(p,'a',e.title+' · '+e.place+' · '+new Date(e.starts_at).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}));
        a.href='/?team='+encodeURIComponent(key)+'&event='+encodeURIComponent(e.id);
      }
    }catch(e){
      if(current!==version)return;
      $('localNotice').textContent=e.message;$('localSummary').textContent='Local network';
      if(!actions.childElementCount)button(actions,'Try again',()=>load());
    }
  }

  // Listed watch-party places near the chosen city, from the directory already on the page.
  function drawPlaces(state,key){
    const area=$('localPlaces'),nearby=window.FanMapNearby,listings=window.FANMAP_PRIVATE_DATA?.teams?.[key]?.chapters;
    if(!nearby||!Array.isArray(listings)||!Array.isArray(state.at))return;
    const point={latitude:state.at[0],longitude:state.at[1]};
    const places=nearby.within(listings,point,50).slice(0,page==='fans'?3:1);
    if(!places.length)return;
    add(area,'h3',places.length>1?'Watch-party places near you':'Nearest watch-party place');
    for(const place of places){
      const row=add(area,'p'),open=add(row,'button',nearby.namedVenue(place)?place.venue:place.name||'Fan club','text-button');
      open.type='button';open.dataset.action='venue';open.dataset.key=key;open.dataset.id=place.id;
      add(row,'span',[place.city,distance(Math.max(1,Math.round(nearby.distanceMiles(point,place))))].filter(Boolean).join(', '),'quiet');
    }
  }

  function invite(){
    const where=network.city.split(',')[0];
    window.showFanShare(display+' fans near '+where,location.origin+'/?team='+encodeURIComponent(team)+'&view=fans',
      'I’m on Fan Map with '+display+' fans near '+where+'. Join us and we can find each other for the next game.');
  }

  // ---------- Joining: city first, then how to appear ----------
  function pick(item){
    // Already in this network: a new city is a correction or a move, so there is nothing else to ask.
    if(network?.joined){load('join',{city_id:item.id});return;}
    chosen=item;cityForm.hidden=true;joinForm.hidden=false;actions.hidden=true;
    $('joinCity').textContent=item.label;
    $('joinPromise').textContent='Other '+display+' fans see this name and your city. If you say you’d join a watch party or tailgate, they see that too. Nothing else is shown, and you choose who to connect with.';
    if(!$('joinName').value)$('joinName').value=firstName();
    $('localNotice').textContent='';$('joinName').focus();
  }
  async function join(name){
    if(!chosen)return;
    const current=++version,key=team,city=chosen.id;
    $('localNotice').textContent='Joining…';
    let trouble='';
    try{
      await rpc('fanmap_local_network',{team_key:key,operation:'join',city_id:city});
      if(name)await rpc('fanmap_intros',{team_key:key,action:'enable',nickname:name});
    }catch(e){trouble=e.message;}
    if(current!==version)return;
    await load();
    if(trouble&&current+1===version)$('localNotice').textContent=trouble;
  }
  joinForm.onsubmit=e=>{e.preventDefault();join($('joinName').value.trim());};
  $('joinQuietly').onclick=()=>join('');
  $('joinBack').onclick=chooseCity;

  async function cities(params,request){
    try{
      const list=await rpc('fanmap_city_search',params);
      if(request!==sequence)return;
      $('localNotice').textContent=list.length?'Select your city.':'No cities found. Try a nearby larger city.';
      for(const item of list)button(options,item.label,()=>pick(item));
    }catch(e){if(request===sequence)$('localNotice').textContent=e.message;}
  }
  cityForm.onsubmit=e=>{
    e.preventDefault();options.replaceChildren();const request=++sequence,q=$('cityName').value.trim();
    if(q.length<2){$('localNotice').textContent='Enter at least two letters.';return;}
    $('localNotice').textContent='Finding cities…';cities({q},request);
  };
  $('locateCity').onclick=()=>{
    const request=++sequence;options.replaceChildren();$('localNotice').textContent='Finding nearby cities…';
    const fail=()=>{if(request===sequence)$('localNotice').textContent='Enter a city name to continue.';};
    if(!navigator.geolocation){fail();return;}
    navigator.geolocation.getCurrentPosition(p=>{
      if(request!==sequence)return;
      cities({lat_hint:Math.round(p.coords.latitude*10)/10,lon_hint:Math.round(p.coords.longitude*10)/10},request);
    },fail,{timeout:10000,enableHighAccuracy:false});
  };

  // ---------- Introductions ----------
  let introRequest=0;
  async function loadIntros(action='read',extra={}){
    const area=$('fanIntroductions'),key=team,current=version,ticket=++introRequest;
    const valid=()=>current===version && page==='fans' && ticket===introRequest;
    if(!area.childElementCount)add(area,'p','Loading introductions…','muted');
    try{
      const state=await rpc('fanmap_intros',{team_key:key,action,...extra});
      if(!valid())return;
      drawIntros(state,key,valid);
      if(action==='invite')add(area,'p','Invitation sent. It appears on their Fans near me page.','muted');
      refreshWaiting(true);
    }catch(e){
      if(!valid())return;
      area.replaceChildren();add(area,'p',e.message,'muted');button(area,'Back to introductions',()=>loadIntros());
    }
  }
  function drawIntros(state,key,valid){
    const area=$('fanIntroductions');area.replaceChildren();
    if(!state.enabled){
      const card=add(area,'div',null,'intro-invite');
      add(card,'h3','Introduce yourself');
      add(card,'p','Add a first name so other '+display+' fans can say hello. They see your name and your city. If you say you’d join a watch party or tailgate, they see that too. Nothing else is shown, and you choose who to connect with.');
      const label=add(card,'label','First name or nickname'),input=add(label,'input');
      input.id='introName';input.maxLength=30;input.placeholder='Nickname';input.autocomplete='given-name';input.value=firstName();
      button(card,'Introduce me',()=>loadIntros('enable',{nickname:input.value.trim()}),MAIN);
      return;
    }
    const me=add(area,'p',null,'intro-self');
    add(me,'span','Fans see you as '+state.nickname+' in '+state.city+'. ');
    button(me,'Turn off introductions',()=>{
      if(confirm('Hide your fan card? Your pending requests, connections and conversations for this team will be removed. You can turn introductions back on later.'))loadIntros('pause');
    },FAINT);
    const groups=[['received','Said hello to you',state.fans.filter(f=>f.state==='received')],['connected','Your connections',state.fans.filter(f=>f.state==='connected')]];
    for(const band of [0,1,2,3])groups.push(['available',bandTitle(band,state),state.fans.filter(f=>f.state==='available'&&f.band===band)]);
    groups.push(['sent','Waiting for a reply',state.fans.filter(f=>f.state==='sent')]);
    for(const [status,heading,fans] of groups){
      if(!fans.length)continue;
      add(area,'h3',heading);
      const list=add(area,'div',null,'fan-list');
      for(const fan of fans)fanCard(list,fan,status,key,valid);
    }
    if(!state.fans.length){
      const empty=add(area,'div',null,'empty');
      add(empty,'h3','You’re among the first '+display+' fans here.');
      add(empty,'p','Nobody else has introduced themselves within reach of '+state.city.split(',')[0]+' yet. Invite fans you know, and look again after the next game.');
      button(empty,'Invite fans you know',invite,MAIN);
    }
  }
  function fanCard(list,fan,status,key,valid){
    const card=add(list,'article',null,'venue-card fan-card');
    add(card,'strong',fan.name);
    const where=add(card,'p',null,'fan-where');
    if(fan.city)add(where,'span',fan.city);
    if(fan.city&&status!=='connected')add(where,'span',distance(fan.miles));
    if(fan.interest)add(card,'p','Would join a '+fan.interest.toLowerCase(),'muted');
    if(status==='connected'&&fan.invite){
      const a=add(card,'a','View invitation: '+fan.event_title,'link-action');
      a.href='/?team='+encodeURIComponent(key)+'&event='+encodeURIComponent(fan.invite);
    }
    const controls=add(card,'div',null,'actions');
    const act=(label,action,style)=>button(controls,label,()=>loadIntros(action,{peer:fan.id}),style);
    if(status==='available'){act('Say hello','request',MAIN);act('Hide','close',QUIET);}
    if(status==='received'){act('Accept introduction','accept',MAIN);act('Decline','close',QUIET);button(controls,'Report',()=>openReport(fan),FAINT);}
    if(status==='sent')act('Cancel request','close',QUIET);
    if(status==='connected'){
      button(controls,fan.unread?'Message ('+fan.unread+' new)':'Message',()=>openThread(fan),MAIN);
      button(controls,'Invite to an event',async()=>{
        controls.replaceChildren();
        try{
          const {events}=await window.FANMAP_ACCESS.request('gatherings',{team:key});
          if(!valid())return;
          const hosted=events.filter(e=>e.hosting && !e.cancelled);
          for(const e of hosted)button(controls,'Send invitation: '+e.title,()=>loadIntros('invite',{peer:fan.id,event_id:e.id}));
          if(!hosted.length)add(controls,'p','Create a watch party or tailgate first, then return here to invite '+fan.name+'.');
          for(const [v,label] of [['watch','Create a watch party'],['tailgate','Create a tailgate']])
            button(controls,label,()=>{go(v);window.createLocalGathering();});
          button(controls,'Back',()=>loadIntros(),QUIET);
        }catch(e){if(valid()){add(controls,'p',e.message);button(controls,'Back',()=>loadIntros(),QUIET);}}
      });
      button(controls,'Remove',()=>{if(confirm('Remove '+fan.name+'? Your conversation is deleted and you will not be shown to each other again.'))loadIntros('close',{peer:fan.id});},FAINT);
      button(controls,'Report',()=>openReport(fan),FAINT);
    }
  }

  // ---------- Conversations ----------
  function openThread(fan){
    thread={key:team,fan};
    $('threadTitle').textContent=fan.name;$('threadWhere').textContent=fan.city||'';
    $('threadLog').replaceChildren();delete $('threadLog').dataset.last;$('threadText').value='';$('threadStatus').textContent='Loading…';
    $('threadDialog').showModal();$('threadText').focus();
    readThread();
    thread.timer=setInterval(()=>{if(document.visibilityState==='visible')readThread();},8000);
  }
  async function readThread(message){
    const open=thread;if(!open)return false;
    try{
      const state=await rpc('fanmap_thread',{team_key:open.key,peer:open.fan.id,...(message?{message}:{})});
      if(thread!==open)return false;
      drawThread(state.messages);
      $('threadStatus').textContent=state.messages.length?'':'Say hello. Keep first meetings to public places, like the watch party.';
      return true;
    }catch(e){if(thread===open)$('threadStatus').textContent=e.message;return false;}
  }
  function drawThread(messages){
    const log=$('threadLog'),newest=messages.length?String(messages.at(-1).id):'';
    if(log.dataset.last===newest)return;
    const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<80;
    log.replaceChildren();let day='';
    for(const m of messages){
      const when=new Date(m.at),label=when.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
      if(label!==day){day=label;add(log,'p',label,'thread-day');}
      const bubble=add(log,'div',null,'bubble '+(m.mine?'mine':'theirs'));
      add(bubble,'p',m.body);add(bubble,'small',(m.mine?'You, ':'')+when.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}));
    }
    log.dataset.last=newest;
    if(atEnd||messages.at(-1)?.mine)log.scrollTop=log.scrollHeight;
  }
  $('threadForm').onsubmit=async e=>{
    e.preventDefault();
    const text=$('threadText').value.trim();if(!text||!thread)return;
    $('threadSend').disabled=true;
    if(await readThread(text))$('threadText').value='';
    $('threadSend').disabled=false;$('threadText').focus();
  };
  // Enter sends on a keyboard. Shift+Enter starts a new line.
  $('threadText').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(hover:hover)').matches){e.preventDefault();$('threadSend').click();}
  });
  $('threadDialog').addEventListener('close',()=>{
    clearInterval(thread?.timer);thread=null;
    if(team&&page==='fans')loadIntros();else refreshWaiting(true);
  });
  $('threadReport').onclick=()=>{if(thread)openReport(thread.fan);};
  $('threadRemove').onclick=()=>{
    const open=thread;if(!open)return;
    if(!confirm('Remove '+open.fan.name+'? Your conversation is deleted and you will not be shown to each other again.'))return;
    $('threadDialog').close();loadIntros('close',{peer:open.fan.id});
  };

  // ---------- Reports ----------
  function openReport(fan){
    reporting={key:team,fan};
    $('reportForm').reset();$('reportError').textContent='';$('reportTitle').textContent='Report '+fan.name;
    $('reportDialog').showModal();
  }
  $('reportForm').onsubmit=async e=>{
    e.preventDefault();
    const open=reporting,data=new FormData($('reportForm')),send=$('reportForm').querySelector('button.wide');
    if(!open)return;
    send.disabled=true;
    try{
      await rpc('fanmap_report',{team_key:open.key,peer:open.fan.id,why:data.get('why'),details:String(data.get('details')||'').trim()||null});
      $('reportDialog').close();
      if($('threadDialog').open)$('threadDialog').close();
      if(team===open.key&&page==='fans')await loadIntros();
      $('localNotice').textContent='Report sent. You and '+open.fan.name+' will not be shown to each other again.';
    }catch(error){$('reportError').textContent=error.message;}
    finally{send.disabled=false;}
  };

  // ---------- What is waiting: hellos to answer and unread messages ----------
  async function refreshWaiting(force=false){
    if(!window.FANMAP_ACCESS?.isAllowed()||(!force&&Date.now()-waitingAt<45000))return;
    waitingAt=Date.now();
    try{waiting=await rpc('fanmap_network_summary',{})||{};}catch{return;}
    drawWaiting();
  }
  const phrase=t=>[t.hello?t.hello+(t.hello===1?' fan said hello':' fans said hello'):'',t.unread?t.unread+(t.unread===1?' new message':' new messages'):''].filter(Boolean).join(' · ');
  function drawWaiting(){
    const total=Object.values(waiting).reduce((sum,t)=>sum+(t.hello||0)+(t.unread||0),0);
    $('fansCount').textContent=total||'';$('fansCount').hidden=!total;$('moreDot').hidden=!total;
    const here=waiting[team],alerts=$('localAlerts');
    alerts.textContent=here&&network?.joined?phrase(here):'';alerts.hidden=!alerts.textContent;
    const elsewhere=$('localElsewhere'),names=window.FANMAP_PRIVATE_DATA?.teams||{};
    elsewhere.replaceChildren();
    for(const [key,t] of Object.entries(waiting)){
      if(key===team||!names[key]||!(t.hello||t.unread))continue;
      button(elsewhere,names[key].display+': '+phrase(t),()=>window.openFanNetwork?.(key));
    }
    elsewhere.hidden=!elsewhere.childElementCount;
  }
  setInterval(()=>{if(document.visibilityState==='visible')refreshWaiting();},60000);

  window.showLocalNetwork=(key,name,view)=>{
    section.hidden=!key && view!=='fans';
    $('localTitle').textContent=view==='fans'?'Your local network':'Fans near you';
    refreshWaiting();
    if(key===team && view===page)return;
    page=view;team=key;display=name;network=null;version++;reset();$('cityName').value='';
    $('localAlerts').hidden=true;
    if(key)load();
    else if(view==='fans'){$('localSummary').textContent='Choose a team to find its local fans.';button(actions,'Browse teams',()=>$('teamButton').click(),MAIN);}
  };
  window.refreshLocalNetwork=()=>{if(team)load();};
})();
