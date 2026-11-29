-- load_map / save_map (ticket 02): the whole Data file in and out of the 17 tables, in one transaction.
-- Everything is SECURITY INVOKER, so row-level security (aal2 owner only) applies to every statement; execute goes to
-- `authenticated` only. Helpers live in schema `private`.
--
-- Hash: a version token made by the CLIENT (sha256 of the Data file text) and stored in maps.base_hash. The database never
--   hashes jsonb. load_map returns the stored token; save_map compares it with the caller's base hash.
-- Round trip (option A): load emits the app's normal shape. Fields the app always writes are always present (null when
--   empty); optional fields are omitted when null or empty. A field with no column makes save_map raise (check_keys).
-- Removed: each record is a removals row (order = sort); its entry and bundled links / flow connections are normal rows
--   with removal_id set. Live lists only read rows with removal_id null.

-- ---------------------------------------------------------------- small helpers
create function private.top_strip(j jsonb) returns jsonb
language sql immutable set search_path = ''
as $$ select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(j) as t(k, v) where v <> 'null'::jsonb $$;

create function private.arr(j jsonb) returns jsonb
language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end $$;

create function private.jtext(j jsonb) returns text[]       -- a list of text, '{}' when absent
language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(j) = 'array'
  then coalesce((select array_agg(x order by o) from jsonb_array_elements_text(j) with ordinality as t(x, o)), '{}'::text[])
  else '{}'::text[] end $$;

create function private.jtext_n(j jsonb) returns text[]     -- a list of text, null when absent
language sql immutable set search_path = ''
as $$ select case when jsonb_typeof(j) = 'array' then private.jtext(j) else null end $$;

/* every element of p_list is an object whose keys are all in p_allowed; a field with no column is refused, never dropped */
create function private.check_keys(p_list jsonb, p_allowed text[], p_what text) returns void
language plpgsql immutable set search_path = ''
as $$
declare e jsonb; k text;
begin
  if p_list is null or jsonb_typeof(p_list) = 'null' then return; end if;
  if jsonb_typeof(p_list) <> 'array' then raise exception '% must be a list', p_what using errcode = '22023'; end if;
  for e in select value from jsonb_array_elements(p_list) loop
    if jsonb_typeof(e) <> 'object' then raise exception 'every % must be an object', p_what using errcode = '22023'; end if;
    select key into k from jsonb_object_keys(e) as key where key <> all (p_allowed) limit 1;
    if k is not null then raise exception 'unknown field "%" in %: it has no column', k, p_what using errcode = '22023'; end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- Entry -> jsonb (the normal shape)
create function private.dept_json(d public.departments) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', d.id, 'name', d.name, 'text', to_jsonb(d.text),
      'sections', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'note', f.note) order by f.sort)
                            from public.functions f where f.map_id = d.map_id and f.department_id = d.id), '[]'::jsonb))
    || private.top_strip(jsonb_build_object('members',
         (select nullif(jsonb_agg(private.top_strip(jsonb_build_object('id', m.id, 'name', m.name, 'role', m.role, 'email', m.email)) order by m.sort), '[]'::jsonb)
          from public.members m where m.map_id = d.map_id and m.department_id = d.id)));
$$;

create function private.card_json(c public.cards) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', c.id, 'kind', c.kind, 'name', c.name, 'departmentId', c.department_id, 'sectionId', c.function_id,
      'owner', c.owner, 'details', to_jsonb(c.details), 'crit', c.crit, 'url', c.url, 'note', c.note, 'sort', c.sort)
    || private.top_strip(jsonb_build_object('type', c.type, 'usedBy', to_jsonb(c.used_by),
         'docs', (select nullif(jsonb_agg(jsonb_build_object('label', d.label, 'url', d.url) order by d.pos), '[]'::jsonb)
                  from public.card_docs d where d.map_id = c.map_id and d.card_id = c.id)));
$$;

create function private.link_json(l public.links) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', l.id, 'label', l.label, 'sort', l.sort)
    || private.top_strip(jsonb_build_object('fromId', l.from_card_id, 'fromName', l.from_name, 'toId', l.to_card_id, 'toName', l.to_name));
$$;

create function private.step_json(s public.flow_steps) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', s.id, 'sort', s.sort, 'team', s.team, 'title', s.title, 'day', s.day, 'ticket', s.ticket, 'note', s.note,
      'triggers', coalesce((select jsonb_agg(jsonb_build_object('msg', a.msg) || private.top_strip(jsonb_build_object('stepId', a.to_step_id, 'team', a.to_team)) order by a.pos)
                            from public.step_arrows a where a.map_id = s.map_id and a.step_id = s.id and a.dir = 'trigger'), '[]'::jsonb),
      'backs', coalesce((select jsonb_agg(jsonb_build_object('msg', a.msg) || private.top_strip(jsonb_build_object('stepId', a.to_step_id, 'team', a.to_team)) order by a.pos)
                         from public.step_arrows a where a.map_id = s.map_id and a.step_id = s.id and a.dir = 'back'), '[]'::jsonb))
    || private.top_strip(jsonb_build_object('sheetId', s.sheet_id, 'sheetName', s.sheet_name, 'standalone', s.standalone, 'kind', s.kind, 'shape', s.shape,
         'x', s.x, 'y', s.y, 'w', s.w, 'h', s.h));
$$;

create function private.note_json(n public.flow_notes) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', n.id, 'sort', n.sort, 'text', n.text, 'x', n.x, 'y', n.y) || private.top_strip(jsonb_build_object('stepId', n.step_id));
$$;

create function private.flow_json(f public.flows) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', f.id, 'sort', f.sort, 'title', f.title, 'every', f.every, 'teams', to_jsonb(f.teams), 'unreadable', to_jsonb(f.unreadable),
      'steps', coalesce((select jsonb_agg(private.step_json(s) order by s.sort) from public.flow_steps s
                         where s.map_id = f.map_id and s.flow_id = f.id and s.removal_id is null), '[]'::jsonb))
    || private.top_strip(jsonb_build_object('note', f.note, 'layout', f.layout, 'brief', f.brief, 'draft', f.draft,
         'notes', (select nullif(jsonb_agg(private.note_json(n) order by n.sort), '[]'::jsonb) from public.flow_notes n
                   where n.map_id = f.map_id and n.flow_id = f.id and n.removal_id is null)));
$$;

create function private.flowlink_json(l public.flow_links) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', l.id, 'sort', l.sort, 'fromFlowId', l.from_flow_id, 'toFlowId', l.to_flow_id, 'label', l.label)
    || private.top_strip(jsonb_build_object('fromStepId', l.from_step_id));
$$;

create function private.ticket_json(t public.tickets) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'type', t.type, 'status', t.status, 'owner', t.owner, 'updated', t.updated, 'sort', t.sort)
    || private.top_strip(jsonb_build_object('url', t.url, 'targetId', coalesce(t.target_card_id, t.target_department_id), 'targetRaw', t.target_raw,
         'notes', t.notes, 'description', t.description, 'priority', t.priority, 'project', t.project, 'formerIds', to_jsonb(t.former_ids),
         'requestedBy', t.requested_by, 'requested', t.requested, 'decision', t.decision, 'blocked', t.blocked,
         'log', (select nullif(jsonb_agg(jsonb_build_object('date', g.date, 'hours', g.hours, 'note', g.note) order by g.pos), '[]'::jsonb)
                 from public.ticket_logs g where g.map_id = t.map_id and g.ticket_id = t.id)));
$$;

/* a removed Sheet or App: the card, and its Links as the app bundles them ([{ link }]) */
create function private.removal_card(r public.removals) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('entry', (select private.card_json(c) from public.cards c where c.map_id = r.map_id and c.removal_id = r.id),
    'links', coalesce((select jsonb_agg(jsonb_build_object('link', private.link_json(l)) order by l.sort) from public.links l
                       where l.map_id = r.map_id and l.removal_id = r.id), '[]'::jsonb));
$$;

create function private.removal_json(r public.removals) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('id', r.id, 'kind', r.kind, 'label', r.label, 'removedAt', r.removed_at)
    || private.top_strip(jsonb_build_object('flowId', r.flow_id)) 
    || case r.kind
      when 'sheet' then private.removal_card(r)
      when 'app' then private.removal_card(r)
      when 'link' then jsonb_build_object('entry', (select private.link_json(l) from public.links l where l.map_id = r.map_id and l.removal_id = r.id))
      when 'ticket' then jsonb_build_object('entry', (select private.ticket_json(t) from public.tickets t where t.map_id = r.map_id and t.removal_id = r.id))
      when 'flow' then jsonb_build_object('entry', (select private.flow_json(f) from public.flows f where f.map_id = r.map_id and f.removal_id = r.id))
        || private.top_strip(jsonb_build_object('flowLinks', (select nullif(jsonb_agg(private.flowlink_json(l) order by l.sort), '[]'::jsonb)
                                                              from public.flow_links l where l.map_id = r.map_id and l.removal_id = r.id)))
      when 'flowlink' then jsonb_build_object('entry', (select private.flowlink_json(l) from public.flow_links l where l.map_id = r.map_id and l.removal_id = r.id))
      when 'step' then jsonb_build_object('entry', (select private.step_json(s) from public.flow_steps s where s.map_id = r.map_id and s.removal_id = r.id))
      when 'note' then jsonb_build_object('entry', (select private.note_json(n) from public.flow_notes n where n.map_id = r.map_id and n.removal_id = r.id))
    end;
$$;

create function private.build_map(p_map_id text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('schemaVersion', m.schema_version, 'title', m.title,
      'departments', coalesce((select jsonb_agg(private.dept_json(d) order by d.sort) from public.departments d where d.map_id = m.id), '[]'::jsonb),
      'sheets', coalesce((select jsonb_agg(private.card_json(c) order by c.sort) from public.cards c where c.map_id = m.id and c.removal_id is null), '[]'::jsonb),
      'links', coalesce((select jsonb_agg(private.link_json(l) order by l.sort) from public.links l where l.map_id = m.id and l.removal_id is null), '[]'::jsonb),
      'flows', coalesce((select jsonb_agg(private.flow_json(f) order by f.sort) from public.flows f where f.map_id = m.id and f.removal_id is null), '[]'::jsonb),
      'tickets', jsonb_build_object('nextId', m.ticket_next_id, 'extra', m.ticket_extra,
        'items', coalesce((select jsonb_agg(private.ticket_json(t) order by t.sort) from public.tickets t where t.map_id = m.id and t.removal_id is null), '[]'::jsonb)),
      'removed', coalesce((select jsonb_agg(private.removal_json(r) order by r.sort) from public.removals r where r.map_id = m.id), '[]'::jsonb),
      'meta', m.meta)
    || private.top_strip(jsonb_build_object('flowLinks',
         (select nullif(jsonb_agg(private.flowlink_json(l) order by l.sort), '[]'::jsonb) from public.flow_links l where l.map_id = m.id and l.removal_id is null)))
  from public.maps m where m.id = p_map_id;
$$;

-- ---------------------------------------------------------------- jsonb -> rows
-- Each put_* writes a list of one kind of Entry. p_removal is the removals.id the rows belong to (null = live).
create function private.put_cards(p_map text, p_list jsonb, p_removal text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.check_keys(p_list, array['id','kind','name','departmentId','sectionId','owner','details','crit','url','note','type','usedBy','docs','sort'], 'sheet');
  insert into public.cards (map_id, id, kind, name, department_id, function_id, owner, details, crit, url, note, type, used_by, sort, removal_id)
  select p_map, e->>'id', e->>'kind', e->>'name', e->>'departmentId', e->>'sectionId', e->>'owner', private.jtext(e->'details'), e->>'crit', e->>'url',
         e->>'note', e->>'type', private.jtext_n(e->'usedBy'), (e->>'sort')::numeric, p_removal
  from jsonb_array_elements(private.arr(p_list)) e;
  perform private.check_keys(d.docs, array['label','url'], 'documentation link') from (select e->'docs' as docs from jsonb_array_elements(private.arr(p_list)) e) d;
  insert into public.card_docs (map_id, card_id, pos, label, url)
  select p_map, e->>'id', t.n - 1, t.d->>'label', t.d->>'url'
  from jsonb_array_elements(private.arr(p_list)) e, jsonb_array_elements(private.arr(e->'docs')) with ordinality as t(d, n);
end $$;

create function private.put_links(p_map text, p_list jsonb, p_removal text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.check_keys(p_list, array['id','fromId','fromName','toId','toName','label','sort'], 'link');
  insert into public.links (map_id, id, from_card_id, from_name, to_card_id, to_name, label, sort, removal_id)
  select p_map, e->>'id', e->>'fromId', e->>'fromName', e->>'toId', e->>'toName', e->>'label', (e->>'sort')::numeric, p_removal
  from jsonb_array_elements(private.arr(p_list)) e;
end $$;

create function private.put_steps(p_map text, p_flow text, p_list jsonb, p_removal text) returns void
language plpgsql security invoker set search_path = ''
as $$
declare v jsonb;
begin
  perform private.check_keys(p_list, array['id','sort','team','title','day','sheetId','sheetName','ticket','note','standalone','kind','shape','x','y','w','h','triggers','backs'], 'step');
  for v in select value from jsonb_array_elements(private.arr(p_list)) loop
    perform private.check_keys(v->'triggers', array['stepId','team','msg'], 'trigger');
    perform private.check_keys(v->'backs', array['stepId','team','msg'], 'back');
  end loop;
  insert into public.flow_steps (map_id, id, flow_id, team, title, day, sheet_id, sheet_name, ticket, note, standalone, kind, shape, x, y, w, h, sort, removal_id)
  select p_map, e->>'id', p_flow, e->>'team', e->>'title', e->>'day', e->>'sheetId', e->>'sheetName', e->>'ticket', e->>'note',
         (e->>'standalone')::boolean, e->>'kind', e->>'shape', (e->>'x')::numeric, (e->>'y')::numeric, (e->>'w')::numeric, (e->>'h')::numeric,
         (e->>'sort')::numeric, p_removal
  from jsonb_array_elements(private.arr(p_list)) e;
  insert into public.step_arrows (map_id, step_id, dir, pos, to_step_id, to_team, msg)
  select p_map, e->>'id', 'trigger', t.n - 1, t.a->>'stepId', t.a->>'team', t.a->>'msg'
  from jsonb_array_elements(private.arr(p_list)) e, jsonb_array_elements(private.arr(e->'triggers')) with ordinality as t(a, n)
  union all
  select p_map, e->>'id', 'back', t.n - 1, t.a->>'stepId', t.a->>'team', t.a->>'msg'
  from jsonb_array_elements(private.arr(p_list)) e, jsonb_array_elements(private.arr(e->'backs')) with ordinality as t(a, n);
end $$;

create function private.put_notes(p_map text, p_flow text, p_list jsonb, p_removal text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.check_keys(p_list, array['id','sort','text','x','y','stepId'], 'note');
  insert into public.flow_notes (map_id, id, flow_id, step_id, text, x, y, sort, removal_id)
  select p_map, e->>'id', p_flow, e->>'stepId', e->>'text', (e->>'x')::numeric, (e->>'y')::numeric, (e->>'sort')::numeric, p_removal
  from jsonb_array_elements(private.arr(p_list)) e;
end $$;

/* p_removal only tags the flow row itself: its steps and notes are normal rows of the flow */
create function private.put_flows(p_map text, p_list jsonb, p_removal text) returns void
language plpgsql security invoker set search_path = ''
as $$
declare v jsonb;
begin
  perform private.check_keys(p_list, array['id','sort','title','every','note','layout','brief','draft','teams','unreadable','steps','notes'], 'flow');
  insert into public.flows (map_id, id, title, every, note, layout, brief, draft, teams, unreadable, sort, removal_id)
  select p_map, e->>'id', e->>'title', e->>'every', e->>'note', e->>'layout', e->>'brief', e->>'draft', private.jtext(e->'teams'), private.jtext(e->'unreadable'),
         (e->>'sort')::numeric, p_removal
  from jsonb_array_elements(private.arr(p_list)) e;
  for v in select value from jsonb_array_elements(private.arr(p_list)) loop
    perform private.put_steps(p_map, v->>'id', v->'steps', null);
    perform private.put_notes(p_map, v->>'id', v->'notes', null);
  end loop;
end $$;

create function private.put_flow_links(p_map text, p_list jsonb, p_removal text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.check_keys(p_list, array['id','sort','fromFlowId','toFlowId','label','fromStepId'], 'flow connection');
  insert into public.flow_links (map_id, id, from_flow_id, to_flow_id, from_step_id, label, sort, removal_id)
  select p_map, e->>'id', e->>'fromFlowId', e->>'toFlowId', e->>'fromStepId', e->>'label', (e->>'sort')::numeric, p_removal
  from jsonb_array_elements(private.arr(p_list)) e;
end $$;

/* a ticket's targetId is a Sheet/App (cards, removed ones too) or a department; an id that is neither fails the foreign key */
create function private.put_tickets(p_map text, p_list jsonb, p_removal text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.check_keys(p_list, array['id','title','type','status','owner','url','targetId','targetRaw','notes','description','priority','project','formerIds','requestedBy','requested','decision','blocked','updated','sort','log'], 'ticket');
  perform private.check_keys(e->'log', array['date','hours','note'], 'ticket log entry') from jsonb_array_elements(private.arr(p_list)) e;
  insert into public.tickets (map_id, id, title, type, status, owner, url, target_card_id, target_department_id, target_raw, notes, description, priority, project,
                              former_ids, requested_by, requested, decision, blocked, updated, sort, removal_id)
  select p_map, e->>'id', e->>'title', e->>'type', e->>'status', e->>'owner', e->>'url',
         case when e->>'targetId' is null then null
              when exists (select 1 from public.departments d where d.map_id = p_map and d.id = e->>'targetId')
                   and not exists (select 1 from public.cards c where c.map_id = p_map and c.id = e->>'targetId') then null
              else e->>'targetId' end,
         case when e->>'targetId' is not null
                   and exists (select 1 from public.departments d where d.map_id = p_map and d.id = e->>'targetId')
                   and not exists (select 1 from public.cards c where c.map_id = p_map and c.id = e->>'targetId') then e->>'targetId' else null end,
         e->>'targetRaw', e->>'notes', e->>'description', e->>'priority', e->>'project', private.jtext_n(e->'formerIds'),
         e->>'requestedBy', e->>'requested', e->>'decision', e->>'blocked', e->>'updated', (e->>'sort')::numeric, p_removal
  from jsonb_array_elements(private.arr(p_list)) e;
  insert into public.ticket_logs (map_id, ticket_id, pos, date, hours, note)
  select p_map, e->>'id', t.n - 1, t.l->>'date', (t.l->>'hours')::numeric, t.l->>'note'
  from jsonb_array_elements(private.arr(p_list)) e, jsonb_array_elements(private.arr(e->'log')) with ordinality as t(l, n);
end $$;

create function private.put_removed(p_map text, p_list jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
declare r jsonb; n bigint; v_id text; v_kind text; v_flow text;
begin
  perform private.check_keys(p_list, array['id','kind','label','removedAt','flowId','entry','links','flowLinks'], 'removed record');
  for r, n in select value, ordinality from jsonb_array_elements(private.arr(p_list)) with ordinality loop
    v_id := r->>'id'; v_kind := r->>'kind'; v_flow := r->>'flowId';
    if jsonb_typeof(r->'entry') <> 'object' then raise exception 'removed record % has no entry', v_id using errcode = '22023'; end if;
    insert into public.removals (map_id, id, kind, label, removed_at, flow_id, sort) values (p_map, v_id, v_kind, r->>'label', r->>'removedAt', v_flow, n);
    if v_kind in ('sheet', 'app') then
      perform private.check_keys(r->'links', array['link'], 'bundled link');
      perform private.put_cards(p_map, jsonb_build_array(r->'entry'), v_id);
      perform private.put_links(p_map, (select coalesce(jsonb_agg(x->'link'), '[]'::jsonb) from jsonb_array_elements(private.arr(r->'links')) x), v_id);
    elsif v_kind = 'link' then perform private.put_links(p_map, jsonb_build_array(r->'entry'), v_id);
    elsif v_kind = 'ticket' then perform private.put_tickets(p_map, jsonb_build_array(r->'entry'), v_id);
    elsif v_kind = 'flow' then
      perform private.put_flows(p_map, jsonb_build_array(r->'entry'), v_id);
      perform private.put_flow_links(p_map, r->'flowLinks', v_id);
    elsif v_kind = 'flowlink' then perform private.put_flow_links(p_map, jsonb_build_array(r->'entry'), v_id);
    elsif v_kind = 'step' then perform private.put_steps(p_map, v_flow, jsonb_build_array(r->'entry'), v_id);
    elsif v_kind = 'note' then perform private.put_notes(p_map, v_flow, jsonb_build_array(r->'entry'), v_id);
    else raise exception 'unknown removed kind "%"', v_kind using errcode = '22023';
    end if;
  end loop;
end $$;

/* Replace every row of the map with the Data file p_d, check it, and set the maps row. Runs inside the caller's transaction. */
create function private.write_map(p_map text, p_d jsonb, p_new_hash text) returns void
language plpgsql security invoker set search_path = ''
as $$
declare bad text;
begin
  if jsonb_typeof(p_d) <> 'object' or jsonb_typeof(p_d->'schemaVersion') <> 'number' or jsonb_typeof(p_d->'tickets') <> 'object'
     or jsonb_typeof(p_d->'tickets'->'items') <> 'array'
     or exists (select 1 from unnest(array['departments','sheets','links','flows','removed']) k where jsonb_typeof(p_d->k) <> 'array') then
    raise exception 'That is not a map data file.' using errcode = '22023';
  end if;
  perform private.check_keys(jsonb_build_array(p_d), array['schemaVersion','title','departments','sheets','links','flows','flowLinks','tickets','removed','meta'], 'map');
  perform private.check_keys(jsonb_build_array(p_d->'tickets'), array['nextId','extra','items'], 'tickets');
  perform private.check_keys(p_d->'departments', array['id','name','text','members','sections'], 'department');
  perform private.check_keys(m, array['id','name','role','email'], 'member') from (select e->'members' as m from jsonb_array_elements(p_d->'departments') e) x;
  perform private.check_keys(s, array['id','title','note'], 'section') from (select e->'sections' as s from jsonb_array_elements(p_d->'departments') e) x;

  delete from public.cards where map_id = p_map;           -- card_docs go with it
  delete from public.links where map_id = p_map;
  delete from public.flows where map_id = p_map;           -- steps, arrows, notes and flow connections go with it
  delete from public.tickets where map_id = p_map;         -- ticket_logs go with it
  delete from public.removals where map_id = p_map;
  delete from public.members where map_id = p_map;
  delete from public.functions where map_id = p_map;
  delete from public.departments where map_id = p_map;

  insert into public.departments (map_id, id, name, text, sort)
  select p_map, e->>'id', e->>'name', private.jtext(e->'text'), n from jsonb_array_elements(p_d->'departments') with ordinality as t(e, n);
  insert into public.members (map_id, id, department_id, name, role, email, sort)
  select p_map, m->>'id', e->>'id', m->>'name', m->>'role', m->>'email', k
  from jsonb_array_elements(p_d->'departments') e, jsonb_array_elements(private.arr(e->'members')) with ordinality as t(m, k);
  insert into public.functions (map_id, id, department_id, title, note, sort)
  select p_map, s->>'id', e->>'id', s->>'title', s->>'note', k
  from jsonb_array_elements(p_d->'departments') e, jsonb_array_elements(private.arr(e->'sections')) with ordinality as t(s, k);

  perform private.put_cards(p_map, p_d->'sheets', null);
  perform private.put_links(p_map, p_d->'links', null);
  perform private.put_flows(p_map, p_d->'flows', null);
  perform private.put_flow_links(p_map, p_d->'flowLinks', null);
  perform private.put_tickets(p_map, p_d->'tickets'->'items', null);
  perform private.put_removed(p_map, p_d->'removed');

  update public.maps set title = p_d->>'title', schema_version = (p_d->>'schemaVersion')::integer,
         ticket_next_id = coalesce((p_d->'tickets'->>'nextId')::integer, 1), ticket_extra = coalesce(p_d->'tickets'->'extra', '{}'::jsonb),
         meta = coalesce(p_d->'meta', '{}'::jsonb), base_hash = p_new_hash, updated_at = now()
   where id = p_map;

  -- foreign keys are deferred so the tables can be written in any order; check them now so the error names the problem
  set constraints all immediate;

  -- free canvas: every live step has a position and a size of at least 20
  select s.id into bad from public.flow_steps s join public.flows f on f.map_id = s.map_id and f.id = s.flow_id
   where s.map_id = p_map and f.layout = 'free' and f.removal_id is null and s.removal_id is null
     and not (s.x is not null and s.y is not null and s.w >= 20 and s.h >= 20) limit 1;
  if bad is not null then raise exception 'step % on a free canvas has no position or size', bad using errcode = '23514'; end if;
end $$;

-- ---------------------------------------------------------------- the API
create function public.load_map(p_map_id text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object('data', private.build_map(m.id), 'hash', m.base_hash) from public.maps m where m.id = p_map_id;
$$;

create function public.create_map(p_map_id text, p_data jsonb, p_new_hash text) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare n integer;
begin
  -- the name is taken (by anyone) -> conflict; a caller who may not own maps (no aal2) fails the row-level security check
  insert into public.maps (id, user_id, title, schema_version) values (p_map_id, (select auth.uid()), '', 1) on conflict (id) do nothing;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('conflict', true); end if;
  perform private.write_map(p_map_id, p_data, p_new_hash);
  return jsonb_build_object('ok', true, 'hash', p_new_hash);
end $$;

create function public.save_map(p_map_id text, p_data jsonb, p_base_hash text, p_new_hash text, p_force boolean default false) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare cur text; found_row boolean;
begin
  select base_hash, true into cur, found_row from public.maps where id = p_map_id for update;
  if not coalesce(found_row, false) then raise exception 'That map does not exist, or it is not yours.' using errcode = 'P0002'; end if;
  if p_base_hash is null or (not coalesce(p_force, false) and p_base_hash is distinct from cur) then
    return jsonb_build_object('conflict', true);
  end if;
  -- the Snapshot of what is stored now, then the new version; any error below rolls the Snapshot back too
  insert into public.snapshots (map_id, data, base_hash, created_at) values (p_map_id, private.build_map(p_map_id), cur, clock_timestamp());
  delete from public.snapshots where map_id = p_map_id and id in (
    select id from public.snapshots where map_id = p_map_id order by created_at desc offset 20);
  perform private.write_map(p_map_id, p_data, p_new_hash);
  return jsonb_build_object('ok', true, 'hash', p_new_hash);
end $$;

/* Snapshot ids sort by time, like the other Platforms: UTC YYYYMMDDTHHMMSS + 9 digits (microseconds, then 000) */
create function private.snapshot_id(t timestamptz) returns text
language sql immutable set search_path = ''
as $$ select to_char(t at time zone 'UTC', 'YYYYMMDD"T"HH24MISSUS') || '000' $$;

create function public.list_snapshots(p_map_id text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(private.snapshot_id(s.created_at) order by s.created_at desc), '[]'::jsonb) from public.snapshots s where s.map_id = p_map_id;
$$;

create function public.read_snapshot(p_map_id text, p_id text) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select s.data from public.snapshots s where s.map_id = p_map_id and private.snapshot_id(s.created_at) = p_id;
$$;

-- ---------------------------------------------------------------- access: authenticated only, never anon
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
revoke all on function public.load_map(text), public.create_map(text, jsonb, text), public.save_map(text, jsonb, text, text, boolean),
  public.list_snapshots(text), public.read_snapshot(text, text) from public, anon;
grant execute on function public.load_map(text), public.create_map(text, jsonb, text), public.save_map(text, jsonb, text, text, boolean),
  public.list_snapshots(text), public.read_snapshot(text, text) to authenticated;
