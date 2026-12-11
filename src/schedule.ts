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

const durationPatterns: [RegExp, number][] = [
  [/\b(?:full|mock|practice)\s+(?:exam|test|paper)\b|\bpast (?:paper|questions)\b/i,90],
  [/\b(?:assignment|essay|project|report|problem set)\b/i,90],
  [/\b(?:basketball|football|workout|gym|rehearsal|practice choir|play (?:a game|games)|gaming)\b/i,60],
  [/\b(?:revise|revision|review|study|read|lecture notes|practice)\b/i,45],
  [/\b(?:email|text|call|reply|submit|upload|pay|confirm|book)\b/i,15],
]

export function estimateScheduleItem(line:string):ScheduleItem {
  const explicit=/^(.+?)\s*(?:[-–]\s*|\(\s*|\bfor\s+)(\d+(?:\.\d+)?)\s*(min(?:ute)?s?|h(?:ours?|rs?)?)\)?$/i.exec(line)
  const explicitMinutes=explicit?Math.round(Number(explicit[2])*(explicit[3].toLowerCase().startsWith('h')?60:1)):0
  const hasDuration=explicitMinutes>=5&&explicitMinutes<=720
  const title=hasDuration&&explicit?explicit[1].trim():line
  const quantity=/\b(\d{1,4})\s*(pages?|questions?|problems?)\b/i.exec(title)
  const base=quantity ? Math.ceil(Number(quantity[1])*(quantity[2].toLowerCase().startsWith('page')?3:5)/5)*5 :
    /^\s*(?:submit|upload|send|email)\b/i.test(title)?15 :
    (durationPatterns.find(([pattern])=>pattern.test(title))?.[1]??45)
  const duration=hasDuration?explicitMinutes:Math.max(10,Math.min(240,base))
  return {title,duration,priority:2,due:'',category:'Study'}
}
