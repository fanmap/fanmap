(function(root){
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
  if(typeof module==='object' && module.exports)module.exports={within,distanceMiles};
  else root.FanMapNearby={within,distanceMiles};
})(globalThis);
