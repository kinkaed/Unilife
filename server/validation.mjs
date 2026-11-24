const strings={
  events:['title','day','start','end','category','status','notes'],
  tasks:['title','notes','course','next','due','priority','status','steps'],
  sessions:['title','kind','day'],
  topics:['course','title','technique'],
  preferences:['wake','sleep','theme','review'],
}
const flags={events:['repeat','fixed'],tasks:['assignment'],topics:['done','weak'],preferences:['reminders']}
const numbers={tasks:['estimate'],sessions:['seconds'],preferences:['transition','endWarning']}
export function validRow(collection,row){
  if(!row||typeof row!=='object'||!Object.hasOwn(strings,collection))return false
  return strings[collection].every(k=>typeof row[k]==='string'&&row[k].length<=16000)
    && (flags[collection]||[]).every(k=>typeof row[k]==='boolean')
    && (numbers[collection]||[]).every(k=>Number.isSafeInteger(row[k])&&row[k]>=0)
}
