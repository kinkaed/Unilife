export async function notify(title:string, body:string) {
  if (!('Notification' in window) || Notification.permission!=='granted') return
  const worker = await navigator.serviceWorker?.getRegistration()
  if (worker?.active) await worker.showNotification(title,{body,icon:'/icon-192.png'})
  else new Notification(title,{body})
}
