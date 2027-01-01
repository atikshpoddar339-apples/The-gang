(() => {
  const MEMBERS = [
    {id:"siaansh",name:"Siaansh",nick:"Snatch",color:"#5788ff"},
    {id:"atiksh",name:"Atiksh",nick:"Apple",color:"#aa82ff"},
    {id:"sunny",name:"Sunny",nick:"Sun-Bun",color:"#f3c45d"},
    {id:"ryan",name:"Ryan",nick:"Rhino",color:"#45d69b"},
    {id:"mahilan",name:"Mahilan",nick:"moohi",color:"#ff858c"}
  ];
  // Temporary test account. Remove together with its database row when done.
  const TEST={id:"test",name:"Test",nick:"tester",color:"#8992a8"};
  const testLink=new URLSearchParams(location.search).has("test");
  function setTest(show){const i=MEMBERS.indexOf(TEST);if(show&&i<0)MEMBERS.push(TEST);if(!show&&i>=0)MEMBERS.splice(i,1)}
  setTest(testLink);
  const cfg = window.BG_CONFIG || {};
  const configured = cfg.supabaseUrl && cfg.supabaseAnonKey && !cfg.supabaseUrl.startsWith("YOUR_") && !cfg.supabaseAnonKey.startsWith("YOUR_");
  const db = configured && window.supabase ? window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey) : null;
  let currentUser = null, events = [], siteActivity = [], currentMonth = new Date(), selectedDate = dateKey(new Date());
  let presenceChannel=null, onlineMembers=new Set();
  let profileCache = {}, storyCache = [], activeStoryPhotos = [], activeStoryIndex = 0;
  const $ = id => document.getElementById(id);
  const member = id => MEMBERS.find(m=>m.id===id) || (id==="test"?TEST:MEMBERS[0]);
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function dateKey(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
  function prettyDate(value,opts={month:"short",day:"numeric"}){if(!value)return "Date TBD";return new Date(value+"T12:00:00").toLocaleDateString(undefined,opts)}
  function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
  function authMessage(message,isError=true){$("auth-message").textContent=message;$("auth-message").style.color=isError?"#ff9b9b":"#75ddb2"}
  async function sendEmailNotification(payload){
    if(currentUser?.id==="test")return false;
    try{
      const {data,error}=await db.functions.invoke("send-hangout-email",{body:payload});
      if(error||data?.error){console.warn("Email notification was not sent:",error||data?.error);return false}
      return (data?.sent||0)>0;
    }catch(error){console.warn("Email notification failed:",error);return false}
  }
  const PUSH_PUBLIC_KEY="BFI1xn3s_BkeVWtuwi_1U8zTUCG7yKRRwOIJ0tvYcxZLODbFa93VhmiZ2r4NaXfCUIzg0GX3ar6rXAAE0TpOUuk";
  function pushKeyBytes(value){
    const padding="=".repeat((4-value.length%4)%4);
    const base64=(value+padding).replace(/-/g,"+").replace(/_/g,"/");
    return Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  }
  function pushScope(){return new URL("./",document.baseURI).pathname}
  async function syncNotifButton(){
    const buttons=[$("notif-toggle"),$("settings-notif-toggle")].filter(Boolean);
    const status=$("notification-status"),help=$("notification-help");
    const supported="serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if(!supported){
      buttons.forEach(btn=>{btn.textContent="Not supported";btn.disabled=true});
      if(status)status.textContent="Push notifications aren't supported in this browser.";
      if(help)help.textContent="Try a recent version of Chrome, Edge, or Firefox.";
      return;
    }
    try{
      const reg=await navigator.serviceWorker.getRegistration(pushScope());
      const sub=reg?await reg.pushManager.getSubscription():null;
      const enabled=!!sub && Notification.permission==="granted";
      buttons.forEach(btn=>{btn.textContent=enabled?"Disable notifications":"Enable notifications";btn.disabled=Notification.permission==="denied"});
      if(status)status.textContent=enabled?"Notifications are enabled on this device":Notification.permission==="denied"?"Notifications are blocked by your browser":"Notifications are currently off";
      if(help)help.textContent=Notification.permission==="denied"?"Allow notifications in your browser's site settings, then refresh.":enabled?"This device is subscribed to push notifications.":"Turn them on to get hangout and group updates.";
    }catch(error){
      console.warn("Could not check push subscription:",error);
      buttons.forEach(btn=>{btn.textContent="Enable notifications";btn.disabled=false});
      if(status)status.textContent="Couldn't check notification settings.";
    }
  }
  async function sendPushNotification(payload){
    if(currentUser?.id==="test")return false;
    try{
      const {data,error}=await db.functions.invoke("send-push",{body:payload});
      if(error||data?.error){console.warn("Push notification was not sent:",error||data?.error);return false}
      return (data?.sent||0)>0;
    }catch(error){console.warn("Push notification failed:",error);return false}
  }
  async function enablePushNotifications(){
    if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){
      throw new Error("This browser does not support push notifications.");
    }
    const permission=await Notification.requestPermission();
    if(permission!=="granted")throw new Error(permission==="denied"?"Notifications are blocked in browser settings.":"Notification permission was not granted.");
    const registration=await navigator.serviceWorker.register(new URL("sw.js",document.baseURI),{scope:pushScope()});
    await navigator.serviceWorker.ready;
    let subscription=await registration.pushManager.getSubscription();
    if(!subscription){
      subscription=await registration.pushManager.subscribe({
        userVisibleOnly:true,
        applicationServerKey:pushKeyBytes(PUSH_PUBLIC_KEY)
      });
    }
    const {data,error}=await db.functions.invoke("save-push-subscription",{body:{subscription:subscription.toJSON()}});
    if(error||data?.error)throw new Error(data?.error||error.message||"Could not save this device.");
    await syncNotifButton();
    toast("Notifications enabled on this device.");
  }
  async function disablePushNotifications(){
    const registration=await navigator.serviceWorker.getRegistration(pushScope());
    const subscription=registration?await registration.pushManager.getSubscription():null;
    if(subscription){
      const endpoint=subscription.endpoint;
      const {error}=await db.from("push_subscriptions").delete().eq("endpoint",endpoint);
      if(error)throw error;
      await subscription.unsubscribe();
    }
    await syncNotifButton();
    toast("Notifications disabled on this device.");
  }
  function fillMembers(){["login-member","claim-member"].forEach(id=>$(id).innerHTML=MEMBERS.map(m=>'<option value="'+m.id+'">'+esc(m.name)+' ('+esc(m.nick)+')</option>').join(""))}
  function switchAuth(tab){document.querySelectorAll("[data-auth-tab]").forEach(b=>b.classList.toggle("active",b.dataset.authTab===tab));$("login-form").classList.toggle("hidden",tab!=="login");$("claim-form").classList.toggle("hidden",tab!=="claim");authMessage("")}
  document.querySelectorAll("[data-auth-tab]").forEach(b=>b.addEventListener("click",()=>switchAuth(b.dataset.authTab)));
  function internalEmail(id){return id+"@members.theboysgang.invalid"}
  async function recordSiteActivity(eventType,memberId=null){
    if(!db)return;
    try{
      const {error}=await db.from("site_activity").insert({event_type:eventType,member_id:memberId||null});
      if(error)throw error;
    }catch(error){console.warn("Could not record site activity:",error)}
  }
  async function loadSiteActivity(){
    const {data,error}=await db.from("site_activity").select("id,member_id,event_type,created_at").order("created_at",{ascending:false}).limit(12);
    if(error)throw error;
    siteActivity=data||[];
  }
  async function loadData(){
    const [ev,rv]=await Promise.all([
      db.from("hangouts").select("*").order("event_date",{ascending:true}),
      db.from("rsvps").select("*")
    ]);
    if(ev.error) throw ev.error;if(rv.error) throw rv.error;
    events=(ev.data||[]).map(event=>({...event,rsvps:(rv.data||[]).filter(r=>r.hangout_id===event.id)}));
    await Promise.all([loadSocialData(),loadSiteActivity()]);
    renderAll();
  }
  async function login(id,password){
    const {data,error}=await db.auth.signInWithPassword({email:internalEmail(id),password});
    if(error)throw error;
    const {data:profile,error:profileError}=await db.from("members").select("id,name,nickname").eq("auth_user_id",data.user.id).single();
    if(profileError)throw profileError;
    currentUser={...member(profile.id),authId:data.user.id};
    await recordSiteActivity("sign_in",profile.id);
    showApp();await loadData();
  }
  async function claim(id,code,password){
    const {data,error}=await db.functions.invoke("claim-member",{body:{member_id:id,setup_code:code,password}});
    if(error)throw error;
    if(data?.error)throw new Error(data.error);
    await login(id,password);
  }
  $("login-form").addEventListener("submit",async e=>{e.preventDefault();if(!db){authMessage("Supabase isn't configured yet. Follow the setup steps in README.md.");return}const btn=e.submitter;btn.disabled=true;authMessage("Logging you in…",false);try{await login($("login-member").value,$("login-password").value)}catch(err){authMessage(err.message||"Login failed.")}finally{btn.disabled=false}});
  $("claim-form").addEventListener("submit",async e=>{e.preventDefault();if(!db){authMessage("Supabase isn't configured yet. Follow the setup steps in README.md.");return}if($("claim-password").value!==$("claim-confirm").value){authMessage("Those passwords don't match.");return}if($("claim-password").value.length<8){authMessage("Use at least 8 characters.");return}const btn=e.submitter;btn.disabled=true;authMessage("Securing your account…",false);try{await claim($("claim-member").value,$("claim-code").value,$("claim-password").value)}catch(err){authMessage(err.message||"Could not claim account.")}finally{btn.disabled=false}});
  let liveChannel=null;
  function startLiveUpdates(){
    if(liveChannel)db.removeChannel(liveChannel);
    liveChannel=db.channel("boys-gang-live")
      .on("postgres_changes",{event:"*",schema:"public",table:"hangouts"},()=>loadData().catch(e=>toast(e.message)))
      .on("postgres_changes",{event:"*",schema:"public",table:"rsvps"},()=>loadData().catch(e=>toast(e.message)))
      .on("postgres_changes",{event:"*",schema:"public",table:"member_stories"},()=>loadData().catch(e=>toast(e.message)))
      .on("postgres_changes",{event:"*",schema:"public",table:"member_story_photos"},()=>loadData().catch(e=>toast(e.message)))
      .on("postgres_changes",{event:"*",schema:"public",table:"site_activity"},()=>loadSiteActivity().then(renderDashboard).catch(e=>console.warn("Activity refresh failed:",e)))
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"group_messages"},()=>{if($("chat-page").classList.contains("active"))loadChatMessages().catch(e=>console.warn("Chat refresh failed:",e))})
      .subscribe();
    if(presenceChannel)db.removeChannel(presenceChannel);
    onlineMembers=new Set();
    // Use the member ID as the presence key so the same account is represented
    // consistently across tabs and devices. Supabase keeps multiple metas per key.
    const memberId=currentUser.id;
    const channel=db.channel("boys-gang-presence",{config:{presence:{key:memberId}}});
    presenceChannel=channel
      .on("presence",{event:"sync"},syncPresence)
      .on("presence",{event:"join"},syncPresence)
      .on("presence",{event:"leave"},syncPresence)
      .subscribe(async (status,error)=>{
        if(status==="SUBSCRIBED"){
          try{
            const result=await channel.track({member_id:memberId,online_at:new Date().toISOString()});
            if(result!=="ok")console.warn("Hangout HQ presence track failed:",result);
            syncPresence();
          }catch(trackError){
            console.error("Hangout HQ presence track error:",trackError);
          }
        }else if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED"){
          console.error("Hangout HQ presence channel:",status,error||"No additional error details");
          onlineMembers.delete(memberId);
          if($("app")&&!$("app").classList.contains("hidden")){renderDashboard();renderMembers()}
        }
      });
  }
  function profileFor(id){return profileCache[id]||{id,name:member(id).name,nickname:member(id).nick,display_name:member(id).name,avatar_path:null}}
  function presenceHTML(id){const online=onlineMembers.has(id);return '<span class="presence-label '+(online?'is-online':'')+'"><i></i>'+(online?'Online':'Offline')+'</span>'}
  function syncPresence(){
    if(!presenceChannel)return;
    const state=presenceChannel.presenceState()||{};
    const activeIds=[];
    for(const metas of Object.values(state)){
      for(const meta of (Array.isArray(metas)?metas:[metas])){
        const id=meta?.member_id;
        if(id&&MEMBERS.some(m=>m.id===id))activeIds.push(id);
      }
    }
    onlineMembers=new Set(activeIds);
    if($("app")&&!$("app").classList.contains("hidden")){renderDashboard();renderMembers()}
  }
  function avatarHTML(id){const m=member(id),p=profileFor(id);return '<span class="avatar" style="background:'+m.color+';color:#111">'+(p.avatar_url?'<img class="member-avatar-img" src="'+esc(p.avatar_url)+'" alt="">':esc((p.display_name||m.name).slice(0,1).toUpperCase()))+'</span>'}
  async function loadSocialData(){
    const [mr,sr]=await Promise.all([db.from("members").select("id,name,nickname,display_name,avatar_path"),db.from("member_stories").select("id,member_id,caption,created_at").gte("created_at",new Date(Date.now()-86400000).toISOString()).order("created_at",{ascending:true})]);
    if(mr.error)throw mr.error;if(sr.error)throw sr.error;profileCache={};
    await Promise.all((mr.data||[]).map(async p=>{let avatar_url=null;if(p.avatar_path){const x=await db.storage.from("member-media").createSignedUrl(p.avatar_path,3600);avatar_url=x.data?.signedUrl||null}profileCache[p.id]={...p,display_name:p.display_name||p.name,avatar_url}}));
    const ids=(sr.data||[]).map(s=>s.id);let photos=[];
    if(ids.length){const x=await db.from("member_story_photos").select("id,story_id,storage_path,sort_order").in("story_id",ids).order("sort_order",{ascending:true});if(x.error)throw x.error;photos=x.data||[]}
    storyCache=await Promise.all((sr.data||[]).map(async s=>({...s,photos:await Promise.all(photos.filter(p=>p.story_id===s.id).map(async p=>{const x=await db.storage.from("member-media").createSignedUrl(p.storage_path,3600);return {...p,url:x.data?.signedUrl||null}}))})));
    storyCache=storyCache.filter(s=>s.photos.some(p=>p.url));
  }
  function showApp(){ setTest(currentUser.id==="atiksh"||currentUser.id==="test");$("auth-screen").classList.add("hidden");$("app").classList.remove("hidden");const p=profileFor(currentUser.id);$("user-name").textContent=p.display_name;$("user-nickname").textContent="@"+currentUser.nick;$("user-avatar").outerHTML=avatarHTML(currentUser.id).replace('class="avatar"','class="avatar" id="user-avatar"');$("today-label").textContent=new Date().toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});startLiveUpdates();renderSettingsProfile();syncNotifButton(); }
  async function logoutCurrentUser(){if(db){if(currentUser)await recordSiteActivity("sign_out",currentUser.id);if(liveChannel)await db.removeChannel(liveChannel);if(presenceChannel){await presenceChannel.untrack();await db.removeChannel(presenceChannel);presenceChannel=null;}onlineMembers.clear();await db.auth.signOut()}currentUser=null;setTest(testLink);fillMembers();$("app").classList.add("hidden");$("auth-screen").classList.remove("hidden");$("login-password").value=""}
  $("logout-btn").addEventListener("click",logoutCurrentUser);
  $("settings-logout-btn").addEventListener("click",logoutCurrentUser);
  async function togglePushNotifications(btn){
    btn.disabled=true;
    try{
      const registration=await navigator.serviceWorker.getRegistration(pushScope());
      const existing=registration?await registration.pushManager.getSubscription():null;
      if(existing)await disablePushNotifications();else await enablePushNotifications();
    }catch(error){toast(error.message||"Notification setup failed.");console.error("Push notification setup:",error)}
    finally{await syncNotifButton()}
  }
  $("notif-toggle").addEventListener("click",e=>togglePushNotifications(e.currentTarget));
  $("settings-notif-toggle").addEventListener("click",e=>togglePushNotifications(e.currentTarget));
  function goPage(page){document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===page+"-page"));document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));const labels={dashboard:["YOUR SPACE","Overview"],hangouts:["MAKE PLANS","Hangouts"],chat:["THE SQUAD","Group chat"],calendar:["THE SCHEDULE","Calendar"],members:["THE LINEUP","The members"],settings:["YOUR ACCOUNT","Settings"]};$("page-eyebrow").textContent=labels[page][0];$("page-title").textContent=labels[page][1];if(page==="calendar")renderCalendar();if(page==="chat")loadChatMessages().catch(e=>{$("chat-status").textContent="Could not load messages: "+e.message});if(page==="settings"){renderSettingsProfile();syncNotifButton()}}
  document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>goPage(b.dataset.page)));
  document.querySelectorAll("[data-page-link]").forEach(b=>b.addEventListener("click",()=>goPage(b.dataset.pageLink)));
  function sortedEvents(){return [...events].sort((a,b)=>(a.event_date||"").localeCompare(b.event_date||""))}
  function rsvpsFor(ev){return ev.rsvps||[]}
  function goingCount(ev){return rsvpsFor(ev).filter(r=>r.status==="going").length}
  function eventRow(ev){return '<div class="event-row" data-open-event="'+ev.id+'"><div class="date-tile"><b>'+new Date(ev.event_date+"T12:00:00").getDate()+'</b><small>'+prettyDate(ev.event_date,{month:"short"} )+'</small></div><div class="event-row-main"><b>'+esc(ev.title)+'</b><small>'+esc(ev.location||"Location TBD")+' · '+esc(ev.event_time||"Time TBD")+'</small></div><span class="attend-count">'+goingCount(ev)+'/5 going</span></div>'}
  function renderDashboard(){
    const upcoming=sortedEvents().filter(e=>e.event_date>=dateKey(new Date()));
    $("stat-upcoming").textContent=upcoming.length;$("stat-going").textContent=upcoming.reduce((n,e)=>n+goingCount(e),0);
    $("dashboard-events").innerHTML=upcoming.length?upcoming.slice(0,4).map(eventRow).join(""):'<div class="empty-state">No plans yet. Be the first to make one.</div>';
    $("dashboard-members").innerHTML=MEMBERS.map(m=>{const p=profileFor(m.id),hasStory=storyCache.some(s=>s.member_id===m.id);return '<button type="button" class="mini-member mini-member-button" data-view-story="'+m.id+'" aria-label="View '+esc(p.display_name)+' story"><span class="'+(hasStory?'story-ring mini-story-ring':'')+'">'+avatarHTML(m.id)+'</span><span class="mini-member-copy"><b>'+esc(p.display_name)+'</b><small>@'+esc(m.nick)+' · '+(onlineMembers.has(m.id)?'Online':'Offline')+(hasStory?' · Story':'')+'</small></span><span class="mini-story-arrow">'+(hasStory?'View story':'')+'</span></button>'}).join("");
    $("activity-list").innerHTML=siteActivity.length?siteActivity.map(item=>{
      const who=item.member_id?esc(profileFor(item.member_id).display_name||member(item.member_id).name):"Guest visitor";
      const action=item.event_type==="sign_in"?"signed in":item.event_type==="sign_out"?"signed out":"opened Hangout HQ";
      const when=new Date(item.created_at).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
      return '<div class="activity-item"><span class="activity-dot"></span><span><b>'+who+'</b> '+action+'<small>'+esc(when)+'</small></span></div>';
    }).join(""):'<div class="empty-state">No site visits yet.</div>';
  }
  function renderHangouts(){
    const list=sortedEvents();$("hangouts-list").innerHTML=list.length?list.map(ev=>{
      const own=rsvpsFor(ev).find(r=>r.member_id===currentUser.id)?.status||"pending";
      return '<article class="hangout-card" data-open-event="'+ev.id+'"><div class="hangout-card-top"><span class="pill">'+prettyDate(ev.event_date,{month:"short",day:"numeric",year:"numeric"})+'</span><div class="card-actions">'+(ev.created_by===currentUser.id?'<button class="small-btn" data-edit-event="'+ev.id+'">Edit</button><button class="small-btn" data-delete-event="'+ev.id+'">Delete</button>':"")+'</div></div><h3>'+esc(ev.title)+'</h3><p>'+esc(ev.description||"No extra details added.")+'</p><div class="event-meta"><span>⌖ '+esc(ev.location||"Location TBD")+'</span><span>◷ '+esc(ev.event_time||"Time TBD")+'</span><span>✓ '+goingCount(ev)+' going</span></div><div class="rsvp-row"><span>Your RSVP</span><select class="rsvp-select" data-rsvp="'+ev.id+'">'+["pending","going","maybe","no"].map(s=>'<option value="'+s+'" '+(own===s?"selected":"")+'>'+s[0].toUpperCase()+s.slice(1)+'</option>').join("")+'</select></div></article>'
    }).join(""):'<div class="panel empty-state">No hangouts yet. Hit “Create hangout” and get the squad moving.</div>';
  }
  function renderCalendar(){
    const year=currentMonth.getFullYear(),month=currentMonth.getMonth();$("calendar-month").textContent=currentMonth.toLocaleDateString(undefined,{month:"long",year:"numeric"});
    const first=new Date(year,month,1),start=new Date(year,month,1-first.getDay()),today=dateKey(new Date());let html="";
    for(let i=0;i<42;i++){const d=new Date(start);d.setDate(start.getDate()+i);const key=dateKey(d),dayEvents=events.filter(e=>e.event_date===key);html+='<button class="day '+(d.getMonth()!==month?"outside ":"")+(key===today?"today ":"")+(key===selectedDate?"selected":"")+'" data-day="'+key+'"><span class="day-number">'+d.getDate()+'</span><span class="day-events">'+dayEvents.slice(0,2).map(e=>'<span class="day-event">'+esc(e.title)+'</span>').join("")+(dayEvents.length>2?'<span class="day-event">+'+(dayEvents.length-2)+' more</span>':"")+'</span></button>'}
    $("calendar-days").innerHTML=html;renderSelectedDay();
  }
  function renderSelectedDay(){const dayEvents=events.filter(e=>e.event_date===selectedDate);$("calendar-selected").innerHTML='<p class="eyebrow">'+prettyDate(selectedDate,{weekday:"long",month:"long",day:"numeric",year:"numeric"})+'</p><h3>'+ (dayEvents.length?dayEvents.length+' plan'+(dayEvents.length===1?"":"s"):"Nothing planned yet")+'</h3>'+(dayEvents.length?'<div class="event-list">'+dayEvents.map(eventRow).join("")+'</div>':'<p class="muted">No hangouts on this day. Maybe make one?</p>')}
  $("prev-month").addEventListener("click",()=>{currentMonth.setMonth(currentMonth.getMonth()-1);renderCalendar()});$("next-month").addEventListener("click",()=>{currentMonth.setMonth(currentMonth.getMonth()+1);renderCalendar()});
  function renderSettingsProfile(){
    if(!currentUser)return;
    const p=profileFor(currentUser.id);
    $("settings-avatar").outerHTML=avatarHTML(currentUser.id).replace('class="avatar"','class="avatar settings-avatar" id="settings-avatar"');
    $("settings-display-name").textContent=p.display_name;
    $("settings-handle").textContent="@"+currentUser.nick;
  }
  function renderMembers(){
    const self=profileFor(currentUser.id);$("user-name").textContent=self.display_name;$("user-avatar").outerHTML=avatarHTML(currentUser.id).replace('class="avatar"','class="avatar" id="user-avatar"');
    $("members-grid").innerHTML=MEMBERS.map(m=>{
      const p=profileFor(m.id),hasStory=storyCache.some(s=>s.member_id===m.id),own=m.id===currentUser.id;
      return '<article class="member-card" style="--member-color:'+m.color+'"><button class="member-avatar-button '+(hasStory?'story-ring':'')+'" data-view-story="'+m.id+'">'+avatarHTML(m.id)+'</button><h3>'+esc(p.display_name)+'</h3><p>@'+esc(m.nick)+'</p>'+presenceHTML(m.id)+'<div class="member-actions">'+(own?'<button class="small-btn" data-edit-profile>Edit profile</button><button class="story-add-btn" data-add-story>+ Add story</button>':'<button class="small-btn" data-view-story="'+m.id+'">'+(hasStory?'View story':'No active story')+'</button>')+'</div></article>';
    }).join("");
  }
  function renderAll(){renderDashboard();renderHangouts();renderCalendar();renderMembers();document.querySelectorAll("[data-open-event]").forEach(b=>b.addEventListener("click",e=>{if(e.target.closest("[data-edit-event],[data-delete-event],[data-rsvp]"))return;openDetail(b.dataset.openEvent)}))}
  function openEventDialog(ev=null){$("event-form").reset();$("event-id").value=ev?.id||"";$("event-dialog-title").textContent=ev?"Edit hangout":"Plan a hangout";$("event-title").value=ev?.title||"";$("event-date").value=ev?.event_date||selectedDate;$("event-time").value=ev?.event_time||"";$("event-location").value=ev?.location||"";$("event-description").value=ev?.description||"";$("event-dialog").showModal()}
  document.querySelectorAll("[data-create-event]").forEach(b=>b.addEventListener("click",()=>openEventDialog()));
  document.querySelectorAll("[data-close-dialog]").forEach(b=>b.addEventListener("click",()=>b.closest("dialog").close()));
  $("event-form").addEventListener("submit",async e=>{e.preventDefault();const id=$("event-id").value;const title=$("event-title").value.trim(),eventDate=$("event-date").value,eventTime=$("event-time").value,location=$("event-location").value.trim();if(!title||!eventDate||!eventTime||!location){$("event-message").textContent="Add a title, date, time, and place before saving.";return}const payload={title,event_date:eventDate,event_time:eventTime,location,description:$("event-description").value.trim()||null,created_by:currentUser.id};$("event-message").textContent="";try{const result=id?await db.from("hangouts").update(payload).eq("id",id).select().single():await db.from("hangouts").insert(payload).select().single();if(result.error)throw result.error;$("event-dialog").close();await loadData();await sendEmailNotification({kind:id?"updated":"created",hangout:result.data});await sendPushNotification({kind:id?"updated":"created",hangout:result.data});toast(id?"Hangout updated.":"Hangout created.")}catch(err){$("event-message").textContent=err.message}});
  document.addEventListener("click",async e=>{
    const closeDialog=e.target.closest("[data-close-dialog]");if(closeDialog){e.preventDefault();closeDialog.closest("dialog")?.close();return}
    const edit=e.target.closest("[data-edit-event]");if(edit){const ev=events.find(x=>x.id===edit.dataset.editEvent);if(ev)openEventDialog(ev)}
    const del=e.target.closest("[data-delete-event]");if(del){if(!confirm("Delete this hangout? This also removes its RSVPs."))return;try{const cancelledEvent=events.find(x=>x.id===del.dataset.deleteEvent);const {error}=await db.from("hangouts").delete().eq("id",del.dataset.deleteEvent);if(error)throw error;if(cancelledEvent){await sendEmailNotification({kind:"cancelled",hangout:cancelledEvent});await sendPushNotification({kind:"cancelled",hangout:cancelledEvent})}await loadData();toast("Hangout deleted.")}catch(err){toast(err.message)}}
    const day=e.target.closest("[data-day]");if(day){selectedDate=day.dataset.day;renderCalendar()}
    const detailRsvp=e.target.closest("button[data-detail-rsvp]");
    if(detailRsvp){
      e.preventDefault();
      const eventId=detailRsvp.dataset.eventId;
      const status=detailRsvp.dataset.detailRsvp;
      const buttons=Array.from(document.querySelectorAll("#event-detail-content [data-detail-rsvp]"));
      buttons.forEach(button=>button.disabled=true);
      try{
        const {error}=await db.from("rsvps").upsert({
          hangout_id:eventId,
          member_id:currentUser.id,
          status,
          updated_at:new Date().toISOString()
        },{onConflict:"hangout_id,member_id"});
        if(error)throw error;
        const targetEvent=events.find(item=>item.id===eventId);
        if(targetEvent){
          targetEvent.rsvps=(targetEvent.rsvps||[]).filter(row=>row.member_id!==currentUser.id);
          targetEvent.rsvps.push({hangout_id:eventId,member_id:currentUser.id,status,updated_at:new Date().toISOString()});
        }
        await openDetail(eventId);
        renderDashboard();
        renderHangouts();
        toast("Your response was saved.");
        if(targetEvent){
          void sendEmailNotification({kind:"rsvp",hangout:targetEvent,status});
          void sendPushNotification({kind:"rsvp",hangout:targetEvent,status});
        }
      }catch(err){
        console.error("Detail RSVP save failed:",err);
        toast(err.message||"Couldn't save your response.");
        buttons.forEach(button=>button.disabled=false);
      }
    }
  });
  document.addEventListener("change",async e=>{
    const rsvp=e.target.closest("select[data-rsvp]");if(!rsvp)return;
    const selectedStatus=rsvp.value;
    rsvp.disabled=true;
    try{const targetEvent=events.find(x=>x.id===rsvp.dataset.rsvp);const {error}=await db.from("rsvps").upsert({hangout_id:rsvp.dataset.rsvp,member_id:currentUser.id,status:selectedStatus,updated_at:new Date().toISOString()},{onConflict:"hangout_id,member_id"});if(error)throw error;if(targetEvent){await sendEmailNotification({kind:"rsvp",hangout:targetEvent,status:selectedStatus});await sendPushNotification({kind:"rsvp",hangout:targetEvent,status:selectedStatus})}await loadData();toast("RSVP saved.")}
    catch(err){toast(err.message||"Couldn't save RSVP.");await loadData()}
  });
  async function openDetail(id){
    const ev=events.find(x=>x.id===id);if(!ev)return;
    const {data:rsvps,error}=await db.from("rsvps").select("*").eq("hangout_id",id);
    if(error){toast(error.message);return}
    const rows=rsvps||[],mine=rows.find(r=>r.member_id===currentUser.id)?.status||"pending";
    $("event-detail-content").innerHTML='<div class="modal-heading"><div><p class="eyebrow">HANGOUT DETAILS</p><h2>'+esc(ev.title)+'</h2></div><button class="close-btn" data-close-dialog>×</button></div><p class="muted">'+esc(ev.description||"No extra details.")+'</p><div class="event-meta"><span>▦ '+prettyDate(ev.event_date,{month:"long",day:"numeric",year:"numeric"})+'</span><span>◷ '+esc(ev.event_time||"Time TBD")+'</span><span>⌖ '+esc(ev.location||"Location TBD")+'</span></div><h3>Are you coming?</h3><p class="muted">Choose your response for this plan.</p><div class="detail-rsvp-actions"><button type="button" class="detail-rsvp '+(mine==="going"?"active":"")+'" data-detail-rsvp="going" data-event-id="'+ev.id+'">Going</button><button type="button" class="detail-rsvp '+(mine==="maybe"?"active":"")+'" data-detail-rsvp="maybe" data-event-id="'+ev.id+'">Maybe</button><button type="button" class="detail-rsvp '+(mine==="no"?"active":"")+'" data-detail-rsvp="no" data-event-id="'+ev.id+'">Busy</button></div><h3>Squad RSVPs</h3>'+MEMBERS.map(m=>{const s=rows.find(r=>r.member_id===m.id)?.status||"pending";const label=s==="no"?"Busy":s[0].toUpperCase()+s.slice(1);return '<div class="mini-member" style="margin:10px 0"><span class="avatar" style="background:'+m.color+';color:#111">'+m.name[0]+'</span><span><b>'+esc(m.name)+'</b><small>'+label+'</small></span></div>'}).join("")+'<div class="modal-actions"><button class="secondary-btn" data-close-dialog>Close</button></div>';
    $("event-detail-dialog").showModal();
  }
  function imageOK(f){return f&&/^image\/(jpeg|png|webp|gif)$/.test(f.type)&&f.size<=5242880}
  function imageExt(f){return ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'})[f.type]}
  document.addEventListener("click",e=>{
    if(e.target.closest("[data-edit-profile]")){$("profile-display-name").value=profileFor(currentUser.id).display_name;$("profile-avatar-file").value="";$("profile-message").textContent="";$("profile-dialog").showModal()}
    if(e.target.closest("[data-add-story]")){$("story-form").reset();$("story-message").textContent="";$("story-create-dialog").showModal()}
    const v=e.target.closest("[data-view-story]");if(v)openMemberStory(v.dataset.viewStory);
  });
  $("profile-form").addEventListener("submit",async e=>{
    e.preventDefault();const display_name=$("profile-display-name").value.trim(),file=$("profile-avatar-file").files[0],btn=e.submitter;
    if(!display_name||display_name.length>32){$("profile-message").textContent="Use 1–32 characters for your display name.";return}
    if(file&&!imageOK(file)){$("profile-message").textContent="Choose a JPG, PNG, WebP, or GIF up to 5 MB.";return}
    btn.disabled=true;$("profile-message").textContent="Saving…";
    try{let avatar_path=profileFor(currentUser.id).avatar_path;if(file){avatar_path='avatars/'+currentUser.id+'/'+crypto.randomUUID()+'.'+imageExt(file);const up=await db.storage.from("member-media").upload(avatar_path,file,{contentType:file.type});if(up.error)throw up.error}
      const r=await db.from("members").update({display_name,avatar_path}).eq("id",currentUser.id);if(r.error)throw r.error;
      $("profile-dialog").close();await loadData();renderSettingsProfile();toast("Profile updated.");
    }catch(err){$("profile-message").textContent=err.message||"Couldn't save profile."}finally{btn.disabled=false}
  });
  $("story-form").addEventListener("submit",async e=>{
    e.preventDefault();const files=Array.from($("story-photos").files),caption=$("story-caption").value.trim(),btn=e.submitter;
    if(!files.length||files.length>8){$("story-message").textContent="Choose between 1 and 8 photos.";return}
    if(files.some(f=>!imageOK(f))){$("story-message").textContent="Each photo must be JPG, PNG, WebP, or GIF and up to 5 MB.";return}
    btn.disabled=true;$("story-message").textContent="Uploading…";
    try{const s=await db.from("member_stories").insert({member_id:currentUser.id,caption}).select("id").single();if(s.error)throw s.error;
      for(let i=0;i<files.length;i++){const f=files[i],path='stories/'+currentUser.id+'/'+s.data.id+'/'+crypto.randomUUID()+'.'+imageExt(f);const up=await db.storage.from("member-media").upload(path,f,{contentType:f.type});if(up.error)throw up.error;const row=await db.from("member_story_photos").insert({story_id:s.data.id,storage_path:path,sort_order:i});if(row.error)throw row.error}
      $("story-create-dialog").close();await loadData();await sendPushNotification({kind:"story"});toast("Story posted.");
    }catch(err){$("story-message").textContent=err.message||"Couldn't post story."}finally{btn.disabled=false}
  });
  function openMemberStory(id){const stories=storyCache.filter(s=>s.member_id===id);if(!stories.length){toast("No active story yet.");return}activeStoryPhotos=stories.flatMap(s=>s.photos.map(p=>({...p,caption:s.caption,created_at:s.created_at,member_id:id})));activeStoryIndex=0;renderStoryViewer();$("story-view-dialog").showModal()}
  function renderStoryViewer(){const p=activeStoryPhotos[activeStoryIndex],profile=profileFor(p.member_id),when=new Date(p.created_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});$("story-view-content").innerHTML='<div class="story-progress"><span style="width:'+((activeStoryIndex+1)/activeStoryPhotos.length*100)+'%"></span></div><div class="story-view-head"><div class="story-view-person">'+avatarHTML(p.member_id)+'<span><b>'+esc(profile.display_name)+'</b><small class="muted"> · '+esc(when)+'</small></span></div><button class="close-btn" data-close-dialog>×</button></div><img class="story-view-photo" src="'+esc(p.url)+'" alt="Story photo"><p class="story-view-caption">'+esc(p.caption||"")+'</p><div class="story-view-controls"><button class="secondary-btn" data-story-prev '+(activeStoryIndex===0?'disabled':'')+'>Previous</button><button class="primary-btn" data-story-next '+(activeStoryIndex===activeStoryPhotos.length-1?'disabled':'')+'>Next</button></div>'}
  document.addEventListener("click",e=>{if(e.target.closest("[data-story-prev]")&&activeStoryIndex>0){activeStoryIndex--;renderStoryViewer()}if(e.target.closest("[data-story-next]")&&activeStoryIndex<activeStoryPhotos.length-1){activeStoryIndex++;renderStoryViewer()}});

  let chatMessages=[],chatSendInProgress=false;
  async function loadChatMessages(){
    if(!db||!currentUser)return;
    const {data,error}=await db.from("group_messages")
      .select("id,member_id,message,created_at")
      .order("created_at",{ascending:false})
      .limit(200);
    if(error)throw error;
    // Fetch newest first so the 200-message window stays current, then render chronologically.
    chatMessages=(data||[]).reverse();
    renderChatMessages();
    $("chat-status").textContent="Saved to the squad chat · updates live";
  }
  function renderChatMessages(){
    const box=$("chat-messages");if(!box)return;
    if(!chatMessages.length){box.innerHTML='<div class="empty-state">No messages yet. Start the conversation.</div>';return}
    box.innerHTML=chatMessages.map(item=>{
      const p=profileFor(item.member_id),own=item.member_id===currentUser?.id;
      const stamp=new Date(item.created_at).toLocaleString("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});
      return '<article class="chat-message '+(own?'own-message':'')+'">'+avatarHTML(item.member_id)+'<div class="chat-bubble-wrap"><div class="chat-message-meta"><b>'+esc(p.display_name||member(item.member_id).name)+'</b><time>'+esc(stamp)+'</time></div><div class="chat-bubble">'+esc(item.message).replace(/\n/g,"<br>")+'</div></div></article>';
    }).join("");
    box.scrollTop=box.scrollHeight;
  }
  $("chat-form").addEventListener("submit",async e=>{
    e.preventDefault();
    if(!currentUser||!db||chatSendInProgress)return;
    const input=$("chat-input"),button=e.submitter||$("chat-form").querySelector('button[type="submit"]');
    const message=input.value.trim();
    if(!message)return;
    chatSendInProgress=true;button.disabled=true;$("chat-status").textContent="Sending and saving…";
    try{
      // Every message is written to Supabase immediately; it survives logout and reload.
      const {data,error}=await db.from("group_messages")
        .insert({member_id:currentUser.id,message})
        .select("id,member_id,message,created_at")
        .single();
      if(error)throw error;
      chatMessages.push(data);
      chatMessages=chatMessages.slice(-200);
      input.value="";
      renderChatMessages();
      $("chat-status").textContent="Saved to Supabase · visible to the squad";
    }catch(error){
      console.error("Group chat send failed:",error);
      $("chat-status").textContent="Message not saved: "+(error.message||"Check your connection and try again.");
    }finally{
      chatSendInProgress=false;button.disabled=false;input.focus();
    }
  });

  fillMembers();
  if(!configured){authMessage("Connect Supabase to activate accounts and shared data. Setup guide: README.md.");}
  else {db.auth.getSession().then(async({data})=>{if(data.session){try{const {data:p,error}=await db.from("members").select("id").eq("auth_user_id",data.session.user.id).single();if(error)throw error;currentUser={...member(p.id),authId:data.session.user.id};await recordSiteActivity("site_visit",p.id);showApp();await loadData()}catch(e){await db.auth.signOut();authMessage("Your member profile wasn't found. Ask the site admin to check setup.")}}else{await recordSiteActivity("site_visit",null)}})}
})();