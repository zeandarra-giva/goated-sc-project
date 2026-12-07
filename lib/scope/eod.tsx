// Ported from Scope Lite (js/eod.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon } = S
  const Q = () => S.queue
  const qm = S.qm
  const DAY = 864e5
  const dayStart = (day?: any) => new Date(`${day}T00:00:00`).getTime()
  const ui = () => S.ui('p:eod', () => ({ day: Q().dayOf(Date.now()) }))

  function report(day?: any, now: any = Date.now()) {
    const v = Q().view()
    const from = dayStart(day); const to = from + DAY
    const qs = S.strike.strikeQueues(v)
    const strike = S.strike.dayCounts(day, now, v)
    const people = qm.roster.filter((p) => p.active !== false).map((p) => {
      const inc = v.tickets.filter((t) => Q().owner(t) === p.soeid && t.assignedAt >= from && t.assignedAt < to)
      const closed = inc.filter((t) => ['Resolved', 'Transferred'].includes(t.tag)).length
      const onHold = inc.filter((t) => t.tag === 'On Hold').length
      const manual = (qm.entries || []).filter((x) => x.by === p.soeid && x.status === 'Verified' && x.handledAt >= from && x.handledAt < to).length
      const sk = strike.get(p.soeid) || {}
      const sum = (k?: any) => Object.values<any>(sk).reduce((a, c) => a + c[k], 0)
      const pl = S.schedule ? S.schedule.planFor(p.soeid, day) : {}
      const row = { p, inc: inc.length, closed, onHold, manual, sk, sDone: sum('done'), sMissed: sum('missed'), sPending: sum('pending'), sGiven: sum('given'), worked: !!pl.ready }
      ;(row as any).total = row.inc + row.manual + row.sDone
      return row
    }).filter((r) => r.worked || r.inc || r.manual || r.sGiven)
      .sort((a, b) => b.total - a.total || a.p.name.localeCompare(b.p.name))
    const sharing = people.filter((r) => r.worked || r.total)
    const total = sharing.reduce((a, r) => a + r.total, 0)
    // Per window: loaded, handed out, finished, not finished, never handed out.
    const windows = qs.map((q) => {
      const rows = S.strike.windowRows(q, day, now, v)
      return { q, rows, loaded: rows.length, done: rows.filter((r) => r.status === 'done').length, missed: rows.filter((r) => r.status === 'missed').length, unhanded: rows.filter((r) => r.status === 'unhanded').length }
    })
    return { day, people, qs, windows, total, fair: sharing.length ? total / sharing.length : 0, n: sharing.length }
  }

  const n1 = (x?: any) => (Math.round(x * 10) / 10)
  const dayPicker = () => <label className="row tight small"><span className="muted">Day</span><Input className="in sm" type="date" value={ui().day} max={Q().dayOf(Date.now())} data-change="eod.day" /></label>
  function cell(c?: any) {
    if (!c || !c.given) return <span className="muted">—</span>
    return <><span className="nowrap"><b className="num">{c.done}</b><span className="muted small"> / {c.given}</span></span>{c.missed > 0 && <div className="crit-ink small nowrap" title="Handed out, no attempt logged by the end of the window">{c.missed} not finished</div>}</>
  }
  const info = () => S.infoTip('eod', 'End of day', <><span><b>INC:</b> standard INC tickets that became theirs that day (from the INC export), with how many are Resolved or Transferred.</span>
    <span><b>3-Strike, per region:</b> finished / handed out. Finished = a contact attempt logged (reached or not). <b>Not finished</b> = handed out, but no attempt logged by the end of that region's window; it's listed, but doesn't count.</span>
    <span><b>Total</b> = INC + verified manual entries + 3-Strike finished. The equal share is the team's total divided by everyone who worked that day; the goal is that totals stay close to it.</span></>)

  // ---------- Home → End of day ----------
  function homeTab() {
    const r = report(ui().day)
    return <div className="card-b stack" style={{ gap: "12px", paddingTop: "12px" }}>
      <div className="row tight">{dayPicker()}<span className="spacer" />
        <span className="small muted">{r.n ? <>Equal share <b className="num">{n1(r.fair)}</b> each · {r.total} handled by {r.n}</> : ''}</span>{info()}</div>
      {r.people.length ? <div className="tbl-wrap"><table className="tbl qm-compact eod-tbl">
        <thead><tr><th rowSpan={2}>Analyst</th><th rowSpan={2}>INC</th><th colSpan={r.qs.length} className="eod-group">3-Strike · finished / handed out</th><th rowSpan={2}>Manual</th><th rowSpan={2}>Total</th><th rowSpan={2} title="Total minus the equal share">± share</th></tr>
          <tr>{r.qs.map((q, _i) => <th key={_i} className="eod-q" title={`${V(q.start)}–${V(q.end)}`}>{q.name}</th>)}</tr></thead>
        <tbody>{r.people.map((x, _i) => { const d = x.total - r.fair; return <tr key={x.p.soeid} data-key={x.p.soeid}>
          <td className="nowrap">{x.p.name}</td>
          <td><b className="num">{x.inc}</b>{x.inc > 0 && <div className="muted small nowrap">{x.closed} closed</div>}</td>
          {r.qs.map((q, _i) => <td key={_i}>{cell(x.sk[q.id])}</td>)}
          <td className="num">{x.manual || <span className="muted">—</span>}</td>
          <td className="num"><b>{x.total}</b></td>
          <td className={`num ${V(cls(Math.abs(d) >= 2 && (d > 0 ? 'ink2' : 'crit-ink')))}`}>{r.n ? (d > 0 ? '+' : '') + n1(d) : ''}</td>
        </tr> })}</tbody>
        <tfoot><tr><td><b>Team</b></td><td className="num"><b>{r.people.reduce((a, x) => a + x.inc, 0)}</b></td>
          {r.windows.map((w, _i) => <td key={_i} className="small">{w.loaded ? <><span className="nowrap"><b>{w.done}</b> / {w.loaded} loaded</span>{w.missed > 0 && <div className="crit-ink nowrap">{w.missed} not finished</div>}{w.unhanded > 0 && <div className="crit-ink nowrap">{w.unhanded} not handed out</div>}</> : <span className="muted">Not loaded</span>}</td>)}
          <td className="num">{r.people.reduce((a, x) => a + x.manual, 0)}</td><td className="num"><b>{r.total}</b></td><td /></tr></tfoot>
      </table></div> : <div className="empty">Nobody worked or handled tickets on this day.</div>}
    </div>
  }

  // ---------- Queue Management → End of day (mine) ----------
  function myTab(me?: any) {
    const day = ui().day
    const r = report(day)
    const x = r.people.find((p) => p.p.soeid === me.soeid)
    const v = Q().view()
    const from = dayStart(day)
    const inc = v.tickets.filter((t) => Q().owner(t) === me.soeid && t.assignedAt >= from && t.assignedAt < from + DAY).sort((a, b) => a.assignedAt - b.assignedAt)
    const sk = r.windows.map((w) => ({ q: w.q, rows: w.rows.filter((row) => row.w && row.w.to === me.soeid) })).filter((w) => w.rows.length)
    return <div className="stack" style={{ gap: "14px" }}>
      <div className="row tight">{dayPicker()}<span className="spacer" />{info()}</div>
      <div className="grid g-kpi">
        {S.kpi({ label: 'Total handled', icon: 'check', tone: 'good', value: x ? x.total : 0, foot: r.n ? `Equal share ${n1(r.fair)} · team ${r.total} by ${r.n}` : 'Nobody worked this day' })}
        {S.kpi({ label: 'INC', icon: 'list', tone: 'sky', value: x ? x.inc : 0, foot: x ? `${x.closed} closed · ${x.onHold} On Hold · ${x.manual} verified manual` : '' })}
        {S.kpi({ label: '3-Strike finished', icon: 'clock', tone: 'navy', value: x ? x.sDone : 0, foot: x ? `of ${x.sGiven} handed out${x.sPending ? ` · ${x.sPending} still to do` : ''}` : '' })}
        {S.kpi({ label: 'Not finished in window', icon: 'alert', tone: x && x.sMissed ? 'warn' : 'good', value: x ? x.sMissed : 0, foot: '3-Strike, no attempt by the window\'s end' })}
      </div>
      <div className="card"><div className="card-h"><b>INC tickets</b><span className="muted small">{inc.length}</span></div>
        {inc.length ? <div className="tbl-wrap"><table className="tbl qm-compact"><thead><tr><th>INC</th><th>Short description</th><th>Given</th><th>Tag</th></tr></thead>
          <tbody>{inc.map((t, _i) => <tr key={t.n} data-key={t.n}><td>{Q().incLink(t.n, t.sysId)}</td><td className="clip">{t.short}</td><td className="nowrap small">{S.fmtTime(t.assignedAt)}</td><td>{Q().tagPill(t.tag)}</td></tr>)}</tbody></table></div>
          : <div className="card-b empty small">No INC tickets became yours this day.</div>}</div>
      {S.strike.strikeQueues(v).filter((q) => q.active || sk.some((w) => w.q.id === q.id)).map((q, _i) => { const w = sk.find((y) => y.q.id === q.id); return <div key={q.id} className="card" data-key={q.id}>
        <div className="card-h"><b>3-Strike · {q.name}</b><span className="muted small">{q.start}–{q.end}</span><span className="spacer" />{cell(x && x.sk[q.id])}</div>
        {w ? <div className="tbl-wrap"><table className="tbl qm-compact"><thead><tr><th>INC</th><th>Short description</th><th>Given</th><th>Status</th></tr></thead>
          <tbody>{w.rows.map((row, _i) => <tr key={row.t.n} data-key={row.t.n}><td>{Q().incLink(row.t.n, row.t.sysId)}</td><td className="clip">{row.t.short}</td><td className="nowrap small">{S.fmtTime(row.w.at)}{row.w.override ? ' · by hand' : ''}</td><td>{S.strike.statusPill(row)}</td></tr>)}</tbody></table></div>
          : <div className="card-b empty small">None for you in this window.</div>}
      </div> })}
    </div>
  }

  S.eod = { report, homeTab, myTab }
  S.on({ 'eod.day': (el?: any) => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) S.set(ui(), { day: el.value }) } })
})()
