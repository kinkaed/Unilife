export type Event = {id:string; title:string; day:string; start:string; end:string; category:string; status:string; repeat:boolean; repeatUntil?:string; fixed:boolean; notes:string}
export type Task = {id:string; title:string; notes:string; course:string; next:string; due:string; priority:string; status:string; estimate:number; steps:string; assignment:boolean}
export type Log = {id:string; title:string; kind:string; day:string; seconds:number}
export type Topic = {id:string; course:string; title:string; technique:string; done:boolean; weak:boolean}
export const dateKey = (date = new Date()) => date.toISOString().slice(0,10)
export function shift(day:string, offset:number) {
  const date = new Date(day+'T00:00Z')
  date.setUTCDate(date.getUTCDate()+offset)
  return dateKey(date)
}
export const weekday = (day:string) => new Date(day+'T00:00Z').getUTCDay()
export const monday = (day:string) => shift(day,-((weekday(day)+6)%7))
export const minutes = (time:string) => Number(time.slice(0,2))*60+Number(time.slice(3,5))
export const uid = () => crypto.randomUUID()
export const categories = ['Academics','Study','Assignments','Choir','Basketball','Gaming','Personal','Exams and deadlines']
export const timetable = [
 [1,'10:30','12:25','CSM 399'],[1,'15:00','16:55','CSM 387'],
 [2,'10:30','12:25','CSM 357'],[2,'17:00','18:55','CSM 395'],
 [3,'10:30','12:25','All Lecturers'],[3,'17:00','18:55','CSM 393'],
 [4,'13:00','14:55','ACF 255'],[4,'15:00','16:55','SCB-SF20 Group 1'],[4,'17:00','18:55','CSM 353'],
 [5,'13:00','15:00','ACF 255'],
] as const
export function seed():Event[] {
  const anchor = '2020-01-06'
  const entry = (offset:number,start:string,end:string,title:string,category:string,status:string,notes='',fixed=false):Event => ({
    id:uid(), day:shift(anchor,offset-1), title,start,end,category,status,notes,fixed,repeat:true,
  })
  return [
    ...timetable.map(([d,s,e,t])=>entry(d,s,e,t,'Academics','Confirmed',['All Lecturers','SCB-SF20 Group 1'].includes(t)?'Compulsory':'',true)),
    entry(2,'18:30','','Choir rehearsal','Choir','Tentative','Conflicts with CSM 395. Awaiting an alternative time.'),
    entry(3,'18:30','','Choir rehearsal','Choir','Tentative','Conflicts with CSM 393. Awaiting an alternative time.'),
    entry(6,'15:00','','Choir rehearsal','Choir','Confirmed','End time unspecified.'),
    entry(5,'16:00','18:00','Basketball','Basketball','Proposed'),
    entry(7,'13:00','15:00','Basketball','Basketball','Proposed'),
  ]
}
export const onDay = (events:Event[], day:string) => events.filter(e=>e.day===day || (e.repeat && e.day<=day && (!e.repeatUntil || day<=e.repeatUntil) && weekday(e.day)===weekday(day))).sort((a,b)=>a.start.localeCompare(b.start))
export const overlaps = (a:Event,b:Event) => a.start < (b.end || b.start+'~') && b.start < (a.end || a.start+'~')
export const activeTasks = (tasks:Task[]) => tasks.filter(t=>!['Completed','Skipped'].includes(t.status)).sort((a,b)=>['Critical','High','Medium','Low'].indexOf(a.priority)-['Critical','High','Medium','Low'].indexOf(b.priority) || (a.due||'9999').localeCompare(b.due||'9999'))
export const timerLeft = (end:number, now:number) => Math.max(0,Math.ceil((end-now)/1000))

export function recoverySlot(events:Event[], event:Event, today:string, wake:string, sleep:string, buffer=15) {
  const duration=event.end ? minutes(event.end)-minutes(event.start) : 30
  const format=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
  for(let offset=1;offset<=7;offset++){
    const day=shift(today,offset)
    const blocked=onDay(events,day).filter(e=>e.status==='Confirmed')
    for(let start=Math.ceil(minutes(wake)/15)*15;start+duration<=minutes(sleep);start+=15){
      const end=start+duration
      if(blocked.every(e=>end+buffer<=minutes(e.start)||start-buffer>=minutes(e.end||e.start))){
        return {day,start:format(start),end:format(end)}
      }
    }
  }
  return null
}
