(() => {
  const cache=new Map();
  const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  function knownVenue(query,team){
    const [name,city]=query.split(',').map(norm);
    // Center published in the venue operator's contact-page map.
    if(/^(simmons (first )?(bank )?arena|verizon arena|alltel arena)$/.test(name)&&city?.includes('little rock'))
      return {name:'Simmons Bank Arena, North Little Rock, AR',point:[34.754874,-92.2642956]};
    // OpenStreetMap venue centroids, matched by both venue and city.
    const fayetteville={
      'bud walton arena':[36.0615698,-94.1781075],
      'baum walker stadium':[36.050156,-94.1831402],
      'bogle park':[36.0592426,-94.1766783],
      'barnhill arena':[36.0665975,-94.1779979],
      'razorback field':[36.0584195,-94.1767162]
    };
    if(city==='fayetteville' && /,\s*(ar|arkansas)\s*$/i.test(query) && Object.hasOwn(fayetteville,name))
      return {name:query,point:fayetteville[name]};
    const all=window.FANMAP_TEAM_STADIUMS||{};
    const s=all[team];
    if(s && !city && norm(s.name)===name && valid(s.start))return {name:s.name,point:s.start};
  }
  async function lookup(q){
    if(cache.has(q))return cache.get(q);
    const url=new URL('https://photon.komoot.io/api/');url.searchParams.set('q',q);url.searchParams.set('limit','6');
    const r=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error();
    const rows=(await r.json()).features.flatMap(f=>{
      const p=f.properties||{},xy=f.geometry?.coordinates;
      if(!p.name || !Array.isArray(xy))return [];
      const point=[xy[1],xy[0]];if(!valid(point))return [];
      const city=p.city||p.district||'';
      return [{name:[p.name,city,p.state,p.country].filter(Boolean).join(', '),short:p.name,city,region:p.state||'',point}];
    });
    if(rows.length)cache.set(q,rows);return rows;
  }
  function mount(container,{team,ground='',centerHint=null,point=null,onPick}){
    const L=window.L||window.leaflet;
    let alive=true,seq=0,marker,selection,venue=ground,map;
    container.replaceChildren();
    function add(parent,tag,text){const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;}
    function btn(parent,label,fn){const b=add(parent,'button',label);b.type='button';b.className='button secondary small';b.onclick=fn;return b;}
    const label=add(container,'label','Arena or stadium');const input=add(label,'input','');
    input.value=ground;input.placeholder='Venue name and city';input.maxLength=240;
    const controls=add(container,'div','');controls.className='actions';
    btn(controls,'Find arena',()=>search(input.value.trim()));
    btn(controls,'Use my location now',()=>{
      const request=++seq;choices.replaceChildren();status.textContent='Finding your location…';
      const fail=()=>{if(alive&&request===seq)status.textContent='Location unavailable. Search for the arena or place your pin on the map.';};
      if(!navigator.geolocation){fail();return;}
      navigator.geolocation.getCurrentPosition(p=>{
        if(!alive||request!==seq)return;
        const at=[p.coords.latitude,p.coords.longitude];if(!valid(at)){fail();return;}
        map?.setView(at,18);pick(at);status.textContent='Pin set at your location. Adjust it before sharing.';
      },fail,{enableHighAccuracy:true,timeout:12000,maximumAge:0});
    });
    const choices=add(container,'div','');choices.className='actions';
    const canvas=add(container,'div','');canvas.style.cssText='height:285px;width:100%;margin-top:.8rem;background:#25282b';canvas.setAttribute('aria-label','Tailgate meeting pin map');
    const status=add(container,'p','');status.setAttribute('role','status');
    if(L){
      map=L.map(canvas,{scrollWheelZoom:false}).setView([27,0],2);
      map.attributionControl.addAttribution('Venue search: <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> via Photon');
      const imagery=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagery © Esri and contributors'});
      const streets=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin',attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'});
      imagery.addTo(map);L.control.layers({'Satellite':imagery,'Street map':streets}).addTo(map);
      map.on('click',e=>pick([e.latlng.lat,e.latlng.lng]));
      btn(controls,'Drop pin at map center',()=>{const c=map.getCenter();pick([c.lat,c.lng]);});
      requestAnimationFrame(()=>{if(alive)map.invalidateSize();});
    }
    function pick(at){
      if(!valid(at))return;
      if(map && map.getZoom()<14){status.textContent='Zoom in to the parking lot or entrance before placing your pin.';return;}
      seq++;choices.replaceChildren();selection=at.map(x=>Number(x.toFixed(6)));
      if(map){
        if(!marker){marker=L.marker(selection,{draggable:true,icon:L.divIcon({className:'',html:'<span style="display:block;border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#a21c36;width:24px;height:24px"></span>',iconSize:[24,24],iconAnchor:[12,24]})}).addTo(map);
          marker.on('dragend',()=>{const c=marker.getLatLng();pick([c.lat,c.lng]);});}
        marker.setLatLng(selection);
      }
      status.textContent='Meeting pin set. Tap another spot or drag the pin to adjust.';onPick(selection,venue);
    }
    function center(item){
      seq++;venue=item.name;input.value=venue;choices.replaceChildren();
      selection=null;if(marker){marker.remove();marker=null;}onPick(null,venue);
      map?.setView(item.point,17);
      status.textContent='Map centered on '+item.name+'. Tap your meeting spot to drop the pin.';
    }
    async function search(query){
      const id=++seq;choices.replaceChildren();
      if(query.length<2){status.textContent='Enter an arena name and city.';return;}
      const known=knownVenue(query,team);if(known){center(known);return;}
      status.textContent='Finding '+query+'…';
      try{
        const rows=await lookup(query);if(!alive||id!==seq)return;
        const [name,city,region]=query.split(',').map(norm);
        const exact=rows.filter(r=>norm(r.short)===name && (!city||norm(r.city)===city) && (!region||norm(r.region)===region));
        if(exact.length===1 && city){center(exact[0]);return;}
        status.textContent=rows.length?'Choose the matching venue, then place your pin.':'Venue not found. Try a shorter name and city, use GPS, or zoom the map.';
        rows.forEach(r=>btn(choices,r.name,()=>center(r)));
      }catch{if(alive&&id===seq)status.textContent='Arena search unavailable. Use GPS or zoom the map and select your spot.';}
    }
    input.addEventListener('input',()=>{
      seq++;choices.replaceChildren();if(marker){marker.remove();marker=null;}selection=null;venue=input.value.trim();onPick(null,venue);
    });
    input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();search(input.value.trim());}});
    if(valid(point)){map?.setView(point,18);pick(point);}
    else if(valid(centerHint)&&ground)center({name:ground,point:centerHint});else if(ground)search(ground);else status.textContent='Find your arena, use GPS, or zoom in and tap your meeting spot.';
    return {destroy(){alive=false;seq++;map?.remove();container.replaceChildren();}};
  }
  window.FanArenaPlanner={mount};
})();
