import LocalFans from './LocalFans';
import Schedule from './Schedule';
import WatchPartyMap from './WatchPartyMap';
import React, {useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Linking, Platform, Pressable, SafeAreaView, ScrollView, Share, StyleSheet, Text, TextInput, View} from 'react-native';
import * as Location from 'expo-location';
import {within} from '../assets/nearby';
import {StatusBar} from 'react-native';
import {register, restore, availableProviders, socialSignIn, signIn, signOut, headlines, saveMemberState, eventRequest} from './api';

function Button({title, onPress, disabled}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={styles.button}><Text style={styles.buttonText}>{title}</Text></Pressable>;
}
function Field({label, ...props}) {
  return <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor="#adb1bc" style={styles.input} {...props}/>;
}
export default function App() {
  const [data,setData] = useState(null), [busy,setBusy] = useState(true), [message,setMessage] = useState('');
  const [signup,setSignup] = useState(false), [email,setEmail] = useState(''), [password,setPassword] = useState(''), [name,setName] = useState('');
  const [saving,setSaving]=useState(false);
  const [point,setPoint]=useState(null),[radius,setRadius]=useState(25);
  const [team,setTeam] = useState(''), [search,setSearch] = useState('');
  function showMember(result) {
    setPoint(null);setData(result); setTeam(result?.state?.teamKey || ''); setSearch('');
  }
  useEffect(() => { restore().then(showMember).catch(e => setMessage(e.message)).finally(() => setBusy(false)); }, []);
  const [providers,setProviders]=useState([]);
  useEffect(()=>{ availableProviders().then(setProviders).catch(()=>{}); },[]);
  async function connect(provider) {
    setBusy(true);setMessage('');
    try {
      const result=await socialSignIn(provider);
      if(result)showMember(result);
    } catch(e) {setMessage(e.message);} finally {setBusy(false);}
  }
  async function submit() {
    setMessage(''); setBusy(true);
    try {
      if (signup) {
        if (name.trim().length < 2 || password.length < 8) throw new Error('Enter your name and a password of at least eight characters.');
        await register(email.trim(),password,name.trim()); setPassword(''); setSignup(false);
        setMessage('Check your email to confirm your account, then sign in.');
      } else { showMember(await signIn(email.trim(),password)); setPassword(''); }
    } catch (e) { setMessage(e.message); } finally { setBusy(false); }
  }
  const teams = data?.payload?.teams || {}, selected = teams[team];
  const supportLinks=selected?[
    selected.nil,selected.foundation,
    selected.alumni_url && {label:selected.category==='College'?'Alumni network':'Fan community',url:selected.alumni_url}
  ].filter(link=>link && /^https?:\/\//.test(link.url)):[];
  const [news,setNews]=useState([]), [newsStatus,setNewsStatus]=useState('');
  useEffect(()=>{
    let current=true; setNews([]); setNewsStatus('');
    if (selected) {
      setNewsStatus('Loading headlines…');
      headlines(selected.display).then(rows=>{if(current){setNews(rows);setNewsStatus(rows.length?'':'No recent headlines.');}})
        .catch(()=>{if(current)setNewsStatus('Headlines unavailable.');});
    }
    return ()=>{current=false;};
  },[selected]);
  async function saveChange(next) {
    if (saving) return;
    setSaving(true);setMessage('');
    try {
      const saved=await saveMemberState(next,data.revision);
      setData({...data,state:next,revision:saved.revision});
    } catch(e) {
      if ([401,409].includes(e.status)) {
        try {
          const latest=await restore();
          if (!latest) showMember(null); else setData(latest);
          setMessage('Your account was refreshed. Check your selections and try again.');
        } catch(err) {setMessage(err.message);}
      } else setMessage(e.message);
    } finally {setSaving(false);}
  }
  function followTeam() {
    const picks=data.state?.myTeams || {};
    if(!picks[selected.category] && Object.keys(picks).length>=3){
      setMessage('Remove one of your three teams before following another category.');return;
    }
    saveChange({...data.state,teamKey:team,myTeams:{...picks,[selected.category]:team}});
  }
  function removeTeam(){
    const picks={...data.state.myTeams};delete picks[selected.category];
    saveChange({...data.state,myTeams:picks,teamKey:team===data.state.teamKey?Object.values(picks)[0]||'':data.state.teamKey});
  }
  function toggleVenue(id) {
    const places=data.state?.saved || [];
    const match=v=>v.id===id && v.teamKey===team;
    saveChange({...data.state,saved:places.some(match)?places.filter(v=>!match(v)):[...places,{id,teamKey:team}]});
  }
  const [events,setEvents]=useState([]),[eventsStatus,setEventsStatus]=useState(''),[refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let current=true;setEvents([]);setEventsStatus('');
    if(team && data){
      setEventsStatus('Loading events…');
      eventRequest('gatherings',{team}).then(result=>{
        if(current){setEvents(result.events);setEventsStatus(result.events.length?'':'No upcoming events posted.');}
      }).catch(e=>{if(current)setEventsStatus(e.message);});
    }
    return ()=>{current=false;};
  },[team,!!data,refresh]);
  function eventDirections(event){
    return 'https://www.google.com/maps/dir/?api=1&travelmode='+(event.kind==='Tailgate'?'walking':'driving')+'&destination='+encodeURIComponent(event.address);
  }
  async function shareInvite(title, params, route='') {
    const query=Object.entries({team,...params}).map(([key,value])=>key+'='+encodeURIComponent(value)).join('&');
    try {await Share.share({message:title+' · https://fanmap.com/?'+query+(route?'\n'+route:'')});}
    catch {setMessage('Your device could not open sharing. Please try again.');}
  }
  async function respond(id,choice){
    setSaving(true);setMessage('');
    try{await eventRequest('rsvp',{id,choice});setRefresh(v=>v+1);}
    catch(e){setMessage(e.message);}finally{setSaving(false);}
  }
  const query = search.toLowerCase().trim();
  const places = useMemo(() => selected ? within(selected.chapters,point,radius).filter(v => [v.venue,v.name,v.addr,v.city].join(' ').toLowerCase().includes(query)) : [], [selected,point,radius,query]);
  const rows = selected ? places :
    Object.values(teams).filter(t => [t.display,t.league,t.category,...(t.searchAliases||[])].join(' ').toLowerCase().includes(query));
  async function locate() {
    if(point){setPoint(null);return;}
    try{
      const permission=await Location.requestForegroundPermissionsAsync();
      if(!permission.granted)throw new Error('Search by city to find venues without sharing your location.');
      const location=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
      setPoint(location.coords);setMessage('');
    }catch(e){setMessage(e.message);}
  }
  return <SafeAreaView style={styles.screen}><StatusBar barStyle="light-content"/><KeyboardAvoidingView style={styles.body} behavior={Platform.OS==='ios'?'padding':undefined}>
    {busy ? <ActivityIndicator accessibilityLabel="Connecting" color="#eee"/> : !data ?
      <ScrollView keyboardShouldPersistTaps="handled"><Image source={require('./brand.png')} accessibilityLabel="Fan Map" resizeMode="contain" style={{width:120,height:80}}/>
      <Text style={styles.title}>Find your fanhood.</Text><Text style={styles.detail}>Find your team’s watch parties and fan clubs wherever game day takes you.</Text>
      {providers.map(([id,label])=><Button key={id} title={'Continue with '+label} onPress={()=>connect(id)}/>)}
      {signup && <Field label="Display name" value={name} onChangeText={setName}/>}
      <Field label="Email address" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail}/>
      <Field label="Password" secureTextEntry autoComplete={signup?'new-password':'current-password'} value={password} onChangeText={setPassword}/>
      <Button title={signup?'Create account':'Sign in'} onPress={submit}/><Button title={signup?'Already a member? Sign in':'Create a Fan Map account'} onPress={()=>{setSignup(!signup);setMessage('');}}/>
      <Text accessibilityLiveRegion="polite" style={styles.detail}>{message}</Text></ScrollView> :
      <><Text style={styles.title}>{selected?.display || 'Find your team'}</Text>
      <Text style={styles.detail}>{selected?'Watch-party places and fan clubs. Confirm game-day details with the host.':'Search the member directory by team, sport, or league.'}</Text>
      {selected && (data.state?.myTeams?.[selected.category]===team ? <Button disabled={saving} title={"Remove "+selected.display} onPress={removeTeam}/> : <Button disabled={saving} title={data.state?.myTeams?.[selected.category]?"Replace "+teams[data.state.myTeams[selected.category]].display+" with "+selected.display:"Follow "+selected.display} onPress={followTeam}/>)}
      {selected && <Button title="Browse other teams" onPress={()=>{setTeam('');setSearch('');setPoint(null);}}/>}
      {selected && <Button title={point?'Show all locations':'Use my location'} onPress={locate}/>}
      {selected && point && <View><Text style={styles.detail}>Approximate directory locations within {radius} miles</Text><View style={{flexDirection:'row',justifyContent:'space-between'}}>{[5,10,25,50].map(m=><Button key={m} title={m+' mi'} onPress={()=>setRadius(m)}/>)}</View></View>}
      <Field label={selected?'Search city or venue':'Search teams'} value={search} onChangeText={setSearch}/>
      {selected && <WatchPartyMap key={team} team={selected} places={places} filtered={!!(point || query)}/>}
      <FlatList data={rows} ListHeaderComponent={selected && !search ? <View>
      <LocalFans key={team+String(Object.values(data.state?.myTeams||{}).includes(team))} team={team} name={selected.display} styles={styles}/>
      <Schedule key={team} teamKey={team} team={selected} styles={styles}/>
      {!!supportLinks.length && <Text style={styles.name}>Give</Text>}
      {supportLinks.map(link=><Pressable key={link.url} accessibilityRole="link" style={styles.row} onPress={()=>Linking.openURL(link.url).catch(()=>setMessage('This organization’s site could not open.'))}>
        {!!data.payload.giveImages?.[link.url] && <Image resizeMode="contain" style={{height:130,width:'100%'}} source={{uri:data.payload.giveImages[link.url]}}/>}
        <Text style={styles.name}>{link.label}</Text></Pressable>)}
      <Text style={styles.name}>News</Text>
      {!!newsStatus && <Text style={styles.detail}>{newsStatus}</Text>}
      {news.map(article=><Pressable accessibilityRole="link" key={article.link} style={styles.row} onPress={()=>Linking.openURL(article.link).catch(()=>setMessage('Story could not open.'))}><Text style={styles.detail}>{article.publisher}</Text><Text style={styles.name}>{article.title}</Text></Pressable>)}
      <Text style={styles.name}>Upcoming events</Text><Button title="Refresh events" onPress={()=>setRefresh(v=>v+1)}/>
      {!!eventsStatus && <Text style={styles.detail}>{eventsStatus}</Text>}
      {events.map(event=><View style={styles.row} key={event.id}><Text style={styles.name}>{event.title}</Text>
      <Text style={styles.detail}>{new Date(event.starts_at).toLocaleString()} · {event.place}</Text><Text style={styles.detail}>{event.address}</Text>
      {event.cancelled?<Text style={styles.detail}>Cancelled by host</Text>:<><Text style={styles.detail}>{event.going} going</Text>{event.listed===false && <Text style={styles.detail}>Invite-only · {3-event.going} more Going to list this event.</Text>}
      <Button title={event.kind==='Tailgate'?'Walking directions':'Driving directions'} onPress={()=>Linking.openURL(eventDirections(event)).catch(()=>setMessage('Directions could not open.'))}/>
      <Button title={'Share '+event.kind.toLowerCase()} onPress={()=>shareInvite(event.title,{event:event.id},eventDirections(event))}/>
      {['Going','Interested','Not going'].map(choice=><Button key={choice} disabled={saving} title={(event.response===choice?'✓ ':'')+choice} onPress={()=>respond(event.id,choice)}/>)}</>}</View>)}
      <Text style={styles.name}>Watch-party places</Text></View> : null} keyboardShouldPersistTaps="handled" keyExtractor={item=>item.key || item.id} ListEmptyComponent={<Text style={styles.detail}>No matching listings.</Text>} renderItem={({item})=>
        selected ? <View style={styles.row}><Text style={styles.name}>{item.venue || item.name}</Text><Text style={styles.detail}>{[item.addr,item.city].filter(Boolean).join(', ')}</Text>
        <Button title="Share watch party" onPress={()=>shareInvite(item.venue||item.name,{view:'watch',venue:item.id})}/>
        <Button disabled={saving} title={(data.state?.saved||[]).some(v=>v.teamKey===team && v.id===item.id)?'Remove saved place':'Save place'} onPress={()=>toggleVenue(item.id)}/>
        {!!item.addr && <Button title="Directions" onPress={()=>Linking.openURL('https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent([item.addr,item.city].filter(Boolean).join(', '))).catch(()=>setMessage('Directions could not open.'))}/>}</View> :
        <Pressable accessibilityRole="button" style={styles.row} onPress={()=>{setTeam(item.key);setSearch('');}}><Text style={styles.name}>{item.display}</Text><Text style={styles.detail}>{item.category} · {item.league}</Text></Pressable>}/>
      {!!message && <Text style={styles.detail}>{message}</Text>}
      <Button disabled={saving} title="Sign out" onPress={async()=>{try{await signOut();showMember(null);setMessage('');}catch{setMessage('Sign-out failed. Try again.');}}}/></>}
  </KeyboardAvoidingView></SafeAreaView>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#101114'},body:{flex:1,paddingHorizontal:22,paddingTop:38,paddingBottom:14},
 title:{fontSize:36,fontWeight:'800',color:'#fff',marginVertical:14},detail:{color:'#cdcdd4',fontSize:16,lineHeight:23,marginVertical:5},
 button:{backgroundColor:'#813548',borderRadius:10,alignItems:'center',padding:14,marginVertical:5},buttonText:{color:'white',fontSize:16,fontWeight:'600'},
 input:{borderWidth:1,borderColor:'#62636e',borderRadius:10,color:'#fff',padding:14,marginVertical:7,fontSize:16},row:{paddingVertical:12,borderBottomWidth:1,borderColor:'#43444b'},name:{fontSize:19,fontWeight:'700',color:'#fff'}
});
