create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  initialized boolean not null default false
);

create table public.events (
  id uuid primary key,
  title text not null check (length(trim(title)) > 0),
  day date not null,
  start text not null check (start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  "end" text not null check ("end" = '' or ("end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "end" > start)),
  category text not null, status text not null,
  repeat boolean not null, fixed boolean not null, notes text not null
);
create table public.tasks (
  id uuid primary key, title text not null check (length(trim(title)) > 0),
  notes text not null, course text not null, next text not null, due text not null,
  priority text not null check (priority in ('Critical','High','Medium','Low')),
  status text not null check (status in ('Not started','In progress','Completed','Skipped','Rescheduled')),
  estimate integer not null check (estimate >= 0), steps text not null, assignment boolean not null
);
create table public.sessions (
  id uuid primary key, title text not null, kind text not null check (kind in ('Focus','Study','Gaming','Break')),
  day date not null, seconds integer not null check (seconds >= 0)
);
create table public.topics (
  id uuid primary key, course text not null, title text not null, technique text not null, done boolean not null, weak boolean not null
);
create table public.preferences (
  id text not null check (id = 'settings'),
  wake text not null, sleep text not null, theme text not null check (theme in ('system','dark','light')),
  reminders boolean not null, transition integer not null check (transition between 0 and 120),
  "endWarning" integer not null check ("endWarning" between 0 and 120), review text not null
);

create function public.touch_unilife_row() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare tbl text;
begin
  foreach tbl in array array['events','tasks','sessions','topics','preferences','profiles'] loop
    if tbl <> 'profiles' then
      execute format('alter table public.%I add column user_id uuid not null references auth.users(id) on delete cascade',tbl);
      execute format('create index on public.%I(user_id)',tbl);
    end if;
    execute format('alter table public.%I add column created_at timestamptz not null default now(), add column updated_at timestamptz not null default now()',tbl);
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_unilife_row()',tbl);
    execute format('alter table public.%I enable row level security',tbl);
    execute format('revoke all on public.%I from anon, authenticated',tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated',tbl);
    execute format('create policy owner_only on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',tbl);
  end loop;
end $$;
alter table public.preferences add primary key (user_id,id);

create function public.initialize_unilife(initial_events jsonb) returns void
language plpgsql set search_path = '' as $$
declare owner uuid := auth.uid();
begin
  if owner is null then raise exception 'Sign in to initialize UniLife'; end if;
  insert into public.profiles(user_id) values (owner) on conflict do nothing;
  update public.profiles set initialized = true where user_id = owner and not initialized;
  if found then
    insert into public.events(id,title,day,start,"end",category,status,repeat,fixed,notes,user_id)
    select id,title,day,start,"end",category,status,repeat,fixed,notes,owner
    from jsonb_to_recordset(initial_events) as e(id uuid,title text,day date,start text,"end" text,category text,status text,repeat boolean,fixed boolean,notes text);
  end if;
end $$;
revoke all on function public.initialize_unilife(jsonb) from public;
grant execute on function public.initialize_unilife(jsonb) to authenticated;

create schema if not exists private;
revoke all on schema private from anon, authenticated;
create table private.google_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  encrypted_refresh_token bytea not null,
  calendar_id text,
  sync_token text,
  updated_at timestamptz not null default now()
);
create table private.google_event_links (
  user_id uuid references private.google_connections(user_id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  calendar_id text not null,
  google_id text not null,
  google_etag text,
  synced_local_at timestamptz,
  primary key (user_id, calendar_id, google_id),
  unique (user_id,event_id)
);