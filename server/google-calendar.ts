import {createHash,randomBytes,timingSafeEqual} from 'node:crypto'

const scopes = ['calendar.calendarlist.readonly','calendar.events'].map(
  scope=> 'https://www.googleapis.com/auth/'+scope
)

export function createAuthorizationRequest(clientId:string,redirectUri:string) {
  const state=randomBytes(32).toString('base64url')
  const verifier=randomBytes(32).toString('base64url')
  const challenge=createHash('sha256').update(verifier).digest('base64url')
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search=new URLSearchParams({
    client_id:clientId,redirect_uri:redirectUri,response_type:'code',
    access_type:'offline',prompt:'consent',scope:scopes.join(' '),
    state,code_challenge:challenge,code_challenge_method:'S256',
  }).toString()
  return {url:url.toString(),state,verifier,expiresAt:Date.now()+600_000}
}

export function validState(expected:string,received:string,expiresAt:number,now=Date.now()) {
  if(now>=expiresAt||!received||expected.length!==received.length)return false
  const a=Buffer.from(expected)
  const b=Buffer.from(received)
  return a.length===b.length&&timingSafeEqual(a,b)
}

export function googleEventId(uuid:string) {
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(uuid)){
    throw new Error('A local event UUID is required')
  }
  return 'ul'+uuid.toLowerCase().replaceAll('-','')
}

export function syncDecision(localChanged:boolean,remoteChanged:boolean) {
  if(localChanged&&remoteChanged)return 'conflict'
  if(localChanged)return 'push'
  if(remoteChanged)return 'pull'
  return 'unchanged'
}
