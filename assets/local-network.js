(() => {
  const $=id=>document.getElementById(id);
  const section=$('localNetwork'), actions=$('localActions'), form=$('cityForm'), options=$('cityChoices');
  let team='',display='',version=0,sequence=0;
  const rpc=(name,args)=>window.FANMAP_ACCESS.networkRpc(name,args);
  function button(container,label,handler) {
    const b=document.createElement('button');
    b.type='button';b.className='button secondary small';b.textContent=label;b.onclick=handler;container.append(b);return b;
  }
  function chooseCity(){
    form.hidden=false;options.replaceChildren();$('localNotice').textContent='';$('cityName').focus();
  }
  function reset(){
    actions.replaceChildren();options.replaceChildren();$('localInvites').replaceChildren();
    $('localNotice').textContent='';form.hidden=true;sequence++;
  }
  async function network(operation='read',extra={}){
    const current=++version,key=team;
    reset();$('localSummary').textContent='Loading local network…';
    try{
      const state=await rpc('fanmap_local_network',{team_key:key,operation,...extra});
      if(current!==version)return;
      if(state.follow){
        $('localSummary').textContent='Add this team to My teams to join its local network.';
        button(actions,'Manage my teams',()=>$('myTeams').scrollIntoView({block:'center'}));return;
      }
      if(!state.joined){
        $('localSummary').textContent='Find other '+display+' fans near you, even before someone hosts a game.';
        button(actions,'Choose my city',chooseCity);return;
      }
      $('localSummary').textContent=(state.members?state.members+' '+display+' fans near '+state.city:'Your '+display+' network near '+state.city)+'. Includes fans whose chosen cities are within 25 miles.';
      for(const kind of ['Watch party','Tailgate']){
        const chosen=state.interest===kind;
        const b=button(actions,(chosen?'✓ ':'')+'I’d join a '+kind.toLowerCase(),()=>network('interest',{preference:chosen?null:kind}));
        b.setAttribute('aria-pressed',String(chosen));
      }
      for(const [view,label] of [['watch','watch party'],['tailgate','tailgate']]){
        button(actions,'Create a '+label,()=>{document.querySelector('nav [data-view="'+view+'"]').click();window.createLocalGathering();});
      }
      button(actions,'Change city',chooseCity);button(actions,'Leave local network',()=>network('leave'));
      button(actions,'Refresh',()=>network());
      const note=[state.interest?'Your interest: '+state.interest+'.':'',state.watch?state.watch+' fans would join a watch party.':'',state.tailgate?state.tailgate+' fans would join a tailgate.':''].filter(Boolean).join(' ');
      $('localNotice').textContent=note;
      const events=await rpc('fanmap_local_invitations',{team_key:key});
      if(current!==version)return;
      for(const e of events){
        const p=document.createElement('p'),a=document.createElement('a');
        a.href='/?team='+encodeURIComponent(key)+'&event='+encodeURIComponent(e.id);
        a.textContent=e.title+' · '+e.place+' · '+new Date(e.starts_at).toLocaleDateString();
        p.append(a);$('localInvites').append(p);
      }
    }catch(e){if(current===version){$('localNotice').textContent=e.message;$('localSummary').textContent='Local network';if(!actions.childElementCount)button(actions,'Try again',()=>network());}}
  }
  async function cities(params,request){
    try{
      const list=await rpc('fanmap_city_search',params);
      if(request!==sequence)return;
      $('localNotice').textContent=list.length?'Select your city to join.':'No cities found. Try a nearby larger city.';
      for(const item of list)button(options,item.label,()=>network('join',{city_id:item.id}));
    }catch(e){if(request===sequence)$('localNotice').textContent=e.message;}
  }
  form.onsubmit=e=>{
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
  window.showLocalNetwork=(key,name)=>{
    section.hidden=!key;if(key===team)return;
    team=key;display=name;version++;reset();$('cityName').value='';if(key)network();
  };
  window.refreshLocalNetwork=()=>{if(team)network();};
})();
