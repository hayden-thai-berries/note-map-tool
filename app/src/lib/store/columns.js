/* Data file field -> table.column, for every kind of Entry. Pure data, no deps.
 * The round trip in save_map / load_map (ticket 02) reuses this; scripts/test-db-schema.mjs checks it against the
 * database and against every field found in data/*.json.
 *
 * Each kind: { table, fields: { dataField: 'column' | 'table.column' | { children: kindName } }, ... }
 *   - a plain 'column' lives in `table`; 'other_table.column' says the field is stored as rows in a child table;
 *   - `child: true` fields are lists of child Entries stored in their own table (listed under `children`).
 * Fields listed in `optional` may be absent in a Data file (stored as null / no rows). */
export const KINDS = {
  map: { table: 'maps', fields: { schemaVersion: 'schema_version', title: 'title', 'tickets.nextId': 'ticket_next_id', 'tickets.extra': 'ticket_extra', meta: 'meta' },
    lists: { departments: 'department', sheets: 'card', links: 'link', flows: 'flow', flowLinks: 'flowLink', 'tickets.items': 'ticket', removed: 'removal' }, optional: ['flowLinks'] },
  department: { table: 'departments', fields: { id: 'id', name: 'name', text: 'text', members: 'members', sections: 'functions' }, sort: 'sort', lists: { members: 'member', sections: 'function' }, optional: ['members'] },
  member: { table: 'members', fields: { id: 'id', name: 'name', role: 'role', email: 'email' }, sort: 'sort', optional: ['role', 'email'] },
  function: { table: 'functions', fields: { id: 'id', title: 'title', note: 'note' }, sort: 'sort' },
  card: { table: 'cards',
    fields: { id: 'id', kind: 'kind', name: 'name', departmentId: 'department_id', sectionId: 'function_id', owner: 'owner', details: 'details', crit: 'crit', url: 'url', note: 'note', type: 'type', usedBy: 'used_by', sort: 'sort', docs: 'card_docs' },
    lists: { docs: 'cardDoc' }, optional: ['type', 'usedBy', 'docs'] },
  cardDoc: { table: 'card_docs', fields: { label: 'label', url: 'url' }, pos: 'pos' },
  link: { table: 'links', fields: { id: 'id', fromId: 'from_card_id', fromName: 'from_name', toId: 'to_card_id', toName: 'to_name', label: 'label', sort: 'sort' }, optional: ['fromId', 'fromName', 'toId', 'toName'] },
  flow: { table: 'flows',
    fields: { id: 'id', sort: 'sort', title: 'title', every: 'every', note: 'note', layout: 'layout', brief: 'brief', draft: 'draft', teams: 'teams', unreadable: 'unreadable', steps: 'flow_steps', notes: 'flow_notes' },
    lists: { steps: 'step', notes: 'flowNote' }, optional: ['note', 'layout', 'brief', 'draft', 'notes'] },
  step: { table: 'flow_steps',
    fields: { id: 'id', sort: 'sort', team: 'team', title: 'title', day: 'day', sheetId: 'sheet_id', sheetName: 'sheet_name', ticket: 'ticket', note: 'note', standalone: 'standalone', kind: 'kind', shape: 'shape', x: 'x', y: 'y', w: 'w', h: 'h', triggers: 'step_arrows', backs: 'step_arrows' },
    lists: { triggers: 'arrow', backs: 'arrow' }, optional: ['sheetId', 'sheetName', 'standalone', 'kind', 'shape', 'x', 'y', 'w', 'h'] },
  arrow: { table: 'step_arrows', fields: { stepId: 'to_step_id', team: 'to_team', msg: 'msg' }, dir: { triggers: 'trigger', backs: 'back' }, pos: 'pos', optional: ['stepId', 'team'] },
  flowNote: { table: 'flow_notes', fields: { id: 'id', sort: 'sort', text: 'text', x: 'x', y: 'y', stepId: 'step_id' }, optional: ['stepId'] },
  flowLink: { table: 'flow_links', fields: { id: 'id', sort: 'sort', fromFlowId: 'from_flow_id', toFlowId: 'to_flow_id', label: 'label', fromStepId: 'from_step_id' }, optional: ['fromStepId'] },
  ticket: { table: 'tickets',
    fields: { id: 'id', title: 'title', type: 'type', status: 'status', owner: 'owner', url: 'url', targetId: 'target_card_id|target_department_id', targetRaw: 'target_raw', notes: 'notes', description: 'description', priority: 'priority', project: 'project', formerIds: 'former_ids', requestedBy: 'requested_by', requested: 'requested', decision: 'decision', blocked: 'blocked', updated: 'updated', sort: 'sort', log: 'ticket_logs' },
    lists: { log: 'ticketLog' }, optional: ['url', 'targetId', 'targetRaw', 'notes', 'description', 'priority', 'project', 'formerIds', 'requestedBy', 'requested', 'decision', 'blocked', 'log'] },
  ticketLog: { table: 'ticket_logs', fields: { date: 'date', start: 'start_time', end: 'end_time', hours: 'hours', note: 'note' }, pos: 'pos', optional: ['start', 'end'] },
  /* a Removed record: its own fields are columns of removals; `entry` is the removed Entry (a row of the table for `kind`) and
     `links` / `flowLinks` are the bundled Entries, all tagged with the same removal_id. */
  removal: { table: 'removals', fields: { id: 'id', kind: 'kind', label: 'label', removedAt: 'removed_at', flowId: 'flow_id', entry: 'removal_id', links: 'removal_id', flowLinks: 'removal_id' }, sort: 'sort', optional: ['flowId', 'links', 'flowLinks'],
    entryKind: { sheet: 'card', app: 'card', link: 'link', ticket: 'ticket', flow: 'flow', flowlink: 'flowLink', step: 'step', note: 'flowNote' } },
};
/* removable tables carry removal_id */
export const REMOVABLE = ['cards', 'links', 'flows', 'flow_steps', 'flow_notes', 'flow_links', 'tickets'];
