// Ported from Scope Lite (js/qm.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon, storage, uid } = S

  const ME_KEY = 'scope-lite-me'
  const TODAY_KEY = 'scope-lite-today'
  const INC_RE = /^INC\d{7,}$/ // ServiceNow default numbering; confirm against a real export
  const STATUS_TONE = { Pending: 'warn', Verified: 'good', Rejected: 'crit', Withdrawn: '' }
  const STATUSES = ['Pending', 'Verified', 'Rejected', 'Withdrawn']

  // ---------- Store ----------
  const qm = { online: null, error: null, roster: [], entries: [], events: null, loadedAt: null }
  S.qm = qm

  // Weekly roles and shifts the sign-in asks for (Team Operating Model §2–§3).
  // Shift times follow the team-wide shift mode; the weekend uses Early hours.
  S.DUTIES = [
    { id: 'MAIN_PROCI', label: 'Main Proci', desc: 'Severity Line and the handover, in and out. Not on the Support Line.' },
    { id: 'PROCI_BACKUP', label: 'Proci Backup', desc: "QM, EERS tickets and the Support Line. Covers the Main Proci's breaks." },
    { id: 'WEEKEND_SUPPORT', label: 'Weekend Support', desc: 'All BAUs on Saturday and Sunday, at Early hours.' },
    { id: 'ANALYST', label: 'Analyst', desc: 'INC and CMP tickets and the Support Line.' },
  ]
  S.SHIFTS = [
    { id: 'EARLY', label: 'Early', times: 'Mode 1 05:00–14:00 · Mode 2 06:00–15:00' },
    { id: 'LATE', label: 'Late', times: 'Mode 1 06:00–15:00 · Mode 2 07:00–16:00' },
    { id: 'WEEKEND', label: 'Weekend', times: 'Saturday–Sunday, Early hours of the current mode' },
  ]
  S.dutyLabel = (id?: any) => (S.DUTIES.find((d) => d.id === id) || {}).label || id
  S.shiftLabel = (id?: any) => (S.SHIFTS.find((d) => d.id === id) || {}).label || id

  const person = (soeid?: any) => qm.roster.find((p) => p.soeid === soeid)
  const nameOf = (soeid?: any) => (person(soeid) || {}).name || soeid
  const me = () => {
    const p = person(storage.get(ME_KEY))
    return p && p.active !== false ? p : null
  }
  // Role and shift are for today only; tomorrow's sign-in asks again.
  const dayKey = () => new Date().toDateString()
  const today = () => {
    try { const t = JSON.parse(storage.get(TODAY_KEY) || 'null'); return t && t.day === dayKey() ? t : null } catch { return null }
  }
  ;(qm as any).me = () => (qm.roster.length ? me() : null)
  ;(qm as any).today = today
  // Signing in also tells the team you're on shift today, in this role (queue.js hands out tickets by it).
  const isoDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  ;(qm as any).signIn = (soeid?: any, duty?: any, shift?: any, { auto = false }: any = {}) => {
    storage.set(ME_KEY, soeid); storage.set(TODAY_KEY, JSON.stringify({ duty, shift, day: dayKey() }))
    send({ type: 'shiftStart', day: isoDay(), duty, shift, auto })
  }
  // Signed in without going on shift (Team Management has no role or shift for today).
  ;(qm as any).signInOnly = (soeid?: any) => { storage.set(ME_KEY, soeid); storage.set(TODAY_KEY, null) }
  ;(qm as any).team = { drawers: (m?: any) => drawers(m), verify: () => verifyPanel(), all: () => allPanel(), pending: () => toVerify().length, pendingAll: () => pendingAll().length }
  // Guardrail (schedule.js): changing today's role or shift after signing in needs a
  // reason, and is recorded like any other event, so the team can see it.
  ;(qm as any).changeToday = async (duty?: any, shift?: any, reason?: any) => {
    const ok = await send({ type: 'shiftStart', day: isoDay(), duty, shift, edited: true, reason })
    if (ok) storage.set(TODAY_KEY, JSON.stringify({ duty, shift, day: dayKey() }))
    return ok
  }
  ;(qm as any).signOut = () => { storage.set(ME_KEY, null); storage.set(TODAY_KEY, null) }
  const isLead = () => (me() || {}).accessRole === 'Lead'
  // Only the manager (the roster person titled Manager) verifies manual entries (lead, 2026-12-08).
  const isManager = (p: any = me()) => !!p && /manager/i.test(String(p.title || ''))
  const managerName = () => (qm.roster.find((p) => p.active !== false && isManager(p)) || { name: 'the manager' }).name
  ;(qm as any).isManager = isManager
  ;(qm as any).managerName = managerName
  // Entries the manager can act on: pending, and not their own.
  const toVerify = () => qm.entries.filter((x) => x.status === 'Pending' && x.by !== (me() || {}).soeid)
  // Everyone's pending entries, oldest first: what Home's "Logged entries" tab lists for the whole team.
  const pendingAll = () => qm.entries.filter((x) => x.status === 'Pending').sort((a, b) => a.at - b.at)
  ;(qm as any).badge = () => (isManager() ? toVerify().length : 0)

  // Fold the ops log into entries. The rules live here; the server only checks
  // the shape of an event and that its sender is on the roster (and a lead, to decide).
  //  - An entry starts Pending. Only its author can withdraw it, and only while Pending.
  //  - A lead verifies or rejects it. A reject needs a note so the analyst knows why.
  //    A lead can change a decision later, but never decides on their own entry.
  function fold(events?: any) {
    const byId = new Map()
    for (const ev of events) {
      const e = ev.e || {}
      if (e.type === 'manualIncAdd') {
        if (!byId.has(e.id)) byId.set(e.id, { id: e.id, inc: e.inc, handledAt: e.handledAt, actions: e.actions, reason: e.reason, group: e.group || '', duty: e.duty || '', shift: e.shift || '', by: ev.by, at: ev.at, status: 'Pending', history: [] })
        continue
      }
      const x = byId.get(e.id)
      if (!x) continue
      if (e.type === 'manualIncWithdraw' && ev.by === x.by && x.status === 'Pending') {
        x.status = 'Withdrawn'
        x.history.push({ to: 'Withdrawn', by: ev.by, at: ev.at, note: '' })
      } else if (e.type === 'manualIncDecide' && ev.by !== x.by && x.status !== 'Withdrawn'
        && (e.decision === 'Verified' || (e.decision === 'Rejected' && String(e.note || '').trim()))) {
        x.status = e.decision
        x.history.push({ to: e.decision, by: ev.by, at: ev.at, note: e.note || '' })
      }
    }
    return [...byId.values()].sort((a, b) => b.handledAt - a.handledAt || b.at - a.at)
  }
  const decision = (x?: any) => x.history.filter((h) => h.to === 'Verified' || h.to === 'Rejected').pop()

  async function load() {
    if (location.protocol === 'file:') { qm.online = false; S.render(); return }
    try {
      const [r1, r2] = await Promise.all([fetch('/api/roster', { cache: 'no-store' }), fetch('/api/ops', { cache: 'no-store' })])
      for (const r of [r1, r2]) if (!r.ok) throw new Error(r.status === 404 ? 'this server is an older version. Restart it with run.bat or share.bat' : (await r.text()) || `server answered ${r.status}`)
      qm.roster = await r1.json()
      if (S.useRoster) S.useRoster(qm.roster) // the real team replaces the placeholder one everywhere
      qm.events = await r2.json()
      qm.entries = fold(qm.events)
      Object.assign(qm, { online: true, error: null, loadedAt: Date.now() })
    } catch (err) {
      qm.error = qm.online ? 'Lost the connection to the Scope Lite server. Check that its window is still open.' : `Couldn't load My queue: ${err.message}`
      if (qm.online === null) qm.online = false
    }
    S.render()
  }

  async function send(e?: any) {
    const m = me()
    if (!m) { S.dispatch({ type: 'toast', text: 'Pick who you are first' }); return false }
    try {
      const t = today()
      const r = await fetch('/api/ops', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ v: 1, eid: uid('e'), by: m.soeid, ...(t && { duty: t.duty, shift: t.shift }), ...e }) })
      if (!r.ok) throw new Error((await r.text()) || `server answered ${r.status}`)
      await load()
      return true
    } catch (err) {
      // "Failed to fetch" means the browser couldn't reach the server at all.
      const why = /failed to fetch|networkerror|load failed/i.test(err.message) ? "Scope's server isn't answering. Check that its window (run.bat or share.bat) is still open, then try again." : err.message
      S.dispatch({ type: 'toast', tone: 'crit', text: `Couldn't save. ${why}` })
      return false
    }
  }

  ;(qm as any).send = send

  // Pick up the rest of the team's entries every 15 seconds and on focus.
  setInterval(() => { if (qm.online && !document.hidden) load() }, 15e3)
  window.addEventListener('focus', () => { if (qm.online) load() })
  load()

  // ---------- Helpers ----------
  const fmtWhen = (ms?: any) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
  // <input type="datetime-local"> wants local time as YYYY-MM-DDTHH:MM.
  const toLocalInput = (ms?: any) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16) }
  const statusPill = (s?: any) => <span className={cls('pill', STATUS_TONE[s])}>{s}</span>
  const startOfMonth = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime() }
  const verifiedAt = (x?: any) => (x.status === 'Verified' ? decision(x).at : null)

  // ---------- Log form ----------
  const blankForm = () => ({ inc: '', when: toLocalInput(Date.now()), actions: '', reason: '', group: '', tried: false, sending: false })
  const form = () => S.ui('qm:form', blankForm)
  function check(f?: any) {
    const inc = f.inc.trim().toUpperCase()
    const when = f.when ? new Date(f.when).getTime() : NaN
    const errors = {
      inc: !inc ? 'Enter the INC number.' : !INC_RE.test(inc) ? 'It should look like INC0012345.' : null,
      when: !f.when || isNaN(when) ? 'Add the date and time you handled it.' : when > Date.now() + 5 * 60e3 ? "That's in the future." : null,
      actions: !f.actions.trim() ? 'Describe the actions you took.' : null,
      reason: !f.reason.trim() ? 'Say why this needs a manual entry.' : null,
    }
    return { inc, when, errors, ok: !Object.values<any>(errors).some(Boolean) }
  }

  function logForm() {
    const f = form()
    const { inc, errors } = check(f)
    const err = (k?: any) => f.tried && errors[k] && <span className="qm-err" role="alert">{errors[k]}</span>
    const dups = INC_RE.test(inc) ? qm.entries.filter((x) => x.inc === inc && x.status !== 'Withdrawn') : []
    return <form className="stack" style={{ gap: "14px" }} data-submit="qm.submit" id="qm-form">
        <div className="stack" style={{ gap: "14px" }}>
          <label className="field"><span>INC number</span>
            <Input className="in mono" name="inc" maxLength="20" autoComplete="off" spellCheck="false" value={f.inc} placeholder="INC0012345" data-input="qm.field" data-autofocus />
            {err('inc')}</label>
          <label className="field"><span>Date and time handled</span>
            <Input className="in" type="datetime-local" name="when" value={f.when} max={toLocalInput(Date.now())} data-input="qm.field" data-change="qm.field" />
            {err('when')}</label>
          <label className="field"><span>Assigned group or application <span className="hint">optional, if you know it</span></span>
            <Input className="in" name="group" maxLength="80" value={f.group} placeholder="Where the ticket was assigned" data-input="qm.field" /></label>
        </div>
        {dups.length > 0 && <div className="callout warn">{icon('alert', 16)}<span><b>{inc} is already logged</b> by {dups.map((x, i) => <Fragment key={i}>{i > 0 && ', '}{nameOf(x.by)} ({x.status.toLowerCase()}, {fmtWhen(x.handledAt)})</Fragment>)}. If you worked on it too, log it anyway. The lead will decide.</span></div>}
        <label className="field"><span>Actions taken</span>
          <TextArea className="in" name="actions" rows="4" maxLength="4000" placeholder="What you did on the ticket, in order" data-input="qm.field" data-keydown="qm.keys" value={V(f.actions)} />
          {err('actions')}</label>
        <label className="field"><span>Reason for manual entry</span>
          <TextArea className="in" name="reason" rows="2" maxLength="1000" placeholder="Why this ticket isn't assigned to you or your queue" data-input="qm.field" data-keydown="qm.keys" value={V(f.reason)} />
          {err('reason')}</label>
        <div className="row">
          <span className="spacer" />
          <button className="btn ghost" type="button" data-click="qm.clear">Clear</button>
          <button className="btn primary" type="submit" {...P(attrs({ disabled: f.sending }))}>{icon('plus', 15)}{f.sending ? 'Logging…' : 'Log ticket'}</button>
        </div>
        <span className="small muted">{icon('shield', 14)} Don't paste passwords or customers' personal details. <span className="kbd">Ctrl</span> + <span className="kbd">Enter</span> logs it.</span>
      </form>
  }
  // The form opens as a panel from the right (My manual entries → Log a manual entry).
  function logDrawer() {
    S.drawer({
      className: 'qm-drawer qm-log',
      onClose: 'qm.logClose',
      title: <h2 className="drawer-title">Log a manual entry</h2>,
      sub: <span className="muted small">An INC you handled that wasn't assigned to you. A lead verifies it before it counts.</span>,
      body: logForm(),
    })
  }

  async function submit() {
    const f = form()
    const { inc, when, ok } = check(f)
    if (!ok) { S.set(f, { tried: true }); return }
    S.set(f, { sending: true })
    const sent = await send({ type: 'manualIncAdd', id: uid('mi'), inc, handledAt: when, actions: f.actions.trim(), reason: f.reason.trim(), group: f.group.trim() })
    if (!sent) { S.set(f, { sending: false }); return }
    S.set(f, blankForm())
    S.set(page(), { log: false })
    S.dispatch({ type: 'toast', text: `${inc} logged. A lead will verify it.` })
  }

  // ---------- Lists ----------
  function table(list: any, { who = false, empty }: any) {
    if (!list.length) return <div className="empty">{empty}</div>
    return <div className="tbl-wrap tbl-scroll"><table className="tbl qm-tbl">
      <thead><tr><th>INC</th><th>Handled</th>{who && <th>Analyst</th>}<th>Reason</th><th>Status</th></tr></thead>
      <tbody>{list.map((x, _i) => <tr key={x.id} data-key={x.id} className={cls(page().sel === x.id && 'sel')}>
        <td><span className="row tight" style={{ flexWrap: "nowrap" }}>{S.queue.incLink(x.inc, null, { open: 'qm.select', v: x.id })}{S.queue.detailsBtn(x.inc, null, { open: 'qm.select', v: x.id })}</span></td>
        <td className="nowrap">{fmtWhen(x.handledAt)}</td>
        {who && <td>{nameOf(x.by)}</td>}
        <td className="qm-clip" title={x.reason}>{x.reason}</td>
        <td>{statusPill(x.status)}</td>
      </tr>)}</tbody></table></div>
  }

  // Credit per person this month: only verified entries count.
  function creditTable() {
    const from = startOfMonth()
    const rows = qm.roster.filter((p) => p.active !== false || qm.entries.some((x) => x.by === p.soeid)).map((p) => {
      const mine = qm.entries.filter((x) => x.by === p.soeid)
      return { p, verified: mine.filter((x) => verifiedAt(x) >= from).length, pending: mine.filter((x) => x.status === 'Pending').length, rejected: mine.filter((x) => x.status === 'Rejected').length }
    }).filter((r) => r.verified + r.pending + r.rejected > 0).sort((a, b) => b.verified - a.verified || a.p.name.localeCompare(b.p.name))
    return <div className="card"><div className="card-h"><b>Credit this month</b><span className="muted small">Verified entries count; pending ones don't yet</span></div>
      {rows.length ? <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>Analyst</th><th className="num">Verified this month</th><th className="num">Waiting</th><th className="num">Rejected</th></tr></thead>
        <tbody>{rows.map((r, _i) => <tr key={r.p.soeid} data-key={r.p.soeid}><td>{r.p.name} <span className="muted small mono">{r.p.soeid}</span></td><td className="num">{r.verified}</td><td className="num">{r.pending}</td><td className="num">{r.rejected}</td></tr>)}</tbody>
      </table></div> : <div className="card-b empty">No entries yet.</div>}
    </div>
  }

  function allEntries(u?: any) {
    const q = u.q.trim().toLowerCase()
    const list = qm.entries
      .filter((x) => u.status === 'all' || x.status === u.status)
      .filter((x) => u.who === 'all' || x.by === u.who)
      .filter((x) => !q || [x.inc, x.actions, x.reason, x.group, nameOf(x.by), x.by].join(' ').toLowerCase().includes(q))
    const people = [...new Set(qm.entries.map((x) => x.by))].sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
    return <div className="stack" style={{ gap: "16px" }}>
      {creditTable()}
      <div className="card">
        <div className="card-h qm-toolbar">
          <div className="kb-search">{icon('search', 16)}<Input type="search" placeholder="Search INC, actions, reasons, names" value={u.q} data-input="qm.q" aria-label="Search entries" /></div>
          <Select className="in" aria-label="Status" data-change="qm.filter" data-f="status">
            <option value="all" {...P(attrs({ selected: u.status === 'all' }))}>Any status</option>
            {STATUSES.map((s, _i) => <option key={_i} {...P(attrs({ selected: u.status === s }))}>{s}</option>)}
          </Select>
          <Select className="in" aria-label="Analyst" data-change="qm.filter" data-f="who">
            <option value="all" {...P(attrs({ selected: u.who === 'all' }))}>Everyone</option>
            {people.map((s, _i) => <option key={_i} value={s} {...P(attrs({ selected: u.who === s }))}>{nameOf(s)}</option>)}
          </Select>
          <span className="spacer" />
          <button className="btn ghost sm" data-click="qm.csv" {...P(attrs({ disabled: !list.length }))}>{icon('table', 14)}Export for Excel</button>
        </div>
        {table(list, { who: true, empty: qm.entries.length ? 'Nothing matches these filters.' : 'No entries yet.' })}
      </div>
    </div>
  }

  function exportCsv() {
    const u = page()
    const q = u.q.trim().toLowerCase()
    const list = qm.entries
      .filter((x) => u.status === 'all' || x.status === u.status)
      .filter((x) => u.who === 'all' || x.by === u.who)
      .filter((x) => !q || [x.inc, x.actions, x.reason, x.group, nameOf(x.by), x.by].join(' ').toLowerCase().includes(q))
    const cell = (v?: any) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`
    const head = ['INC number', 'Date/time handled', 'Analyst', 'SOEID', 'Assigned group or application', 'Role that day', 'Shift', 'Actions taken', 'Reason for manual entry', 'Status', 'Decided by', 'Decided at', 'Decision note', 'Logged at', 'Entry ID']
    const rows = list.map((x) => { const d = decision(x); return [x.inc, fmtWhen(x.handledAt), nameOf(x.by), x.by, x.group, x.duty ? S.dutyLabel(x.duty) : '', x.shift ? S.shiftLabel(x.shift) : '', x.actions, x.reason, x.status, d ? nameOf(d.by) : '', d ? fmtWhen(d.at) : '', d ? d.note : '', fmtWhen(x.at), x.id] })
    // BOM so Excel opens accented names correctly.
    S.download(`scope-manual-inc-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv')
  }

  // ---------- Entry drawer ----------
  function entryDrawer(x?: any, u?: any) {
    const m = me()
    const mine = m && x.by === m.soeid
    const canDecide = isManager() && !mine && x.status !== 'Withdrawn'
    const timeline = [{ to: 'Logged', by: x.by, at: x.at, note: '' }, ...x.history]
    S.drawer({
      className: 'qm-drawer',
      onClose: 'qm.deselect',
      title: <><span className="row tight">{statusPill(x.status)}</span><h2 className="drawer-title mono">{S.queue.snowHref(x.inc) ? <a className="inc-link" href={S.queue.snowHref(x.inc)} target="_blank" rel="noopener noreferrer" title={`Open ${V(x.inc)} in ServiceNow`}>{x.inc}{icon('external', 16)}</a> : x.inc}</h2></>,
      sub: <span className="muted small">{nameOf(x.by)} · handled {fmtWhen(x.handledAt)}</span>,
      body: <div className="stack" style={{ gap: "16px" }}>
        <dl className="qm-dl">
          <dt>Analyst</dt><dd>{nameOf(x.by)} <span className="muted small mono">{x.by}</span></dd>
          <dt>Handled</dt><dd>{fmtWhen(x.handledAt)}</dd>
          {x.duty && <><dt>Role and shift</dt><dd>{S.dutyLabel(x.duty)} · {S.shiftLabel(x.shift)}</dd></>}
          <dt>Assigned group or app</dt><dd>{x.group || <span className="muted">Not given</span>}</dd>
          <dt>Actions taken</dt><dd className="qm-pre">{x.actions}</dd>
          <dt>Reason for manual entry</dt><dd className="qm-pre">{x.reason}</dd>
        </dl>
        <div className="stack" style={{ gap: "8px" }}>
          <span className="eyebrow">History</span>
          {timeline.map((h, _i) => <div key={_i} className="small"><b>{nameOf(h.by)}</b> {h.to === 'Logged' ? 'logged it' : h.to === 'Withdrawn' ? 'withdrew it' : <>marked it <b>{h.to.toLowerCase()}</b></>} · <span className="muted">{fmtWhen(h.at)}</span>{h.note && <div className="qm-pre ink2">“{h.note}”</div>}</div>)}
        </div>
        {canDecide && <div className="stack qm-decide" style={{ gap: "8px" }}>
          <span className="eyebrow">{x.status === 'Pending' ? 'Verify this entry' : 'Change the decision'}</span>
          <span className="small muted">Check the INC in ServiceNow: did {nameOf(x.by)} work on it, as described?</span>
          <label className="field"><span>Note <span className="hint">needed to reject</span></span>
            <TextArea className="in" rows="2" maxLength="1000" placeholder="e.g. what's missing, or why it doesn't count" data-input="qm.note" value={V(u.note)} /></label>
          {u.noteTried && !u.note.trim() && <span className="qm-err" role="alert">Add a note so {nameOf(x.by)} knows why it was rejected.</span>}
          <div className="row">
            <span className="spacer" />
            {x.status !== 'Rejected' && <button className="btn" data-click="qm.decide" data-v={x.id} data-d="Rejected">{icon('x', 14)}Reject</button>}
            {x.status !== 'Verified' && <button className="btn primary" data-click="qm.decide" data-v={x.id} data-d="Verified">{icon('check', 14)}Verify and credit</button>}
          </div>
        </div>}
        {!canDecide && x.status === 'Pending' && <div className="callout accent small">{icon('shield', 15)}<span>Waiting for <b>{managerName()}</b> to verify. Only the manager can verify or reject manual entries.</span></div>}
        {mine && x.status === 'Pending' && <div className="row"><span className="small muted">Logged it by mistake? You can withdraw it until {managerName()} decides.</span><span className="spacer" /><button className="btn sm" data-click="qm.withdraw" data-v={x.id}>Withdraw</button></div>}
      </div>,
    })
  }

  // ---------- Page ----------
  // Shared by Queue Management and Home (the team tabs and the drawers they open).
  // A bell notification can open a ticket (route.ticket) or a tab (route.tab).
  const page = () => S.ui('p:qm', () => ({ tab: S.route.tab || 'tickets', log: false, sel: null, tsel: S.route.ticket || null, tnote: '', moveTo: '', q: '', status: 'all', who: 'all', note: '', noteTried: false }))

  // Whichever drawer is open (a manual entry or a ticket), on either page.
  function drawers(m?: any) {
    const u = page()
    if (u.log) return logDrawer()
    const sel = u.sel && qm.entries.find((x) => x.id === u.sel)
    if (sel) return entryDrawer(sel, u)
    const t = u.tsel && S.queue.view().tickets.find((x) => x.n === u.tsel)
    if (t) S.queue.ticketDrawer(t, m) // also shows the resolution journey when it's open
    else if (S.liveResolve) S.liveResolve.modal()
  }
  // Home's "Logged entries" tab: every pending entry, for everyone to see; only the manager acts on them.
  const verifyPanel = () => <div>
    <div className="card-b" style={{ paddingBottom: 0 }}>{isManager() ? notice('accent', 'shield', <><b>{toVerify().length} waiting for you.</b> Open an entry, check the INC in ServiceNow, then <b>Verify and credit</b> or <b>Reject</b> with a note.</>) : notice('accent', 'shield', <>Every manual entry logged by the team lands here until <b>{managerName()}</b> verifies it. Only the manager can verify or reject.</>, <button className="btn sm" data-click="qm.logOpen">{icon('plus', 14)}Log a manual entry</button>)}</div>
    {table(pendingAll(), { who: true, empty: 'No manual entries waiting. All caught up.' })}
  </div>
  const allPanel = () => allEntries(page())

  function notice(tone?: any, ic?: any, body?: any, action?: any) {
    return <div className={`callout ${V(tone)}`}>{icon(ic, 16)}<span>{body}</span>{action && <><span className="spacer" />{action}</>}</div>
  }

  S.pages.qm = function qmPage() {
    const u = page()
    if (location.protocol === 'file:') return notice('warn', 'info', <><b>My queue works on real team data, so it needs the Scope Lite server.</b> Close this tab and start Scope with <span className="code-chip">run.bat</span> (or <span className="code-chip">share.bat</span> for the team).</>)
    if (qm.online === null) return <div className="card"><div className="card-b empty">Loading…</div></div>
    if (!qm.loadedAt) return notice('crit', 'alert', qm.error, <button className="btn sm" data-click="qm.reload">{icon('refresh', 14)}Retry</button>)
    if (!qm.roster.length) return notice('warn', 'team', <><b>No team roster yet.</b> The lead copies <span className="code-chip">data\roster.example.json</span> to <span className="code-chip">data\roster.json</span> on the host, fills in the team (SOEID, name, Lead or Analyst), then reloads this page.</>)
    const m = me()
    if (!m) return notice('warn', 'user', <><b>My queue needs your name from the team roster.</b> Log out, then sign in and pick your name.</>, <button className="btn sm" data-click="app.profile" data-v="logout">{icon('logout', 14)}Log out</button>)

    const tab = ['mine', 'strike', 'eod'].includes(u.tab) ? u.tab : 'tickets'
    const mine = qm.entries.filter((x) => x.by === m.soeid)
    const from = startOfMonth()
    drawers(m)
    const Q = S.queue
    const myOpen = Q.view().tickets.filter((t) => Q.workingOn(t, m.soeid)).length
    const handled = Q.loadToday(m.soeid)

    return <>{qm.error && notice('crit', 'alert', qm.error, <button className="btn sm" data-click="qm.reload">{icon('refresh', 14)}Retry</button>)}
      <div className="grid g-kpi">
        {S.kpi({ label: 'Handled today', icon: 'check', tone: 'good', value: handled.total, foot: `${handled.tickets} tickets · ${handled.manual} verified manual` })}
        {S.kpi({ label: 'Still open on me', icon: 'clock', tone: 'sky', value: myOpen, foot: 'Still to work (On Hold ones wait on the user)', extra: { 'data-click': 'qm.tab', 'data-v': 'tickets', style: 'cursor:pointer' } })}
        {S.kpi({ label: 'Manual entries verified', icon: 'shield', tone: 'navy', value: mine.filter((x) => verifiedAt(x) >= from).length, foot: `This month · ${mine.filter((x) => x.status === 'Pending').length} waiting for a lead` })}
      </div>
      {S.tabs([
        { id: 'tickets', label: 'My tickets', icon: 'user', count: myOpen },
        { id: 'strike', label: '3-Strike', icon: 'clock', count: S.strike.pendingFor(m) },
        { id: 'mine', label: 'My manual entries', icon: 'doc', count: mine.length },
        { id: 'eod', label: 'End of day', icon: 'chart' },
      ], tab, 'qm.tab')}
      {tab === 'eod' && S.eod.myTab(m)}
      {tab === 'tickets' && Q.myTickets(m)}
      {tab === 'strike' && S.strike.analystTab(m)}
      {tab === 'mine' && <div className="stack" style={{ gap: "12px" }}>
        <div className="row"><span className="small muted">Tickets you handled outside your queue. A lead verifies each one before it counts.</span><span className="spacer" />
          <button className="btn primary" data-click="qm.logOpen">{icon('plus', 15)}Log a manual entry</button></div>
        {table(mine, { empty: 'You haven\'t logged any tickets yet.' })}
      </div>}
      <div className="muted small">{qm.loadedAt && <>Updated {S.fmtTime(qm.loadedAt)} · refreshes every 15 seconds</>}</div></>
  }

  // ---------- Handlers ----------
  S.on({
    'qm.tab': (el?: any) => S.set(page(), { tab: el.dataset.v, sel: null, tsel: null }),
    'qm.logOpen': () => S.set(page(), { log: true, sel: null, tsel: null }),
    'qm.logClose': () => S.set(page(), { log: false }),
    'qm.field': (el?: any) => { const f = form(); f[el.name] = el.value; if (el.name === 'inc' || f.tried) S.render() },
    'qm.keys': (el?: any, ev?: any) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); submit() } },
    'qm.submit': () => submit(),
    'qm.clear': () => S.set(form(), blankForm()),
    'qm.select': (el?: any) => S.set(page(), { sel: el.dataset.v, note: '', noteTried: false }),
    'qm.deselect': () => S.set(page(), { sel: null }),
    'qm.note': (el?: any) => { const p = page(); const was = !!p.note.trim(); p.note = el.value; if (was !== !!el.value.trim()) S.render() },
    'qm.withdraw': async (el?: any) => { if (await send({ type: 'manualIncWithdraw', id: el.dataset.v })) S.dispatch({ type: 'toast', text: 'Entry withdrawn' }) },
    'qm.decide': async (el?: any) => {
      const p = page()
      const d = el.dataset.d
      if (d === 'Rejected' && !p.note.trim()) { S.set(p, { noteTried: true }); return }
      const x = qm.entries.find((i) => i.id === el.dataset.v)
      if (await send({ type: 'manualIncDecide', id: el.dataset.v, decision: d, note: p.note.trim() })) {
        S.set(p, { sel: null, note: '', noteTried: false })
        S.dispatch({ type: 'toast', text: `${x ? x.inc : 'Entry'} ${d === 'Verified' ? 'verified and credited' : 'rejected'}` })
      }
    },
    'qm.q': (el?: any) => S.set(page(), { q: el.value }),
    'qm.filter': (el?: any) => S.set(page(), { [el.dataset.f]: el.value }),
    'qm.csv': exportCsv,
    'qm.reload': () => { qm.error = null; load() },
  })
})()
