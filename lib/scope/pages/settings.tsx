// Ported from Scope Lite (js/pages/settings.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, style, icon, DAY, LEAVE_REQUESTS, SHIFT_CODES, fmtDate, initials, seedActivity, weekStart } = S

  const KINDS = [
    ['onsite', 'Worked onsite', 'var(--s7)'],
    ['wfh', 'Worked from home', 'color-mix(in srgb, var(--s7) 45%, var(--card))'],
    ['late', 'Late shift', 'var(--pink)'],
    ['weekend', 'Weekend duty', 'var(--s3)'],
    ['leave', 'Personal leave', 'var(--s4)'],
    ['sick', 'Sick leave', 'var(--s8)'],
    ['holiday', 'Holiday', 'var(--s1)'],
    ['none', 'Rest day', 'var(--heat-0)'],
  ]

  const kindLabel = (k?: any) => KINDS.find((x) => x[0] === k)[1]
  // Hover text for a heatmap day. Worked days also say which shift it was.
  function describe(c?: any) {
    const sh = c.shift && SHIFT_CODES[c.shift]
    const shift = sh && `${sh.label === 'Weekend duty' ? 'Weekend duty' : sh.label + ' shift'} (${sh.time})`
    if (c.kind === 'onsite' || c.kind === 'wfh') return `${kindLabel(c.kind)} · ${shift}`
    if (c.kind === 'late' || c.kind === 'weekend') return `${shift} · ${c.loc === 'WFH' ? 'from home' : 'onsite'}`
    return kindLabel(c.kind)
  }

  // seedActivity is deterministic per person; keep one copy per user (the useMemo).
  const activityCache: any = {}
  const activityOf = (me?: any) => activityCache[me.id] || (activityCache[me.id] = seedActivity(me))

  const ui = () => {
    const me = S.currentUser(S.state)
    return S.ui('p:settings', () => ({
      fields: [['Timezone', 'Asia/Manila (UTC+8)'], ['Phone', '+63 917 555 0142'], ['Desk', 'Tower 2 · 14F · D-21']],
      nf: { k: '', v: '' },
      profile: { email: `${me.name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@corp.example`, manager: me.role === 'Manager' ? 'Service Ops Manager' : (S.ANALYSTS.find((a) => a.role === 'Manager') || { name: 'Team lead' }).name },
      hover: null,
      reqs: LEAVE_REQUESTS,
      newLeave: { type: 'Personal leave', from: '', days: 1 },
    }))
  }

  S.pages.settings = function Settings() {
    const state = S.state
    const me = S.currentUser(state)
    const activity = activityOf(me)
    const { fields, nf, profile, hover, reqs, newLeave } = ui()

    const counts = Object.fromEntries(KINDS.map(([k]) => [k, activity.filter((d) => d.kind === k).length]))
    // Pad so the first column starts on Sunday, like a contribution graph.
    const pad = new Date(activity[0].ts).getDay()
    const cells = [...Array(pad).fill(null), ...activity]
    const months: any = []
    cells.forEach((c, i) => {
      if (!c) return
      const d = new Date(c.ts)
      if (d.getDate() === 1) months.push({ col: Math.floor(i / 7), label: d.toLocaleDateString([], { month: 'short' }) })
    })
    // Heatmap squares scale with the card: fit all week columns into the width
    // (measured by the core's data-w observer).
    const heatW = S.width('settings-heat', 0)
    const cols = Math.ceil(cells.length / 7)
    const avail = heatW - 28 - 4
    const gap = avail / cols >= 18 ? 4 : 3
    const cell = heatW ? Math.max(8, Math.min(28, Math.floor((avail + gap) / cols) - gap)) : 12
    const weekIdx = Math.floor((state.now - weekStart(state.now)) / DAY)
    const myWeek = state.schedule.days.slice(0, 7).map((d, i) => [d, state.schedule.sched[me.id]?.[i]])

    return <section className="grid g-1-2">
        <div className="stack lg" style={{ alignSelf: "start" }}>
        <div className="card">
          <div className="card-b stack lg" style={{ paddingTop: "18px" }}>
            <div className="row" style={{ flexWrap: "nowrap", gap: "14px" }}>
              <span className="avatar lg">{initials(me.name)}</span>
              <div className="stack" style={{ gap: "2px" }}>
                <h2 style={{ font: "600 20px/1.2 var(--f-cond)" }}>{me.name}</h2>
                <span className="mono ink2">{me.soeid}</span>
                <span className={`pill ${V(me.role === 'Manager' ? 'accent' : 'plain')}`} style={{ alignSelf: "flex-start" }}>{me.role}</span>
              </div>
            </div>
            <div className="stack">
              {[['Assignment group', me.group], ['Default shift', `${me.shift} · ${SHIFT_CODES[me.shift[0]]?.time || ''}`], ['Base location', me.location], ['Skills', me.skills.join(', ')]].map(([k, v], _i) => <div key={_i} className="list-row small"><span className="muted" style={{ width: "120px" }}>{k}</span><b>{v}</b></div>)}
            </div>
            <label className="field"><span>Work email</span><Input id="pf-email" className="in" value={profile.email} data-input="settings.profile" data-f="email" /></label>
            <label className="field"><span>Reports to</span><Input id="pf-mgr" className="in" value={profile.manager} data-input="settings.profile" data-f="manager" /></label>
            <div className="stack">
              <span className="section-title">More details</span>
              {fields.map(([k, v], i) => <div key={i} className="row" style={{ flexWrap: "nowrap" }}>
                  <span className="small muted" style={{ width: "90px", flex: "none" }}>{k}</span>
                  <Input className="in" style={{ flex: "1" }} value={v} aria-label={k} data-input="settings.field" data-i={i} />
                  <button className="btn ghost sm" aria-label={`Remove ${V(k)}`} data-click="settings.fieldRemove" data-i={i}>{icon('x', 13)}</button>
                </div>)}
              <form className="row" style={{ flexWrap: "nowrap" }} data-submit="settings.fieldAdd">
                <Input id="pf-newk" className="in" style={{ width: "110px" }} placeholder="Field" value={nf.k} data-input="settings.nf" data-f="k" />
                <Input id="pf-newv" className="in" style={{ flex: "1", minWidth: "0" }} placeholder="Value" value={nf.v} data-input="settings.nf" data-f="v" />
                <button className="btn sm" type="submit">{icon('plus', 14)}Add</button>
              </form>
            </div>
            <button className="btn primary" style={{ alignSelf: "flex-start" }} data-click="settings.save">Save profile</button>
          </div>
        </div>

          <div className="card">
            <div className="card-h"><h3>Role-based access</h3><span className="spacer" /><span className="pill accent">You: {me.role}</span></div>
            <div className="card-b stack lg">
              {Object.entries<any>(S.ACCESS).map(([r, list], _i) => {
                const mine = r === me.role
                return <div key={_i} className="stack" style={sx(`gap:6px;opacity:${V(mine ? 1 : 0.55)}`)}>
                  <div className="row"><span className={cls('pill', mine && 'accent')}>{r}</span>{mine && <span className="small muted">your access</span>}</div>
                  <ul style={{ margin: "0", paddingLeft: "18px" }} className="small ink2 stack">{list.map((x, _i) => <li key={_i}>{x}</li>)}</ul>
                </div>
              })}
              <span className="small muted">Access is assigned by your manager in Team Management.</span>
            </div>
          </div>
        </div>

        <div className="stack lg">
          <div className="card">
            <div className="card-h"><h3>Your year at a glance</h3><span className="muted small">{activity.length} days · attendance, shifts and leave</span></div>
            <div className="card-b stack lg">
              <div className="tbl-wrap" data-w="settings-heat" style={{ paddingBottom: "4px" }}>
                <div className="heat-wrap" style={sx(`--cell:${V(cell)}px;--gap:${V(gap)}px`)}>
                  <span />
                  <div style={{ position: "relative", height: "14px" }}>
                    {months.map((m, _i) => <span key={_i} className="small muted" style={sx(`position:absolute;left:${V(m.col * (cell + gap))}px;font-size:11px`)}>{m.label}</span>)}
                  </div>
                  <div className="heat-days muted">
                    {['', 'Mon', '', 'Wed', '', 'Fri', ''].map((d, _i) => <span key={_i}>{d}</span>)}
                  </div>
                  <div className="heat" data-mouseleave="settings.hoverOut">
                    {cells.map((c, i) => c ? <i key={i} data-k={c.kind} className={i === cells.length - 1 ? 'today' : ''} data-mousemove="settings.hover" data-i={i} title={`${V(fmtDate(c.ts))}: ${V(describe(c))}`} /> : <i key={i} style={{ visibility: "hidden" }} />)}
                  </div>
                </div>
              </div>
              <div className="small ink2" style={{ minHeight: "20px" }}>{hover ? <><b>{new Date(hover.ts).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</b> · {describe(hover)}</> : 'Hover a square to see the day.'}</div>
              <div className="legend">
                {KINDS.map(([k, l, c], _i) => <span key={_i}><i style={sx(`background:${V(c)}`)} />{l} <b className="num">{counts[k]}</b></span>)}
              </div>
            </div>
          </div>

          <section className="grid g-kpi">
            {S.kpi({ label: 'Personal leave left', icon: 'cal', value: 15 - counts.leave > 0 ? 15 - Math.min(15, counts.leave) : 0, unit: '/ 15 days' })}
            {S.kpi({ label: 'Sick leave left', icon: 'user', tone: 'azure', value: Math.max(0, 10 - counts.sick), unit: '/ 10 days' })}
            {S.kpi({ label: 'Attendance rate', icon: 'check', tone: 'ice', value: `${Math.round(((counts.onsite + counts.wfh + counts.late) / Math.max(1, counts.onsite + counts.wfh + counts.late + counts.sick)) * 100)}%`, foot: 'Worked days vs. unplanned absence' })}
          </section>

          <div className="card">
            <div className="card-h"><h3>This week's shifts</h3></div>
            <div className="card-b">
              <div className="grid" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: "6px" }}>
                {myWeek.map(([d, c], i) => <div key={i} className="stack" style={{ gap: "4px", alignItems: "center" }}>
                    <span className="small" style={sx(`${V(style({ fontWeight: i === weekIdx ? 700 : 400, color: i === weekIdx ? 'var(--accent)' : 'var(--muted)' }))}`)}>{new Date(d).toLocaleDateString([], { weekday: 'short' })}</span>
                    <div className={`cell ${V(c)}`} title={SHIFT_CODES[c]?.label}>{c}</div>
                  </div>)}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-h"><h3>Leave requests</h3></div>
            <div className="card-b stack lg">
              <form className="row" data-submit="settings.leave">
                <Select id="lv-type" className="in" data-change="settings.newLeave" data-f="type">{['Personal leave', 'Sick leave'].map((t, _i) => <option key={_i} {...P(S.attrs({ selected: newLeave.type === t }))}>{t}</option>)}</Select>
                <Input id="lv-from" type="date" className="in" value={newLeave.from} data-input="settings.newLeave" data-f="from" aria-label="Start date" />
                <Input id="lv-days" type="number" min="1" max="15" className="in" style={{ width: "72px" }} value={newLeave.days} data-input="settings.newLeave" data-f="days" aria-label="Days" />
                <button className="btn primary sm" type="submit">Request leave</button>
              </form>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr><th>ID</th><th>Type</th><th>Dates</th><th className="r">Days</th><th>Approver</th><th>Status</th></tr></thead>
                  <tbody>{reqs.map((r, _i) => <tr key={r.id} data-key={r.id}>
                      <td className="mono">{r.id}</td><td>{r.type}</td><td className="nowrap">{fmtDate(r.from)}{r.days > 1 && ` – ${fmtDate(r.to)}`}</td><td className="r">{r.days}</td><td className="small">{r.approver}</td>
                      <td><span className={`pill ${V(r.status === 'Approved' ? 'good' : r.status === 'Rejected' ? 'crit' : 'warn')}`} {...P(S.attrs({ title: r.note }))}>{r.status}</span></td>
                    </tr>)}</tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>
  }

  // ---------- Handlers ----------
  // Text inputs only store their value; nothing else on screen depends on them
  // (the "new field" inputs re-render so they can be cleared after Add).
  S.on({
    'settings.profile': (el?: any) => { const u = ui(); u.profile = { ...u.profile, [el.dataset.f]: el.value } },
    'settings.field': (el?: any) => {
      const u = ui(); const i = Number(el.dataset.i)
      u.fields = u.fields.map((f, j) => (j === i ? [f[0], el.value] : f))
    },
    'settings.fieldRemove': (el?: any) => { const u = ui(); const i = Number(el.dataset.i); S.set(u, { fields: u.fields.filter((_, j) => j !== i) }) },
    'settings.nf': (el?: any) => { const u = ui(); S.set(u, { nf: { ...u.nf, [el.dataset.f]: el.value } }) },
    'settings.fieldAdd': () => {
      const u = ui()
      if (u.nf.k.trim()) S.set(u, { fields: [...u.fields, [u.nf.k.trim(), u.nf.v]], nf: { k: '', v: '' } })
    },
    'settings.save': () => S.dispatch({ type: 'toast', text: 'Profile saved' }),
    'settings.hover': (el?: any) => {
      const u = ui()
      const me = S.currentUser(S.state)
      const activity = activityOf(me)
      const pad = new Date(activity[0].ts).getDay()
      const c = activity[Number(el.dataset.i) - pad]
      if (c && u.hover !== c) S.set(u, { hover: c })
    },
    'settings.hoverOut': () => { const u = ui(); if (u.hover) S.set(u, { hover: null }) },
    'settings.newLeave': (el?: any) => { const u = ui(); u.newLeave = { ...u.newLeave, [el.dataset.f]: el.value } },
    'settings.leave': () => {
      const u = ui()
      const me = S.currentUser(S.state)
      const { newLeave, reqs } = u
      if (!newLeave.from) return
      const from = new Date(newLeave.from + 'T09:00').getTime()
      S.set(u, { reqs: [{ id: `LV-${2300 + reqs.length}`, type: newLeave.type, from, to: from + (newLeave.days - 1) * DAY, days: Number(newLeave.days), status: 'Pending', approver: me.role === 'Manager' ? 'Service Ops Manager' : (S.ANALYSTS.find((a) => a.role === 'Manager') || { name: 'Team lead' }).name }, ...reqs] })
      S.dispatch({ type: 'toast', text: 'Leave request sent for approval' })
    },
  })
})()
