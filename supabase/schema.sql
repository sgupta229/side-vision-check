-- The database behind the login. Two tables, and rules so that each login can only reach its own rows.
-- The key in sync.js is Supabase's publishable key. It is meant to be public: without a login it can read and write nothing here.

-- One row per session: a sitting of the setup search, a good-side check, a training block, or a test from the main page.
create table public.sessions (
  user_id   uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  id        text        not null check (char_length(id) between 3 and 100),
  started   timestamptz not null,
  activity  text        not null check (char_length(activity) between 1 and 60),
  computer  text        check (char_length(computer) <= 60),
  data      jsonb       not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 100000),
  tries     jsonb       check (jsonb_typeof(tries) = 'array' and octet_length(tries::text) < 200000), -- [left, down, spread, shown, answer, ms, flag]
  hidden    boolean     not null default false, -- cleared from the history on the main page, but not destroyed
  saved_at  timestamptz not null default now(),
  primary key (user_id, id)
);
create index sessions_new on public.sessions (user_id, saved_at);

-- One row per login: where things stand (the training spots, the chosen exercise, an unfinished search).
create table public.state (
  user_id    uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb       not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 100000),
  changed_at timestamptz not null,
  saved_at   timestamptz not null default now()
);

-- A session is written once and never changed, apart from hiding it. A computer that was offline can't put back an older state.
create schema if not exists private;
create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.saved_at := now(); return new; end $$;
create function private.newest_wins() returns trigger language plpgsql set search_path = '' as $$
begin if new.changed_at < old.changed_at then return null; end if; new.saved_at := now(); return new; end $$;
create trigger touch before update on public.sessions for each row execute function private.touch();
create trigger newest_wins before update on public.state for each row execute function private.newest_wins();

alter table public.sessions enable row level security;
alter table public.state    enable row level security;

create policy "read own sessions"  on public.sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own sessions"   on public.sessions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "hide own sessions"  on public.sessions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "read own state"     on public.state    for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own state"      on public.state    for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own state"   on public.state    for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Only what the site needs. No deleting, and no writing the owner or the save time by hand.
revoke all on public.sessions, public.state from public, anon, authenticated;
grant select on public.sessions, public.state to authenticated;
grant insert (id, started, activity, computer, data, tries), update (hidden) on public.sessions to authenticated;
grant insert (data, changed_at), update (data, changed_at) on public.state to authenticated;
