import {useState} from 'react'
import type {FormEvent} from 'react'
import {categories,uid} from './model'
import type {Event} from './model'
import {planSchedule} from './schedule'
import type {ScheduleItem} from './schedule'

type Props = {
  events:Event[]; today:string; clock:string; wake:string; sleep:string; buffer:number
  add:(events:Event[])=>Promise<void>
}
function initial(line:string):ScheduleItem {
  const match=/^(.+?)\s*[-–(]\s*(\d{1,3})\s*min(?:utes?)?\)?$/i.exec(line)
  const duration=Number(match?.[2])
  const hasDuration=duration>=5&&duration<=720
  return {title:hasDuration?match![1].trim():line,duration:hasDuration?duration:30,priority:2,due:'',category:'Study'}
}
export function SchedulePlanner({events,today,clock,wake,sleep,buffer,add}:Props){
  const [input,setInput]=useState('')
  const [items,setItems]=useState<ScheduleItem[]>([])
  const [top,setTop]=useState('')
  const [preview,setPreview]=useState<Event[]|null>(null)
  const [unscheduled,setUnscheduled]=useState<ScheduleItem[]>([])
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const update=(index:number,value:Partial<ScheduleItem>)=>{
    setItems(current=>current.map((item,i)=>i===index?{...item,...value}:item))
    setPreview(null)
  }
  function intake(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const titles=input.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
    if(!titles.length||titles.length>40){setMessage('Enter 1 to 40 items, one per line.');return}
    setItems(titles.map(initial));setTop('');setPreview(null);setMessage('')
  }
  function propose(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const data=new FormData(event.currentTarget)
    generate(items,String(data.get('firstDay')),Number(data.get('days')))
  }
  function generate(entries:ScheduleItem[],firstDay=today,days=7){
    const result=planSchedule(entries,events,{firstDay,days,today,clock,wake,sleep,buffer})
    setPreview(result.blocks.map(block=>({
      id:uid(),title:block.title,day:block.day,start:block.start,end:block.end,
      category:block.category,status:'Confirmed',notes:'',repeat:false,fixed:false,
    })))
    setUnscheduled(result.unscheduled);setMessage('')
  }
  async function approve(){
    if(!preview?.length)return
    setBusy(true)
    try {
      await add(preview)
      setMessage(preview.length+' time block(s) added to Calendar.')
      setPreview(null)
    } catch(error){setMessage(error instanceof Error?error.message:'Could not save the plan.')}
    finally{setBusy(false)}
  }
  return <>
    <section className="planner-intake"><h2>Plan your schedule</h2><form onSubmit={intake}>
      <label>Schedule items, one per line
        <textarea required maxLength={6000} rows={3} value={input} onChange={event=>setInput(event.target.value)} placeholder={'Finish assignment - 90 min\nRevise algorithms\nPractice choir'}/>
      </label>
      <button className="primary" disabled={busy}>Set priorities</button>
    </form></section>
    {!!items.length&&<section><h2>What matters most?</h2>
      <label>Top priority<select aria-label="Top priority" disabled={busy} value={top} onChange={event=>{
        const choice=event.target.value
        setTop(choice)
        if(!choice){setPreview(null);return}
        const ranked=items.map((item,index)=>({...item,priority:index===Number(choice)?1:2}))
        setItems(ranked);generate(ranked)
      }}>
        <option value="">Choose one item</option>
        <option value="equal">All are equally important</option>
        {items.map((item,index)=><option key={index} value={index}>{item.title}</option>)}
      </select></label>
      <p className="muted">I’ll suggest times for the next seven days. Items are 30 minutes unless you include a duration or change it below.</p>
      {top&&<details><summary>Adjust durations, deadlines, or planning dates</summary><form onSubmit={propose} onChange={()=>setPreview(null)}>
      {items.map((item,index)=><fieldset key={index} className="task">
        <legend>{item.title}</legend>
        <div className="actions">
          <label>Priority<select required value={item.priority||''} onChange={e=>update(index,{priority:Number(e.target.value)})}>
            <option value="">Choose a priority</option>
            <option value="1">Top priority</option><option value="2">Important</option><option value="3">Flexible</option>
          </select></label>
          <label>Minutes<input required type="number" min="5" max="720" value={item.duration} onChange={e=>update(index,{duration:e.target.valueAsNumber||0})}/></label>
          <label>Due date<input type="date" value={item.due} onChange={e=>update(index,{due:e.target.value})}/></label>
          <label>Category<select value={item.category} onChange={e=>update(index,{category:e.target.value})}>
            {categories.map(category=><option key={category}>{category}</option>)}
          </select></label>
        </div>
      </fieldset>)}
      <div className="actions"><label>Plan from<input name="firstDay" type="date" required min={today} defaultValue={today}/></label>
      <label>Days to plan<input name="days" type="number" required min="1" max="30" defaultValue="7"/></label>
      <button className="primary" disabled={busy}>Suggest time blocks</button></div>
      <p className="muted">Uses your wake-up and bedtime, calendar commitments, and transition buffer. An existing event with no end time reserves one hour.</p>
    </form></details>}</section>}
    {preview&&<section><h2>Review your plan</h2>
      {preview.map(block=><p key={block.id}><strong>{block.title}</strong> · {block.day} · {block.start}–{block.end}</p>)}
      {!!unscheduled.length&&<><h3>Couldn’t fit</h3><ul>{unscheduled.map((item,index)=><li key={index}>{item.title} · {item.duration} min</li>)}</ul></>}
      {!!preview.length&&<button className="primary" disabled={busy} onClick={()=>void approve()}>Add plan to Calendar</button>}
    </section>}
    {message&&<p role="status">{message}</p>}
  </>
}
