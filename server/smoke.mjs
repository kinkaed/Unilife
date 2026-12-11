import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {preview} from 'vite'

const edge=process.env.UNILIFE_BROWSER||join(process.env['ProgramFiles(x86)']||'', 'Microsoft/Edge/Application/msedge.exe')
const server=await preview({preview:{host:'127.0.0.1',port:4175,strictPort:true}})
const origin='http://127.0.0.1:4175'
const profile=mkdtempSync(join(tmpdir(),'unilife-smoke-'))
const browser=spawn(edge,['--headless=new','--no-first-run','--disable-gpu','--remote-debugging-port=9227','--user-data-dir='+profile,origin],{stdio:'ignore',windowsHide:true})
browser.on('error',error=>console.error(error.message))
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let socket
async function until(action){
  for(let n=0;n<60;n++){
    try {const value=await action();if(value)return value} catch {}
    await delay(250)
  }
  throw Error('Timed out waiting for browser state')
}
try{
  const target=await until(async()=>(await (await fetch('http://127.0.0.1:9227/json/list')).json()).find(t=>t.url.startsWith(origin)))
  socket=new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject})
  let id=0
  function command(method,params={}){
    return new Promise((resolve,reject)=>{
      const current=++id
      const timeout=setTimeout(()=>{socket.removeEventListener('message',listen);reject(Error(method+' timed out'))},5000)
      function listen(event){
        const message=JSON.parse(event.data)
        if(message.id!==current)return
        clearTimeout(timeout)
        socket.removeEventListener('message',listen)
        if(message.error)reject(Error(message.error.message))
        else resolve(message.result)
      }
      socket.addEventListener('message',listen)
      socket.send(JSON.stringify({id:current,method,params}))
    })
  }
  async function evaluate(fn,...args){
    const result=await command('Runtime.evaluate',{expression:'('+fn.toString()+')(...'+JSON.stringify(args)+')',returnByValue:true})
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||'Browser evaluation failed')
    return result.result.value
  }
  const has=text=>evaluate(text=>document.body.innerText.includes(text),text)
  const click=text=>evaluate(text=>{
    const button=[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===text)
    if(!button)throw Error('Missing button '+text)
    button.click()
  },text)
  const fill=(name,value)=>evaluate((name,value)=>{
    const input=document.querySelector('[role=dialog] [name='+name+']')
    input.value=value
  },name,value)
  await until(()=>has('Your day at a glance'))
  await click('Add task')
  await fill('title','Smoke test assignment')
  await fill('next','Open notes')
  await click('Save task')
  await until(()=>has('Smoke test assignment'))
  await click('Smoke test assignment')
  await fill('due','2027-01-01')
  await fill('status','Rescheduled')
  await click('Save task')
  await click('Tasks')
  await until(()=>has('2027-01-01 · Rescheduled'))
  await click('Start 5 min')
  await until(()=>has('Open notes'))
  await click('Pause')
  await until(()=>has('Resume'))
  await click('Resume')
  await click('Complete task and save')
  await until(()=>has('Session saved'))
  await click('Calendar')
  await click('Add event')
  await fill('title','Smoke test event')
  await click('Save')
  await until(()=>has('Smoke test event'))
  await evaluate(()=>{
    const event=[...document.querySelectorAll('button.event')].find(button=>button.textContent.includes('Smoke test event'))
    event.click()
  })
  await fill('title','Edited smoke test event')
  await click('Save')
  await until(()=>has('Edited smoke test event'))
  await command('Page.reload')
  await until(()=>has('Your day at a glance'))
  await click('Calendar')
  await until(()=>has('Edited smoke test event'))
  await click('Plan schedule')
  await evaluate(()=>{
    const input=document.querySelector('textarea')
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'Planner smoke block')
    input.dispatchEvent(new Event('input',{bubbles:true}))
  })
  await click('Set priorities')
  await until(()=>has('What matters most?'))
  assert.equal(await evaluate(()=>document.querySelector('fieldset select').checkValidity()),false)
  await evaluate(()=>{
    const select=document.querySelector('fieldset select')
    select.value='1'
    select.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await click('Suggest time blocks')
  await until(()=>has('Review your plan'))
  await click('Add plan to Calendar')
  await until(()=>evaluate(()=>[...document.querySelectorAll('button.event')].some(button=>button.textContent.includes('Planner smoke block'))))
  console.log('Priority prompt, schedule preview and calendar approval passed.')
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
  assert.equal(await evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true)
  await until(()=>evaluate(()=>Boolean(navigator.serviceWorker.controller)))
  console.log('Browser smoke passed: dashboard, task rescheduling and completion, timer pause/resume, event editing and persistence, mobile width and service worker.')
}finally{
  socket?.close()
  browser.kill()
  await server.close()
}
