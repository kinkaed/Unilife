import {test} from 'node:test'
import assert from 'node:assert/strict'
import {seed} from '../src/model.ts'
import {planSchedule} from '../src/schedule.ts'

test('planner follows user priorities, preserves commitments and reports missed deadlines',()=>{
  const item={title:'Flexible item',duration:60,priority:3,due:'',category:'Study'}
  const options={firstDay:'2026-12-11',days:2,wake:'12:30',sleep:'18:00',
    today:'2026-12-11',clock:'12:00',buffer:10}
  const plan=planSchedule([item,{...item,title:'Priority assignment',priority:1},
    {...item,title:'Past deadline',due:'2026-12-10'}],seed(),options)
  assert.deepEqual(plan.blocks.map(b=>[b.title,b.day,b.start,b.end]),[
    ['Priority assignment','2026-12-12','12:30','13:30'],
    ['Flexible item','2026-12-12','13:40','14:40'],
  ])
  assert.deepEqual(plan.unscheduled.map(i=>i.title),['Past deadline'])
})
