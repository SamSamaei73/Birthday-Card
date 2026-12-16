-- Shared results: every confirmed guest with their current venue preference.
-- "mine" marks the caller's own row by response token, never by name, so two
-- guests with the same name stay separate.
create or replace function public.party_invitation(p_token text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'event', (select to_jsonb(e)-'id' from party_private.event e),
    'crew', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', name, 'venue', venue_choice, 'note', venue_note,
               'mine', p_token is not null and token_hash = extensions.digest(p_token,'sha256'))
             order by lower(name), id)
      from party_private.guests where answer = 'yes'), '[]'::jsonb),
    'guest', (select jsonb_build_object('name', name, 'answer', answer, 'venue', venue_choice, 'note', venue_note)
              from party_private.guests where token_hash = extensions.digest(p_token,'sha256'))
  )
$$;

-- Guests can correct their own name when they reply again.
create or replace function public.party_reply(
  p_token text, p_name text, p_answer text,
  p_venue text default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_venue text; v_note text; v_name text;
begin
  if p_answer is null or p_answer not in ('yes','no') or p_token is null or p_token !~ '^[ps][a-f0-9]{64}$'
     or (p_venue is not null and p_venue not in ('club','pub','other')) then
    raise exception 'invalid_input';
  end if;
  v_name := nullif(trim(coalesce(p_name, '')), '');
  if v_name is not null and length(v_name) > 60 then raise exception 'name_required'; end if;
  v_venue := case when p_answer = 'yes' then p_venue end;
  v_note := case when v_venue = 'other' then nullif(left(trim(p_note), 120), '') end;

  update party_private.guests
     set answer = p_answer, venue_choice = v_venue, venue_note = v_note, name = coalesce(v_name, name)
   where token_hash = extensions.digest(p_token,'sha256');
  if not found then
    if left(p_token,1) = 'p' then raise exception 'invalid_invitation'; end if;
    if v_name is null then raise exception 'name_required'; end if;
    insert into party_private.guests(name, token_hash, answer, venue_choice, venue_note)
    values (v_name, extensions.digest(p_token,'sha256'), p_answer, v_venue, v_note)
    on conflict (token_hash) do update
      set answer = excluded.answer, venue_choice = excluded.venue_choice,
          venue_note = excluded.venue_note, name = excluded.name;
  end if;
  return public.party_invitation(p_token);
end $$;
