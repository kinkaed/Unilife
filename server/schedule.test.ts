import {test} from 'node:test'
import assert from 'node:assert/strict'
import {seed} from '../src/model.ts'
import {estimateScheduleItem,planSchedule} from '../src/schedule.ts'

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

test('planner estimates different activities and honors explicit durations',()=>{
  const estimate=(line:string)=>estimateScheduleItem(line).duration
  assert.equal(estimate('Finish CSM assignment'),90)
  assert.equal(estimate('Review lecture notes'),45)
  assert.equal(estimate('Email the lecturer'),15)
  assert.equal(estimate('Submit finished assignment'),15)
  assert.equal(estimate('Read 20 pages'),60)
  assert.equal(estimate('Play basketball'),60)
  assert.equal(estimate('Read lecture notes (20 minutes)'),20)
  assert.equal(estimate('Play basketball - 1.5 hours'),90)
  assert.equal(estimateScheduleItem('Practice choir for 45 minutes').title,'Practice choir')
})
