-- A completed RSVP is final. "final" is set by the last step of the guest
-- flow (the venue poll for "yes", the reply itself for "no"). A finalized
-- row can only be re-sent unchanged (safe retry); any change is rejected.
alter table party_private.guests add column if not exists final boolean not null default false;

-- Existing replies that already went through the whole flow.
update party_private.guests set final = true
 where not final and (answer = 'no' or (answer = 'yes' and venue_choice is not null));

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
    'guest', (select jsonb_build_object('name', name, 'answer', answer, 'venue', venue_choice,
                                        'note', venue_note, 'final', final)
              from party_private.guests where token_hash = extensions.digest(p_token,'sha256'))
  )
$$;

drop function if exists public.party_reply(text, text, text, text, text);
create function public.party_reply(
  p_token text, p_name text, p_answer text,
  p_venue text default null, p_note text default null, p_final boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_venue text; v_note text; v_name text; v_hash bytea; g party_private.guests;
begin
  if p_answer is null or p_answer not in ('yes','no') or p_token is null or p_token !~ '^[ps][a-f0-9]{64}$'
     or (p_venue is not null and p_venue not in ('club','pub','other')) then
    raise exception 'invalid_input';
  end if;
  v_name := nullif(trim(coalesce(p_name, '')), '');
  if v_name is not null and length(v_name) > 60 then raise exception 'name_required'; end if;
  v_venue := case when p_answer = 'yes' then p_venue end;
  v_note := case when v_venue = 'other' then nullif(left(trim(p_note), 120), '') end;
  v_hash := extensions.digest(p_token, 'sha256');

  select * into g from party_private.guests where token_hash = v_hash for update;
  if found then
    if g.final then
      if g.answer = p_answer and g.venue_choice is not distinct from v_venue
         and g.venue_note is not distinct from v_note and (v_name is null or v_name = g.name) then
        return public.party_invitation(p_token);  -- identical retry
      end if;
      raise exception 'finalized';
    end if;
    update party_private.guests
       set answer = p_answer, venue_choice = v_venue, venue_note = v_note,
           name = coalesce(v_name, name), final = coalesce(p_final, false)
     where id = g.id;
  else
    if left(p_token,1) = 'p' then raise exception 'invalid_invitation'; end if;
    if v_name is null then raise exception 'name_required'; end if;
    insert into party_private.guests(name, token_hash, answer, venue_choice, venue_note, final)
    values (v_name, v_hash, p_answer, v_venue, v_note, coalesce(p_final, false))
    on conflict (token_hash) do nothing;
    if not found then  -- a concurrent first reply won the insert: apply the same rules to it
      return public.party_reply(p_token, p_name, p_answer, p_venue, p_note, p_final);
    end if;
  end if;
  return public.party_invitation(p_token);
end $$;

revoke all on function public.party_reply(text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.party_reply(text,text,text,text,text,boolean) to anon,authenticated;
notify pgrst, 'reload schema';
