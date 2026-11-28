/* Generate a Flow from a brief: what is sent to the AI, and how its answer is checked. Pure functions, shared by every platform
 * (the page builds the request and checks the answer; the Platform only adds the key and calls the configured provider).
 *
 * Sent: the brief and the draft the user typed, the Department names and descriptions, the Function titles and descriptions, and the names of
 * the Sheets and Apps on the map. Never sent: member names or emails, tickets, time logs, documentation links, other flows, removed entries, other maps.
 * Every text is also stripped of email addresses and ticket ids before it leaves. */
export const MAX_TEXT_CHARS = 8000, MAX_OUT_TOKENS = 4000;
const MAX_STEPS = 40, MAX_TEAMS = 12, MAX_NOTES = 8;
const KINDS = ['step', 'start', 'end', 'decision'], DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], CHARTS = ['swimlane', 'flowchart', 'waterfall', 'entity'];
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, TICKET = /\b[A-Z]{1,2}\d{8}\.\d{2,4}\b/g;

/* a message that is safe to show the user (never contains a key) */
export class AiError extends Error {}

export const SYSTEM = `You turn a short description into a diagram, as JSON only (no prose, no code fences). First choose the chart type that suits it best:
- "swimlane": a process where work is handed over between several teams (a lane per team).
- "flowchart": a process run by one person or team, with steps and yes/no decisions, in one column.
- "waterfall": phases or stages that run one after another, each starting when the previous one ends.
- "entity": things and how they relate (a data model): each step is an entity, and the arrows are relationships.
Shape:
{"chart": "swimlane", "reason": "one short sentence on why this chart type", "teams": ["Sales", "Finance"],
 "steps": [{"team": "Sales", "title": "Send the quote", "kind": "start|step|decision|end", "day": null, "sheet": null, "note": "",
            "waits": [{"on": 0, "msg": "what is handed over"}]}],
 "notes": [{"text": "an assumption or open question", "step": null}]}
For an "entity" chart each step is an entity: "title" is its name, "lines" is a list of its fields or a short description (at most 8 lines), "team" is not needed, "kind" is not used, and each "waits" entry is a relationship to an earlier entity, with "msg" such as "1 to many".
Rules:
- Use at most 40 steps and 12 teams. For swimlane a step belongs to the team that does it; prefer the Department names given. For flowchart and waterfall still name a team (or "General").
- "waits" lists the earlier steps (by 0-based index) this step waits on. Every step except the first and any second start should wait on at least one earlier step. "on" must be smaller than the step's own index.
- Mark the first step "start" and the last "end" only when the description makes the beginning and end clear. A "decision" step is a yes/no question; its outgoing arrows (steps that wait on it) use the msg "Yes" and "No".
- "sheet" must be copied exactly from the list of sheets and apps you are given, or null. Never invent a sheet.
- Do not guess. Put anything you assumed, and any question the description leaves open, into "notes" (use "step" for the step index it is about, or null).
- Keep titles short. Use the user's language.`;

export const SYSTEM_EDIT = `You edit an existing business-process flow diagram, as JSON only (no prose, no code fences).
You get the current flow (its steps are numbered from 0, each with the steps it waits on), the user's instruction, and the sheets and apps on the map.
Answer with the COMPLETE flow after the change, in this shape:
{"chart": "swimlane", "reason": "one short sentence", "summary": "what you changed, in one sentence", "teams": ["Sales", "Finance"],
 "steps": [{"was": 0, "team": "Sales", "title": "Send the quote", "kind": "start|step|decision|end", "day": null, "sheet": null, "note": "",
            "waits": [{"on": 0, "msg": "what is handed over"}]}],
 "notes": [{"text": "an assumption or open question", "step": null}]}
Rules:
- "was" is the number the step has in the CURRENT flow. Every step you keep must have its "was" and keep its words unless the instruction asks to change them. A step with no "was" (or null) is new. A current step you leave out is deleted. Keep the kept steps in their current order.
- "waits" are the steps this step waits on, by 0-based index in YOUR new list (not the old numbers); "on" must be smaller than the step's own index. Keep existing arrows unless the instruction changes them. A decision's outgoing arrows use the msg "Yes" and "No".
- At most 40 steps and 12 teams. "sheet" must be copied exactly from the list given, or null; never invent one.
- If the current flow is a free canvas (it says so), there are no lanes and no "earlier": a step may wait on ANY other step, before or after it in your list ("on" just must not be its own index). An entity diagram's steps are entities: keep "title" as the name and give the description as "lines" (a list), and arrows are relationships whose "msg" is such as "1 to many".
- "notes" are only NEW notes (assumptions, open questions). Do not repeat notes that already exist.
- Change only what the instruction asks for. If it is unclear, change nothing and say so in "summary".`;

/* Strip what must never leave: email addresses and ticket ids. */
export const clean = (text) => String(text ?? '').replace(EMAIL, '[email removed]').replace(TICKET, '[ticket]');
const isInt = (v) => Number.isInteger(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, limit) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, limit) : '');
const multi = (v, limit) => (typeof v === 'string' ? v.split('\n').filter((l) => l.trim()).map((l) => l.replace(/[ \t]+/g, ' ').trim()).join('\n').slice(0, limit) : '');
/* an entity's description lines: a list of short texts, one per line (a single text is split on line breaks) */
const lines = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).slice(0, 8).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 80)).join('\n');

export function checkLength(texts) {
  for (const [name, t] of Object.entries(texts)) if (t != null && t.length > MAX_TEXT_CHARS) throw new AiError(`The ${name} is too long (${t.length} characters; the limit is ${MAX_TEXT_CHARS}).`);
}

/* Department, Function and sheet names from the open map's Data file */
export function mapContext(data) {
  const departments = (data?.departments || []).map((dep) => ({
    name: clean(dep.name || ''), text: (dep.text || []).map(clean),
    functions: (dep.sections || []).filter((s) => s.title || s.note).map((s) => ({ title: clean(s.title || ''), note: clean(s.note || '') })),
  }));
  return { departments, sheets: (data?.sheets || []).filter((s) => s.name).map((s) => clean(s.name)) };
}

export function buildUserMessage(title, brief, draft, ctx) {
  const out = ['Flow title: ' + clean(title), '', 'Brief:', clean(brief) || '(none)', '', 'Rough draft of the steps:', clean(draft) || '(none)'];
  if (ctx.departments.length) {
    out.push('', 'Departments and what they do:');
    for (const d of ctx.departments) {
      out.push('- ' + d.name + (d.text.length ? ': ' + d.text.join(' ') : ''));
      for (const f of d.functions) out.push('    * ' + f.title + (f.note ? ': ' + f.note : ''));
    }
  }
  out.push('', 'Sheets and apps on the map (use these names exactly, or null):', ctx.sheets.join(', ') || '(none)');
  return out.join('\n');
}

/* The flow the page says is open, reduced to the fields the AI needs. Anything else (tickets, ids, positions, arrows sent back) is dropped. */
export function currentFlow(raw) {
  const free = isObj(raw) && raw.layout === 'free';
  if (!isObj(raw) || !Array.isArray(raw.steps) || !raw.steps.length || raw.steps.length > MAX_STEPS) throw new AiError('There is no flow to change yet. Use Generate flow on an empty flow first.');
  const n = raw.steps.length;
  const steps = raw.steps.map((st, i) => {
    if (!isObj(st)) throw new AiError('The flow could not be read.');
    const waits = (st.waits || []).filter((w) => isObj(w) && isInt(w.on) && (free ? w.on >= 0 && w.on < n && w.on !== i : w.on >= 0 && w.on < i)).map((w) => ({ on: w.on, msg: clean(text(w.msg, 80)) }));
    return { n: i, team: clean(text(st.team, 60)), title: clean(text(st.title, 140)), kind: KINDS.includes(st.kind) ? st.kind : 'step', day: DAYS.includes(st.day) ? st.day : null, sheet: clean(text(st.sheet, 100)) || null, note: clean(multi(st.note, 400)), waits };
  });
  return { steps, free };
}

/* The whole request, ready for the Platform to send: { system, user, maxTokens } plus what parseAnswer needs. Throws AiError. */
export function buildRequest({ title, brief, draft, instruction, flow }, data) {
  [brief, draft, title] = [brief, draft, title].map((x) => (typeof x === 'string' ? x : ''));
  const ctx = mapContext(data);
  if (instruction !== undefined && instruction !== null) {
    if (typeof instruction !== 'string' || !instruction.trim()) throw new AiError('Type the change you want first.');
    checkLength({ instruction, brief });
    const { steps, free } = currentFlow(flow);
    const user = buildUserMessage(title, brief, '', ctx) + (free ? '\n\nThe current flow is a FREE CANVAS (no lanes; arrows may point in any direction).' : '') + '\n\nCurrent flow (JSON):\n' + JSON.stringify(steps) + '\n\nInstruction:\n' + clean(instruction);
    return { system: SYSTEM_EDIT, user, maxTokens: MAX_OUT_TOKENS, sheets: ctx.sheets, current: steps.length, free };
  }
  if (!brief.trim() && !draft.trim()) throw new AiError('Write a brief or a rough draft first, so the AI has something to work from.');
  checkLength({ brief, draft });
  return { system: SYSTEM, user: buildUserMessage(title, brief, draft, ctx), maxTokens: MAX_OUT_TOKENS, sheets: ctx.sheets, current: null, free: false };
}

/* The AI's reply -> a checked flow, or AiError. Unknown sheet names are kept as plain text and listed in `unknownSheets`. */
export function parseAnswer(raw, sheetNames, currentCount = null, free = false) {
  let s = String(raw ?? '').trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(s);
  if (fence) s = fence[1].trim();
  if (!s.startsWith('{')) { const a = s.indexOf('{'), b = s.lastIndexOf('}'); s = a >= 0 && a < b ? s.slice(a, b + 1) : s; }
  let j;
  try { j = JSON.parse(s); } catch { throw new AiError('The AI did not answer with a flow I can read. Nothing was changed; try again.'); }
  if (!isObj(j) || !Array.isArray(j.steps) || !j.steps.length) throw new AiError("The AI's answer had no steps. Nothing was changed; try again or add more detail to the brief.");
  if (j.steps.length > MAX_STEPS) throw new AiError(`The AI made ${j.steps.length} steps; the limit is ${MAX_STEPS}. Nothing was changed; ask for a smaller flow.`);
  const chart = CHARTS.includes(j.chart) ? j.chart : 'swimlane', known = new Map(sheetNames.map((n) => [n.toLowerCase(), n]));
  const teams = [], steps = [], unknown = [];
  j.steps.forEach((st, i) => {
    if (!isObj(st)) throw new AiError(`The AI's step ${i + 1} was not understood. Nothing was changed.`);
    const entity = chart === 'entity' && !currentCount;
    const team = text(st.team, 60) || (entity || free ? 'General' : ''), title = text(st.title, 140);
    if (!team || !title) throw new AiError(`The AI's step ${i + 1} has no team or no title. Nothing was changed.`);
    if (!teams.some((t) => t.toLowerCase() === team.toLowerCase())) teams.push(team);
    const kind = entity ? 'step' : KINDS.includes(st.kind) ? st.kind : 'step', waits = [];
    for (const w of st.waits || []) {
      const on = isObj(w) ? w.on : null;
      if (isInt(on) && (free ? on >= 0 && on < j.steps.length && on !== i : on >= 0 && on < i) && !waits.some((x) => x.on === on)) waits.push({ on, msg: text(w.msg, 80) });
    }
    const was = currentCount && isInt(st.was) && st.was >= 0 && st.was < currentCount && !steps.some((x) => x.was === st.was) ? st.was : null;
    let sheet = null, sheetName = null;
    const rawSheet = text(st.sheet, 100);
    if (rawSheet) { if (known.has(rawSheet.toLowerCase())) sheet = known.get(rawSheet.toLowerCase()); else { sheetName = rawSheet; unknown.push(rawSheet); } }
    const item = { was, team, title, kind: currentCount ? kind : kind === 'step' ? null : kind, day: DAYS.includes(st.day) ? st.day : null, sheet, sheetName,
      note: entity || (currentCount && 'lines' in st) ? lines(st.lines) : text(st.note, 400), waits };
    if (currentCount) for (const k of ['kind', 'day', 'note', 'sheet']) if (!(k in st) && !(k === 'note' && 'lines' in st)) { delete item[k]; if (k === 'sheet') delete item.sheetName; } // in an edit, a field the AI left out means "unchanged"
    steps.push(item);
  });
  if (teams.length > MAX_TEAMS) throw new AiError(`The AI used ${teams.length} teams; the limit is ${MAX_TEAMS}. Nothing was changed; ask for fewer teams.`);
  const notes = [];
  for (const n of (Array.isArray(j.notes) ? j.notes : []).slice(0, MAX_NOTES)) {
    const t = text(isObj(n) ? n.text : null, 300), at = isObj(n) ? n.step : null;
    if (t) notes.push({ text: t, step: isInt(at) && at >= 0 && at < steps.length ? at : null });
  }
  return { chart, reason: text(j.reason, 200), teams, steps, notes, summary: text(j.summary, 300), unknownSheets: [...new Set(unknown)].sort() };
}
