-- Optional venue preference collected with an accepting RSVP.
alter table party_private.guests
  add column venue_choice text check (venue_choice in ('club','pub','other')),
  add column venue_note text check (length(venue_note) <= 120);

create or replace function public.party_invitation(p_token text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'event', (select to_jsonb(e)-'id' from party_private.event e),
    'crew', coalesce((select jsonb_agg(name order by lower(name), id) from party_private.guests where answer='yes'), '[]'::jsonb),
    'guest', (select jsonb_build_object('name', name, 'answer', answer, 'venue', venue_choice, 'note', venue_note)
              from party_private.guests where token_hash=extensions.digest(p_token,'sha256'))
  )
$$;

drop function public.party_reply(text, text, text);
create function public.party_reply(
  p_token text, p_name text, p_answer text,
  p_venue text default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_venue text; v_note text;
begin
  if p_answer is null or p_answer not in ('yes','no') or p_token is null or p_token !~ '^[ps][a-f0-9]{64}$'
     or (p_venue is not null and p_venue not in ('club','pub','other')) then
    raise exception 'invalid_input';
  end if;
  -- A preference only belongs to an acceptance; a note only to "other".
  v_venue := case when p_answer = 'yes' then p_venue end;
  v_note := case when v_venue = 'other' then nullif(left(trim(p_note), 120), '') end;

  update party_private.guests set answer=p_answer, venue_choice=v_venue, venue_note=v_note
   where token_hash=extensions.digest(p_token,'sha256');
  if not found then
    if left(p_token,1)='p' then raise exception 'invalid_invitation'; end if;
    if p_name is null or length(trim(p_name)) not between 1 and 60 then raise exception 'name_required'; end if;
    insert into party_private.guests(name,token_hash,answer,venue_choice,venue_note)
    values(trim(p_name),extensions.digest(p_token,'sha256'),p_answer,v_venue,v_note)
    on conflict(token_hash) do update
      set answer=excluded.answer, venue_choice=excluded.venue_choice, venue_note=excluded.venue_note;
  end if;
  return public.party_invitation(p_token);
end $$;

create or replace function public.party_host() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform party_private.check_host();
  return jsonb_build_object(
    'event',(select to_jsonb(e)-'id' || jsonb_build_object('local_time',to_char(starts_at at time zone zone,'YYYY-MM-DD"T"HH24:MI')) from party_private.event e),
    'guests',coalesce((select jsonb_agg(jsonb_build_object('name',name,'answer',answer,'invite',invite_token,
                         'venue',venue_choice,'note',venue_note) order by created_at,id) from party_private.guests),'[]'::jsonb)
  );
end $$;

revoke all on function public.party_reply(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.party_reply(text,text,text,text,text) to anon,authenticated;
