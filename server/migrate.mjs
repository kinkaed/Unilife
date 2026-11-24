import {readFile} from 'node:fs/promises'
import {database} from './database.mjs'
const pool=database(process.env.DIRECT_URL)
const db=await pool.connect()
try {
  await db.query('begin')
  await db.query('select pg_advisory_xact_lock(54290861)')
  await db.query(await readFile(new URL('./neon.sql',import.meta.url),'utf8'))
  await db.query('commit')
  console.log('Neon schema applied')
} catch(error) {
  await db.query('rollback')
  throw error
} finally {
  db.release()
  await pool.end()
}