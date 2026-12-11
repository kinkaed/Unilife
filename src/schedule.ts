import {minutes,onDay,shift} from './model.ts'
import type {Event} from './model.ts'

export type ScheduleItem = {
  title:string
  duration:number
  priority:number
  due:string
  category:string
}
export type ScheduledBlock = ScheduleItem & {day:string; start:string; end:string}
const format = (value:number) =>
  String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0')

export function planSchedule(items:ScheduleItem[], events:Event[], options:{
  firstDay:string; days:number; wake:string; sleep:string; today:string; clock:string; buffer:number
}){
  const blocks:ScheduledBlock[]=[]
  const unscheduled:ScheduleItem[]=[]
  const ranked=[...items].sort((a,b)=>a.priority-b.priority||(a.due||'9999').localeCompare(b.due||'9999'))
  const days=Array.from({length:options.days},(_,offset)=>{
    const day=shift(options.firstDay,offset)
    const occupied=onDay(events,day)
      .filter(event=>!['Missed','Skipped'].includes(event.status))
      .map(event=>({start:minutes(event.start),end:event.end?minutes(event.end):minutes(event.start)+60}))
    return {day,occupied}
  })
  for(const item of ranked){
    let block:ScheduledBlock|undefined
    for(const {day,occupied} of days){
      if(day<options.today||(item.due&&day>item.due))continue
      const earliest=Math.max(minutes(options.wake),day===options.today?minutes(options.clock)+1:0)
      for(let start=Math.ceil(earliest/5)*5;start+item.duration<=minutes(options.sleep);start+=5){
        const end=start+item.duration
        if(occupied.some(span=>start<span.end+options.buffer&&end+options.buffer>span.start))continue
        block={...item,day,start:format(start),end:format(end)}
        occupied.push({start,end})
        break
      }
      if(block)break
    }
    if(block)blocks.push(block)
    else unscheduled.push(item)
  }
  return {blocks:blocks.sort((a,b)=>(a.day+a.start).localeCompare(b.day+b.start)),unscheduled}
}
