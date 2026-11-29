import React,{useEffect,useRef,useState} from 'react';
import {Button,Linking,Text,TextInput,View} from 'react-native';
import * as Location from 'expo-location';
import {networkRpc} from './api';

export default function LocalFans({team,name,styles}){
  const [state,setState]=useState(null),[editing,edit]=useState(false),[query,setQuery]=useState('');
  const [choices,setChoices]=useState([]),[message,setMessage]=useState(''),[events,setEvents]=useState([]);
  const generation=useRef(0);
  async function update(operation='read',extra={}){
    const request=++generation.current;
    setMessage('');setChoices([]);edit(false);
    try{
      const next=await networkRpc('fanmap_local_network',{team_key:team,operation,...extra});
      if(request!==generation.current)return;
      setState(next);setEvents([]);
      if(next.joined){
        const rows=await networkRpc('fanmap_local_invitations',{team_key:team});
        if(request===generation.current)setEvents(rows);
      }
    }catch(e){if(request===generation.current)setMessage(e.message);}
  }
  useEffect(()=>{update();return ()=>{generation.current++;};},[team]);
  async function search(gps){
    const request=++generation.current;
    setChoices([]);setMessage('Finding cities…');
    try{
      let args={q:query.trim()};
      if(gps){
        const permission=await Location.requestForegroundPermissionsAsync();
        if(!permission.granted)throw Error('Enter your city to continue.');
        const {coords}=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
        args={lat_hint:Math.round(coords.latitude*10)/10,lon_hint:Math.round(coords.longitude*10)/10};
      }else if(args.q.length<2)throw Error('Enter at least two letters.');
      const rows=await networkRpc('fanmap_city_search',args);
      if(request===generation.current){setChoices(rows);setMessage(rows.length?'Select your city to join.':'Try a nearby larger city.');}
    }catch(e){if(request===generation.current)setMessage(e.message);}
  }
  const open=path=>Linking.openURL('https://fanmap.com/?team='+encodeURIComponent(team)+path).catch(()=>setMessage('Could not open Fan Map.'));
  return <View style={styles.row}><Text style={styles.name}>Fans near you</Text><Button title="Fans near me · introductions" onPress={()=>open('&view=fans')}/>
    <Text style={styles.detail}>{state?.joined?(state.members?state.members+' '+name+' fans near '+state.city:'Your local network near '+state.city)+'. Within 25 miles of your chosen city.':state?.follow?'Follow this team to join its local network.':'Choose a city to find fans before game day.'}</Text>
    {state && !state.follow && <Button title={state.joined?'Change city':'Choose my city'} onPress={()=>edit(true)}/>}
    {editing && <View><Text style={styles.detail}>Only your chosen city is saved. Optional GPS is rounded before lookup. City data by GeoNames (CC BY 4.0).</Text>
    <TextInput style={styles.input} value={query} onChangeText={setQuery} accessibilityLabel="City" placeholder="Charlotte"/>
    <Button title="Search cities" onPress={()=>search(false)}/><Button title="Suggest a city using GPS" onPress={()=>search(true)}/>
    {choices.map(c=><Button key={c.id} title={c.label} onPress={()=>update('join',{city_id:c.id})}/>)}</View>}
    {state?.joined && <View>
      {['Watch party','Tailgate'].map(kind=><Button key={kind} title={(state.interest===kind?'✓ ':'')+'I’d join a '+kind.toLowerCase()} onPress={()=>update('interest',{preference:state.interest===kind?null:kind})}/>)}
      {!!state.watch && <Text style={styles.detail}>{state.watch} fans would join a watch party.</Text>}
      {!!state.tailgate && <Text style={styles.detail}>{state.tailgate} fans would join a tailgate.</Text>}
      <Button title="Watch parties" onPress={()=>open('&view=watch')}/><Button title="Tailgates" onPress={()=>open('&view=tailgate')}/>
      {events.map(e=><Button key={e.id} title={e.title+' · '+e.place} onPress={()=>open('&event='+encodeURIComponent(e.id))}/>)}
      <Button title="Leave local network" onPress={()=>update('leave')}/></View>}
    {!!message && <Text style={styles.detail}>{message}</Text>}
    {(state?.joined || !state) && <Button title="Refresh local network" onPress={()=>update()}/>}
  </View>;
}
