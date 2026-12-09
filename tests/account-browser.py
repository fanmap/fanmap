"""Guest access tests plus a signed-in smoke test with provider/API doubles.
Hosted signup is not tested until the owner's backend is connected.
"""
from pathlib import Path
import json,os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
BASE=os.environ.get('FANMAP_TEST_URL','http://127.0.0.1:8765')
OUT=ROOT/'test-results';OUT.mkdir(exist_ok=True)
BLOCKED=['assets/data/team-base.js','assets/data/team-catalog.js','assets/data/team-stadiums.js','assets/data/verified-locations.js','research/legacy-app.source.txt','research/venue-research.json','research/team-stadiums.json','supabase/migrations/20260909030000_member_access.sql']
SDK="""window.supabase={createClient(){
  let signed=localStorage.getItem('test.signed')==='yes';
  const user={id:'member-a',email:'member@example.com',email_confirmed_at:'2026-09-09',is_anonymous:false,user_metadata:{display_name:'Rodeo Tester'}};
  // A small local network: the member, one fan who already said hello and two more within reach.
  const fresh={joined:{},nick:{},interest:null,messages:[],reports:[],fans:{
    keen:{id:'keen',name:'Tusk',interest:'Tailgate',state:'received',city:'Dallas, TX',band:0,miles:0},
    peer:{id:'peer',name:'Gold Fan',interest:'Watch party',state:'available',city:'Plano, TX',band:0,miles:20},
    far:{id:'far',name:'Road Hog',interest:null,state:'available',city:'Waco, TX',band:1,miles:90}}};
  const load=()=>JSON.parse(sessionStorage.getItem('test.network')||'null')||structuredClone(fresh);
  const waitingFor=db=>({hello:Object.values(db.fans).filter(f=>f.state==='received').length,unread:db.messages.filter(m=>!m.mine&&!m.seen).length});
  return {async rpc(name,args){
    const db=load();let data;
    if(name==='fanmap_city_search')data=[{id:4684888,label:'Dallas, TX'}];
    else if(name==='fanmap_local_invitations')data=[];
    else if(name==='fanmap_network_summary'){const w=waitingFor(db);data=db.joined.arkansas&&db.nick.arkansas&&(w.hello||w.unread)?{arkansas:w}:{};}
    else if(name==='fanmap_intros'){
      const fan=db.fans[args.peer];
      if(args.action==='enable'){
        if(!/^[A-Za-z0-9 .'_-]{2,30}$/.test(args.nickname||''))return {data:null,error:{message:'Use a first name or nickname of 2–30 letters, numbers or spaces.'}};
        db.nick[args.team_key]=args.nickname;
      }
      if(args.action==='pause')delete db.nick[args.team_key];
      if(args.action==='request')fan.state='sent';
      if(args.action==='accept'){fan.state='connected';db.messages.push({id:1,mine:false,body:'See you at the watch party?',at:'2026-12-01T18:00:00Z'});}
      if(args.action==='close'){if(fan.state==='sent')fan.state='available';else{delete db.fans[args.peer];db.messages=[];}}
      const unread=waitingFor(db).unread;
      data=db.nick[args.team_key]?{enabled:true,nickname:db.nick[args.team_key],city:'Dallas, TX',country:'US',country_name:'United States',reach:1,
        fans:Object.values(db.fans).map(f=>({...f,unread:f.state==='connected'?unread:0}))}:{enabled:false};
    }
    else if(name==='fanmap_thread'){
      if(db.fans[args.peer]?.state!=='connected')return {data:null,error:{message:'Connect with this fan before sending a message.'}};
      if(args.message)db.messages.push({id:db.messages.length+1,mine:true,body:args.message,at:new Date().toISOString()});
      db.messages.forEach(m=>m.seen=true);
      data={name:db.fans[args.peer].name,city:db.fans[args.peer].city,messages:db.messages};
    }
    else if(name==='fanmap_report'){db.reports.push(args);delete db.fans[args.peer];db.messages=[];data={reported:true};}
    else{
      if(args.operation==='join')db.joined[args.team_key]=args.city_id;
      if(args.operation==='leave'){delete db.joined[args.team_key];delete db.nick[args.team_key];}
      if(args.operation==='interest')db.interest=args.preference;
      data=db.joined[args.team_key]?{joined:true,city:'Dallas, TX',country:'US',at:[32.82,-96.77],members:15,interest:db.interest,nickname:db.nick[args.team_key]||null}:{joined:false};
    }
    sessionStorage.setItem('test.network',JSON.stringify(db));return {data};
  },auth:{async getUser(){const fail=sessionStorage.getItem('test.authFailure');
    if(fail==='network')return {data:{user:null},error:{name:'AuthRetryableFetchError',message:'Failed to fetch'}};
    if(fail==='throw')throw new TypeError('Failed to fetch');
    if(fail==='revoked')return {data:{user:null},error:{name:'AuthApiError',status:403,message:'User not found'}};
    return {data:{user:signed?user:null}}},async getSession(){return {data:{session:signed?{access_token:'verified-test-token'}:null}}},async signInWithOAuth(args){window.testOAuth=args;return {}},
    async signUp(){return {data:{session:null}}},async signInWithPassword(){signed=true;localStorage.setItem('test.signed','yes');return {}},
    async signOut(){signed=false;localStorage.removeItem('test.signed');return {}},onAuthStateChange(){return {}},async resetPasswordForEmail(){return {}},async updateUser(){return {}}}}}};"""
CONFIG="window.FANMAP_ACCESS_CONFIG={enabled:true,url:'https://test-project.supabase.co',publishableKey:'publishable_test_key_not_a_secret_123'};"

def guest(browser,name):
    ctx=browser.new_context(viewport={'width':390,'height':844});page=ctx.new_page();requests=[];errors=[]
    page.route('**/auth/v1/settings',lambda r:r.fulfill(json={'external':{'email':True}}))
    page.on('request',lambda r:requests.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("localStorage.setItem('fanmap.web.v1',JSON.stringify({teamKey:'arkansas',signedIn:true,pins:[{lat:36,lng:-94}]}));localStorage.setItem('fanmap.authenticated','true');")
    page.goto(BASE,wait_until='networkidle')
    assert page.locator('#publicHome').is_visible() and not page.locator('#main').is_visible()
    assert page.locator('#venueList').inner_text()=='' and page.locator('#tailgateMap').inner_text()==''
    assert page.evaluate("localStorage.getItem('fanmap.web.v1')")==None
    assert page.evaluate("JSON.parse(localStorage.getItem('fanmap.legacy.backup.v1')).pins[0].lat")==36
    assert not any('/assets/data/' in u or 'arcgisonline' in u or 'maps.google' in u or '/assets/web-app.js' in u for u in requests)
    page.locator('.field-hero [data-auth-mode="signup"]').click()
    assert page.locator('#authDialog').is_visible() and page.locator('#authForm').is_visible()
    assert page.locator('#authEmail').is_visible()
    assert page.locator('#authTerms a[href="/terms/"]').is_visible() and page.locator('#authTerms a[href="/privacy/"]').is_visible()
    assert page.locator('#authPasswordHint').is_visible() and page.locator('#authPassword').get_attribute('minlength')=='8'
    page.locator('[data-close-auth]').click();page.screenshot(path=str(OUT/(name+'-guest.png')),full_page=True)
    for path in BLOCKED:assert ctx.request.get(BASE+'/'+path).status in [401,403,404],path
    for route in ['/?view=tailgate&team=arkansas','/?view=watch&venue=dallas','/?share=055dcf51-021b-4ff8-aa55-3bd9261208be','/app.html?view=tailgates','/app/?view=watch']:
        page.goto(BASE+route,wait_until='networkidle')
        assert not page.locator('#main').is_visible() and page.locator('#authDialog').is_visible(),route
    page.goto(BASE+'/?team=arkansas#pin=eyJsYXQiOjM2LCJsbmciOi05NH0',wait_until='networkidle')
    assert '#pin=' not in page.url and page.locator('#pinList').inner_text()==''
    for width in [320,375,390,768,1024,1440]:
        page.set_viewport_size({'width':width,'height':900});assert not page.evaluate('document.documentElement.scrollWidth>window.innerWidth+2'),width
    assert page.locator('.guest-footer a[href="/privacy/"]').count()==1 and page.locator('.guest-footer a[href="/terms/"]').count()==1
    for path,title in [('/privacy/','Privacy Policy'),('/terms/','Terms of Use')]:
        for width in [320,1440]:
            page.set_viewport_size({'width':width,'height':900});page.goto(BASE+path)
            assert page.locator('h1').inner_text()==title and not page.evaluate('document.documentElement.scrollWidth>window.innerWidth+2'),(path,width)
    assert ctx.request.get(BASE+'/sitemap.xml').status==200 and 'Sitemap: https://fanmap.com/sitemap.xml' in ctx.request.get(BASE+'/robots.txt').text()
    assert errors==[],errors
    page.goto(BASE+'/?recover=1',wait_until='networkidle')
    assert page.locator('#authEmail').is_visible() and not page.locator('#authPassword').is_visible()
    page.route('**/auth/v1/recover?*',lambda r:r.fulfill(json={}))
    page.locator('#authEmail').fill('fan@example.com')
    with page.expect_request('**/auth/v1/recover?*') as sent:
        page.locator('#authSubmit').click()
    from urllib.parse import parse_qs,urlsplit
    assert parse_qs(urlsplit(sent.value.url).query)['redirect_to']==[BASE+'/reset/']
    assert sent.value.post_data_json=={'email':'fan@example.com'}
    page.wait_for_selector('#authReceipt:visible')
    assert 'Reset request received' in page.locator('#authStatus').inner_text()
    page.get_by_role('button',name='Try another email').click()
    page.route('**/auth/v1/recover?*',lambda r:r.fulfill(status=429,json={}))
    page.locator('#authSubmit').click()
    page.wait_for_function("document.querySelector('#authStatus').textContent.includes('No reset email was sent')")
    assert page.locator('#authSubmit').is_enabled()
    page.goto(BASE+'/reset/')
    assert not page.locator('form').is_visible() and page.locator('#retry').is_visible()
    page.goto('about:blank')
    page.goto(BASE+'/reset/#type=recovery&access_token=test-only')
    assert '#' not in page.url
    page.route('**/auth/v1/user',lambda r:r.fulfill(json={}))
    assert page.locator('[name=password]').get_attribute('minlength')=='8'
    page.locator('[name=password]').fill('a-test-password-only')
    with page.expect_request('**/auth/v1/user') as update:
        page.get_by_role('button',name='Save password').click()
    assert update.value.headers['authorization']=='Bearer test-only'
    page.wait_for_function("document.querySelector('#status').textContent.includes('updated')")
    ctx.close();print(name+': PASS guests, forged old profiles, missing backend, deep links, raw data URLs, and responsive layouts')

def member(browser,name,denied=False):
    ctx=browser.new_context(viewport={'width':390,'height':844});page=ctx.new_page();errors=[];state={};events=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/assets/access-config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CONFIG))
    page.route('**/assets/vendor/supabase-2.115.0.js',lambda r:r.fulfill(content_type='application/javascript',body=SDK))
    street_requests=[]
    page.on('request',lambda req:street_requests.append(req) if req.url.startswith('https://tile.openstreetmap.org/') else None)
    payload=json.loads((ROOT/'_private/member-payload.json').read_text())
    def api(route):
        nonlocal state
        headers={'Access-Control-Allow-Origin':BASE,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'private, no-store'}
        if route.request.method=='OPTIONS':route.fulfill(status=204,headers=headers);return
        if denied or route.request.headers.get('authorization')!='Bearer verified-test-token':route.fulfill(status=401,headers=headers,json={'error':'Session denied by server.'});return
        data=route.request.post_data_json
        if data['action']=='bootstrap':body={'payload':payload,'state':state,'sharedPin':None}
        elif data['action']=='gatherings':body={'events':events}
        elif data['action']=='publish-gathering':
            events.append(dict(data['event'],going=0,hosting=True,cancelled=False,response=None));body={'id':events[0]['id']}
        elif data['action']=='rsvp':
            events[0].update(response=data['choice'],going=1);body={'saved':True}
        elif data['action']=='save-state':state=data['state'];body={'saved':True}
        else:body={'id':'055dcf51-021b-4ff8-aa55-3bd9261208be'}
        route.fulfill(status=200,headers=headers,json=body)
    news_urls=[]
    def news(route):
        news_urls.append(route.request.url);route.fulfill(json={'articles':[{'title':'Game preview','publisher':'ESPN','link':'https://www.espn.com/','published':'2026-11-29'}]})
    page.route('**/functions/v1/team-news?*',news)
    page.route('https://test-project.supabase.co/functions/v1/fanmap-access',api)
    page.route('**/auth/v1/settings',lambda r:r.fulfill(json={'external':{'google':True,'apple':True,'facebook':False}}))
    page.goto(BASE+'/?team=arkansas&event=invited',wait_until='networkidle')
    assert page.get_by_role('button',name='Continue with Apple').is_visible()
    assert not page.get_by_role('button',name='Continue with Facebook').is_visible()
    page.get_by_role('button',name='Continue with Google').click()
    assert page.evaluate("window.testOAuth.provider")=='google'
    assert page.evaluate("sessionStorage.getItem('fanmap.oauth.invite')")=='team=arkansas&event=invited'
    page.goto(BASE,wait_until='networkidle');page.locator('.field-hero [data-auth-mode="signin"]').click()
    page.locator('#authEmail').fill('test@example.com');page.locator('#authPassword').fill('test-account-password');page.locator('#authSubmit').click()
    if denied:
        page.wait_for_function("document.getElementById('authStatus').textContent.includes('denied')")
        assert not page.locator('#main').is_visible() and not page.evaluate('!!window.FANMAP_PRIVATE_DATA')
    else:
        page.wait_for_selector('#teamDialog[open]');page.locator('#teamSearch').fill('Arkansas');page.locator('#teamResults [data-team="arkansas"]').click()
        page.wait_for_selector('#main:not([hidden])')
        page.locator('[data-action="follow-team"]').click()
        page.locator('[data-action="unfollow-team"]').wait_for()
        # Phones get the four main places in a bar on the bottom edge. Everything else is under More.
        bar=page.locator('nav.modes');box=bar.bounding_box()
        assert page.evaluate("document.querySelector('.modes').parentElement===document.body")
        assert box['width']==390 and abs(box['y']+box['height']-844)<1
        for label in ['Home','Watch','Tailgates','Saved','More']:assert bar.get_by_role('button',name=label,exact=True).is_visible()
        assert page.locator('#pageTitle').text_content()=='Arkansas. Your game day.' and page.locator('#myTeams .my-team.selected').inner_text()=='Arkansas'
        assert page.evaluate("parseFloat(getComputedStyle(document.body).paddingBottom)")>=box['height']
        def browse(key,label):
            page.locator('#teamButton').click()
            page.locator('#teamSearch').fill(label)
            page.locator('#teamResults [data-team="'+key+'"]').click()
        browse('nfl-nfl-dallas-cowboys','Dallas Cowboys')
        assert state['myTeams']=={'College':'arkansas'}
        from urllib.parse import parse_qs,urlsplit
        # Teams without a hand-verified store link still carry the partner id Fanatics requires.
        fallback=parse_qs(urlsplit(page.locator('#homeEssentials a').first.get_attribute('href')).query)
        assert fallback['partnerpropertyid']==['8000432'] and fallback['subId1']==['nfl-nfl-dallas-cowboys'] and 'Dallas Cowboys' in fallback['u'][0].replace('%20',' ')
        # News requests say which sport this is and which look-alike team names to ignore.
        asked=parse_qs(urlsplit(next(u for u in news_urls if 'team=Arkansas' in u)).query)
        assert asked['sport']==['college sports'] and 'Arkansas State' in asked['not'][0].split('|') and 'strict' not in asked
        with page.expect_request(lambda r:'team-news' in r.url and 'team=Chiefs' in r.url) as rugby:
            browse('rugby-super-rugby-pacific-chiefs','Chiefs')
        asked=parse_qs(urlsplit(rugby.value.url).query)
        assert asked['sport']==['rugby'] and asked['strict']==['1'] and set(asked['not'][0].split('|'))=={'Kansas City Chiefs','Exeter Chiefs'}
        browse('nfl-nfl-dallas-cowboys','Dallas Cowboys')
        page.locator('[data-action="follow-team"]').click()
        page.locator('[data-action="unfollow-team"]').wait_for()
        assert state['myTeams']=={'College':'arkansas','NFL':'nfl-nfl-dallas-cowboys'}
        page.locator('[data-network="tailgate"]').click()
        browse('college-big-ten-oregon','Oregon')
        assert 'Replace Arkansas with Oregon' in page.locator('[data-action="follow-team"]').inner_text()
        page.locator('[data-action="follow-team"]').click()
        page.locator('[data-action="unfollow-team"]').wait_for()
        page.locator('[data-action="unfollow-team"]').click()
        page.locator('[data-action="follow-team"]').wait_for()
        assert state['myTeams']=={'NFL':'nfl-nfl-dallas-cowboys'}
        oregon=payload['teams']['college-big-ten-oregon']['chapters']
        assert oregon and all(v.get('lat') is not None and v.get('lng') is not None for v in oregon)
        def go(view):
            target=page.locator('nav [data-view="'+view+'"]')
            if not target.is_visible():page.locator('#menuToggle').click()
            target.click()
            assert page.evaluate('document.documentElement.dataset.view')==view and page.locator('#memberMenu').is_hidden()
            assert target.get_attribute('aria-current')=='page'
        def open_watch():go('watch')
        expected=f'{len(oregon)} of {len(oregon)} listings on the map.'
        assert expected in page.locator('#networkCaption').inner_text()
        open_watch()
        assert expected in page.locator('#watchNetworkCaption').inner_text()
        assert page.locator('[data-map="watchNetworkMap"] [data-extent="us"]').is_visible()
        watchmap=page.locator('#watchNetworkMap')
        assert watchmap.locator('path.leaflet-interactive').count()==len({(v['lat'],v['lng']) for v in oregon})
        place=next(v for v in oregon if v['venue'] and sum(other['venue']==v['venue'] for other in oregon)==1)
        page.locator('#venueSearch').fill(place['venue'])
        assert page.locator('#watchNetworkCaption').inner_text().startswith('1 of 1 listing')
        watchmap.locator('path.leaflet-interactive').click(force=True)
        watchmap.get_by_role('button',name=place['venue'],exact=False).click()
        assert page.locator('#watchDetail h2').inner_text()==place['venue']
        empty=next((key,t) for key,t in payload['teams'].items() if t['category']=='College' and not t['chapters'])
        browse(empty[0],empty[1]['display'])
        open_watch()
        assert 'No watch-party locations listed yet' in page.locator('#watchNetworkCaption').inner_text()
        assert watchmap.locator('path.leaflet-interactive').count()==0
        assert page.locator('[data-map="watchNetworkMap"] [data-extent="us"]').is_visible()
        rovers=next(key for key,t in payload['teams'].items() if t['display']=='Blackburn Rovers')
        browse(rovers,'Blackburn')
        open_watch()
        page.get_by_role('button',name='Create a watch party').click()
        assert page.locator('#gatheringForm [name="kind"]').input_value()=='Watch party'
        page.locator('#closeGathering').click()
        assert 'Legends' in page.locator('#venueList').inner_text()
        browse('arkansas','Arkansas')
        page.locator('[data-action="follow-team"]').click()
        page.locator('[data-action="unfollow-team"]').wait_for()
        fixture={'id':'test-game','date':'2099-11-20T20:00:00Z','name':'Arkansas at Kentucky','competitions':[{
            'competitors':[{'team':{'id':'8'},'homeAway':'away'}],
            'venue':{'fullName':'Rupp Arena','address':{'city':'Lexington','state':'KY'}},
            'broadcasts':[{'media':{'shortName':'ESPN'}}], 'status':{'type':{'state':'pre'}}}]}
        page.route('https://photon.komoot.io/api/**',lambda r:r.fulfill(json={'features':[{'properties':{'name':'Rupp Arena','city':'Lexington','state':'KY','country':'United States'},'geometry':{'coordinates':[-84.502,38.049]}}]}))
        page.route('**/mens-college-basketball/teams/8/schedule*',lambda r:r.fulfill(json={'team':{'id':'8'},'events':[fixture,dict(fixture,id='test-game-2',name='Second game')]}))
        go('schedule')
        page.locator('#gameSport').select_option('mbb')
        page.locator('#fixtureList').get_by_text('Arkansas at Kentucky').wait_for()
        assert 'Away' in page.locator('#fixtureList').inner_text() and 'ESPN' in page.locator('#fixtureList').inner_text()
        for width in [320,390,768,932]:
            page.set_viewport_size({'width':width,'height':844})
            assert page.locator('#fixtureList').evaluate('list => { const [a,b] = Array.from(list.children, c=>c.getBoundingClientRect()); return a.bottom <= b.top && a.left === b.left && list.scrollWidth <= list.clientWidth+1; }')
            page.wait_for_function("!!document.querySelector('.modes').closest('header')===(innerWidth>=900)")
            for view in ['home','news','shop','give','saved','tailgate','watch','schedule']:
                go(view)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),(width,view)
                title=page.locator('#pageTitle').text_content()
                assert title==('Arkansas. Your game day.' if view=='home' else {'news':'News','shop':'Shop','give':'Give','saved':'Saved','tailgate':'Tailgates','watch':'Watch parties','schedule':'Schedule'}[view]),(view,title)
                if view=='news':
                    assert page.locator('#newsArticles').evaluate("n=>getComputedStyle(n).gridAutoFlow==='row' && n.scrollWidth<=n.clientWidth+1")
        page.set_viewport_size({'width':390,'height':844})
        page.get_by_role('button',name='Venue map',exact=True).first.click()
        assert 'Rupp%20Arena' in page.locator('#gameVenuePreview iframe').get_attribute('src')
        page.get_by_role('button',name='Close venue map').click()
        for view,label,kind in [('watch','Watch parties','Watch party'),('tailgate','Tailgates','Tailgate')]:
            page.locator('#fixtureList').get_by_role('link',name=label,exact=True).first.click()
            assert page.locator('#'+view+'EventSlot #eventHeading').inner_text()=='Find a '+kind.lower()
            assert 'Arkansas at Kentucky' in page.locator('#gameContext').inner_text()
            if view=='tailgate':
                planner=page.locator('#gamePinPlanner')
                planner.get_by_text('Map centered on',exact=False).wait_for()
                planner.get_by_role('button',name='Drop pin at map center').click()
                page.locator('#createAtPin').click()
                assert page.locator('#gatheringForm [name="place"]').input_value().startswith('Rupp Arena')
                assert page.locator('#eventStreetField').is_hidden()
            else:
                page.locator('#hostGathering').click()
            assert page.locator('#gatheringForm [name="kind"]').input_value()==kind
            assert page.locator('#gatheringForm [name="title"]').input_value()==kind+' for Arkansas at Kentucky'
            assert page.locator('#gatheringForm [name="starts_at"]').input_value()
            form=page.locator('#gatheringForm')
            form.locator('[name="place"]').fill('Game day test venue')
            if view=='watch':
                form.locator('[name="address"]').fill('100 Test Street, Lexington')
            else:
                ctx.grant_permissions(['geolocation']);ctx.set_geolocation({'latitude':38.05,'longitude':-84.51})
                form.get_by_role('button',name='Use my location now').click()
                form.get_by_text('Pin set at your location',exact=False).wait_for()
            form.locator('button[type=submit]').click()
            page.locator('#gatheringList h3').get_by_text(kind+' for Arkansas at Kentucky',exact=True).wait_for()
            assert page.locator('#gatheringList article').count()==1
            assert events[-1]['kind']==kind
            if view=='tailgate':
                assert events[-1]['address']=='38.050000,-84.510000'
                listed=page.locator('#gatheringList').inner_text()
                assert 'Meet at the map pin' in listed and '38.05' not in listed
                assert 'walking' in page.locator('#gatheringList').get_by_role('link',name='Directions',exact=True).get_attribute('href')
                assert '38.050000%2C-84.510000' in page.locator('#gatheringList').get_by_role('link',name='Directions',exact=True).get_attribute('href')
            page.go_back()
        events.clear()
        go('home')
        local=page.locator('#localNetwork')
        assert '0 fans' not in local.inner_text()
        # Joining is one step: pick a city, then choose how to appear. The sign-up first name is offered.
        local.get_by_role('button',name='Choose my city').click()
        page.locator('#cityName').fill('Dallas')
        local.get_by_role('button',name='Search cities').click()
        local.get_by_role('button',name='Dallas, TX',exact=True).click()
        assert page.locator('#joinForm').is_visible() and page.locator('#joinName').input_value()=='Rodeo'
        assert 'see this name and your city' in page.locator('#joinPromise').inner_text()
        page.locator('#joinName').fill('!')
        local.get_by_role('button',name='Join and introduce me').click()
        # A refused name still joins the network and says why the introduction did not happen.
        page.wait_for_function("document.querySelector('#localNotice').textContent.includes('2–30')")
        assert '15 Arkansas fans near Dallas, TX' in page.locator('#localSummary').inner_text()
        # The nearest listed place for the chosen city comes from the directory.
        assert 'Barcadia' in page.locator('#localPlaces').inner_text()
        assert page.locator('#localAlerts').is_hidden() and page.locator('#moreDot').is_hidden()
        local.get_by_role('button',name='Meet local fans').click()
        assert page.evaluate('document.documentElement.dataset.view')=='fans'
        assert page.locator('#introName').input_value()=='Rodeo'
        local.get_by_role('button',name='Introduce me').click()
        local.get_by_text('Said hello to you',exact=True).wait_for()
        # Fans are grouped by distance, nearest first, each with a city.
        intros=page.locator('#fanIntroductions')
        assert 'Fans see you as Rodeo in Dallas, TX' in intros.inner_text()
        headings=intros.locator('h3').all_inner_texts()
        assert headings==['Said hello to you','Near Dallas','Within 100 miles'],headings
        assert 'Plano, TX' in intros.inner_text() and 'about 20 miles' in intros.inner_text() and 'Same city' in intros.inner_text()
        # A waiting hello shows on the tab bar, in the More list and on the page.
        page.wait_for_function("!document.getElementById('moreDot').hidden")
        assert page.locator('#localAlerts').inner_text()=='1 fan said hello' and page.locator('#fansCount').text_content()=='1'
        # Accept, then read and answer the first message.
        intros.get_by_role('button',name='Accept introduction').click()
        intros.get_by_role('button',name='Message (1 new)').click()
        thread=page.locator('#threadDialog')
        thread.locator('.bubble.theirs').get_by_text('See you at the watch party?').wait_for()
        assert page.locator('#threadTitle').inner_text()=='Tusk' and page.locator('#threadWhere').inner_text()=='Dallas, TX'
        page.locator('#threadText').fill('Count me in')
        page.locator('#threadSend').click()
        thread.locator('.bubble.mine').get_by_text('Count me in').wait_for()
        assert page.locator('#threadText').input_value()==''
        page.locator('[data-close="threadDialog"]').click()
        intros.get_by_role('button',name='Message',exact=True).wait_for()
        page.wait_for_function("document.getElementById('moreDot').hidden && document.getElementById('localAlerts').hidden")
        # Say hello, then take it back.
        intros.get_by_role('button',name='Say hello').first.click()
        local.get_by_text('Waiting for a reply',exact=True).wait_for()
        intros.get_by_role('button',name='Cancel request').click()
        intros.get_by_role('button',name='Cancel request').wait_for(state='detached')
        assert intros.get_by_role('button',name='Say hello').count()==2
        # A report needs a reason, closes the conversation and removes the fan from view.
        intros.get_by_role('button',name='Message',exact=True).click()
        page.locator('#threadReport').click()
        report=page.locator('#reportDialog')
        assert page.locator('#reportTitle').inner_text()=='Report Tusk'
        report.get_by_role('button',name='Send report').click()
        assert report.is_visible()
        report.locator('[name=why]').select_option('Spam or selling')
        report.locator('[name=details]').fill('Selling tickets')
        report.get_by_role('button',name='Send report').click()
        page.wait_for_function("document.querySelector('#localNotice').textContent.includes('Report sent')")
        assert not report.is_visible() and not thread.is_visible() and 'Tusk' not in intros.inner_text()
        sent=page.evaluate("JSON.parse(sessionStorage.getItem('test.network')).reports")
        assert sent==[{'team_key':'arkansas','peer':'keen','why':'Spam or selling','details':'Selling tickets'}],sent
        # Inviting friends uses the same share sheet as everything else.
        local.get_by_role('button',name='Invite fans you know').click()
        assert 'view=fans' in page.locator('#shareURL').input_value() and 'team=arkansas' in page.locator('#shareURL').input_value()
        assert 'Arkansas fans near Dallas' in page.locator('#shareDescription').inner_text()
        page.locator('[data-close="shareDialog"]').click()
        local.get_by_role('button',name='Create a watch party').click()
        assert page.locator('#gatheringDialog').is_visible()
        assert 'local fan network' in page.locator('#gatheringError').inner_text()
        page.locator('#closeGathering').click()
        go('fans')
        local.get_by_role('button',name='Leave local network').click()
        local.get_by_role('button',name='Choose my city').wait_for()
        go('home')
        assert page.locator('#memberMenu').is_hidden()
        page.locator('#menuToggle').click();page.keyboard.press('Escape')
        assert page.locator('#menuToggle').get_attribute('aria-expanded')=='false'
        page.locator('#menuToggle').click()
        assert page.locator('#memberMenu').get_by_role('button',name='How Fan Map works').is_visible()
        page.mouse.click(195,120)
        assert page.locator('#memberMenu').is_hidden() and page.evaluate('document.documentElement.dataset.view')=='home'
        page.wait_for_selector('#networkMap.leaflet-container')
        assert 'Farrell' in page.locator('#pageSponsor').inner_text()
        page.locator('[data-network="tailgate"]').click()
        assert page.locator('#pageSponsor a').get_attribute('href')=='https://sassysbbq.co/'
        page.locator('#pageSponsor img').scroll_into_view_if_needed()
        page.wait_for_function("document.querySelector('#pageSponsor img')?.naturalWidth > 0")
        page.locator('[data-network="watch"]').click()
        page.evaluate("window.FANMAP_SPONSORS=[{kind:'complimentary',team:'arkansas',pages:['watch'],city:'Dallas',name:'Test venue',url:'https://example.com/'}]")
        go('watch')
        partner=page.locator('#pageSponsor a')
        assert partner.is_visible() and partner.get_attribute('target')=='_blank' and 'complimentary' not in partner.inner_text().lower()
        go('home')
        assert not page.locator('#pageSponsor').is_visible()
        tile=page.locator('#networkMap img.leaflet-tile').first
        assert tile.get_attribute('referrerpolicy')=='strict-origin'
        assert street_requests and street_requests[0].all_headers().get('referer')==BASE+'/'
        assert page.locator('#networkMap path').count()>0
        page.locator('[data-network="tailgate"]').click()
        assert 'saved tailgate pins' in page.locator('#networkCaption').inner_text()
        go('give')
        assert 'Alumni network' in page.locator('#supportLinks').inner_text()
        assert page.locator('#supportLinks a img').count()==3
        assert 'arkansasrazorbacks.com/wp-content' not in page.locator('#publicHome').inner_html()
        go('shop')
        assert page.locator('#homeEssentials a img').count()==2
        assert 'fanatics.frgimages.com' in page.locator('#homeEssentials img').first.get_attribute('src')
        assert 'stubhub.com' in page.locator('#homeEssentials img').last.get_attribute('src')
        gear=page.locator('#homeEssentials a').first.get_attribute('href')
        assert 'partnerpropertyid=8000432' in gear and 'subId1=arkansas' in gear
        page.locator('#menuToggle').click()
        page.get_by_role('navigation',name='Explore Fan Map').get_by_role('button',name='News',exact=True).click()
        assert page.locator('#newsArticles img').count()==0
        assert page.locator('#newsArticles').get_by_role('link',name='ESPN',exact=False).is_visible()
        go('home')
        page.locator('#hostGathering').click();form=page.locator('#gatheringForm')
        for field,value in {'title':'Arkansas game night','place':'Alumni hall','address':'100 Main St, Fayetteville','starts_at':'2035-11-20T18:00'}.items():form.locator('[name="'+field+'"]').fill(value)
        form.locator('button[type=submit]').click()
        page.get_by_role('button',name='Going',exact=True).click()
        page.wait_for_selector('#gatheringList [aria-pressed=true]')
        assert page.locator('#gatheringList .stub strong').inner_text()=='20'
        assert page.locator('#gatheringList [role=group][aria-label="Your RSVP"] button').count()==3
        page.get_by_role('button',name='Share watch party').click()
        from urllib.parse import urlsplit,parse_qs
        target=page.locator('#shareURL').input_value()
        assert parse_qs(urlsplit(target).query)['event']==[events[0]['id']]
        assert parse_qs(urlsplit(page.locator('#shareFacebook').get_attribute('href')).query)['u']==[target]
        assert parse_qs(urlsplit(page.locator('#shareX').get_attribute('href')).query)['url']==[target]
        assert page.get_by_role('button',name='Copy for Instagram').is_visible()
        page.locator('[data-close="shareDialog"]').click()
        assert '1 going' in page.locator('#gatheringList').inner_text()
        go('watch')
        ctx.grant_permissions(['geolocation']);ctx.set_geolocation({'latitude':32.82,'longitude':-96.77})
        page.locator('#nearbyToggle').click();page.wait_for_selector('#nearbyRange:visible')
        page.locator('#nearbyRadius').select_option('5')
        assert 'Barcadia' in page.locator('#venueList').inner_text()
        page.locator('#nearbyToggle').click()
        page.locator('#venueSearch').fill('Barcadia')
        page.locator('#venueList [data-action="venue"]').first.click();assert 'Barcadia' in page.locator('#watchDetail').inner_text()
        sheet=page.locator('#watchDetail').bounding_box();top=page.locator('header.topbar').bounding_box();tabs=page.locator('nav.modes').bounding_box()
        assert sheet['width']==390 and abs(sheet['y']-top['y']-top['height'])<1 and abs(sheet['y']+sheet['height']-tabs['y'])<1
        assert page.evaluate('document.activeElement.textContent')=='Close place details' and 'venue=' in page.url
        page.keyboard.press('Escape')
        assert page.locator('#watchDetail').is_hidden() and 'venue=' not in page.url
        assert page.evaluate("document.activeElement.classList.contains('venue-title')")
        page.locator('#venueList [data-action="venue"]').first.click()
        page.locator('#watchDetail [data-action="save"]').click()
        page.wait_for_selector('#watchDetail [data-action="save"][aria-pressed=true]')
        page.locator('#watchDetail [data-action="close-detail"]').click()
        go('saved')
        assert 'Barcadia' in page.locator('#savedVenues').inner_text() and page.locator('#savedVenues .card-team').inner_text()=='Arkansas'
        assert page.locator('#savedVenues .venue-card.selected').count()==0
        go('tailgate');page.wait_for_selector('#tailgateMap.leaflet-container')
        page.locator('#newPin').click();page.locator('#pinName').fill('Test crew');page.locator('#pinNote').fill('Gate instructions');page.locator('#pinForm button[type="submit"]').click()
        page.wait_for_selector('#pinList .pin-card')
        import re
        assert 'Test crew' in page.locator('#pinList').inner_text() and not re.search(r'\d\.\d{4}',page.locator('#pinList').inner_text())
        import base64
        tile=page.evaluate("() => {const c=document.createElement('canvas');const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,150,150);g.fillStyle='black';g.fillRect(150,0,150,150);return c.toDataURL().split(',')[1]}")
        page.route('**/USGSImageryOnly/MapServer/export?*',lambda r:r.fulfill(content_type='image/png',body=base64.b64decode(tile)))
        with page.expect_download() as saved:
            page.locator('#pinList [data-action="offline-pin"]').click()
        assert saved.value.suggested_filename=='Fan-Map-Test-crew.png'
        assert Path(saved.value.path()).read_bytes()[:8]==bytes.fromhex('89504e470d0a1a0a')
        page.locator('#pinList [data-action="share-pin"]').click();page.wait_for_selector('#shareDialog[open]')
        url=page.locator('#shareURL').input_value();assert '?share=' in url and '#pin=' not in url and 'Gate' not in url
        page.locator('[data-close="shareDialog"]').click();page.locator('#menuToggle').click();page.locator('[data-sign-out]').click();page.wait_for_selector('#publicHome:visible')
        assert not page.locator('#main').is_visible() and not page.evaluate('!!window.FANMAP_PRIVATE_DATA')
    assert errors==[],errors
    ctx.close();print(name+': PASS '+('server denial overrides client session' if denied else 'member UI, private-data adapter, opaque share, and logout (test doubles)'))

def offline(browser,name):
    """A dropped connection must keep a member signed in. A session the server rejects must not."""
    ctx=browser.new_context(viewport={'width':390,'height':844});page=ctx.new_page();errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/assets/access-config.js*',lambda r:r.fulfill(content_type='application/javascript',body=CONFIG))
    page.route('**/assets/vendor/supabase-2.115.0.js',lambda r:r.fulfill(content_type='application/javascript',body=SDK))
    payload=json.loads((ROOT/'_private/member-payload.json').read_text())
    def api(route):
        headers={'Access-Control-Allow-Origin':BASE,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'private, no-store'}
        if route.request.method=='OPTIONS':route.fulfill(status=204,headers=headers);return
        action=route.request.post_data_json['action']
        route.fulfill(status=200,headers=headers,json={'payload':payload,'state':{},'sharedPin':None} if action=='bootstrap' else {'events':[]} if action=='gatherings' else {'saved':True})
    page.route('**/functions/v1/team-news?*',lambda r:r.fulfill(json={'articles':[]}))
    page.route('https://test-project.supabase.co/functions/v1/fanmap-access',api)
    page.route('**/auth/v1/settings',lambda r:r.fulfill(json={'external':{'email':True}}))
    page.clock.install()
    page.goto(BASE,wait_until='networkidle');page.locator('.field-hero [data-auth-mode="signin"]').click()
    assert page.locator('#authTerms').is_visible() and not page.locator('#authPasswordHint').is_visible()
    page.locator('#authEmail').fill('test@example.com');page.locator('#authPassword').fill('test-account-password');page.locator('#authSubmit').click()
    page.wait_for_selector('#main:not([hidden])')
    for failure in ['network','throw']:
        page.evaluate("mode => sessionStorage.setItem('test.authFailure',mode)",failure)
        page.clock.fast_forward(61000);page.wait_for_timeout(400)
        assert page.locator('#main').is_visible() and page.evaluate('!!window.FANMAP_PRIVATE_DATA'),'Signed out by a '+failure+' failure'
    page.evaluate("sessionStorage.setItem('test.authFailure','revoked')")
    page.clock.fast_forward(61000);page.wait_for_selector('#publicHome:visible')
    assert not page.locator('#main').is_visible() and not page.evaluate('!!window.FANMAP_PRIVATE_DATA')
    assert errors==[],errors
    ctx.close();print(name+': PASS dropped connection keeps the member signed in; rejected session signs out')

with sync_playwright() as p:
    engine=os.environ.get('FANMAP_BROWSER','chromium');args={'headless':True}
    if os.environ.get('FANMAP_BROWSER_PATH'):args['executable_path']=os.environ['FANMAP_BROWSER_PATH']
    browser=getattr(p,engine).launch(**args)
    only=os.environ.get('FANMAP_ONLY')
    try:
        if only in (None,'guest'):guest(browser,engine)
        if only in (None,'member'):member(browser,engine);member(browser,engine,True)
        if only in (None,'offline'):offline(browser,engine)
    finally:browser.close()
