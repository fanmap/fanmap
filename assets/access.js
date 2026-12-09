/* Authentication is enforced again by the API. UI state is never authorization. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const exampleMap = document.querySelector('.tailgate-aerial');
  if (exampleMap && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        exampleMap.classList.add('pin-arrived');
        observer.disconnect();
      }
    }, {threshold:0.5});
    observer.observe(exampleMap);
  }
  const cfg = window.FANMAP_ACCESS_CONFIG || {};
  const configured = cfg.enabled === true && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg.url || '') && typeof cfg.publishableKey === 'string' && cfg.publishableKey.length > 20;
  let client, user, opening = false, active = false, generation = 0, mode = 'signup';
  let stateRevision=null, initialState = {}, writeQueue = Promise.resolve();
  const authStorageKey = 'fanmap.auth.v1';
  // Earlier guest releases stored coordinates in browser storage. They are not accounts.
  try {
    const previous=localStorage.getItem('fanmap.web.v1');
    const backup='fanmap.legacy.backup.v1';
    // Preserve existing user-created bookmarks/pins, but never treat them as a login.
    if(previous && !localStorage.getItem(backup))localStorage.setItem(backup,previous);
    if(!previous || localStorage.getItem(backup)===previous)localStorage.removeItem('fanmap.web.v1');
  } catch { /* If backup storage fails, keep the original; it cannot authorize access. */ }
  const initialURL = new URL(location.href);
  const callback = new URLSearchParams(initialURL.hash.slice(1));
  if (callback.get('type') === 'recovery' && callback.has('access_token')) {
    location.replace('/reset/' + initialURL.hash);
    return;
  }
  const confirmedSignup = callback.get('type') === 'signup' && callback.has('access_token');
  if (confirmedSignup) history.replaceState({}, '', initialURL.pathname + initialURL.search);
  if (initialURL.hash.startsWith('#pin=')) {
    initialURL.hash = '';
    initialURL.searchParams.set('legacyInvite', '1');
    history.replaceState({}, '', initialURL);
  }
  function status(message) { $('authStatus').textContent = message; }
  let formVersion = 0;
  function setMode(next) {
    formVersion++;
    $('authSubmit').disabled = false;
    $('authReceipt').hidden = true;
    $('providerOptions').hidden = !['signup','signin'].includes(next);
    mode = ['signup','signin','reset','password'].includes(next) ? next : 'signup';
    $('authTitle').textContent = {signup:'Find your fanhood.',signin:'Welcome back.',reset:'Reset your password.',password:'Set your new password.'}[mode];
    $('authNameField').hidden = mode !== 'signup'; $('authName').required = mode === 'signup';
    $('authEmailField').hidden = mode === 'password'; $('authEmail').required = mode !== 'password';
    $('authPasswordField').hidden = mode === 'reset'; $('authPassword').required = mode !== 'reset';
    $('authName').disabled = mode !== 'signup';
    $('authEmail').disabled = mode === 'password';
    $('authPassword').disabled = mode === 'reset';
    $('authPassword').autocomplete = mode === 'signin' ? 'current-password' : 'new-password';
    $('authPassword').minLength = mode === 'signin' ? 1 : 8;
    $('authPasswordHint').hidden = !['signup','password'].includes(mode);
    $('authTerms').hidden = !['signup','signin'].includes(mode);
    $('authSubmit').textContent = {signup:'Create account',signin:'Sign in',reset:'Send reset link',password:'Update password'}[mode];
    $('authSwitch').textContent = mode === 'signup' ? 'Already a member? Sign in' : 'New to Fan Map? Create an account';
    $('authSwitch').dataset.authMode = mode === 'signup' ? 'signin' : 'signup';
    status('');
  }
  function openAuth(next = 'signup') {
    setMode(next);
    $('authForm').hidden = !configured || !client;
    $('authUnavailable').hidden = configured && !!client;
    if (!$('authDialog').open) $('authDialog').showModal();
  }
  function closeMembers(message) {
    active = false; generation++;
    document.documentElement.classList.remove('member-ready');
    $('main').hidden = true; $('publicHome').hidden = false; $('bootStatus').hidden = true;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
    if (message) $('accessNotice').textContent = message;
  }
  async function signOut() {
    closeMembers('You are signed out. Sign in to access locations and tools.');
    for (const id of ['venueList','watchDetail','pinList','savedPins','savedVenues','homePlaces','teamResults','tailgateMap']) $(id).replaceChildren();
    for (const key of ['FANMAP_PRIVATE_DATA','FANMAP_TEAM_COLORS','FANMAP_TEAM_STADIUMS','FANMAP_AFFILIATES','FANMAP_SHARED_PIN']) delete window[key];
    initialState = {}; user = null;
    try { if (client) await client.auth.signOut({scope:'local'}); } catch { /* Local cleanup remains mandatory. */ }
    try { localStorage.removeItem(authStorageKey); } catch { /* No usable storage. */ }
    location.replace('/');
  }
  async function request(action, fields = {}) {
    if (!client || !user) throw new Error('Sign in to access Fan Map.');
    const {data:{session},error} = await client.auth.getSession();
    if (error || !session?.access_token) { closeMembers('Please sign in again.'); throw new Error('Please sign in again.'); }
    const response = await fetch(cfg.url.replace(/\/$/,'') + '/functions/v1/fanmap-access', {
      method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json',apikey:cfg.publishableKey,Authorization:'Bearer ' + session.access_token},
      body:JSON.stringify({action,...fields}), signal:AbortSignal.timeout(20000)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status===401 || (response.status===403 && action==='bootstrap')) closeMembers('Please sign in with a verified account to continue.');
      throw new Error(typeof body.error === 'string' ? body.error : 'Fan Map could not complete this request. Please try again.');
    }
    return body;
  }
  function script(src) {
    return new Promise((resolve,reject) => {
      const el = document.createElement('script'); el.src=src;
      el.onload=resolve; el.onerror=() => reject(new Error('A required application file did not load. Reload to try again.'));
      document.head.appendChild(el);
    });
  }
  async function enter() {
    if (active || opening || !client || mode === 'password') return;
    opening=true; const mine=++generation;
    try {
      const {data:{session}}=await client.auth.getSession();
      if (!session) return;
      const {data,error}=await client.auth.getUser();
      if (error || !data.user || data.user.is_anonymous) return;
      user=data.user;
      if(initialURL.searchParams.has('code')) {
        try {
          const query=sessionStorage.getItem('fanmap.oauth.invite');
          sessionStorage.removeItem('fanmap.oauth.invite');
          if(query) history.replaceState({},'',location.pathname+'?'+new URLSearchParams(query));
        } catch {}
      }
      if (!user.email_confirmed_at) { status('Verify your email before accessing locations and tools.'); return; }
      // A signed local flag, old preview profile or SDK session alone is never enough.
      const share = new URL(location.href).searchParams.get('share');
      const bootstrap=await request('bootstrap', share ? {share} : {});
      if (mine !== generation || !bootstrap.payload?.teams || !bootstrap.payload?.colors || !bootstrap.payload?.stadiums) throw new Error('Member access could not be confirmed.');
      const p=bootstrap.payload;
      initialState=bootstrap.state || {}; stateRevision=bootstrap.revision ?? null;
      window.FANMAP_PRIVATE_DATA=p;
      window.FANMAP_TEAM_COLORS=p.colors; window.FANMAP_TEAM_STADIUMS=p.stadiums; window.FANMAP_AFFILIATES=p.affiliates || {};
      window.FANMAP_SHARED_PIN=bootstrap.sharedPin || null;
      active=true; document.documentElement.classList.add('member-ready');
      $('publicHome').hidden=true; $('bootStatus').hidden=false;
      if ($('authDialog').open) $('authDialog').close();
      await script('/assets/vendor/leaflet.js?v=accounts1');
      if (!active || mine !== generation) return;
      await script('/assets/member-app.js?v=net1');
    } catch (error) {
      closeMembers(); openAuth('signin'); status(error.message || 'Sign-in is unavailable. Please try again.');
    } finally { opening=false; }
  }
  window.FANMAP_ACCESS=Object.freeze({
    request,
    isAllowed:() => active,
    // First word of the name given at sign-up, offered as a starting point when a member introduces themselves to local fans.
    firstName:() => { const meta=user?.user_metadata||{}; return String(meta.display_name||meta.full_name||meta.name||'').trim().split(/\s+/)[0].slice(0,30); },
    initialState:() => structuredClone(initialState),
    async networkRpc(name,args) {
      await writeQueue.catch(()=>{});
      if(!active)throw Error('Sign in again.');
      const {data,error}=await client.rpc(name,args);
      if(error)throw Error(error.message || 'The local network could not load.');
      return data;
    },
    async headlines(team, context={}) {
      const {data:{session}}=await client.auth.getSession();
      if (!session || !active) throw new Error('Sign in again.');
      // Sport and look-alike team names let the news service keep other teams' headlines out.
      const query=new URLSearchParams({team});
      if (context.sport) query.set('sport',context.sport);
      if (context.strict) query.set('strict','1');
      if (context.not?.length) query.set('not',context.not.join('|'));
      const response=await fetch(cfg.url+'/functions/v1/team-news?'+query, {
        headers:{apikey:cfg.publishableKey, Authorization:'Bearer '+session.access_token}, signal:AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error('Team news is unavailable.');
      return (await response.json()).articles;
    },
    saveState(snapshot) {
      const copy=structuredClone(snapshot);
      const work=writeQueue.catch(()=>{}).then(async()=>{
        const result=await request('save-state',{state:copy,revision:stateRevision});
        stateRevision=result.revision;
      });
      writeQueue=work; return work;
    },
    async createShare(pin) {
      const result=await request('create-share',{pin});
      if (!/^[a-f0-9-]{36}$/i.test(result.id || '')) throw new Error('The meeting link could not be created.');
      const url=new URL('/',location.origin);url.searchParams.set('share',result.id);return url.href;
    },
    signOut
  });
  document.addEventListener('click', event => {
    const b=event.target.closest('button');if(!b)return;
    if (b.dataset.provider && client) {
      const invite=new URLSearchParams();
      for(const key of ['team','view','venue','event','share','match','kickoff','tbd','ground','arenaCenter']) {
        const value=new URL(location.href).searchParams.get(key);
        if(value)invite.set(key,value);
      }
      try { sessionStorage.setItem('fanmap.oauth.invite',invite.toString()); } catch {}
      status('Connecting to '+b.textContent.replace('Continue with ','')+'…');
      client.auth.signInWithOAuth({provider:b.dataset.provider, options:{redirectTo:location.origin + '/'}})
        .then(({error}) => { if (error) status(error.message); })
        .catch(() => { status('Could not connect. Try email sign-in.'); });
    }
    if(b.dataset.authMode)openAuth(b.dataset.authMode);
    if(b.dataset.closeAuth!==undefined)$('authDialog').close();
    if(b.dataset.signOut!==undefined)signOut();
  });
  $('authForm').addEventListener('submit', async event => {
    event.preventDefault(); if(!configured||!client)return;
    const button=$('authSubmit');
    if (button.disabled) return;
    const version=formVersion, label=button.textContent;
    button.disabled=true;
    button.textContent={reset:'Requesting reset email…',signup:'Creating account…',signin:'Signing in…',password:'Saving password…'}[mode];
    status(button.textContent);
    const email=$('authEmail').value.trim(),password=$('authPassword').value;
    try {
      if(mode==='signup') {
        const display_name=$('authName').value.trim();
        if(display_name.length<2)throw new Error('Enter a display name of at least two characters.');
        const response=await fetch(cfg.url+'/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+'/'), {
          method:'POST', headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},
          body:JSON.stringify({email,password,data:{display_name}})
        });
        if (!response.ok) {
          const detail=await response.json().catch(()=>({}));
          throw new Error(detail.msg || 'Fan Map could not create your account. Please try again.');
        }
        $('authPassword').value='';
        status('Check your email to confirm your account, then sign in. If you already have an account, use Sign in.');
      } else if(mode==='signin') {
        const {error}=await client.auth.signInWithPassword({email,password});if(error)throw error;
        $('authPassword').value='';await enter();
      } else if(mode==='reset') {
        const redirect=new URL('/reset/',location.origin);
        const response=await fetch(cfg.url+'/auth/v1/recover?redirect_to='+encodeURIComponent(redirect.href), {
          method:'POST',headers:{apikey:cfg.publishableKey,'Content-Type':'application/json'},body:JSON.stringify({email}),signal:AbortSignal.timeout(20000)
        });
        if (version!==formVersion) return;
        if (!response.ok) throw new Error(response.status===429?'Fan Map has reached its email sending limit. No reset email was sent for this request. Please wait and try again.':'Fan Map could not send the reset email. Please try again.');
        $('authForm').hidden=true;
        $('authTitle').textContent='Check your email.';
        $('authReceipt').hidden=false;
        status('Reset request received. If there’s a Fan Map account for '+email+', check its inbox and junk folder for the password reset link.');
        $('authStatus').focus();
      } else {
        const {error}=await client.auth.updateUser({password});if(error)throw error;
        $('authPassword').value='';setMode('signin');await enter();
      }
    } catch(error) {
      if (version===formVersion) status(error.name==='TimeoutError'?'Fan Map could not confirm your request. Check your connection and try again.':error.message || 'Authentication failed. Please try again.');
    } finally {
      if (version===formVersion) { button.disabled=false; button.textContent=label; }
    }
  });
  window.addEventListener('pageshow', event => { if(event.persisted)location.reload(); });
  // No network requests, map tiles, catalog downloads or signup collection without configuration.
  if(new URL(location.href).searchParams.has('legacyInvite'))$('accessNotice').textContent='This older meeting-point link needs a new member-only invitation.';
  if(['watch','map','parties','tailgate','tailgates','saved','fan','shop','give','news','schedule','fans'].includes(new URL(location.href).searchParams.get('view')) || new URL(location.href).searchParams.has('event') || new URL(location.href).searchParams.has('venue') || new URL(location.href).searchParams.has('share'))openAuth('signin');
  if(!configured)return;
  (async () => {
    try {
      await script('/assets/vendor/supabase-2.115.0.js');
      client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{storageKey:authStorageKey,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}});
      client.rpc('fanmap_member_milestone').then(({data})=>{
        if(Number.isSafeInteger(data) && data>=100){
          $('memberMilestone').textContent=data.toLocaleString()+'+ members on Fan Map';
          $('memberMilestone').hidden=false;
        }
      }).catch(()=>{});
      fetch(cfg.url + '/auth/v1/settings', {headers:{apikey:cfg.publishableKey}})
        .then(response => response.ok ? response.json() : {})
        .then(settings => document.querySelectorAll('[data-provider]').forEach(button => {
          button.hidden = settings.external?.[button.dataset.provider] !== true;
        })).catch(() => {});
      client.auth.onAuthStateChange((event) => {
        if(event==='PASSWORD_RECOVERY'){setTimeout(()=>openAuth('password'),0);return;}
        if(event==='SIGNED_OUT' && active){closeMembers();location.replace('/');return;}
        if(['SIGNED_IN','INITIAL_SESSION'].includes(event))setTimeout(enter,0);
      });
      if($('authDialog').open)openAuth(mode);
      if(initialURL.searchParams.has('error') || callback.has('error')) {
        openAuth('signin');status('Sign-in did not finish. Try again or use your email.');
      } else if(initialURL.searchParams.get('auth')==='reset')openAuth('reset');
      else if(confirmedSignup) { openAuth('signin'); status('Your Fan Map email is confirmed. Sign in to continue.'); }
      else if(initialURL.searchParams.get('recover')==='1' && !initialURL.searchParams.has('code')) {
        openAuth('reset');status('Enter your email to get a fresh Fan Map reset link.');
      }
      else await enter();
      setInterval(async()=>{
        if(!active)return;
        try {
          const {data,error}=await client.auth.getUser();
          // A dropped connection is not a revoked session. Stadium reception fails often; the API still checks every request.
          if(error && (error.name==='AuthRetryableFetchError' || navigator.onLine===false))return;
          if(error||!data.user||!data.user.email_confirmed_at||data.user.is_anonymous)await signOut();
        }
        catch { /* Could not reach the account service. Keep the member signed in and check again next minute. */ }
      },60000);
    } catch { openAuth('signin');status('The account service could not be reached. Access remains locked.'); }
  })();
})();
