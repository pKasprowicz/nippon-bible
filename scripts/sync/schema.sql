-- Server side of progress sync (docs/sync.md). Run the whole file in the Supabase SQL editor;
-- it is safe to run again.
--
-- The table holds one encrypted blob per sync code. Row-level security is on with no policies,
-- so the publishable key cannot read or list it: the only way in is through the three functions,
-- and each needs the record's id, which only devices holding the sync code can derive.

create table if not exists public.sync (
  id         text primary key check (id ~ '^[A-Za-z0-9_-]{43}$'),
  version    bigint not null default 1,
  data       text not null check (length(data) <= 100000),
  created_at timestamptz not null default now(),
  used_at    timestamptz not null default now()
);
alter table public.sync enable row level security;
revoke all on public.sync from anon, authenticated;

-- null if there is no record; "data" is null when the caller already has this version.
create or replace function public.sync_get(p_id text, p_known bigint default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.sync;
begin
  select * into r from public.sync s where s.id = p_id;
  if not found then return null; end if;
  if r.used_at < now() - interval '1 day' then
    update public.sync s set used_at = now() where s.id = p_id;
  end if;
  return jsonb_build_object('version', r.version, 'data', case when r.version = p_known then null else r.data end);
end $$;

-- Writes only if the record is still at version p_expected (0: it must not exist yet).
-- Returns the new version, or null when another device got there first.
create or replace function public.sync_put(p_id text, p_expected bigint, p_data text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if p_expected = 0 then
    -- Limits on new records, so that nobody can fill the database through the public key.
    if (select count(*) from public.sync s where s.created_at > now() - interval '1 hour') >= 100
       or (select count(*) from public.sync) >= 4000 then
      raise exception 'sync_full';
    end if;
    insert into public.sync (id, data) values (p_id, p_data)
      on conflict (id) do nothing returning version into v;
  else
    update public.sync s set data = p_data, version = s.version + 1, used_at = now()
      where s.id = p_id and s.version = p_expected returning s.version into v;
  end if;
  return v;
end $$;

create or replace function public.sync_delete(p_id text)
returns void language sql security definer set search_path = '' as $$
  delete from public.sync s where s.id = p_id;
$$;

revoke all on function public.sync_get(text, bigint), public.sync_put(text, bigint, text), public.sync_delete(text) from public;
grant execute on function public.sync_get(text, bigint), public.sync_put(text, bigint, text), public.sync_delete(text) to anon;

-- Delete records that no device has used for 12 months.
create extension if not exists pg_cron;
select cron.schedule('nb-sync-cleanup', '17 3 * * *',
  $$delete from public.sync where used_at < now() - interval '12 months'$$);
