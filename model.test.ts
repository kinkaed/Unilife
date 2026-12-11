import {test} from 'node:test'
import assert from 'node:assert/strict'
import {seed,onDay,overlaps,recoverySlot,timerLeft,monday} from './src/model.ts'
test('recurring timetable preserves all ten lectures, compulsory labels and empty weekends',()=>{
  const events=seed()
  const week=['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-28','2026-11-29']
  assert.deepEqual(week.map(date=>onDay(events,date).filter(e=>e.category==='Academics').map(e=>[e.start,e.end,e.title])),[
    [['10:30','12:25','CSM 399'],['15:00','16:55','CSM 387']],
    [['10:30','12:25','CSM 357'],['17:00','18:55','CSM 395']],
    [['10:30','12:25','All Lecturers'],['17:00','18:55','CSM 393']],
    [['13:00','14:55','ACF 255'],['15:00','16:55','SCB-SF20 Group 1'],['17:00','18:55','CSM 353']],
    [['13:00','15:00','ACF 255']],[],[],
  ])
  assert.equal(events.filter(e=>e.notes==='Compulsory').length,2)
})
test('choir conflicts remain tentative and basketball remains proposed',()=>{
  const events=seed()
  for(const date of ['2026-11-24','2026-11-25']){
    const items=onDay(events,date)
    const choir=items.find(e=>e.category==='Choir')!
    assert.equal(choir.status,'Tentative')
    assert.equal(choir.end,'')
    assert.ok(items.some(e=>e.category==='Academics'&&overlaps(e,choir)))
  }
  assert.equal(events.filter(e=>e.category==='Basketball'&&e.status==='Proposed').length,2)
})
test('weeks start on Monday and elapsed timers clamp to zero',()=>{
  assert.equal(monday('2026-11-29'),'2026-11-23')
  assert.equal(timerLeft(5000,2499),3)
  assert.equal(timerLeft(5000,5001),0)
})


test('recovery suggestions respect confirmed classes and transition buffers',()=>{
  const events=seed()
  const block={...events[0],start:'09:00',end:'09:30'}
  assert.deepEqual(recoverySlot(events,block,'2026-11-23','10:00','15:00',15),
    {day:'2026-11-24',start:'12:45',end:'13:15'})
})

test('weekly repeats include their end date and can run for decades',()=>{
  const event={...seed()[0],day:'2026-11-23',repeatUntil:'2076-11-23'}
  assert.equal(onDay([event],'2076-11-23').length,1)
  assert.equal(onDay([event],'2076-11-30').length,0)
  assert.equal(onDay([{...event,repeatUntil:undefined}],'2076-11-30').length,1)
})
