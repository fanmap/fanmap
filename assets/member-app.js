/* Fan Map public web app. Uses generated public data and self-hosted maps. */
(function (root) {
  'use strict';
  // Member data and state are supplied only by the authenticated API.
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const text = v => String(v == null ? '' : v);
  const esc = v => text(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normal = v => text(v).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  function safeURL(value) { try { const u = new URL(value); return ['https:','http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } }
  function day(d = new Date()) { return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); }
  function parseBaseTeams(html) {
    const m = html.match(/const PREVIEW_SCHOOLS=(.*);\r?\nconst PREVIEW_AFFILIATES=/);
    if (!m) throw new Error('The shared team data could not be read.');
    const result = JSON.parse(m[1]);
    if (!result || Array.isArray(result) || typeof result !== 'object') throw new Error('Invalid shared team data.');
    return result;
  }
  function buildTeams(env, html) {
    if (env.FANMAP_PRIVATE_DATA) {
      const data=env.FANMAP_PRIVATE_DATA;
      if(!data.teams || !data.colors || !data.stadiums)throw new Error('The member directory did not load.');
      return JSON.parse(JSON.stringify(data.teams));
    }
    if (!env.FANMAP_CATALOG || !env.FANMAP_TEAM_COLORS || !env.FANMAP_TEAM_STADIUMS || !env.FANMAP_VERIFIED_LOCATIONS || typeof env.applyFanMapVerifiedLocations !== 'function') throw new Error('A required directory asset did not load.');
    const base = env.FANMAP_BASE_TEAMS || parseBaseTeams(html || "");
    const teams = JSON.parse(JSON.stringify({...base, ...env.FANMAP_CATALOG.teams}));
    for (const [key,t] of Object.entries(teams)) {
      t.key = key;
      const meta = env.FANMAP_CATALOG.metadata[key] || {};
      t.category = meta.category || t.category || 'Other';
      t.league = meta.league || t.league || '';
      t.display = t.display || t.short || key;
      t.chapters = Array.isArray(t.chapters) ? t.chapters : [];
    }
    env.applyFanMapVerifiedLocations(teams, day());
    for (const t of Object.values(teams)) t.chapters.forEach((v,i) => { if (!v.id) v.id = t.key + '-directory-' + i; });
    return teams;
  }
  const {validCoordinates,namedVenue,watchMarkers,collegeWatchBounds}=root.FanMapNearby ||
    (typeof module !== 'undefined' && module.exports ? require('./nearby.js') : {});
  function stadiumFor(registry,key,today=day()) {
    if (!own(registry,key)) return null;
    let s = registry[key];
    if (s.upcoming && /^\d{4}-\d{2}-\d{2}$/.test(s.upcoming.effectiveFrom || '') && s.upcoming.effectiveFrom <= today) s = s.upcoming;
    return validCoordinates(s.start) ? {...s,start:[...s.start]} : null;
  }
  function cleanPin(p,teams) {
    if (!p || typeof p !== 'object' || !own(teams,p.teamKey) || !validCoordinates([p.lat,p.lng]) || typeof p.name !== 'string' || !p.name.trim()) return null;
    const date = typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && !Number.isNaN(Date.parse(p.date)) ? p.date : '';
    return {id:typeof p.id==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(p.id)?p.id:'shared-pin',teamKey:p.teamKey,name:p.name.trim().slice(0,80),note:text(p.note).slice(0,240),date,lat:p.lat,lng:p.lng};
  }
  function listingStatus(v,today=day()) {
    if (v.listingStatus === 'needs-update' || (v.eventDate && v.eventDate < today) || (v.validThrough && v.validThrough < today)) return {label:'Needs update · confirm plans',kind:'old'};
    if (v.sourceVerification || v.listingStatus === 'source-checked') return {label:'Source checked · confirm plans',kind:'checked'};
    return {label:'Listed · confirm plans',kind:'listed'};
  }
  const addressQuery = v => [namedVenue(v)?v.venue:v.name,v.addr,v.city].filter(Boolean).join(', ');
  const directions = v => 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(addressQuery(v));
  const core = {parseBaseTeams,buildTeams,validCoordinates,stadiumFor,cleanPin,listingStatus,namedVenue,watchMarkers,collegeWatchBounds,safeURL,esc,normal};
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (!root.document) return;
  if (!root.FANMAP_ACCESS?.isAllowed() || !root.FANMAP_PRIVATE_DATA) return;
  const $ = id => document.getElementById(id);
  let teams={}, teamKey='', view='home', selectedVenue='', pageLimit=40, map=null, mapGroup=null, lastMapTeam='', sharedPin=null, storageOK=true, shareData=null, toastTimer;
  let state={teamKey:'',myTeams:{},saved:[],pins:[]};
  const palette = key => root.FANMAP_TEAM_COLORS[key] || {primary:'#34343c',secondary:'#FFFFFF',onPrimary:'#FFFFFF',readable:'#C4C4CC',soft:'rgba(255,255,255,.08)'};
  function badge(key) {
    const c=palette(key), hex=(s,f)=>/^#[0-9a-f]{6}$/i.test(s||'')?s:f;
    return '<svg class="team-icon" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="'+hex(c.primary,'#34343c')+'" stroke="rgba(255,255,255,.25)"/><path d="M20 8a8 8 0 0 0-8 8c0 6 8 15 8 15s8-9 8-15a8 8 0 0 0-8-8Z" fill="'+hex(c.secondary,'#FFFFFF')+'"/><circle cx="20" cy="16" r="3" fill="'+hex(c.primary,'#34343c')+'"/></svg>';
  }
  function toast(message) { clearTimeout(toastTimer); $('toast').textContent=message; $('toast').hidden=false; toastTimer=setTimeout(()=>$('toast').hidden=true,4500); }
  let saveRevision=0;
  function persist() {
    const revision=++saveRevision;
    root.FANMAP_ACCESS.saveState(state).then(()=>{
      if(revision===saveRevision){storageOK=true;$('storageWarning').hidden=true;toast('Saved to your account.');}
    }).catch(error=>{
      if(revision===saveRevision){storageOK=false;$('storageWarning').hidden=false;toast(error.message || 'Account sync failed. Changes remain in this session only.');}
    });
    return true;
  }
  function restore() {
    const raw=root.FANMAP_ACCESS.initialState();
    if(raw && typeof raw==='object') {
      state.teamKey=own(teams,raw.teamKey)?raw.teamKey:'';
      if(raw.myTeams && typeof raw.myTeams==='object')for(const [category,key] of Object.entries(raw.myTeams)){if(own(teams,key)&&teams[key].category===category)state.myTeams[category]=key;}
      state.saved=Array.isArray(raw.saved)?raw.saved.filter(v=>v&&own(teams,v.teamKey)&&typeof v.id==='string').slice(0,500):[];
      state.pins=Array.isArray(raw.pins)?raw.pins.map(p=>cleanPin(p,teams)).filter(Boolean).slice(0,100):[];
    }
  }
  function setTheme() {
    const p=palette(teamKey);
    for (const [token,key] of Object.entries({'--team':'primary','--secondary':'secondary','--on-team':'onPrimary','--readable':'readable','--soft':'soft'})) document.documentElement.style.setProperty(token,p[key]);
    $('teamBadge').innerHTML=teamKey?badge(teamKey):'';
    $('teamLabel').textContent=teamKey?teams[teamKey].display:'Choose your team';
    document.querySelector('meta[name="theme-color"]').content=p.primary;
  }
  function makeURL(kind='watch',key=teamKey,venueID='') {
    const u=new URL('/',location.origin); if(key)u.searchParams.set('team',key); u.searchParams.set('view',kind); if(venueID)u.searchParams.set('venue',venueID); return u;
  }
  function navigate(replace=false) {
    const u=makeURL(view,teamKey,view==='watch'?selectedVenue:'');
    const share=new URL(location.href).searchParams.get('share');
    if(sharedPin && sharedPin.teamKey===teamKey && view==='tailgate' && /^[a-f0-9-]{36}$/i.test(share||''))u.searchParams.set('share',share);
    history[replace?'replaceState':'pushState']({},'',u);
  }
  function readRoute() {
    const url=new URL(location.href);
    sharedPin=root.FANMAP_SHARED_PIN?cleanPin(root.FANMAP_SHARED_PIN,teams):null;
    const requested=url.searchParams.get('team');
    teamKey=sharedPin?sharedPin.teamKey:own(teams,requested)?requested:state.teamKey;
    const requestedView=url.searchParams.get('view'); const aliases={map:'watch',parties:'watch',tailgates:'tailgate',more:'shop',fan:'shop'};
    view=sharedPin?'tailgate':['home','watch','tailgate','shop','give','news','schedule','fans','saved'].includes(requestedView)?requestedView:(own(aliases,requestedView)?aliases[requestedView]:'home');
    selectedVenue=url.searchParams.get('venue')||'';
    if(url.searchParams.has('legacyInvite'))toast('Ask the host for a new member-only meeting link.');
  }
  function selectTeam(key) {
    if(!own(teams,key))return;
    teamKey=key; selectedVenue=''; sharedPin=null; pageLimit=40; networkKind='watch'; view='home';
    $('venueSearch').value=''; $('venueFilter').value='all';
    nearbyPoint=null; $('nearbyToggle').textContent='Use my location'; $('nearbyRange').hidden=true; $('nearbyStatus').textContent='';
    if($('teamDialog').open)$('teamDialog').close(); navigate(); render();
  }
  let changingTeams=false;
  async function changeFollow(remove){
    if(changingTeams||!teams[teamKey])return;
    const key=teamKey,category=teams[key].category,picks={...state.myTeams};
    if(remove){if(picks[category]!==key)return;delete picks[category];}
    else{
      if(!picks[category] && Object.keys(picks).length>=3){toast('Remove a team from My teams to open a slot.');return;}
      picks[category]=key;
    }
    const primary=remove?(Object.values(picks).includes(state.teamKey)?state.teamKey:Object.values(picks)[0]||''):key;
    changingTeams=true;
    const previous={picks:state.myTeams,primary:state.teamKey};
    state.myTeams=picks;state.teamKey=primary;
    try{
      await root.FANMAP_ACCESS.saveState(state);
      toast(remove?'Team removed from My teams.':'My teams updated.');
    }catch(error){
      state.myTeams=previous.picks;state.teamKey=previous.primary;
      toast(error.message || 'Team changes could not be saved. Reload and try again.');
    }finally{changingTeams=false;root.showLocalNetwork('','');render();}
  }
  function openTeams() {
    $('teamSearch').value=''; $('categoryFilter').value=''; renderTeams(); $('teamDialog').showModal(); setTimeout(()=>$('teamSearch').focus(),30);
  }
  function renderTeams() {
    const q=normal($('teamSearch').value),cat=$('categoryFilter').value;
    const rows=Object.values(teams).filter(t=>(!cat||t.category===cat)&&(!q||normal([t.display,t.category,t.league,...(t.searchAliases||[])].join(' ')).includes(q))).sort((a,b)=>a.display.localeCompare(b.display));
    $('teamResults').innerHTML=rows.map(t=>'<button class="team-option" data-team="'+esc(t.key)+'" aria-pressed="'+(t.key===teamKey)+'">'+badge(t.key)+'<span><strong>'+esc(t.display)+'</strong><small>'+esc(t.category+' · '+t.league)+'</small></span></button>').join('')||'<div class="empty">No matching team. Try a different name or category.</div>';
    $('teamCount').textContent=rows.length+' teams';
  }
  const isSaved = (key,id) => state.saved.some(s=>s.teamKey===key&&s.id===id);
  const findVenue = (key,id) => own(teams,key)?teams[key].chapters.find(v=>v.id===id):null;
  function saveVenue(key,id) {
    if(!findVenue(key,id))return;
    const had=isSaved(key,id);
    if(had)state.saved=state.saved.filter(s=>!(s.teamKey===key&&s.id===id));
    else {if(state.saved.length>=500){toast('Your account has 500 saved places. Remove one before adding another.');return;}state.saved.push({teamKey:key,id});}
    const saved=persist(); renderVenues(); renderSaved();
    if(view==='watch'&&selectedVenue)showVenue(selectedVenue,false);
    if(view==='home')renderHome();
    toast(had?'Removed from saved places.':saved?'Saving to your account…':'Account sync is unavailable. Changes remain in this session only.');
  }
  const teamLine = key => '<p class="card-team">'+badge(key)+esc(teams[key].display)+'</p>';
  function card(v,key=teamKey,showTeam=false) {
    const status=listingStatus(v), named=namedVenue(v), title=named?v.venue:v.name||'Fan club', saved=isSaved(key,v.id);
    const attrs=' data-key="'+esc(key)+'" data-id="'+esc(v.id)+'"';
    const city=v.city||(showTeam?'':teams[key].display), where=v.addr||(named&&v.name)||'Confirm meeting details with the host';
    return '<article class="venue-card'+(view==='watch'&&key===teamKey&&selectedVenue===v.id?' selected':'')+'">'+
      '<div class="card-top"><div>'+(showTeam?teamLine(key):'')+(city?'<p class="card-city">'+esc(city)+'</p>':'')+
      '<h3><button class="venue-title" data-action="venue"'+attrs+'>'+esc(title)+'</button></h3></div>'+
      '<button class="save-button" data-action="save"'+attrs+' aria-pressed="'+saved+'" aria-label="'+(saved?'Unsave':'Save')+' '+esc(title)+'">'+(saved?'★':'☆')+'</button></div>'+
      '<p class="address">'+esc(where)+'</p><span class="tag '+status.kind+'">'+esc(status.label)+'</span>'+
      '<div class="card-actions"><button class="link-action" data-action="venue"'+attrs+'>View place</button>'+
      (v.addr?'<a class="link-action" target="_blank" rel="noopener noreferrer" href="'+esc(directions(v))+'">Directions ↗</a>':'')+
      '<button class="link-action" data-action="share-venue"'+attrs+'>Share</button></div></article>';
  }
  function officialLink() { const u=teamKey?safeURL(teams[teamKey].alumni_url):''; return u?'<a class="button secondary" href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">Visit the team / fan directory ↗</a>':''; }
  let nearbyPoint=null;
  function updateNearby(point) {
    nearbyPoint=point;pageLimit=40;
    $('nearbyToggle').textContent=point?'Show all locations':'Use my location';
    $('nearbyRange').hidden=!point;
    $('nearbyStatus').textContent=point?'Nearest first, using approximate directory coordinates. Search by city to include places without coordinates.':'';
    renderVenues();
  }
  function locateVenues() {
    if(nearbyPoint){updateNearby(null);return;}
    const failure=()=>{ $('nearbyToggle').disabled=false;$('nearbyStatus').textContent='Location unavailable. Search by city or venue.'; };
    if(!navigator.geolocation){failure();return;}
    $('nearbyToggle').disabled=true;$('nearbyStatus').textContent='Finding your location…';
    navigator.geolocation.getCurrentPosition(position=>{ $('nearbyToggle').disabled=false;updateNearby(position.coords); },failure,{enableHighAccuracy:false,timeout:12000,maximumAge:0});
  }
  function renderVenues() {
    if(!teamKey){if(view==='watch')renderNetwork('watchNetworkMap','watch');$('resultCount').textContent='Start with your team';$('venueList').innerHTML='<div class="empty"><h3>Your people are out there.</h3><p>Choose your team to explore watch-party venues and fan clubs.</p><button class="button" data-action="choose-team">Choose your team</button></div>';$('showMore').hidden=true;return;}
    const q=normal($('venueSearch').value),f=$('venueFilter').value;
    let rows=teams[teamKey].chapters.filter(v=>(!q||normal([v.city,v.mapArea?.label,v.venue,v.name,v.addr].join(' ')).includes(q))&&(f!=='named'||namedVenue(v))&&(f!=='checked'||listingStatus(v).kind==='checked')&&(f!=='saved'||isSaved(teamKey,v.id)));
    rows=root.FanMapNearby.within(rows,nearbyPoint,Number($('nearbyRadius').value));
    if(view==='watch')renderNetwork('watchNetworkMap','watch',rows,!!(q||f!=='all'||nearbyPoint));
    $('resultCount').textContent=rows.length+' '+(rows.length===1?'location':'locations');
    $('venueList').innerHTML=rows.slice(0,pageLimit).map(v=>card(v)).join('')||'<div class="empty"><h3>'+(q || nearbyPoint?'No matches in this search.':'More fan locations are on the way.')+'</h3><p>'+(q || nearbyPoint?'Try a larger radius, search by city, or clear the filters.':'Check the team or supporter directory for current meetups while we expand this team’s coverage.')+'</p>'+officialLink()+'</div>';
    $('showMore').hidden=rows.length<=pageLimit;
    $('showMore').textContent='Show more locations ('+Math.min(rows.length,pageLimit)+' of '+rows.length+')';
  }
  function clearDetail() {
    $('watchDetail').classList.remove('has-selection');
    $('watchDetail').replaceChildren();
  }
  function showVenue(id,scroll=true) {
    const v=findVenue(teamKey,id); if(!v){selectedVenue='';clearDetail();return;}
    selectedVenue=id;
    const title=namedVenue(v)?v.venue:v.name, src=safeURL(v.src), status=listingStatus(v), saved=isSaved(teamKey,id);
    // The provider searches the supplied address; un-geocoded listings are not
    // silently given invented coordinates or put at a city/stadium center.
    const mapHTML=v.addr?'<iframe class="venue-embed" title="Map search for '+esc(title)+'" loading="lazy" referrerpolicy="strict-origin" allowfullscreen src="https://maps.google.com/maps?q='+encodeURIComponent(addressQuery(v))+'&amp;z=15&amp;output=embed"></iframe>':'<div class="empty" style="margin:0 22px"><h3>Meeting address not listed yet.</h3><p>Use the host’s source to confirm the exact location. No map pin is shown for an unknown address.</p></div>';
    $('watchDetail').classList.add('has-selection');
    $('watchDetail').innerHTML='<div class="detail-head"><button class="mobile-back" data-action="close-detail">Close place details</button><p class="card-city">'+esc(v.city||'')+'</p><h2>'+esc(title)+'</h2><p class="muted">'+esc(v.addr||v.name||'')+'</p><span class="tag '+status.kind+'">'+esc(status.label)+'</span><div class="actions">'+(v.addr?'<a class="button" href="'+esc(directions(v))+'" target="_blank" rel="noopener noreferrer">Get directions ↗</a>':'')+'<button class="button secondary" data-action="share-venue" data-key="'+esc(teamKey)+'" data-id="'+esc(id)+'">Share watch party</button><button class="button secondary" data-action="save" data-key="'+esc(teamKey)+'" data-id="'+esc(id)+'" aria-pressed="'+saved+'">'+(saved?'★ Saved':'☆ Save place')+'</button></div></div>'+mapHTML+'<div class="detail-notes"><p>'+esc(v.note||'Confirm the venue, opening hours, and current game-day plans with the host before traveling.')+'</p>'+(v.eventDate?'<p>Listed event date: '+esc(v.eventDate)+'. Confirm with the host.</p>':'')+(src?'<p><a href="'+esc(src)+'" target="_blank" rel="noopener noreferrer">Check the original source ↗</a></p>':'')+(v.sourceCheckedAt?'<p class="quiet">Source reviewed '+esc(v.sourceCheckedAt)+'. This is not a live event confirmation.</p>':'')+(v.addr?'<p class="quiet">Map search uses the listed address. Check the address and host before traveling. Directions remain available if the embedded map does not load.</p>':'')+'</div>';
    renderVenues();
    // The details open over the list on small screens and over the map on large ones.
    if(scroll){$('watchDetail').scrollTop=0;$('watchDetail').querySelector('.mobile-back').focus({preventScroll:true});}
  }
  function closeDetail() {
    const id=selectedVenue;
    selectedVenue='';clearDetail();renderVenues();navigate();
    // Hand keyboard focus back to the place that was open.
    Array.from(document.querySelectorAll('#venueList .venue-title')).find(b=>b.dataset.id===id)?.focus({preventScroll:true});
  }
  function library() {
    if(root.L||root.leaflet)return root.L||root.leaflet;
    throw new Error('The map library is unavailable.');
  }
  function pinIcon(L,key) {return L.divIcon({html:badge(key),className:'fm-pin',iconSize:[38,38],iconAnchor:[19,38],popupAnchor:[0,-36]});}
  function currentStadium(){return stadiumFor(root.FANMAP_TEAM_STADIUMS,teamKey);}
  function renderTailgate() {
    if(!teamKey){$('stadiumName').textContent='Choose your team to explore its home venue';$('stadiumNote').textContent='';$('newPin').disabled=true;$('recenter').disabled=true;$('useLocation').disabled=true;return;}
    const s=currentStadium(); $('stadiumName').textContent=s?s.name:'Home venue not mapped yet';
    $('stadiumNote').textContent=s?(s.note||'Satellite view starts at your team’s stadium or arena. Check local rules and parking before tailgating.'):'We have not mapped an exact home venue for this team. You can use your location to make a meeting point; no placeholder stadium is shown.';
    $('recenter').disabled=!s; $('useLocation').disabled=false; $('newPin').disabled=!s&&!map;
    renderPins();
    if(view!=='tailgate')return;
    try{
      const L=library();
      if(!map){
        $('tailgateMap').innerHTML='';
        map=L.map('tailgateMap',{zoomControl:true,scrollWheelZoom:false});
        const imagery=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,referrerPolicy:'strict-origin',attribution:'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community'});
        const street=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'});
        imagery.addTo(map); L.control.layers({'Satellite':imagery,'Street map':street},null,{collapsed:true}).addTo(map);
        mapGroup=L.layerGroup().addTo(map);
        map.on('click',e=>openPin(e.latlng.lat,e.latlng.lng));
        let tileErrors=0;imagery.on('tileerror',()=>{if(++tileErrors===4)$('mapHelp').textContent='Satellite imagery is not loading. Try Street map in the layer control. Coordinates and sharing remain available.';});
      }
      if(lastMapTeam!==teamKey){map.setView(s?s.start:[20,0],s?17:2);lastMapTeam=teamKey;}
      mapGroup.clearLayers();
      if(s)L.marker(s.start,{icon:pinIcon(L,teamKey)}).addTo(mapGroup).bindPopup('<strong>'+esc(s.name)+'</strong><br>Home venue · check local tailgating rules.');
      const pins=state.pins.filter(p=>p.teamKey===teamKey);if(sharedPin && sharedPin.teamKey===teamKey && !pins.some(p=>p.id===sharedPin.id))pins.push(sharedPin);
      for(const p of pins)L.marker([p.lat,p.lng],{icon:pinIcon(L,p.teamKey)}).addTo(mapGroup).bindPopup('<strong>'+esc(p.name)+'</strong><br>'+esc(p.note));
      if(sharedPin && sharedPin.teamKey===teamKey)map.setView([sharedPin.lat,sharedPin.lng],17);
      $('newPin').disabled=false;
      requestAnimationFrame(()=>map.invalidateSize());
    }catch(error){console.error(error);$('tailgateMap').innerHTML='<div class="empty"><h3>The map could not load.</h3><p>Reload to try again. You can still enter coordinates with “Drop a pin” or use your location.</p></div>';$('newPin').disabled=false;}
  }
  function pinCard(p,shared=false,showTeam=false) {
    const attrs=' data-pin="'+esc(p.id)+'"'; const old=p.date&&p.date<day();
    const when=p.date?new Date(p.date+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric'}):'';
    return '<article class="pin-card">'+(showTeam?teamLine(p.teamKey):'')+'<h3>'+esc(p.name)+'</h3><p>'+esc(p.note||'Your crew’s meeting point.')+'</p>'+
      (when?'<p class="pin-date">'+esc(when)+'</p>':'')+(old?'<span class="tag old">Past date · confirm a new plan</span>':'')+
      '<div class="actions"><button class="button small" data-action="share-pin"'+attrs+'>Share</button><a class="button secondary small" href="https://www.google.com/maps/dir/?api=1&amp;travelmode=walking&amp;destination='+encodeURIComponent(p.lat+','+p.lng)+'" target="_blank" rel="noopener noreferrer">Walking directions</a></div>'+
      '<div class="card-actions"><button class="link-action" data-action="view-pin"'+attrs+'>View pin</button><button class="link-action" data-action="offline-pin"'+attrs+'>Save offline pin map</button><button class="link-action" data-action="'+(shared?'import-pin':'delete-pin')+'"'+attrs+'>'+(shared?'Save to account':'Delete')+'</button></div>'+
      '<p class="quiet">'+(shared?'Shared link · not saved to your account':'Saved to your account · not publicly posted')+'</p></article>';
  }
  function renderPins() {
    const pins=state.pins.filter(p=>p.teamKey===teamKey);
    let html='';if(sharedPin && sharedPin.teamKey===teamKey && !pins.some(p=>p.id===sharedPin.id))html+=pinCard(sharedPin,true);
    html+=pins.map(p=>pinCard(p)).join('');
    $('pinList').innerHTML=html||'<div class="empty"><h3>Meet here. Cheer together.</h3><p>Drop a pin, add a landmark, and text the exact meeting point to your crew. Nobody else can see it unless you share the link.</p></div>';
  }
  function savedPlaces() {
    return state.saved.map(s => ({s, v: findVenue(s.teamKey, s.id)})).filter(entry => entry.v);
  }
  function downloadGuide() {
    const places = savedPlaces();
    if (!places.length && !state.pins.length) return;
    const lines = ['Fan Map | Game-day guide', 'Downloaded ' + day()];
    if (places.length) lines.push('', 'WATCH-PARTY PLACES');
    for (const {s, v} of places) {
      lines.push('', teams[s.teamKey].display, namedVenue(v) ? v.venue : v.name || 'Fan club',
        [v.addr || 'Address pending', v.city].filter(Boolean).join(', '), listingStatus(v).label);
      if (v.eventDate) lines.push('Listed event date: ' + v.eventDate);
      if (safeURL(v.src)) lines.push('Host source: ' + safeURL(v.src));
    }
    if (state.pins.length) lines.push('', 'TAILGATE MEETING POINTS');
    for (const pin of state.pins) {
      lines.push('', teams[pin.teamKey].display, pin.name, pin.lat.toFixed(6) + ', ' + pin.lng.toFixed(6));
      if (pin.date) lines.push('Date: ' + pin.date);
      if (pin.note) lines.push(pin.note);
    }
    const url = URL.createObjectURL(new Blob([lines.join('\n')], {type: 'text/plain;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fan-map-game-day-' + day() + '.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function deviceSaves() {
    try { return JSON.parse(localStorage.getItem('fanmap.legacy.backup.v1')) || {}; }
    catch { return {}; }
  }
  function pendingImports() {
    const earlier=deviceSaves();
    const places=(Array.isArray(earlier.saved)?earlier.saved:[]).filter(s=>s && findVenue(s.teamKey,s.id) && !isSaved(s.teamKey,s.id));
    const pins=(Array.isArray(earlier.pins)?earlier.pins:[]).map(p=>cleanPin(p,teams)).filter(p=>p && !state.pins.some(existing=>existing.id===p.id));
    return {places,pins};
  }
  async function importDevice() {
    const {places,pins}=pendingImports();
    if (!places.length && !pins.length) return;
    if (state.saved.length+places.length>500 || state.pins.length+pins.length>100) {
      toast('There is not enough space. Remove a saved item before importing.'); return;
    }
    if (!confirm('Add '+places.length+' saved places and '+pins.length+' tailgate pins from this browser to your signed-in account?')) return;
    state.saved.push(...places);state.pins.push(...pins);
    persist(); renderSaved();
  }
  function renderSaved() {
    const pending=pendingImports();
    $('importDevice').hidden=!pending.places.length && !pending.pins.length;
    const places = savedPlaces();
    $('downloadGuide').disabled = !places.length && !state.pins.length;
    $('savedVenues').innerHTML=places.map(({s,v})=>card(v,s.teamKey,true)).join('')||'<div class="empty">Tap the star on a watch-party place to save it here.</div>';
    $('savedPins').innerHTML=state.pins.map(p=>pinCard(p,false,true)).join('')||'<div class="empty">Your saved tailgate meeting points will appear here.</div>';
  }
  function openPin(lat,lng) {
    if(!teamKey){openTeams();return;}
    const s=currentStadium();const center=validCoordinates([lat,lng])?[lat,lng]:map?[map.getCenter().lat,map.getCenter().lng]:s?s.start:null;
    $('pinForm').reset();$('pinLat').value=center?center[0].toFixed(6):'';$('pinLng').value=center?center[1].toFixed(6):'';$('pinError').textContent='';$('pinDialog').showModal();
  }
  root.downloadEventPin=(pin,b)=>downloadPinMap(pin,b);
  async function downloadPinMap(pin, button) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Preparing map…';
    try {
      const radians = pin.lat * Math.PI / 180;
      const radius = 6378137;
      const x = radius * pin.lng * Math.PI / 180;
      const y = radius * Math.log(Math.tan(Math.PI / 4 + radians / 2));
      const half = 450 / Math.cos(radians);
      const params = new URLSearchParams({
        bbox: [x-half, y-half, x+half, y+half].join(','), bboxSR: '3857',
        imageSR: '3857', size: '900,900', format: 'jpg', f: 'image'
      });
      const response = await fetch('https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?' + params);
      if (!response.ok) throw new Error();
      const photo = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 900;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(photo, 0, 0, 900, 900);
      photo.close();
      const pixels = ctx.getImageData(0, 0, 900, 900).data;
      let low = 255, high = 0;
      for (let i = 0; i < pixels.length; i += 4 * 97) {
        low = Math.min(low, pixels[i]); high = Math.max(high, pixels[i]);
      }
      if (high - low < 10) throw new Error();

      const notes = [];
      ctx.font = '22px sans-serif';
      for (const word of (pin.note || '').split(/\s+/)) {
        const last = notes.length - 1;
        if (last >= 0 && ctx.measureText(notes[last] + ' ' + word).width <= 845) notes[last] += ' ' + word;
        else notes.push(word);
      }
      const sheet = document.createElement('canvas');
      sheet.width = 900; sheet.height = 1050 + notes.length * 30;
      const pen = sheet.getContext('2d');
      pen.fillStyle = '#121417'; pen.fillRect(0, 0, sheet.width, sheet.height);
      pen.drawImage(canvas, 0, 0);
      pen.fillStyle = '#a61935'; pen.strokeStyle = 'white'; pen.lineWidth = 4;
      pen.beginPath(); pen.moveTo(450,450); pen.lineTo(435,424);
      pen.arc(450,422,15,Math.PI,2*Math.PI); pen.closePath(); pen.fill(); pen.stroke();
      pen.fillStyle = '#121417'; pen.fillRect(824,14,62,42);
      pen.fillStyle = 'white'; pen.font = '24px sans-serif'; pen.fillText('↑ N',833,44);
      pen.font = 'bold 32px sans-serif'; pen.fillText(pin.name,24,945,850);
      pen.font = '22px sans-serif'; pen.fillText(pin.lat.toFixed(6) + ', ' + pin.lng.toFixed(6),24,981);
      notes.forEach((line,i) => pen.fillText(line,24,1014+i*30,850));
      pen.font = '18px sans-serif'; pen.fillText('Fan Map  ·  Imagery courtesy of USGS The National Map',24,sheet.height-17);
      const blob = await new Promise(resolve => sheet.toBlob(resolve,'image/png'));
      if (!blob) throw new Error();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob); link.download = 'Fan-Map-' + (pin.name.replace(/[^a-z0-9]+/gi,'-') || 'tailgate') + '.png';
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      toast('Open the downloaded image for your tailgate pin and tailgate notes.');
    } catch {
      toast('Map unavailable. Connect to the internet and try a pin in a U.S. imagery coverage area.');
    } finally {
      button.disabled = false; button.textContent = label;
    }
  }
  function getPin(id){return state.pins.find(p=>p.id===id)||(sharedPin&&sharedPin.id===id?sharedPin:null);}
  function showShare(title,url,description,route='') {
    shareData={title,text:description,url}; $('shareDescription').textContent=description;$('shareURL').value=url;$('shareStatus').textContent='';
    $('smsLink').href='sms:' + (/iPad|iPhone|iPod/.test(navigator.userAgent)?'&':'?') + 'body=' + encodeURIComponent([description,route,url].filter(Boolean).join('\n'));
    $('shareFacebook').href='https://www.facebook.com/sharer/sharer.php?'+new URLSearchParams({u:url});
    $('shareX').href='https://twitter.com/intent/tweet?'+new URLSearchParams({text:title,url});
    $('nativeShare').hidden=!navigator.share; $('shareDialog').showModal();
  }
  root.showFanShare=showShare;
  // Opens another followed team's local network, for alerts that belong to a different team.
  root.openFanNetwork=key=>{
    if(!own(teams,key))return;
    teamKey=key;view='fans';selectedVenue='';sharedPin=null;navigate();render();root.scrollTo(0,0);
  };
  function shareVenue(key,id) {const v=findVenue(key,id);if(!v)return;const title=namedVenue(v)?v.venue:v.name;showShare(title,makeURL('watch',key,id).href,'Watch '+teams[key].display+' with us at '+title+(v.city?' — '+v.city:'')+'. Confirm plans with the host.',v.addr?'Driving directions: '+directions(v):'');}
  async function sharePin(p) {
    try { const url=await root.FANMAP_ACCESS.createShare(p);showShare(p.name,url,'Meet the '+teams[p.teamKey].display+' crew at '+p.name+'. Sign in to Fan Map to save the offline pin map.','Walking directions: https://www.google.com/maps/dir/?api=1&travelmode=walking&destination='+encodeURIComponent(p.lat+','+p.lng)); }
    catch(error) { toast(error.message || 'The meeting link could not be created.'); }
  }
  function externalCard(label,title,description,url,action,sponsored=false) {
    const safe=safeURL(url);if(!safe)return '';
    const giving=['NIL','FOUNDATION','ALUMNI NETWORK','FAN COMMUNITY'].includes(label);
    const preview=giving?(root.FANMAP_PRIVATE_DATA?.giveImages?.[url]||''):'';
    const arkansasGear='https://fanatics.frgimages.com/arkansas-razorbacks/mens-fanatics-cardinal-arkansas-razorbacks-iconic-t-shirt_ss5_p-201045114+u-avusnsk2ig3vzmnv5epc+v-9icybyf7umx1lfvoerxb.jpg?_hv=2';
    const photo=preview|| (label==='TEAM GEAR' && teamKey==='arkansas'?arkansasGear:label==='TEAM GEAR'?'https://www.fanatics.com/content/assets/__0-1381085203729.737.svg':label==='TICKETS'?'https://newsroom.stubhub.com/wp-content/uploads/2025/11/sh-logo-negative_250x111.png':null);
    const kicker=({NIL:'NIL',FOUNDATION:'Foundation','ALUMNI NETWORK':'Alumni network','FAN COMMUNITY':'Fan community','TEAM GEAR':'Team gear',TICKETS:'Tickets'})[label]||label;
    return '<a class="essential-card" href="'+esc(safe)+'" target="_blank" rel="noopener noreferrer'+(sponsored?' sponsored':'')+'">'+(photo?'<img class="'+(giving?'give-image':'retailer-logo')+'" src="'+esc(photo)+'" alt="" loading="lazy">':'')+'<div><p class="card-kicker">'+esc(kicker)+(sponsored?'<span class="paid">Paid link</span>':'')+'</p><h3>'+esc(title)+'</h3><p class="muted">'+esc(description)+'</p><strong>'+esc(action)+' ↗</strong></div></a>';
  }
  function merchandiseURL() {
    const affiliates=root.FANMAP_AFFILIATES||{}, aliases={arkansas:'uark'};
    const known=safeURL(affiliates[teamKey]||affiliates[aliases[teamKey]]);
    if(known)return known;
    const base=safeURL(affiliates.global);if(!base)return 'https://www.fanatics.com/';
    if(!teamKey)return base;
    const url=new URL(base);url.searchParams.set('u','https://www.fanatics.com/?query='+encodeURIComponent(teams[teamKey].display));url.searchParams.set('subId1',teamKey);url.searchParams.set('partnerpropertyid','8000432');return url.href;
  }
  function essentials() {
    const t=teams[teamKey],name=t?t.display:'your team';
    return externalCard('TEAM GEAR','Wear your colors.',name+' gear for wherever game day finds you.',merchandiseURL(),'Shop team gear',!!(root.FANMAP_AFFILIATES&&root.FANMAP_AFFILIATES.global))+
      externalCard('TICKETS','Be there for the moment.','Find tickets and choose your seat with StubHub.','https://www.stubhub.com/secure/search?q='+encodeURIComponent(t?t.display:''),'Find tickets');
  }
  let newsKey='', newsRequest=0;
  // "Georgia" also appears in "Georgia Tech"; "Chiefs" is a rugby club and an NFL team. Tell the news
  // service which sport this is and which longer team names to ignore.
  function newsContext(key) {
    const t=teams[key], name=' '+normal(t.display)+' ';
    const others=Object.values(teams).filter(o=>o.key!==key && normal(o.display)!==name.trim() && (' '+normal(o.display)+' ').includes(name));
    const sport=({College:'college sports',Rugby:'rugby',Cricket:'cricket'})[t.category] || t.league || t.category || '';
    return {sport, strict:others.some(o=>o.category!==t.category), not:[...new Set(others.map(o=>o.display))].slice(0,25)};
  }
  async function renderNews(refresh=false) {
    $('teamNews').hidden=!teamKey;
    if (!teamKey || (!refresh && newsKey===teamKey)) return;
    newsKey=teamKey;
    const request=++newsRequest, key=teamKey;
    $('newsArticles').textContent='Loading headlines…';
    try {
      const articles=await root.FANMAP_ACCESS.headlines(teams[key].display,newsContext(key));
      if (request!==newsRequest || key!==teamKey) return;
      $('newsArticles').innerHTML=articles.map(article=>{
        const url=safeURL(article.link);
        const when=Date.parse(article.published),image=safeURL(article.image);
        return url?'<a class="desk-story" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+(image?'<img loading="lazy" alt="" src="'+esc(image)+'">':'')+'<div><small>'+esc(article.publisher)+(Number.isFinite(when)?' · '+esc(new Date(when).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})):'')+'</small><h3>'+esc(article.title)+'</h3></div></a>':'';

      }).join('') || 'No recent stories for this team.';
    } catch {
      if (request===newsRequest) $('newsArticles').textContent='Headlines could not load. Use Refresh to try again.';
    }
  }
  let networkKind='watch';
  const networkMaps=new Map();
  let stateBoundaries;
  async function showStateBoundaries(entry,enabled){
    entry.useBoundaries=enabled;
    if(!enabled){
      if(entry.boundaries)entry.m.removeLayer(entry.boundaries);
      return;
    }
    if(!entry.boundaries){
      if(!stateBoundaries)stateBoundaries=fetch('/assets/us-states.json').then(response=>{
        if(!response.ok)throw new Error('State outlines unavailable');
        return response.json();
      }).catch(error=>{stateBoundaries=null;throw error;});
      let data;
      try {data=await stateBoundaries;} catch {return;}
      if(!entry.useBoundaries)return;
      if(!entry.boundaries){
        const pane=entry.m.createPane('stateOutlines');
        pane.style.zIndex='190'; // Below street tiles, above the map background.
        pane.style.pointerEvents='none';
        entry.boundaries=library().geoJSON(data,{pane:'stateOutlines',interactive:false,
          style:{color:'#637465',weight:1,fillColor:'#cdd6c8',fillOpacity:1},
          attribution:'State outlines: <a href="https://www.naturalearthdata.com/">Natural Earth</a>'});
      }
    }
    entry.boundaries.addTo(entry.m);
  }
  function fitNetwork(entry, extent) {
    const {m, rows, kind}=entry, L=library();
    const bounds=extent==='us' ? collegeWatchBounds(rows) : rows.map(row=>row.coords);
    if(bounds.length){
      m.fitBounds(L.latLngBounds(bounds),{padding:[20,20],maxZoom:kind==='tailgate'?17:13,animate:false});
    }else if(kind==='tailgate' && currentStadium()){
      m.setView(currentStadium().start,10);
    }else{
      m.setView([20,0],2);
    }
  }
  function watchPopup(row) {
    return row.listings.map(place=>'<button type="button" class="text-button map-place" data-action="venue" data-key="'+esc(teamKey)+'" data-id="'+esc(place.id)+'">'+
      esc(place.name)+'<small>'+esc([place.precision,place.city].filter(Boolean).join(' · '))+'</small></button>').join('');
  }
  function renderNetwork(id,kind,matchingPlaces,filtered=false) {
    const home=id==='networkMap', t=teams[teamKey], watch=kind==='watch';
    const places=matchingPlaces||t?.chapters||[];
    const pins=state.pins.filter(p=>p.teamKey===teamKey), stadium=currentStadium();
    const rows=watch ? watchMarkers(places) :
      [...(stadium?[{coords:stadium.start,name:stadium.name}]:[]),...pins.map(p=>({coords:[p.lat,p.lng],name:p.name,id:p.id}))];
    const caption=$(home?'networkCaption':'watchNetworkCaption');
    const controls=document.querySelector('[data-map="'+id+'"]');
    const national=watch && t?.category==='College';
    controls.hidden=!national;
    controls.querySelector('[data-extent="places"]').disabled=!rows.length;
    if(watch){
      const mapped=rows.reduce((sum,row)=>sum+row.listings.length,0);
      const total=places.length;
      caption.textContent=total ? mapped+' of '+total+' '+(total===1?'listing':'listings')+' on the map.'+
        (rows.some(row=>row.approximate)?' Rings mark approximate locations.':'')+
        (mapped<total?' Listings without a known location appear below.':'') :
        filtered?'No watch-party listings match these filters.':t?'No watch-party locations listed yet.':'Choose a team to explore its watch-party map.';
    }else{
      caption.textContent=(stadium?stadium.name+' · ':'')+pins.length+' saved tailgate pins. Open the stadium map to drop a pin.';
    }
    if(home) {
      document.querySelectorAll('[data-network]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.network===kind)));
      // Most teams have no listings yet. Say so plainly instead of showing an empty map.
      const none=watch && !!t && !places.length;
      $('homePlaces').innerHTML=watch?(places.slice(0,3).map(v=>card(v)).join('')||(none?'<div class="empty"><h3>More fan locations are on the way.</h3><p>Check the team or supporter directory for current meetups while we expand this team’s coverage.</p>'+officialLink()+'</div>':'')):(pins.slice(0,3).map(p=>pinCard(p)).join('')||'<p>No saved tailgate pins yet.</p>');
      $('networkMore').dataset.view=kind;$('networkMore').textContent=watch?'All watch-party places':'Open stadium map';
      $('networkMap').hidden=caption.hidden=$('networkMore').hidden=none;
      if(none){controls.hidden=true;return;}
    }
    try {
      const L=library();let entry=networkMaps.get(id);
      if(!entry){
        const m=L.map(id,{scrollWheelZoom:false,zoomSnap:.25});
        entry={m,layer:L.layerGroup().addTo(m)};networkMaps.set(id,entry);
      }
      const {m,layer}=entry;
      m.invalidateSize();
      const signature=JSON.stringify([teamKey,kind,filtered,rows]);
      if(entry.signature===signature)return;
      if(entry.kind!==kind){
        if(entry.tiles)m.removeLayer(entry.tiles);
        const satellite=kind==='tailgate';
        entry.tiles=L.tileLayer(satellite?'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}':'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin',attribution:satellite?'Esri, Maxar, Earthstar Geographics':'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
        const notice=controls.querySelector('[data-tile-notice]');
        notice.hidden=true;
        entry.tiles.on('loading',()=>{notice.hidden=true;});
        entry.tiles.on('tileerror',event=>{
          event.tile.style.visibility='hidden';
          notice.hidden=false;
        });
        entry.tiles.addTo(m);
      }
      const showCityCredit=watch && rows.some(row=>row.listings.some(place=>place.precision==='City area'));
      if(!!entry.cityCredit!==showCityCredit){
        const credit='City coordinates: <a href="https://www.geonames.org/">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)';
        if(showCityCredit)m.attributionControl.addAttribution(credit);
        else m.attributionControl.removeAttribution(credit);
        entry.cityCredit=showCityCredit;
      }
      layer.clearLayers();
      for(const row of rows){
        const detail=row.id?'<br><button class="text-button" data-action="view-pin" data-pin="'+esc(row.id)+'">View details</button>':'';
        const html=watch?watchPopup(row):'<strong>'+esc(row.name)+'</strong>'+detail;
        const options=row.approximate?{radius:7,color:'#67223b',weight:3,fillColor:'#fff',fillOpacity:.85}:
          {radius:7,color:'#fff',weight:2,fillColor:'#94273b',fillOpacity:1};
        L.circleMarker(row.coords,options).bindPopup(html,{maxHeight:190}).addTo(layer);
      }
      Object.assign(entry,{kind,rows});
      fitNetwork(entry,national && (!filtered||!rows.length)?'us':'places');
      showStateBoundaries(entry,!!national);
      entry.signature=signature;
    } catch {
      controls.hidden=true;
      caption.textContent='Map unavailable. Browse the listings below.';
    }
  }
  function renderHome() {
    renderNews();

    const t=teams[teamKey],keys=Object.values(state.myTeams).filter(k=>own(teams,k));
    const followed=t&&keys.includes(teamKey),previous=t&&state.myTeams[t.category];
    const label=followed?'Remove '+t.display:previous?'Replace '+teams[previous].display+' with '+t.display:'Follow '+(t?.display||'team');
    $('myTeams').innerHTML='<span class="quiet">My teams · '+keys.length+' of 3</span>'+keys.map(k=>'<button class="my-team'+(k===teamKey?' selected':'')+'" data-team="'+esc(k)+'"'+(k===teamKey?' aria-current="true"':'')+'>'+badge(k)+esc(teams[k].display)+'</button>').join('')+
      (t?'<button class="'+(followed?'link-action subtle':previous?'button secondary small':'button small')+'" data-action="'+(followed?'unfollow-team':'follow-team')+'">'+esc(label)+'</button>':'')+
      '<button class="'+(t?'text-button':'button')+'" data-action="choose-team">'+(t?'Browse teams':'Choose your team')+'</button>';
    $('homeEssentials').innerHTML=essentials();
    if(view==='home')renderNetwork('networkMap',networkKind);
    renderSupport(t);
  }
  function renderSupport(t) {
    let links='';
    if(t){
      if(t.nil)links+=externalCard('NIL',t.nil.label||'Support your athletes','Review the program and contribute directly with the provider.',t.nil.url,'Visit support program');
      if(t.foundation)links+=externalCard('FOUNDATION',t.foundation.label||'Back your program','Review giving opportunities with the linked organization.',t.foundation.url,'Explore giving');
      links+=externalCard(t.category==='College'?'ALUMNI NETWORK':'FAN COMMUNITY',t.display+(t.category==='College'?' alumni':' fans'),t.category==='College'?'Connect with your alumni network and find a local chapter.':'Explore the supporter network for your team.',t.alumni_url,t.category==='College'?'Explore alumni network':'Visit fan directory');
    }
    $('supportLinks').innerHTML=links||'<div class="empty"><p>Choose a team to see its available community and support links.</p><button class="button" data-action="choose-team">Choose your team</button></div>';
  }
  function renderSponsor() {
    const slot=$('pageSponsor');
    slot.hidden=true;slot.replaceChildren();
    if(!teamKey)return;
    const today=new Date().toISOString().slice(0,10);
    const entries=(root.FANMAP_SPONSORS||[]).filter(entry=>
      ['paid','complimentary'].includes(entry.kind) && entry.name && /^https:\/\//.test(safeURL(entry.url)) &&
      entry.pages?.includes(view) && (view!=='home' || !entry.homeMap || entry.homeMap===networkKind) && (!entry.starts || entry.starts<=today) && (!entry.ends || today<=entry.ends));
    const partner=entries.find(e=>e.team===teamKey)||entries.find(e=>e.team==='*');
    if(!partner)return;
    const anchors={home:'networkCaption',watch:'watchNetworkCaption',tailgate:'mapHelp',news:'newsArticles',shop:'homeEssentials',give:'supportLinks',saved:'downloadGuide'};
    const anchor=$(anchors[view]);if(!anchor)return;
    anchor.after(slot);
    const label=partner.kind==='paid'?'Sponsored':'Community spotlight';
    const photo=typeof partner.image==='string' && partner.image.startsWith('/assets/brand/')?partner.image:safeURL(partner.image);
    slot.innerHTML='<a class="partner-banner" target="_blank" rel="noopener noreferrer sponsored" href="'+esc(safeURL(partner.url))+'">'+
      (photo?'<img alt="" loading="lazy" src="'+esc(photo)+'">':'')+
      '<span><small>'+label+'</small><strong>'+esc(partner.name)+(partner.city?' · '+esc(partner.city):'')+'</strong>'+
      (partner.copy?'<span>'+esc(partner.copy)+'</span>':'')+'</span><b>'+esc(partner.cta||'Visit website')+' ↗</b></a>';
    const image=slot.querySelector('img');if(image)image.onerror=()=>image.remove();
    slot.hidden=false;
  }
  function render() {
    setTheme();
    document.querySelectorAll('[data-view]').forEach(b=>{const on=b.dataset.view===view;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    $('homeView').hidden=!['home','give','shop','news','schedule','fans'].includes(view);
    $('watchView').hidden=view!=='watch';$('tailgateView').hidden=view!=='tailgate';$('savedView').hidden=view!=='saved';
    for(const [id,section] of [['networkSection','home'],['myTeams','home'],['shopSection','shop'],['giveSection','give']]) $(id).hidden=view!=='home' && view!==section;
    document.documentElement.dataset.view=view;
    const t=teams[teamKey];$('teamContext').textContent=t?[t.category,t.league].filter(Boolean).join(' / '):'';
    $('pageTitle').textContent=view==='home'?(t?t.display+'. Your game day.':'Find your fanhood.'):{watch:'Watch parties',tailgate:'Tailgates',saved:'Saved',schedule:'Schedule',news:'News',fans:'Fans near me',give:'Give',shop:'Shop'}[view];
    $('pageSubtitle').textContent=view==='home'?'Watch parties. Tailgates. Tickets. Team gear. Your people.':view==='fans'?'Meet local fans of '+(t?.display||'your team')+' and make a game-day plan.':view==='shop'?'Shop gear or find a seat for game day.':view==='give'?'Giving and community links for your team.':view==='schedule'?'Find your game, venue and broadcast.':view==='news'?'The latest team story from each available outlet.':view==='tailgate'?'Your stadium. Your meeting point. One text to your crew.':view==='saved'?'Starred places and tailgate pins, saved to your account. Download the guide before game day to keep them when reception drops.':'Find watch-party venues and fan clubs. Never watch alone.';
    // The partner banner shares a column with the watch-party map on wide screens, so it is placed before the map is measured.
    renderSponsor();
    if(['home','give','shop','news','schedule','fans'].includes(view)){renderHome();$('teamNews').hidden=!teamKey || !['home','news'].includes(view);$('gatherings').hidden=!teamKey || view!=='home';}
    if(view==='watch'){renderVenues();if(selectedVenue)showVenue(selectedVenue,false);else clearDetail();}
    if(view==='tailgate' && !new URL(location.href).searchParams.has('ground'))renderTailgate();if(view==='saved')renderSaved();
    root.showLocalNetwork(['home','fans'].includes(view)?teamKey:'',t?.display,view);
    root.showFanGatherings(teamKey,view,new URL(location.href).searchParams);
    window.showGameSchedule(teamKey,t,view);
  }
  function info(privacy) {
    $('infoTitle').textContent=privacy?'Your information. Your control.':'A better game-day plan.';
    $('infoContent').innerHTML=privacy?'<h3>Your member account</h3><p>Your team choices, starred locations, and meeting points are saved to your account. Only signed-in members can load the directory and use Fan Map tools.</p><h3>Sharing is your choice</h3><p>Text invitations include walking directions with the pin coordinates. The separate Fan Map link opens the member invitation. Anyone who receives or forwards a link must sign in with a verified Fan Map account to view the details. Existing links are snapshots: deleting your saved copy does not revoke a link already shared.</p><h3>Maps and your location</h3><p>For Fans near you, you can enter a city or request a GPS suggestion. Fan Map rounds the GPS hint and saves the city you select for that team. Members see group totals once ten fans join nearby. If you introduce yourself, other fans of that team see the first name and city you chose, and whether you would join a watch party or tailgate if you have said so. Nothing else is shown, and the nearest fans are listed first. Messages are private between two fans who both accepted an introduction, and are deleted when either of you removes the connection. A report keeps a copy of the conversation for review. You can leave the local network at any time. Map providers receive ordinary requests for the areas you view. Venue maps use Google Maps; tailgate maps use Esri imagery and optional OpenStreetMap tiles. Downloading a pin map requests aerial imagery from USGS. Location is saved to your account only when you save a meeting point. Sharing creates a member-only invitation record.</p><h3>Account required</h3><p>Account registration and email confirmation are required for locations and tools. Public posts and payments are not enabled. A source link or directions button opens an external provider.</p><p><a href="/privacy/" target="_blank" rel="noopener">Read the full privacy policy</a> · <a href="/terms/" target="_blank" rel="noopener">Terms</a></p>':'<h3>One team. Your whole game day.</h3><p>Home brings together watch-party discovery, stadium tailgates, merchandise, tickets, sports coverage, and available team-support links.</p><h3>Watch parties</h3><p>Choose your team, search a city, and find its venues or fan clubs. Open a place for its listed address, directions, source, and a link to text your crew.</p><h3>Tailgates</h3><p>A separate satellite map starts at your team’s mapped home stadium or arena. Tap the map to save a meeting point. Add a landmark, text walking directions, and download a pin map while connected for use without Wi-Fi.</p><h3>Directory status</h3><p>“Source checked” means a source was reviewed—not that tonight’s event is guaranteed. “Listed” records still need confirmation. “Needs update” can include an older event or listing. Always check the host’s current plans.</p><h3>Fans near me</h3><p>Pick your city for a team and introduce yourself with a first name. Fan Map shows the nearest fans of that team first and looks farther out where fans are few. Say hello, and once the other fan accepts you can message each other and invite each other to a watch party or tailgate. You can remove or report a fan at any time.</p><h3>Your saved places</h3><p>Stars and meeting points save to your account. Shared links require the recipient to sign in. A public fan board and payments are not connected in this release.</p>';
    $('infoDialog').showModal();
  }
  function bind() {
    const menu=$('memberMenu'),toggle=$('menuToggle');
    // Small screens get a tab bar fixed to the bottom edge. It lives outside the sticky header there,
    // because some mobile browsers misplace fixed elements nested inside sticky ones.
    const tabs=document.querySelector('.modes'),compact=matchMedia('(max-width:899.98px)');
    const placeTabs=()=>{if(compact.matches)document.body.append(tabs);else $('teamButton').before(tabs);};
    compact.addEventListener('change',placeTabs);placeTabs();
    document.querySelector('.skip').href='#main';
    function setMenu(open,returnFocus=false){
      menu.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
      if(returnFocus)toggle.focus();
    }
    toggle.onclick=()=>setMenu(menu.hidden);
    menu.addEventListener('click',event=>{if(event.target===menu||event.target.closest('button'))setMenu(false,true);});
    document.addEventListener('pointerdown',event=>{if(!toggle.parentElement.contains(event.target))setMenu(false);});
    document.addEventListener('focusin',event=>{if(!toggle.parentElement.contains(event.target))setMenu(false);});
    document.addEventListener('keydown',event=>{
      if(event.key!=='Escape')return;
      if(!menu.hidden){setMenu(false,true);event.preventDefault();}
      else if(view==='watch'&&selectedVenue&&!document.querySelector('dialog[open]')){closeDetail();event.preventDefault();}
    });

    $('supportLinks').addEventListener('error',event=>{
      const img=event.target;
      if(img.tagName!=='IMG')return;
      img.hidden=true;
    },true);
    $('newsArticles').addEventListener('error',event=>{if(event.target.tagName==='IMG')event.target.hidden=true;},true);
    $('teamButton').onclick=openTeams;$('teamSearch').oninput=renderTeams;$('categoryFilter').onchange=renderTeams;
    $('venueSearch').oninput=()=>{pageLimit=40;renderVenues();};$('venueFilter').onchange=()=>{pageLimit=40;renderVenues();};
    $('nearbyToggle').onclick=locateVenues;
    $('nearbyRadius').onchange=()=>{pageLimit=40;renderVenues();};
    $('clearSearch').onclick=()=>{$('venueSearch').value='';$('venueFilter').value='all';updateNearby(null);};
    $('showMore').onclick=()=>{pageLimit+=40;renderVenues();};$('aboutButton').onclick=()=>{setMenu(false,true);info(false);};$('privacyButton').onclick=()=>info(true);
    $('newPin').onclick=()=>openPin();$('recenter').onclick=()=>{const s=currentStadium();if(s&&map)map.setView(s.start,17);};
    $('useLocation').onclick=()=>{
      if(!navigator.geolocation){toast('Location is unavailable. Drop a pin on the map instead.');return;}
      $('useLocation').disabled=true;
      navigator.geolocation.getCurrentPosition(p=>{$('useLocation').disabled=false;if(map)map.setView([p.coords.latitude,p.coords.longitude],18);openPin(p.coords.latitude,p.coords.longitude);},()=>{$('useLocation').disabled=false;toast('Location was unavailable or not allowed. You can drop a pin manually.');},{enableHighAccuracy:true,timeout:12000,maximumAge:0});
    };
    $('pinForm').onsubmit=e=>{
      e.preventDefault();
      if(state.pins.length>=100){$('pinError').textContent='Your account has 100 meeting points. Delete one before adding another.';return;}
      const id=root.crypto&&crypto.randomUUID?crypto.randomUUID():'pin-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
      const p=cleanPin({id,teamKey,name:$('pinName').value,note:$('pinNote').value,date:$('pinDate').value,lat:Number($('pinLat').value),lng:Number($('pinLng').value)},teams);
      if(!p){$('pinError').textContent='Enter a name and valid latitude and longitude.';return;}
      state.pins.push(p);const ok=persist();$('pinDialog').close();renderTailgate();renderSaved();if(map)map.setView([p.lat,p.lng],17);toast(ok?'Saving the meeting point to your account…':'Changes remain in this session only until synced.');
    };
    $('copyLink').onclick=$('shareInstagram').onclick=async event=>{const instagram=event.currentTarget===$('shareInstagram');try{if(!navigator.clipboard)throw new Error('Unavailable');await navigator.clipboard.writeText($('shareURL').value);$('shareStatus').textContent=instagram?'Link copied. Paste it into an Instagram DM or a Story link sticker.':'Link copied.';}catch{$('shareURL').focus();$('shareURL').select();$('shareStatus').textContent='Select and copy the link above.';}};
    $('nativeShare').onclick=async()=>{try{await navigator.share(shareData);}catch(e){if(e.name!=='AbortError')$('shareStatus').textContent='Sharing is unavailable here. Copy the link or send a text instead.';}};
    document.addEventListener('click',e=>{
      const gameLink=e.target.closest('a[data-game-page]');
      if(gameLink && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey){
        e.preventDefault();history.pushState({},'',gameLink.href);readRoute();render();
        $('eventHeading').scrollIntoView({block:'center'});return;
      }
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.close){$(b.dataset.close).close();return;}
      if(b.dataset.team){selectTeam(b.dataset.team);return;}
      if(b.dataset.extent){
        const entry=networkMaps.get(b.closest('[data-map]').dataset.map);
        if(entry)fitNetwork(entry,b.dataset.extent);
        return;
      }
      if(b.dataset.network){networkKind=b.dataset.network;renderNetwork('networkMap',networkKind);renderSponsor();return;}
      if(b.dataset.view){view=b.dataset.view;navigate();render();root.scrollTo(0,0);return;}
      const action=b.dataset.action,key=b.dataset.key,id=b.dataset.id;
      if(action==='choose-team')openTeams();
      if(action==='follow-team'||action==='unfollow-team')changeFollow(action==='unfollow-team');
      if(action==='refresh-news')renderNews(true);
      if(action==='save')saveVenue(key,id);
      if(action==='download-guide')downloadGuide();
      if(action==='import-device')importDevice();
      if(action==='share-venue')shareVenue(key,id);
      if(action==='close-detail')closeDetail();
      if(action==='venue'){if(!findVenue(key,id))return;teamKey=key;view='watch';selectedVenue=id;render();navigate();showVenue(id);}
      const p=b.dataset.pin?getPin(b.dataset.pin):null;
      if(action==='share-pin'&&p)sharePin(p);
      if(action==='offline-pin'&&p)downloadPinMap(p,b);
      if(action==='view-pin'&&p){teamKey=p.teamKey;view='tailgate';render();navigate();if(map)map.setView([p.lat,p.lng],18);}
      if(action==='import-pin'&&p){if(state.pins.length>=100){toast('Delete a meeting point before saving another.');return;}if(!state.pins.some(x=>x.id===p.id))state.pins.push({...p});const ok=persist();renderPins();renderSaved();toast(ok?'Saving the meeting point to your account…':'Saved for this session only.');}
      if(action==='delete-pin'&&p&&confirm('Delete “'+p.name+'” from your account? Links already shared will still work.')){state.pins=state.pins.filter(x=>x.id!==p.id);persist();renderPins();renderSaved();if(view==='tailgate')renderTailgate();if(view==='home')renderNetwork('networkMap',networkKind);}
    });
    root.addEventListener('popstate',()=>{readRoute();render();});
  }
  async function boot() {
    try{
      teams=buildTeams(root);restore();readRoute();
      $('categoryFilter').innerHTML='<option value="">All sports &amp; categories</option>'+[...new Set(Object.values(teams).map(t=>t.category))].sort().map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join('');
      bind();$('bootStatus').hidden=true;$('main').hidden=false;$('teamButton').disabled=false;render();
      if(!teamKey && view!=='saved')openTeams();
    }catch(error){console.error(error);$('bootStatus').innerHTML='<h2>Fan Map could not load.</h2><p style="margin-top:12px">Check your connection and reload to try again. Your saved places have not been changed.</p><button class="button" id="reloadApp" style="margin-top:20px">Try again</button>';$('reloadApp').onclick=()=>location.reload();}
  }
  boot();
})(typeof window !== 'undefined' ? window : globalThis);
