import {createClient} from '@supabase/supabase-js'
import type {Dispatch,SetStateAction} from 'react'
import {useState} from 'react'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const cloud = url && key ? createClient(url,key) : null
export const tables = ['events','tasks','sessions','topics','preferences'] as const
export function useStored<T>(key:string, initial:()=>T):[T,Dispatch<SetStateAction<T>>] {
  const [value,set] = useState<T>(() => {
    try { const raw=localStorage.getItem(key); return raw?JSON.parse(raw):initial() }
    catch {return initial()}
  })
  return [value, update => set(previous=>{
    const next = typeof update==='function' ? (update as (p:T)=>T)(previous) : update
    localStorage.setItem(key,JSON.stringify(next))
    return next
  })]
}
export async function writeRow(table:typeof tables[number], user:string, row:{id:string}, remove=false) {
  if(hosted&&user){await api("records/"+table+"/"+encodeURIComponent(row.id),remove?"DELETE":"PUT",row);return}
  if (!cloud || !user) return
  const query = cloud.from(table)
  const {error} = await (remove ? query.delete().eq('id',row.id).eq('user_id',user) : query.upsert({...row,user_id:user}))
  if(error) throw error
}

export const hosted = import.meta.env.VITE_HOSTED === 'true'
export async function api<T>(path:string,method='GET',body?:unknown):Promise<T> {
  const response=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body??{})})
  const data=await response.json()
  if(!response.ok)throw new Error(data.error||'UniLife request failed.')
  return data as T
}
export function exportBrowserData(scope:string){
  const keys=['events','tasks','logs','topics','preferences']
  const rows=Object.fromEntries(tables.map((table,i)=>{
    const raw=localStorage.getItem(scope+keys[i])
    return [table,raw?(table==='preferences'?[JSON.parse(raw)]:JSON.parse(raw)):[]]
  }))
  const url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}))
  const link=document.createElement('a')
  link.href=url
  link.download='unilife-backup.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
