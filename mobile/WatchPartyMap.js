import React, {useMemo, useRef, useState} from 'react';
import {Button, Linking, Modal, SafeAreaView, StyleSheet, Text, View} from 'react-native';
import {WebView} from 'react-native-webview';
import {collegeWatchBounds, namedVenue, watchMarkers} from '../assets/nearby';
import mapDocument from './watch-party.maphtml';

const mapSource = {html: mapDocument, baseUrl: 'https://fanmap.com/'};
const credits = new Set(['https://www.openstreetmap.org/copyright', 'https://www.geonames.org/', 'https://creativecommons.org/licenses/by/4.0/']);

export default function WatchPartyMap({team, places, filtered}) {
  const [open, setOpen] = useState(false);
  const [selected, select] = useState(null);
  const [status, setStatus] = useState('');
  const frame = useRef(null);
  const groups = useMemo(() => watchMarkers(places), [places]);
  const count = groups.reduce((sum, group) => sum + group.listings.length, 0);
  function close() {
    setOpen(false); select(null); setStatus('');
  }
  function loadPins() {
    const payload = {groups, nationalBounds: team.category === 'College' ? collegeWatchBounds(groups) : null, filtered};
    // Pass member data in memory after the bundled document is ready.
    const json = JSON.stringify(payload).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    frame.current?.injectJavaScript('window.showWatchMap(' + json + ');true;');
  }
  function visit(url) {
    Linking.openURL(url).catch(() => setStatus('This link could not open.'));
  }
  function handleMessage(event) {
    let message;
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (!message || typeof message !== 'object') return;
    if (message.ready === true) loadPins();
    else if (credits.has(message.credit)) visit(message.credit);
    else if (typeof message.listing === 'string') select(places.find(place => place.id === message.listing) || null);
  }
  const title = selected && (namedVenue(selected) ? selected.venue : selected.name);
  return <View style={s.entry}>
    <Button color="#963c54" title="Watch-party map" onPress={() => setOpen(true)}/>
    <Modal visible={open} animationType="slide" onRequestClose={close}>
      {open && <SafeAreaView style={s.screen}>
        <View style={s.header}>
          <Text accessibilityRole="header" style={s.heading}>{team.display}</Text>
          <Button title="Close map" onPress={close}/>
        </View>
        <Text style={s.caption}>{places.length ? count+' of '+places.length+' listings mapped.' : filtered ? 'No listings match these filters.' : 'No watch-party places listed yet.'}{groups.some(group => group.approximate) ? ' Rings mark approximate locations.' : ''}</Text>
        <WebView ref={frame} source={mapSource} style={s.map} originWhitelist={['*']}
          onShouldStartLoadWithRequest={({url}) => ['about:blank','https://fanmap.com/'].includes(url)}
          onMessage={handleMessage} scrollEnabled={false} geolocationEnabled={false} domStorageEnabled={false}
          allowFileAccess={false} mixedContentMode="never" setSupportMultipleWindows={false}
          applicationNameForUserAgent="FanMap/1.0 (+https://fanmap.com)"
          onError={() => setStatus('Map unavailable. Close the map to browse the directory.')}/>
        {selected && <View style={s.details}>
          <Text style={s.heading}>{title}</Text>
          <Text style={s.caption}>{[selected.addr, selected.city].filter(Boolean).join(', ')}</Text>
          {!!selected.addr && <Button title="Driving directions" onPress={() => visit('https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent([title,selected.addr,selected.city].filter(Boolean).join(', ')))}/>}
          {/^https?:\/\//i.test(selected.src || '') && <Button title="Check host details" onPress={() => visit(selected.src)}/>}
          <Button title="Close listing" onPress={() => select(null)}/>
        </View>}
        {!!status && <Text accessibilityLiveRegion="polite" style={s.caption}>{status}</Text>}
      </SafeAreaView>}
    </Modal>
  </View>;
}
const s = StyleSheet.create({
  entry: {marginVertical: 5}, screen: {flex: 1, backgroundColor: '#101114'},
  header: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 8},
  heading: {color: '#fff', fontSize: 21, fontWeight: '700', flexShrink: 1},
  caption: {color: '#d8d9dd', fontSize: 16, paddingHorizontal: 14, paddingVertical: 8},
  map: {flex: 1}, details: {padding: 12}
});
