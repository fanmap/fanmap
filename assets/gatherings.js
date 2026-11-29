/* Member event directory. Host actions and RSVPs are authorized on the server. */
(() => {
  const $=id=>document.getElementById(id);
  const section=$('gatherings'), list=$('gatheringList'), form=$('gatheringForm');
  let selected='', loaded='', generation=0, draftId='', editing=false;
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
    form.reset();editing=!!event;draftId=event?.id || crypto.randomUUID();
    $('gatheringTitle').textContent=editing?'Edit gathering':'Host a gathering';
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
    actions.append(button('Share gathering',()=>window.showFanShare(e.title,invite.href,'Join us at '+e.place+' for '+e.title+'.',(walk?'Walking':'Driving')+' directions: '+route)));
    if(e.hosting){
      actions.append(button('Edit',()=>openForm(e)));
      const cancel=button('Cancel event',()=>{if(confirm('Cancel '+e.title+' for all attendees?'))change(cancel,'cancel-gathering',{id:e.id});});actions.append(cancel);
    }
    el.append(actions);return el;
  }
  async function refresh(){
    if(!selected)return;
    const current=++generation;list.replaceChildren();$('gatheringStatus').textContent='Loading gatherings…';
    try{
      const {events}=await window.FANMAP_ACCESS.request('gatherings',{team:selected});
      if(current!==generation)return;
      list.replaceChildren(...events.map(card));$('gatheringStatus').textContent=events.length?'':'No upcoming gatherings posted for this team.';
      const id=new URL(location.href).searchParams.get('event');
      if(id && events.some(e=>e.id===id))$('gathering-'+id).scrollIntoView({block:'center'});
    }catch(e){if(current===generation)$('gatheringStatus').textContent=e.message;}
  }
  window.showFanGatherings=team=>{
    selected=team;section.hidden=!team;
    if(team!==loaded){loaded=team;generation++;list.replaceChildren();if(team)refresh();}
  };
  let meetupRequest=0;
  window.findFanGameGatherings=async(team,game)=>{
    const request=++meetupRequest;
    const dialog=$('gameMeetups'),results=$('gameMeetupResults');
    $('gameMeetupTitle').textContent=game.name;
    results.replaceChildren(node('p','Looking for team gatherings…'));
    dialog.showModal();
    try{
      const {events}=await window.FANMAP_ACCESS.request('gatherings',{team});
      if(request!==meetupRequest || !dialog.open)return;
      const day=new Date(game.date).toLocaleDateString();
      const matches=events.filter(e=>!e.cancelled && (e.title==='Meetup for '+game.name || new Date(e.starts_at).toLocaleDateString()===day));
      results.replaceChildren(node('p',matches.length?'Team gatherings on game day. Confirm the matchup and meeting place with the host.':'No team gatherings listed for this game day yet.'));
      for(const e of matches){
        const url=new URL('/',location.origin);url.searchParams.set('team',team);url.searchParams.set('event',e.id);
        const a=node('a',e.title+' · '+e.place);a.href=url.href;a.className='button secondary small';results.append(a);
      }
      results.append(button('Host a meetup',()=>{dialog.close();window.planFanGame(team,game);}));
    }catch(e){if(request===meetupRequest)results.replaceChildren(node('p',e.message));}
  };
  $('closeGameMeetups').onclick=()=>$('gameMeetups').close();
  window.planFanGame=(team,game)=>{
    selected=team;openForm();
    form.elements.title.value=('Meetup for '+game.name).slice(0,100);
    form.elements.details.value='Game venue: '+([game.venue,game.city].filter(Boolean).join(', ')||'To be announced')+'. Add your crew’s specific meeting point.';
    if(game.timeKnown){const start=new Date(game.date);form.elements.starts_at.value=new Date(start-start.getTimezoneOffset()*60000).toISOString().slice(0,16);}
    $('gatheringTitle').textContent='Plan a game meetup';
  };
  $('hostGathering').onclick=()=>openForm();$('refreshGatherings').onclick=refresh;
  $('closeGathering').onclick=()=>$('gatheringDialog').close();
  form.onsubmit=async ev=>{
    ev.preventDefault();const submit=form.querySelector('button[type=submit]');submit.disabled=true;
    try{
      const event=Object.fromEntries(new FormData(form));event.id=draftId;event.team=selected;event.starts_at=new Date(event.starts_at).toISOString();
      await window.FANMAP_ACCESS.request(editing?'edit-gathering':'publish-gathering',{event});
      $('gatheringDialog').close();await refresh();
    }catch(e){$('gatheringError').textContent=e.message;}
    finally{submit.disabled=false;}
  };
})();
