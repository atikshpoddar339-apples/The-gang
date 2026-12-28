(() => {
  const MEMBERS = [
    {id:"siaansh",name:"Siaansh",nick:"Snatch",color:"#5788ff"},
    {id:"atiksh",name:"Atiksh",nick:"Apple",color:"#aa82ff"},
    {id:"sunny",name:"Sunny",nick:"Sun-Bun",color:"#f3c45d"},
    {id:"ryan",name:"Ryan",nick:"Rhino",color:"#45d69b"},
    {id:"mahilan",name:"Mahilan",nick:"moohi",color:"#ff858c"}
  ];
  const cfg = window.BG_CONFIG || {};
  const configured = cfg.supabaseUrl && cfg.supabaseAnonKey && !cfg.supabaseUrl.startsWith("YOUR_") && !cfg.supabaseAnonKey.startsWith("YOUR_");
  const db = configured && window.supabase ? window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey) : null;
  let currentUser = null, events = [], availability = [], currentMonth = new Date(), selectedDate = dateKey(new Date());
  const $ = id => document.getElementById(id);
  const member = id => MEMBERS.find(m=>m.id===id) || MEMBERS[0];
  const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function dateKey(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")}
  function prettyDate(value,opts={month:"short",day:"numeric"}){if(!value)return "Date TBD";return new Date(value+"T12:00:00").toLocaleDateString(undefined,opts)}
  function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
  function authMessage(message,isError=true){$("auth-message").textContent=message;$("auth-message").style.color=isError?"#ff9b9b":"#75ddb2"}
  function fillMembers(){["login-member","claim-member"].forEach(id=>$(id).innerHTML=MEMBERS.map(m=>'<option value="'+m.id+'">'+esc(m.name)+' ('+esc(m.nick)+')</option>').join(""))}
  function switchAuth(tab){document.querySelectorAll("[data-auth-tab]").forEach(b=>b.classList.toggle("active",b.dataset.authTab===tab));$("login-form").classList.toggle("hidden",tab!=="login");$("claim-form").classList.toggle("hidden",tab!=="claim");authMessage("")}
  document.querySelectorAll("[data-auth-tab]").forEach(b=>b.addEventListener("click",()=>switchAuth(b.dataset.authTab)));
  function internalEmail(id){return id+"@members.theboysgang.invalid"}
  async function loadData(){
    const [ev,av,rv]=await Promise.all([
      db.from("hangouts").select("*").order("event_date",{ascending:true}),
      db.from("availability").select("*"),
      db.from("rsvps").select("*")
    ]);
    if(ev.error) throw ev.error;if(av.error) throw av.error;if(rv.error) throw rv.error;
    events=(ev.data||[]).map(event=>({...event,rsvps:(rv.data||[]).filter(r=>r.hangout_id===event.id)}));
    availability=av.data||[];
    renderAll();
  }
  async function login(id,password){
    const {data,error}=await db.auth.signInWithPassword({email:internalEmail(id),password});
    if(error)throw error;
    const {data:profile,error:profileError}=await db.from("members").select("id,name,nickname").eq("auth_user_id",data.user.id).single();
    if(profileError)throw profileError;
    currentUser={...member(profile.id),authId:data.user.id};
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
      .on("postgres_changes",{event:"*",schema:"public",table:"availability"},()=>loadData().catch(e=>toast(e.message)))
      .subscribe();
  }
  function showApp(){ $("auth-screen").classList.add("hidden");$("app").classList.remove("hidden");$("user-name").textContent=currentUser.name;$("user-nickname").textContent="@"+currentUser.nick;$("user-avatar").textContent=currentUser.name[0];$("user-avatar").style.background=currentUser.color;$("today-label").textContent=new Date().toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"});startLiveUpdates(); }
  $("logout-btn").addEventListener("click",async()=>{if(db){if(liveChannel)await db.removeChannel(liveChannel);await db.auth.signOut()}currentUser=null;$("app").classList.add("hidden");$("auth-screen").classList.remove("hidden");$("login-password").value=""});
  function goPage(page){document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===page+"-page"));document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));const labels={dashboard:["YOUR SPACE","Overview"],hangouts:["MAKE PLANS","Hangouts"],calendar:["THE SCHEDULE","Calendar"],availability:["SQUAD CHECK-IN","Availability"],members:["THE LINEUP","The members"]};$("page-eyebrow").textContent=labels[page][0];$("page-title").textContent=labels[page][1];if(page==="calendar")renderCalendar()}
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
    $("dashboard-members").innerHTML=MEMBERS.map(m=>'<div class="mini-member"><span class="avatar" style="background:'+m.color+';color:#111">'+m.name[0]+'</span><span><b>'+esc(m.name)+'</b><small>@'+esc(m.nick)+'</small></span></div>').join("");
    $("activity-list").innerHTML=events.length?sortedEvents().slice(-5).reverse().map(e=>'<div class="activity-item"><b>'+esc(e.title)+'</b> · '+prettyDate(e.event_date)+' · planned by '+esc(member(e.created_by).name)+'</div>').join(""):'Activity will show up here as plans are created.';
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
  function renderAvailability(){
    $("availability-board").innerHTML=MEMBERS.map(m=>{const row=availability.find(a=>a.member_id===m.id);const status=row?.status||"unknown";return '<div class="availability-person"><span class="avatar" style="background:'+m.color+';color:#111">'+m.name[0]+'</span><b>'+esc(m.name)+'</b><small>@'+esc(m.nick)+'</small><span class="availability-badge '+(status==="unknown"?"":"status-"+status)+'">'+status[0].toUpperCase()+status.slice(1)+'</span></div>'}).join("");
    const mine=availability.find(a=>a.member_id===currentUser.id)?.status||"unknown";document.querySelectorAll(".status-choice").forEach(b=>b.classList.toggle("active",b.dataset.status===mine));
  }
  document.querySelectorAll("[data-status]").forEach(b=>b.addEventListener("click",async()=>{try{const {error}=await db.from("availability").upsert({member_id:currentUser.id,status:b.dataset.status,updated_at:new Date().toISOString()},{onConflict:"member_id"});if(error)throw error;const row=availability.find(a=>a.member_id===currentUser.id);if(row)row.status=b.dataset.status;else availability.push({member_id:currentUser.id,status:b.dataset.status});renderAvailability();toast("Availability updated.")}catch(e){toast(e.message||"Couldn't update status.")}}));
  $("availability-refresh").addEventListener("click",async()=>{try{await loadData();toast("Board refreshed.")}catch(e){toast(e.message)}});
  function renderMembers(){$("members-grid").innerHTML=MEMBERS.map(m=>{const status=availability.find(a=>a.member_id===m.id)?.status||"unknown";return '<article class="member-card" style="--member-color:'+m.color+'"><span class="avatar">'+m.name[0]+'</span><h3>'+esc(m.name)+'</h3><p>@'+esc(m.nick)+'</p><div class="member-status"><span class="availability-badge '+(status==="unknown"?"":"status-"+status)+'">'+status+'</span></div></article>'}).join("")}
  function renderAll(){renderDashboard();renderHangouts();renderCalendar();renderAvailability();renderMembers();document.querySelectorAll("[data-open-event]").forEach(b=>b.addEventListener("click",e=>{if(e.target.closest("[data-edit-event],[data-delete-event],[data-rsvp]"))return;openDetail(b.dataset.openEvent)}))}
  function openEventDialog(ev=null){$("event-form").reset();$("event-id").value=ev?.id||"";$("event-dialog-title").textContent=ev?"Edit hangout":"Plan a hangout";$("event-title").value=ev?.title||"";$("event-date").value=ev?.event_date||selectedDate;$("event-time").value=ev?.event_time||"";$("event-location").value=ev?.location||"";$("event-description").value=ev?.description||"";$("event-dialog").showModal()}
  document.querySelectorAll("[data-create-event]").forEach(b=>b.addEventListener("click",()=>openEventDialog()));
  document.querySelectorAll("[data-close-dialog]").forEach(b=>b.addEventListener("click",()=>b.closest("dialog").close()));
  $("event-form").addEventListener("submit",async e=>{e.preventDefault();const id=$("event-id").value;const title=$("event-title").value.trim(),eventDate=$("event-date").value,eventTime=$("event-time").value,location=$("event-location").value.trim();if(!title||!eventDate||!eventTime||!location){$("event-message").textContent="Add a title, date, time, and place before saving.";return}const payload={title,event_date:eventDate,event_time:eventTime,location,description:$("event-description").value.trim()||null,created_by:currentUser.id};$("event-message").textContent="";try{const result=id?await db.from("hangouts").update(payload).eq("id",id).select().single():await db.from("hangouts").insert(payload).select().single();if(result.error)throw result.error;$("event-dialog").close();await loadData();toast(id?"Hangout updated.":"Hangout created.")}catch(err){$("event-message").textContent=err.message}});
  document.addEventListener("click",async e=>{
    const closeDialog=e.target.closest("[data-close-dialog]");if(closeDialog){e.preventDefault();closeDialog.closest("dialog")?.close();return}
    const edit=e.target.closest("[data-edit-event]");if(edit){const ev=events.find(x=>x.id===edit.dataset.editEvent);if(ev)openEventDialog(ev)}
    const del=e.target.closest("[data-delete-event]");if(del){if(!confirm("Delete this hangout? This also removes its RSVPs."))return;try{const {error}=await db.from("hangouts").delete().eq("id",del.dataset.deleteEvent);if(error)throw error;await loadData();toast("Hangout deleted.")}catch(err){toast(err.message)}}
    const day=e.target.closest("[data-day]");if(day){selectedDate=day.dataset.day;renderCalendar()}
    const detailRsvp=e.target.closest("[data-detail-rsvp]");if(detailRsvp){try{const {error}=await db.from("rsvps").upsert({hangout_id:detailRsvp.dataset.eventId,member_id:currentUser.id,status:detailRsvp.dataset.detailRsvp,updated_at:new Date().toISOString()},{onConflict:"hangout_id,member_id"});if(error)throw error;await loadData();await openDetail(detailRsvp.dataset.eventId);toast("Your response was saved.")}catch(err){toast(err.message||"Couldn't save your response.")}}
  });
  document.addEventListener("change",async e=>{
    const rsvp=e.target.closest("select[data-rsvp]");if(!rsvp)return;
    const selectedStatus=rsvp.value;
    rsvp.disabled=true;
    try{const {error}=await db.from("rsvps").upsert({hangout_id:rsvp.dataset.rsvp,member_id:currentUser.id,status:selectedStatus,updated_at:new Date().toISOString()},{onConflict:"hangout_id,member_id"});if(error)throw error;await loadData();toast("RSVP saved.")}
    catch(err){toast(err.message||"Couldn't save RSVP.");await loadData()}
  });
  async function openDetail(id){
    const ev=events.find(x=>x.id===id);if(!ev)return;
    const {data:rsvps,error}=await db.from("rsvps").select("*").eq("hangout_id",id);
    if(error){toast(error.message);return}
    const rows=rsvps||[],mine=rows.find(r=>r.member_id===currentUser.id)?.status||"pending";
    $("event-detail-content").innerHTML='<div class="modal-heading"><div><p class="eyebrow">HANGOUT DETAILS</p><h2>'+esc(ev.title)+'</h2></div><button class="close-btn" data-close-dialog>×</button></div><p class="muted">'+esc(ev.description||"No extra details.")+'</p><div class="event-meta"><span>▦ '+prettyDate(ev.event_date,{month:"long",day:"numeric",year:"numeric"})+'</span><span>◷ '+esc(ev.event_time||"Time TBD")+'</span><span>⌖ '+esc(ev.location||"Location TBD")+'</span></div><h3>Are you coming?</h3><p class="muted">Choose your response for this plan.</p><div class="detail-rsvp-actions"><button class="detail-rsvp '+(mine==="going"?"active":"")+'" data-detail-rsvp="going" data-event-id="'+ev.id+'">Going</button><button class="detail-rsvp '+(mine==="maybe"?"active":"")+'" data-detail-rsvp="maybe" data-event-id="'+ev.id+'">Maybe</button><button class="detail-rsvp '+(mine==="no"?"active":"")+'" data-detail-rsvp="no" data-event-id="'+ev.id+'">Busy</button></div><h3>Squad RSVPs</h3>'+MEMBERS.map(m=>{const s=rows.find(r=>r.member_id===m.id)?.status||"pending";const label=s==="no"?"Busy":s[0].toUpperCase()+s.slice(1);return '<div class="mini-member" style="margin:10px 0"><span class="avatar" style="background:'+m.color+';color:#111">'+m.name[0]+'</span><span><b>'+esc(m.name)+'</b><small>'+label+'</small></span></div>'}).join("")+'<div class="modal-actions"><button class="secondary-btn" data-close-dialog>Close</button></div>';
    $("event-detail-dialog").showModal();
  }
  fillMembers();
  if(!configured){authMessage("Connect Supabase to activate accounts and shared data. Setup guide: README.md.");}
  else {db.auth.getSession().then(async({data})=>{if(data.session){try{const {data:p,error}=await db.from("members").select("id").eq("auth_user_id",data.session.user.id).single();if(error)throw error;currentUser={...member(p.id),authId:data.session.user.id};showApp();await loadData()}catch(e){await db.auth.signOut();authMessage("Your member profile wasn't found. Ask the site admin to check setup.")}}})}
})();