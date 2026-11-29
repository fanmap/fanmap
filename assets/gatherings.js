/* Member event directory. Host actions and RSVPs are authorized on the server. */
(() => {
  const $=id=>document.getElementById(id);
  const section=$('gatherings'), list=$('gatheringList'), form=$('gatheringForm');
  let selected='', loaded='', generation=0, draftId='', editing=false;
  let kind='',game=null,shareAfterCreate=false;
  function node(tag,text) {
    const el=document.createElement(tag);el.textContent=text;return el;
  }
  function button(title,action) {
    const el=node('button',title);el.type='button';el.className='button secondary small';el.onclick=action;return el;
  }
  async function change(control,action,fields) {
    control.disabled=true;
    try {await window.FANMAP_ACCESS.request(action,fields);await refresh();}
    catch(e){$('gatheringStatus').textContent=e.message;}
    finally{control.disabled=false;}
  }
  function openForm(event) {
    shareAfterCreate=false;form.reset();editing=!!event;draftId=event?.id || crypto.randomUUID();
    const type=event?.kind || kind;
    form.elements.kind.disabled=!!kind && !editing;
    $('gatheringTitle').textContent=editing?'Edit '+type.toLowerCase():kind?'Create a '+kind.toLowerCase():'Create an event';
    if(!editing && kind){
      form.elements.kind.value=kind;
      if(game){
        form.elements.title.value=(kind+' for '+game.name).slice(0,100);
        form.elements.details.value=game.caption+(game.ground?'\nGame venue: '+game.ground:'');
        if(game.timeKnown){const start=new Date(game.date);form.elements.starts_at.value=new Date(start-start.getTimezoneOffset()*60000).toISOString().slice(0,16);}
      }
    }
    form.querySelector('button[type="submit"]').textContent=editing?'Save changes':kind?'Create '+kind.toLowerCase():'Create event';
    if(event){
      for(const key of ['title','kind','place','address','details'])form.elements[key].value=event[key];
      const date=new Date(event.starts_at);
      form.elements.starts_at.value=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
    }
    $('gatheringError').textContent='';$('gatheringDialog').showModal();
  }
  function card(e) {
    const el=node('article','');el.className='venue-card';el.id='gathering-'+e.id;
    el.append(node('p',e.kind),node('h3',e.title),node('p',new Date(e.starts_at).toLocaleString(undefined,{dateStyle:'full',timeStyle:'short'})),
      node('strong',e.place),node('p',e.address));
    if(e.details)el.append(node('p',e.details));
    if(e.cancelled){el.append(node('strong','Cancelled by host'));return el;}
    el.append(node('p',e.going+' going'));
    if(e.listed===false)el.append(node('p','Invite-only · '+Math.max(0,3-e.going)+' more Going to list this event. Share the invitation to gather RSVPs.'));
    const actions=node('div','');actions.className='actions';
    for(const choice of ['Going','Interested','Not going']){
      const b=button(choice,()=>change(b,'rsvp',{id:e.id,choice}));b.setAttribute('aria-pressed',String(e.response===choice));
      if(e.response===choice)b.textContent='✓ '+choice;
      actions.append(b);
    }
    const invite=new URL('/',location.origin);invite.searchParams.set('team',selected);invite.searchParams.set('event',e.id);
    const sms=node('a','Text invitation');sms.className='button secondary small';
    const walk=e.kind==='Tailgate';
    const route='https://www.google.com/maps/dir/?api=1&travelmode='+(walk?'walking':'driving')+'&destination='+encodeURIComponent(e.address);
    sms.href='sms:'+(/iPad|iPhone|iPod/.test(navigator.userAgent)?'&':'?')+'body='+encodeURIComponent(e.title+' · '+e.place+' · '+new Date(e.starts_at).toLocaleString()+'\n'+(walk?'Walking':'Driving')+' directions: '+route+'\n'+invite.href);actions.append(sms);
    const directions=node('a','Directions');directions.className=sms.className;directions.target='_blank';directions.rel='noopener noreferrer';directions.href=route;actions.append(directions);
    actions.append(button('Share '+e.kind.toLowerCase(),()=>window.showFanShare(e.title,invite.href,'Join us at '+e.place+' for '+e.title+'.',(walk?'Walking':'Driving')+' directions: '+route)));
    if(e.hosting){
      actions.append(button('Share with local fans',async()=>{
        try{await window.FANMAP_ACCESS.networkRpc('fanmap_local_invitations',{team_key:selected,share_event:e.id});
          $('gatheringStatus').textContent='Local sharing enabled. The invitation appears there once three verified members RSVP Going.';window.refreshLocalNetwork?.();}
        catch(error){$('gatheringStatus').textContent=error.message;}
      }));
      actions.append(button('Edit',()=>openForm(e)));
      const cancel=button('Cancel event',()=>{if(confirm('Cancel '+e.title+' for all attendees?'))change(cancel,'cancel-gathering',{id:e.id});});actions.append(cancel);
    }
    el.append(actions);return el;
  }
  async function refresh(){
    if(!selected)return;
    const current=++generation;list.replaceChildren();$('gatheringStatus').textContent='Loading events…';
    try{
      const {events}=await window.FANMAP_ACCESS.request('gatherings',{team:selected,invitation:new URL(location.href).searchParams.get('event')});
      if(current!==generation)return;
      const matches=events.filter(e=>{
        if(kind && (e.cancelled || e.kind!==kind))return false;
        if(!game)return true;
        const day=game.timeKnown?new Date(game.date).toLocaleDateString():new Date(game.date).toLocaleDateString(undefined,{timeZone:'UTC'});
        const gameLine=(e.details||'').split('\n').find(line=>line.startsWith('Scheduled game: '));
        return gameLine?gameLine===game.caption:new Date(e.starts_at).toLocaleDateString()===day;
      });
      list.replaceChildren(...matches.map(card));
      const plural=kind==='Tailgate'?'tailgates':kind?'watch parties':'events';
      $('gatheringStatus').textContent=matches.length?'':'No '+plural+' listed '+(game?'for this game day.':'for this team yet.');
      const id=new URL(location.href).searchParams.get('event');
      if(id && matches.some(e=>e.id===id))$('gathering-'+id).scrollIntoView({block:'center'});
    }catch(e){if(current===generation)$('gatheringStatus').textContent=e.message;}
  }
  window.showFanGatherings=(team,view,params)=>{
    const visible=team && ['home','watch','tailgate'].includes(view);
    section.hidden=!visible;
    if(!visible){generation++;loaded='';return;}
    selected=team;
    kind=view==='watch'?'Watch party':view==='tailgate'?'Tailgate':'';
    const date=params.get('kickoff'),name=params.get('match');
    game=kind && params.get('team')===team && name && Number.isFinite(Date.parse(date))
      ?{name:name.slice(0,200),date,timeKnown:params.get('tbd')!=='1',ground:(params.get('ground')||'').slice(0,250)}:null;
    if(game)game.caption='Scheduled game: '+game.name+' · '+(game.timeKnown?new Date(date).toISOString().replace('T',' ').slice(0,16)+' UTC':new Date(date).toISOString().slice(0,10));
    const slot=$(view+'EventSlot');
    if(section.parentNode!==slot)slot.append(section);
    const key=JSON.stringify([team,view,game,params.get('event')]);
    if(key===loaded)return;
    loaded=key;
    $('eventHeading').textContent=kind==='Tailgate'?'Find a tailgate':kind?'Find a watch party':'Upcoming events';
    $('hostGathering').textContent=kind?'Create a '+kind.toLowerCase():'Create an event';
    $('gameContext').textContent=game?game.name+' · '+window.FanSchedules.when(game):'';
    refresh();
  };
  window.createLocalGathering=()=>{
    openForm();shareAfterCreate=true;
    $('gatheringError').textContent='Your local fan network will see this invitation once three verified members RSVP Going.';
  };
  $('hostGathering').onclick=()=>openForm();$('refreshGatherings').onclick=refresh;
  $('closeGathering').onclick=()=>$('gatheringDialog').close();
  form.onsubmit=async ev=>{
    ev.preventDefault();const submit=form.querySelector('button[type=submit]');submit.disabled=true;
    try{
      const event=Object.fromEntries(new FormData(form));event.kind=form.elements.kind.value;event.id=draftId;event.team=selected;event.starts_at=new Date(event.starts_at).toISOString();
      await window.FANMAP_ACCESS.request(editing?'edit-gathering':'publish-gathering',{event});
      $('gatheringDialog').close();
      let notice='';
      if(shareAfterCreate){
        try{await window.FANMAP_ACCESS.networkRpc('fanmap_local_invitations',{team_key:selected,share_event:event.id});notice='Event created. Share your invitation to reach three Going and appear in the local network.';}
        catch{notice='Event created. Use “Share with local fans” on the event to retry sharing.';}
      }
      await refresh();if(notice)$('gatheringStatus').textContent=notice;
    }catch(e){$('gatheringError').textContent=e.message;}
    finally{submit.disabled=false;}
  };
})();
