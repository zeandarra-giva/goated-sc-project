// Ported from Scope Lite (js/report-analytics.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, icon } = S
  const Q = () => S.queue
  const DAY = 864e5; const HOUR = 36e5
  const NORTH_STAR = 0.9

  const monthFrom = (k?: any) => new Date(`${k}-01T00:00:00`).getTime()
  const monthTo = (k?: any) => { const d = new Date(monthFrom(k)); return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() }
  const prevKey = (k?: any) => { const d = new Date(monthFrom(k)); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
  const monday = (ms?: any) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime() }
  const avg = (a?: any) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN)
  const goalH = () => Number(Q().view().settings['inc.slaHours']) || 4
  const fmtH = (h?: any) => (h == null || isNaN(h) ? '—' : h >= 48 ? `${(h / 24).toFixed(1)}d` : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)}h`)
  const pct = (x?: any) => (x == null || isNaN(x) ? '—' : `${Math.round(x * 100)}%`)

  // Per resolved/transferred ticket: when it closed and its clocks (hours).
  function closedRows() {
    return (S.reportView ? S.reportView() : Q().view()).tickets.filter((t) => t.incSeen && t.tagAt && (t.tag === 'Resolved' || t.tag === 'Transferred')).map((t) => {
      const created = Q().createdAt(t); const queued = Q().queuedAt(t)
      const eze = created ? (t.tagAt - created) / HOUR : null
      // On Hold time is the user's clock, not the analyst's (senior's review, 2026-11-24): RES
      // runs until the ticket went On Hold, then again from when the user was reached.
      const hold = (t.history || []).find((h) => h.what === 'tagged On Hold')
      const reached = (t.sk || []).map((w) => w.log).filter((l) => l && l.reached).sort((x, y) => y.at - x.at)[0]
      const res = !t.assignedAt ? null : hold && hold.at < t.tagAt
        ? (Math.max(0, hold.at - t.assignedAt) + (reached && reached.at < t.tagAt ? t.tagAt - reached.at : 0)) / HOUR
        : Math.max(0, t.tagAt - t.assignedAt) / HOUR
      return { t, at: t.tagAt, resolved: t.tag === 'Resolved', eze, res,
        before: created && queued ? Math.max(0, queued - created) / HOUR : null,
        wait: queued && t.assignedAt ? Math.max(0, t.assignedAt - queued) / HOUR : null }
    })
  }
  function stats(rows?: any) {
    const res = rows.filter((r) => r.resolved)
    const ezes = res.map((r) => r.eze).filter((x) => x != null)
    const ress = res.map((r) => r.res).filter((x) => x != null)
    return {
      n: res.length, closed: rows.length, transferred: rows.length - res.length,
      eze: avg(ezes), res: avg(ress), lost: avg(ezes) - avg(ress),
      sla: ress.length ? ress.filter((x) => x <= goalH()).length / ress.length : NaN,
      tr: rows.length ? (rows.length - res.length) / rows.length : NaN,
    }
  }
  function model(k?: any) {
    const all = closedRows()
    const from = monthFrom(k); const to = monthTo(k)
    const inM = all.filter((r) => r.at >= from && r.at < to)
    const pf = monthFrom(prevKey(k))
    const prev = all.filter((r) => r.at >= pf && r.at < from)
    const res = inM.filter((r) => r.resolved)
    // 12 weeks ending with the month (or today).
    const end = Math.min(to, Date.now() + DAY)
    const w0 = monday(end - 1) - 11 * 7 * DAY
    const weeks = Array.from({ length: 12 }, (_, i) => w0 + i * 7 * DAY)
    const wk = weeks.map((w) => { const cl = all.filter((x) => x.at >= w && x.at < w + 7 * DAY); const r = cl.filter((x) => x.resolved); const s = stats(cl); return { label: new Date(w).toLocaleDateString([], { month: 'short', day: 'numeric' }), n: r.length, eze: r.length ? s.eze : null, res: r.length && !isNaN(s.res) ? s.res : null, sla: isNaN(s.sla) ? null : s.sla, tr: cl.length ? s.tr : null } })
    const count = (list?: any, key?: any) => { const m = new Map(); for (const x of list) { const k2 = key(x); if (k2) m.set(k2, (m.get(k2) || 0) + 1) } return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value) }
    const causes = count(res, (r) => r.t.res && r.t.res.cause && ((S.ROOT_CAUSES && S.ROOT_CAUSES[r.t.res.cause]) ? S.ROOT_CAUSES[r.t.res.cause].label : r.t.res.cause))
    const codes = count(res, (r) => r.t.res && r.t.res.code).slice(0, 8)
    const BUCKETS = [['< 1h', 0, 1], ['1–2h', 1, 2], ['2–4h', 2, 4], ['4–8h', 4, 8], ['8–24h', 8, 24], ['1–3d', 24, 72], ['> 3d', 72, Infinity]]
    const dist = BUCKETS.map(([label, a, b]) => ({ label, value: res.filter((r) => r.res != null && r.res >= a && r.res < b).length, over: (a as any) >= goalH() }))
    const byAnalyst = count(res, (r) => Q().owner(r.t)).map((x) => ({ label: Q().nameOf(x.label), value: avg(res.filter((r) => Q().owner(r.t) === x.label && r.res != null).map((r) => r.res)), n: x.value })).filter((x) => !isNaN(x.value)).sort((a, b) => b.value - a.value)
    // Received in the month: arrival heatmap and priority mix.
    const recv = (S.reportView ? S.reportView() : Q().view()).tickets.filter((t) => t.incSeen && Q().createdAt(t) >= from && Q().createdAt(t) < to)
    const heat = Array.from({ length: 7 }, () => Array(24).fill(0))
    for (const t of recv) { const d = new Date(Q().createdAt(t)); heat[(d.getDay() + 6) % 7][d.getHours()]++ }
    const prio = count(recv, (t) => t.priority || '—').sort((a, b) => a.label.localeCompare(b.label))
    // Where the time goes, on resolved tickets with all three clocks.
    const full = res.filter((r) => r.before != null && r.wait != null && r.res != null)
    const split = { before: avg(full.map((r) => r.before)), wait: avg(full.map((r) => r.wait)), res: avg(full.map((r) => r.res)), n: full.length }
    // 3-Strike per region in the month.
    const strike = S.strike.strikeQueues().map((q) => ({ name: q.name, done: 0, missed: 0 }))
    for (let d = from; d < Math.min(to, Date.now() + DAY); d += DAY) {
      const day = Q().dayOf(d)
      for (const [, qs] of S.strike.dayCounts(day)) for (const [qid, c] of Object.entries<any>(qs)) {
        const q = S.strike.strikeQueues().findIndex((x) => x.id === qid)
        if (q >= 0) { strike[q].done += c.done; strike[q].missed += c.missed }
      }
    }
    return { k, inM, rows: res, s: stats(inM), p: stats(prev), hasPrev: prev.length > 0, wk, causes, codes, dist, byAnalyst, heat, prio, split, strike, recv: recv.length }
  }

  // "-0.4h vs prior month", green when it moved the right way.
  function delta(cur?: any, prev?: any, kind?: any, betterLow?: any, has: any = true) {
    if (!has || isNaN(cur) || isNaN(prev)) return { text: 'No prior month to compare', tone: '' }
    const d = cur - prev
    const text = kind === 'pct' ? `${d > 0 ? '+' : ''}${Math.round(d * 100)} pts` : kind === 'h' ? `${d > 0 ? '+' : ''}${d.toFixed(1)}h` : `${d > 0 ? '+' : ''}${Math.round(d)}`
    const tone = Math.abs(d) < 1e-9 || betterLow == null ? '' : (betterLow ? d < 0 : d > 0) ? 'good' : 'crit'
    return { text: `${text} vs prior month`, tone }
  }
  const kpiDefs = (m?: any) => {
    const g = goalH()
    return [
      { label: 'Avg E2E MTTR', icon: 'clock', tone: 'sky', value: fmtH(m.s.eze), d: delta(m.s.eze, m.p.eze, 'h', true, m.hasPrev), info: 'Created in ServiceNow → tagged Resolved in Scope, averaged over tickets resolved this month: the full calendar clock, On Hold included. The customer\'s lived experience.' },
      { label: 'Avg RES MTTR', icon: 'bolt', tone: 'azure', value: fmtH(m.s.res), d: delta(m.s.res, m.p.res, 'h', true, m.hasPrev), info: `Handed to the analyst by Scope → tagged Resolved: time with the analyst, leaving out any time On Hold (that's the user's clock). The goal metric (≤ ${g} h). The exports can't show "active" handling time, so this is the closest measure until the team settles MTTR.` },
      { label: 'SLA attainment', icon: 'shield', tone: !isNaN(m.s.sla) && m.s.sla < NORTH_STAR ? 'warn' : 'good', state: !isNaN(m.s.sla) && m.s.sla < NORTH_STAR ? 'warn' : undefined, value: pct(m.s.sla), d: delta(m.s.sla, m.p.sla, 'pct', false, m.hasPrev), info: `Share of tickets resolved this month with RES MTTR within ${g} h. North star: ${Math.round(NORTH_STAR * 100)}%.` },
      { label: 'Ticket volume', icon: 'doc', tone: 'ice', value: m.s.n, d: delta(m.s.n, m.p.n, 'n', null, m.hasPrev), info: 'INC tickets tagged Resolved this month (Transferred not included).' },
      { label: 'Transfer rate', icon: 'swap', tone: 'navy', value: pct(m.s.tr), d: delta(m.s.tr, m.p.tr, 'pct', true, m.hasPrev), info: 'Transferred ÷ (Resolved + Transferred) this month.' },
    ]
  }

  // ---------- In the app ----------
  function heatGrid(heat?: any) {
    const max = Math.max(1, ...heat.flat())
    const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    return <div className="ra-heat" role="img" aria-label="Tickets created by weekday and hour">
      <span />{Array.from({ length: 24 }, (_, h) => <span key={h} className="ra-hh">{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</span>)}
      {heat.map((row, i) => <Fragment key={i}><span className="ra-hd">{DOW[i]}</span>{row.map((n, h) => <span key={h} className="ra-hc" style={sx(`--a:${V(n ? 0.15 + 0.85 * (n / max) : 0)}`)} title={`${V(DOW[i])} ${V(String(h).padStart(2, '0'))}:00 · ${V(n)} ticket${V(n === 1 ? '' : 's')}`} />)}</Fragment>)}
    </div>
  }
  function splitBar(sp?: any) {
    const parts = [['Before our queue', sp.before, 'var(--s5)'], ['Waiting for an owner', sp.wait, 'var(--s4)'], ['With the analyst (RES)', sp.res, 'var(--s2)']]
    const tot = parts.reduce((a, p) => a + (isNaN(p[1]) ? 0 : p[1]), 0)
    if (!sp.n || !tot) return <div className="empty small">No resolved tickets with all three times yet.</div>
    return <div className="stack" style={{ gap: "12px" }}>
      <div className="ra-split">{parts.map(([l, v, c], _i) => <span key={_i} style={sx(`width:${V((v / tot) * 100)}%;background:${V(c)}`)} title={`${V(l)}: ${V(fmtH(v))}`} />)}</div>
      <div className="ra-legend">{parts.map(([l, v, c], _i) => <div key={_i} className="row tight"><span className="cmp-dot" style={sx(`background:${V(c)}`)} /><span className="small">{l}</span><b className="num">{fmtH(v)}</b><span className="muted small">{Math.round((v / tot) * 100)}%</span></div>)}</div>
      <div className="small muted">Average over {sp.n} resolved ticket{sp.n === 1 ? '' : 's'}. <b>Lost time</b> (E2E − RES) = the first two: {fmtH(sp.before + sp.wait)}.</div>
    </div>
  }
  const DOWL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  // ---------- Rich insights: verdict, headline, key numbers, a mini chart, findings, next steps ----------
  const PAL = ['var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s7)', 'var(--s6)', 'var(--s8)']
  // Small bar chart for the insight drawer: one bar per value, an optional goal line, bars toned by tone(v).
  function miniBars(labels?: any, values?: any, { goal, fmt = (v?: any) => String(v), tone }: any = {}) {
    const vals = values.map((v) => (v == null || isNaN(v) ? null : v))
    const max = (Math.max(goal || 0, ...vals.filter((v) => v != null)) * 1.12) || 1
    return <div className="ins-bars" role="img" aria-label={labels.map((l, i) => `${l}: ${vals[i] == null ? 'none' : fmt(vals[i])}`).join(', ')}>
      <div className="ins-bars-plot">
        {goal != null && <span className="ins-goal" style={sx(`bottom:${V((goal / max) * 100)}%`)}><em>{fmt(goal)}</em></span>}
        {vals.map((v, i) => <span key={i} className={cls('ins-bar', v == null && 'nil', tone && v != null && 't-' + tone(v))} style={sx(`height:${V(v == null ? 0 : Math.max(2, (v / max) * 100))}%`)} title={`${V(labels[i])}: ${V(v == null ? '—' : fmt(v))}`} />)}
      </div>
      <div className="ins-bars-x"><span>{labels[0]}</span><span>{labels[Math.floor((labels.length - 1) / 2)]}</span><span>{labels[labels.length - 1]}</span></div>
    </div>
  }
  // A 100% bar with a legend: parts [{ label, value, color }].
  function shareBar(parts?: any) {
    const tot = parts.reduce((a, x) => a + (x.value || 0), 0) || 1
    return <div className="stack" style={{ gap: '10px' }}>
      <div className="ra-split">{parts.map((x, i) => <span key={i} style={sx(`width:${V((x.value / tot) * 100)}%;background:${V(x.color)}`)} title={`${V(x.label)}: ${V(x.value)}`} />)}</div>
      <div className="ins-legend">{parts.map((x, i) => <span key={i}><i style={sx(`background:${V(x.color)}`)} />{x.label}<b className="num">{Math.round((x.value / tot) * 100)}%</b></span>)}</div>
    </div>
  }
  const topParts = (rows?: any, n: any = 5) => { const top = rows.slice(0, n).map((x, i) => ({ label: x.label, value: x.n, color: PAL[i % PAL.length] })); const rest = rows.slice(n).reduce((a, x) => a + x.n, 0); return rest ? [...top, { label: 'Other', value: rest, color: 'var(--line-strong)' }] : top }
  // Group rows by key: [{ label, n, res (avg RES) }], most first.
  const groupRes = (rows?: any, key?: any) => {
    const mm = new Map()
    for (const r of rows) { const k2 = key(r); if (!k2) continue; const e = mm.get(k2) || { label: k2, n: 0, rs: [] }; e.n++; if (r.res != null) e.rs.push(r.res); mm.set(k2, e) }
    return [...mm.values()].map((e) => ({ label: e.label, n: e.n, res: avg(e.rs) })).sort((a, b) => b.n - a.n)
  }
  const quant = (a?: any, f?: any) => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y); return b[Math.round(f * (b.length - 1))] }
  const causeOf = (r?: any) => r.t.res && r.t.res.cause && ((S.ROOT_CAUSES && S.ROOT_CAUSES[r.t.res.cause]) ? S.ROOT_CAUSES[r.t.res.cause].label : r.t.res.cause)
  const ownerOf = (r?: any) => { const o = Q().owner(r.t); return o ? Q().nameOf(o) : null }
  const isHi = (label?: any) => /^(p\s*)?[12]\b/i.test(String(label).trim())

  function richInsights(m?: any) {
    const g = goalH(); const s = m.s; const p = m.p; const NS = NORTH_STAR
    const P0 = (x?: any) => (x == null || isNaN(x) ? '—' : `${Math.round(x * 100)}%`)
    const period = new Date(monthFrom(m.k)).toLocaleDateString([], { month: 'long', year: 'numeric' })
    const base = { period, askK: m.k, basis: `From ${s.n} resolved and ${s.closed} closed tickets in ${period}.` }
    const ask = (topic?: any) => `Summarize the ${topic} part of the ${period} report: what is driving it, and what should the team do next?`
    const chg = (cur?: any, prev?: any, kind?: any) => {
      if (!m.hasPrev || isNaN(cur) || isNaN(prev)) return 'no prior month'
      const d = cur - prev
      return `${d > 0 ? '+' : d < 0 ? '−' : '±'}${kind === 'h' ? fmtH(Math.abs(d)) : kind === 'pct' ? `${Math.round(Math.abs(d) * 100)} pts` : Math.round(Math.abs(d))} vs last month`
    }
    const dirTone = (d?: any, betterLow?: any) => (!m.hasPrev || isNaN(d) || Math.abs(d) < 1e-9 ? '' : (betterLow ? d < 0 : d > 0) ? 'good' : 'crit')
    // Early weeks vs recent weeks of the 12-week window.
    const half = (arr?: any) => { const v = arr.filter((x) => x != null && !isNaN(x)); if (v.length < 4) return null; const n = Math.min(4, Math.floor(v.length / 2)); return { a: avg(v.slice(0, n)), b: avg(v.slice(-n)), n } }
    const wkLabels = m.wk.map((w) => w.label)
    const resTone = (v?: any) => (v <= g ? 'good' : v <= g * 1.25 ? 'warn' : 'crit')
    const slaTone = (v?: any) => (v >= NS ? 'good' : v >= NS - 0.1 ? 'warn' : 'crit')

    const ress = m.rows.map((r) => r.res).filter((x) => x != null)
    const ezes = m.rows.map((r) => r.eze).filter((x) => x != null)
    const breaches = m.rows.filter((r) => r.res != null && r.res > g)
    const byCause = groupRes(m.rows, causeOf)
    const byCode = groupRes(m.rows, (r) => r.t.res && r.t.res.code)
    const wkRes = m.wk.filter((w) => w.res != null)
    const best = wkRes.slice().sort((a, b) => a.res - b.res)[0]; const worst = wkRes.slice().sort((a, b) => b.res - a.res)[0]
    const overWk = wkRes.filter((w) => w.res > g).length
    const fastA = m.byAnalyst[m.byAnalyst.length - 1]; const slowA = m.byAnalyst[0]
    const slow = m.byAnalyst.filter((x) => x.value > g)
    const now = Date.now(); const from = monthFrom(m.k); const to = monthTo(m.k)
    const inProgress = now >= from && now < to
    const frac = inProgress ? (now - from) / (to - from) : 1
    let workDays = 0; for (let d = from; d < Math.min(now, to); d += DAY) { const wd = new Date(d).getDay(); if (wd !== 0 && wd !== 6) workDays++ }
    const out: any = {}

    // ----- Avg E2E MTTR: the customer's clock -----
    if (ezes.length) {
      const lostShare = s.eze > 0 && !isNaN(s.lost) ? Math.max(0, s.lost) / s.eze : NaN
      const dE = s.eze - p.eze; const medE = quant(ezes, 0.5); const p90 = quant(ezes, 0.9)
      const longE = ezes.filter((x) => x > 24).length
      const h = half(m.wk.map((w) => w.eze))
      out.eze = { ...base, ask: ask('Average E2E MTTR'),
        verdict: !m.hasPrev || isNaN(dE) ? { tone: 'accent', label: 'Customer clock' } : dE < -0.05 ? { tone: 'good', label: 'Getting faster' } : dE > 0.05 ? { tone: 'crit', label: 'Getting slower' } : { tone: 'accent', label: 'Holding steady' },
        headline: `Customers waited ${fmtH(s.eze)} on average from raising a ticket to having it resolved${!isNaN(lostShare) ? `, and ${P0(lostShare)} of that passed before an analyst was working on it` : ''}.`,
        stats: [{ label: 'Avg E2E', value: fmtH(s.eze), sub: chg(s.eze, p.eze, 'h'), tone: dirTone(dE, true) },
          { label: 'Median', value: fmtH(medE), sub: `slowest 10%: ${fmtH(p90)}+` },
          { label: 'Lost time', value: fmtH(s.lost), sub: `${P0(lostShare)} of the wait`, tone: lostShare > 0.4 ? 'crit' : lostShare > 0.25 ? 'warn' : 'good' }],
        viz: miniBars(wkLabels, m.wk.map((w) => w.eze), { goal: g, fmt: fmtH, tone: resTone }), vizLabel: `E2E MTTR by week · dashed line is the ${g} h goal`,
        findings: [
          medE < s.eze * 0.75 && { tone: 'warn', text: `A long tail pulls the average up: the median ticket took ${fmtH(medE)}, but the slowest 10% took ${fmtH(p90)} or more.` },
          longE > 0 && { tone: 'crit', text: `${longE} ticket${longE === 1 ? '' : 's'} (${P0(longE / ezes.length)}) took more than a day end to end.` },
          m.hasPrev && !isNaN(dE) && Math.abs(dE) >= 0.05 && { tone: dirTone(dE, true), text: `${dE < 0 ? 'Faster' : 'Slower'} than last month by ${fmtH(Math.abs(dE))} (${fmtH(p.eze)} → ${fmtH(s.eze)}).` },
          h && { tone: h.b < h.a ? 'good' : 'warn', text: `The last ${h.n} weeks averaged ${fmtH(h.b)} against ${fmtH(h.a)} at the start of the 12-week window.` },
        ],
        actions: [
          lostShare > 0.35 ? 'Most of the wait happens before an analyst touches the ticket: load the INC export more often and hand tickets out as soon as they land.' : 'Analyst time is most of the wait: target the slowest resolution codes with runbooks or KB articles.',
          longE > 0 && 'Review the tickets that took over a day for On Hold or waiting on another team, and chase them earlier.',
        ] }
    } else out.eze = []

    // ----- Avg RES MTTR: time with the analyst -----
    if (ress.length) {
      const medR = quant(ress, 0.5); const dR = s.res - p.res
      const slowCause = byCause.filter((x) => x.n >= 3 && !isNaN(x.res)).sort((a, b) => b.res - a.res)[0]
      out.res = { ...base, ask: ask('Average RES MTTR'),
        verdict: s.res <= g ? { tone: 'good', label: 'On goal' } : s.res <= g * 1.25 ? { tone: 'warn', label: 'Just above goal' } : { tone: 'crit', label: 'Above goal' },
        headline: `Analysts spend ${fmtH(s.res)} per ticket on average, ${fmtH(Math.abs(s.res - g))} ${s.res > g ? 'over' : 'under'} the ${g} h goal.`,
        stats: [{ label: 'Avg RES', value: fmtH(s.res), sub: chg(s.res, p.res, 'h'), tone: dirTone(dR, true) },
          { label: 'Median', value: fmtH(medR), sub: `slowest 10%: ${fmtH(quant(ress, 0.9))}+`, tone: resTone(medR) },
          { label: 'Over goal', value: P0(breaches.length / ress.length), sub: `${breaches.length} of ${ress.length} tickets`, tone: breaches.length / ress.length > 1 - NS ? 'crit' : 'good' }],
        viz: miniBars(wkLabels, m.wk.map((w) => w.res), { goal: g, fmt: fmtH, tone: resTone }), vizLabel: `RES MTTR by week · dashed line is the ${g} h goal`,
        findings: [
          slow.length ? { tone: 'crit', text: `${slow.length} of ${m.byAnalyst.length} analysts average above goal: ${slow.slice(0, 3).map((x) => `${x.label} (${fmtH(x.value)})`).join(', ')}${slow.length > 3 ? ' and more' : ''}.` } : m.byAnalyst.length && { tone: 'good', text: `Every analyst averages within the ${g} h goal.` },
          s.res > g && medR <= g && { tone: 'warn', text: `The typical ticket is within goal (median ${fmtH(medR)}); a minority of long tickets pushes the average over.` },
          slowCause && { tone: slowCause.res > g ? 'warn' : 'accent', text: `${slowCause.label} tickets are the slowest to resolve: ${fmtH(slowCause.res)} on average over ${slowCause.n} tickets.` },
          m.hasPrev && !isNaN(dR) && Math.abs(dR) >= 0.05 && { tone: dirTone(dR, true), text: `${dR < 0 ? 'Faster' : 'Slower'} than last month by ${fmtH(Math.abs(dR))} (${fmtH(p.res)} → ${fmtH(s.res)}).` },
        ],
        actions: [
          slow.length && fastA && fastA !== slow[0] && `Pair ${slow[0].label} with ${fastA.label} on a few tickets to share how they work.`,
          slowCause && `Write or refresh the runbook for ${slowCause.label} tickets, the slowest category.`,
          s.res > g && `Set an interim target of ${fmtH((s.res + g) / 2)} for next month, halfway to the goal, and review it weekly.`,
        ] }
    } else out.res = []

    // ----- SLA attainment -----
    if (!isNaN(s.sla)) {
      const gapN = s.sla < NS ? Math.ceil((NS - s.sla) * ress.length) : 0
      const brOwner = groupRes(breaches, ownerOf)[0]; const brCause = groupRes(breaches, causeOf)[0]
      const near = breaches.filter((r) => r.res <= g * 1.5).length
      const wkSla = m.wk.filter((w) => w.sla != null); const metWk = wkSla.filter((w) => w.sla >= NS).length
      out.sla = { ...base, ask: ask('SLA attainment'),
        verdict: s.sla >= NS ? { tone: 'good', label: 'North star met' } : s.sla >= NS - 0.1 ? { tone: 'warn', label: 'Close to north star' } : { tone: 'crit', label: 'Off track' },
        headline: s.sla >= NS ? `${P0(s.sla)} of tickets were resolved within ${g} h, meeting the ${P0(NS)} north star.` : `${P0(s.sla)} of tickets were resolved within ${g} h. ${gapN} more on time would have reached the ${P0(NS)} north star.`,
        stats: [{ label: 'Attainment', value: P0(s.sla), sub: chg(s.sla, p.sla, 'pct'), tone: slaTone(s.sla) },
          { label: 'Gap to 90%', value: s.sla >= NS ? 'None' : `${Math.round((NS - s.sla) * 100)} pts`, sub: s.sla >= NS ? 'on target' : `${gapN} tickets` },
          { label: 'Breached', value: breaches.length, sub: `of ${ress.length} resolved`, tone: breaches.length ? 'crit' : 'good' }],
        viz: miniBars(wkLabels, m.wk.map((w) => w.sla), { goal: NS, fmt: P0, tone: slaTone }), vizLabel: 'SLA attainment by week · dashed line is the 90% north star',
        findings: [
          wkSla.length && { tone: metWk ? 'accent' : 'crit', text: `The north star was met in ${metWk} of ${wkSla.length} weeks.` },
          near > 0 && { tone: 'accent', icon: 'bolt', text: `${near} breach${near === 1 ? '' : 'es'} missed by less than ${fmtH(g * 0.5)}: the easiest ones to win back.` },
          brOwner && breaches.length >= 3 && { tone: 'warn', text: `${brOwner.label} holds ${brOwner.n} of the ${breaches.length} breaches (${P0(brOwner.n / breaches.length)}).` },
          brCause && breaches.length >= 3 && { tone: 'warn', text: `${brCause.label} is behind the most breaches (${brCause.n}).` },
        ],
        actions: [
          near > 0 && `Nudge owners when a ticket passes ${fmtH(g * 0.75)} with the analyst, so near misses close inside ${g} h.`,
          brCause && `Build a fast path for ${brCause.label} tickets: a runbook and a ready-made reply.`,
          s.sla < NS && `Track the ${gapN}-ticket gap weekly in the team huddle.`,
        ] }
    } else out.sla = []

    // ----- Ticket volume -----
    if (s.n) {
      const pace = inProgress && frac > 0.03 ? Math.round(s.n / frac) : null
      const dV = s.n - p.n
      const dayTot = m.heat.map((row) => row.reduce((a, x) => a + x, 0)); const busyDay = dayTot.indexOf(Math.max(...dayTot))
      const byOwner = groupRes(m.rows, ownerOf); const topO = byOwner[0]
      const wkN = m.wk.filter((w) => w.n); const avgWk = avg(wkN.map((w) => w.n))
      out.vol = { ...base, ask: ask('Ticket volume'),
        verdict: inProgress ? { tone: 'accent', label: `Month ${Math.round(frac * 100)}% through` } : !m.hasPrev ? { tone: 'accent', label: 'First month' } : dV >= 0 ? { tone: 'accent', label: 'Busier' } : { tone: 'accent', label: 'Quieter' },
        headline: pace ? `${s.n} tickets resolved so far, on pace for about ${pace} by month end${m.hasPrev ? ` against ${p.n} last month` : ''}.` : `${s.n} tickets resolved this month${m.hasPrev && p.n ? `, ${dV >= 0 ? 'up' : 'down'} ${P0(Math.abs(dV) / p.n)} on last month (${p.n})` : ''}.`,
        stats: [{ label: 'Resolved', value: s.n, sub: chg(s.n, p.n, 'n') },
          { label: 'Per working day', value: workDays ? (s.n / workDays).toFixed(1) : '—', sub: `${workDays} working days` },
          pace ? { label: 'Month-end pace', value: pace, sub: m.hasPrev ? `last month ${p.n}` : 'projected', tone: m.hasPrev ? (pace >= p.n ? 'warn' : 'good') : '' } : { label: 'Weekly average', value: isNaN(avgWk) ? '—' : Math.round(avgWk), sub: 'last 12 weeks' }],
        viz: miniBars(wkLabels, m.wk.map((w) => w.n), { fmt: (v?: any) => `${Math.round(v)}` }), vizLabel: 'Resolved tickets by week · last 12 weeks',
        findings: [
          inProgress && m.hasPrev && { tone: 'warn', text: `The change vs last month compares a part month with a full one; the pace figure is the fairer read.` },
          busyDay >= 0 && dayTot[busyDay] > 0 && { tone: 'accent', text: `${DOWL[busyDay]} brings the most new tickets (${dayTot[busyDay]} this month).` },
          topO && m.byAnalyst.length > 1 && { tone: 'accent', text: `${topO.label} resolved the most: ${topO.n} tickets, ${P0(topO.n / s.n)} of the team's total across ${m.byAnalyst.length} analysts.` },
          !isNaN(avgWk) && { tone: 'accent', text: `About ${Math.round(avgWk)} tickets resolved a week over the last 12 weeks.` },
        ],
        actions: [
          busyDay >= 0 && dayTot[busyDay] > 0 && `Plan cover around ${DOWL[busyDay]}s: avoid leave and long meetings that day.`,
          topO && m.byAnalyst.length > 1 && topO.n / s.n > 1.5 / m.byAnalyst.length && `${topO.label} carries an outsized share: check hand-out balance in Team Management.`,
        ] }
    } else out.vol = []

    // ----- Transfer rate -----
    if (s.closed) {
      const dT = s.tr - p.tr
      const trO = groupRes(m.inM.filter((r) => !r.resolved), ownerOf)[0]
      const ht = half(m.wk.map((w) => w.tr))
      out.tr = { ...base, ask: ask('Transfer rate'),
        verdict: s.tr <= 0.1 ? { tone: 'good', label: 'Low' } : s.tr <= 0.2 ? { tone: 'warn', label: 'Moderate' } : { tone: 'crit', label: 'High' },
        headline: `${P0(s.tr)} of closed tickets (${s.transferred} of ${s.closed}) went to another team instead of being resolved here.`,
        stats: [{ label: 'Transfer rate', value: P0(s.tr), sub: chg(s.tr, p.tr, 'pct'), tone: dirTone(dT, true) },
          { label: 'Transferred', value: s.transferred, sub: 'this month' },
          { label: 'Resolved here', value: s.n, sub: P0(1 - s.tr), tone: 'good' }],
        viz: miniBars(wkLabels, m.wk.map((w) => w.tr), { fmt: P0, tone: (v?: any) => (v <= 0.1 ? 'good' : v <= 0.2 ? 'warn' : 'crit') }), vizLabel: 'Transfer rate by week',
        findings: [
          m.hasPrev && !isNaN(dT) && Math.abs(dT) >= 0.01 && { tone: dirTone(dT, true), text: `${dT < 0 ? 'Down' : 'Up'} ${Math.round(Math.abs(dT) * 100)} pts on last month (${P0(p.tr)} → ${P0(s.tr)}).` },
          trO && s.transferred >= 3 && { tone: 'accent', text: `${trO.label} transferred the most: ${trO.n} of ${s.transferred}.` },
          ht && { tone: ht.b <= ht.a ? 'good' : 'warn', text: `Recent weeks run at ${P0(ht.b)} against ${P0(ht.a)} at the start of the window.` },
        ],
        actions: [
          s.transferred > 0 && 'Review this month\'s transfers for ones the team could resolve with a KB article or extra access.',
          s.tr > 0.1 && 'Tickets that always end up with one team should be routed there directly: raise it with the routing owner.',
        ] }
    } else out.tr = []

    // ----- MTTR by week (chart) -----
    if (wkRes.length) {
      let streak = 0; for (let i = wkRes.length - 1; i >= 0 && wkRes[i].res > g; i--) streak++
      const last = wkRes[wkRes.length - 1]; const avg12 = avg(wkRes.map((w) => w.res))
      const h = half(m.wk.map((w) => w.res))
      const both = m.wk.filter((w) => w.res != null && w.eze != null); const gap = avg(both.map((w) => w.eze - w.res))
      const trendPct = h ? (h.b - h.a) / h.a : NaN
      out.mttr = { ...base, ask: ask('MTTR by week'),
        verdict: overWk === 0 ? { tone: 'good', label: 'On goal every week' } : overWk === wkRes.length ? { tone: 'crit', label: 'Above goal every week' } : { tone: 'warn', label: `Above goal ${overWk} of ${wkRes.length} weeks` },
        headline: overWk === wkRes.length ? `RES MTTR was above the ${g} h goal in all ${wkRes.length} weeks; even the best week needed ${fmtH(best.res)}.` : overWk === 0 ? `RES MTTR stayed within the ${g} h goal in all ${wkRes.length} weeks.` : `RES MTTR was above the ${g} h goal in ${overWk} of ${wkRes.length} weeks.`,
        stats: [{ label: 'Latest week', value: fmtH(last.res), sub: last.label, tone: resTone(last.res) },
          { label: '12-week avg', value: fmtH(avg12), sub: `goal ${g} h`, tone: resTone(avg12) },
          { label: 'Trend', value: isNaN(trendPct) ? '—' : `${trendPct > 0 ? '+' : '−'}${Math.round(Math.abs(trendPct) * 100)}%`, sub: h ? `last ${h.n} vs first ${h.n} weeks` : 'not enough weeks', tone: isNaN(trendPct) ? '' : trendPct < -0.02 ? 'good' : trendPct > 0.02 ? 'crit' : '' }],
        viz: miniBars(wkLabels, m.wk.map((w) => w.res), { goal: g, fmt: fmtH, tone: resTone }), vizLabel: `RES MTTR by week · dashed line is the ${g} h goal`,
        findings: [
          best && worst && best !== worst && { tone: 'accent', text: `Best week ${best.label} at ${fmtH(best.res)}; slowest ${worst.label} at ${fmtH(worst.res)}, a ${fmtH(worst.res - best.res)} swing.` },
          streak >= 3 && { tone: 'crit', text: `${streak} weeks in a row above goal, up to ${last.label}.` },
          !isNaN(gap) && gap > 0.2 && { tone: 'warn', text: `The E2E line runs about ${fmtH(gap)} above RES every week: that is time before an analyst has the ticket.` },
          h && Math.abs(trendPct) > 0.02 && { tone: trendPct < 0 ? 'good' : 'crit', text: `${trendPct < 0 ? 'Improving' : 'Worsening'}: the last ${h.n} weeks average ${fmtH(h.b)}, against ${fmtH(h.a)} in the first ${h.n}.` },
        ],
        actions: [
          avg12 > g && `Set an interim weekly target of ${fmtH((avg12 + g) / 2)}, halfway to the goal, and check it every Monday.`,
          worst && best !== worst && `Look at what happened the week of ${worst.label}: staffing, an outage, or a spike in one kind of ticket.`,
        ] }
    } else out.mttr = []

    // ----- Ticket volume by week (chart) -----
    const vw = m.wk.filter((w) => w.n)
    if (vw.length) {
      const avgWk = avg(vw.map((w) => w.n)); const busiest = vw.slice().sort((a, b) => b.n - a.n)[0]; const quiet = vw.slice().sort((a, b) => a.n - b.n)[0]
      const h = half(m.wk.map((w) => w.n || null)); const tp = h ? (h.b - h.a) / h.a : NaN
      const wr = vw.filter((w) => w.res != null).sort((a, b) => b.n - a.n)
      const k4 = Math.min(4, Math.floor(wr.length / 2)); const heavy = k4 ? avg(wr.slice(0, k4).map((w) => w.res)) : NaN; const light = k4 ? avg(wr.slice(-k4).map((w) => w.res)) : NaN
      const last = m.wk[m.wk.length - 1]
      out.volwk = { ...base, ask: ask('Ticket volume by week'),
        verdict: isNaN(tp) || Math.abs(tp) < 0.08 ? { tone: 'accent', label: 'Stable' } : tp > 0 ? { tone: 'warn', label: 'Rising' } : { tone: 'good', label: 'Easing' },
        headline: `About ${Math.round(avgWk)} tickets are resolved a week; the busiest week was ${busiest.label} with ${busiest.n}.`,
        stats: [{ label: 'Weekly avg', value: Math.round(avgWk), sub: '12 weeks' },
          { label: 'Peak week', value: busiest.n, sub: busiest.label },
          { label: 'Latest week', value: last.n, sub: inProgress ? `${last.label}, in progress` : last.label }],
        viz: miniBars(wkLabels, m.wk.map((w) => w.n), { fmt: (v?: any) => `${Math.round(v)}` }), vizLabel: 'Resolved tickets by week',
        findings: [
          h && Math.abs(tp) >= 0.08 && { tone: tp > 0 ? 'warn' : 'good', text: `Volume is ${tp > 0 ? 'up' : 'down'} ${P0(Math.abs(tp))}: the last ${h.n} weeks average ${Math.round(h.b)} against ${Math.round(h.a)} in the first ${h.n}.` },
          !isNaN(heavy) && !isNaN(light) && (heavy - light > 0.3 ? { tone: 'warn', text: `Busy weeks are slower: the ${k4} busiest weeks averaged ${fmtH(heavy)} RES, against ${fmtH(light)} in the ${k4} quietest.` } : { tone: 'good', text: `Speed holds up under load: the ${k4} busiest weeks averaged ${fmtH(heavy)} RES, against ${fmtH(light)} in the ${k4} quietest.` }),
          quiet !== busiest && { tone: 'accent', text: `Weeks range from ${quiet.n} (${quiet.label}) to ${busiest.n} (${busiest.label}).` },
        ],
        actions: [
          !isNaN(heavy) && heavy - light > 0.3 && `When a week trends past ${Math.round(avgWk * 1.15)} tickets, add a floater early instead of letting MTTR slip.`,
          `Plan capacity on about ${Math.round(avgWk)} tickets a week, with headroom for ${busiest.n}.`,
        ] }
    } else out.volwk = []

    // ----- Root causes -----
    const resolvedN = byCause.reduce((a, x) => a + x.n, 0)
    if (byCause.length) {
      const top = byCause[0]; const two = byCause.slice(0, 2).reduce((a, x) => a + x.n, 0)
      const timed = byCause.filter((x) => x.n >= 3 && !isNaN(x.res)).sort((a, b) => b.res - a.res)
      const uncoded = m.rows.length - resolvedN
      out.causes = { ...base, ask: ask('Root causes'),
        verdict: top.n / resolvedN >= 0.4 ? { tone: 'warn', label: 'One cause dominates' } : { tone: 'accent', label: 'Spread across causes' },
        headline: `${top.label} drives ${P0(top.n / resolvedN)} of resolved tickets: the single biggest lever for this queue.`,
        stats: [{ label: 'Top cause', value: P0(top.n / resolvedN), sub: top.label },
          { label: 'Top 2', value: P0(two / resolvedN), sub: byCause.slice(0, 2).map((x) => x.label).join(' + ') },
          { label: 'Categories', value: byCause.length, sub: `${resolvedN} coded tickets` }],
        viz: shareBar(topParts(byCause)), vizLabel: 'Share of resolved tickets by root cause',
        findings: [
          timed[0] && { tone: timed[0].res > g ? 'warn' : 'accent', text: `${timed[0].label} is the slowest category at ${fmtH(timed[0].res)} average RES over ${timed[0].n} tickets.` },
          timed.length > 1 && { tone: 'good', text: `${timed[timed.length - 1].label} is the quickest at ${fmtH(timed[timed.length - 1].res)}.` },
          !isNaN(top.res) && { tone: top.res > g ? 'crit' : 'good', text: `${top.label} tickets take ${fmtH(top.res)} on average, ${top.res > g ? 'above' : 'within'} the ${g} h goal.` },
          uncoded > 0 && { tone: 'warn', text: `${uncoded} resolved ticket${uncoded === 1 ? ' has' : 's have'} no root cause recorded.` },
        ],
        actions: [
          /identity|access/i.test(top.label) ? 'Identity & access leads: push self-service password resets, unlocks and role requests to cut volume at the source.' : `Look for self-service or automation for the most common ${top.label} requests.`,
          timed[0] && timed[0] !== top && `Write a KB article for ${timed[0].label}, the slowest category.`,
          uncoded > 0 && 'Remind the team to finish the resolution journey so every ticket gets a cause.',
        ] }
    } else out.causes = []

    // ----- Resolution codes -----
    if (byCode.length) {
      const codedN = byCode.reduce((a, x) => a + x.n, 0); const top3 = byCode.slice(0, 3)
      const freq = byCode.filter((x) => x.n >= 3 && !isNaN(x.res))
      const slowC = freq.slice().sort((a, b) => b.res - a.res)[0]; const quickC = freq.slice().sort((a, b) => a.res - b.res)[0]
      const once = byCode.filter((x) => x.n === 1).length
      out.codes = { ...base, ask: ask('Most used resolution codes'),
        verdict: top3.reduce((a, x) => a + x.n, 0) / codedN >= 0.5 ? { tone: 'accent', label: 'Highly repeatable' } : { tone: 'accent', label: 'Varied work' },
        headline: `${top3.length === 3 ? 'Three codes' : 'The top codes'} (${top3.map((x) => x.label).join(', ')}) cover ${P0(top3.reduce((a, x) => a + x.n, 0) / codedN)} of resolutions.`,
        stats: [{ label: 'Top code', value: byCode[0].n, sub: byCode[0].label },
          { label: 'Top 3 share', value: P0(top3.reduce((a, x) => a + x.n, 0) / codedN), sub: 'of coded tickets' },
          { label: 'Codes used', value: byCode.length, sub: `${once} used once` }],
        viz: shareBar(topParts(byCode)), vizLabel: 'Share of resolutions by code',
        findings: [
          slowC && { tone: slowC.res > g ? 'warn' : 'accent', text: `${slowC.label} is the slowest frequent code: ${fmtH(slowC.res)} average RES over ${slowC.n} tickets.` },
          quickC && quickC !== slowC && { tone: 'good', icon: 'bolt', text: `${quickC.label} is frequent and quick (${fmtH(quickC.res)}, ${quickC.n} tickets): a strong automation candidate.` },
          once > 2 && { tone: 'accent', text: `${once} codes were used only once: a long tail that may hint at miscoding.` },
        ],
        actions: [
          `Turn ${byCode[0].label} into a one-page runbook or a KB article: it's the most used code.`,
          quickC && quickC !== slowC && `Script or template ${quickC.label}: it is repeatable enough to automate.`,
          slowC && `Shadow a few ${slowC.label} tickets to find where the time goes.`,
        ] }
    } else out.codes = []

    // ----- Where the time goes -----
    const sp = m.split; const tot = (sp.before || 0) + (sp.wait || 0) + (sp.res || 0)
    if (sp.n && tot) {
      const lost = (sp.before || 0) + (sp.wait || 0)
      const parts = [{ label: 'Before our queue', value: sp.before || 0, color: 'var(--s5)' }, { label: 'Waiting for an owner', value: sp.wait || 0, color: 'var(--s4)' }, { label: 'With the analyst', value: sp.res || 0, color: 'var(--s2)' }]
      const biggest = parts.slice().sort((a, b) => b.value - a.value)[0]
      const longWait = m.rows.filter((r) => r.wait != null && r.wait > 1).length
      out.split = { ...base, ask: ask('Where the time goes'),
        verdict: lost / tot > 0.4 ? { tone: 'crit', label: 'Lots of lost time' } : lost / tot > 0.2 ? { tone: 'warn', label: 'Some lost time' } : { tone: 'good', label: 'Little lost time' },
        headline: `Of the ${fmtH(tot)} a ticket lives, ${P0(lost / tot)} (${fmtH(lost)}) passes before an analyst is working on it.`,
        stats: parts.map((x) => ({ label: x.label, value: fmtH(x.value), sub: P0(x.value / tot) })),
        viz: shareBar(parts), vizLabel: `Average ticket life, created → resolved · ${sp.n} tickets`,
        findings: [
          { tone: biggest.label === 'With the analyst' ? 'accent' : 'warn', text: `${biggest.label} is the biggest slice at ${fmtH(biggest.value)}.` },
          sp.wait > sp.before ? { tone: 'warn', text: 'Waiting for an owner outweighs time before our queue: hand-out is the bottleneck, not ServiceNow.' } : { tone: 'accent', text: 'Most lost time is before the ticket reaches our export: upstream routing or export timing.' },
          longWait > 0 && { tone: 'warn', text: `${longWait} ticket${longWait === 1 ? '' : 's'} waited over an hour for an owner.` },
        ],
        actions: [
          sp.wait > sp.before ? 'Load the INC export more often, or earlier in the shift, so tickets are handed out sooner.' : 'Ask the routing owner to send tickets to our queue sooner.',
          'Track lost time weekly next to RES: it is the cheapest time to win back.',
        ] }
    } else out.split = []

    // ----- Time to resolve (distribution) -----
    const distN = m.dist.reduce((a, x) => a + x.value, 0)
    if (distN) {
      const within = m.dist.filter((x) => !x.over).reduce((a, x) => a + x.value, 0); const over = distN - within
      const overDay = m.dist.filter((x) => x.label === '1–3d' || x.label === '> 3d').reduce((a, x) => a + x.value, 0)
      const mode = m.dist.slice().sort((a, b) => b.value - a.value)[0]
      const firstOver = m.dist.find((x) => x.over && x.value)
      out.dist = { ...base, ask: ask('Time to resolve'),
        verdict: { tone: slaTone(within / distN), label: within / distN >= NS ? 'Tight spread' : 'Long tail' },
        headline: `${P0(within / distN)} resolved within ${g} h; ${over} went past it${overDay ? `, ${overDay} of them by more than a day` : ''}.`,
        stats: [{ label: 'Within goal', value: within, sub: P0(within / distN), tone: 'good' },
          { label: 'Over goal', value: over, sub: P0(over / distN), tone: over ? 'crit' : 'good' },
          { label: 'Over a day', value: overDay, sub: P0(overDay / distN), tone: overDay ? 'crit' : 'good' }],
        viz: S.hBars({ rows: m.dist.map((x) => ({ label: x.label, value: x.value, color: x.over ? 'var(--crit)' : 'var(--good)' })) }), vizLabel: 'Tickets by time with the analyst',
        findings: [
          { tone: mode.over ? 'warn' : 'good', text: `The most common outcome is ${mode.label} (${mode.value} tickets).` },
          firstOver && { tone: 'accent', icon: 'bolt', text: `${firstOver.value} ticket${firstOver.value === 1 ? '' : 's'} landed in ${firstOver.label}, just past goal: the easiest to pull back.` },
          overDay > 0 && { tone: 'crit', text: `${overDay} took more than a day: check them for On Hold or waiting on another team.` },
        ],
        actions: [
          firstOver && `Focus on the ${firstOver.label} group first: small process gains move them inside goal.`,
          overDay > 0 && 'Add a daily check for tickets past 24 h with the analyst and escalate or re-assign them.',
        ] }
    } else out.dist = []

    // ----- When tickets arrive -----
    let heatN = 0; let peak: any = { n: 0 }
    const hourTot = Array(24).fill(0); const dayTot = m.heat.map((row) => row.reduce((a, x) => a + x, 0))
    m.heat.forEach((row, d) => row.forEach((n, h) => { heatN += n; hourTot[h] += n; if (n > peak.n) peak = { n, d, h } }))
    if (heatN) {
      const early = hourTot.slice(0, 6).reduce((a, x) => a + x, 0)
      const weekend = dayTot[5] + dayTot[6]
      let win = { at: 0, n: -1 }; for (let h = 0; h < 24; h++) { const n = hourTot[h] + hourTot[(h + 1) % 24] + hourTot[(h + 2) % 24]; if (n > win.n) win = { at: h, n } }
      const peakH = hourTot.indexOf(Math.max(...hourTot))
      const busyDay = dayTot.indexOf(Math.max(...dayTot)); const wd = dayTot.slice(0, 5); const quietDay = wd.indexOf(Math.min(...wd))
      const hh = (h?: any) => `${String(h % 24).padStart(2, '0')}:00`
      out.heat = { ...base, ask: ask('When tickets arrive'),
        verdict: early / heatN > 0.25 ? { tone: 'warn', label: 'Overnight backlog' } : { tone: 'accent', label: 'Daytime arrivals' },
        headline: `Tickets peak on ${DOWL[peak.d]} around ${hh(peak.h)}; ${P0(early / heatN)} arrive before 06:00, waiting for the Early shift.`,
        stats: [{ label: 'Busiest hour', value: hh(peakH), sub: `${hourTot[peakH]} tickets` },
          { label: 'Before 06:00', value: P0(early / heatN), sub: `${early} tickets`, tone: early / heatN > 0.25 ? 'warn' : '' },
          { label: 'Weekend', value: P0(weekend / heatN), sub: `${weekend} tickets` }],
        viz: miniBars(Array.from({ length: 24 }, (_, h) => hh(h)), hourTot, { fmt: (v?: any) => `${Math.round(v)}` }), vizLabel: `Tickets created by hour · ${m.recv} this month`,
        findings: [
          { tone: 'accent', text: `The busiest 3-hour window is ${hh(win.at)}–${hh(win.at + 3)}, with ${P0(win.n / heatN)} of new tickets.` },
          { tone: 'accent', text: `${DOWL[busyDay]} is the busiest day (${dayTot[busyDay]}); ${DOWL[quietDay]} the quietest weekday (${dayTot[quietDay]}).` },
          weekend / heatN > 0.1 && { tone: 'warn', text: `${P0(weekend / heatN)} arrive on weekends, so Monday starts with a backlog.` },
        ],
        actions: [
          `Have the most analysts on shift from ${hh(win.at)} to ${hh(win.at + 3)}.`,
          early / heatN > 0.15 && 'Give the Early shift a first-hour triage of the overnight backlog before new work.',
          `Schedule training and 1:1s on ${DOWL[quietDay]}s, the quietest weekday.`,
        ] }
    } else out.heat = []

    // ----- RES MTTR by analyst -----
    if (m.byAnalyst.length) {
      const most = m.byAnalyst.slice().sort((a, b) => b.n - a.n)[0]
      const small = m.byAnalyst.filter((x) => x.n < 5).length
      out.analyst = { ...base, ask: ask('RES MTTR by analyst'),
        verdict: !slow.length ? { tone: 'good', label: 'All within goal' } : slow.length / m.byAnalyst.length > 0.5 ? { tone: 'crit', label: `${slow.length} of ${m.byAnalyst.length} above goal` } : { tone: 'warn', label: `${slow.length} of ${m.byAnalyst.length} above goal` },
        headline: m.byAnalyst.length > 1 ? `RES MTTR ranges from ${fmtH(fastA.value)} (${fastA.label}) to ${fmtH(slowA.value)} (${slowA.label}); ${slow.length} of ${m.byAnalyst.length} analysts average above goal.` : `${slowA.label} averages ${fmtH(slowA.value)} per ticket.`,
        stats: [{ label: 'Team avg', value: fmtH(s.res), sub: `goal ${g} h`, tone: resTone(s.res) },
          { label: 'Spread', value: m.byAnalyst.length > 1 && fastA.value > 0 ? `${(slowA.value / fastA.value).toFixed(1)}×` : '—', sub: 'slowest vs fastest' },
          { label: 'Above goal', value: `${slow.length}/${m.byAnalyst.length}`, sub: 'analysts', tone: slow.length ? 'crit' : 'good' }],
        viz: S.hBars({ rows: m.byAnalyst.map((x) => ({ ...x, color: x.value > g ? 'var(--crit)' : 'var(--good)' })), fmt: fmtH, target: g }), vizLabel: `Average RES per analyst · mark is the ${g} h goal`,
        findings: [
          most && { tone: 'accent', text: `${most.label} resolved the most tickets (${most.n}) at ${fmtH(most.value)} average.` },
          slow.length && most && slow.includes(most) && { tone: 'warn', text: `${most.label} is both the busiest and above goal: likely overloaded rather than slow.` },
          small > 0 && { tone: 'accent', text: `${small} analyst${small === 1 ? ' has' : 's have'} fewer than 5 resolved tickets, so their average can swing a lot.` },
        ],
        actions: [
          slow.length && fastA && !slow.includes(fastA) && `Ask ${fastA.label} to share their approach in the next team huddle.`,
          slow.length && `Have a 1:1 with ${slow.slice(0, 2).map((x) => x.label).join(' and ')} on their slowest tickets: look for blockers, not blame.`,
          'Ticket mix differs between analysts: use this to coach, not to rank.',
        ] }
    } else out.analyst = []

    // ----- Priority mix -----
    const prioN = m.prio.reduce((a, x) => a + x.value, 0)
    if (prioN) {
      const hi = m.prio.filter((x) => isHi(x.label)).reduce((a, x) => a + x.value, 0)
      const common = m.prio.slice().sort((a, b) => b.value - a.value)[0]
      const hiRes = avg(m.rows.filter((r) => isHi(r.t.priority) && r.res != null).map((r) => r.res))
      const loRes = avg(m.rows.filter((r) => !isHi(r.t.priority) && r.res != null).map((r) => r.res))
      out.prio = { ...base, ask: ask('Priority mix'),
        verdict: hi / prioN > 0.2 ? { tone: 'warn', label: 'High-priority heavy' } : { tone: 'accent', label: 'Mostly routine' },
        headline: `${P0(hi / prioN)} of new tickets were P1/P2; ${common.label} was the most common priority.`,
        stats: [{ label: 'P1 / P2', value: P0(hi / prioN), sub: `${hi} tickets`, tone: hi / prioN > 0.2 ? 'warn' : '' },
          { label: 'Most common', value: common.label, sub: `${common.value} tickets` },
          { label: 'Created', value: prioN, sub: 'this month' }],
        viz: shareBar(m.prio.map((x, i) => ({ label: x.label, value: x.value, color: isHi(x.label) ? (i === 0 ? 'var(--crit)' : 'var(--s8)') : PAL[i % PAL.length] }))), vizLabel: 'New tickets by priority',
        findings: [
          !isNaN(hiRes) && !isNaN(loRes) && (hiRes <= loRes ? { tone: 'good', text: `P1/P2 tickets are handled faster: ${fmtH(hiRes)} with the analyst against ${fmtH(loRes)} for the rest.` } : { tone: 'crit', text: `P1/P2 tickets take longer (${fmtH(hiRes)}) than the rest (${fmtH(loRes)}): urgent work may not be jumping the queue.` }),
          hi === 0 && { tone: 'good', text: 'No P1/P2 tickets this month.' },
        ],
        actions: [
          !isNaN(hiRes) && !isNaN(loRes) && hiRes > loRes && 'Make sure P1/P2 tickets are handed out first and flagged on the queue.',
          'Spot-check priorities with requesters: over-prioritised tickets crowd out real urgent work.',
        ] }
    } else out.prio = []

    // ----- 3-Strike by region -----
    const sk = m.strike.map((x) => ({ ...x, rate: x.done + x.missed ? x.done / (x.done + x.missed) : NaN })).filter((x) => !isNaN(x.rate))
    if (sk.length) {
      const done = sk.reduce((a, x) => a + x.done, 0); const missed = sk.reduce((a, x) => a + x.missed, 0)
      const ordered = sk.slice().sort((a, b) => a.rate - b.rate); const worstR = ordered[0]; const bestR = ordered[ordered.length - 1]
      const rate = done / Math.max(1, done + missed)
      out.strike = { ...base, ask: ask('3-Strike by region'),
        verdict: { tone: rate >= 0.9 ? 'good' : rate >= 0.75 ? 'warn' : 'crit', label: rate >= 0.9 ? 'On track' : rate >= 0.75 ? 'Some misses' : 'Many misses' },
        headline: `${P0(rate)} of 3-Strike tickets were finished in their window; ${worstR.name} missed the most (${P0(1 - worstR.rate)}).`,
        stats: [{ label: 'Finished', value: done, sub: P0(rate), tone: 'good' },
          { label: 'Not finished', value: missed, sub: P0(1 - rate), tone: missed ? 'crit' : 'good' },
          { label: 'Regions', value: sk.length, sub: 'with 3-Strike work' }],
        viz: S.hBars({ rows: ordered.map((x) => ({ label: x.name, value: x.rate, color: x.rate >= 0.9 ? 'var(--good)' : x.rate >= 0.75 ? 'var(--warn)' : 'var(--crit)' })), fmt: P0, max: 1 }), vizLabel: 'Share finished in the window, by region',
        findings: [
          bestR !== worstR && { tone: 'good', text: `${bestR.name} is the most reliable at ${P0(bestR.rate)} finished.` },
          { tone: worstR.rate < 0.75 ? 'crit' : 'warn', text: `${worstR.name}: ${worstR.missed} not finished of ${worstR.done + worstR.missed}.` },
          { tone: 'accent', text: 'A ticket not finished is tried again the next working day, so misses add to tomorrow\'s load.' },
        ],
        actions: [
          worstR.rate < 0.9 && `Check ${worstR.name}'s contact window against who is on shift: misses often mean no one is free then.`,
          'Log the contact attempt as soon as it is made so it counts inside the window.',
        ] }
    } else out.strike = []

    // Empty findings / actions drop out here.
    for (const v of Object.values<any>(out)) if (v && v.headline) { v.findings = v.findings.filter(Boolean); v.actions = v.actions.filter(Boolean) }
    return out
  }
  // The same insights as plain sentences (Copilot's grounding).
  const flatInsights = (R?: any) => Object.fromEntries(Object.entries<any>(R).map(([k2, v]) => [k2, v && v.headline ? [v.headline, ...v.findings.map((f) => f.text)] : []]))

  function section(k?: any) {
    const m = model(k)
    const g = goalH()
    const I = richInsights(m)
    const card = (id?: any, title?: any, sub?: any, body?: any, what?: any) => <div key={id} className="card" data-key={id}><div className="card-h"><h2>{title}</h2>{sub && <span className="muted small">{sub}</span>}<span className="spacer" /><span className="row tight" style={{ flexWrap: 'nowrap' }}>{S.insightTip(id, title, I[id.replace('ra-', '')])}{S.infoTip(id, title, <span>{what}</span>)}</span></div><div className="card-b">{body}</div></div>
    const empty = (t?: any) => <div className="empty small">{t}</div>
    const KI = { 'Avg E2E MTTR': 'eze', 'Avg RES MTTR': 'res', 'SLA attainment': 'sla', 'Ticket volume': 'vol', 'Transfer rate': 'tr' }
    return <div className="stack" style={{ gap: "16px" }}>
      <section className="grid ra-kpis" aria-label="MTTR and SLA">
        {K(kpiDefs(m).map((x) => S.kpi({ label: x.label, icon: x.icon, tone: x.tone, state: x.state, value: x.value, foot: <span className={cls(x.d.tone && `ra-${x.d.tone}`)}>{x.d.text}</span>,
          info: <span>{x.info}</span>, insights: I[KI[x.label]] || [] })))}
      </section>
      <section className="grid g-2">
        {card('ra-mttr', 'MTTR by week', 'hours, one axis', m.wk.some((w) => w.eze != null) ? S.lineChart('ra-mttr', { labels: m.wk.map((w) => w.label), goal: g, unit: 'h', fmt: (v?: any) => `${v.toFixed(1)}h`,
          series: [{ name: 'E2E MTTR', color: 'var(--s2)', values: m.wk.map((w) => w.eze) }, { name: 'RES MTTR', color: 'var(--s1)', values: m.wk.map((w) => w.res) }] }) : empty('No resolved tickets in these 12 weeks yet.'),
          `Average E2E MTTR (created → Resolved) and RES MTTR (handed out → Resolved) of the tickets resolved each week, over the 12 weeks up to this month. The dashed line is the ${g} h goal.`)}
        {card('ra-volwk', 'Ticket volume by week', 'resolved tickets', S.barChart('ra-vol', { labels: m.wk.map((w) => w.label), values: m.wk.map((w) => w.n), fmt: (v?: any) => `${Math.round(v)}` }),
          'INC tickets tagged Resolved each week, over the same 12 weeks.')}
      </section>
      <section className="grid g-2">
        {card('ra-causes', 'Root causes', 'from resolution codes', m.causes.length ? S.hBars({ rows: m.causes.slice(0, 8), color: 'var(--s7)' }) : empty('No resolution codes recorded this month. They come from the resolution journey when a ticket is tagged Resolved.'),
          'Resolved tickets this month by the root-cause category of their resolution code (chosen in the resolution journey).')}
        {card('ra-codes', 'Most used resolution codes', 'top 8', m.codes.length ? S.hBars({ rows: m.codes, color: 'var(--s3)' }) : empty('No resolution codes recorded this month.'),
          'The resolution codes used most often this month.')}
      </section>
      <section className="grid g-2">
        {card('ra-split', 'Where the time goes', 'created → resolved, on average', splitBar(m.split),
          'Before our queue: created in ServiceNow → first seen in our INC export. Waiting for an owner: → Scope handed it out. With the analyst: → tagged Resolved (RES MTTR). The first two together are the lost time.')}
        {card('ra-dist', 'Time to resolve', `RES MTTR spread · goal ${g} h`, m.dist.some((x) => x.value) ? S.hBars({ rows: m.dist.map((x) => ({ label: x.label, value: x.value, color: x.over ? 'var(--crit)' : 'var(--good)' })) }) : empty('No resolved tickets this month yet.'),
          `How many tickets resolved this month took each length of time with the analyst. Green is within the ${g} h goal, red is past it.`)}
      </section>
      <section className="grid g-2">
        {card('ra-heat', 'When tickets arrive', `created time · ${m.recv} tickets`, m.recv ? heatGrid(m.heat) : empty('No tickets created this month yet.'),
          'Tickets created this month by weekday and hour (Philippine time). Darker = more tickets.')}
        {card('ra-analyst', 'RES MTTR by analyst', `goal ${g} h`, m.byAnalyst.length ? S.hBars({ rows: m.byAnalyst.map((x) => ({ ...x, color: x.value > g ? 'var(--crit)' : 'var(--s2)' })), fmt: fmtH, target: g }) : empty('No resolved tickets this month yet.'),
          `Each analyst's average time with the ticket (handed out → Resolved) this month. The mark is the ${g} h goal; red bars are above it.`)}
      </section>
      <section className="grid g-2">
        {card('ra-prio', 'Priority mix', 'tickets created this month', m.prio.length ? S.hBars({ rows: m.prio, color: 'var(--s5)' }) : empty('No tickets yet.'),
          'Tickets created this month by ServiceNow priority.')}
        {card('ra-strike', '3-Strike by region', 'finished · not finished in window', m.strike.some((x) => x.done || x.missed) ? <div className="stack" style={{ gap: "10px" }}>{m.strike.map((x, _i) => { const t = Math.max(1, x.done + x.missed); return <div key={x.name} className="ra-strike" data-key={x.name}><span className="small">{x.name}</span><div className="ra-split sm"><span style={sx(`width:${V((x.done / t) * 100)}%;background:var(--good)`)} /><span style={sx(`width:${V((x.missed / t) * 100)}%;background:var(--crit)`)} /></div><b className="num">{x.done}</b><span className="num crit-ink">{x.missed}</span></div> })}</div> : empty('No 3-Strike tickets handed out this month.'),
          '3-Strike tickets handed out this month per region: finished (a contact attempt logged in the window, green) and not finished in the window (red).')}
      </section>
    </div>
  }

  // ---------- Static version for the downloaded report ----------
  const esc = (s?: any) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  function niceMax(v?: any) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p }
  function svgLine(labels?: any, series?: any, goal?: any) {
    const W = 520, H = 220, l = 38, r = 10, t = 12, b = 26, iw = W - l - r, ih = H - t - b
    const max = niceMax(Math.max(goal || 0, ...series.flatMap((s) => s.values.filter((v) => v != null))) * 1.08)
    const x = (i?: any) => l + (labels.length === 1 ? iw / 2 : (i / (labels.length - 1)) * iw); const y = (v?: any) => t + ih - (v / max) * ih
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`
    ;[0, 0.25, 0.5, 0.75, 1].forEach((f) => { s += `<line x1="${l}" x2="${l + iw}" y1="${y(f * max)}" y2="${y(f * max)}" stroke="var(--line)" stroke-dasharray="3 3"/><text x="${l - 5}" y="${y(f * max) + 4}" text-anchor="end">${+(f * max).toFixed(1)}</text>` })
    labels.forEach((lb, i) => { if (i % 2 === 0) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(lb)}</text>` })
    if (goal) s += `<line x1="${l}" x2="${l + iw}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--crit)" stroke-dasharray="5 4" stroke-width="1.4"/><text x="${l + iw}" y="${y(goal) - 4}" text-anchor="end" fill="var(--crit)">Goal ${goal}h</text>`
    series.forEach((sr) => { const pts = sr.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean); if (!pts.length) return; s += `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('')}" fill="none" stroke="${sr.color}" stroke-width="2"/>` + pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="2.6" fill="${sr.color}"/>`).join('') })
    return s + `</svg><div class="legend sub">${series.map((sr) => `<span><i class="sw" style="background:${sr.color}"></i>${esc(sr.name)}</span>`).join('')}</div>`
  }
  function svgBars(labels?: any, values?: any, color?: any) {
    const W = 520, H = 200, l = 30, r = 6, t = 12, b = 26, iw = W - l - r, ih = H - t - b
    const max = niceMax(Math.max(1, ...values)); const bw = iw / labels.length
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`
    ;[0, 0.5, 1].forEach((f) => { const yy = t + ih - f * ih; s += `<line x1="${l}" x2="${l + iw}" y1="${yy}" y2="${yy}" stroke="var(--line)" stroke-dasharray="3 3"/><text x="${l - 5}" y="${yy + 4}" text-anchor="end">${+(f * max).toFixed(1)}</text>` })
    values.forEach((v, i) => { const h = (v / max) * ih; s += `<rect x="${l + i * bw + bw * 0.14}" y="${t + ih - h}" width="${bw * 0.72}" height="${h}" rx="3" fill="${color}"><title>${esc(labels[i])}: ${v}</title></rect>`; if (i % 2 === 0) s += `<text x="${l + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>` })
    return s + '</svg>'
  }
  const hbarsHtml = (rows?: any, fmt: any = (v?: any) => v, color: any = 'var(--a)') => { const max = Math.max(1e-9, ...rows.map((r) => r.value)); return `<table>${rows.map((r) => `<tr><td style="width:34%">${esc(r.label)}</td><td><div class="bar"><i style="width:${(r.value / max) * 100}%;background:${r.color || color}"></i></div></td><td class="r" style="width:70px">${esc(fmt(r.value))}</td></tr>`).join('')}</table>` }
  function staticHtml(k?: any) {
    const m = model(k); const g = goalH(); const sec = S.reportSection
    const kp = kpiDefs(m).map((x) => `<div class="sheet kpi"><div class="l">${esc(x.label)}</div><div class="v">${esc(x.value)}</div><div class="sub ${x.d.tone}">${esc(x.d.text)}</div></div>`).join('')
    const max = Math.max(1, ...m.heat.flat()); const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    const heat = `<table class="heat"><tr><th></th>${Array.from({ length: 24 }, (_, h) => `<th>${h % 3 === 0 ? h : ''}</th>`).join('')}</tr>${m.heat.map((row, i) => `<tr><th>${DOW[i]}</th>${row.map((n) => `<td title="${n}" style="background:color-mix(in srgb, var(--a) ${n ? 15 + 85 * (n / max) : 0}%, var(--line))"></td>`).join('')}</tr>`).join('')}</table>`
    const sp = m.split; const tot = (sp.before || 0) + (sp.wait || 0) + (sp.res || 0)
    const split = sp.n && tot ? `<div class="split">${[[sp.before, 'var(--s5c)'], [sp.wait, 'var(--b)'], [sp.res, 'var(--a)']].map(([v, c]) => `<i style="width:${(+(v) / tot) * 100}%;background:${c}"></i>`).join('')}</div><p class="sub">Before our queue ${fmtH(sp.before)} · Waiting for an owner ${fmtH(sp.wait)} · With the analyst ${fmtH(sp.res)} (${sp.n} tickets). Lost time ${fmtH(sp.before + sp.wait)}.</p>` : '<p class="sub">No resolved tickets with all three times yet.</p>'
    const none = '<p class="sub">Nothing this month yet.</p>'
    return [
      `<h2 class="h">Analytics</h2><div class="kpis">${kp}</div>`,
      `<div class="grid2">${sec('MTTR by week · hours', svgLine(m.wk.map((w) => w.label), [{ name: 'E2E MTTR', color: 'var(--a)', values: m.wk.map((w) => w.eze) }, { name: 'RES MTTR', color: 'var(--ink)', values: m.wk.map((w) => w.res) }], g))}${sec('Ticket volume by week · resolved', svgBars(m.wk.map((w) => w.label), m.wk.map((w) => w.n), 'var(--a)'))}</div>`,
      `<div class="grid2">${sec('Root causes', m.causes.length ? hbarsHtml(m.causes.slice(0, 8)) : none)}${sec('Most used resolution codes', m.codes.length ? hbarsHtml(m.codes, undefined, 'var(--g)') : none)}</div>`,
      `<div class="grid2">${sec('Where the time goes', split)}${sec(`Time to resolve · goal ${g} h`, m.dist.some((x) => x.value) ? hbarsHtml(m.dist.map((x) => ({ ...x, color: x.over ? 'var(--crit)' : 'var(--good)' }))) : none)}</div>`,
      `<div class="grid2">${sec('When tickets arrive · created time', m.recv ? heat : none)}${sec(`RES MTTR by analyst · goal ${g} h`, m.byAnalyst.length ? hbarsHtml(m.byAnalyst, fmtH) : none)}</div>`,
      `<div class="grid2">${sec('Priority mix', m.prio.length ? hbarsHtml(m.prio) : none)}${sec('3-Strike by region · finished / not finished', `<table>${m.strike.map((x) => `<tr><td>${esc(x.name)}</td><td class="r">${x.done}</td><td class="r" style="color:var(--crit)">${x.missed}</td></tr>`).join('')}</table>`)}</div>`,
      `<p class="note">E2E MTTR: created → Resolved. RES MTTR: handed to the analyst → Resolved, On Hold time left out (the exports can't show active handling time). SLA attainment: share resolved with RES within ${g} h; north star ${Math.round(NORTH_STAR * 100)}%.</p>`,
    ].join('')
  }

  // Shared with Compare: a ticket's time On Hold in ms (the user's clock, left out of RES).
  S.reportHoldMs = (t?: any) => {
    const hold = (t.history || []).find((h) => h.what === 'tagged On Hold')
    if (!hold || !t.tagAt || hold.at >= t.tagAt) return 0
    const reached = (t.sk || []).map((w) => w.log).filter((l) => l && l.reached).sort((x, y) => y.at - x.at)[0]
    return (reached && reached.at < t.tagAt ? reached.at : t.tagAt) - hold.at
  }
  S.reportAnalytics = section
  // For Copilot's "summarize this month": the KPIs and every insight sentence of a month.
  S.reportInsights = (k) => { const m = model(k); return { I: flatInsights(richInsights(m)), kpis: kpiDefs(m).map((x) => ({ label: x.label, value: x.value, d: x.d.text })) } }
  S.reportAnalyticsHtml = staticHtml
})()
