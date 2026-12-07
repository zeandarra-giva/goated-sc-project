// Ported from Scope Lite (js/queues.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon } = S
  const qm = S.qm
  const Q = () => S.queue
  const ui = () => S.ui('p:team:qp', () => ({ edit: null, tried: false, kindF: '' }))
  const TIME_RE = /^\d{2}:\d{2}$/
  const hm = (t?: any) => t || '—'

  // What changed between two saved lists, in words.
  function diff(from?: any, to?: any) {
    const out: any = []
    const before = new Map(from.map((q) => [q.id, q]))
    for (const q of to) {
      const a = before.get(q.id)
      if (!a) { out.push({ q: q.name, what: `Added${q.kind === 'strike' ? ` (3-Strike, ${q.start}–${q.end}, cutoff ${q.cutoff} min)` : ''}` }); continue }
      if ((a as any).name !== q.name) out.push({ q: q.name, what: `Renamed from "${(a as any).name}"` })
      if (((a as any).keywords || '') !== (q.keywords || '')) out.push({ q: q.name, what: `Keywords: ${(a as any).keywords || '—'} → ${q.keywords || '—'}` })
      if ((a as any).view !== q.view) out.push({ q: q.name, what: `ServiceNow view: ${(a as any).view || '—'} → ${q.view || '—'}` })
      if ((a as any).start !== q.start || (a as any).end !== q.end) out.push({ q: q.name, what: `Window: ${hm((a as any).start)}–${hm((a as any).end)} → ${hm(q.start)}–${hm(q.end)}` })
      if (Q().handlersLabel(a) !== Q().handlersLabel(q)) out.push({ q: q.name, what: `Handled by: ${Q().handlersLabel(a)} → ${Q().handlersLabel(q)}` })
      if (Number((a as any).cutoff) !== Number(q.cutoff)) out.push({ q: q.name, what: `Cutoff: ${(a as any).cutoff} → ${q.cutoff} min` })
      if (((a as any).active !== false) !== (q.active !== false)) out.push({ q: q.name, what: q.active !== false ? 'Activated' : 'Deactivated' })
    }
    for (const a of from) if (!to.some((q) => q.id === a.id)) out.push({ q: a.name, what: 'Removed' })
    return out
  }
  const changes = () => Q().view().queuesLog.slice().reverse().map((x) => ({ ...x, list: diff(x.from, x.to) })).filter((x) => x.list.length)

  async function saveList(list?: any, toast?: any) {
    const ok = await qm.send({ type: 'queuesSet', queues: list.map(Q().cleanQueue) })
    if (ok) S.dispatch({ type: 'toast', text: `${toast} The team has been notified.` })
    return ok
  }

  // ---------- Page ----------
  function panel() {
    const v = Q().view()
    const u = ui()
    const me = qm.me()
    const can = !!me
    const rows = v.queues.filter((q) => !u.kindF || q.kind === u.kindF)
    const strikes = v.queues.filter((q) => q.kind === 'strike' && q.active)
    const overlap = strikes.some((a) => strikes.some((b) => a.id < b.id && a.start < b.end && b.start < a.end))
    const log = changes()
    return <div className="stack" style={{ gap: "16px" }}>
      <section className="card">
        <div className="card-h"><h3>Queues</h3><span className="muted small">Every ServiceNow export Scope loads goes into one of these.</span><span className="spacer" />
          {S.infoTip('queues', 'How queues work', <><span><b>Standard INC</b> runs all day: its tickets are handed out as soon as the export loads. It can be renamed, not turned off.</span>
            <span><b>EERS</b> isn't a separate export: it's the INC tickets whose short description or description has one of its keywords (whole words). They go to whoever the queue is <b>handled by</b> (the Proci Backup unless changed) and have their own tab on Home. Deactivate it and new loads tag nothing as EERS.</span>
            <span><b>Handled by:</b> limit a queue to one or more of the day's roles (Main Proci, Proci Backup, Weekend Support, Analyst) and/or named people. Only they get its tickets, automatically and when rebalancing. Leave it empty and everyone scheduled shares it. If nobody who handles it is on shift, its tickets are shared out so nothing waits.</span>
            <span>Each <b>3-Strike</b> queue is one regional ServiceNow view, worked in its own window (Philippine time). When the window opens, its tickets are handed out automatically to everyone scheduled today, to whoever has the fewest tickets today.</span>
            <span><b>Cutoff:</b> automatic hand-out stops this many minutes before the window closes. After that the day's Main Proci, Proci Backup, Weekend Support or a lead can still hand out by hand.</span>
            <span><b>Deactivate</b> a queue to stop offering it when loading an export. Its history and past tickets stay.</span>
            <span><b>Daylight saving:</b> Manila's clock never changes, but the regions' hours do. Move the windows here on the day it happens.</span></>)}
          <Select className="in sm" data-change="qp.kindF" aria-label="Type"><option value="" {...P(attrs({ selected: !u.kindF }))}>All types</option><option value="inc" {...P(attrs({ selected: u.kindF === 'inc' }))}>Standard INC</option><option value="eers" {...P(attrs({ selected: u.kindF === 'eers' }))}>EERS</option><option value="strike" {...P(attrs({ selected: u.kindF === 'strike' }))}>3-Strike</option></Select>
          {can && <button className="btn sm primary" data-click="qp.add" {...P(attrs({ disabled: !!u.edit }))}>{icon('plus', 14)}Add queue</button>}
        </div>
        <div className="tbl-wrap"><table className="tbl qp-tbl">
          <thead><tr><th>Queue</th><th>Type</th><th>Handled by</th><th>Window opens</th><th>Window closes</th><th className="r">Cutoff</th><th>Hand-out stops</th><th>Status</th><th className="r">Actions</th></tr></thead>
          <tbody>{K(rows.map((q) => (u.edit && u.edit.id === q.id ? editRow(u.edit) : viewRow(q, can))))}{u.edit && !v.queues.some((q) => q.id === u.edit.id) ? editRow(u.edit) : ''}</tbody></table></div>
        {overlap && <div className="card-b"><div className="callout warn small">{icon('alert', 15)}<span>Two active 3-Strike windows overlap. That works (each hands out its own tickets), but check it's intended.</span></div></div>}
      </section>

      <section className="card">
        <div className="card-h"><h3>Activity</h3><span className="muted small">Every change to the queues: who, when, what.</span></div>
        {log.length ? <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>When</th><th>Who</th><th>Queue</th><th>Change</th></tr></thead>
          <tbody>{K(log.flatMap((x) => x.list.map((c, i) => <tr key={`${V(x.seq)}-${V(i)}`} data-key={`${V(x.seq)}-${V(i)}`}>
            <td className="nowrap small">{i === 0 ? Q().fmtWhen(x.at) : ''}</td>
            <td className="nowrap">{i === 0 ? Q().nameOf(x.by) : ''}</td>
            <td><b>{c.q}</b></td>
            <td className="small">{c.what}</td></tr>)))}</tbody></table></div>
          : <div className="card-b empty">No changes yet. The queues are the team's 3-Strike Monitoring Schedule as set up in Scope.</div>}
      </section>
    </div>
  }

  // ---------- Rows: read, or edited in place ----------
  function viewRow(q?: any, can?: any) {
    const busy = !!ui().edit
    return <tr key={q.id} data-key={q.id} className={cls(!q.active && 'qp-off')}>
      <td><b>{q.name}</b>{q.kind === 'eers' ? <div className="small muted qp-view" title={`Keywords: ${V(q.keywords)}`}>Keywords: {q.keywords || '—'}</div> : <div className="small muted qp-view" title={q.view}>{q.view || '—'}</div>}</td>
      <td className="nowrap">{typePill(q)}</td>
      <td>{handlerPills(q)}</td>
      <td className="mono">{q.kind === 'strike' ? q.start : <span className="muted">All day</span>}</td>
      <td className="mono">{q.kind === 'strike' ? q.end : ''}</td>
      <td className="r mono">{q.kind === 'strike' ? `${q.cutoff} min` : <span className="muted">—</span>}</td>
      <td className="mono">{q.kind === 'strike' ? Q().strikeCutoff(q) : <span className="muted">—</span>}</td>
      <td>{q.active ? <span className="pill good">Active</span> : <span className="pill">Inactive</span>}</td>
      <td className="r nowrap">{can && !busy && <><button className="btn ghost sm" data-click="qp.edit" data-v={q.id}>{icon('edit', 13)}Edit</button>
        {q.kind === 'inc' ? <span className="qp-pad" /> : <button className="btn sm" data-click="qp.toggle" data-v={q.id}>{q.active ? 'Deactivate' : 'Activate'}</button>}</>}</td>
    </tr>
  }
  // "Handled by" as pills: roles in blue, people in grey, with who's on it today.
  function handlerPills(q?: any) {
    if (!Q().restricted(q)) return <span className="muted small">Everyone on shift</span>
    const today = Q().scheduledToday().filter((p) => Q().canHandle(q, p))
    return <div className="hb-cell"><div className="row tight" style={{ flexWrap: 'wrap', gap: '4px' }}>
      {(q.handlers || []).map((d) => <span key={d} className="pill accent xs">{icon('shield', 11)}{S.dutyLabel(d)}</span>)}
      {(q.people || []).map((x) => <span key={x} className="pill xs">{icon('user', 11)}{Q().nameOf(x)}</span>)}</div>
      <span className={cls('small', today.length ? 'muted' : Q().waitingFor(q).length ? 'warn-ink' : 'crit-ink')}>{today.length ? `Today: ${today.map((p) => p.person.name.split(' ')[0]).join(', ')}` : Q().waitingFor(q).length ? `Today: ${Q().waitingFor(q).map((p) => p.person.name.split(' ')[0]).join(', ')} (not signed in yet)` : 'Nobody on shift today: shared out'}</span></div>
  }
  // The picker under the row being edited: toggle roles and people.
  function handlerPicker(q?: any) {
    const roles = q.handlers || []; const people = q.people || []
    const roster = qm.roster.filter((p) => p.active !== false)
    return <div className="hb-pick">
      <div className="hb-pick-h"><b>Handled by</b><span className="muted small">{Q().restricted(q) ? `Only ${Q().handlersLabel(q)} get${roles.length + people.length === 1 && people.length === 1 ? 's' : ''} this queue's tickets.` : 'Nothing picked: everyone scheduled shares this queue.'}</span>
        {Q().restricted(q) && <button className="link-btn small" data-click="qp.hbClear">Clear</button>}</div>
      <div className="hb-group"><span className="hb-lbl">Roles</span>{S.DUTIES.map((d) => <button key={d.id} type="button" className={cls('chip-tog', roles.includes(d.id) && 'on')} aria-pressed={roles.includes(d.id)} data-click="qp.hbRole" data-v={d.id} title={d.desc}>{roles.includes(d.id) ? icon('check', 12) : icon('plus', 12)}{d.label}</button>)}</div>
      <div className="hb-group"><span className="hb-lbl">People</span>{roster.map((p) => <button key={p.soeid} type="button" className={cls('chip-tog', people.includes(p.soeid) && 'on')} aria-pressed={people.includes(p.soeid)} data-click="qp.hbPerson" data-v={p.soeid}>{people.includes(p.soeid) ? icon('check', 12) : icon('plus', 12)}{p.name}</button>)}</div>
    </div>
  }
  const typePill = (q?: any) => (q.kind === 'inc' ? <span className="pill">Standard INC</span> : q.kind === 'eers' ? <span className="pill sky">EERS</span> : <span className="pill warn">3-Strike</span>)
  function editRow(q?: any) {
    const u = ui()
    const list = Q().view().queues
    const i = list.findIndex((x) => x.id === q.id)
    const all = i < 0 ? [...list, q] : list.map((x, j) => (j === i ? q : x))
    const err = u.tried ? S.queueErr(q, all, i < 0 ? all.length - 1 : i) : null
    const strike = q.kind === 'strike'
    const inp = (k?: any, extra?: any, c: any = '') => <Input className={cls('in sm', c)} value={q[k]} data-input="qp.f" data-keydown="qp.key" data-k={k} {...P(extra)} />
    const stops = strike && TIME_RE.test(q.end || '') && q.cutoff !== '' && !isNaN(Number(q.cutoff)) ? Q().strikeCutoff(q) : '—'
    return <><tr key={`${V(q.id)}-edit`} data-key={`${V(q.id)}-edit`} className="qp-editing">
      <td><div className="stack" style={{ gap: "6px" }}>
        {inp('name', attrs({ maxlength: 60, placeholder: 'Queue name', 'aria-label': 'Queue name', 'data-autofocus': 'select' }))}
        {q.kind === 'eers' ? inp('keywords', attrs({ maxlength: 300, placeholder: 'Keywords, comma-separated, e.g. EERS, #EERS', 'aria-label': 'Keywords' }))
          : inp('view', attrs({ maxlength: 120, placeholder: strike ? 'ServiceNow view, e.g. NAM - 3 Strike (2 Hours)' : "ServiceNow view: the team's incident list", 'aria-label': 'ServiceNow view' }))}</div></td>
      <td className="nowrap">{typePill(q)}</td>
      <td>{handlerPills(q)}</td>
      <td>{strike ? inp('start', attrs({ type: 'time', 'aria-label': 'Window opens' })) : <span className="muted mono">All day</span>}</td>
      <td>{strike ? inp('end', attrs({ type: 'time', 'aria-label': 'Window closes' })) : ''}</td>
      <td className="r">{strike ? inp('cutoff', attrs({ type: 'number', min: 0, step: 5, 'aria-label': 'Cutoff, minutes before the window closes' }), 'qp-num') : <span className="muted">—</span>}</td>
      <td className="mono">{strike ? stops : <span className="muted">—</span>}</td>
      <td>{q.kind !== 'inc' ? <Select className="in sm" data-change="qp.active" aria-label="Status"><option value="on" {...P(attrs({ selected: q.active }))}>Active</option><option value="off" {...P(attrs({ selected: !q.active }))}>Inactive</option></Select> : <span className="pill good">Active</span>}</td>
      <td className="r"><div className="qp-acts"><button className="btn primary sm" data-click="qp.save">{icon('check', 13)}{i < 0 ? 'Add' : 'Save'}</button><button className="btn ghost sm" data-click="qp.close">Cancel</button></div></td>
    </tr>
    <tr key={`${V(q.id)}-hb`} data-key={`${V(q.id)}-hb`} className="qp-editing qp-hb-row"><td colSpan={9}>{handlerPicker(q)}</td></tr>
    {err && <tr key={`${V(q.id)}-err`} data-key={`${V(q.id)}-err`} className="qp-err-row"><td colSpan={9}><span className="small crit-ink" role="alert">{icon('alert', 13)} {err}</span></td></tr>}</>
  }

  S.queuesPage = { panel, diff, changes }
  S.on({
    'qp.kindF': (el?: any) => S.set(ui(), { kindF: el.value }),
    'qp.add': () => ui().edit ? null : S.set(ui(), { tried: false, edit: { id: `strike-${S.uid('q').slice(-6).toLowerCase().replace(/[^a-z0-9]/g, '')}`, kind: 'strike', name: '', view: '', start: '', end: '', cutoff: 30, active: true, handlers: [], people: [] } }),
    'qp.edit': (el?: any) => { const q = Q().view().queues.find((x) => x.id === el.dataset.v); if (q) S.set(ui(), { tried: false, edit: { ...q } }) },
    'qp.close': () => S.set(ui(), { edit: null, tried: false }),
    'qp.f': (el?: any) => { const u = ui(); S.set(u, { edit: { ...u.edit, [el.dataset.k]: el.value } }) },
    'qp.hbRole': (el?: any) => { const u = ui(); const h = u.edit.handlers || []; const id = el.dataset.v; S.set(u, { edit: { ...u.edit, handlers: h.includes(id) ? h.filter((x) => x !== id) : [...h, id] } }) },
    'qp.hbPerson': (el?: any) => { const u = ui(); const h = u.edit.people || []; const id = el.dataset.v; S.set(u, { edit: { ...u.edit, people: h.includes(id) ? h.filter((x) => x !== id) : [...h, id] } }) },
    'qp.hbClear': () => { const u = ui(); S.set(u, { edit: { ...u.edit, handlers: [], people: [] } }) },
    'qp.active': (el?: any) => { const u = ui(); S.set(u, { edit: { ...u.edit, active: el.value === 'on' } }) },
    'qp.key': (el?: any, ev?: any) => { if (ev.key === 'Enter') { ev.preventDefault(); (document.querySelector('[data-click="qp.save"]') as any).click() } else if (ev.key === 'Escape') { ev.preventDefault(); S.set(ui(), { edit: null, tried: false }) } },
    'qp.save': async () => {
      const u = ui()
      const list = Q().view().queues.map((x) => ({ ...x }))
      const q = { ...u.edit, name: String(u.edit.name || '').trim(), view: String(u.edit.view || '').trim(), cutoff: u.edit.cutoff === '' ? '' : Number(u.edit.cutoff) }
      const i = list.findIndex((x) => x.id === q.id)
      const next = i < 0 ? [...list, q] : list.map((x, j) => (j === i ? q : x))
      if (S.queueErr(q, next, i < 0 ? next.length - 1 : i)) { S.set(u, { tried: true }); return }
      if (i >= 0 && !diff(list, next).length) { S.set(u, { edit: null }); return }
      if (await saveList(next, i < 0 ? `${q.name} added.` : `${q.name} saved.`)) S.set(u, { edit: null, tried: false })
    },
    'qp.toggle': async (el?: any) => {
      const list = Q().view().queues.map((x) => ({ ...x }))
      const q = list.find((x) => x.id === el.dataset.v)
      if (!q || q.kind === 'inc') return
      q.active = !q.active
      await saveList(list, `${q.name} ${q.active ? 'activated' : 'deactivated'}.`)
    },
  })
})()
