import pg from 'pg'
export function database(value) {
  if (!value) throw Error('Database connection URL is required')
  const url = new URL(value)
  for (const name of ['sslmode','ssl','sslcert','sslkey','sslrootcert']) url.searchParams.delete(name)
  return new pg.Pool({
    connectionString:url.toString(),
    ssl:{rejectUnauthorized:true},
    max:4, connectionTimeoutMillis:10000, idleTimeoutMillis:15000,
  })
}