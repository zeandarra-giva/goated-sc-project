'use client'
// Automatic shift handover (follow-the-sun with Budapest). Written by hand, not ported.
//
// Before, each shift wrote its handover by hand and the call between the teams was where it was
// given and received. Now Scope does both halves and the call only verifies them:
//
//   Handing over to Budapest  All of our shift's unfinished tickets (open, still Assigned) are
//                             gathered on the Handover page all day, with a suggested report built
//                             from today's queue. Anyone can untick a ticket or edit the report.
//                             When our Late shift ends, Scope sends it (handoverAdd, dir out, auto).
//   Received from Budapest    Their handover arrives the same way at the start of our Early shift:
//                             the tickets they left us and their templated report (dir in, auto).
//                             Budapest doesn't run this Scope yet, so in the prototype it's
//                             simulated from the Dev panel (and with the live feed on).
//
// After the call, someone marks each one "Verified on call" (handoverAck). The ported log below
// still lists every handover, including the ones logged by hand.
import { S, TextArea, Input } from './core'

const US = 'Manila'
const THEM = 'Budapest'
const DRAFT_KEY = 'scope-ho-draft'
const BUSY_AT = 25 // tickets in a day from which the suggested report calls the shift Busy

const Q = () => S.queue
const H = () => S.handover
const now = () => Date.now()
const today = (t = now()) => Q().dayOf(t)
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const fmtT = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
// The Dev panel's end-of-day seed re-opens today's outgoing handover: one sent before it no
// longer counts, and the new one goes 5 minutes later unless someone sends it sooner.
const EPOCH_KEY = 'scope-ho-epoch'
function epoch() { try { const e = JSON.parse(S.storage.get(EPOCH_KEY) || 'null'); return e && e.day === today() ? e.at : 0 } catch { return 0 } }
const autoId = (dir: string, day = today()) => `ho-auto-${dir}-${day}${dir === 'out' && epoch() ? `-${epoch()}` : ''}`

// ---------- The draft (this browser): ticked-off tickets and an edited report, per day ----------
function draft() {
  let d: any = {}
  try { d = JSON.parse(S.storage.get(DRAFT_KEY) || '{}') } catch {}
  if (d.day !== today()) d = { day: today(), skip: [], text: null }
  return d
}
const saveDraft = (d: any) => { S.storage.set(DRAFT_KEY, JSON.stringify(d)); S.render() }

// ---------- Times ----------
function times(t = now()) {
  const st = Q().view().settings
  return { earlyStart: Q().at(t, st['early.start']), lateEnd: Q().at(t, st['late.end']) }
}
const todays = (dir: string) => H().view().all.find((h: any) => h.dir === dir && Q().dayOf(h.at) === today() && (dir !== 'out' || h.at >= epoch()))
// When ours goes: at the end of the Late shift (or 5 minutes after a Dev end-of-day seed).
const sendAt = () => Math.max(times().lateEnd, epoch() ? epoch() + 5 * 60e3 : 0)

// ---------- The suggested report ----------
function todayStats() {
  const q = Q()
  const v = q.view()
  const day = today()
  const s = v.settings
  const came = v.tickets.filter((t: any) => t.firstSeen && q.dayOf(t.firstSeen) === day && (t.lastQueue || 'inc') === 'inc')
  const doneToday = (tag: string) => v.tickets.filter((t: any) => t.tag === tag && t.tagAt && q.dayOf(t.tagAt) === day).length
  const open = v.tickets.filter((t: any) => q.isOpen(t))
  return {
    came: came.length, resolved: doneToday('Resolved'), transferred: doneToday('Transferred'),
    onHold: open.filter((t: any) => t.tag === 'On Hold').length,
    p12: open.filter((t: any) => t.p && t.p <= 2), eers: open.filter((t: any) => t.eers),
    pastSlo: open.filter((t: any) => q.queueHealth(t, s).sloBreached),
  }
}
// What needs the next team first: P1/P2, past the SLO or EERS, with the owner's last note.
function attention(list: any[]) {
  const q = Q()
  const s = q.view().settings
  return list.filter((t) => (t.p && t.p <= 2) || t.eers || q.queueHealth(t, s).sloBreached)
}
function ticketLine(t: any) {
  const q = Q()
  const h = q.queueHealth(t, q.view().settings)
  const o = q.owner(t)
  const note = t.notes && t.notes.length ? t.notes[t.notes.length - 1].text : ''
  return `- ${t.n} · P${t.p || '?'} · ${t.short || '—'}${o ? ` · with ${q.nameOf(o)}` : ''} · ${q.fmtHm(h.age)} in queue${h.slaBreached ? ' · past SLA' : h.sloBreached ? ' · past SLO' : ''}${note ? ` · last note: "${note.slice(0, 140)}"` : ''}`
}
function suggested(tickets: any[]) {
  const st = todayStats()
  const att = attention(tickets)
  const load = st.came >= BUSY_AT ? 'Busy' : 'Quiet'
  const lines = [
    `${US} → ${THEM} handover, ${new Date().toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}.`,
    `${load} shift: ${plural(st.came, 'ticket')} came in, ${st.resolved} resolved, ${st.transferred} transferred, ${st.onHold} on hold.`,
    tickets.length ? `${plural(tickets.length, 'unfinished ticket')} handed over to you (listed below).` : 'Nothing unfinished: every ticket from our shift is resolved, transferred or on hold.',
    att.length ? `\nPlease pick these up first:\n${att.map(ticketLine).join('\n')}` : '',
    st.p12.length && !att.length ? `\nOpen P1/P2: ${st.p12.map((t: any) => t.n).join(', ')}` : '',
    st.onHold ? `\nOn hold, waiting on the user or a vendor: ${st.onHold}. They stay with their owners.` : '',
  ]
  return {
    load, td: st.came, text: lines.filter(Boolean).join('\n'),
    fields: [
      { k: 'Came in today', v: String(st.came) },
      { k: 'Resolved / transferred', v: `${st.resolved} / ${st.transferred}` },
      { k: 'On hold', v: String(st.onHold) },
      { k: 'P1/P2 open', v: st.p12.length ? st.p12.map((t: any) => t.n).join(', ') : 'None' },
      { k: 'Past SLO', v: String(st.pastSlo.length) },
    ],
  }
}

// The outgoing handover as it stands: tickets still ticked, the report (edited or suggested).
function outgoing() {
  const d = draft()
  const all = H().toHandOver()
  const tickets = all.filter((t: any) => !d.skip.includes(t.n))
  const sug = suggested(tickets)
  return { all, tickets, sug, text: d.text ?? sug.text, edited: d.text != null, d }
}

// ---------- Sending ----------
let sending = false
async function sendOut(auto: boolean) {
  if (sending || todays('out')) return
  sending = true
  const q = Q()
  const o = outgoing()
  const ok = await S.qm.send({
    type: 'handoverAdd', id: autoId('out'), eid: autoId('out'), dir: 'out', auto: true, team: THEM,
    contact: `${THEM} team`, giver: '', load: o.sug.load, td: o.sug.td, fields: o.sug.fields, text: o.text,
    tickets: o.tickets.map((t: any) => ({ n: t.n, short: t.short || '', priority: t.priority || '', owner: q.owner(t) || '', tag: t.tag })),
  })
  sending = false
  if (ok) S.dispatch({ type: 'toast', text: `${auto ? 'Shift ended: handover' : 'Handover'} sent to ${THEM} with ${plural(o.tickets.length, 'unfinished ticket')}. Verify it on the call.` })
}

// Budapest's handover to us. Simulated until Budapest runs Scope: the tickets they "left" are
// the open backlog (created before our Early shift), most urgent first.
const BUD_NOTES = [
  'User asked for a callback after 09:00 their time.', 'Waiting for the access approver; chased once.',
  'Reproduced, needs a fix from the application team.', 'Password reset done, user to confirm sign-in.',
  'Vendor case raised, no reply yet.', 'Tried to call twice, no answer.',
]
// Budapest's tickets aren't in our ServiceNow queue yet: they come in when we verify the handover.
const SIM_ISSUES = ['Password reset loop on self-service portal', 'VPN drops every few minutes', 'Shared mailbox not visible in Outlook',
  'Access request pending approval for 3 days', 'SSO error when opening the HR portal', 'Token not syncing with authenticator app']
const PRIO = ['3 - Moderate', '3 - Moderate', '2 - High', '4 - Low']
async function simulateIn(manual = true) {
  if (!manual && todays('in')) return
  const q = Q()
  const taken = new Set<string>(q.view().tickets.map((t: any) => t.n))
  const count = 2 + Math.floor(Math.random() * 4)
  const left: any[] = []
  while (left.length < count) {
    const n = `INC06${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
    if (taken.has(n)) continue
    taken.add(n)
    left.push({ n, short: `${SIM_ISSUES[(left.length + count) % SIM_ISSUES.length]} (simulated)`, priority: PRIO[left.length % PRIO.length] })
  }
  const pick = (i: number) => BUD_NOTES[(i + left.length) % BUD_NOTES.length]
  const busy = Math.random() < 0.4
  const text = [
    `${THEM} → ${US} handover.`,
    `${busy ? 'Busy' : 'Quiet'} shift on our side. ${plural(left.length, 'ticket')} left with you:`,
    ...left.map((t: any, i: number) => `- ${t.n} · ${t.priority} · ${t.short} · ${pick(i)}`),
    '\nNo major incidents open. Call us if anything above is unclear.',
  ].join('\n')
  const id = manual ? S.uid('ho') : autoId('in')
  const ok = await S.qm.send({
    type: 'handoverAdd', id, eid: id, dir: 'in', auto: true, team: THEM,
    giver: THEM.toUpperCase(), contact: '', load: busy ? 'Busy' : 'Quiet', td: 8 + Math.floor(Math.random() * 20),
    fields: [{ k: 'Major incidents', v: 'None open' }, { k: 'Vendor cases open', v: String(Math.floor(Math.random() * 3)) }, { k: 'Source', v: `${THEM} Scope (simulated)` }],
    text, tickets: left.map((t: any) => ({ ...t, owner: '', tag: '' })),
  })
  if (ok) S.dispatch({ type: 'toast', text: `${THEM}'s handover arrived with ${plural(left.length, 'ticket')}. Verify it on the call to take them.` })
}

// ---------- Verified: the tickets they left us go into our queue ----------
// Tickets already in our queue are left as they are; the others are added the way an export
// would add them (the queue as it is, plus these), then everything waiting is handed out.
const FIELDS = ['n', 'opened', 'created', 'updated', 'short', 'priority', 'p', 'state', 'group', 'sn', 'createdBy', 'location', 'eers']
async function afterVerify(id: string) {
  const h = H().view().all.find((x: any) => x.id === id)
  if (!h || h.dir !== 'in' || !h.tickets.length) return
  const q = Q()
  const v = q.view()
  const tm = v.ticketMap
  const missing = h.tickets.filter((x: any) => { const t = tm.get(x.n); return !t || !t.inLatest })
  let importId: string | null = null
  if (missing.length) {
    const group = v.tickets.find((t: any) => t.group)?.group || 'SOLUTION CENTER'
    const rows: any[] = v.tickets.filter((t: any) => t.inLatest && (t.lastQueue || 'inc') === 'inc').map((t: any) => { const r: any = {}; for (const f of FIELDS) r[f] = t[f] ?? ''; return r })
    for (const x of missing) {
      const opened = h.at - 3 * 3600e3
      rows.push({ n: x.n, opened, created: opened, updated: h.at, short: x.short || '', priority: x.priority || '', p: Number(String(x.priority).match(/^\d/)?.[0]) || 3, state: 'New', group, sn: '', createdBy: '', location: '', eers: /#?EERS/i.test(x.short || '') ? 'EERS keyword in the description' : '' })
    }
    importId = S.uid('imp')
    const parts = Math.max(1, Math.ceil(rows.length / 150))
    for (let k = 0; k < parts; k++) {
      if (!(await S.qm.send({ type: 'ticketsImported', importId, queue: 'inc', file: `Handover from ${THEM} (${H().label(h)})`, total: rows.length, part: k + 1, parts, rows: rows.slice(k * 150, (k + 1) * 150) }))) return
    }
  }
  const p = await q.handOut(importId)
  const given = p ? p.list.length : 0
  S.dispatch({ type: 'toast', text: `${plural(h.tickets.length, 'ticket')} from ${THEM} ${missing.length ? `added to our queue` : 'already in our queue'}${given ? `, ${given} handed out` : ''}` })
}

// The clock: send ours once the Late shift has ended (same day only), and with the simulated
// live feed on, let Budapest's arrive at our Early start. Deterministic ids mean two open
// browsers can't send it twice.
function tick() {
  if (!S.qm || !S.qm.me() || !S.schedule || !S.schedule.real() || !S.handover) return
  const t = now()
  const { earlyStart } = times(t)
  if (t >= sendAt() && !todays('out')) sendOut(true)
  if (S.liveFeed && S.liveFeed.on() && t >= earlyStart && !todays('in')) simulateIn(false)
}
setInterval(tick, 20e3)
setTimeout(tick, 4000)

// ---------- The "To hand over to Budapest" tab of the Shift handovers card ----------
const nextLabel = () => `To hand over to ${THEM}`
const nextCount = () => (todays('out') ? 0 : outgoing().tickets.length)
function nextActions() {
  const q = Q()
  const sent = todays('out')
  if (sent) return sent.ack ? <span className="pill good">{S.icon('check', 12)}Sent {fmtT(sent.at)} · verified on call</span>
    : <><span className="pill warn">Sent {fmtT(sent.at)}</span><button className="btn sm primary" data-click="ho.ack" data-v={sent.id}>{S.icon('check', 13)}Mark verified</button></>
  const left = sendAt() - now()
  return <><span className="pill" title="Scope sends it by itself when the Late shift ends">{S.icon('clock', 12)}{left > 0 ? `Sends automatically at ${fmtT(sendAt())} · in ${q.fmtHm(left)}` : 'Sending…'}</span>
    <button className="btn sm primary" data-click="aho.send">{S.icon('upload', 14)}Send now</button></>
}
function nextPanel() {
  const q = Q()
  const sent = todays('out')
  if (sent) {
    return <div className="aho-next">
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Ticket</th><th>Priority</th><th>Description</th><th>Owner</th><th>Now</th></tr></thead>
        <tbody>{sent.tickets.map((x: any) => { const t = q.view().ticketMap.get(x.n); return <tr key={x.n}>
          <td className="mono nowrap">{t ? q.incLink(t.n, t.sysId) : x.n}</td><td className="small nowrap">{x.priority}</td><td className="small">{x.short || '—'}</td>
          <td className="small nowrap">{x.owner ? q.nameOf(x.owner) : <span className="muted">Unassigned</span>}</td><td className="nowrap">{t ? H().statusPill(t) : <span className="muted small">Not in Scope</span>}</td></tr> })}</tbody></table>
        {!sent.tickets.length && <div className="empty">No unfinished tickets went with it.</div>}</div>
      <div className="aho-report"><span className="eyebrow">Report sent to {THEM}</span><div className="ai-body">{reportBody(sent.text || '—')}</div></div>
    </div>
  }
  const o = outgoing()
  return <div className="aho-next">
    <div className="tbl-wrap"><table className="tbl">
      <thead><tr><th style={{ width: 36 }} /><th>Ticket</th><th>Priority</th><th>Description</th><th>Owner</th><th>Untouched</th></tr></thead>
      <tbody>{o.all.map((t: any) => { const on = !o.d.skip.includes(t.n); const h = q.queueHealth(t, q.view().settings); return <tr key={t.n} className={S.cls(!on && 'aho-off')}>
        <td><Input type="checkbox" checked={on} data-change="aho.skip" data-v={t.n} aria-label={`Hand over ${t.n}`} /></td>
        <td className="mono nowrap">{q.incLink(t.n, t.sysId)}</td><td className="small nowrap">{t.priority || ''}</td><td className="small">{t.short || '—'}</td>
        <td className="small nowrap">{q.owner(t) ? q.nameOf(q.owner(t)) : <span className="muted">Unassigned</span>}</td>
        <td className="small nowrap">{q.fmtHm(h.age)}{h.slaBreached ? <span className="pill crit" style={{ marginLeft: 6 }}>SLA</span> : h.sloBreached ? <span className="pill warn" style={{ marginLeft: 6 }}>SLO</span> : ''}</td></tr> })}</tbody></table>
      {!o.all.length && <div className="empty">Nothing unfinished right now. Tickets still Assigned at the end of the shift show up here.</div>}
    </div>
    {aiCard(o)}
  </div>
}

// ---------- The suggested report, shown as an AI suggestion ----------
// Scope drafts it from today's queue (live). "Rewrite with AI" asks Copilot's model (the one
// picked on the Copilot page) to rewrite it from the same data; with no model available, the
// draft stays and says why. Edit switches to plain text.
const ai = () => S.ui('aho:ai', { editing: false, busy: false, by: '', note: '' })
const INC = /(INC\d{7,})/g
function reportBody(text: string) {
  const lines = String(text).split('\n')
  return lines.map((l, i) => {
    const parts = l.replace(/^- /, '').split(INC).map((x, k) => (/^INC\d{7,}$/.test(x) ? <span key={k} className="mono ai-inc">{x}</span> : x))
    if (!l.trim()) return <div key={i} className="ai-gap" />
    if (/^- /.test(l)) return <div key={i} className="ai-li">{parts}</div>
    if (i === 0) return <div key={i} className="ai-title">{parts}</div>
    if (/:$/.test(l.trim())) return <div key={i} className="ai-sub">{parts}</div>
    return <div key={i}>{parts}</div>
  })
}
function aiCard(o: any) {
  const u = ai()
  const by = o.d.ai && o.edited ? o.d.ai : ''
  return <div className="aho-report">
    <div className={S.cls('ai-card', u.busy && 'busy')}>
      <div className="ai-head">
        <span className="ai-spark">{S.icon('spark', 15)}</span>
        <b>Suggested handover</b>
        <span className="ai-badge">AI suggestion</span>
        <span className="small muted">{u.busy ? 'Rewriting…' : by ? `Rewritten by ${by}${o.d.aiEdited ? ', edited by you' : ''}` : o.edited ? 'Edited by you' : "Drafted from today's queue · updates live"}</span>
        <span className="spacer" />
        {o.edited && !u.busy && <button className="btn ghost sm" data-click="aho.reset">{S.icon('refresh', 13)}Back to the draft</button>}
        <button className="btn ghost sm" data-click="aho.edit" disabled={u.busy}>{S.icon(u.editing ? 'check' : 'edit', 13)}{u.editing ? 'Done' : 'Edit'}</button>
        <button className="btn sm ai-btn" data-click="aho.ai" disabled={u.busy}>{S.icon('spark', 13)}{u.busy ? 'Writing…' : 'Rewrite with AI'}</button>
      </div>
      {u.editing ? <TextArea className="in ho-text" rows={9} value={o.text} data-input="aho.text" aria-label="Handover report" />
        : <div className="ai-body">{u.busy ? <span className="ai-shimmer">Reading today's queue and the unfinished tickets…</span> : reportBody(o.text)}</div>}
      {u.note && <div className="small muted">{u.note}</div>}
      <div className="ai-foot">
        {o.sug.fields.map((f: any) => <span key={f.k} className="ai-stat"><span className="muted">{f.k}</span> <b>{f.v}</b></span>)}
        <span className="spacer" />
        <span className="small muted">{S.icon('info', 12)} Review it before it goes: suggestions can be wrong.</span>
      </div>
    </div>
  </div>
}
async function rewrite() {
  const u = ai()
  if (u.busy) return
  const o = outgoing()
  S.set(u, { busy: true, note: '', editing: false })
  let model = ''
  try { model = localStorage.getItem('scope-copilot-model') || '' } catch { /* blocked */ }
  let text = '', meta: any = null
  try {
    const r = await fetch('/api/copilot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      model: model || undefined,
      messages: [{ role: 'user', content: `Write today's shift handover from ${US} to ${THEM}.` }],
      knowledge: `SHIFT HANDOVER DATA (${US} → ${THEM}, today):\n${o.sug.fields.map((f: any) => `${f.k}: ${f.v}`).join('\n')}\nUNFINISHED TICKETS HANDED OVER (${o.tickets.length}):\n${o.tickets.map((t: any) => ticketLine(t)).join('\n') || 'none'}\nSCOPE'S DRAFT:\n${o.sug.text}\n`,
      offline: o.sug.text, matches: [],
    }) })
    if (!r.ok || !r.body) throw new Error(String(r.status))
    const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ''
    for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); const ls = buf.split('\n'); buf = ls.pop() || ''; for (const l of ls) { if (!l.trim()) continue; const ev = JSON.parse(l); if (ev.type === 'meta') meta = ev; if (ev.type === 'text') text += ev.text } }
  } catch { meta = { mode: 'offline', note: "Copilot's server didn't answer" } }
  const d = draft()
  if (meta && meta.mode === 'llm' && text.trim()) { d.text = text.trim(); d.ai = meta.model; d.aiEdited = false; saveDraft(d); S.set(u, { busy: false, note: '' }) }
  else S.set(u, { busy: false, note: `AI isn't available${meta && meta.note ? ` (${meta.note})` : ''}, so this is Scope's own draft.` })
}

function page() {
  if (!S.queue || !S.qm.me()) return <div className="card"><div className="card-b empty">Sign in from the team roster to see handovers.</div></div>
  return H().log()
}

function devPanel() {
  const real = S.schedule && S.schedule.real() && S.qm.me()
  return <>
    <span className="eyebrow">Handover</span>
    <div className="row tight">
      <button className="btn sm" data-click="aho.sim" disabled={!real} title={`Simulate ${THEM}'s handover to us`}>{S.icon('download', 14)}From {THEM}</button>
      <button className="btn sm" data-click="aho.send" disabled={!real || !!(real && todays('out'))} title={`Send ours to ${THEM} now`}>{S.icon('upload', 14)}Send ours</button>
    </div>
  </>
}

S.on({
  'aho.skip': (el: any) => { const d = draft(); d.skip = el.checked ? d.skip.filter((n: string) => n !== el.dataset.v) : [...d.skip, el.dataset.v]; saveDraft(d) },
  'aho.text': (el: any) => { const d = draft(); d.text = el.value; if (d.ai) d.aiEdited = true; saveDraft(d) },
  'aho.reset': () => { const d = draft(); d.text = null; d.ai = ''; d.aiEdited = false; saveDraft(d); S.set(ai(), { note: '' }) },
  'aho.edit': () => { const u = ai(); S.set(u, { editing: !u.editing }) },
  'aho.ai': () => rewrite(),
  'aho.send': () => sendOut(false),
  'aho.sim': () => simulateIn(true),
})

function reopenToday() { S.storage.set(EPOCH_KEY, JSON.stringify({ day: today(), at: now() })); S.storage.set(DRAFT_KEY, ''); S.render() }

S.autoHandover = { page, devPanel, outgoing, simulateIn, sendOut, reopenToday, afterVerify, nextLabel, nextCount, nextActions, nextPanel }
S.pages.handover = () => page()
