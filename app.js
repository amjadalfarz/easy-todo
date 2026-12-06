const $ = id => document.getElementById(id);
const STORAGE_KEY = "easyTodo.tasks.v1";
const todayISO = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const parseDate = s => { const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); };
const fmtDate = s => parseDate(s).toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"});
const fmtTime = s => { const [h,m]=s.split(":").map(Number); return new Date(2000,0,1,h,m).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"}); };
let tasks = JSON.parse(localStorage.getItem(STORAGE_KEY)||"[]");
let selectedDate = todayISO(), activeTab="today", editingId=null;
let sortMode = localStorage.getItem("easyTodo.sortMode.v1") || "time";

// Cloud sync configuration. Credentials are supplied in cloud-config.js.
const cloudConfig = window.EASYTODO_SUPABASE_CONFIG || {};
const cloudConfigured = !!(window.supabase && cloudConfig.url && cloudConfig.anonKey &&
  !cloudConfig.url.includes("PASTE_") && !cloudConfig.anonKey.includes("PASTE_"));
const supabaseClient = cloudConfigured ? window.supabase.createClient(cloudConfig.url, cloudConfig.anonKey) : null;
let cloudUser = null, cloudBusy = false, cloudTimer = null;
const weekdayNames=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
function save(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(tasks));
  scheduleCloudPush();
}
function setCloudStatus(message){const el=$("cloudStatus");if(el)el.textContent=message;}
function updateAuthUI(){
  const signedIn=!!cloudUser;
  $("accountForm").hidden=signedIn;
  $("signedInPanel").hidden=!signedIn;
  $("signedInEmail").textContent=signedIn ? (cloudUser.email || "Signed in") : "";
  $("signOutBtn").hidden=!signedIn;
}
function scheduleCloudPush(){
  if(!cloudUser || !supabaseClient)return;
  clearTimeout(cloudTimer);
  cloudTimer=setTimeout(pushCloudTasks,700);
}
async function pushCloudTasks(){
  if(!cloudUser || !supabaseClient || cloudBusy)return;
  cloudBusy=true;setCloudStatus("Syncing your tasks…");
  try{
    const {error}=await supabaseClient.from("easy_todo_data").upsert({
      user_id:cloudUser.id,tasks:tasks,updated_at:new Date().toISOString()
    },{onConflict:"user_id"});
    if(error)throw error;
    setCloudStatus("☁ Synced. Your tasks are backed up.");
  }catch(err){
    console.error("Easy Todo cloud sync failed:",err);
    setCloudStatus("Sync failed: "+(err.message||"Please try again."));
  }finally{cloudBusy=false;}
}
function mergeTaskLists(cloudTasks,localTasks){
  const merged=new Map();
  (Array.isArray(cloudTasks)?cloudTasks:[]).forEach(t=>{if(t&&t.id)merged.set(t.id,t);});
  (Array.isArray(localTasks)?localTasks:[]).forEach(t=>{if(t&&t.id)merged.set(t.id,t);});
  return [...merged.values()];
}
async function connectCloudUser(user){
  cloudUser=user;
  $("accountEmail").value=user.email||"";
  updateAuthUI();
  setCloudStatus("Signed in as "+(user.email||"your account")+". Checking cloud backup…");
  try{
    const {data,error}=await supabaseClient.from("easy_todo_data").select("tasks").eq("user_id",user.id).maybeSingle();
    if(error)throw error;
    if(data && Array.isArray(data.tasks)){
      tasks=mergeTaskLists(data.tasks,tasks);
      localStorage.setItem(STORAGE_KEY,JSON.stringify(tasks));
      await pushCloudTasks();
      setCloudStatus("☁ Sync complete. Local and cloud tasks have been combined.");
    }else{
      await pushCloudTasks();
      setCloudStatus("☁ First backup complete. Your existing tasks are now in the cloud.");
    }
    render();
  }catch(err){
    console.error("Easy Todo cloud load failed:",err);
    setCloudStatus("Cloud connection error: "+(err.message||"Check your Supabase setup."));
  }
}
async function signIn(){
  if(!supabaseClient){setCloudStatus("Cloud sync isn't configured yet. Follow the Supabase setup guide and add your project URL and anon key to cloud-config.js.");return;}
  const email=$("accountEmail").value.trim(),password=$("accountPassword").value;
  if(!email||!password)return;
  setCloudStatus("Signing in…");
  const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
  if(error){setCloudStatus(error.message);return;}
  await connectCloudUser(data.user);
}
async function signUp(){
  if(!supabaseClient){setCloudStatus("Cloud sync isn't configured yet. Follow the Supabase setup guide and add your project URL and anon key to cloud-config.js.");return;}
  const email=$("accountEmail").value.trim(),password=$("accountPassword").value;
  if(!email||!password)return;
  setCloudStatus("Creating your account…");
  const {data,error}=await supabaseClient.auth.signUp({email,password});
  if(error){setCloudStatus(error.message);return;}
  if(data.session && data.user){await connectCloudUser(data.user);}
  else{setCloudStatus("Account created. Check your email to confirm it, then sign in here.");}
}
async function pullCloudTasks(){
  if(!supabaseClient || !cloudUser || cloudBusy)return;
  try{
    const {data,error}=await supabaseClient.from("easy_todo_data").select("tasks").eq("user_id",cloudUser.id).maybeSingle();
    if(error)throw error;
    if(data && Array.isArray(data.tasks)){
      tasks=data.tasks;
      localStorage.setItem(STORAGE_KEY,JSON.stringify(tasks));
      render();
      setCloudStatus("☁ Up to date. Cloud backup is connected.");
    }
  }catch(err){
    console.error("Easy Todo cloud refresh failed:",err);
    setCloudStatus("Couldn't refresh cloud data: "+(err.message||"Try again."));
  }
}
async function manualCloudSync(){
  if(!supabaseClient){setCloudStatus("Cloud sync isn't configured yet. Follow the Supabase setup guide first.");return;}
  if(!cloudUser){setCloudStatus("Please sign in first.");return;}
  await pushCloudTasks();
}
async function initCloud(){
  if(!supabaseClient){setCloudStatus("Not configured yet. Follow SUPABASE_SETUP.txt to enable cloud backup.");return;}
  const {data}=await supabaseClient.auth.getSession();
  if(data.session?.user)await connectCloudUser(data.session.user);
  supabaseClient.auth.onAuthStateChange((event,session)=>{
    if(event==="SIGNED_OUT"){cloudUser=null;updateAuthUI();setCloudStatus("Signed out. Your local tasks remain on this device.");}
    else if(session?.user && (!cloudUser || cloudUser.id!==session.user.id)){setTimeout(()=>connectCloudUser(session.user),0);}
  });
}

function id(){return crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random();}
function occurs(task,dateStr){
  const date=parseDate(dateStr), start=parseDate(task.date), diff=Math.round((date-start)/86400000);
  if(diff<0)return false;
  if(task.repeat==="none")return diff===0;
  if(task.repeat==="daily")return true;
  if(task.repeat==="interval")return diff%Math.max(2,Number(task.interval)||2)===0;
  if(task.repeat==="weekly")return diff%7===0 || (task.weekdays||[]).includes(date.getDay());
  return false;
}
function occurrenceKey(task,date){return `${task.id}@${date}`;}
function isDone(task,date){return !!task.completed?.[date];}
function tasksFor(date){
  const list=tasks.filter(t=>occurs(t,date));
  const originalIndex=t=>tasks.indexOf(t);
  list.sort((a,b)=>{
    if(sortMode==="time-desc") return b.time.localeCompare(a.time) || originalIndex(a)-originalIndex(b);
    if(sortMode==="az") return a.title.localeCompare(b.title,undefined,{sensitivity:"base"});
    if(sortMode==="za") return b.title.localeCompare(a.title,undefined,{sensitivity:"base"});
    if(sortMode==="recent") return (b.createdAt||originalIndex(b))-(a.createdAt||originalIndex(a));
    if(sortMode==="custom") return (a.order??originalIndex(a))-(b.order??originalIndex(b));
    return a.time.localeCompare(b.time) || originalIndex(a)-originalIndex(b);
  });
  return list;
}
function render(){
  $("weekdayLabel").textContent=selectedDate===todayISO()?"YOUR DAY":"SELECTED DAY";
  $("dateHeading").textContent=selectedDate===todayISO()?"Today":fmtDate(selectedDate).split(",").slice(1).join(",").trim();
  $("dateChipText").textContent=selectedDate===todayISO()?"Today":parseDate(selectedDate).toLocaleDateString(undefined,{month:"short",day:"numeric"});
  $("datePicker").value=selectedDate;
  const list=$("taskList");list.innerHTML="";
  const todays=tasksFor(selectedDate), visible=activeTab==="routines"?tasks.filter(t=>t.repeat!=="none").sort((a,b)=>{
    if(sortMode==="az") return a.title.localeCompare(b.title,undefined,{sensitivity:"base"});
    if(sortMode==="za") return b.title.localeCompare(a.title,undefined,{sensitivity:"base"});
    if(sortMode==="recent") return (b.createdAt||tasks.indexOf(b))-(a.createdAt||tasks.indexOf(a));
    if(sortMode==="time-desc") return b.time.localeCompare(a.time);
    if(sortMode==="custom") return (a.order??tasks.indexOf(a))-(b.order??tasks.indexOf(b));
    return a.time.localeCompare(b.time);
  }):todays;
  $("taskHeading").textContent=activeTab==="history"?"Completion history":activeTab==="routines"?"Your routines":"Your tasks";
  $("taskSub").textContent=activeTab==="history"?"Review what you've completed.":activeTab==="routines"?"Tasks that repeat automatically.":"Small steps make big days.";
  if(activeTab==="history"){renderHistory();return;}
  const items=visible;
  $("emptyState").hidden=items.length>0;
  $("taskList").hidden=items.length===0;
  items.forEach(t=>list.appendChild(makeCard(t,selectedDate)));
  if(activeTab==="today"){
    const done=todays.filter(t=>isDone(t,selectedDate)).length,total=todays.length,pct=total?done/total*100:0;
    $("progressNumber").textContent=`${done}/${total}`;
    $("progressSub").textContent=total?(done===total?"Everything done. Brilliant work!":`${total-done} task${total-done===1?"":"s"} left to go.`):"A fresh start. You've got this.";
    $("progressFill").style.width=pct+"%";
  }else{$("progressNumber").textContent="";$("progressSub").textContent="";}
  $("addBtn").hidden=activeTab==="history";
}
function makeCard(t,date){
  const card=document.createElement("article");card.className="task-card"+(isDone(t,date)?" done":"");
  const row=document.createElement("div");row.className="task-row";
  const check=document.createElement("input");check.type="checkbox";check.className="task-check";check.checked=isDone(t,date);check.setAttribute("aria-label","Mark as published");
  check.addEventListener("change",()=>{t.completed=t.completed||{};if(check.checked)t.completed[date]=true;else delete t.completed[date];save();render();});
  const main=document.createElement("div");main.className="task-main";
  const title=document.createElement("div");title.className="task-title";title.textContent=t.title;
  const time=document.createElement("div");time.className="task-time";time.textContent=fmtTime(t.time)+(t.repeat!=="none"?"  ·  Repeats":"");
  main.append(title,time);row.append(check,main);
  if(isDone(t,date)){const status=document.createElement("span");status.className="task-status";status.textContent="Published";row.append(status);}
  const actions=document.createElement("div");actions.className="task-actions";
  const edit=document.createElement("button");edit.className="mini-btn";edit.textContent="Edit";edit.onclick=()=>openModal(t);
  const del=document.createElement("button");del.className="mini-btn";del.textContent="×";del.title="Delete task";del.onclick=()=>{if(confirm("Delete this task and its future repeats?")){tasks=tasks.filter(x=>x.id!==t.id);save();render();toast("Task deleted");}};
  actions.append(edit,del);row.append(actions);card.append(row);return card;
}
function renderHistory(){
  const list=$("taskList");list.innerHTML="";let found=0;
  const dates=[...new Set(tasks.flatMap(t=>Object.keys(t.completed||{})))].sort().reverse();
  dates.forEach(d=>{const done=tasks.filter(t=>t.completed?.[d]);if(!done.length)return;found++;
    const heading=document.createElement("div");heading.className="history-date";heading.textContent=fmtDate(d);list.append(heading);
    done.forEach(t=>list.append(makeCard(t,d)));
  });
  $("emptyState").hidden=found>0;$("taskList").hidden=found===0;
  if(!found){$("emptyState").querySelector("h3").textContent="No completed tasks yet";$("emptyState").querySelector("p").textContent="Your published tasks will appear here.";$("emptyAddBtn").hidden=true;}
  else $("emptyAddBtn").hidden=false;
}
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2200);}
function openModal(task=null){
  editingId=task?.id||null;$("modalTitle").textContent=task?"Edit task":"Add a task";$("taskTitle").value=task?.title||"";$("taskDate").value=task?.date||selectedDate;$("taskTime").value=task?.time||"17:00";$("repeatType").value=task?.repeat||"none";$("repeatInterval").value=task?.interval||2;$("reminderEnabled").checked=task?.reminder!==false;
  document.querySelectorAll(".day-pill").forEach(b=>b.classList.toggle("selected",(task?.weekdays||[]).includes(Number(b.dataset.day))));
  toggleRepeat();$("modalBackdrop").hidden=false;$("taskTitle").focus();
}
function closeModal(){$("modalBackdrop").hidden=true;editingId=null;}
function toggleRepeat(){const r=$("repeatType").value;$("intervalWrap").hidden=r!=="interval";$("weekdaysWrap").hidden=r!=="weekly";}
function initWeekdays(){weekdayNames.forEach((n,i)=>{const b=document.createElement("button");b.type="button";b.className="day-pill";b.textContent=n;b.dataset.day=i;b.onclick=()=>b.classList.toggle("selected");$("weekdayPicker").append(b);});}
$("taskForm").addEventListener("submit",e=>{
  e.preventDefault();const title=$("taskTitle").value.trim();if(!title)return;
  const repeat=$("repeatType").value, weekdays=[...document.querySelectorAll(".day-pill.selected")].map(b=>Number(b.dataset.day));
  if(repeat==="weekly"&&!weekdays.length){toast("Choose at least one day");return;}
  const data={title,date:$("taskDate").value,time:$("taskTime").value,repeat,interval:Number($("repeatInterval").value)||2,weekdays,reminder:$("reminderEnabled").checked};
  if(editingId){const t=tasks.find(x=>x.id===editingId);Object.assign(t,data);}else tasks.push({id:id(),...data,createdAt:Date.now(),order:tasks.length,completed:{}});
  save();closeModal();render();toast(editingId?"Task updated":"Task added");
});
$("repeatType").addEventListener("change",toggleRepeat);
$("addBtn").onclick=$("emptyAddBtn").onclick=()=>openModal();
$("closeModal").onclick=$("cancelBtn").onclick=closeModal;
$("modalBackdrop").addEventListener("click",e=>{if(e.target===$("modalBackdrop"))closeModal();});
$("dateButton").onclick=()=>$("datePicker").showPicker?.();
$("datePicker").addEventListener("change",e=>{selectedDate=e.target.value||todayISO();activeTab="today";setNav();render();});
$("sortSelect").value=sortMode;
$("sortSelect").addEventListener("change",e=>{sortMode=e.target.value;localStorage.setItem("easyTodo.sortMode.v1",sortMode);render();toast("List sorted");});
function setNav(){document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.tab===activeTab));}
document.querySelectorAll(".nav-item").forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;selectedDate=todayISO();setNav();render();});
$("notifyBtn").onclick=async()=>{
  if(!("Notification" in window)){toast("Notifications aren't supported in this browser");return;}
  const permission=await Notification.requestPermission();
  toast(permission==="granted"?"Reminders permission enabled":"Notifications not enabled");
};
function reminderCheck(){
  if(!("Notification" in window)||Notification.permission!=="granted")return;
  const now=new Date(),date=todayISO(),time=`${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
  tasksFor(date).filter(t=>t.reminder&&!isDone(t,date)&&t.time===time).forEach(t=>{
    const key=`easyTodo.reminded.${occurrenceKey(t,date)}`;if(sessionStorage.getItem(key))return;
    new Notification("Easy Todo reminder",{body:`Time for: ${t.title}`});sessionStorage.setItem(key,"1");
  });
}
$("accountBtn").onclick=()=>{$("accountBackdrop").hidden=false;updateAuthUI();if(!cloudConfigured)setCloudStatus("Not configured yet. Follow SUPABASE_SETUP.txt to enable cloud backup.");else if(cloudUser)setCloudStatus("Signed in as "+(cloudUser.email||"your account")+".");};
$("closeAccount").onclick=()=>$("accountBackdrop").hidden=true;
$("accountBackdrop").addEventListener("click",e=>{if(e.target===$("accountBackdrop"))$("accountBackdrop").hidden=true;});
$("accountForm").addEventListener("submit",e=>{e.preventDefault();signIn();});
$("signUpBtn").onclick=signUp;
$("syncNowBtn").onclick=manualCloudSync;
$("signOutBtn").onclick=async()=>{if(supabaseClient)await supabaseClient.auth.signOut();};
$("exportBackupBtn").onclick=()=>{
  const blob=new Blob([JSON.stringify(tasks,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="easy-todo-backup.json";a.click();URL.revokeObjectURL(url);
  setCloudStatus("Backup downloaded. Keep this file somewhere safe.");
};
$("importBackupBtn").onclick=()=>$("backupFileInput").click();
$("backupFileInput").addEventListener("change",async e=>{
  const file=e.target.files?.[0];if(!file)return;
  try{
    const imported=JSON.parse(await file.text());
    if(!Array.isArray(imported)||imported.some(t=>!t||typeof t!=="object"||!t.id||!t.title||!t.date||!t.time)){
      throw new Error("This file doesn't look like an Easy Todo backup.");
    }
    tasks=mergeTaskLists(tasks,imported);
    localStorage.setItem(STORAGE_KEY,JSON.stringify(tasks));
    render();scheduleCloudPush();
    setCloudStatus("Backup imported. "+imported.length+" task records added or updated. Sign in or sync to back them up.");
  }catch(err){setCloudStatus(err.message||"Could not import this backup.");}
  e.target.value="";
});
initWeekdays();render();updateAuthUI();initCloud();setInterval(reminderCheck,30000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)pullCloudTasks();});
window.addEventListener("focus",pullCloudTasks);
setInterval(pullCloudTasks,60000);
if("serviceWorker" in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(()=>{});
