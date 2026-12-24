-- Server side of progress sync (docs/sync.md). Run the whole file in the Supabase SQL editor;
-- it is safe to run again.
--
-- The table holds one encrypted blob per sync code. Row-level security is on with no policies,
-- so the publishable key cannot read or list it: the only way in is through the three functions,
-- and each needs the record's id, which only devices holding the sync code can derive.
-- A new record also needs an invitation, which only you can create, here in the SQL editor:
--   select create_invite('nickname');

create table if not exists public.sync (
  id         text primary key check (id ~ '^[A-Za-z0-9_-]{43}$'),
  version    bigint not null default 1,
  data       text not null check (length(data) <= 100000),
  created_at timestamptz not null default now(),
  used_at    timestamptz not null default now()
);
alter table public.sync enable row level security;
revoke all on public.sync from anon, authenticated;

-- Only the hash of an invitation is kept. Deleting one also deletes its synced copy.
create table if not exists public.invites (
  id         bigint generated always as identity primary key,
  hash       text not null unique,
  label      text not null,
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
-- A label always means one invitation. (This fails if two already share one: rename one first.)
create unique index if not exists invites_label on public.invites (lower(label));

alter table public.sync add column if not exists invite_id bigint references public.invites(id) on delete cascade;
create unique index if not exists sync_one_per_invite on public.sync (invite_id);

-- Dashes, spaces and capitals don't matter when an invitation is typed in.
create or replace function public.invite_hash(p_invite text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(regexp_replace(lower(p_invite), '[^0-9a-f]', '', 'g'), 'UTF8')), 'hex');
$$;

-- Returns the new invitation. It is shown this once only.
create or replace function public.create_invite(p_label text)
returns text language plpgsql set search_path = '' as $$
declare secret text := substr(gen_random_uuid()::text, 1, 8) || substr(gen_random_uuid()::text, 1, 8); -- 64 random bits
begin
  insert into public.invites (hash, label) values (public.invite_hash(secret), p_label);
  return upper(substr(secret, 1, 4) || '-' || substr(secret, 5, 4) || '-' || substr(secret, 9, 4) || '-' || substr(secret, 13, 4));
end $$;

-- Helpers for the SQL editor. Each returns false if there was nothing to act on.
create or replace function public.list_invites()
returns table (label text, created_at timestamptz, has_copy boolean, last_used timestamptz, size_chars int)
language sql set search_path = '' as $$
  select i.label, i.created_at, s.id is not null, s.used_at, length(s.data)
  from public.invites i left join public.sync s on s.invite_id = i.id
  order by i.created_at;
$$;

-- Removes the invitation and its synced copy.
create or replace function public.revoke_invite(p_label text)
returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.invites i where lower(i.label) = lower(p_label);
  return found;
end $$;

-- Removes the synced copy and keeps the invitation.
create or replace function public.clear_invite_copy(p_label text)
returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.sync s using public.invites i
    where s.invite_id = i.id and lower(i.label) = lower(p_label);
  return found;
end $$;

create or replace function public.rename_invite(p_label text, p_new text)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.invites i set label = p_new where lower(i.label) = lower(p_label);
  return found;
end $$;

-- Supabase lets the public key call new functions unless that is taken away.
revoke all on function public.create_invite(text), public.invite_hash(text), public.list_invites(),
  public.revoke_invite(text), public.clear_invite_copy(text), public.rename_invite(text, text)
  from public, anon, authenticated;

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
-- Creating a record needs an invitation; each has one record, replaced only when p_replace says so.
drop function if exists public.sync_put(text, bigint, text);
create or replace function public.sync_put(p_id text, p_expected bigint, p_data text, p_invite text default null, p_replace boolean default false)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint; inv bigint;
begin
  if p_expected = 0 then
    select i.id into inv from public.invites i where i.hash = public.invite_hash(p_invite) for update;
    if inv is null then
      raise exception 'sync_invite_invalid';
    end if;
    if exists (select 1 from public.sync s where s.invite_id = inv) then
      if not p_replace then
        raise exception 'sync_invite_used';
      end if;
      delete from public.sync s where s.invite_id = inv;
    end if;
    insert into public.sync (id, data, invite_id) values (p_id, p_data, inv)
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

revoke all on function public.sync_get(text, bigint), public.sync_put(text, bigint, text, text, boolean), public.sync_delete(text) from public;
grant execute on function public.sync_get(text, bigint), public.sync_put(text, bigint, text, text, boolean), public.sync_delete(text) to anon;

-- Delete records that no device has used for 12 months.
create extension if not exists pg_cron;
select cron.schedule('nb-sync-cleanup', '17 3 * * *',
  $$delete from public.sync where used_at < now() - interval '12 months'$$);
