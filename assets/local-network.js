(() => {
  const $=id=>document.getElementById(id);
  const section=$('localNetwork'), actions=$('localActions'), form=$('cityForm'), options=$('cityChoices');
  let team='',display='',page='',version=0,sequence=0;
  const rpc=(name,args)=>window.FANMAP_ACCESS.networkRpc(name,args);
  function button(container,label,handler,quiet=false) {
    const b=document.createElement('button');
    b.type='button';b.className=quiet?'link-action':'button secondary small';b.textContent=label;b.onclick=handler;container.append(b);return b;
  }
  function chooseCity(){
    form.hidden=false;options.replaceChildren();$('localNotice').textContent='';$('cityName').focus();
  }
  function reset(){
    $('fanIntroductions').replaceChildren();actions.replaceChildren();options.replaceChildren();$('localInvites').replaceChildren();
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
        button(actions,'Manage my teams',()=>{document.querySelector('nav [data-view="home"]').click();$('myTeams').scrollIntoView({block:'center'});});return;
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
      button(actions,'Change city',chooseCity,true);button(actions,'Leave local network',()=>network('leave'),true);
      button(actions,'Refresh',()=>network(),true);
      const note=[state.interest?'Your interest: '+state.interest+'.':'',state.watch?state.watch+' fans would join a watch party.':'',state.tailgate?state.tailgate+' fans would join a tailgate.':''].filter(Boolean).join(' ');
      $('localNotice').textContent=note;
      if(page==='fans')loadIntros();
      else button(actions,'Meet local fans',()=>document.querySelector('nav [data-view="fans"]').click());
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
  let introRequest=0;
  function line(container,tag,text){
    const n=document.createElement(tag);n.textContent=text;container.append(n);return n;
  }
  async function loadIntros(action='read',extra={}){
    const area=$('fanIntroductions'),key=team,current=version,ticket=++introRequest;
    const valid=()=>current===version && page==='fans' && ticket===introRequest;
    area.replaceChildren();line(area,'p','Loading introductions…');
    try{
      const state=await rpc('fanmap_intros',{team_key:key,action,...extra});
      if(!valid())return;
      area.replaceChildren();line(area,'h3','Fan introductions');
      if(!state.enabled){
        line(area,'p','Let nearby fans of '+display+' see your nickname and game-day interest. You decide which introductions to accept.');
        const label=line(area,'label','Your first name or nickname'),input=document.createElement('input');
        input.maxLength=30;input.placeholder='Nickname';label.append(input);
        button(area,'Open to introductions',()=>loadIntros('enable',{nickname:input.value.trim()}));return;
      }
      line(area,'p','Visible to nearby '+display+' fans as '+state.nickname+'.');
      button(area,'Turn off introductions',()=>{if(confirm('Hide your fan card? Your pending requests and connections for this team will be removed. You can turn introductions back on later.'))loadIntros('pause');},true);
      const groups=[['received','Introduction requests'],['connected','Your connections'],['available','Open to meeting fans'],['sent','Sent requests']];
      for(const [status,heading] of groups){
        const rows=state.fans.filter(f=>f.state===status);if(!rows.length)continue;
        line(area,'h3',heading);
        for(const fan of rows){
          const card=document.createElement('article');card.className='venue-card';area.append(card);
          line(card,'strong',fan.name);if(fan.interest)line(card,'p','Interested in a '+fan.interest.toLowerCase());
          const controls=document.createElement('div');controls.className='actions';card.append(controls);
          const act=(label,action,quiet)=>button(controls,label,()=>loadIntros(action,{peer:fan.id}),quiet);
          if(status==='available'){act('Say hello','request');act('Hide','close',true);}
          if(status==='received'){act('Accept introduction','accept');act('Decline','close',true);}
          if(status==='sent')act('Cancel request','close',true);
          if(status==='connected'){
            if(fan.invite){
              const a=document.createElement('a');a.href='/?team='+encodeURIComponent(key)+'&event='+encodeURIComponent(fan.invite);a.textContent='View invitation: '+fan.event_title;card.append(a);
            }
            button(controls,'Invite to an event',async()=>{
              controls.replaceChildren();
              try{
                const {events}=await window.FANMAP_ACCESS.request('gatherings',{team:key});
                if(!valid())return;
                const hosted=events.filter(e=>e.hosting && !e.cancelled);
                for(const e of hosted)button(controls,'Send invitation: '+e.title,()=>loadIntros('invite',{peer:fan.id,event_id:e.id}));
                if(!hosted.length)line(controls,'p','Create a watch party or tailgate first, then return here to invite '+fan.name+'.');
                for(const [v,label] of [['watch','Create a watch party'],['tailgate','Create a tailgate']])
                  button(controls,label,()=>{document.querySelector('nav [data-view="'+v+'"]').click();window.createLocalGathering();});
                button(controls,'Back',()=>loadIntros());
              }catch(e){if(valid()){line(controls,'p',e.message);button(controls,'Back',()=>loadIntros());}}
            });
            act('Remove connection','close',true);
          }
        }
      }
      if(!state.fans.length)line(area,'p','Your card is ready. Check back for other local fans who open introductions.');
      if(action==='invite')line(area,'p','Invitation sent. It appears in their Fans near me page.');
    }catch(e){if(valid()){area.replaceChildren();line(area,'p',e.message);button(area,'Back to introductions',()=>loadIntros());}}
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
  window.showLocalNetwork=(key,name,view)=>{
    section.hidden=!key && view!=='fans';
    $('localTitle').textContent=view==='fans'?'Your local network':'Fans near you';
    if(key===team && view===page)return;page=view;
    team=key;display=name;version++;reset();$('cityName').value='';if(key)network();else if(view==='fans'){$('localSummary').textContent='Choose a team to find its local fans.';button(actions,'Browse teams',()=>$('teamButton').click());}
  };
  window.refreshLocalNetwork=()=>{if(team)network();};
})();
