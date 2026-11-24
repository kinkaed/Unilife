import express from 'express'
import {rateLimit} from 'express-rate-limit'
import {createHash,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
import {database} from './database.mjs'
import {validRow} from './validation.mjs'
import {seed} from '../src/model.ts'

const app=express()
const pool=database(process.env.DATABASE_URL)
pool.on('error',error=>console.error('Idle database connection failed',error.code))
const collections=['events','tasks','sessions','topics','preferences']
const secure=process.env.NODE_ENV==='production'
const cookie=secure?'__Host-unilife':'unilife'
const origin=new URL(process.env.APP_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://localhost:4173').origin
if(secure&&!origin.startsWith('https://'))throw Error('Production requires an HTTPS application origin')
const hash=value=>createHash('sha256').update(value).digest('hex')
const derive=promisify(scrypt)
const cookieOptions={httpOnly:true,secure,sameSite:'lax',path:'/'}
app.disable('x-powered-by')
if(process.env.RENDER)app.set('trust proxy',1)
app.use((_req,res,next)=>{
  res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY'})
  next()
})
app.use('/api',(req,res,next)=>{
  res.set('Cache-Control','no-store')
  if(!['GET','HEAD'].includes(req.method)&&(
    req.get('Origin')!==origin||!req.is('application/json')
  ))return res.status(403).json({error:'Request origin or content type rejected'})
  next()
})
app.use('/api',express.json({limit:'1mb'}))
app.get('/healthz',async (_req,res)=>{
  try {await pool.query('select 1 from unilife.accounts limit 1');res.send('ok')}
  catch {res.status(503).send('Database unavailable')}
})
const authLimit=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:'draft-8',legacyHeaders:false})
const readToken=req=>req.headers.cookie?.split(';').map(part=>part.trim()).find(part=>part.startsWith(cookie+'='))?.slice(cookie.length+1)
async function user(req,_res,next){
  const token=readToken(req)
  if(token&&/^[a-f0-9]{64}$/.test(token)){
    const {rows}=await pool.query('select user_id from unilife.sessions where token_hash=$1 and expires_at>now()',[hash(token)])
    req.user=rows[0]?.user_id
  }
  next()
}
app.get('/api/auth',user,(req,res)=>res.json({id:req.user||null}))

app.post('/api/auth/:action',authLimit,async (req,res)=>{
  const {action}=req.params
  if(action==='logout'){
    const token=readToken(req)
    if(token)await pool.query('delete from unilife.sessions where token_hash=$1',[hash(token)])
    res.clearCookie(cookie,cookieOptions)
    return res.json({})
  }
  if(!['register','login'].includes(action))return res.sendStatus(404)
  const {email:rawEmail,password}=req.body||{}
  const email=typeof rawEmail==='string'?rawEmail.trim().toLowerCase():''
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof password!=='string'||password.length<8||password.length>256){
    return res.status(400).json({error:'Enter a valid email and a password of 8 to 256 characters.'})
  }
  let id
  if(action==='register'){
    const salt=randomBytes(16).toString('hex')
    const secret=(await derive(password,salt,64)).toString('hex')
    const db=await pool.connect()
    try{
      await db.query('begin')
      id=randomUUID()
      await db.query('insert into unilife.accounts values ($1,$2,$3)',[id,email,salt+':'+secret])
      for(const event of seed())await write(db,id,'events',event)
      await db.query('commit')
    }catch(error){
      await db.query('rollback')
      if(error.code==='23505')return res.status(409).json({error:'Unable to register with that email.'})
      throw error
    }finally{db.release()}
  }else{
    const {rows:[account]}=await pool.query('select id,password from unilife.accounts where email=$1',[email])
    const [salt,secret]=(account?.password||('0'.repeat(32)+':'+'0'.repeat(128))).split(':')
    const candidate=await derive(password,salt,64)
    if(!timingSafeEqual(candidate,Buffer.from(secret,'hex'))||!account)return res.status(401).json({error:'Invalid email or password.'})
    id=account.id
  }
  const token=randomBytes(32).toString('hex')
  const previous=readToken(req)
  if(previous)await pool.query('delete from unilife.sessions where token_hash=$1',[hash(previous)])
  await pool.query("insert into unilife.sessions values ($1,$2,now()+interval '30 days')",[hash(token),id])
  res.cookie(cookie,token,{...cookieOptions,maxAge:30*86400000})
  res.json({id})
})

app.use('/api/records',user,(req,res,next)=>req.user?next():res.status(401).json({error:'Sign in to continue.'}))
app.get('/api/records',async (req,res)=>{
  const {rows}=await pool.query('select collection,payload from unilife.records where user_id=$1 order by created_at',[req.user])
  const records=Object.fromEntries(collections.map(key=>[key,[]]))
  for(const row of rows)records[row.collection].push(row.payload)
  res.json(records)
})
function validId(collection,id){
  return collection==='preferences'?id==='settings':typeof id==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
}
async function write(db,id,collection,row,replace=true){
  await db.query(`insert into unilife.records(user_id,collection,id,payload) values($1,$2,$3,$4)
    on conflict(user_id,collection,id) ${replace?'do update set payload=excluded.payload,updated_at=now()':'do nothing'}`,[id,collection,row.id,row])
}
app.post('/api/records/import',async(req,res)=>{
  const data=req.body
  if(!data||!collections.every(key=>Array.isArray(data[key])&&data[key].every(row=>validRow(key,row)&&validId(key,row.id)))){
    return res.status(400).json({error:'Invalid UniLife backup.'})
  }
  const db=await pool.connect()
  try{
    await db.query('begin')
    // Serialize imports per account. Match default events by their full original payload.
    await db.query('select id from unilife.accounts where id=$1 for update',[req.user])
    for(const key of collections)for(const row of data[key]){
      if(key==='events'){
        const {id,...content}=row
        const match=await db.query(`select 1 from unilife.records where user_id=$1 and collection='events' and id<>$2 and payload - 'id'=$3::jsonb limit 1`,[req.user,id,content])
        if(match.rowCount)continue
      }
      await write(db,req.user,key,row,false)
    }
    await db.query('commit')
    res.json({})
  }catch(error){await db.query('rollback');throw error}
  finally{db.release()}
})
app.put('/api/records/:collection/:id',async (req,res)=>{
  const {collection,id}=req.params
  if(!collections.includes(collection)||!validId(collection,id)||req.body?.id!==id||!validRow(collection,req.body))return res.status(400).json({error:'Invalid record.'})
  await write(pool,req.user,collection,req.body)
  res.json({})
})
app.delete('/api/records/:collection/:id',async (req,res)=>{
  const {collection,id}=req.params
  if(!collections.includes(collection)||!validId(collection,id))return res.status(400).json({error:'Invalid record.'})
  await pool.query('delete from unilife.records where user_id=$1 and collection=$2 and id=$3',[req.user,collection,id])
  res.json({})
})
app.use('/api',(_req,res)=>res.status(404).json({error:'Endpoint unavailable.'}))
const dist=fileURLToPath(new URL('../dist/',import.meta.url))
app.use(express.static(dist))
app.get(/.*/,(req,res)=>req.accepts('html')?res.sendFile('index.html',{root:dist}):res.sendStatus(404))
app.use((error,_req,res,_next)=>{
  if(res.headersSent)return _next(error)
  if(error.status===400||error.status===413)return res.status(error.status).json({error:'Invalid request body.'})
  console.error('Request failed',error.code||error.name)
  res.status(500).json({error:'UniLife could not complete this request.'})
})
app.listen(Number(process.env.PORT||4173),'0.0.0.0',()=>console.log('UniLife listening'))
