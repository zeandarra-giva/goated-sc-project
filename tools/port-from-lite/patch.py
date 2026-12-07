# Hand edits applied after conversion (icons, URL routing, Copilot label).
import sys, re
import os
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../lib/scope/')
def edit(f, old, new):
    p = T + f; s = open(p).read()
    if old not in s: sys.exit(f'PATCH FAILED in {f}: {old[:60]!r}')
    open(p, 'w').write(s.replace(old, new, 1))

ui = open(T + 'components/ui.tsx').read()
old = ui[ui.index("  function icon(name"):ui.index("  // Modal. onClose")]
edit('components/ui.tsx', old, '''  function icon(name, size = 18, { stroke = 1.8, filled = false } = {}) {
    if (filled && FILLED[name]) {
      return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={FILLED[name]} fillRule="evenodd" /></svg>
    }
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name] || ''} /></svg>
  }

''')
edit('app.tsx', """  const hashPage = () => { const h = location.hash.replace('#', ''); return PAGES.some((p) => p.id === h) ? h : 'home' }
  S.route = { page: hashPage(), key: 0 }""", """  // Each page has its own URL: / is Home, /qm is My queue, /kb the Knowledge Base, and so on.
  // An old #page link still opens that page.
  const pathOf = (page) => (page === 'home' ? '/' : '/' + page)
  const urlPage = () => { const h = location.pathname.replace(/^\\/+|\\/+$/g, '').split('/')[0] || location.hash.replace('#', ''); return PAGES.some((p) => p.id === h) ? h : 'home' }
  S.route = { page: urlPage(), key: 0 }
  window.addEventListener('popstate', () => { S.resetUi('p:'); S.pop = null; S.route = { page: urlPage(), key: Date.now() }; S.render() })""")
edit('app.tsx', "    try { history.replaceState(null, '', '#' + page) } catch { /* sandboxed frame */ }", "    try { if (location.pathname !== pathOf(page)) history.pushState(null, '', pathOf(page)) } catch { /* sandboxed frame */ }")
edit('app.tsx', "      try { history.replaceState(null, '', '#home') } catch { /* sandboxed frame */ }", "      try { history.replaceState(null, '', '/') } catch { /* sandboxed frame */ }")
edit('app.tsx', "window.addEventListener('DOMContentLoaded', () => S.render())", "S.render()")
edit('app.tsx', " Answers from the Knowledge Base codes and the team’s past resolutions. Rules only, no AI.'", " Answers from the Knowledge Base codes and the team’s past resolutions.'")
print('patched')

# Dev button for everyone, with the simulated live ServiceNow feed on top. The sample-data
# controls only show when Scope runs on the prototype's sample data.
edit('app.tsx', "      {isManager(S.state) ? devTools() : ''}", "      {devTools()}")
edit('app.tsx', """        <p className="small muted" style={{ margin: "0" }}>Simulates ServiceNow and the knowledge base. Managers only; these controls won't ship in the product.</p>""",
"""        <p className="small muted" style={{ margin: "0" }}>Simulates ServiceNow and the knowledge base. These controls won't ship in the product.</p>
        {S.liveFeed && S.liveFeed.panel()}""")
edit('app.tsx', """        <div className="stack">
          <span className="eyebrow">ServiceNow intake</span>""", """        {!(S.schedule && S.schedule.real() && S.qm.me()) && <><div className="stack">
          <span className="eyebrow">ServiceNow intake</span>""")
edit('app.tsx', """            <button className="btn sm danger" data-click="dev.reset">{icon('refresh', 14)}Reset sample data</button>
          </div>
        </div>""", """            <button className="btn sm danger" data-click="dev.reset">{icon('refresh', 14)}Reset sample data</button>
          </div>
        </div></>}""")
edit('app.tsx', """        {icon(open ? 'x' : 'code', 18)}<span>Dev</span>""", """        {icon(open ? 'x' : 'code', 18)}<span>Dev</span>{S.liveFeed && S.liveFeed.on() && <span className="dev-live" title="Live ServiceNow feed is on" />}""")
edit('app.tsx', "app.session && isManager(S.state)) S.togglePop('dev')", "app.session) S.togglePop('dev')")
print('patched dev')

# ---------- Toasts (2026-12-07): closable, the same message merged (×2, ×3…), at most 3 on screen,
# each one goes away on its own 4.5 s after it last appeared, and they never block the page.
edit('store.tsx', """function toast(state?: any, text?: any, tone?: any) {
  return { ...state, toasts: [...state.toasts, { id: ++toastSeq, text, tone }] }
}""", """const TOAST_MAX = 3
function toast(state?: any, text?: any, tone?: any) {
  const same = state.toasts.find((t) => t.text === text && t.tone === tone)
  const t = same ? { ...same, n: (same.n || 1) + 1, at: Date.now() } : { id: ++toastSeq, text, tone, n: 1, at: Date.now() }
  return { ...state, toasts: [...state.toasts.filter((x) => x !== same), t].slice(-TOAST_MAX) }
}""")
edit('store.tsx', """  // Toasts dismiss themselves after a few seconds, oldest first.
  let toastTimer = null, toastFor = null
  S.after(() => {
    const first = S.state.toasts[0]
    if (!first || toastFor === first.id) return
    clearTimeout(toastTimer)
    toastFor = first.id
    toastTimer = setTimeout(() => S.dispatch({ type: 'dismissToast', id: first.id }), 3800)
  })""", """  // Each toast dismisses itself 4.5 s after it last appeared (a repeat restarts its clock).
  const toastTimers = new Map()
  S.after(() => {
    for (const t of S.state.toasts) {
      const k = `${t.id}:${t.at}`
      if (toastTimers.has(k)) continue
      toastTimers.set(k, setTimeout(() => { toastTimers.delete(k); const cur = S.state.toasts.find((x) => x.id === t.id); if (cur && cur.at === t.at) S.dispatch({ type: 'dismissToast', id: t.id }) }, 4500))
    }
  })""")
edit('components/ui.tsx', """{icon(t.tone === 'crit' ? 'alert' : 'check', 16)}{t.text}</div>)}</div>""",
"""{icon(t.tone === 'crit' ? 'alert' : 'check', 16)}<span className="toast-t">{t.text}{t.n > 1 && <b className="toast-n"> ×{t.n}</b>}</span><button className="toast-x" data-click="ui.toastClose" data-v={t.id} aria-label="Dismiss">{icon('x', 14)}</button></div>)}</div>""")
edit('components/ui.tsx', """    'ui.infoClose': () => S.set(S.ui('p:info'), { id: null }),""", """    'ui.infoClose': () => S.set(S.ui('p:info'), { id: null }),
    'ui.toastClose': (el?: any) => S.dispatch({ type: 'dismissToast', id: Number(el.dataset.v) }),""")

# ---------- Ticket Explorer (2026-12-07): no section tabs. It opens on the ticket history, which
# has its own status filter; the resolution codes live on the Knowledge Base page.
edit('pages/explorer.tsx', """      {!cur && <>{S.tabs([
          // On real team data: the history of every INC ticket (explorer-live.js).
          ...(S.explorerLive && S.explorerLive.live() ? [{ id: 'live', label: 'Ticket history', icon: 'clock' }] : []),
          { id: 'codes', label: 'Resolution codes', count: state.codes.length, icon: 'book' },
        ], u.section, 'explorer.section')}
        {u.section === 'live' && S.explorerLive && S.explorerLive.live() && S.explorerLive.section()}
        {u.section === 'codes' && codes()}</>}""", """      {!cur && (S.explorerLive && S.explorerLive.live() ? S.explorerLive.section()
        : <div className="card"><div className="card-b empty">Sign in from the team roster and load a ServiceNow export to see every ticket's history.</div></div>)}""")
edit('store.tsx', "page: 'explorer', tab: 'codes' }", "page: 'kb' }")
edit('data/copilot.tsx', "kind: 'nav', page: 'explorer', opts: { tab: 'codes' } })", "kind: 'nav', page: 'kb' })")

# ---------- Knowledge Base (2026-12-07): the 14 standard resolution codes (the ones the Ticket
# Explorer used to list) can be added to the team's library in one click. Each one is logged like
# any other code (codeSave), so it can be edited or archived, and Copilot uses it.
edit('pages/knowledge-base.tsx', """          <button className="btn sm primary" data-click="kb.new">{icon('plus', 14)}Log a code</button>""",
"""          {missingStandard().length > 0 && <button className="btn sm" data-click="kb.standard" title={`Adds ${missingStandard().map((c) => c.code).join(', ')}`}>{icon('download', 14)}Add {missingStandard().length} standard code{missingStandard().length === 1 ? '' : 's'}</button>}
          <button className="btn sm primary" data-click="kb.new">{icon('plus', 14)}Log a code</button>""")
edit('pages/knowledge-base.tsx', """            : <>No resolution codes yet. Use <b>Log a code</b> to add the team's codes; codes made while resolving a ticket show up here too.</>}</div>}""",
"""            : <>No resolution codes yet. Use <b>Add standard codes</b> for the {S.RESOLUTION_CODES.length} standard ones, or <b>Log a code</b> to add the team's own; codes made while resolving a ticket show up here too.</>}</div>}""")
edit('pages/knowledge-base.tsx', """  async function save() {""", """  // Standard codes not in the library yet (archived ones count as there).
  const missingStandard = () => (S.RESOLUTION_CODES || []).filter((c) => !find(c.code))
  async function addStandard() {
    const list = missingStandard()
    if (!list.length) return
    let n = 0
    for (const c of list) {
      const steps = (S.RUNBOOK_STEPS.default || []).map((s, i) => `${i + 1}. ${s === 'Apply runbook fix' ? `Apply the fix: ${c.fix || c.title}` : s}`).join('\\n')
      if (await qm.send({ type: 'codeSave', mode: 'new', code: c.code, cause: c.cause, sub: c.sub, title: c.title, steps, runbook: c.runbook || '', note: 'Standard code' })) n++
      else break
    }
    S.dispatch({ type: 'toast', text: n ? `Added ${n} standard code${n === 1 ? '' : 's'} to the library` : "Couldn't add the standard codes" })
  }

  async function save() {""")
edit('pages/knowledge-base.tsx', """    'kb.save': () => save(),""", """    'kb.save': () => save(),
    'kb.standard': () => addStandard(),""")
print('patched explorer/kb/toasts')

# ---------- Automatic shift handover (2026-12-07): Manila <-> Budapest. lib/scope/auto-handover.tsx
# writes the handovers; the ported log keeps showing them. A handover in either direction is
# "verified on call" (handoverAck), since the call now only confirms what Scope sent.
edit('handover.tsx', "          ack: null,\n", "          ack: null, auto: !!e.auto, team: clip(e.team, 40),\n")
edit('handover.tsx', "if (h && h.dir === 'out' && !h.ack) h.ack", "if (h && !h.ack) h.ack")
edit('handover.tsx', """<td className="nowrap">{h.dir === 'in' ? <span className="pill good">Received</span> : h.ack ? <span className="pill good" title={`By ${V(q.nameOf(h.ack.by))}, ${V(q.fmtWhen(h.ack.at))}`}>Acknowledged</span> : <span className="pill warn">Given</span>}</td>""",
"""<td className="nowrap">{h.ack ? <span className="pill good" title={`By ${V(q.nameOf(h.ack.by))}, ${V(q.fmtWhen(h.ack.at))}`}>Verified on call</span> : <span className="pill warn">{h.dir === 'in' ? 'Received · verify' : 'Sent · verify'}</span>}{h.auto && <span className="pill" style={{ marginLeft: 4 }} title="Written by Scope">Auto</span>}</td>""")
edit('handover.tsx', """sub: <span className="muted small">{h.dir === 'out' ? (h.ack ? `Acknowledged by ${q.nameOf(h.ack.by)}, ${q.fmtWhen(h.ack.at)}` : 'Not acknowledged yet: mark it once the next shift confirms.') : `Logged by ${q.nameOf(h.by)}`}</span>""",
"""sub: <span className="muted small">{h.ack ? `Verified on call by ${q.nameOf(h.ack.by)}, ${q.fmtWhen(h.ack.at)}` : h.auto ? 'Written by Scope. Mark it verified once you have gone through it on the call.' : 'Not verified yet: mark it once you have gone through it on the call.'}</span>""")
edit('handover.tsx', """{h.dir === 'out' && !h.ack ? <button className="btn sm" data-click="ho.ack" data-v={h.id}>{icon('check', 14)}Acknowledged</button> : ''}""",
"""{!h.ack ? <button className="btn sm" data-click="ho.ack" data-v={h.id}>{icon('check', 14)}Verified on call</button> : ''}""")
edit('handover.tsx', "S.dispatch({ type: 'toast', text: 'Marked as acknowledged' })", "S.dispatch({ type: 'toast', text: 'Handover verified on call' })")
edit('handover.tsx', "S.handover = { view, log, page, kpi, due, unfinished, statusOf, statusPill, label,", "S.handover = { view, log, page, kpi, due, unfinished, statusOf, statusPill, label, text, toHandOver, ageEnd,")
edit('app.tsx', "desc: 'The handover you receive at the start of a shift, and the closing one you give the next shift with the unfinished tickets.'",
     "desc: 'Automatic shift handover with Budapest: the one we receive at the start of the shift, and the one Scope writes for them from our unfinished tickets. The call only verifies it.'")
print('patched auto handover')

# ---------- Direct links to live pages (2026-12-07): /handover etc. opened before the roster had
# loaded counted as "can't open" and bounced to Home. Wait for the roster first, and change the
# URL after the render, not during it (Next's router mustn't update mid-render).
edit('app.tsx', """    if (!canOpen(PAGES.find((p) => p.id === S.route.page))) {
      S.route = { page: 'home', key: Date.now() }
      try { history.replaceState(null, '', '/') } catch { /* sandboxed frame */ }
    }""", """    const asked = PAGES.find((p) => p.id === S.route.page)
    const rosterPending = asked && asked.live && !S.qm.loadedAt
    if (!rosterPending && !canOpen(asked)) {
      S.route = { page: 'home', key: Date.now() }
      setTimeout(() => { try { if (location.pathname !== '/') history.replaceState(null, '', '/') } catch { /* sandboxed frame */ } })
    }""")
print('patched direct links')

# ---------- KPI cards are semantic (2026-12-07): red = alert, green = healthy, blue = default.
# Any crit/warn state or tone shows red, good shows green, every other tone the default blue.
# A card can also carry insights: a lightbulb next to its (i) opens them.
edit('components/ui.tsx', "tone = 'sky', state, info, infoId,", "tone = 'sky', state, info, insights, infoId,")
edit('components/ui.tsx', "return <div className={cls('card kpi', 'k-' + (state || tone), state && 'state-' + state, className)} {...P(attrs(extra))}>",
     "const sem = (x) => (x === 'crit' || x === 'warn' ? 'crit' : x === 'good' ? 'good' : 'sky')\n    return <div className={cls('card kpi', 'k-' + sem(state || tone), state && 'state-' + (state === 'warn' ? 'crit' : state), className)} {...P(attrs(extra))}>")
edit('components/ui.tsx', "      {info && infoTip(infoId || 'kpi-' + label, label, info)}",
     "      {insights ? <span className=\"kpi-tips\">{insightTip(infoId || 'kpi-' + label, label, insights)}{info && infoTip(infoId || 'kpi-' + label, label, info)}</span> : info && infoTip(infoId || 'kpi-' + label, label, info)}")
edit('components/ui.tsx', "  // KPI card: a tinted card", """  // The lightbulb on a report card: what the numbers say (computed sentences), in a drawer.
  function insightTip(id, title, list) {
    const items = (list || []).filter(Boolean)
    const key = 'ins-' + id
    const open = S.ui('p:info').id === key
    if (open) drawer({ className: 'info-drawer', onClose: 'ui.infoClose', title: <><span className="eyebrow">{icon('bulb', 13)} Insights</span><h2>{title}</h2></>,
      body: <div className="stack ink2" style={{ gap: "12px" }}>{items.length ? items.map((x, i) => <span key={i}>• {x}</span>) : <span className="muted">Insights appear once there is data for this month.</span>}</div> })
    return <span className="info"><button className={cls('info-btn insight-btn', items.length && 'has')} aria-label={`Insights: ${title}`} aria-haspopup="dialog" aria-expanded={open} data-click="ui.info" data-v={key} title={items.length ? `${items.length} insight${items.length === 1 ? '' : 's'}` : 'No insights yet'}>{icon('bulb', 16)}</button></span>
  }

  // KPI card: a tinted card""")
edit('components/ui.tsx', "infoTip, kpiShell,", "infoTip, insightTip, kpiShell,")
edit('handover.tsx', "label: 'Handed to us', icon: 'swap', tone: 'navy',", "label: 'Handed to us', icon: 'swap', tone: 'sky', state: ins.length && ins.every((h) => h.ack) ? 'good' : undefined,")

# Monthly report: insights move from the (i) drawer to their own lightbulb on each card.
edit('report-analytics.tsx', """info: <><span>{x.info}</span>{(I[KI[x.label]] || []).filter(Boolean).length > 0 && <><span><b>Insights</b></span>{I[KI[x.label]].filter(Boolean).map((t, _i) => <span key={_i}>• {t}</span>)}</>}</> })))}""",
     """info: <span>{x.info}</span>, insights: I[KI[x.label]] || [] })))}""")
edit('report-analytics.tsx', """<span className="spacer" />{tip(id, title, what, I[id.replace('ra-', '')])}</div>""",
     """<span className="spacer" /><span className="row tight" style={{ flexWrap: 'nowrap' }}>{S.insightTip(id, title, I[id.replace('ra-', '')])}{S.infoTip(id, title, <span>{what}</span>)}</span></div>""")
edit('report-analytics.tsx', "  S.reportAnalytics = section\n", """  S.reportAnalytics = section
  // For Copilot's "summarize this month": the KPIs and every insight sentence of a month.
  S.reportInsights = (k) => { const m = model(k); return { I: insights(m), kpis: kpiDefs(m).map((x) => ({ label: x.label, value: x.value, d: x.d.text })) } }
""")
# Monthly report: "Summarize this month" asks Copilot for a summary of the month on screen.
edit('report-live.tsx', """        <span className="spacer" />
        <details className="dd">""", """        <span className="spacer" />
        <button className="btn sm" data-click="mr.summary">{icon('spark', 14)}Summarize this month</button>
        <details className="dd">""")
edit('report-live.tsx', "  S.reportLive = page\n", """  S.reportLive = page
  S.reportMonth = { build, monthLabel, current: () => ui().k }
""")
edit('report-live.tsx', "    'mr.month': (el?: any) => S.set(ui(), { k: el.value }),", """    'mr.month': (el?: any) => S.set(ui(), { k: el.value }),
    'mr.summary': () => S.nav('copilot', { ask: `Summarize the ${monthLabel(ui().k)} report`, reportK: ui().k }),""")
print('patched kpi semantics, insights, month summary')

# ---------- Handover page as one card (2026-12-08): the log gets a second tab, "To hand over to
# Budapest" (auto-handover.tsx's nextPanel). A received handover is verified right in its row, and
# verifying puts its tickets in our queue (S.autoHandover.afterVerify).
edit('handover.tsx', "const lui = () => S.ui('p:explorer:ho', { open: null, dir: '' })", "const lui = () => S.ui('p:explorer:ho', { open: null, dir: '', tab: 'log' })")
edit('handover.tsx', """      <div className="card-h"><h2>Shift handovers</h2><span className="spacer" />
        <Select""", """      <div className="card-h">{S.autoHandover ? S.tabs([{ id: 'log', label: 'Handovers', icon: 'swap', count: v.all.length }, { id: 'next', label: S.autoHandover.nextLabel(), icon: 'upload', count: S.autoHandover.nextCount() }], u.tab, 'ho.tab') : <h2>Shift handovers</h2>}<span className="spacer" />
        {u.tab === 'next' && S.autoHandover ? S.autoHandover.nextActions() : <><Select""")
edit('handover.tsx', """{icon('plus', 14)}New handover</button></div>""", """{icon('plus', 14)}New handover</button></>}</div>""")
edit('handover.tsx', """      <div className="tbl-wrap ho-scroll"><table className="tbl">""", """      {u.tab === 'next' && S.autoHandover ? S.autoHandover.nextPanel() : <div className="tbl-wrap ho-scroll"><table className="tbl">""")
edit('handover.tsx', """to log the one you received or write the closing one.</div>}
      </div>
    </section>""", """to log the one you received or write the closing one.</div>}
      </div>}
    </section>""")
edit('handover.tsx', """<span className="pill warn">{h.dir === 'in' ? 'Received · verify' : 'Sent · verify'}</span>""",
     """<button className="btn sm primary" data-click="ho.ack" data-v={h.id} title={h.dir === 'in' ? 'Verified on the call: put these tickets in our queue' : 'Verified on the call with the next team'}>{icon('check', 13)}{h.dir === 'in' ? 'Verify & take tickets' : 'Mark verified'}</button>""")
edit('handover.tsx', "    'ho.ack': async (el?: any) => { if (await qm.send({ type: 'handoverAck', id: el.dataset.v })) S.dispatch({ type: 'toast', text: 'Handover verified on call' }) },",
     "    'ho.ack': async (el?: any) => { if (await qm.send({ type: 'handoverAck', id: el.dataset.v })) { S.dispatch({ type: 'toast', text: 'Handover verified on call' }); if (S.autoHandover) S.autoHandover.afterVerify(el.dataset.v) } },\n    'ho.tab': (el?: any) => S.set(lui(), { tab: el.dataset.v, open: null }),")
print('patched handover tabs')

# ---------- Team Management (2026-12-08): no Attendance tab. "Roster & access" becomes "Team
# Roster" and carries attendance: sign-in time vs the shift start, today's changes, and the last
# 30 days (signed in / scheduled) per person. Old links to the Attendance tab land on it.
edit('pages/team.tsx', "{ id: 'roster', label: 'Roster & access',", "{ id: 'roster', label: 'Team Roster',")
edit('pages/team.tsx', "        { id: 'attendance', label: 'Attendance', icon: 'clock' },\n", "")
edit('pages/team.tsx', "u.tab === 'rota' ? 'schedule' : u.tab", "u.tab === 'rota' ? 'schedule' : u.tab === 'attendance' ? 'roster' : u.tab")
edit('pages/team.tsx', "      {tab === 'attendance' && (S.schedule.real() ? S.schedule.attendancePanel() : attendance())}\n", "")
edit('schedule.tsx', """    const canQueue = !!me // anyone on the roster (lead, 2026-12-02)
""", """    const canQueue = !!me // anyone on the roster (lead, 2026-12-02)
    // Attendance (was its own tab): sign-in vs shift start today, and the last 30 days.
    const st = S.queue ? S.queue.view().settings : {}
    const startAt = (shift) => { const [h, m] = String((shift === 'LATE' ? st['late.start'] : st['early.start']) || '00:00').split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime() }
    const days30 = Array.from({ length: 30 }, (_, i) => R().addDays(today, -i - 1))
    const signed = new Set(view().presence.map((x) => `${x.day}|${x.soeid}`))
    const att = (soeid) => { let sched = 0, inDays = 0, leave = 0; for (const d of days30) { const pl = planFor(soeid, d); if (pl.role === 'LEAVE') leave++; else if (pl.ready) { sched++; if (signed.has(`${d}|${soeid}`)) inDays++ } } return { sched, inDays, leave } }
    const scheduledToday = active.filter((p) => planFor(p.soeid, today).ready)
""")
edit('schedule.tsx', """        {S.kpi({ label: 'Signed in today', icon: 'clock', tone: 'good', value: pres.size })}
        {S.kpi({ label: 'On leave today', icon: 'cal', tone: 'azure', value: active.filter((p) => planFor(p.soeid, today).role === 'LEAVE').length })}
        {S.kpi({ label: 'Open tickets on people', icon: 'alert', tone: 'navy', value: Qv.tickets.filter((t) => S.queue.isOpen(t) && S.queue.owner(t)).length })}""",
"""        {S.kpi({ label: 'Signed in today', icon: 'clock', tone: scheduledToday.length && scheduledToday.every((p) => pres.get(p.soeid)) ? 'good' : 'sky', value: pres.size, unit: ` / ${scheduledToday.length} scheduled` })}
        {S.kpi({ label: 'Not signed in yet', icon: 'user', tone: scheduledToday.some((p) => !pres.get(p.soeid)) ? 'warn' : 'good', value: scheduledToday.filter((p) => !pres.get(p.soeid)).length, foot: 'Scheduled today' })}
        {S.kpi({ label: 'On leave today', icon: 'cal', tone: 'azure', value: active.filter((p) => planFor(p.soeid, today).role === 'LEAVE').length, foot: `${Qv.tickets.filter((t) => S.queue.isOpen(t) && S.queue.owner(t)).length} open tickets on people` })}""")
edit('schedule.tsx', """<th className="r">Handled today</th><th className="r">Open now</th></tr></thead>""",
     """<th className="r">Handled today</th><th className="r">Open now</th><th className="r" title="Attendance, last 30 days: days signed in out of days scheduled. Leave days are not counted as scheduled.">30 days</th></tr></thead>""")
edit('schedule.tsx', """            <td className="nowrap small">{pr ? <span className="mono">{S.fmtTime(pr.firstAt)}</span> : <span className="muted">—</span>}</td>""",
     """            <td className="nowrap small">{pr ? (() => { const after = pr.shift && pr.shift !== 'OFF' ? Math.round((pr.firstAt - startAt(pr.shift)) / 60e3) : null; return <><span className="mono">{S.fmtTime(pr.firstAt)}</span>{after != null && <span className="muted"> · {after <= 0 ? 'before start' : `${after} min after start`}</span>}{pr.edits.length > 0 && <span className="pill warn" style={{ marginLeft: 6 }} title={pr.edits.map((e) => `${S.fmtTime(e.at)}: ${e.reason}`).join('\\n')}>Changed: {pr.edits[pr.edits.length - 1].reason}</span>}</> })() : pl.ready && p.active !== false ? <span className="crit-ink">Not yet</span> : <span className="muted">—</span>}</td>""")
edit('schedule.tsx', """            <td className="r">{Qv.tickets.filter((t) => S.queue.isOpen(t) && S.queue.owner(t) === p.soeid).length}</td></tr> })}</tbody>""",
     """            <td className="r">{Qv.tickets.filter((t) => S.queue.isOpen(t) && S.queue.owner(t) === p.soeid).length}</td>
            <td className="r nowrap">{p.active === false ? <span className="muted">—</span> : (() => { const a = att(p.soeid); return <span title={`${a.inDays} of ${a.sched} scheduled days signed in · ${a.leave} leave day${a.leave === 1 ? '' : 's'}`}>{a.inDays} / {a.sched}{a.leave ? <span className="muted small"> · {a.leave} leave</span> : ''}</span> })()}</td></tr> })}</tbody>""")
edit('app.tsx', "Roster, access, shift coverage, and attendance.", "Team roster with attendance, shift coverage, queues and settings.")
print('patched team roster')

# ---------- Sign-in (2026-12-08): no "Internal tool" line; a "Change workspace" link on the
# sign-in card opens the workspace cards again. Scope still opens in Solution Center unless
# this browser picked another workspace.
edit('app.tsx', "    wsId: 'sc',\n", "    wsId: workspaceById(storage.get(WS_KEY)) ? storage.get(WS_KEY) : 'sc',\n")
edit('app.tsx', """              <b>{ws.name}</b>
            </span>
            <span className="spacer" />
          </div>
          <h1>Sign in</h1>""", """              <b>{ws.name}</b>
            </span>
            <span className="spacer" />
            <button type="button" className="link-btn small" data-click="app.changeWs">Change workspace</button>
          </div>
          <h1>Sign in</h1>""")
edit('app.tsx', """        <span className="small muted">Internal tool · authorised users only</span>
      </main>""", """      </main>""")
edit('app.tsx', """        <span className="small ws-foot">Internal tool · authorised users only</span>
""", "")
print('patched sign-in workspace link')

# ---------- Knowledge Base seed (2026-12-08): the library starts with the 14 standard
# resolution codes (S.RESOLUTION_CODES), logged by "Scope". The team edits or archives them like
# any other code (codeSave / codeArchive); a team code with the same number can't be logged.
edit('queue.tsx', """    for (const ev of events) {
      const e = ev.e || {}
      // Team settings and queues""", """    for (const c of S.RESOLUTION_CODES || []) {
      if (!CODE_RE.test(c.code || '') || codeDefs.has(c.code)) continue
      const steps = (S.RUNBOOK_STEPS && S.RUNBOOK_STEPS.default || []).map((s, i) => `${i + 1}. ${s === 'Apply runbook fix' ? `Apply the fix: ${c.fix || c.title}` : s}`).join('\\n')
      codeDefs.set(c.code, { cause: c.cause, sub: c.sub, title: c.title, steps, runbook: c.runbook || '', by: 'Scope', at: 0, editBy: null, editAt: null })
    }
    for (const ev of events) {
      const e = ev.e || {}
      // Team settings and queues""")
print('patched kb seed')

# ---------- Roster titles (2026-12-08): an optional "title" in roster.json (e.g. "Manager")
# shows instead of the access role's name. Access still comes from accessRole (Manager = Lead).
edit('app.tsx', "<span className={cls('pill', p.accessRole === 'Lead' ? 'accent' : '')}>{p.accessRole === 'Lead' ? 'Lead' : 'Analyst'}</span>",
     "<span className={cls('pill', p.accessRole === 'Lead' ? 'accent' : '')} title={p.title ? `${p.title} (${p.accessRole === 'Lead' ? 'Lead' : 'Analyst'} access)` : undefined}>{p.title || (p.accessRole === 'Lead' ? 'Lead' : 'Analyst')}</span>")
edit('schedule.tsx', "<td><span className={cls('pill', p.accessRole === 'Lead' && 'accent')}>{p.accessRole === 'Lead' ? 'Lead' : 'Analyst'}</span></td>",
     "<td><span className={cls('pill', p.accessRole === 'Lead' && 'accent')} title={p.title ? `${p.title} (${p.accessRole === 'Lead' ? 'Lead' : 'Analyst'} access)` : undefined}>{p.title || (p.accessRole === 'Lead' ? 'Lead' : 'Analyst')}</span></td>")
print('patched roster titles')

# ---------- Prototype (2026-12-08): every sign-in starts with an empty queue (Dev panel switch,
# on by default); tickets arrive with Pull now / the live feed. See lib/scope/dev-states.tsx.
edit('app.tsx', """      signIn(p.accessRole === 'Lead' ? 'lead' : 'analyst')
    },""", """      signIn(p.accessRole === 'Lead' ? 'lead' : 'analyst')
      if (S.devStates) S.devStates.onSignIn()
    },""")
print('patched sign-in empty queue')

# ---------- Header (2026-12-08): the ServiceNow pill is the live feed's health monitor
# (live-feed.tsx monitor()); no "Import data" button. Loading an export stays in its popover.
edit('app.tsx', "    if (S.schedule && S.schedule.real() && S.qm.me()) return S.queue.importPill()", "    if (S.schedule && S.schedule.real() && S.qm.me()) return S.liveFeed && S.liveFeed.monitor ? S.liveFeed.monitor() : S.queue.importPill()")
print('patched feed monitor')

# ---------- Monthly report (2026-12-08): no "For transparency" callout; the report reads
# S.reportView() (report-seed.tsx: the team's data plus a seeded 90-day history), so it always
# has data, pulled today or not.
edit('report-live.tsx', """      <div className="callout accent small">{icon('info', 15)}<span><b>For transparency, not forced equality:</b> daily volumes differ, so look at the spread and tickets per day worked, not just totals. Everyone on the team can see this page.</span></div>
""", "")
edit('report-live.tsx', """  function months() {
    const v = Q().view()""", """  function months() {
    const v = S.reportView ? S.reportView() : Q().view()""")
edit('report-live.tsx', """  function build(k?: any) {
    const v = Q().view()""", """  function build(k?: any) {
    const v = S.reportView ? S.reportView() : Q().view()""")
edit('report-analytics.tsx', "    return Q().view().tickets.filter((t) => t.incSeen && t.tagAt", "    return (S.reportView ? S.reportView() : Q().view()).tickets.filter((t) => t.incSeen && t.tagAt")
edit('report-analytics.tsx', "    const recv = Q().view().tickets.filter(", "    const recv = (S.reportView ? S.reportView() : Q().view()).tickets.filter(")
print('patched report seed')

# Dev panel (2026-12-08): short, no long descriptions.
edit('app.tsx', """        <p className="small muted" style={{ margin: "0" }}>Simulates ServiceNow and the knowledge base. These controls won't ship in the product.</p>
""", "")
print('patched dev panel text')
