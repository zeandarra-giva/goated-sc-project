// Ported from Scope Lite (js/pages/explorer.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon, infoTip, prio } = S
  const { BREACH_REASONS, DAY, PRIORITIES, initials, RES_GOAL_H, ROOT_CAUSES, avg, byId, fmtDate, fmtDateTime, fmtH, fmtTime } = S

  // Ticket Explorer works like a browser: the first tab is the explorer itself
  // (Ticket history and resolution codes) and is always there. Tickets and
  // resolution codes open in their own closable tabs beside it, and stay open
  // while you move around Scope.
  const tabKey = { ticket: (id?: any) => 'tk:' + id, code: (c?: any) => 'cd:' + c }

  // <option> with the selected attribute (the morph reads it to set the value).
  const opt = (cur?: any, value?: any, label: any = value) => <option value={value} {...P(attrs({ selected: String(cur) === String(value) }))}>{label}</option>

  // Page state. A deep link can carry { tab }, and also { ticket } or { code }
  // to open that resolved ticket or resolution code in its own tab.
  const pageUi = () => S.ui('p:explorer', () => {
    const r = S.route
    let active = 'home'
    if (r.ticket && S.state.history.some((h) => h.id === r.ticket)) active = tabKey.ticket(r.ticket)
    else if (r.code && S.state.codes.some((c) => c.code === r.code)) active = tabKey.code(r.code)
    if (active !== 'home') S.dispatch({ type: 'explorerTabOpen', id: active })
    // Ticket history opens first. Old links to the removed Resolved tickets and
    // Handover log tabs land there too (the handover log is on the Handover page).
    const section = r.tab && r.tab !== 'tickets' && r.tab !== 'handover' ? r.tab : 'live'
    return { section: section === 'live' && !(S.explorerLive && S.explorerLive.live()) ? 'codes' : section, active }
  })

  // The open tabs, in the order they were opened.
  function openTabs(state?: any) {
    return state.explorerTabs.map((k) => {
      if (k.startsWith('tk:')) { const h = state.history.find((x) => x.id === k.slice(3)); return h && { key: k, kind: 'ticket', h, label: h.desc, id: h.id } }
      const c = state.codes.find((x) => x.code === k.slice(3)); return c && { key: k, kind: 'code', c, label: c.title, id: c.code }
    }).filter(Boolean)
  }

  // Moving between the explorer sections or tabs drops the section's own state
  // (filters, the open drawer), as the React page did when it remounted them.
  const resetSections = () => S.resetUi('p:explorer:')
  const setActive = (key?: any) => {
    const u = pageUi()
    if (u.active !== key) resetSections()
    S.set(u, { active: key })
  }
  const open = (key?: any) => { S.dispatch({ type: 'explorerTabOpen', id: key }); setActive(key) }
  const openTicket = (id?: any) => open(tabKey.ticket(id))
  const openCode = (code?: any) => open(tabKey.code(code))
  const close = (key?: any) => {
    const u = pageUi()
    const tabs = openTabs(S.state)
    const i = tabs.findIndex((t) => t.key === key)
    S.dispatch({ type: 'explorerTabClose', id: key })
    if (u.active === key) { const rest = tabs.filter((t) => t.key !== key); setActive(rest.length ? rest[Math.min(i, rest.length - 1)].key : 'home') }
  }

  S.pages.explorer = function Explorer() {
    const u = pageUi()
    const state = S.state
    const tabs = openTabs(state)
    const cur = tabs.find((t) => t.key === u.active)
    return <>{tabs.length > 0 && <div className="tabstrip" role="tablist" aria-label="Open tabs">
        <div className={cls('btab pinned', !cur && 'on')} role="tab" aria-selected={!cur}>
          <button className="btab-open" data-click="explorer.tab" data-v="home">{icon('search', 15)}<span className="btab-t">Ticket Explorer</span></button>
        </div>
        {tabs.map((t, _i) => <div key={t.key} className={cls('btab', u.active === t.key && 'on')} role="tab" aria-selected={u.active === t.key} title={`${V(t.id)} · ${V(t.label)}`} data-key={t.key}>
            <button className="btab-open" data-click="explorer.tab" data-v={t.key}>
              {icon(t.kind === 'code' ? 'book' : 'doc', 15)}<span className="btab-t"><span className="mono">{t.id}</span> {t.label}</span>
            </button>
            <button className="btab-x" aria-label={`Close ${V(t.id)}`} data-click="explorer.close" data-v={t.key}>{icon('x', 13)}</button>
          </div>)}
      </div>}
      {!cur && (S.explorerLive && S.explorerLive.live() ? S.explorerLive.section()
        : <div className="card"><div className="card-b empty">Sign in from the team roster and load a ServiceNow export to see every ticket's history.</div></div>)}
      {cur && cur.kind === 'ticket' && ticketPage(cur)}
      {cur && cur.kind === 'code' && codePage(cur)}</>
  }

  function ticketHead(h?: any) {
    return <><div className="row"><span className="mono">{h.id}</span>{prio(h.priority)}<span className={`pill ${V(h.slaMet ? 'good' : 'crit')}`}>{h.slaMet ? 'SLA met' : 'SLA breached'}</span></div><h3 style={{ font: "600 17px/1.3 var(--f-cond)" }}>{h.desc}</h3></>
  }
  const ticketSub = (h?: any) => <span className="small ink2">{h.businessApp} · {h.productGroup} · {h.channel} · {byId[h.analyst]?.name} ({h.assignmentGroup})</span>

  // A popped-out ticket: the same journey as the drawer, as a full page.
  function ticketPage(t?: any) {
    const h = t.h
    return <section key={t.key} className="card ticket-page" data-key={t.key}>
      <div className="card-h" style={{ alignItems: "flex-start" }}>
        <div className="stack" style={{ gap: "4px", flex: "1", minWidth: "0" }}>{ticketHead(h)}{ticketSub(h)}</div>
        <button className="btn sm" data-click="explorer.close" data-v={t.key}>{icon('x', 14)}Close tab</button>
      </div>
      <div className="card-b stack lg">{journeyBody(h, { onOpen: 'explorer.openTicket', onCode: 'explorer.openCode' })}</div>
    </section>
  }

  // onOpen and onCode are action names; the handler gets the ticket id or code in data-v.
  function journeyBody(h: any, { onOpen, onCode }: any) {
    const state = S.state
    const info = state.codes.find((c) => c.code === h.code)
    const a = (S.assist ? S.assist(h.desc, h.code, h.id) : null) || { similar: [] }
    const qaItems = [['Documentation complete', h.qa.documentation], ['Customer contact logged', h.qa.contactLogged], ['Correct resolution code', h.qa.correctCode], ['Fix validated with customer', h.qa.validated], ['SLA met', h.slaMet]]
    const score = Math.round((qaItems.filter((x) => x[1]).length / qaItems.length) * 100)
    return <><div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "10px" }}>
        {[['E2E MTTR', fmtH(h.ezeH)], ['RES MTTR', fmtH(h.resH)], ['Lost time', fmtH(h.lostH)], ['FCR', h.fcr ? 'Yes' : 'No'], ['Transfers', h.transfers]].map(([k, v], _i) => <div key={_i} className="stack" style={{ gap: "2px" }}><span className="eyebrow">{k}</span><b className="num" style={{ fontSize: "18px", fontFamily: "var(--f-cond)" }}>{v}</b></div>)}
      </div>
      <div className="callout accent" style={{ flexDirection: "column", gap: "4px" }}>
        <div className="row"><span className="eyebrow">Resolution code</span><span className="code-chip" style={{ fontSize: "14px" }}>{h.code}</span>{onCode && <button className="btn ghost sm" data-click={onCode} data-v={h.code}>{icon('book', 13)}Open code</button>}{info?.automatable && <span className="pill plain">{icon('bolt', 11)}Automatable</span>}</div>
        <b>{info?.title}</b>
        {info && <span className="small ink2">{ROOT_CAUSES[info.cause].label} · {ROOT_CAUSES[info.cause].subs[info.sub]} · {info.runbook}</span>}
      </div>
      <div className="stack">
        <div className="section-title">Resolution details</div>
        <dl className="details">
          <dt>Solved by</dt><dd><span className="row tight"><span className="avatar sm">{initials(byId[h.analyst]?.name || '?')}</span>{byId[h.analyst]?.name} · {h.assignmentGroup}</span></dd>
          <dt>Problem category</dt><dd>{h.category}</dd>
          <dt>Business application</dt><dd>{h.businessApp}</dd>
          <dt>Diagnosis note</dt><dd>{h.diagNote || '—'}</dd>
          <dt>Remedy / fix note</dt><dd>{h.fixNote || '—'}</dd>
          <dt>Breach reason</dt><dd>{h.breachCode ? <><span className="pill crit">{h.breachCode}</span> {BREACH_REASONS[h.breachCode]} · {fmtH(h.overH)} over the {PRIORITIES[h.priority].slaH}h SLA</> : <span className="muted">SLA met</span>}</dd>
          <dt>Deflection candidate</dt><dd>{h.deflect ? <><span className="pill accent">Yes</span> {h.deflect}</> : <span className="muted">No</span>}</dd>
          <dt>Escalation target</dt><dd>{h.escalatedTo ? `${h.escalatedTo} (${h.transfers} transfer${h.transfers > 1 ? 's' : ''})` : <span className="muted">Not escalated</span>}</dd>
        </dl>
      </div>
      <div className="stack">
        <div className="section-title">Resolution journey</div>
        <ol className="timeline">
          {h.journey.map((j, _i) => <li key={_i}>
              <span className="t">{fmtDate(j.at)}<br />{fmtTime(j.at)}</span>
              <span className={`rail-l ${V(j.stage === 'Transfer' ? 'warn' : j.stage === 'Validated' ? 'good' : '')}`} />
              <div className="c"><b>{j.stage}</b><span className="small ink2">{j.note}</span></div>
            </li>)}
        </ol>
      </div>
      <div className="stack">
        <div className="row"><div className="section-title">QA score</div><span className="spacer" /><span className={`pill ${V(score >= 80 ? 'good' : score >= 60 ? 'warn' : 'crit')}`}>{score}/100</span></div>
        {qaItems.map(([l, ok], _i) => <div key={_i} className="row small"><span style={sx(`color:${V(ok ? 'var(--good)' : 'var(--crit)')}`)}>{icon(ok ? 'check' : 'x', 15)}</span>{l}</div>)}
      </div>
      <div className="stack">
        <div className="row"><div className="section-title">Similar incidents</div><span className="muted small">keyword match, no AI</span></div>
        {a.similar.map((s, _i) => <button key={`sim-${V(s.id)}`} className="list-row small" style={{ background: "none", border: "0", borderBottom: "1px solid var(--line)", cursor: "pointer", textAlign: "left" }} data-click={onOpen} data-v={s.id} data-key={`sim-${V(s.id)}`}>
            <span className="mono">{s.id}</span>
            <span className="ink2" style={{ flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.desc}</span>
            <span className="code-chip">{s.code}</span><span className="num muted">{fmtH(s.resH)}</span>
          </button>)}
        {!a.similar.length && <span className="muted small">No close matches.</span>}
      </div></>
  }

  function codes() {
    const state = S.state
    const u = S.ui('p:explorer:codes', { cat: 'All' })
    const stats = state.codes.map((c) => {
      const used = state.history.filter((h) => h.code === c.code)
      return { ...c, n: used.length, res: avg(used.map((x) => x.resH)), fcr: used.length ? used.filter((x) => x.fcr).length / used.length : NaN, last: Math.max(0, ...used.map((x) => x.resolvedAt)) }
    }).filter((c) => u.cat === 'All' || c.cause === u.cat).sort((a, b) => b.n - a.n)
    return <section className="card">
      <div className="row" style={{ padding: "12px" }}>
        <Select id="code-cat" className="in" data-change="explorer.cat" aria-label="Category">{opt(u.cat, 'All', 'All categories')}{K(Object.entries<any>(ROOT_CAUSES).map(([k, v]) => opt(u.cat, k, v.label)))}</Select>
        <span className="spacer" />
        {infoTip('explorer-codes', 'Resolution codes', <><span>Format <span className="mono">CATEGORY-SUBCATEGORY-NN</span>, e.g. NET-VPN-01. The category and subcategory come from the root cause picked in the resolution journey.</span>
          <span>A new code is minted when an analyst marks a fix as new. <b>Auto-fix</b> codes can be proposed as automated fixes that a manager approves.</span></>)}
      </div>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Code</th><th>Resolution</th><th>Root cause</th><th>Runbook</th><th className="r">Uses</th><th className="r">Avg RES MTTR</th><th className="r">FCR rate</th><th>Last used</th><th>Automation</th></tr></thead>
          <tbody>
            {stats.map((c, _i) => <tr key={c.code} className="click" data-click="explorer.openCode" data-v={c.code} title="Open in a new tab" data-key={c.code}>
                <td className="nowrap"><span className="code-chip">{c.code}</span> {icon('external', 12)}</td>
                <td style={{ minWidth: "220px" }}>{c.title}</td>
                <td className="nowrap small">{ROOT_CAUSES[c.cause].label} · {ROOT_CAUSES[c.cause].subs[c.sub]}</td>
                <td className="nowrap small">{c.runbook}</td>
                <td className="r">{c.n}</td>
                <td className="r" {...P(attrs({ style: c.res >= RES_GOAL_H ? 'color:var(--crit)' : null }))}>{fmtH(c.res)}</td>
                <td className="r">{isNaN(c.fcr) ? '—' : Math.round(c.fcr * 100) + '%'}</td>
                <td className="nowrap small">{c.last ? fmtDate(c.last) : '—'}</td>
                <td>{c.automatable ? <span className="pill accent" {...P(attrs({ title: c.fix }))}>Auto-fix</span> : <span className="pill plain">Manual</span>}</td>
              </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  }

  // A resolution code opened in its own tab: its runbook, how it performs and
  // the tickets it closed.
  function codePage(t?: any) {
    const c = t.c
    const state = S.state
    const used = state.history.filter((h) => h.code === c.code)
    const recent = used.filter((h) => h.resolvedAt >= state.now - 30 * DAY)
    const live = S.pageForCode(state.kb, state.kb.kbs.map((k) => k.id), c.code)
    const draft = !live && S.pageForCode(state.kb, state.kb.kbs.map((k) => k.id), c.code, { published: false })
    const steps = live && (S.chunksOf(live).find((x) => /steps|workaround/i.test(x.heading)) || S.chunksOf(live)[0])
    const apps = Object.entries<any>(used.reduce((m, h) => ({ ...m, [h.businessApp]: (m[h.businessApp] || 0) + 1 }), {} as any)).sort((a, b) => b[1] - a[1])
    const fcr = used.length ? used.filter((x) => x.fcr).length / used.length : NaN
    const kbPage = live || draft
    return <div key={t.key} style={{ display: "contents" }} data-key={t.key}>
      <section className="card">
        <div className="card-h" style={{ alignItems: "flex-start" }}>
          <div className="stack" style={{ gap: "6px", flex: "1", minWidth: "0" }}>
            <div className="row"><span className="code-chip" style={{ fontSize: "14px" }}>{c.code}</span>{c.automatable ? <span className="pill accent">{icon('bolt', 11)}Auto-fix</span> : <span className="pill plain">Manual</span>}</div>
            <h2>{c.title}</h2>
            <span className="small ink2">{ROOT_CAUSES[c.cause].label} › {ROOT_CAUSES[c.cause].subs[c.sub]} · {c.runbook}{c.automatable ? ` · ${c.fix}` : ''}</span>
          </div>
          <button className="btn sm" data-click="explorer.close" data-v={t.key}>{icon('x', 14)}Close tab</button>
        </div>
        <div className="card-b grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "10px" }}>
          {[['Uses', used.length], ['Last 30 days', recent.length], ['Avg RES MTTR', fmtH(avg(used.map((x) => x.resH)))], ['FCR rate', isNaN(fcr) ? '—' : Math.round(fcr * 100) + '%'], ['Last used', used.length ? fmtDate(Math.max(...used.map((x) => x.resolvedAt))) : '—']].map(([k, v], _i) => <div key={_i} className="stack" style={{ gap: "2px" }}><span className="eyebrow">{k}</span><b className="num" style={{ fontSize: "18px" }}>{v}</b></div>)}
        </div>
      </section>
      <section className="grid g-3-1">
        <div className="card">
          <div className="card-h"><h3>Runbook</h3>{live && <span className="muted small">{live.live.title} · v{live.live.version}</span>}<span className="spacer" />
            {kbPage && <button className="btn ghost sm" data-click="explorer.kbOpen" data-v={kbPage.id}>{icon('book', 14)}Open in Knowledge Base</button>}
          </div>
          <div className="card-b">
            {steps ? S.docText(steps.text)
              : draft ? <div className="callout warn small">{icon('alert', 15)}<span><b>{draft.draft.title}</b> is a draft only. Copilot and analysts can't rely on it until it's published.</span></div>
              : <div className="callout warn small">{icon('alert', 15)}<span>No knowledge base page covers this code yet.</span><span className="spacer" /><button className="btn sm" data-click="explorer.kbWrite" data-v={c.code} data-runbook={c.runbook}>{icon('plus', 13)}Write it</button></div>}
          </div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Business apps</h3></div>
          <div className="card-b stack">
            {apps.map(([a, n], _i) => <div key={_i} className="row small"><span style={{ flex: "1" }}>{a}</span><b className="num">{n}</b></div>)}
            {!apps.length && <span className="muted small">Not used yet.</span>}
          </div>
        </div>
      </section>
      <section className="card">
        <div className="card-h"><h3>Tickets closed with this code</h3><span className="muted small">most recent first · click to open in a tab</span></div>
        <div className="tbl-wrap tbl-scroll">
          <table className="tbl">
            <thead><tr><th>Ticket</th><th>Solved by</th><th>Business app</th><th>Resolved</th><th className="r">RES MTTR</th><th>SLA</th></tr></thead>
            <tbody>
              {used.slice(0, 50).map((h, _i) => <tr key={h.id} className="click" data-click="explorer.openTicket" data-v={h.id} data-key={h.id}>
                  <td className="nowrap"><span className="mono">{h.id}</span><div className="small muted" style={{ maxWidth: "300px", overflow: "hidden", textOverflow: "ellipsis" }}>{h.desc}</div></td>
                  <td className="nowrap">{byId[h.analyst]?.name || '—'}</td>
                  <td className="nowrap">{h.businessApp}</td>
                  <td className="nowrap small">{fmtDateTime(h.resolvedAt)}</td>
                  <td className="r">{fmtH(h.resH)}</td>
                  <td><span className={`pill ${V(h.slaMet ? 'good' : 'crit')}`}>{h.slaMet ? 'Met' : 'Breached'}</span></td>
                </tr>)}
            </tbody>
          </table>
          {!used.length && <div className="empty">No tickets have used this code yet.</div>}
        </div>
      </section>
    </div>
  }

  // ---------- Handlers ----------
  S.on({
    'explorer.tab': (el?: any) => setActive(el.dataset.v),
    'explorer.close': (el?: any) => close(el.dataset.v),
    'explorer.section': (el?: any) => {
      const u = pageUi()
      if (u.section !== el.dataset.v) resetSections()
      S.set(u, { section: el.dataset.v })
    },
    'explorer.openTicket': (el?: any) => openTicket(el.dataset.v),
    'explorer.openCode': (el?: any) => openCode(el.dataset.v),
    'explorer.cat': (el?: any) => S.set(S.ui('p:explorer:codes'), { cat: el.value }),
    'explorer.kbOpen': (el?: any) => S.nav('kb', { kbPage: el.dataset.v }),
    'explorer.kbWrite': (el?: any) => S.nav('kb', { create: el.dataset.runbook, code: el.dataset.v }),
  })
})()
