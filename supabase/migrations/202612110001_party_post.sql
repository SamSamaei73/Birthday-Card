create schema if not exists party_private;
revoke all on schema party_private from public, anon, authenticated;
create extension if not exists pgcrypto with schema extensions;

create table party_private.event (
  id boolean primary key default true check (id),
  person text not null default '' check (length(person) <= 80),
  starts_at timestamptz,
  zone text not null default 'Europe/London',
  venue text not null default '' check (length(venue) <= 240)
);
insert into party_private.event default values;
create table party_private.hosts (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table party_private.guests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  token_hash bytea not null unique,
  invite_token text unique,
  answer text check (answer in ('yes','no')),
  created_at timestamptz not null default now(),
  batch_id uuid,
  batch_index integer,
  unique(batch_id,batch_index)
);
alter table party_private.event enable row level security;
alter table party_private.hosts enable row level security;
alter table party_private.guests enable row level security;

create function party_private.check_host() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists(select 1 from party_private.hosts where user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
end $$;

create function public.party_invitation(p_token text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'event', (select to_jsonb(e)-'id' from party_private.event e),
    'crew', coalesce((select jsonb_agg(name order by lower(name), id) from party_private.guests where answer='yes'), '[]'::jsonb),
    'guest', (select jsonb_build_object('name', name, 'answer', answer) from party_private.guests
              where token_hash=extensions.digest(p_token,'sha256'))
  )
$$;

create function public.party_reply(p_token text, p_name text, p_answer text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_answer is null or p_answer not in ('yes','no') or p_token is null or p_token !~ '^[ps][a-f0-9]{64}$' then
    raise exception 'invalid_input';
  end if;

  update party_private.guests set answer=p_answer where token_hash=extensions.digest(p_token,'sha256');
  if not found then
    if left(p_token,1)='p' then raise exception 'invalid_invitation'; end if;
    if p_name is null or length(trim(p_name)) not between 1 and 60 then raise exception 'name_required'; end if;
    insert into party_private.guests(name,token_hash,answer)
    values(trim(p_name),extensions.digest(p_token,'sha256'),p_answer)
    on conflict(token_hash) do update set answer=excluded.answer;
  end if;
  return public.party_invitation(p_token);
end $$;

create function public.party_host() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform party_private.check_host();
  return jsonb_build_object(
    'event',(select to_jsonb(e)-'id' || jsonb_build_object('local_time',to_char(starts_at at time zone zone,'YYYY-MM-DD"T"HH24:MI')) from party_private.event e),
    'guests',coalesce((select jsonb_agg(jsonb_build_object('name',name,'answer',answer,'invite',invite_token) order by created_at,id) from party_private.guests),'[]'::jsonb)
  );
end $$;

create function public.party_add(p_names text[], p_batch uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare item record; secret text;
begin
  perform party_private.check_host();
  if p_batch is null or coalesce(cardinality(p_names),0) not between 1 and 250 then raise exception 'invalid_names'; end if;
  for item in select trim(name) as name, ordinality as i from unnest(p_names) with ordinality as list(name,ordinality) loop
    if item.name is null or length(item.name) not between 1 and 60 then raise exception 'invalid_names'; end if;
    secret := 'p' || encode(extensions.gen_random_bytes(32),'hex');
    insert into party_private.guests(name,token_hash,invite_token,batch_id,batch_index)
    values(item.name,extensions.digest(secret,'sha256'),secret,p_batch,item.i)
    on conflict(batch_id,batch_index) do nothing;
  end loop;
  return public.party_host();
end $$;

create function public.party_edit(p_person text, p_local_time text, p_zone text, p_venue text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform party_private.check_host();
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_zone) then raise exception 'invalid_zone'; end if;
  update party_private.event set person=trim(p_person), starts_at=nullif(p_local_time,'')::timestamp at time zone p_zone,
    zone=p_zone, venue=trim(p_venue) where id;
  return public.party_host();
end $$;
revoke all on function public.party_invitation(text), public.party_reply(text,text,text), public.party_host(), public.party_add(text[],uuid), public.party_edit(text,text,text,text) from public,anon,authenticated;
grant execute on function public.party_invitation(text), public.party_reply(text,text,text) to anon,authenticated;
grant execute on function public.party_host(), public.party_add(text[],uuid), public.party_edit(text,text,text,text) to authenticated;
