import React, {useEffect, useState} from 'react';
import {Button, Linking, Text, View} from 'react-native';
import catalog from '../assets/schedule-teams.json';
import api from '../assets/schedule-data';

export default function Schedule({teamKey, team, styles}) {
  const sports=catalog.teams[teamKey] || {};
  const [expanded,setExpanded]=useState(false);
  const [sport,setSport]=useState(Object.keys(sports)[0]);
  const [data,setData]=useState(null);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    setData(null);setMessage('');
    if(expanded && sport){
      api.load(catalog.sports[sport].path,sports[sport],'')
        .then(result=>{if(current)setData(result);})
        .catch(()=>{if(current)setMessage('Schedule unavailable. Open the schedule source for updates.');});
    }
    return ()=>{current=false;};
  },[expanded,sport,teamKey]);
  const upcoming=data?.games.filter(g=>!g.final&&(g.live||Date.parse(g.date)>=Date.now())) || [];
  const open=url=>Linking.openURL(url).catch(()=>setMessage('This link could not open.'));
  return <View style={styles.row}>
    <Button title={expanded?'Close schedule':'Schedule & TV'} onPress={()=>setExpanded(!expanded)}/>
    {expanded && <View>
      {Object.keys(sports).map(code=><Button key={code} title={(sport===code?'✓ ':'')+catalog.sports[code].label} onPress={()=>setSport(code)}/>)}
      <Text style={styles.detail}>{message || (data?(upcoming.length?'Times in your time zone.':'No upcoming games listed.'):(sport?'Loading schedule…':'Open the league schedule for fixtures and broadcasts.'))}</Text>
      {upcoming.map(game=><View key={game.id} style={styles.row}>
        <Text style={styles.detail}>{game.site} · {api.when(game)}</Text><Text style={styles.name}>{game.name}</Text>
        <Text style={styles.detail}>{[game.venue,game.city].filter(Boolean).join(', ') || 'Venue to be announced'}</Text>
        <Text style={styles.detail}>{game.networks.join(', ') || 'TV / stream not listed'}</Text>
        {!!game.venue && <Button title="Venue map" onPress={()=>open(api.mapLink([game.venue,game.city].filter(Boolean).join(', ')))}/>}
        {!/cancel|postpon/i.test(game.status) && ['watch','tailgate'].map(view=><Button key={view} title={view==='watch'?'Watch parties':'Tailgates'} onPress={()=>open('https://fanmap.com'+api.activityUrl(teamKey,view,game))}/>)}
        {!!game.source && <Button title="Game details" onPress={()=>open(game.source)}/>}
      </View>)}
      <Button title="Schedule source" onPress={()=>open(api.source(team))}/>
    </View>}
  </View>;
}
