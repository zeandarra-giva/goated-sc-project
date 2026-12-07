'use client'
// Dev panel (prototype only): put the queue in a known state to see the UI in it, and seed an
// end of day. Written by hand, not ported.
//
//   Queue state   Empty / Calm / Busy / Critical: loads a ServiceNow pull shaped like that (same path as
//                 Load ServiceNow export: ticketsImported), replacing what's in the queue.
//                 Critical has P1s and tickets untouched for days. Each is handed out as usual
//                 (Scope's automatic hand-out would do it anyway while someone is on shift).
//   End of day    A day's worth of work: today's tickets handed out across the team, most of them
//                 Resolved (with a resolution code), some Transferred or On Hold, and the rest
//                 still Assigned with a note. That fills the End-of-day report, each analyst's
//                 My queue, and the unfinished tickets in the handover to Budapest (the handover
//                 draft re-opens for today and is sent 5 minutes later unless sent sooner).
//
// Every action writes to the team's ops log like a real export or tag would: use it on test data.
import { S, Input } from './core'

const CHUNK = 150
const ISSUES = [
  'Account locked after password change', 'Unable to login - MFA prompt not received', 'VPN drops every few minutes',
  'Access request pending approval for 3 days', 'Shared mailbox not visible in Outlook', 'Password reset loop on self-service portal',
  'Cannot access SharePoint site - access denied', 'New joiner has no application access', 'Role missing after transfer to new team',
  'SSO error when opening the HR portal', 'Certificate expired warning on login page', 'Distribution list membership not updated',
  'Service account password expiring', 'Token not syncing with authenticator app', 'Leaver account still active',
]
const LOCATIONS = ['SAMPLE BUSINESS PARK A', 'SAMPLE BUSINESS PARK B', 'TEST TOWER 1', 'TEST TOWER 2', 'Remote Worker Lakeside']
const PRIO: Record<number, string> = { 1: '1 - Critical', 2: '2 - High', 3: '3 - Moderate', 4: '4 - Low' }
const NOTES = ['Called the user, no answer. Trying again after lunch.', 'Waiting for the access approver.', 'Needs the application team: chased by email.',
  'User on leave until tomorrow.', 'Reproduced; fix needs a change window.', 'Asked the user for a screenshot of the error.']
const STATE_KEY = 'scope-dev-state'
// Prototype: each sign-in starts from an empty queue, so the demo always begins with "no tickets
// yet" and Pull now (or the live feed) brings ServiceNow's queue in. On unless switched off here.
const FRESH_KEY = 'scope-dev-fresh-signin'
const freshOn = () => S.storage.get(FRESH_KEY) !== 'off'

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const Q = () => S.queue
let busy = ''

function numbers(n: number) {
  const taken = new Set<string>(Q().view().tickets.map((t: any) => t.n))
  const out: string[] = []
  while (out.length < n) {
    const x = `INC07${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
    if (!taken.has(x)) { taken.add(x); out.push(x) }
  }
  return out
}
// One export row. ageMin: since it was created; idleMin: since it was last touched.
function row(n: string, p: number, ageMin: number, idleMin: number, eers = false) {
  const now = Date.now()
  const opened = now - Math.round(ageMin) * 6e4
  return {
    n, opened, created: opened, updated: Math.max(opened, now - Math.round(idleMin) * 6e4), short: `${eers ? '#EERS ' : ''}${pick(ISSUES)} (simulated)`,
    priority: PRIO[p], p, state: 'New', group: Q().view().tickets.find((t: any) => t.group)?.group || 'SOLUTION CENTER', sn: '',
    createdBy: `XX${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`, location: pick(LOCATIONS), eers: eers ? 'EERS keyword in the description' : '',
  }
}
async function load(rows: any[], file: string) {
  const importId = S.uid('imp')
  const parts = Math.max(1, Math.ceil(rows.length / CHUNK))
  for (let k = 0; k < parts; k++) {
    if (!(await S.qm.send({ type: 'ticketsImported', importId, queue: 'inc', file, total: rows.length, part: k + 1, parts, rows: rows.slice(k * CHUNK, (k + 1) * CHUNK) }))) return null
  }
  return importId
}
// Anyone still without an owner (nobody on shift at this hour) goes round the active team.
async function spread(ns: string[]) {
  const q = Q()
  const tm = q.view().ticketMap
  const left = ns.filter((n) => tm.get(n) && !q.owner(tm.get(n)))
  const team = S.qm.roster.filter((p: any) => p.active !== false)
  if (!left.length || !team.length) return
  await S.qm.send({ type: 'ticketsAssigned', override: true, list: left.map((n, i) => ({ n, to: team[i % team.length].soeid, reason: 'Dev panel: end-of-day seed' })) })
}

// ---------- Queue states ----------
const STATES: Record<string, { label: string; hint: string; build: () => any[]; handOut: boolean }> = {
  empty: {
    label: 'Empty', hint: 'no tickets in the queue, as before the first pull of the day', handOut: false,
    build: () => [],
  },
  calm: {
    label: 'Calm', hint: '8 tickets, all fresh and handed out', handOut: true,
    build: () => numbers(8).map((n, i) => row(n, i % 3 ? 4 : 3, rand(10, 90), rand(2, 40))),
  },
  busy: {
    label: 'Busy', hint: '28 tickets, a third past the SLO', handOut: true,
    build: () => numbers(28).map((n, i) => { const late = i % 3 === 0; return row(n, i < 4 ? 2 : i % 4 ? 3 : 4, late ? rand(400, 700) : rand(20, 200), late ? rand(300, 480) : rand(5, 150), i === 5 || i === 17) }),
  },
  critical: {
    label: 'Critical', hint: '44 tickets, 3 P1s, most untouched for days, past the SLA', handOut: true,
    build: () => numbers(44).map((n, i) => { const old = i % 10 < 7; return row(n, i < 3 ? 1 : i < 12 ? 2 : 3, old ? rand(1500, 5000) : rand(60, 600), old ? rand(1440, 4300) : rand(250, 600), i % 9 === 4) }),
  },
}
async function setState(id: string, quiet = false) {
  const st = STATES[id]
  if (!st || busy) return
  busy = id; S.render()
  const rows = st.build()
  const importId = await load(rows, `Dev panel: ${st.label} queue (simulated)`)
  if (importId && st.handOut) await Q().handOut(importId)
  busy = ''
  if (importId) { S.storage.set(STATE_KEY, id); if (!quiet) S.dispatch({ type: 'toast', text: rows.length ? `Queue is now ${st.label}: ${rows.length} tickets` : 'Queue is now empty: no tickets yet' }) }
  S.render()
}

// ---------- End of day ----------
async function seedEod() {
  if (busy) return
  busy = 'eod'; S.render()
  try {
    const q = Q()
    const st = q.view().settings
    const now = Date.now()
    const start = q.at(now, st['early.start'])
    const span = Math.max(60, (Math.min(now, q.at(now, st['late.end'])) - start) / 6e4) // minutes of the shift so far
    const ns = numbers(22)
    // Today's tickets, created through the shift. They replace the queue, so the day reads clean.
    const fresh = ns.map((n, i) => { const age = Math.max(5, (now - start) / 6e4 - (span * i) / ns.length); return row(n, i === 2 ? 2 : i % 5 ? 3 : 4, age, Math.min(age, rand(5, 60)), i === 7) })
    const importId = await load(fresh, 'Dev panel: end of day (simulated)')
    if (!importId) return
    await q.handOut(importId)
    await spread(ns)
    // What each owner did with them today.
    const tm = q.view().ticketMap
    const codes = (q.view().codes || []).filter((c: any) => !c.archived)
    const pool = codes.length ? codes : (S.RESOLUTION_CODES || [])
    let done = 0, left = 0
    for (let i = 0; i < ns.length; i++) {
      const t = tm.get(ns[i])
      const by = t && q.owner(t)
      if (!by) continue
      const r = i % 20
      if (r < 11 && pool.length) {
        const c = pool[i % pool.length]
        await S.qm.send({ by, type: 'ticketTag', n: t.n, tag: 'Resolved', res: { code: c.code, cause: c.cause, sub: c.sub, title: c.title, runbook: c.runbook || '', isNew: false, category: c.cause, symptom: t.short, impact: 'Single user', diagNote: '', fix: c.fix || c.title, validated: true, validNote: '', fcr: i % 3 !== 0, transfers: 0, escalatedTo: '', breachCode: '', closeNote: 'Resolved (simulated end of day)' } })
        done++
      } else if (r < 13) { await S.qm.send({ by, type: 'ticketTag', n: t.n, tag: 'Transferred' }); done++ }
      else if (r < 15) { await S.qm.send({ by, type: 'ticketTag', n: t.n, tag: 'On Hold' }); done++ }
      else { await S.qm.send({ by, type: 'ticketNote', n: t.n, text: pick(NOTES) }); left++ }
    }
    if (S.autoHandover) S.autoHandover.reopenToday()
    S.dispatch({ type: 'toast', text: `End of day seeded: ${done} done, ${left} unfinished. See Reports → End of day, My queue and Handover` })
  } finally {
    busy = ''
    S.render()
  }
}

// "Start over": an empty queue, the live feed off and reset, today's handover draft re-opened.
async function startOver() {
  if (busy) return
  if (S.liveFeed) S.liveFeed.reset()
  await setState('empty', true)
  if (S.autoHandover) S.autoHandover.reopenToday()
  S.storage.set(STATE_KEY, '')
  S.dispatch({ type: 'toast', text: 'Started over: the queue is empty and the feed is off. Use Pull now to bring tickets in.' })
}

function onSignIn() {
  if (!freshOn()) return
  // After the sign-in's own events, so the empty pull is the latest thing in the log.
  setTimeout(async () => {
    if (!S.qm.me() || !S.schedule || !S.schedule.real()) return
    const open = S.queue.view().tickets.some((t: any) => t.inLatest)
    if (open) await setState('empty', true)
    S.dispatch({ type: 'toast', text: 'Fresh start: no tickets yet. Use Pull now in the Dev panel to bring in ServiceNow\'s queue.' })
  }, 1200)
}

function panel() {
  const real = S.schedule && S.schedule.real() && S.qm.me()
  const cur = S.storage.get(STATE_KEY)
  return <>
    <div className="row dev-row"><span className="eyebrow">Queue</span><span className="spacer" />
      <button className="btn sm danger" data-click="dev.startOver" disabled={!real || !!busy} title="Clear every ticket, switch the feed off, reset the handover draft">{S.icon('refresh', 14)}Clear queue</button></div>
    <div className="seg" role="group" aria-label="Queue state">{Object.entries(STATES).map(([id, st]) => <button key={id} aria-pressed={cur === id} title={st.hint} data-click="dev.state" data-v={id} disabled={!real || !!busy}>{busy === id ? '…' : st.label}</button>)}</div>
    <div className="row dev-row">
      <span className="small">Empty queue at sign-in</span><span className="spacer" />
      <label className="switch" title="Each sign-in starts with no tickets; Pull now brings them in"><Input type="checkbox" role="switch" checked={freshOn()} aria-label="Empty queue at sign-in" data-change="dev.fresh" /><span className="switch-track"><span className="switch-thumb" /></span></label>
    </div>
    <button className="btn sm" style={{ alignSelf: 'flex-start' }} data-click="dev.eod" disabled={!real || !!busy} title="Today's tickets worked by the team: fills End of day, My queue and the handover">{S.icon('clock', 14)}{busy === 'eod' ? 'Seeding…' : 'Seed end of day'}</button>
  </>
}

S.on({
  'dev.state': (el: HTMLElement) => setState(String(el.dataset.v)),
  'dev.eod': () => seedEod(),
  'dev.startOver': () => startOver(),
  'dev.fresh': () => { S.storage.set(FRESH_KEY, freshOn() ? 'off' : 'on'); S.render() },
})
S.devStates = { panel, setState, seedEod, onSignIn, startOver }
