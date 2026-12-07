// Ported from Scope Lite (js/explorer-live.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon } = S
  const Q = () => S.queue
  const qm = () => S.qm

  const ui = () => S.ui('p:explorer:live', { q: '', status: 'All', who: '', open: null })
  const live = () => !!(S.queue && S.schedule && S.schedule.real() && S.qm.me())

  // One ticket's journey, oldest step first.
  function journey(t?: any) {
    const q = Q()
    const created = q.createdAt(t)
    const queued = q.queuedAt(t)
    const steps: any = []
    if (created) steps.push({ at: created, kind: 'created', what: 'Created in ServiceNow', who: t.createdBy || '' })
    if (queued) steps.push({ at: queued, kind: 'queued', what: 'Entered our INC queue', who: '', note: "First ServiceNow export Scope saw it in" })
    for (const h of t.history) {
      const kind = h.kind || (/^(3-Strike|Strike|reached)/.test(h.what) ? 'strike' : 'other')
      steps.push({ at: h.at, kind, what: h.what, who: q.nameOf(h.by), note: h.note, tag: h.tag })
    }
    // Each outgoing handover that carried it (handover.js).
    for (const h of (S.handover ? S.handover.view().byTicket.get(t.n) : null) || []) steps.push({ at: h.at, kind: 'handover', what: `In the closing handover to the next shift (${S.handover.label(h)})`, who: q.nameOf(h.by), note: 'Unfinished' })
    steps.sort((a, b) => a.at - b.at)
    let prev = null
    for (const s of steps) {
      s.since = prev == null ? null : s.at - prev
      s.total = created ? s.at - created : null
      s.queue = queued && s.at >= queued ? s.at - queued : null
      prev = s.at
    }
    return steps
  }

  // Where the journey ends: the last Resolved/Transferred tag, else now (still open).
  function summary(t?: any) {
    const q = Q()
    const created = q.createdAt(t)
    const queued = q.queuedAt(t)
    const done = !q.isOpen(t) && (t.tag === 'Resolved' || t.tag === 'Transferred') ? t.tagAt : null
    const end = done || Date.now()
    const firstAssign = t.history.find((h) => h.kind === 'assign')
    const lastAssign = [...t.history].reverse().find((h) => h.kind === 'assign')
    const firstOpen = lastAssign && t.opens.filter((o) => o.by === t.to && o.at >= lastAssign.at).map((o) => o.at).sort((a, b) => a - b)[0]
    return {
      done, end,
      total: created ? end - created : null,
      inQueue: queued ? end - queued : null,
      toAssign: queued && firstAssign ? firstAssign.at - queued : null,
      toOpen: lastAssign && firstOpen ? firstOpen - lastAssign.at : null,
      withAnalyst: firstAssign ? end - firstAssign.at : null,
      statusChanges: t.history.filter((h) => h.kind === 'tag').length,
    }
  }

  const KIND_ICON = { handover: 'swap', created: 'plus', queued: 'upload', assign: 'user', open: 'external', tag: 'check', strike: 'clock', other: 'doc' }
  const dur = (ms?: any) => (ms == null ? '—' : Q().fmtHm(ms))

  function timeline(t?: any) {
    const q = Q()
    const steps = journey(t)
    const sm = summary(t)
    const end = sm.done ? t.tag.toLowerCase() : 'now'
    const cards = [
      ['Total time', sm.total, `Created → ${end}`],
      ['In our queue', sm.inQueue, `Entered → ${end}`],
      ['To assign', sm.toAssign, 'Entered → first assigned'],
      ['To open', sm.toOpen, 'Assigned → opened in ServiceNow'],
      ['With analyst', sm.withAnalyst, `First assigned → ${end}`],
    ]
    // A vertical timeline: a marker per step (filled = done), the time, what happened, then
    // who and how long since the step before. The last marker is "Still open" or the outcome.
    const mark = (s?: any, last?: any) => <span className={cls('tl-mark', s.kind, last && 'last')}>{icon(KIND_ICON[s.kind] || 'doc', 12)}</span>
    return <div className="stack" style={{ gap: "18px" }}>
      <div className="xh-stats">{cards.map(([label, v, foot], _i) => <div key={_i} className="xh-stat" title={(foot) as any}><span className="xh-l">{label}</span><b>{dur(v)}</b><span className="xh-f">{foot}</span></div>)}</div>
      {t.res && resolution(t)}
      <ol className="tl">
        {steps.map((s, i) => <li key={`st${V(i)}`} className="tl-item" data-key={`st${V(i)}`}>
          {mark(s)}
          <div className="tl-body">
            <span className="tl-when">{q.fmtWhen(s.at)}{s.since != null ? <> · <span title="Since the step before">+{dur(s.since)}</span></> : ''}</span>
            <b className="tl-what">{s.kind === 'tag' && s.tag ? <>Status → {q.tagPill(s.tag)}{s.what.includes(' with ') ? <span className="small muted">{s.what.split(' with ')[1]}</span> : ''}</> : s.what.charAt(0).toUpperCase() + s.what.slice(1)}</b>
            <span className="tl-desc">{[s.who && `by ${s.who}`, s.note].filter(Boolean).join(' · ') || ''}{s.total != null ? <span className="tl-ages"> · age {dur(s.total)}{s.queue != null ? ` · in queue ${dur(s.queue)}` : ''}</span> : ''}</span>
          </div></li>)}
        <li key="end" className="tl-item end" data-key="end">
          <span className={cls('tl-mark end', sm.done ? 'done' : 'open')}>{icon(sm.done ? 'check' : 'clock', 12)}</span>
          <div className="tl-body">
            <span className="tl-when">{sm.done ? q.fmtWhen(sm.end) : 'Now'}</span>
            <b className="tl-what">{sm.done ? t.tag : 'Still open'}</b>
            <span className="tl-desc">Total {dur(sm.total)} · in our queue {dur(sm.inQueue)}</span>
          </div></li>
      </ol>
      <span className="muted small">Total age counts from when the ticket was created in ServiceNow; queue age from when it came into our INC queue (the first export Scope saw it in). "Opened in ServiceNow" is logged when someone clicks the INC link in Scope. Each status change is when the analyst set it in Scope; the resolution above is what they documented in Scope's resolution journey.</span>
    </div>
  }

  // What the analyst documented in the resolution journey (the same text they copy into ServiceNow).
  function resolution(t?: any) {
    const q = Q()
    const r = t.res
    const rows = [
      ['Symptom', r.symptom && `${r.symptom}${r.impact ? ` (impact: ${r.impact})` : ''}`],
      ['Diagnosis', r.diagNote],
      ['Fix', `${r.fix || r.title}${r.runbook ? ` (runbook: ${r.runbook})` : ''}`],
      ['Validated', `${r.validated ? 'Yes' : 'No'}${r.validNote ? ` · ${r.validNote}` : ''}`],
      ['First contact', r.fcr ? 'Yes' : 'No'],
      ['Transfers', r.transfers > 0 && `${r.transfers}${r.escalatedTo ? `, escalated to ${r.escalatedTo}` : ''}`],
      ['SLA breach reason', r.breachCode && `${r.breachCode} ${(S.liveResolve && S.liveResolve.BREACH_REASONS[r.breachCode]) || ''}`.trim()],
      ['Close notes', r.closeNote],
    ].filter(([, v]) => v)
    return <div className="xh-res">
      <div className="row tight"><span className="eyebrow">Resolution</span><span className="code-chip">{r.code}</span><b>{r.title}</b>
        <span className="spacer" />{S.liveResolve && <button className="btn ghost sm" data-click="lres.copy" data-v={t.n}>{icon('copy', 13)}Copy for ServiceNow</button>}</div>
      <span className="muted small">{r.category || ''} · documented by {q.nameOf(r.by)}, {q.fmtWhen(r.at)}</span>
      <dl className="qm-dl">{rows.map(([k, v], _i) => <Fragment key={_i}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
    </div>
  }

  function drawer(t?: any) {
    const q = Q()
    S.drawer({
      className: 'qm-drawer xh-drawer',
      onClose: 'xh.close',
      title: <><span className="row tight">{S.handover ? S.handover.statusPill(t) : t.inLatest || ['Resolved', 'Transferred'].includes(t.tag) ? q.tagPill(t.tag) : <span className="pill">Left the queue</span>}{q.eersPill(t)}</span><h2 className="drawer-title">{q.incLink(t.n, t.sysId)}</h2></>,
      sub: <span className="muted small">{t.short} · {t.priority} · {q.owner(t) ? q.nameOf(q.owner(t)) : 'Unassigned'}</span>,
      body: timeline(t),
    })
  }

  function section() {
    const q = Q()
    const v = q.view()
    const f = ui()
    const me = qm().me()
    const needle = f.q.trim().toLowerCase()
    const rows = v.tickets.filter((t) => q.queuedAt(t))
      .filter((t) => f.status === 'All' || (f.status === 'Open' ? q.isOpen(t) : f.status === 'Unfinished' ? S.handover && S.handover.unfinished(t) : f.status === 'Left' ? !t.inLatest && !['Resolved', 'Transferred'].includes(t.tag) : t.tag === f.status))
      .filter((t) => !f.who || q.owner(t) === f.who)
      .filter((t) => !needle || `${t.n} ${t.short} ${q.owner(t) ? q.nameOf(q.owner(t)) : ''}`.toLowerCase().includes(needle))
      .sort((a, b) => q.queuedAt(b) - q.queuedAt(a))
    const people = qm().roster.filter((p) => v.tickets.some((t) => q.owner(t) === p.soeid))
    const cur = f.open && v.ticketMap.get(f.open)
    const firstOpen = (t?: any) => { const a = [...t.history].reverse().find((h) => h.kind === 'assign'); return a ? t.opens.filter((o) => o.by === t.to && o.at >= a.at).map((o) => o.at).sort((x, y) => x - y)[0] : null }
    const lastTag = (t?: any) => [...t.history].reverse().find((h) => h.kind === 'tag')
    const short = (ms?: any) => (ms ? <span title={q.fmtWhen(ms)}>{new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span> : <span className="muted">—</span>)
    return <><section className="card">
      <div className="row" style={{ padding: "12px" }}>
        <Input className="in" placeholder="Search ticket, description or owner" value={f.q} data-input="xh.f" data-k="q" style={{ flex: "1", minWidth: "200px", maxWidth: "320px" }} />
        <Select className="in" data-change="xh.f" data-k="status" aria-label="Status">{['All', 'Open', 'Unfinished', 'On Hold', 'Resolved', 'Transferred', 'Left'].map((x, _i) => <option key={_i} value={x} {...P(attrs({ selected: f.status === x }))}>{x === 'Left' ? 'Left the queue' : x === 'All' ? 'All statuses' : x}</option>)}</Select>
        <Select className="in" data-change="xh.f" data-k="who" aria-label="Owner"><option value="">Everyone</option>
          {me && <option value={me.soeid} {...P(attrs({ selected: f.who === me.soeid }))}>Me</option>}
          {people.filter((p) => !me || p.soeid !== me.soeid).map((p, _i) => <option key={_i} value={p.soeid} {...P(attrs({ selected: f.who === p.soeid }))}>{p.name}</option>)}</Select>
        <span className="spacer" /><span className="muted small">{rows.length} ticket{rows.length === 1 ? '' : 's'}</span>
      </div>
      <div className="tbl-wrap tbl-scroll"><table className="tbl qm-tbl qm-compact">
        <thead><tr><th>Ticket</th><th>Owner</th><th>Status</th><th>Created</th><th>Entered queue</th><th>Assigned</th><th>Opened by owner</th><th>Last status change</th><th className="r">Total age</th><th className="r">Queue age</th></tr></thead>
        <tbody>{rows.slice(0, 300).map((t, _i) => { const sm = summary(t); const lt = lastTag(t); return <tr key={t.n} className={cls('click', f.open === t.n && 'sel')} data-click="xh.open" data-v={t.n} data-key={t.n}>
          <td className="qm-tcell"><span className="mono">{t.n}</span><div className="small ink2 qm-tdesc" style={{ paddingLeft: "0" }} title={t.short}>{t.short || '—'}</div></td>
          <td className="nowrap small">{q.owner(t) ? q.nameOf(q.owner(t)) : <span className="muted">Unassigned</span>}</td>
          <td className="nowrap">{S.handover ? S.handover.statusPill(t) : t.inLatest || ['Resolved', 'Transferred'].includes(t.tag) ? q.tagPill(t.tag) : <span className="pill">Left the queue</span>}{t.res && <span className="code-chip" title={t.res.title}>{t.res.code}</span>}</td>
          <td className="nowrap small">{short(q.createdAt(t))}</td>
          <td className="nowrap small">{short(q.queuedAt(t))}</td>
          <td className="nowrap small">{short(t.assignedAt)}</td>
          <td className="nowrap small">{short(firstOpen(t))}</td>
          <td className="nowrap small">{lt ? <>{q.tagPill(lt.tag)} {short(lt.at)}</> : <span className="muted">—</span>}</td>
          <td className="r nowrap small">{dur(sm.total)}</td>
          <td className="r nowrap small">{dur(sm.inQueue)}</td>
        </tr> })}</tbody></table>
        {!rows.length && <div className="empty">{v.latest ? 'No tickets match.' : 'No export loaded yet. Tickets appear here once someone loads the ServiceNow export on Home.'}</div>}
      </div>
      {rows.length > 300 && <div className="small muted" style={{ padding: "10px" }}>Showing the 300 newest of {rows.length}. Search or filter to find older ones.</div>}
    </section>
    {cur && drawer(cur)}</>
  }

  S.explorerLive = { live, section, journey, summary }
  S.on({
    'xh.f': (el?: any) => S.set(ui(), { [el.dataset.k]: el.value }),
    'xh.open': (el?: any, ev?: any) => { if (ev && ev.target.closest && ev.target.closest('a')) return; S.set(ui(), { open: el.dataset.v }) },
    'xh.close': () => S.set(ui(), { open: null }),
  })
})()
