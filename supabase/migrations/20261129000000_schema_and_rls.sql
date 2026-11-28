-- Cloud storage schema (docs/PLAN-cloud-storage.md, ADR 0005).
-- 17 tables: one per kind of Entry, plus maps, removals, snapshots and ai_settings.
--
-- Keys: every Entry table is keyed (map_id, id) and keeps the app's own text ids.
--   Foreign keys inside a map are composite (map_id, x_id) and DEFERRABLE INITIALLY DEFERRED, so
--   save_map (ticket 02) can write the tables in any order. Deleting a map cascades to everything.
-- Removed: the Data file's `removed` list is an ordered log (table removals). The removed Entry itself stays a
--   normal row in its own table, with removal_id pointing at its removals row; a Sheet's bundled Links and a
--   Flow's bundled Flow connections carry the same removal_id. Live = removal_id IS NULL.
-- No catch-all jsonb on Entries: only maps.ticket_extra, maps.meta and snapshots.data are jsonb.

create schema if not exists private;   -- not in the API's exposed schemas (supabase/config.jsonc api.schemas)

-- ---------------------------------------------------------------- maps
create table public.maps (
  id             text primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  title          text not null,
  schema_version integer not null,
  ticket_next_id integer not null default 1,
  ticket_extra   jsonb not null default '{}'::jsonb,   -- tickets.extra of the Data file
  meta           jsonb not null default '{}'::jsonb,   -- meta of the Data file
  base_hash      text,
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- departments, members, functions
create table public.departments (
  map_id text not null references public.maps (id) on delete cascade,
  id     text not null,
  name   text not null,
  text   text[] not null default '{}',                 -- description lines
  sort   numeric not null,                             -- position in the departments list
  primary key (map_id, id)
);

create table public.members (
  map_id        text not null references public.maps (id) on delete cascade,
  id            text not null,
  department_id text not null,
  name          text not null check (btrim(name) <> ''),
  role          text,
  email         text,
  sort          numeric not null,
  primary key (map_id, id),
  foreign key (map_id, department_id) references public.departments (map_id, id) deferrable initially deferred
);

-- a "section" of the Data file; shown as a Function
create table public.functions (
  map_id        text not null references public.maps (id) on delete cascade,
  id            text not null,
  department_id text not null,
  title         text,
  note          text not null default '',
  sort          numeric not null,
  primary key (map_id, id),
  unique (map_id, id, department_id),                  -- target of cards' "function belongs to department"
  foreign key (map_id, department_id) references public.departments (map_id, id) deferrable initially deferred
);

-- ---------------------------------------------------------------- removals (the Removed log)
create table public.removals (
  map_id     text not null references public.maps (id) on delete cascade,
  id         text not null,
  kind       text not null check (kind in ('sheet', 'app', 'link', 'ticket', 'flow', 'flowlink', 'step', 'note')),
  label      text not null,
  removed_at text not null,                            -- stored as the app wrote it
  flow_id    text,                                     -- the Flow a step or note sat in
  sort       numeric not null,                         -- order in the Removed list
  primary key (map_id, id)
  -- foreign key (map_id, flow_id) -> flows is added below (flows points back here)
);

-- ---------------------------------------------------------------- cards (Sheets and Apps)
create table public.cards (
  map_id          text not null references public.maps (id) on delete cascade,
  id              text not null,
  kind            text not null check (kind in ('sheet', 'app')),
  name            text not null,
  department_id   text,
  function_id     text,
  owner           text not null default '',
  owner_member_id text,
  details         text[] not null default '{}',
  crit            text,
  url             text,
  note            text not null default '',
  type            text check (type in ('doc', 'excel', 'pdf', 'other')),   -- null = Google Sheet
  used_by         text[],                              -- legacy import field, still round-trips
  sort            numeric not null,
  removal_id      text,
  primary key (map_id, id),
  foreign key (map_id, department_id) references public.departments (map_id, id) deferrable initially deferred,
  foreign key (map_id, function_id, department_id) references public.functions (map_id, id, department_id) deferrable initially deferred,
  foreign key (map_id, owner_member_id) references public.members (map_id, id) deferrable initially deferred,
  foreign key (map_id, removal_id) references public.removals (map_id, id) deferrable initially deferred,
  constraint app_card_has_no_department check (kind = 'sheet' or (department_id is null and function_id is null and type is null)),
  constraint function_needs_department check (function_id is null or department_id is not null)
);

create table public.card_docs (
  map_id  text not null,
  card_id text not null,
  pos     integer not null,
  label   text not null default '',
  url     text not null check (btrim(url) <> ''),
  primary key (map_id, card_id, pos),
  foreign key (map_id, card_id) references public.cards (map_id, id) on delete cascade deferrable initially deferred
);

create table public.links (
  map_id       text not null references public.maps (id) on delete cascade,
  id           text not null,
  from_card_id text,
  from_name    text,
  to_card_id   text,
  to_name      text,
  label        text not null default '',
  sort         numeric not null,
  removal_id   text,
  primary key (map_id, id),
  foreign key (map_id, from_card_id) references public.cards (map_id, id) deferrable initially deferred,
  foreign key (map_id, to_card_id) references public.cards (map_id, id) deferrable initially deferred,
  foreign key (map_id, removal_id) references public.removals (map_id, id) deferrable initially deferred,
  constraint link_has_start check (from_card_id is not null or nullif(from_name, '') is not null),
  constraint link_has_end check (to_card_id is not null or nullif(to_name, '') is not null)
);

-- ---------------------------------------------------------------- flows
create table public.flows (
  map_id     text not null references public.maps (id) on delete cascade,
  id         text not null,
  title      text not null,
  every      text not null default '',
  note       text,
  layout     text check (layout in ('swimlane', 'free')),   -- null = swimlane
  brief      text,
  draft      text,
  teams      text[] not null default '{}',
  unreadable text[] not null default '{}',
  sort       numeric not null,
  removal_id text,
  primary key (map_id, id),
  foreign key (map_id, removal_id) references public.removals (map_id, id) deferrable initially deferred
);

alter table public.removals
  add foreign key (map_id, flow_id) references public.flows (map_id, id) deferrable initially deferred;

create table public.flow_steps (
  map_id     text not null references public.maps (id) on delete cascade,
  id         text not null,
  flow_id    text not null,
  team       text not null,
  title      text not null,
  day        text,
  sheet_id   text,
  sheet_name text,
  ticket     text,
  note       text not null default '',
  standalone boolean,
  kind       text check (kind in ('start', 'end', 'decision')),   -- null = an ordinary step
  shape      text check (shape in ('rect', 'rounded', 'pill', 'diamond', 'entity')),
  x          numeric,
  y          numeric,
  w          numeric,
  h          numeric,
  sort       numeric not null,
  removal_id text,
  primary key (map_id, id),
  unique (map_id, id, flow_id),
  foreign key (map_id, flow_id) references public.flows (map_id, id) on delete cascade deferrable initially deferred,
  foreign key (map_id, sheet_id) references public.cards (map_id, id) deferrable initially deferred,
  foreign key (map_id, removal_id) references public.removals (map_id, id) deferrable initially deferred
);

-- a step's triggers and backs, in order
create table public.step_arrows (
  map_id     text not null,
  step_id    text not null,
  dir        text not null check (dir in ('trigger', 'back')),
  pos        integer not null,
  to_step_id text,
  to_team    text,
  msg        text not null default '',
  primary key (map_id, step_id, dir, pos),
  foreign key (map_id, step_id) references public.flow_steps (map_id, id) on delete cascade deferrable initially deferred,
  foreign key (map_id, to_step_id) references public.flow_steps (map_id, id) deferrable initially deferred
);

create table public.flow_notes (
  map_id     text not null references public.maps (id) on delete cascade,
  id         text not null,
  flow_id    text not null,
  step_id    text,
  text       text not null,
  x          numeric not null,
  y          numeric not null,
  sort       numeric not null,
  removal_id text,
  primary key (map_id, id),
  foreign key (map_id, flow_id) references public.flows (map_id, id) on delete cascade deferrable initially deferred,
  foreign key (map_id, step_id, flow_id) references public.flow_steps (map_id, id, flow_id) deferrable initially deferred,
  foreign key (map_id, removal_id) references public.removals (map_id, id) deferrable initially deferred
);

-- a Flow connection: this Flow leads to that one
create table public.flow_links (
  map_id       text not null references public.maps (id) on delete cascade,
  id           text not null,
  from_flow_id text not null,
  to_flow_id   text not null,
  from_step_id text,
  label        text not null default '',
  sort         numeric not null,
  removal_id   text,
  primary key (map_id, id),
  foreign key (map_id, from_flow_id) references public.flows (map_id, id) on delete cascade deferrable initially deferred,
  foreign key (map_id, to_flow_id) references public.flows (map_id, id) on delete cascade deferrable initially deferred,
  foreign key (map_id, from_step_id, from_flow_id) references public.flow_steps (map_id, id, flow_id) deferrable initially deferred,
  foreign key (map_id, removal_id) references public.removals (map_id, id) deferrable initially deferred,
  constraint flow_link_not_to_itself check (from_flow_id <> to_flow_id)
);

-- ---------------------------------------------------------------- tickets
create table public.tickets (
  map_id               text not null references public.maps (id) on delete cascade,
  id                   text not null,
  title                text not null,
  type                 text not null,
  status               text not null,
  owner                text not null default '',
  url                  text,
  target_card_id       text,
  target_department_id text,
  target_raw           text,
  notes                text,
  description          text,
  priority             text,
  project              text,
  former_ids           text[],
  requested_by         text,
  requested            text,
  decision             text,
  blocked              text,
  updated              text not null default '',
  sort                 numeric not null,
  removal_id           text,
  primary key (map_id, id),
  foreign key (map_id, target_card_id) references public.cards (map_id, id) deferrable initially deferred,
  foreign key (map_id, target_department_id) references public.departments (map_id, id) deferrable initially deferred,
  foreign key (map_id, removal_id) references public.removals (map_id, id) deferrable initially deferred,
  constraint ticket_one_target check (target_card_id is null or target_department_id is null)
);

create table public.ticket_logs (
  map_id    text not null,
  ticket_id text not null,
  pos       integer not null,
  date      text not null default '',
  hours     numeric,
  note      text not null default '',
  primary key (map_id, ticket_id, pos),
  foreign key (map_id, ticket_id) references public.tickets (map_id, id) on delete cascade deferrable initially deferred
);

-- ---------------------------------------------------------------- snapshots, ai_settings
create table public.snapshots (
  id         uuid primary key default gen_random_uuid(),
  map_id     text not null references public.maps (id) on delete cascade,
  data       jsonb not null,
  base_hash  text,
  created_at timestamptz not null default now()
);
create index snapshots_map_idx on public.snapshots (map_id, created_at desc);

create table public.ai_settings (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  provider          text not null default 'deepseek' check (provider in ('claude', 'deepseek')),
  model             text,
  key_hint_claude   text,   -- last 4 characters only; the key itself lives in Vault
  key_hint_deepseek text
);

-- ---------------------------------------------------------------- access
-- Helper in a schema the API does not expose. SECURITY INVOKER (the default): it reads maps as the caller,
-- so maps' own policy applies too.
create function private.owns_map(p_map_id text) returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.maps m
    where m.id = p_map_id
      and m.user_id = (select auth.uid())
      and (select auth.jwt() ->> 'aal') = 'aal2'
  );
$$;
revoke all on function private.owns_map(text) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.owns_map(text) to authenticated;

-- anon gets nothing; authenticated gets table grants and row-level security does the filtering
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on functions from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
revoke all on all sequences in schema public from anon;

do $$
declare t text;
begin
  foreach t in array array['maps','departments','members','functions','removals','cards','card_docs','links',
                           'flows','flow_steps','step_arrows','flow_notes','flow_links','tickets','ticket_logs','snapshots']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if t = 'maps' then
      execute 'create policy maps_owner on public.maps for all to authenticated
               using ((select auth.uid()) = user_id and (select auth.jwt() ->> ''aal'') = ''aal2'')
               with check ((select auth.uid()) = user_id and (select auth.jwt() ->> ''aal'') = ''aal2'')';
    else
      execute format('create policy %I on public.%I for all to authenticated
                      using ((select private.owns_map(map_id))) with check ((select private.owns_map(map_id)))',
                     t || '_owner', t);
    end if;
  end loop;
end $$;

-- ai_settings: the signed-in owner (aal2) may read and choose provider/model; hints are written by the Edge Function (service role)
alter table public.ai_settings enable row level security;
grant select on public.ai_settings to authenticated;
grant insert (user_id, provider, model), update (provider, model) on public.ai_settings to authenticated;
create policy ai_settings_owner on public.ai_settings for all to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2');
