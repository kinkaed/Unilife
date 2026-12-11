import {useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {LayoutDashboard,CalendarDays,ListChecks,BookOpen,Timer,Gamepad2,Repeat2,ChartNoAxesColumn,Settings,GraduationCap,WandSparkles} from 'lucide-react'
import type {FormEvent} from 'react'
import {api,cloud,exportBrowserData,hosted,useStored,writeRow} from './storage'
import type {Event,Task,Log,Topic} from './model'
import {activeTasks,categories,dateKey,minutes,monday,onDay,overlaps,recoverySlot,seed,shift,timerLeft,uid} from './model'
import {notify} from './notify'
import {SchedulePlanner} from './SchedulePlanner'
import './style.css'

const navigation = [['Today',LayoutDashboard],['Calendar',CalendarDays],['Plan schedule',WandSparkles],['Tasks',ListChecks],['Study',BookOpen],['Focus',Timer],['Gaming',Gamepad2],['Routines',Repeat2],['Insights',ChartNoAxesColumn],['Settings',Settings]] as const
const statuses=['Not started','In progress','Completed','Skipped','Rescheduled']
const priorities=['Critical','High','Medium','Low']
const preferences={id:'settings',wake:'06:00',sleep:'23:00',theme:'system',reminders:false,transition:15,endWarning:5,review:''}
type Running = {title:string;kind:string;task?:string;total:number;left:number;end:number|null}
const field = (data:FormData,key:string)=>String(data.get(key)||'')
const dateLabel = (day:string) => new Intl.DateTimeFormat('en-GH',{timeZone:'Africa/Accra',weekday:'long',month:'long',day:'numeric'}).format(new Date(day+'T00:00Z'))

function Root(){
 const [user,setUser]=useState<string|null|undefined>(cloud||hosted?undefined:'')
 const [message,setMessage]=useState('')
 useEffect(()=>{
   if(hosted){void api<{id:string|null}>('auth').then(result=>setUser(result.id)).catch(()=>{setUser(null);setMessage('Could not check your session. Try signing in.')});return}
   if(!cloud)return
   const {data}=cloud.auth.onAuthStateChange((_event,session)=>setUser(session?.user.id??null))
   return ()=>data.subscription.unsubscribe()
 },[])
 async function auth(e:FormEvent<HTMLFormElement>){
   e.preventDefault()
   if(!cloud&&!hosted)return
   const form=new FormData(e.currentTarget)
   const credentials={email:field(form,'email'),password:field(form,'password')}
   const create=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='create'
   if(hosted){
     try {setUser((await api<{id:string}>('auth/'+(create?'register':'login'),'POST',credentials)).id);setMessage('')}
     catch(error){setMessage((error as Error).message)}
     return
   }
   if(!cloud)return
   const {error}=await (create?cloud.auth.signUp(credentials):cloud.auth.signInWithPassword(credentials))
   setMessage(error?.message||(create?'Check your email to confirm your account.':''))
 }
 if(user===undefined)return <main>Loading UniLife…</main>
 if(user===null)return <main className="login"><GraduationCap/><h1>UniLife</h1><form onSubmit={auth}><label>Email<input name="email" type="email" required/></label><label>Password<input name="password" type="password" minLength={8} required/></label><div className="actions"><button>Sign in</button><button value="create">Create account</button></div></form><p role="status">{message}</p></main>
 return <App key={user} user={user} logout={()=>setUser(null)}/>
}

function App({user,logout}:{user:string;logout:()=>void}){
 const scope='unilife:'+user+':'
 const [events,setEvents]=useStored<Event[]>(scope+'events',seed)
 const [tasks,setTasks]=useStored<Task[]>(scope+'tasks',()=>[])
 const [logs,setLogs]=useStored<Log[]>(scope+'logs',()=>[])
 const [topics,setTopics]=useStored<Topic[]>(scope+'topics',()=>[])
 const [prefs,setPrefs]=useStored(scope+'preferences',()=>preferences)
 const [running,setRunning]=useStored<Running|null>(scope+'timer',()=>null)
 const [page,go]=useState('Today')
 const [day,setDay]=useState(dateKey())
 const [view,setView]=useState('Week')
 const [filter,setFilter]=useState('Open')
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(Boolean(user))
 const [reload,setReload]=useState(0)
 const [eventDraft,setEventDraft]=useState<Partial<Event>|null>(null)
 const [taskDraft,setTaskDraft]=useState<Partial<Task>|null>(null)
 const [now,setNow]=useState(Date.now())
 const [duration,setDuration]=useState(25)
 const [sessionTitle,setSessionTitle]=useState('')
 const [busy,setBusy]=useState(false)
 const [notice,setNotice]=useState('')
 const today=dateKey(new Date(now))
 const todayEvents=onDay(events,today)
 const clock=new Date(now).toISOString().slice(11,16)
 const current=todayEvents.find(e=>e.status==='Confirmed'&&e.start<=clock&&e.end>clock)
 const next=todayEvents.find(e=>e.status==='Confirmed'&&e.start>clock)
 const open=activeTasks(tasks)
 const week=monday(today)
 const weekly=logs.filter(l=>l.day>=week&&l.day<=today)
 const left=running ? running.end===null ? running.left : timerLeft(running.end,now) : 0
 const freeMinutes=Math.max(0,minutes(prefs.sleep)-minutes(prefs.wake)-Array.from({length:1440},(_,m)=>m).filter(m=>m>=minutes(prefs.wake)&&m<minutes(prefs.sleep)&&todayEvents.some(e=>e.status==='Confirmed'&&e.end&&m>=minutes(e.start)&&m<minutes(e.end))).length)

 useEffect(()=>{const handle=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(handle)},[])
 useEffect(()=>{document.documentElement.dataset.theme=prefs.theme},[prefs.theme])
 useEffect(()=>{
   if((!cloud&&!hosted)||!user)return
   const db=cloud
   let live=true
   async function load(){
     setLoading(true)
     setError('')
     try {
       if(hosted){
         const data=await api<{events:Event[];tasks:Task[];sessions:Log[];topics:Topic[];preferences:typeof preferences[]}>('records')
         if(live){setEvents(data.events);setTasks(data.tasks);setLogs(data.sessions);setTopics(data.topics);setPrefs({...preferences,...data.preferences[0]});setLoading(false)}
         return
       }
       if(!db)return
       const initialized=await db.rpc('initialize_unilife',{initial_events:seed()})
       if(initialized.error)throw initialized.error
       const [a,b,c,d,e]=await Promise.all(['events','tasks','sessions','topics','preferences'].map(table=>db.from(table).select('*')))
       for(const response of [a,b,c,d,e])if(response.error)throw response.error
       if(live){
         setEvents(a.data as Event[]);setTasks(b.data as Task[]);setLogs(c.data as Log[]);setTopics(d.data as Topic[])
         setPrefs({...preferences,...e.data?.[0]});setLoading(false)
       }
     } catch(cause){if(live)setError((cause as Error).message)}
   }
   void load()
   return ()=>{live=false}
 // State setters persist the downloaded snapshot for this account.
 },[user,reload])

 useEffect(()=>{
   if(loading||!prefs.reminders)return
   const signals:{key:string;title:string;body:string;at:number}[]=[]
   for(const date of [today,shift(today,1)]){
     for(const event of onDay(events,date).filter(e=>e.status==='Confirmed')){
       const lead=event.category==='Academics'?30:event.category==='Study'?10:['Choir','Basketball'].includes(event.category)?15:0
       for(const offset of new Set([lead,prefs.transition].filter(Boolean))){
         signals.push({key:event.id+date+offset,title:event.title,body:event.notes||'Get ready for your next activity.',at:Date.parse(date+'T'+event.start+'Z')-offset*60000})
       }
       if(event.end&&prefs.endWarning>0)signals.push({key:event.id+date+'end',title:event.title,body:'This block is nearly over.',at:Date.parse(date+'T'+event.end+'Z')-prefs.endWarning*60000})
     }
   }
   for(const task of open.filter(t=>t.due&&['High','Critical'].includes(t.priority))){
     for(const offset of [3,1,0])signals.push({key:task.id+task.due+offset,title:task.title,body:offset?('Due in '+offset+' day(s).'):'Due today.',at:Date.parse(task.due+'T08:00Z')-offset*86400000})
   }
   for(const signal of signals){
     const key=scope+'alert:'+signal.key
     if(now>=signal.at&&now-signal.at<60000&&!sessionStorage.getItem(key)){
       sessionStorage.setItem(key,'1')
       setNotice(signal.title+' · '+signal.body)
       void notify(signal.title,signal.body).catch(()=>{})
     }
   }
   if(running?.end&&left===0&&!sessionStorage.getItem(scope+'timer:'+running.end)){
     sessionStorage.setItem(scope+'timer:'+running.end,'1')
     setNotice(running.title+' · Session ended.')
     void notify(running.title,'Session ended.').catch(()=>{})
   }
 },[events,left,loading,now,open,prefs,scope,today,running])

 async function change(table:Parameters<typeof writeRow>[0],row:{id:string},apply:()=>void,remove=false){
   setBusy(true);setError('')
   try {await writeRow(table,user,row,remove);apply()}
   catch(cause){setError((cause as Error).message);return false}
   finally {setBusy(false)}
   return true
 }
 function saveEvent(event:Event){
   if(event.repeatUntil&&event.repeatUntil<event.day){setError('Repeat end date must be on or after the start date.');return}
   if(event.end&&event.end<=event.start){setError('End time must be after start time.');return}
   if(event.status==='Confirmed'&&events.some(other=>other.id!==event.id&&other.status==='Confirmed'&&overlaps(event,other)&&(
     onDay([other],event.day).length || (event.repeat&&other.day>=event.day&&onDay([event],other.day).length)
   ))&&!window.confirm('This overlaps another confirmed activity. Save anyway?'))return
   void change('events',event,()=>{setEvents(items=>replace(items,event));setEventDraft(null)})
 }
 function saveTask(task:Task){void change('tasks',task,()=>{setTasks(items=>replace(items,task));setTaskDraft(null)})}
 function start(kind:string,title:string,seconds:number,task?:string){
   if(running){go(running.kind==='Gaming'?'Gaming':'Focus');return}
   setRunning({kind,title,total:seconds,left:seconds,end:Date.now()+seconds*1000,task});setNow(Date.now());go(kind==='Gaming'?'Gaming':'Focus')
 }
 async function finish(completed:boolean){
   if(!running)return
   const session=running
   const log={id:uid(),title:session.title,kind:session.kind,day:today,seconds:session.total-left}
   const saved=await change('sessions',log,()=>{setLogs(items=>replace(items,log));setRunning(null);if(session.kind!=='Break')setNotice('Session saved. Take a short break when you’re ready.')})
   if(saved&&completed&&session.task){
     const task=tasks.find(t=>t.id===session.task)
     if(task)saveTask({...task,status:'Completed'})
   }
 }
 function addEvent(category='Personal'){setEventDraft({day:page==='Calendar'?day:today,category,status:'Confirmed',start:'09:00',end:'10:00'})}
 function eventsList(date:string,items=onDay(events,date)){
   return items.length?<div className="event-list">{items.map(event=><button className="event" key={event.id}
     draggable={view!=='Day'} onDragStart={e=>e.dataTransfer.setData('text/plain',event.id)}
     onClick={()=>setEventDraft(event)}>
     <span className={'dot '+event.category.toLowerCase()}/><span><strong>{event.title}</strong><small>{event.category}{event.status!=='Confirmed'?' · '+event.status:''}</small></span>
     <time>{event.start}{event.end?'–'+event.end:''}</time></button>)}</div>:<p className="muted">No activities scheduled.</p>
 }
 function taskList(items:Task[]){
   return items.length?items.map(task=><div className="task" key={task.id}><div><button className="text-button" onClick={()=>setTaskDraft(task)}>{task.title}</button><small>{[task.priority,task.course,task.due,task.status].filter(Boolean).join(' · ')}</small>{task.next&&<p>{task.next}</p>}</div><div className="actions">{task.status!=='Completed'&&<><button disabled={busy} onClick={()=>start('Focus',task.title,300,task.id)}>Start 5 min</button><button disabled={busy} onClick={()=>start('Focus',task.title,(task.estimate||25)*60,task.id)}>Start focus</button><button disabled={busy} onClick={()=>saveTask({...task,status:'Completed'})}>Complete</button></>}</div></div>):<p className="muted">No tasks in this view.</p>
 }
 function settings(nextPrefs:typeof preferences){void change('preferences',nextPrefs,()=>setPrefs(nextPrefs))}
 const startOfView=view==='Month'?day.slice(0,7)+'-01':view==='Week'?monday(day):day
 const days=view==='Month'?new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).getUTCDate():view==='Day'?1:7

 return <div className="shell"><aside><div className="brand"><GraduationCap/><span>UniLife<small>KNUST · Personal planner</small></span></div><nav aria-label="Main navigation">{navigation.map(([name,Icon])=><button key={name} className={name===page?'selected':''} onClick={()=>go(name)}><Icon size={19}/>{name}</button>)}</nav><small className="zone">Africa/Accra · GMT</small></aside>
 <main><header><div><small>{dateLabel(today)}</small><h1>{page==='Today'?'Your day at a glance':page}</h1></div>{running&&<button onClick={()=>go(running.kind==='Gaming'?'Gaming':'Focus')}>{running.title} · {Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</button>}</header>
 {error&&<div className="alert" role="alert">{error} {loading&&<button onClick={()=>setReload(n=>n+1)}>Retry</button>}</div>}
 {notice&&<div className="alert" role="status">{notice} <button onClick={()=>setNotice('')}>Dismiss</button></div>}
 {loading?<p>Loading your planner…</p>:<>
 {page==='Today'&&<><section className="hero"><small>{current?'HAPPENING NOW':'CURRENT ACTIVITY'}</small><h2>{current?.title||'Open time'}</h2><p>{next?'Next · '+next.title+' at '+next.start+' · in '+(minutes(next.start)-minutes(clock))+' min':'No confirmed activities left today.'}</p>{next?.notes&&<p>{next.notes}</p>}<div className="actions"><button className="primary" onClick={()=>start('Focus','Quick focus',1500)}>Start focus</button><button onClick={()=>setTaskDraft({})}>Add task</button><button onClick={()=>addEvent()}>Add event</button><button onClick={()=>go('Calendar')}>Calendar</button><button onClick={()=>go('Gaming')}>Gaming</button><button onClick={()=>{setFilter('Assignments');go('Tasks')}}>Assignments</button></div></section>
 <div className="grid-two"><section><h2>Today’s priorities</h2>{taskList(open.filter(t=>!t.due||t.due<=today).slice(0,3))}</section><section><h2>Today’s schedule</h2>{eventsList(today)}<p className="muted">{Math.floor(freeMinutes/60)}h {freeMinutes%60}m unbooked between wake-up and bedtime</p></section></div>
 <section><h2>Upcoming deadlines</h2>{taskList(open.filter(t=>t.due).sort((a,b)=>a.due.localeCompare(b.due)).slice(0,3))}</section></>}
 {page==='Plan schedule'&&<SchedulePlanner events={events} today={today} clock={clock}
   wake={prefs.wake} sleep={prefs.sleep} buffer={prefs.transition}
   add={async blocks=>{
     for(const block of blocks)await writeRow('events',user,block)
     setEvents(current=>blocks.reduce(replace,current))
     setDay(blocks[0].day)
     setNotice(blocks.length+' time block(s) added to Calendar.')
     go('Calendar')
   }}/>}
 {page==='Calendar'&&<><div className="toolbar actions"><button className="primary" onClick={()=>addEvent()}>Add event</button><label>Date<input type="date" value={day} onChange={e=>{if(e.target.value)setDay(e.target.value)}}/></label><label>View<select value={view} onChange={e=>setView(e.target.value)}>{['Day','Week','Month','Agenda'].map(v=><option key={v}>{v}</option>)}</select></label><button onClick={()=>setDay(today)}>Today</button></div><div className={'calendar '+(view==='Month'?'month':'')}>{Array.from({length:days},(_,index)=>{
   const date=shift(startOfView,index)
   return <section key={date} onDragOver={e=>e.preventDefault()} onDrop={e=>{
     e.preventDefault();const item=events.find(row=>row.id===e.dataTransfer.getData('text/plain'))
     if(item&&(!item.repeat||window.confirm('Move the entire recurring series to this weekday?')))saveEvent({...item,day:date})
   }}><h2>{dateLabel(date)}</h2>{eventsList(date)}</section>
 })}</div></>}
 {page==='Tasks'&&<section><div className="actions"><button className="primary" onClick={()=>setTaskDraft({assignment:filter==='Assignments'})}>Add task</button><label>Show<select value={filter} onChange={e=>setFilter(e.target.value)}>{['Open','Today','Upcoming','Overdue','Completed','Assignments','All'].map(f=><option key={f}>{f}</option>)}</select></label></div>{taskList(filter==='Completed'?tasks.filter(t=>t.status==='Completed'):filter==='Assignments'?tasks.filter(t=>t.assignment):filter==='All'?tasks:open.filter(t=>filter==='Today'?(!t.due||t.due===today):filter==='Upcoming'?t.due>today:filter==='Overdue'?t.due&&t.due<today:true))}</section>}
 {page==='Study'&&<><section><h2>Lecture topics and revision</h2><form className="actions" onSubmit={e=>{
   e.preventDefault();const form=e.currentTarget;const data=new FormData(form)
   const row={id:uid(),course:field(data,'course').trim(),title:field(data,'title').trim(),technique:field(data,'technique'),done:false,weak:false}
   if(row.course&&row.title)void change('topics',row,()=>{setTopics(items=>replace(items,row));form.reset()})
 }}><label>Course<input name="course" required list="courses"/><datalist id="courses">{[...new Set([...events.filter(e=>e.category==='Academics'&&!e.notes).map(e=>e.title),...topics.map(t=>t.course)])].map(c=><option key={c}>{c}</option>)}</datalist></label><label>Topic<input name="title" required/></label><label>Technique<select name="technique">{['Active recall','Practice questions','Flashcards','Reading','Programming practice','Revision'].map(x=><option key={x}>{x}</option>)}</select></label><button disabled={busy}>Add topic</button><button type="button" onClick={()=>addEvent('Study')}>Schedule practice</button></form>
 {topics.length===0&&<p className="muted">Add a course and a topic to plan your next revision session.</p>}
 {topics.map(topic=><div className="task" key={topic.id}><div><strong>{topic.title}</strong><small>{topic.course} · {topic.technique}{topic.weak?' · Needs review':''}{topic.done?' · Completed':''}</small></div><div className="actions"><button onClick={()=>start('Study',topic.title,1500)}>Study now</button><button onClick={()=>setTaskDraft({title:'Revise '+topic.title,course:topic.course,next:topic.technique})}>Revision task</button>{(['done','weak'] as const).map(key=><button key={key} disabled={busy} aria-pressed={topic[key]} onClick={()=>{const row={...topic,[key]:!topic[key]};void change('topics',row,()=>setTopics(items=>replace(items,row)))}}>{key==='done'?'Completed':'Needs review'}</button>)}</div></div>)}</section></>}
 {['Focus','Gaming'].includes(page)&&<><section className="timer"><h2>{running?.title||(page==='Gaming'?'Gaming timer':'Focus timer')}</h2>{running?<>
 <div className="digits">{Math.floor(left/60)}:{String(left%60).padStart(2,'0')}</div><progress aria-label="Session progress" max={running.total} value={running.total-left}/>
 {running.task&&tasks.find(t=>t.id===running.task)?.next&&<p>{tasks.find(t=>t.id===running.task)?.next}</p>}<p>{left===0?(running.task?'Session ended. Did you complete your task?':'Session ended.'):running.kind==='Break'?'Break in progress':'Break available after this session.'}</p>
 <div className="actions">{left>0&&<button onClick={()=>{const tick=Date.now();setRunning(running.end===null?{...running,end:tick+left*1000}:{...running,left:timerLeft(running.end,tick),end:null});setNow(tick)}}>{running.end===null?'Resume':'Pause'}</button>}
 <button disabled={busy} onClick={()=>void finish(false)}>{left===0?'Save session':'End session'}</button>{running.task&&<button disabled={busy} onClick={()=>void finish(true)}>Complete task and save</button>}</div>
 </>:<><div className="digits">{duration}:00</div><form className="actions" onSubmit={e=>{e.preventDefault();start(page,sessionTitle.trim()||page,duration*60)}}><label>Session name<input value={sessionTitle} onChange={e=>setSessionTitle(e.target.value)}/></label><label>Minutes<input type="number" min="1" max="480" required value={duration} onChange={e=>setDuration(Number(e.target.value))}/></label><button className="primary">Start session</button></form><div className="actions">{[5,25,30,45,60].map(n=><button key={n} onClick={()=>setDuration(n)}>{n} min</button>)}{page==='Focus'&&<button onClick={()=>start('Break','Short break',300)}>Take a break</button>}</div></>}</section>
 {page==='Gaming'&&<section><h2>Gaming this week</h2><p>{Math.round(weekly.filter(l=>l.kind==='Gaming').reduce((s,l)=>s+l.seconds,0)/60)} minutes played</p>{open.some(t=>t.assignment&&['Critical','High'].includes(t.priority)&&t.due&&t.due<=shift(today,1))&&<p>An important assignment is due soon. Consider a shorter session or moving your gaming block.</p>}<button onClick={()=>addEvent('Gaming')}>Plan a gaming block</button>{eventsList(today,events.filter(e=>e.category==='Gaming'))}</section>}
 <section><h2>Session history</h2>{logs.filter(l=>page==='Gaming'?l.kind==='Gaming':l.kind!=='Gaming').slice().reverse().slice(0,15).map(l=><p key={l.id}>{l.day} · {l.title} · {Math.floor(l.seconds/60)}m {l.seconds%60}s</p>)}</section></>}
 {page==='Routines'&&<><section><h2>Daily rhythm</h2><form className="actions" onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);settings({...prefs,wake:field(d,'wake'),sleep:field(d,'sleep')})}}><label>Wake up<input name="wake" type="time" defaultValue={prefs.wake} required/></label><label>Bedtime<input name="sleep" type="time" defaultValue={prefs.sleep} required/></label><button disabled={busy}>Save routine</button></form><p>Use recurring blocks for meals, exercise, preparation and downtime.</p><div className="actions"><button onClick={()=>addEvent()}>Add routine block</button><button onClick={()=>addEvent('Study')}>Plan study or catch-up</button></div></section><section><h2>Weekly commitments</h2>{eventsList(today,events.filter(e=>e.repeat&&e.category!=='Academics'))}</section><section><h2>Daily reset</h2><p>{prefs.review===today?'You reviewed today’s plan.':'Review what needs your attention and move anything you want to pick up later.'}</p><button disabled={busy} onClick={()=>settings({...prefs,review:today})}>Mark reviewed</button><button onClick={()=>go('Tasks')}>Review tasks</button></section></>}
 {page==='Insights'&&<section><h2>Week of {dateLabel(week)}</h2><div className="metrics">{Object.entries({
   'Study minutes':Math.round(weekly.filter(l=>['Focus','Study'].includes(l.kind)).reduce((s,l)=>s+l.seconds,0)/60),
   'Gaming minutes':Math.round(weekly.filter(l=>l.kind==='Gaming').reduce((s,l)=>s+l.seconds,0)/60),
   'Days with focus':new Set(weekly.filter(l=>['Focus','Study'].includes(l.kind)).map(l=>l.day)).size,
   'Completed tasks in planner':tasks.filter(t=>t.status==='Completed').length,
   'Missed blocks in planner':events.filter(e=>e.status==='Missed').length,
   'Academic blocks this week':Array.from({length:7},(_,i)=>onDay(events,shift(week,i)).filter(e=>e.category==='Academics').length).reduce((a,b)=>a+b,0),
 }).map(([label,value])=><div key={label}><strong>{value}</strong><small>{label}</small></div>)}</div><h2>Deadlines and review</h2>{taskList(open.filter(t=>t.due&&t.due<=shift(today,7)).slice(0,5))}{topics.filter(t=>t.weak).map(t=><p key={t.id}>{t.course} · {t.title}</p>)}</section>}
 {page==='Settings'&&<section><h2>Preferences</h2><label>Theme<select disabled={busy} value={prefs.theme} onChange={e=>settings({...prefs,theme:e.target.value})}>{['system','dark','light'].map(t=><option key={t}>{t}</option>)}</select></label>
 <form className="actions" onSubmit={async e=>{e.preventDefault();const d=new FormData(e.currentTarget);const reminders=d.has('reminders');if(reminders&&'Notification' in window){try{const p=await Notification.requestPermission();if(p!=='granted')setNotice('Browser permission was declined. Reminders will appear in UniLife.')}catch{setNotice('Browser notifications are unavailable.')}}settings({...prefs,reminders,transition:Number(d.get('transition')),endWarning:Number(d.get('endWarning'))})}}>
 <label><input name="reminders" type="checkbox" defaultChecked={prefs.reminders}/> Activity reminders</label><label>Transition lead (min)<input name="transition" type="number" min="0" max="120" defaultValue={prefs.transition} required/></label><label>End warning (min)<input name="endWarning" type="number" min="0" max="120" defaultValue={prefs.endWarning} required/></label><button disabled={busy}>Save reminders</button></form>
 <p>{user?(hosted?'Neon account connected':'Supabase account connected'):'Local mode · data stays in this browser'}</p>{user&&<button onClick={()=>{if(hosted)void api('auth/logout','POST').then(logout).catch(error=>setError(error.message));else void cloud?.auth.signOut().then(({error})=>{if(error)setError(error.message)})}}>Sign out</button>}<button onClick={()=>exportBrowserData(scope)}>Download planner backup</button>{hosted&&<label>Import planner backup<input type="file" accept=".json,application/json" onChange={async e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(!file)return;try{await api('records/import','POST',JSON.parse(await file.text()));setReload(n=>n+1);setNotice('Backup imported. Existing records were kept.')}catch(error){setError((error as Error).message)}}}/></label>}</section>}
 </>}
 {eventDraft&&<div className="overlay"><section key={(eventDraft.id||"new")+eventDraft.day+eventDraft.start} role="dialog" aria-modal="true" aria-label="Calendar activity"><h2>{eventDraft.id?'Edit activity':'Add activity'}</h2><form onSubmit={e=>{
   e.preventDefault();const d=new FormData(e.currentTarget);const title=field(d,'title').trim();if(!title)return
   saveEvent({id:eventDraft.id||uid(),title,day:field(d,'day'),start:field(d,'start'),end:field(d,'end'),notes:field(d,'notes'),category:field(d,'category'),status:field(d,'status'),repeat:d.has('repeat'),repeatUntil:d.has('repeat')?field(d,'repeatUntil'):undefined,fixed:false})
 }}>
 <label>Title<input name="title" required defaultValue={eventDraft.title}/></label><div className="actions"><label>Date<input name="day" type="date" required defaultValue={eventDraft.day}/></label><label>Start<input name="start" type="time" required defaultValue={eventDraft.start}/></label><label>End<input name="end" type="time" defaultValue={eventDraft.end}/></label></div>
 <div className="actions"><label>Category<select name="category" defaultValue={eventDraft.category}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Status<select name="status" defaultValue={eventDraft.status}>{['Confirmed','Tentative','Proposed','Attended','Missed','Skipped'].map(s=><option key={s}>{s}</option>)}</select></label></div>
 <label>Notes and preparation<textarea name="notes" defaultValue={eventDraft.notes}/></label><label><input name="repeat" type="checkbox" defaultChecked={eventDraft.repeat}/> Repeat weekly</label><label>Repeat through (optional)<input name="repeatUntil" type="date" defaultValue={eventDraft.repeatUntil}/></label><small>Weekly repeats continue indefinitely if you leave this blank.</small>
 {eventDraft.id&&['Missed','Skipped'].includes(eventDraft.status||'')&&<button type="button" onClick={()=>{
   const slot=recoverySlot(events,eventDraft as Event,today,prefs.wake,prefs.sleep,prefs.transition)
   if(!slot){setError('No open slot fits in the next seven days.');return}
   setEventDraft({...eventDraft,...slot,id:undefined,repeat:false,status:'Confirmed'})
 }}>Suggest a recovery slot</button>}
 {eventDraft.repeat&&<small>Changes to this activity apply to its weekly series.</small>}
 {error&&<p role="alert">{error}</p>}<div className="actions"><button className="primary" disabled={busy}>Save</button><button type="button" onClick={()=>setEventDraft(null)}>Cancel</button>{eventDraft.id&&<button type="button" disabled={busy} onClick={()=>{const id=eventDraft.id;if(id&&window.confirm('Delete this activity?'))void change('events',{id},()=>{setEvents(rows=>rows.filter(r=>r.id!==id));setEventDraft(null)},true)}}>Delete</button>}</div></form></section></div>}
 {taskDraft&&<div className="overlay"><section role="dialog" aria-modal="true" aria-label="Task details"><h2>{taskDraft.id?'Edit task':'Add task'}</h2><form onSubmit={e=>{
   e.preventDefault();const d=new FormData(e.currentTarget);const title=field(d,'title').trim();if(!title)return
   saveTask({id:taskDraft.id||uid(),title,notes:field(d,'notes'),course:field(d,'course'),next:field(d,'next'),due:field(d,'due'),priority:field(d,'priority'),status:field(d,'status'),estimate:Number(field(d,'estimate')),steps:field(d,'steps'),assignment:d.has('assignment')})
 }}>
 <label>Title<input required name="title" defaultValue={taskDraft.title}/></label><label>Next action<input name="next" defaultValue={taskDraft.next}/></label><label>Course or category<input name="course" defaultValue={taskDraft.course}/></label><div className="actions"><label>Due date<input type="date" name="due" defaultValue={taskDraft.due}/></label><label>Estimated minutes<input type="number" min="0" name="estimate" defaultValue={taskDraft.estimate??0}/></label></div><div className="actions"><label>Priority<select name="priority" defaultValue={taskDraft.priority||'Medium'}>{priorities.map(p=><option key={p}>{p}</option>)}</select></label><label>Status<select name="status" defaultValue={taskDraft.status}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label></div>
 <label>Description<textarea name="notes" defaultValue={taskDraft.notes}/></label><label>Subtasks, one per line<textarea name="steps" defaultValue={taskDraft.steps}/></label><label><input name="assignment" type="checkbox" defaultChecked={taskDraft.assignment}/> Assignment</label>{error&&<p role="alert">{error}</p>}
 <div className="actions"><button className="primary" disabled={busy}>Save task</button><button type="button" onClick={()=>setTaskDraft(null)}>Cancel</button>{taskDraft.id&&<button type="button" disabled={busy} onClick={()=>{const id=taskDraft.id;if(id&&window.confirm('Delete this task?'))void change('tasks',{id},()=>{setTasks(rows=>rows.filter(r=>r.id!==id));setTaskDraft(null)},true)}}>Delete</button>}</div></form></section></div>}
 </main></div>
}
function replace<T extends {id:string}>(items:T[],row:T){return items.some(item=>item.id===row.id)?items.map(item=>item.id===row.id?row:item):[...items,row]}

if(import.meta.env.PROD&&'serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js').catch(console.error)
createRoot(document.getElementById('root')!).render(<Root/>)
