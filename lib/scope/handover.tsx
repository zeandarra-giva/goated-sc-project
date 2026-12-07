// Ported from Scope Lite (js/handover.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon } = S
  const qm = S.qm
  const Q = () => S.queue
  const LOADS = ['Quiet', 'Busy']
  const clip = (s?: any, n?: any) => String(s == null ? '' : s).slice(0, n)
  const INC_RE = /^INC\d{7,}$/
  const incsIn = (text?: any) => [...new Set((String(text || '').toUpperCase().match(/\bINC\d{7,}\b/g) || []))]
  const WINDOW = 30 * 60e3

  // ---------- Fold ----------
  let memo: any = { events: null }
  function fold(events?: any) {
    const list = new Map()
    for (const ev of events) {
      const e = ev.e || {}
      if (e.type === 'handoverAdd' && e.id && (e.dir === 'in' || e.dir === 'out') && !list.has(e.id)) {
        const td = e.td === '' || e.td == null || !Number.isFinite(Number(e.td)) ? null : Math.max(0, Math.floor(Number(e.td)))
        list.set(e.id, {
          id: e.id, seq: ev.seq, dir: e.dir, by: ev.by, at: ev.at,
          giver: clip(e.giver, 40), contact: clip(e.contact, 80),
          load: LOADS.includes(e.load) ? e.load : '', td,
          fields: (Array.isArray(e.fields) ? e.fields : []).filter((f) => f && String(f.k || '').trim()).map((f) => ({ k: clip(f.k, 60), v: clip(f.v, 500) })),
          text: clip(e.text, 8000),
          tickets: (Array.isArray(e.tickets) ? e.tickets : []).filter((t) => t && t.n).map((t) => ({ n: clip(t.n, 30), short: clip(t.short, 200), priority: clip(t.priority, 40), owner: clip(t.owner, 40), tag: clip(t.tag, 20) })),
          ack: null, auto: !!e.auto, team: clip(e.team, 40),
        })
      } else if (e.type === 'handoverAck') {
        const h = list.get(e.id)
        if (h && !h.ack) h.ack = { by: ev.by, at: ev.at }
      }
    }
    const all = [...list.values()].sort((a, b) => b.at - a.at)
    const byTicket = new Map()
    for (const h of [...all].reverse()) if (h.dir === 'out') for (const t of h.tickets) { if (!byTicket.has(t.n)) byTicket.set(t.n, []); byTicket.get(t.n).push(h) }
    return { all, byTicket }
  }
  function view() {
    if (memo.events !== qm.events) memo = { events: qm.events, v: fold(qm.events || []) }
    return memo.v
  }
  const label = (h?: any) => `HO-${String(h.seq || 0).padStart(4, '0')}`

  // ---------- Unfinished ----------
  // Open with no status beyond Assigned, and its owner's day is over (or it was handed over).
  function unfinished(t?: any, now: any = Date.now()) {
    const q = Q()
    if (!q.isOpen(t) || t.tag !== 'Assigned') return false
    if (view().byTicket.has(t.n)) return true
    const o = q.owner(t)
    if (!o || !t.assignedAt) return false
    if (q.dayOf(t.assignedAt) < q.dayOf(now)) return true
    const st = q.view().settings
    const pl = S.schedule ? S.schedule.planFor(o, q.dayOf(now)) : {}
    const end = q.at(now, st[pl.shift === 'LATE' ? 'late.end' : 'early.end'])
    return now >= end
  }
  // What Ticket history shows: Resolved, Transferred, On Hold, Unfinished, or still Assigned.
  function statusOf(t?: any) {
    const q = Q()
    if (!t.inLatest && !['Resolved', 'Transferred'].includes(t.tag)) return 'Left'
    return unfinished(t) ? 'Unfinished' : t.tag
  }
  function statusPill(t?: any) {
    const s = statusOf(t)
    if (s === 'Left') return <span className="pill">Left the queue</span>
    if (s === 'Unfinished') {
      const hs = view().byTicket.get(t.n)
      return <span className="pill crit" title={hs ? `In the closing handover to the next shift: ${hs.map(label).join(', ')}` : "Still Assigned after the owner's shift ended: goes in the next handover"}>Unfinished{hs ? ' · handed over' : ''}</span>
    }
    return Q().tagPill(s)
  }
  // The tickets an outgoing handover offers: open, not On Hold, oldest first.
  const toHandOver = () => Q().view().tickets.filter((t) => Q().isOpen(t) && t.tag === 'Assigned').sort((a, b) => (a.p || 9) - (b.p || 9) || (a.firstSeen || 0) - (b.firstSeen || 0))

  // ---------- The form (modal) ----------
  const form = () => S.ui('ho:form', () => ({ open: false, dir: 'in', giver: '', contact: '', load: '', td: '', fields: [], text: '', skip: [], inAdd: [], inSkip: [], addN: '', addErr: '', tried: false }))
  function openForm(dir?: any) {
    S.set(form(), { open: true, dir: dir || 'in', giver: '', contact: '', load: '', td: '', fields: [], text: '', skip: [], inAdd: [], inSkip: [], addN: '', addErr: '', tried: false })
  }
  // Incoming: the INC numbers picked out of their text, plus any added by hand, minus removed.
  const inTickets = (u?: any) => [...new Set([...incsIn(u.text), ...u.inAdd])].filter((n) => !u.inSkip.includes(n))
  function inTicketsBlock(u?: any) {
    const q = Q()
    const tm = q.view().ticketMap
    const list = inTickets(u)
    const now = Date.now()
    return <div className="stack" style={{ gap: "6px" }}>
      <div className="row tight"><b>Tickets they handed to us</b><span className="muted small">{list.length ? `${list.length} · picked out of their handover; remove any that aren't ours` : 'INC numbers in their handover show up here'}</span></div>
      {list.length > 0 && <div className="ho-chips">{list.map((n, _i) => { const t = tm.get(n); const c = t && q.createdAt(t); return <span key={n} className="ho-chip" data-key={n}>
          <span className="mono">{n}</span>{t ? <span className="small muted">{t.priority || ''}{c ? ` · ${q.fmtHm(now - c)} old` : ''}</span> : <span className="small muted" title="Not in the latest ServiceNow export loaded in Scope, so it has no age yet">not in our export</span>}
          <button className="icon-btn" data-click="ho.inDel" data-v={n} aria-label={`Remove ${V(n)}`}>{icon('x', 12)}</button></span> })}</div>}
      <div className="row tight">
        <Input className={cls('in sm mono', u.addErr && 'invalid')} style={{ width: "190px" }} maxLength="20" value={u.addN} data-input="ho.addN" data-keydown="ho.addKey" placeholder="INC0000000" aria-label="Add a ticket number" />
        <button className="btn ghost sm" data-click="ho.inAdd">{icon('plus', 13)}Add ticket</button>
        {u.addErr && <span className="small crit-ink">{u.addErr}</span>}
      </div>
    </div>
  }
  function addIn() {
    const u = form()
    const n = u.addN.trim().toUpperCase()
    if (!n) return
    if (!INC_RE.test(n)) { S.set(u, { addErr: 'An INC number looks like INC0012345' }); return }
    S.set(u, { inAdd: u.inAdd.includes(n) ? u.inAdd : [...u.inAdd, n], inSkip: u.inSkip.filter((x) => x !== n), addN: '', addErr: '' })
  }
  function formModal() {
    const u = form()
    if (!u.open) return ''
    const q = Q()
    const me = qm.me()
    const out = u.dir === 'out'
    const tickets = out ? toHandOver() : []
    const missing = !out && !u.giver.trim()
    S.modal({
      title: 'Shift handover', wide: true, onClose: 'ho.close',
      sub: out ? "The closing handover to the next shift: the tickets analysts didn't finish, and anything they should know." : 'The handover you received at the start of your shift.',
      body: <div className="stack lg ho-form">
        {S.seg([{ id: 'in', label: <>{icon('download', 13)} Received (start of shift)</> }, { id: 'out', label: <>{icon('upload', 13)} Giving (end of shift)</> }], u.dir, 'ho.dir')}
        <div className="form-grid">
          {out ? <><div className="field"><span>Handed over by</span><div className="in ho-static">{me ? `${me.name} (${me.soeid})` : '—'}</div></div>
              <label className="field"><span>Handed over to <span className="muted">(optional)</span></span><Input className="in" maxLength="80" value={u.contact} data-input="ho.f" data-k="contact" placeholder="Next shift's SOEID or name" /></label></>
            : <><label className={cls('field', u.tried && missing && 'invalid')}><span>Handed over by (their SOEID)</span><Input className="in mono" maxLength="40" value={u.giver} data-input="ho.f" data-k="giver" placeholder="SOEID" data-autofocus />{u.tried && missing ? <span className="small crit-ink">Who gave the handover?</span> : ''}</label>
              <div className="field"><span>Received by</span><div className="in ho-static">{me ? `${me.name} (${me.soeid})` : '—'}</div></div></>}
          <div className="field"><span>Shift</span>{S.seg(LOADS.map((x) => ({ id: x, label: `${x} shift` })), u.load, 'ho.load')}</div>
          <label className="field"><span>Triage &amp; Dispatch</span><Input className="in" type="number" min="0" step="1" value={u.td} data-input="ho.f" data-k="td" placeholder="How many" /></label>
        </div>
        <div className="stack" style={{ gap: "8px" }}>
          {u.fields.map((f, i) => <div key={`f${V(i)}`} className="row tight ho-field" data-key={`f${V(i)}`}>
            <Input className="in" maxLength="60" value={f.k} data-input="ho.fk" data-i={i} placeholder="Field, e.g. P1 open" aria-label="Field name" style={{ flex: "0 0 32%" }} />
            <Input className="in" maxLength="500" value={f.v} data-input="ho.fv" data-i={i} placeholder="Value" aria-label="Value" style={{ flex: "1" }} />
            <button className="icon-btn" data-click="ho.fDel" data-i={i} aria-label="Remove this field">{icon('x', 14)}</button></div>)}
          <div><button className="btn ghost sm" data-click="ho.fAdd">{icon('plus', 13)}Add a field</button></div>
        </div>
        <label className="field"><span>Handover</span><TextArea className="in ho-text" rows="8" data-input="ho.f" data-k="text" placeholder={out ? 'Anything the next shift should know: callbacks owed, vendor cases, sev items, what to watch…' : 'Paste or type the handover you received'} value={V(u.text)} /></label>
        {!out && inTicketsBlock(u)}
        {out && <div className="stack" style={{ gap: "6px" }}>
          <div className="row tight"><b>Unfinished tickets</b><span className="muted small">{tickets.length - tickets.filter((t) => u.skip.includes(t.n)).length} of {tickets.length} handed over · still Assigned, not On Hold</span></div>
          {tickets.length ? <div className="ho-tix">{tickets.map((t, _i) => <label key={t.n} className="ho-tk" data-key={t.n}>
            <Input type="checkbox" {...P(attrs({ checked: !u.skip.includes(t.n) }))} data-change="ho.skip" data-v={t.n} />
            <span className="mono">{t.n}</span><span className="small muted nowrap">{t.priority || ''}</span>
            <span className="small ho-tk-d" title={t.short}>{t.short || '—'}</span>
            <span className="small nowrap">{q.owner(t) ? q.nameOf(q.owner(t)) : <span className="muted">Unassigned</span>}</span></label>)}</div>
            : <div className="small muted">No open Assigned tickets in the queue right now.</div>}
        </div>}
      </div>,
      footer: <><button className="btn ghost" data-click="ho.close">Cancel</button><button className="btn primary" data-click="ho.save">{icon('check', 15)}Save handover</button></>,
    })
    return ''
  }
  async function save() {
    const u = form()
    const out = u.dir === 'out'
    if (!out && !u.giver.trim()) { S.set(u, { tried: true }); return }
    const q = Q()
    const tm = q.view().ticketMap
    const tickets = out ? toHandOver().filter((t) => !u.skip.includes(t.n)).map((t) => ({ n: t.n, short: t.short || '', priority: t.priority || '', owner: q.owner(t) || '', tag: t.tag }))
      : inTickets(u).map((n) => { const t = tm.get(n); return { n, short: t ? t.short || '' : '', priority: t ? t.priority || '' : '', owner: '', tag: '' } })
    if (!u.load && !u.text.trim() && !tickets.length && u.td === '' && !u.fields.some((f) => f.k.trim())) { S.dispatch({ type: 'toast', text: 'The handover is empty: add the shift, a note or a ticket' }); return }
    const e = { type: 'handoverAdd', id: S.uid('ho'), dir: u.dir, giver: out ? '' : u.giver.trim().toUpperCase(), contact: out ? u.contact.trim() : '', load: u.load, td: u.td === '' ? null : Number(u.td), fields: u.fields.filter((f) => f.k.trim()).map((f) => ({ k: f.k.trim(), v: f.v.trim() })), text: u.text.trim(), tickets }
    if (await qm.send(e)) { S.set(u, { open: false }); S.dispatch({ type: 'toast', text: out ? `Closing handover saved${tickets.length ? ` with ${tickets.length} unfinished ticket${tickets.length === 1 ? '' : 's'}` : ''}` : `Received handover saved${tickets.length ? ` with ${tickets.length} ticket${tickets.length === 1 ? '' : 's'} handed to us` : ''}` }) }
  }

  // ---------- The log (on the Handover page) ----------
  const lui = () => S.ui('p:explorer:ho', { open: null, dir: '', tab: 'log' })
  function log() {
    const v = view()
    const u = lui()
    const q = Q()
    const rows = v.all.filter((h) => !u.dir || h.dir === u.dir)
    const who = (h?: any) => h.dir === 'in' ? <><span className="mono">{h.giver}</span> → {q.nameOf(h.by)}</> : <>{q.nameOf(h.by)} → {h.contact || <span className="muted">Next shift</span>}</>
    const cur = u.open && v.all.find((h) => h.id === u.open)
    return <><section className="card ho-card" data-fill="vh">
      <div className="card-h">{S.autoHandover ? S.tabs([{ id: 'log', label: 'Handovers', icon: 'swap', count: v.all.length }, { id: 'next', label: S.autoHandover.nextLabel(), icon: 'upload', count: S.autoHandover.nextCount() }], u.tab, 'ho.tab') : <h2>Shift handovers</h2>}<span className="spacer" />
        {u.tab === 'next' && S.autoHandover ? S.autoHandover.nextActions() : <><Select className="in sm" data-change="ho.dirF" aria-label="Direction"><option value="" {...P(attrs({ selected: !u.dir }))}>Received and given</option><option value="in" {...P(attrs({ selected: u.dir === 'in' }))}>Received</option><option value="out" {...P(attrs({ selected: u.dir === 'out' }))}>Given (closing)</option></Select>
        <button className="btn sm primary" data-click="ho.new">{icon('plus', 14)}New handover</button></>}</div>
      {u.tab === 'next' && S.autoHandover ? S.autoHandover.nextPanel() : <div className="tbl-wrap ho-scroll"><table className="tbl">
        <thead><tr><th>ID</th><th>When</th><th>Type</th><th>From → To</th><th>Shift</th><th className="r">Triage &amp; Dispatch</th><th className="r">Tickets</th><th>Handover</th><th>Status</th></tr></thead>
        <tbody>{rows.map((h, _i) => <tr key={h.id} className={cls('click', u.open === h.id && 'sel')} data-click="ho.open" data-v={h.id} data-key={h.id}>
          <td className="mono">{label(h)}</td>
          <td className="nowrap small">{q.fmtWhen(h.at)}</td>
          <td className="nowrap">{h.dir === 'in' ? <>{icon('download', 13)} Received</> : <>{icon('upload', 13)} Given</>}</td>
          <td className="nowrap small">{who(h)}</td>
          <td>{h.load ? <span className={cls('pill', h.load === 'Busy' ? 'warn' : 'good')}>{h.load}</span> : <span className="muted">—</span>}</td>
          <td className="r">{h.td == null ? <span className="muted">—</span> : h.td}</td>
          <td className="r" title={h.dir === 'in' ? 'Tickets they handed to us' : 'Unfinished tickets we handed over'}>{h.tickets.length || <span className="muted">—</span>}</td>
          <td className="small ho-snip">{h.text || (h.fields[0] ? `${h.fields[0].k}: ${h.fields[0].v}` : '')}</td>
          <td className="nowrap">{h.ack ? <span className="pill good" title={`By ${V(q.nameOf(h.ack.by))}, ${V(q.fmtWhen(h.ack.at))}`}>Verified on call</span> : <button className="btn sm primary" data-click="ho.ack" data-v={h.id} title={h.dir === 'in' ? 'Verified on the call: put these tickets in our queue' : 'Verified on the call with the next team'}>{icon('check', 13)}{h.dir === 'in' ? 'Verify & take tickets' : 'Mark verified'}</button>}{h.auto && <span className="pill" style={{ marginLeft: 4 }} title="Written by Scope">Auto</span>}</td>
        </tr>)}</tbody></table>
        {!rows.length && <div className="empty">No handovers yet. Use <b>New handover</b> to log the one you received or write the closing one.</div>}
      </div>}
    </section>
    {cur && drawer(cur)}
    {formModal()}</>
  }

  function drawer(h?: any) {
    const q = Q()
    const tm = q.view().ticketMap
    const rows = [
      ['Handed over by', h.dir === 'in' ? <span className="mono">{h.giver}</span> : `${q.nameOf(h.by)} (${h.by})`],
      [h.dir === 'in' ? 'Received by' : 'Handed over to', h.dir === 'in' ? `${q.nameOf(h.by)} (${h.by})` : h.contact || 'Next shift'],
      ['Shift', h.load || '—'],
      ['Triage & Dispatch', h.td == null ? '—' : String(h.td)],
      ...h.fields.map((f) => [f.k, f.v || '—']),
    ]
    S.drawer({
      className: 'ho-drawer', onClose: 'ho.close1',
      title: <><span className="row tight"><span className="mono">{label(h)}</span>{h.dir === 'in' ? <span className="pill">Received</span> : <span className="pill">Given · closing</span>}</span><h2 className="drawer-title">{q.fmtWhen(h.at)}</h2></>,
      sub: <span className="muted small">{h.ack ? `Verified on call by ${q.nameOf(h.ack.by)}, ${q.fmtWhen(h.ack.at)}` : h.auto ? 'Written by Scope. Mark it verified once you have gone through it on the call.' : 'Not verified yet: mark it once you have gone through it on the call.'}</span>,
      actions: <><button className="btn ghost sm" data-click="ho.copy" data-v={h.id}>{icon('copy', 14)}Copy</button>{!h.ack ? <button className="btn sm" data-click="ho.ack" data-v={h.id}>{icon('check', 14)}Verified on call</button> : ''}</>,
      body: <div className="stack lg">
        <dl className="qm-dl">{rows.map(([k, v], _i) => <Fragment key={_i}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
        <div className="stack" style={{ gap: "6px" }}><span className="eyebrow">Handover</span>{h.text ? <div className="ho-body">{h.text}</div> : <span className="muted small">No free text.</span>}</div>
        {h.dir === 'in' && <div className="stack" style={{ gap: "6px" }}><span className="eyebrow">Handed to us ({h.tickets.length})</span>
          {h.tickets.length ? <table className="tbl qm-compact"><thead><tr><th>Ticket</th><th>E2E age</th><th>Now</th></tr></thead><tbody>{h.tickets.map((x, _i) => { const t = tm.get(x.n); const c = t && q.createdAt(t); return <tr key={x.n} data-key={x.n}>
            <td><span className="mono">{t ? q.incLink(t.n, t.sysId) : x.n}</span> <span className="small muted">{t ? t.priority || '' : ''}</span><div className="small ink2">{(t && t.short) || x.short || '—'}</div></td>
            <td className="small nowrap">{c ? q.fmtHm(ageEnd(t) - c) : <span className="muted">—</span>}</td>
            <td className="nowrap">{t ? statusPill(t) : <span className="muted small">Not in Scope</span>}</td></tr> })}</tbody></table>
            : <span className="muted small">No INC numbers in this handover.</span>}</div>}
        {h.dir === 'out' && <div className="stack" style={{ gap: "6px" }}><span className="eyebrow">Unfinished tickets ({h.tickets.length})</span>
          {h.tickets.length ? <table className="tbl qm-compact"><thead><tr><th>Ticket</th><th>Owner</th><th>Now</th></tr></thead><tbody>{h.tickets.map((x, _i) => { const t = tm.get(x.n); return <tr key={x.n} data-key={x.n}>
            <td><span className="mono">{t ? q.incLink(t.n, t.sysId) : x.n}</span> <span className="small muted">{x.priority}</span><div className="small ink2">{x.short || '—'}</div></td>
            <td className="small nowrap">{x.owner ? q.nameOf(x.owner) : <span className="muted">Unassigned</span>}</td>
            <td className="nowrap">{t ? statusPill(t) : <span className="muted small">Not in Scope</span>}</td></tr> })}</tbody></table>
            : <span className="muted small">None.</span>}</div>}
      </div>,
    })
    return ''
  }

  // The message to paste in Teams or email, in the template's order.
  function text(h?: any) {
    const q = Q()
    return [
      `Shift handover (${h.dir === 'in' ? 'received' : 'closing'}) · ${q.fmtWhen(h.at)}`,
      `Handed over by: ${h.dir === 'in' ? h.giver : `${q.nameOf(h.by)} (${h.by})`}`,
      h.load && `${h.load} shift`,
      h.td != null && `Triage & Dispatch: ${h.td}`,
      ...h.fields.map((f) => `${f.k}: ${f.v}`),
      h.dir === 'in' && h.tickets.length && `Handed to us (${h.tickets.length}): ${h.tickets.map((t) => t.n).join(', ')}`,
      h.dir === 'out' && `Unfinished tickets (${h.tickets.length}):${h.tickets.map((t) => `\n  - ${t.n} · ${t.priority} · ${t.short}${t.owner ? ` · ${q.nameOf(t.owner)}` : ''}`).join('') || ' none'}`,
      h.text && `\n${h.text}`,
    ].filter(Boolean).join('\n')
  }

  // ---------- Windows ----------
  // Receiving is due in the first 30 minutes of Early, the closing handover in the last 30
  // minutes of Late (Team Operating Model §4), until that day's one is logged.
  function due(now: any = Date.now()) {
    const q = Q()
    if (!q || !qm.me()) return null
    const st = q.view().settings
    const day = q.dayOf(now)
    const logged = (dir?: any) => view().all.some((h) => h.dir === dir && q.dayOf(h.at) === day)
    const inAt = q.at(now, st['early.start'])
    const outEnd = q.at(now, st['late.end'])
    if (now >= inAt && now < inAt + WINDOW && !logged('in')) return { dir: 'in', ends: inAt + WINDOW }
    if (now >= outEnd - WINDOW && now < outEnd && !logged('out')) return { dir: 'out', ends: outEnd }
    return null
  }
  // When a ticket's age stops: now while it's open, else when it was tagged done.
  const ageEnd = (t?: any) => (Q().isOpen(t) ? Date.now() : t.tagAt || Date.now())

  // ---------- Home → "Handed to us" card (replaces On shift now, lead 2026-12-02) ----------
  function kpi() {
    const q = Q()
    const now = Date.now()
    const day = q.dayOf(now)
    const ins = view().all.filter((h) => h.dir === 'in' && q.dayOf(h.at) === day)
    const ns = [...new Set(ins.flatMap((h) => h.tickets.map((t) => t.n)))]
    const tm = q.view().ticketMap
    const ages = ns.map((n) => tm.get(n)).filter((t) => t && q.createdAt(t)).map((t) => ageEnd(t) - q.createdAt(t))
    const avg = ages.length ? ages.reduce((x, y) => x + y, 0) / ages.length : null
    return S.kpi({
      label: 'Handed to us', icon: 'swap', tone: 'sky', state: ins.length && ins.every((h) => h.ack) ? 'good' : undefined,
      value: ins.length ? ns.length : '—',
      unit: ins.length ? ` ticket${ns.length === 1 ? '' : 's'}` : '',
      foot: !ins.length ? "Today's received handover isn't logged yet" : avg != null ? <>Average E2E age <b className="num">{q.fmtHm(avg)}</b></> : ns.length ? 'None of them are in our export yet' : 'No tickets in their handover',
      info: <><span>The INC numbers in the handover received today, logged on the Handover page.</span><span><b>E2E age</b>: since the ticket was created in ServiceNow, from the latest export loaded in Scope (until it's Resolved or Transferred). Tickets that aren't in our export don't count toward the average.</span></>,
      extra: { 'data-click': 'ho.goto', 'data-keydown': 'ho.gotoKey', role: 'link', tabindex: '0', title: 'Open the Handover page', style: 'cursor:pointer' },
    })
  }

  // ---------- The Handover page (sidebar) ----------
  function page() {
    const q = Q()
    if (!q || !qm.me()) return <div className="card"><div className="card-b empty">Sign in from the team roster to see handovers.</div></div>
    const now = Date.now()
    const d = due(now)
    const n = toHandOver().length
    const left = d ? Math.max(1, Math.round((d.ends - now) / 60e3)) : 0
    return <div className="stack lg">
      <div className="row">
        {d ? <span className="pill warn">{icon('clock', 12)}{d.dir === 'in' ? `Receiving the handover is due · ${left} min left` : `The closing handover is due · ${left} min left`}</span>
          : ''}
        <span className="spacer" />
        <button className={cls('btn', d && d.dir === 'in' && 'primary')} data-click="ho.new" data-v="in">{icon('download', 15)}Log received handover</button>
        <button className={cls('btn', (!d || d.dir === 'out') && 'primary')} data-click="ho.new" data-v="out">{icon('upload', 15)}Write closing handover{n ? ` (${n} unfinished)` : ''}</button>
      </div>
      {log()}
    </div>
  }

  // A card that grows to the bottom of the window (data-fill="vh").
  S.after(() => {
    document.querySelectorAll('[data-fill="vh"]').forEach((el) => {
      const top = el.getBoundingClientRect().top + window.scrollY
      const h = Math.max(320, window.innerHeight - top - 24)
      if ((el as any).style.minHeight !== `${h}px`) (el as any).style.minHeight = `${h}px`
    })
  })
  window.addEventListener('resize', () => S.render())

  S.handover = { view, log, page, kpi, due, unfinished, statusOf, statusPill, label, text, toHandOver, ageEnd, _test: { fold, incsIn } }
  S.pages.handover = () => page()
  S.on({
    'ho.new': (el?: any) => openForm(el.dataset.v),
    'ho.close': () => S.set(form(), { open: false }),
    'ho.dir': (el?: any) => S.set(form(), { dir: el.dataset.v }),
    'ho.load': (el?: any) => { const u = form(); S.set(u, { load: u.load === el.dataset.v ? '' : el.dataset.v }) },
    'ho.f': (el?: any) => S.set(form(), { [el.dataset.k]: el.value }),
    'ho.fk': (el?: any) => { const u = form(); u.fields[Number(el.dataset.i)].k = el.value; S.set(u, { fields: u.fields }) },
    'ho.fv': (el?: any) => { const u = form(); u.fields[Number(el.dataset.i)].v = el.value; S.set(u, { fields: u.fields }) },
    'ho.fAdd': () => { const u = form(); S.set(u, { fields: [...u.fields, { k: '', v: '' }] }) },
    'ho.fDel': (el?: any) => { const u = form(); S.set(u, { fields: u.fields.filter((_, i) => i !== Number(el.dataset.i)) }) },
    'ho.skip': (el?: any) => { const u = form(); S.set(u, { skip: el.checked ? u.skip.filter((n) => n !== el.dataset.v) : [...u.skip, el.dataset.v] }) },
    'ho.save': () => save(),
    'ho.copy': (el?: any) => { const h = view().all.find((x) => x.id === el.dataset.v); if (!h) return; (navigator.clipboard ? navigator.clipboard.writeText(text(h)) : Promise.reject()).then(() => S.dispatch({ type: 'toast', text: 'Handover copied' }), () => S.dispatch({ type: 'toast', text: "Couldn't copy; select the text instead" })) },
    'ho.dirF': (el?: any) => S.set(lui(), { dir: el.value }),
    'ho.open': (el?: any) => S.set(lui(), { open: el.dataset.v }),
    'ho.close1': () => S.set(lui(), { open: null }),
    'ho.ack': async (el?: any) => { if (await qm.send({ type: 'handoverAck', id: el.dataset.v })) { S.dispatch({ type: 'toast', text: 'Handover verified on call' }); if (S.autoHandover) S.autoHandover.afterVerify(el.dataset.v) } },
    'ho.tab': (el?: any) => S.set(lui(), { tab: el.dataset.v, open: null }),
    'ho.goto': () => S.nav('handover'),
    'ho.gotoKey': (el?: any, ev?: any) => { if (ev && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); S.nav('handover') } },
    'ho.inDel': (el?: any) => { const u = form(); S.set(u, { inSkip: [...u.inSkip, el.dataset.v], inAdd: u.inAdd.filter((n) => n !== el.dataset.v) }) },
    'ho.inAdd': () => addIn(),
    'ho.addN': (el?: any) => S.set(form(), { addN: el.value, addErr: '' }),
    'ho.addKey': (el?: any, ev?: any) => { if (ev && ev.key === 'Enter') { ev.preventDefault(); addIn() } },
  })
})()
