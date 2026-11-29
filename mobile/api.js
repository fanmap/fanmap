import * as SecureStore from 'expo-secure-store';
import {AuthRequest} from 'expo-auth-session';
import {openAuthSessionAsync} from 'expo-web-browser';
import config from './config.json';

let accessToken;
const storageKey = 'fanmap.refresh';
async function request(path, body, token) {
  const response = await fetch(config.url + path, {
    method: 'POST',
    headers: {'Content-Type':'application/json', apikey:config.publishableKey,
      ...(token ? {Authorization:'Bearer ' + token} : {})},
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.msg || data.error_description || data.error || data.message || 'Fan Map could not connect.');
    error.status = response.status;
    throw error;
  }
  return data;
}

async function loadSession(session) {
  accessToken=session.access_token;
  await SecureStore.setItemAsync(storageKey, session.refresh_token);
  return request('/functions/v1/fanmap-access', {action:'bootstrap'}, session.access_token);
}
export async function restore() {
  const refresh_token = await SecureStore.getItemAsync(storageKey);
  if (!refresh_token) return null;
  let session;
  try {
    session = await request('/auth/v1/token?grant_type=refresh_token', {refresh_token});
  } catch (error) {
    if ([400,401].includes(error.status)) { await signOut(); return null; }
    throw error;
  }
  return loadSession(session);
}
export async function signIn(email,password) {
  return loadSession(await request('/auth/v1/token?grant_type=password', {email,password}));
}
const socialProviders = {google:'Google',facebook:'Facebook',apple:'Apple'};
export async function availableProviders() {
  const response=await fetch(config.url+'/auth/v1/settings',{headers:{apikey:config.publishableKey}});
  if (!response.ok) return [];
  const {external}=await response.json();
  return Object.entries(socialProviders).filter(([provider])=>external?.[provider]===true);
}
export async function socialSignIn(provider) {
  if (!Object.hasOwn(socialProviders,provider)) throw new Error('Unknown sign-in provider.');
  const redirectUri='fanmap://auth/callback';
  const flow=new AuthRequest({clientId:config.publishableKey,redirectUri,usePKCE:true});
  const {codeChallenge}=await flow.getAuthRequestConfigAsync();
  const params=new URLSearchParams({provider,redirect_to:redirectUri,code_challenge:codeChallenge,code_challenge_method:'s256'});
  const result=await openAuthSessionAsync(config.url+'/auth/v1/authorize?'+params,redirectUri);
  if (result.type!=='success') return null;
  const url=new URL(result.url);
  const code=url.searchParams.get('code');
  if (url.protocol!=='fanmap:' || url.host!=='auth' || url.pathname!=='/callback' || !code) {
    throw new Error('Sign-in did not finish. Try again or use your email.');
  }
  return loadSession(await request('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:flow.codeVerifier}));
}
export function register(email,password,name) {
  return request('/auth/v1/signup', {email,password,data:{display_name:name}});
}
export async function signOut() {
  const token=accessToken; accessToken=null;
  await SecureStore.deleteItemAsync(storageKey);
  if (token) await request('/auth/v1/logout?scope=local',{},token).catch(()=>{});
}
export async function headlines(team) {
  const get=()=>fetch(config.url+'/functions/v1/team-news?team='+encodeURIComponent(team),{headers:{apikey:config.publishableKey,Authorization:'Bearer '+accessToken}});
  let response=await get();
  if (response.status===401 && await restore()) response=await get();
  if (!response.ok) throw new Error('Headlines could not load.');
  return (await response.json()).articles;
}

export async function saveMemberState(state, revision) {
  return request('/functions/v1/fanmap-access',{action:'save-state',state,revision:revision ?? null},accessToken);
}

export async function eventRequest(action, fields) {
  const send=()=>request('/functions/v1/fanmap-access',{action,...fields},accessToken);
  try {return await send();}
  catch(e) {if(e.status===401 && await restore()) return send();throw e;}
}

export async function networkRpc(name,fields){
  const run=()=>request('/rest/v1/rpc/'+name,fields,accessToken);
  try{return await run();}
  catch(error){if(error.status===401 && await restore())return run();throw error;}
}
