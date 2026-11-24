create schema if not exists unilife;
create table if not exists unilife.accounts (
  id uuid primary key,
  email text unique not null,
  password text not null,
  created_at timestamptz not null default now()
);
create table if not exists unilife.sessions (
  token_hash text primary key,
  user_id uuid not null references unilife.accounts on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_expiry on unilife.sessions(expires_at);
create table if not exists unilife.records (
  user_id uuid not null references unilife.accounts on delete cascade,
  collection text not null check (collection in ('events','tasks','sessions','topics','preferences')),
  id text not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, collection, id)
);