// Ported from Scope Lite (js/pages/home.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, style, attrs, icon, prio, slaPill } = S
  const { HOUR, MAX_LOAD_POINTS, PRIORITIES, SHIFT_CODES, byId, fmtDateTime, fmtDay, fmtDur, fmtTime, initials, loadOf, slaInfo } = S

  function queueMetrics(tickets?: any, analysts?: any, now?: any) {
    const open = tickets.filter((t) => t.state !== 'Resolved')
    const n = Math.max(1, open.length)
    const sla = open.map((t) => slaInfo(t, now))
    const breached = sla.filter((s) => s.status === 'Breached').length
    const atRisk = sla.filter((s) => s.status === 'At risk').length
    const crit = open.filter((t) => t.priority === 'P1' || t.priority === 'P2').length
    const online = analysts.filter((a) => a.status === 'online')
    const load = open.reduce((s, t) => s + PRIORITIES[t.priority].weight, 0)
    const loadRatio = Math.min(1, load / Math.max(1, online.length * MAX_LOAD_POINTS))
    const avgQueueAge = open.reduce((s, t) => s + (now - t.queuedAt), 0) / n
    const ageRatio = Math.min(1, avgQueueAge / (8 * HOUR))
    const parts = [
      { label: 'SLA pressure', w: 40, v: Math.min(1, (breached + atRisk * 0.6) / n) },
      { label: 'P1/P2 share', w: 25, v: crit / n },
      { label: 'Load vs. capacity', w: 20, v: loadRatio },
      { label: 'Queue age', w: 15, v: ageRatio },
    ]
    const risk = Math.round(parts.reduce((s, p) => s + p.w * p.v, 0))
    const slaHealth = sla.reduce((s, x) => s + x.pct, 0) / n
    const ageHealth = open.filter((t) => now - t.openedAt < PRIORITIES[t.priority].slaH * HOUR * 0.5).length / n
    return { open, breached, atRisk, crit, online, risk, parts, slaHealth, ageHealth, p1: open.filter((t) => t.priority === 'P1').length }
  }

  const toneOf = (risk?: any) => (risk >= 60 ? 'crit' : risk >= 35 ? 'warn' : 'good')
  const STATES = ['New', 'In Progress', 'Awaiting Customer', 'On Hold', 'Resolved']
  const options = (items?: any, cur?: any) => items.map((x, _i) => {
    const [v, l] = Array.isArray(x) ? x : [x, x]
    return <option key={_i} value={v} {...P(attrs({ selected: v === cur }))}>{l}</option>
  })
  // Page state: the open tab, the ticket in the drawer and the ticket being resolved.
  const page = () => S.ui('p:home', () => {
    const route = S.route
    return { tab: route.tab === 'mine' ? 'queue' : route.tab || (route.approval ? 'approvals' : 'queue'), drawer: route.ticket || null, resolving: null }
  })

  function Home(route?: any) {
    // On real team data the live Home replaces the prototype's (home-live.js).
    if (S.homeLive && S.schedule && S.schedule.real() && S.qm.me()) return S.homeLive(route)
    const state = S.state
    const me = S.currentUser(state)
    const lead = state.role === 'lead'
    const u = page()
    const m = queueMetrics(state.tickets, state.analysts, state.now)
    const pendingFix = state.approvals.filter((a) => a.status === 'Pending').length
    const drawerTicket = state.tickets.find((t) => t.id === u.drawer)

    const tabs = [
      { id: 'queue', label: 'Team queue', count: m.open.length },
      { id: 'handover', label: 'Shift handover' },
      ...(lead ? [{ id: 'approvals', label: 'Fix approvals', count: pendingFix }] : []),
    ]
    const slaState = m.slaHealth < 0.35 ? 'crit' : m.slaHealth < 0.55 ? 'warn' : 'good'

    // Render the tab body before the drawer and modal so overlays stack in the same order as React.
    const body = <><section className="grid g-kpi" aria-label="Queue health" data-tour="kpis">
        {S.kpi({ label: 'Active incidents', icon: 'alert', value: m.open.length, state: m.p1 ? 'crit' : undefined,
          info: <><span>Open incidents pulled from ServiceNow, refreshed every 30 seconds.</span><span><b>Breached</b>: past the SLA deadline for its priority (P1 4h, P2 8h, P3 24h, P4 72h).</span><span><b>At risk</b>: less than 25% of the SLA window left.</span></>,
          foot: <><span className="prio P1">P1 {m.p1}</span><span className="prio P2">P2 {m.crit - m.p1}</span><span>{m.breached} breached · {m.atRisk} at risk</span></> })}
        {S.kpiShell({ label: 'Queue risk score', icon: 'bolt', state: toneOf(m.risk), info: <><span>0–100, recomputed from the live queue on every sync.</span>
              {m.parts.map((p, i) => <div key={i} className="stack" style={{ gap: "3px" }}>
                  <div className="row"><b className="ink">{p.label}</b><span className="muted">× {p.w}</span><span className="spacer" /><b className="num">{Math.round(p.w * p.v)} pts</b></div>
                  <div className="meter" style={{ height: "6px" }}><i style={sx(`width:${V(p.v * 100)}%;background:var(--kb-${V(i + 1)})`)} /></div>
                  <span className="muted">{[
                    'Breached count fully, at-risk (under 25% SLA left) count 60%.',
                    'Share of open tickets that are P1 or P2.',
                    `Weighted load (P1 = 3, P2 = 2, P3/P4 = 1) vs ${MAX_LOAD_POINTS} points per online analyst.`,
                    'Average time in queue vs an 8-hour ceiling.',
                  ][i]}</span>
                </div>)}
              <span>Below 35 is low, 35–59 elevated, 60+ high.</span></> }, <><div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
            <div className="kpi-v">{m.risk}<small>/100</small></div>
            <span className={`pill ${V(toneOf(m.risk))}`}>{m.risk >= 60 ? 'High' : m.risk >= 35 ? 'Elevated' : 'Low'}</span>
          </div>
          <div className="meter">{m.parts.map((p, i) => <i key={i} style={sx(`width:${V(p.w * p.v)}%;background:var(--kb-${V(i + 1)})`)} title={`${V(p.label)}: ${V(Math.round(p.w * p.v))} pts`} />)}</div>
          <div className="kpi-foot">Driven by {m.parts.slice().sort((a, b) => b.w * b.v - a.w * a.v)[0].label.toLowerCase()}</div></>)}
        {S.kpiShell({ label: 'SLA health average', icon: 'clock', state: slaState, info: <><span><b>Expiration health</b>: the average share of SLA time still left across all open tickets. 100 means every ticket was just opened; 0 means everything has breached.</span>
              <span><b>Ticket age health</b>: share of open tickets younger than half of their SLA window.</span>
              <span>The ring turns amber below 55 and red below 35.</span></> }, <div className="row" style={{ flexWrap: "nowrap", gap: "14px" }}>
            {S.ring(m.slaHealth, slaState, 'SLA time remaining')}
            <div className="stack" style={{ gap: "8px", flex: "1" }}>
              <div><div className="small ink2">Expiration health</div><b className="num">{Math.round(m.slaHealth * 100)}% SLA time left</b></div>
              <div><div className="small ink2">Ticket age health</div><b className="num">{Math.round(m.ageHealth * 100)}% under half of SLA</b></div>
            </div>
          </div>)}
        {S.kpi({ label: 'Analysts online', icon: 'team', tone: 'navy', info: <span>Analysts signed in and on shift right now. Only online analysts receive new tickets.</span>, value: m.online.length, unit: `/ ${state.analysts.length}`,
          foot: <>{state.analysts.filter((a) => a.status === 'leave').length} on leave · {state.analysts.filter((a) => a.status === 'offline').length} off shift</> })}
      </section>

      <section className="grid g-2">
        {scheduleCard()}
        {assignmentCard()}
      </section>

      <section className="card">
        <div style={{ padding: "4px 12px 0" }}>{S.tabs(tabs, u.tab, 'home.tab')}</div>
        {u.tab === 'queue' && queueTable()}
        {u.tab === 'handover' && handover()}
        {u.tab === 'approvals' && approvals(route.approval)}
      </section></>

    if (drawerTicket) {
      S.drawer({ title: <span className="eyebrow">Ticket workspace</span>, onClose: 'home.closeDrawer', body: S.ticketWorkspace(drawerTicket, { onResolve: 'home.resolve' }) })
    }
    if (u.resolving) S.resolveModal(u.resolving, { onClose: 'home.closeResolve' })
    return body
  }

  // onOpen gets { view, date } from the day cells and shift bars, nothing from "Open schedule".
  function scheduleCard() {
    return S.weekPreview ? S.weekPreview({ onOpen: 'home.schedule' }) : ''
  }

  function assignmentCard() {
    const state = S.state
    const lead = state.role === 'lead'
    const rows = state.analysts
      .filter((a) => a.status !== 'leave')
      .map((a) => ({ a, load: loadOf(a.id, state.tickets), count: state.tickets.filter((t) => t.assignedTo === a.id).length, today: state.stats[a.id]?.today || 0 }))
      .sort((x, y) => (x.a.status === 'online' ? 0 : 1) - (y.a.status === 'online' ? 0 : 1) || y.load - x.load)
    const online = rows.filter((r) => r.a.status === 'online')
    const spread = online.length ? Math.max(...online.map((r) => r.load)) - Math.min(...online.map((r) => r.load)) : 0
    return <div className="card" data-tour="assign">
      <div className="card-h">
        <h2>Assigned per online analyst</h2>
        <span className={`pill ${V(spread <= 2 ? 'good' : spread <= 4 ? 'warn' : 'crit')}`}>{spread <= 2 ? 'Balanced' : 'Uneven'} · spread {spread} pts</span>
        <span className="spacer" />
        {lead && <button className="btn sm" data-tour="rebalance" data-click="home.rebalance">{icon('swap', 14)}Rebalance</button>}
        {S.infoTip('home-fairshare', 'Fair-share assignment', <><span>New tickets go to the online analyst with the lowest <b>weighted load</b>: P1 = 3 pts, P2 = 2, P3/P4 = 1, capped at {MAX_LOAD_POINTS} pts each.</span>
          <span>Ties go to whoever has the fewest tickets assigned today, then whoever has waited longest since their last assignment.</span>
          <span>Offline and on-leave analysts are skipped. <b>Spread</b> is the gap between the highest and lowest load; 2 pts or less counts as balanced.</span>
          {lead && <span>Set someone offline, then use <b>Rebalance</b> to hand their tickets to the rest of the shift.</span>}</>)}
      </div>
      <div className="card-b stack lg">
        <div className="stack" style={{ gap: "10px" }}>
          {rows.map((r, _i) => <div key={r.a.id} className="load-row" style={sx(`opacity:${V(r.a.status === 'online' ? 1 : 0.6)}`)} data-key={r.a.id}>
              <span className="avatar sm">{initials(r.a.name)}</span>
              <span className="small load-name">{r.a.name}</span>
              <div className="hbar-track load-bar" title={`${V(r.load)} load points`}>
                <div className="hbar-fill" style={sx(`width:${V((r.load / MAX_LOAD_POINTS) * 100)}%;background:${V(r.load >= MAX_LOAD_POINTS * 0.8 ? 'var(--crit)' : 'var(--s7)')}`)} />
              </div>
              <span className="num small load-open"><b>{r.count}</b> open · {r.load}p</span>
              <span className="num small muted load-today">{r.today} today</span>
              {lead
                ? <Select className="in sm load-status" aria-label={`${V(r.a.name)} status`} data-change="home.status" data-v={r.a.id}>
                    {options([['online', 'Online'], ['offline', 'Offline']], r.a.status)}
                  </Select>
                : <span className={`pill load-status ${V(r.a.status === 'online' ? 'good' : 'plain')}`}>{r.a.status}</span>}
            </div>)}
        </div>
      </div>
    </div>
  }

  function queueTable() {
    const state = S.state
    const me = S.currentUser(state)
    const f = S.ui('p:home:queue', { q: '', prio: 'All', sla: 'All', mine: false })
    const { q, prio: pr, sla, mine } = f
    const rows = state.tickets
      .map((t) => ({ t, s: slaInfo(t, state.now) }))
      .filter(({ t, s }) => (pr === 'All' || t.priority === pr) && (sla === 'All' || s.status === sla) && (!mine || t.assignedTo === me.id) &&
        (!q || `${t.id} ${t.desc} ${byId[t.assignedTo]?.name || ''}`.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => a.s.remaining - b.s.remaining)
    return <div>
      <div className="row" style={{ padding: "12px" }}>
        <Input id="queue-search" className="in" placeholder="Search ID, description, analyst" value={q} data-input="home.qf" data-k="q" style={{ flex: "1", minWidth: "200px", maxWidth: "360px" }} />
        <Select id="queue-prio" className="in" data-change="home.qf" data-k="prio" aria-label="Priority">{options(['All', 'P1', 'P2', 'P3', 'P4'], pr)}</Select>
        <Select id="queue-sla" className="in" data-change="home.qf" data-k="sla" aria-label="SLA status">{options(['All', 'Breached', 'At risk', 'On track'], sla)}</Select>
        <label className="check small"><Input type="checkbox" {...P(attrs({ checked: mine }))} data-change="home.qf" data-k="mine" />Only mine</label>
        <span className="spacer" />
        <span className="muted small">Sorted by SLA time left · {rows.length} tickets</span>
      </div>
      <div className="tbl-wrap tbl-scroll">
        <table className="tbl">
          <thead><tr>
            <th>Ticket ID</th><th>Description</th><th>Priority</th><th>State</th><th className="r">Total age</th><th className="r">Age in queue</th><th>SLA status</th><th>Assigned at</th><th>Assigned to</th>
          </tr></thead>
          <tbody>
            {rows.map(({ t, s }, _i) => <tr key={t.id} className="click" data-click="home.open" data-v={t.id} data-key={t.id}>
                <td className="mono nowrap">{t.id}</td>
                <td className="desc">{t.desc}<div className="muted small">{t.businessApp}</div></td>
                <td>{prio(t.priority)}</td>
                <td data-click="home.noop">
                  <Select className="in sm" aria-label={`State of ${V(t.id)}`} data-change="home.qstate" data-v={t.id}>
                    {options(STATES, t.state)}
                  </Select>
                </td>
                <td className="r nowrap">{fmtDur(state.now - t.openedAt)}</td>
                <td className="r nowrap">{fmtDur(state.now - t.queuedAt)}</td>
                <td className="nowrap">{slaPill(s.status)}<div className="muted small num">{s.remaining > 0 ? `${fmtDur(s.remaining)} left` : `${fmtDur(-s.remaining)} over`}</div></td>
                <td className="nowrap small">{t.assignedAt ? fmtDateTime(t.assignedAt) : '—'}</td>
                <td className="nowrap" {...P(attrs({ title: t.assignReason }))}>{t.assignedTo ? <span className="row tight"><span className="avatar sm">{initials(byId[t.assignedTo].name)}</span>{byId[t.assignedTo].name}</span> : <span className="pill warn">Waiting</span>}</td>
              </tr>)}
          </tbody>
        </table>
        {!rows.length && <div className="empty">No tickets match these filters.</div>}
      </div>
    </div>
  }

  // Everything the handover form shows and copies, from the live state.
  function handoverData() {
    const state = S.state
    const me = S.currentUser(state)
    const f = S.ui('p:home:handover', { notes: '', to: 'a7' })
    const shiftStart = state.now - 8 * HOUR
    const done = state.history.filter((h) => h.resolvedAt >= shiftStart)
    const crit = state.tickets.filter((t) => t.priority === 'P1' || t.priority === 'P2')
    const m = queueMetrics(state.tickets, state.analysts, state.now)
    const byCode: any = {}
    done.forEach((h) => (byCode[h.code] = (byCode[h.code] || 0) + 1))
    const summary = [
      `Shift handover · ${fmtDateTime(state.now)} · ${me.name} → ${byId[f.to].name}`,
      `Completed: ${done.length} resolved (${Object.entries<any>(byCode).map(([c, n]) => `${c} ×${n}`).join(', ') || 'none'})`,
      `Unresolved critical: ${crit.map((t) => `${t.id} ${t.priority} ${slaInfo(t, state.now).status}`).join('; ') || 'none'}`,
      `Queue: ${m.open.length} open, risk ${m.risk}/100, ${m.breached} breached`,
      f.notes && `Notes: ${f.notes}`,
    ].filter(Boolean).join('\n')
    return { state, me, f, done, crit, m, summary }
  }

  function handover() {
    const { state, me, f, done, crit, m } = handoverData()
    const nextWeek = state.schedule.days.slice(7, 14)
    return <div className="stack lg" style={{ padding: "16px" }}>
      <div className="row">
        <span className="small ink2">Covers the last 8 hours. Fields fill in from the queue; add context the next shift needs.</span>
        <span className="spacer" />
        <button className="btn ghost sm" data-click="home.handoverLog">Handover history {icon('arrowR', 14)}</button>
      </div>
      {m.risk >= 60 && <div className="callout crit small">{icon('alert', 16)}Queue risk is high ({m.risk}/100). Call out staffing needs in your notes.</div>}
      <div className="grid g-kpi" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" }}>
        <div className="card" style={{ padding: "14px" }}>
          <div className="row"><span className="section-title">Completed this shift</span><span className="spacer" /><b className="kpi-v" style={{ fontSize: "22px" }}>{done.length}</b></div>
          <div className="stack small" style={{ marginTop: "8px" }}>
            {done.slice(0, 6).map((h, _i) => <div key={h.id} className="row" data-key={h.id}><span className="mono">{h.id}</span><span className="code-chip">{h.code}</span><span className="muted">{byId[h.analyst]?.name.split(' ')[0]}</span></div>)}
            {!done.length && <span className="muted">Nothing resolved yet. Resolve a ticket from the queue and it shows up here.</span>}
          </div>
        </div>
        <div className="card" style={{ padding: "14px" }}>
          <div className="row"><span className="section-title">Unresolved critical incidents</span><span className="spacer" /><b className="kpi-v" style={sx(`${V(style({ fontSize: 22, color: crit.length ? 'var(--crit)' : null }))}`)}>{crit.length}</b></div>
          <div className="stack small" style={{ marginTop: "8px" }}>
            {crit.map((t, _i) => <div key={t.id} className="row" style={{ flexWrap: "nowrap" }} data-key={t.id}>{prio(t.priority)}<span className="mono">{t.id}</span><span className="ink2" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: "1" }}>{t.desc}</span>{slaPill(slaInfo(t, state.now).status)}</div>)}
          </div>
        </div>
        <div className="card" style={{ padding: "14px" }}>
          <div className="section-title">Coverage next week</div>
          <div className="stack small" style={{ marginTop: "8px", gap: "4px" }}>
            {nextWeek.map((d, i) => {
              const idx = i + 7
              const working = state.analysts.filter((a) => SHIFT_CODES[state.schedule.sched[a.id]?.[idx]]?.kind === 'shift').length
              const hol = state.analysts.some((a) => state.schedule.sched[a.id]?.[idx] === 'H')
              const min = i >= 5 ? 2 : 5
              return <div key={i} className="row"><b style={{ width: "64px" }}>{fmtDay(d)}</b><span className="num">{working} on shift</span>{hol && <span className="pill warn">Holiday</span>}<span className="spacer" />{working < min ? <span className="pill crit">Below min {min}</span> : <span className="pill good">OK</span>}</div>
            })}
          </div>
        </div>
      </div>
      <div className="form-grid">
        <label className="field"><span>Hand over to</span>
          <Select id="ho-to" className="in" data-change="home.ho" data-k="to">{options(state.analysts.filter((a) => a.id !== me.id).map((a) => [a.id, `${a.name} · ${a.shift}`]), f.to)}</Select>
        </label>
      </div>
      <label className="field"><span>Notes for the next shift</span><TextArea id="ho-notes" className="in" rows="3" data-input="home.ho" data-k="notes" placeholder="Vendor cases open, callbacks owed, monitoring to watch" value={V(f.notes)} /></label>
      <div className="row">
        <button className="btn" data-click="home.hoCopy">{icon('copy', 15)}Copy summary</button>
        <span className="spacer" />
        <button className="btn primary" data-click="home.hoSubmit">{icon('clip', 15)}Submit handover</button>
      </div>
    </div>
  }

  function approvals(highlight?: any) {
    const state = S.state
    return <div className="tbl-wrap">
      <table className="tbl">
        <thead><tr><th>Request</th><th>Ticket</th><th>Code</th><th>Proposed fix</th><th>Requested by</th><th>When</th><th>Decision</th></tr></thead>
        <tbody>
          {state.approvals.map((a, _i) => <tr key={a.id} className={a.id === highlight ? 'sel' : ''} data-key={a.id}>
              <td className="mono">{a.id}</td>
              <td className="mono">{a.ticket}</td>
              <td><span className="code-chip">{a.code}</span></td>
              <td>{a.fix}</td>
              <td className="nowrap">{a.by}</td>
              <td className="nowrap small">{fmtTime(a.at)}</td>
              <td className="nowrap">{a.status === 'Pending'
                ? <span className="row tight">
                    <button className="btn primary sm" data-click="home.decide" data-v={a.id} data-status="Approved">Approve & run</button>
                    <button className="btn sm" data-click="home.decide" data-v={a.id} data-status="Rejected">Reject</button>
                  </span>
                : <span className={`pill ${V(a.status === 'Approved' ? 'good' : 'crit')}`}>{a.status}</span>}</td>
            </tr>)}
        </tbody>
      </table>
      <div className="small muted" style={{ padding: "12px" }}>Automated fixes come from resolution codes marked automatable. Nothing runs until a manager approves it.</div>
    </div>
  }

  // ---------- Handlers ----------
  const ticketOf = (id?: any) => S.state.tickets.find((t) => t.id === id)
  S.on({
    'home.tab': (el?: any) => S.set(page(), { tab: el.dataset.v }),
    'home.open': (el?: any) => S.set(page(), { drawer: el.dataset.v }),
    'home.closeDrawer': () => S.set(page(), { drawer: null }),
    // onResolve from the queue, the drawer and My work: el.dataset.v is the ticket id.
    'home.resolve': (el?: any) => { const t = ticketOf(el.dataset.v); if (t) S.set(page(), { resolving: t }) },
    'home.closeResolve': () => {
      const u = page()
      S.set(u, { resolving: null, drawer: u.resolving && u.resolving.id === u.drawer ? null : u.drawer })
    },
    'home.noop': () => {},
    'home.schedule': (el?: any) => {
      const opts = (el.dataset.arg && S.arg(el)) || (el.dataset.view ? { view: el.dataset.view, date: isNaN(+el.dataset.date) ? el.dataset.date : +el.dataset.date } : {})
      S.nav('team', { tab: 'schedule', ...opts })
    },
    'home.rebalance': () => S.dispatch({ type: 'rebalance' }),
    'home.status': (el?: any) => S.dispatch({ type: 'analystStatus', id: el.dataset.v, status: el.value }),
    'home.qf': (el?: any) => S.set(S.ui('p:home:queue'), { [el.dataset.k]: el.type === 'checkbox' ? el.checked : el.value }),
    'home.qstate': (el?: any) => {
      const t = ticketOf(el.dataset.v)
      if (!t) return
      if (el.value === 'Resolved') { el.value = t.state; S.set(page(), { resolving: t }) }
      else S.dispatch({ type: 'setState', id: t.id, state: el.value })
    },
    'home.handoverLog': () => S.nav('handover'),
    'home.ho': (el?: any) => S.set(S.ui('p:home:handover'), { [el.dataset.k]: el.value }),
    'home.hoCopy': () => S.copyText(handoverData().summary),
    'home.hoSubmit': () => {
      const { me, f, done, crit } = handoverData()
      S.dispatch({ type: 'submitHandover', handover: { at: Date.now(), shift: `${me.shift} → ${byId[f.to].shift}`, by: me.name, to: byId[f.to].name, resolved: done.length, openCritical: crit.length, notes: f.notes || 'No additional notes.', acknowledged: false } })
      S.set(f, { notes: '' })
    },
    'home.decide': (el?: any) => S.dispatch({ type: 'decideFix', id: el.dataset.v, status: el.dataset.status }),
  })

  S.pages.home = Home
  S.queueMetrics = queueMetrics
})()
