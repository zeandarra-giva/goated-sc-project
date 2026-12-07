// Server-side demo store. One in-memory state per server process (kept on globalThis so it
// survives hot reloads in `next dev`). It plays two systems:
//  1. A mock ServiceNow instance: incident records, served by /api/now/table/incident.
//  2. Scope: intake (waiting for the Proci), the queue, resolution codes and the API log.
// Nothing leaves this machine. "Reset demo" in the profile menu rebuilds the seed.
import type { ApiLogEntry, IntakeItem, Person, ResCode, ScopeState, SnowIncident, Tag, Ticket } from './types'
import { CALLERS, EERS_TEMPLATES, ISSUE_TEMPLATES, P1_TEMPLATES, SEED_CODES, SEED_ROSTER } from './catalog'
import { DAY, HOUR, isOpen, pickAssignee } from './rules'

const MIN = 6e4
const g = globalThis as unknown as { __scope?: ScopeState; __scopeSeq?: { inc: number; log: number } }

const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const hex = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
const snowTime = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19)
const PRIO = { '1': 'P1', '2': 'P2', '3': 'P3', '4': 'P4' } as const
const EERS_RE = /(^|[^a-z0-9])#?eers([^a-z0-9]|$)/i

function seq() {
  if (!g.__scopeSeq) g.__scopeSeq = { inc: 4821500, log: 0 }
  return g.__scopeSeq
}
const nextNumber = () => `INC00${++seq().inc}`

function makeIncident(tpl: { d: string; app: string; cat: string }, prio: SnowIncident['priority'], at: number): SnowIncident {
  return {
    sys_id: hex(), number: nextNumber(), short_description: tpl.d,
    description: `${tpl.d}. Reported by phone. User impact confirmed, no workaround yet.`,
    priority: prio, state: '1', caller_id: rnd(CALLERS), assignment_group: 'Solution Center', category: tpl.cat,
    cmdb_ci: tpl.app, assigned_to: '', close_code: '', close_notes: '', sys_created_on: snowTime(at), sys_updated_on: snowTime(at),
  }
}

function seed(): ScopeState {
  seq().inc = 4821500
  seq().log = 0
  const now = Date.now()
  const roster: Person[] = SEED_ROSTER.map((p) => ({ ...p }))
  const analysts = roster.filter((p) => p.accessRole === 'Analyst').map((p) => p.id)
  const lead = roster.find((p) => p.accessRole === 'Lead')!.id
  const proci = roster.find((p) => p.duty === 'Main Proci')!.id
  const codes: ResCode[] = SEED_CODES.map((c, i) => ({ ...c, archived: false, by: lead, at: now - (60 + i) * DAY, log: [{ at: now - (60 + i) * DAY, by: lead, what: 'logged' }] }))
  const incidents: SnowIncident[] = []
  const tickets: Ticket[] = []

  // History: ~60 tickets resolved over the last 30 days, each with the code that fixed it.
  for (let i = 0; i < 60; i++) {
    const tpl = i % 9 === 0 ? rnd(EERS_TEMPLATES) : rnd(ISSUE_TEMPLATES)
    const created = now - Math.random() * 30 * DAY - 6 * HOUR
    const inc = makeIncident(tpl, rnd(['3', '3', '4', '2']), created)
    const by = rnd(analysts)
    const resAt = created + (0.5 + Math.random() * 3.5) * HOUR
    // Most resolve with the usual code; a few with a neighbour, as in real life.
    const code = Math.random() < 0.85 ? tpl.code : rnd(SEED_CODES).code
    Object.assign(inc, { state: '6', assigned_to: by, close_code: code, close_notes: 'Resolved by Solution Center', sys_updated_on: snowTime(resAt) })
    incidents.push(inc)
    tickets.push({
      n: inc.number, sys_id: inc.sys_id, short: inc.short_description, app: inc.cmdb_ci, priority: PRIO[inc.priority], eers: EERS_RE.test(inc.short_description),
      createdAt: created, ingestedAt: created + 4 * MIN, approvedBy: proci, assignee: by, reason: 'Fewest open tickets', tag: 'Resolved',
      res: { code, by, at: resAt, note: '' },
      history: [{ at: created + 4 * MIN, by: proci, what: 'Approved into the queue' }, { at: created + 5 * MIN, by: 'Scope', what: `Assigned to ${by}` }, { at: resAt, by, what: `Resolved with ${code}` }],
    })
  }

  const state: ScopeState = {
    now, roster, tickets, intake: [], incidents, codes, apiLog: [],
    settings: { incSlaHours: 4, eersSlaHours: 1, critSlaHours: 0.5, mainProciGetsTickets: true },
  }

  // Today's open queue: 11 tickets of different ages, handed out by fair share.
  const ages = [235, 210, 190, 150, 120, 95, 80, 50, 35, 20, 12]
  for (const [i, ageMin] of ages.entries()) {
    const tpl = i === 4 ? EERS_TEMPLATES[0] : ISSUE_TEMPLATES[(i * 5) % ISSUE_TEMPLATES.length]
    const inc = makeIncident(tpl, i === 9 ? '2' : rnd(['3', '3', '4']), now - ageMin * MIN)
    incidents.push(inc)
    const it: IntakeItem = { number: inc.number, sys_id: inc.sys_id, receivedAt: now - ageMin * MIN, status: 'approved', eers: EERS_RE.test(inc.short_description), decidedBy: proci, decidedAt: now - (ageMin - 3) * MIN }
    state.intake.push(it)
    ingest(state, inc, it, proci, now - (ageMin - 3) * MIN)
  }
  const onHold = state.tickets.find((t) => t.tag === 'Assigned' && t.createdAt < now - 2 * HOUR)
  if (onHold) { onHold.tag = 'On Hold'; onHold.history.push({ at: now - 40 * MIN, by: onHold.assignee!, what: 'Tagged On Hold (waiting for user)' }) }

  // Waiting at intake: three incidents ServiceNow sent in the last few minutes.
  for (const [i, tpl] of [ISSUE_TEMPLATES[2], EERS_TEMPLATES[1], ISSUE_TEMPLATES[6]].entries()) {
    const at = now - (6 - i * 2) * MIN
    const inc = makeIncident(tpl, '3', at)
    incidents.push(inc)
    state.intake.push({ number: inc.number, sys_id: inc.sys_id, receivedAt: at, status: 'pending', eers: EERS_RE.test(inc.short_description) })
    log(state, { dir: 'in', method: 'POST', path: '/api/scope/intake', status: 202, summary: `ServiceNow pushed ${inc.number}: ${inc.short_description}`, body: inc }, at)
  }
  return state
}

export function db(): ScopeState {
  if (!g.__scope) g.__scope = seed()
  g.__scope.now = Date.now()
  return g.__scope
}
export function reset() { g.__scope = seed(); return g.__scope }

function log(s: ScopeState, e: Omit<ApiLogEntry, 'id' | 'at'>, at = Date.now()) {
  s.apiLog.unshift({ id: ++seq().log, at, ...e })
  s.apiLog.length = Math.min(s.apiLog.length, 120)
}
const nameOf = (s: ScopeState, id: string | null) => s.roster.find((p) => p.id === id)?.name || id || 'nobody'

// Scope → ServiceNow write-back (simulated): PATCH the mock record and log the call.
function patchSnow(s: ScopeState, sys_id: string, fields: Partial<SnowIncident>, why: string) {
  const inc = s.incidents.find((x) => x.sys_id === sys_id)
  if (!inc) return
  Object.assign(inc, fields, { sys_updated_on: snowTime(Date.now()) })
  log(s, { dir: 'out', method: 'PATCH', path: `/api/now/table/incident/${sys_id}`, status: 200, summary: `${inc.number}: ${why}`, body: fields })
}

function ingest(s: ScopeState, inc: SnowIncident, it: IntakeItem, by: string, at: number) {
  const eers = it.eers
  const t: Ticket = {
    n: inc.number, sys_id: inc.sys_id, short: inc.short_description, app: inc.cmdb_ci, priority: PRIO[inc.priority], eers,
    createdAt: Date.parse(inc.sys_created_on.replace(' ', 'T') + 'Z'), ingestedAt: at, approvedBy: by, assignee: null, reason: '', tag: 'Assigned',
    history: [{ at: it.receivedAt, by: 'ServiceNow', what: 'Received from ServiceNow' }, { at, by, what: 'Approved into the queue' }],
  }
  const pick = pickAssignee(t, s.roster, s.tickets, s.settings)
  t.assignee = pick.to
  t.reason = pick.reason
  t.history.push({ at, by: 'Scope', what: pick.to ? `Assigned to ${nameOf(s, pick.to)}: ${pick.reason}` : `Unassigned: ${pick.reason}` })
  s.tickets.push(t)
  return t
}

// ---------- ServiceNow mock ----------
export type SimKind = 'one' | 'p1' | 'eers' | 'burst'
export function createIncident(s: ScopeState, input: Partial<Pick<SnowIncident, 'short_description' | 'description' | 'priority' | 'cmdb_ci' | 'category' | 'caller_id'>> = {}, via = 'POST') {
  const tpl = input.short_description ? { d: input.short_description, app: input.cmdb_ci || 'Unknown CI', cat: input.category || 'Inquiry' } : rnd(ISSUE_TEMPLATES)
  const inc = makeIncident(tpl, (input.priority as SnowIncident['priority']) || rnd(['3', '3', '4', '2']), Date.now())
  if (input.description) inc.description = input.description
  if (input.caller_id) inc.caller_id = input.caller_id
  s.incidents.push(inc)
  log(s, { dir: 'in', method: via, path: '/api/now/table/incident', status: 201, summary: `ServiceNow created ${inc.number} (P${inc.priority})`, body: { short_description: inc.short_description, priority: inc.priority, cmdb_ci: inc.cmdb_ci } })
  // ServiceNow's outbound webhook (business rule) pushes it to Scope's intake.
  const it: IntakeItem = { number: inc.number, sys_id: inc.sys_id, receivedAt: Date.now(), status: 'pending', eers: EERS_RE.test(`${inc.short_description} ${inc.description}`) }
  s.intake.push(it)
  log(s, { dir: 'in', method: 'POST', path: '/api/scope/intake', status: 202, summary: `Webhook delivered ${inc.number} to Scope intake${it.eers ? ' (EERS keyword found)' : ''}`, body: inc })
  return inc
}
export function simulate(s: ScopeState, kind: SimKind) {
  if (kind === 'p1') { const t = rnd(P1_TEMPLATES); return [createIncident(s, { short_description: t.d, cmdb_ci: t.app, category: t.cat, priority: '1' }, 'POST')] }
  if (kind === 'eers') { const t = rnd(EERS_TEMPLATES); return [createIncident(s, { short_description: t.d, cmdb_ci: t.app, category: t.cat, priority: '2' }, 'POST')] }
  if (kind === 'burst') return Array.from({ length: 5 }, () => createIncident(s))
  return [createIncident(s)]
}

// ---------- Scope actions ----------
export type Action =
  | { type: 'approve'; number: string; by: string }
  | { type: 'reject'; number: string; by: string; note: string }
  | { type: 'approveAll'; by: string }
  | { type: 'simulate'; kind: SimKind }
  | { type: 'tag'; n: string; tag: Tag; by: string }
  | { type: 'resolve'; n: string; code: string; note: string; by: string }
  | { type: 'reassign'; n: string; to: string; by: string }
  | { type: 'rebalance'; by: string }
  | { type: 'inQueue'; id: string; on: boolean; by: string }
  | { type: 'duty'; id: string; duty: Person['duty']; by: string }
  | { type: 'codeSave'; code: Partial<ResCode> & { cause: string; sub: string; title: string }; by: string }
  | { type: 'codeArchive'; code: string; archived: boolean; by: string }
  | { type: 'reset' }

const canApprove = (s: ScopeState, by: string) => {
  const p = s.roster.find((x) => x.id === by)
  return !!p && (p.accessRole === 'Lead' || p.duty === 'Main Proci' || p.duty === 'Proci Backup')
}

export function apply(a: Action): { ok: true; msg: string } | { ok: false; error: string } {
  if (a.type === 'reset') { reset(); return { ok: true, msg: 'Demo data reset' } }
  const s = db()
  const now = Date.now()
  switch (a.type) {
    case 'simulate': {
      const made = simulate(s, a.kind)
      return { ok: true, msg: made.length === 1 ? `ServiceNow sent ${made[0].number}` : `ServiceNow sent ${made.length} incidents` }
    }
    case 'approve':
    case 'reject': {
      if (!canApprove(s, a.by)) return { ok: false, error: 'Only the Main Proci, the Proci Backup or a lead can approve intake' }
      const it = s.intake.find((x) => x.number === a.number)
      const inc = s.incidents.find((x) => x.number === a.number)
      if (!it || !inc) return { ok: false, error: `${a.number} isn't in intake` }
      if (it.status !== 'pending') return { ok: false, error: `${a.number} was already ${it.status}` }
      Object.assign(it, { status: a.type === 'approve' ? 'approved' : 'rejected', decidedBy: a.by, decidedAt: now, note: a.type === 'reject' ? a.note : undefined })
      if (a.type === 'reject') {
        log(s, { dir: 'out', method: 'NOTE', path: `/api/scope/intake/${a.number}`, status: 200, summary: `${a.number} rejected by ${nameOf(s, a.by)}: ${a.note || 'no reason given'}` })
        return { ok: true, msg: `${a.number} rejected` }
      }
      const t = ingest(s, inc, it, a.by, now)
      patchSnow(s, inc.sys_id, { state: '2', assigned_to: t.assignee ? nameOf(s, t.assignee) : '' }, `In Progress, assigned to ${nameOf(s, t.assignee)}`)
      return { ok: true, msg: `${a.number} → ${nameOf(s, t.assignee)}` }
    }
    case 'approveAll': {
      if (!canApprove(s, a.by)) return { ok: false, error: 'Only the Main Proci, the Proci Backup or a lead can approve intake' }
      const pend = s.intake.filter((x) => x.status === 'pending')
      for (const it of pend) apply({ type: 'approve', number: it.number, by: a.by })
      return { ok: true, msg: `Approved ${pend.length} ticket${pend.length === 1 ? '' : 's'} into the queue` }
    }
    case 'tag': {
      const t = s.tickets.find((x) => x.n === a.n)
      if (!t) return { ok: false, error: 'No such ticket' }
      t.tag = a.tag
      t.history.push({ at: now, by: a.by, what: `Tagged ${a.tag}` })
      patchSnow(s, t.sys_id, { state: a.tag === 'On Hold' ? '3' : '2' }, `state → ${a.tag === 'On Hold' ? 'On Hold' : 'In Progress'}`)
      return { ok: true, msg: `${t.n} tagged ${a.tag}` }
    }
    case 'resolve': {
      const t = s.tickets.find((x) => x.n === a.n)
      const c = s.codes.find((x) => x.code === a.code && !x.archived)
      if (!t) return { ok: false, error: 'No such ticket' }
      if (!c) return { ok: false, error: 'Pick an active resolution code' }
      t.tag = 'Resolved'
      t.res = { code: c.code, by: a.by, at: now, note: a.note }
      t.history.push({ at: now, by: a.by, what: `Resolved with ${c.code}${a.note ? `: ${a.note}` : ''}` })
      patchSnow(s, t.sys_id, { state: '6', close_code: c.code, close_notes: a.note || c.title }, `Resolved with ${c.code}`)
      return { ok: true, msg: `${t.n} resolved with ${c.code}` }
    }
    case 'reassign': {
      const t = s.tickets.find((x) => x.n === a.n)
      if (!t) return { ok: false, error: 'No such ticket' }
      t.assignee = a.to
      t.reason = `Moved by hand by ${nameOf(s, a.by)}`
      t.history.push({ at: now, by: a.by, what: `Moved to ${nameOf(s, a.to)}` })
      return { ok: true, msg: `${t.n} → ${nameOf(s, a.to)}` }
    }
    case 'rebalance': {
      // Hand out unassigned tickets and move tickets off people no longer in the queue,
      // then even out open counts (most loaded → least loaded) until the gap is at most 1.
      let moved = 0
      const inQ = new Set(s.roster.filter((p) => p.inQueue).map((p) => p.id))
      for (const t of s.tickets.filter((x) => isOpen(x) && (!x.assignee || !inQ.has(x.assignee)))) {
        const p = pickAssignee(t, s.roster, s.tickets.filter((x) => x !== t), s.settings)
        if (p.to && p.to !== t.assignee) { t.assignee = p.to; t.reason = `Rebalanced: ${p.reason}`; t.history.push({ at: now, by: a.by, what: `Rebalanced to ${nameOf(s, p.to)}` }); moved++ }
      }
      const pool = s.roster.filter((p) => p.inQueue && (s.settings.mainProciGetsTickets || p.duty !== 'Main Proci'))
      for (let guard = 0; guard < 50 && pool.length > 1; guard++) {
        const load = (id: string) => s.tickets.filter((x) => x.assignee === id && x.tag === 'Assigned' && !x.eers).length
        const sorted = [...pool].sort((x, y) => load(y.id) - load(x.id))
        const hi = sorted[0], lo = sorted[sorted.length - 1]
        if (load(hi.id) - load(lo.id) <= 1) break
        const t = s.tickets.filter((x) => x.assignee === hi.id && x.tag === 'Assigned' && !x.eers).sort((x, y) => y.ingestedAt - x.ingestedAt)[0]
        t.assignee = lo.id
        t.reason = `Rebalanced from ${nameOf(s, hi.id)} to even out the queue`
        t.history.push({ at: now, by: a.by, what: `Rebalanced to ${nameOf(s, lo.id)}` })
        moved++
      }
      return { ok: true, msg: moved ? `Moved ${moved} ticket${moved === 1 ? '' : 's'}` : 'Already balanced' }
    }
    case 'inQueue': {
      const p = s.roster.find((x) => x.id === a.id)
      if (!p) return { ok: false, error: 'No such person' }
      p.inQueue = a.on
      return { ok: true, msg: `${p.name} ${a.on ? 'is in' : 'left'} the queue` }
    }
    case 'duty': {
      const p = s.roster.find((x) => x.id === a.id)
      if (!p) return { ok: false, error: 'No such person' }
      if (a.duty !== 'Analyst') for (const o of s.roster) if (o.duty === a.duty) o.duty = 'Analyst'
      p.duty = a.duty
      return { ok: true, msg: `${p.name} is ${a.duty} today` }
    }
    case 'codeSave': {
      const d = a.code
      if (!d.title?.trim()) return { ok: false, error: 'Describe the fix' }
      const existing = d.code && s.codes.find((x) => x.code === d.code)
      if (existing) {
        Object.assign(existing, { title: d.title.trim(), steps: d.steps || '', runbook: d.runbook || '' })
        existing.log.push({ at: now, by: a.by, what: 'edited' })
        return { ok: true, msg: `${existing.code} saved` }
      }
      const prefix = `${d.cause}-${d.sub}-`
      const n = Math.max(0, ...s.codes.filter((c) => c.code.startsWith(prefix)).map((c) => Number(c.code.slice(prefix.length)) || 0)) + 1
      const code = prefix + String(n).padStart(2, '0')
      s.codes.push({ code, cause: d.cause, sub: d.sub, title: d.title.trim(), steps: d.steps || '', runbook: d.runbook || '', archived: false, by: a.by, at: now, log: [{ at: now, by: a.by, what: 'logged' }] })
      return { ok: true, msg: `${code} logged` }
    }
    case 'codeArchive': {
      const c = s.codes.find((x) => x.code === a.code)
      if (!c) return { ok: false, error: 'No such code' }
      c.archived = a.archived
      c.log.push({ at: now, by: a.by, what: a.archived ? 'archived' : 'restored' })
      return { ok: true, msg: `${c.code} ${a.archived ? 'archived' : 'restored'}` }
    }
  }
}
