(function(root){
  const validCoordinates = p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Number.isFinite(v)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  const namedVenue = v => !!v.venue && !/^(venue announced per game|tbd|to be announced|venue pending)$/i.test(v.venue.trim());
  function watchMarkers(places) {
    const groups = new Map();
    for (const place of places) {
      const area = place.mapArea;
      const hasPoint = validCoordinates([place.lat, place.lng]);
      const coords = hasPoint ? [place.lat, place.lng] : area && [area.lat, area.lng];
      if (!validCoordinates(coords)) continue;
      const key = coords.join(',');
      if (!groups.has(key)) groups.set(key, {coords, listings: [], approximate: true});
      const group = groups.get(key);
      const precise = hasPoint && ['venue','address'].includes(place.mapPrecision);
      if (precise) group.approximate = false;
      const precision = precise ? (place.mapPrecision === 'address' ? 'Street address' : 'Venue location') :
        hasPoint ? 'Approximate location' : 'City area';
      group.listings.push({id: place.id, name: namedVenue(place) ? place.venue : place.name || 'Fan club',
        city: hasPoint ? place.city : area.label || place.city, precision});
    }
    return Array.from(groups.values());
  }
  // Include Alaska, Hawaii and U.S. island listings in the national view when present.
  function collegeWatchBounds(markers) {
    const bounds = [[24.4,-125], [49.5,-66.7]];
    const regions = [[51,72,-180,-129],[18.8,22.4,-160.4,-154.7],[17.6,18.6,-68,-64.4],
      [13,21,144,146],[-14.5,-10.9,-171.2,-168]];
    for (const {coords} of markers) {
      const [lat,lng] = coords;
      if (regions.some(([south,north,west,east]) => lat >= south && lat <= north && lng >= west && lng <= east)) {
        bounds.push(coords);
      }
    }
    return bounds;
  }
  function distanceMiles(point,place) {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng) ||
        Math.abs(place.lat)>90 || Math.abs(place.lng)>180) return Infinity;
    const rad=Math.PI/180;
    const a=Math.sin((place.lat-point.latitude)*rad/2)**2 +
      Math.cos(point.latitude*rad)*Math.cos(place.lat*rad)*Math.sin((place.lng-point.longitude)*rad/2)**2;
    return 7917.52*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
  }
  function within(list,point,radius){
    if(!point)return list;
    return list.map(place=>({place,miles:distanceMiles(point,place)})).filter(row=>row.miles<=radius)
      .sort((a,b)=>a.miles-b.miles).map(row=>row.place);
  }
  const api={within,distanceMiles,validCoordinates,namedVenue,watchMarkers,collegeWatchBounds};
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.FanMapNearby=api;
})(globalThis);
