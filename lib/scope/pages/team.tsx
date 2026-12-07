// Ported from Scope Lite (js/pages/team.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, style, attrs, icon, seg, DAY, NOW, SHIFT_CODES, TEAM_VAULT_SUMMARY, byId, fmtDate, fmtDay, initials, locationOn, weekStart } = S

  // Each tab's state lives under its own "p:team:" key. Switching tabs drops it,
  // like the React tab components unmounting (the calendar's "p:cal" too).
  S.pages.team = function Team(route?: any) {
    const state = S.state
    const u = S.ui('p:team', () => ({ tab: route.tab || 'roster' }))
    const live = !!(S.schedule && S.schedule.real() && S.qm.me()) // real roster, rota and schedule
    // The Proci rota now lives inside Schedule & coverage (old links to 'rota' land there).
    const tab = live && u.tab === 'vault' ? 'roster' : u.tab === 'rota' ? 'schedule' : u.tab === 'attendance' ? 'roster' : u.tab
    const expiring = state.vault.filter((v) => v.expiresAt != null && v.expiresAt - state.now <= v.reminderDays * DAY).length
    return <>{S.tabs([
        { id: 'roster', label: 'Team Roster', icon: 'team', count: live ? S.qm.roster.filter((p) => p.active !== false).length : state.analysts.length },
        { id: 'schedule', label: 'Schedule & coverage', icon: 'cal' },
        // Hidden on real data: Scope doesn't store secrets (vault decision D7).
        ...(live ? [] : [{ id: 'vault', label: 'Password vault', icon: 'key', count: expiring || undefined }]),
        ...(live ? [{ id: 'queues', label: 'Queues', icon: 'list', count: S.queue.view().queues.filter((q) => q.active).length }] : []),
        { id: 'settings', label: 'Team settings', icon: 'gear' },
      ], tab, 'team.tab')}
      {tab === 'roster' && (live ? S.schedule.rosterPanel() : roster())}
      {tab === 'schedule' && (S.schedule.real() ? S.schedule.schedulePanel() : schedule(route))}
      {tab === 'vault' && !live && vault()}
      {tab === 'queues' && live && S.queuesPage.panel()}
      {tab === 'settings' && S.queue.settingsPanel()}</>
  }

  const ACCESS = {
    Manager: ['Everything analysts have', 'Whole-queue view', 'Rebalance & set analyst status', 'Approve automated fixes', 'Edit schedule, approve leave', 'Team vault compliance (counts only)', 'Coaching scorecards', 'Suggestions board & prototype controls'],
    Analyst: ['Own work queue + team queue (read)', 'Resolve & document tickets', 'Request automated fixes', 'Own schedule & leave requests', 'Own password vault', 'Send suggestions'],
  }

  // ---------- Roster ----------
  const rosterUi = () => S.ui('p:team:roster', () => ({ adding: false, m: { name: '', soeid: '', role: 'Analyst', group: 'Service Desk L2', shift: 'Early', location: 'WFH', status: 'offline', skills: [] } }))
  const opt = (v?: any, cur?: any, label: any = v) => <option {...P(attrs({ value: v, selected: String(cur) === String(v) }))}>{label}</option>

  function roster() {
    const state = S.state
    const lead = state.role === 'lead'
    const { adding, m } = rosterUi()
    return <><section>
        <div className="card">
          <div className="card-h"><h3>Team roster</h3><span className="spacer" />{lead && <button className="btn primary sm" data-click="team.addOpen">{icon('plus', 14)}Add member</button>}</div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Name</th><th>SOEID</th><th>Access role</th><th>Assignment group</th><th>Default shift</th><th>Base location</th><th>Today</th><th>Skills</th></tr></thead>
              <tbody>
                {state.analysts.map((a, _i) => <tr key={a.id} data-key={a.id}>
                    <td className="nowrap"><span className="row tight"><span className="avatar sm">{initials(a.name)}</span><b>{a.name}</b></span></td>
                    <td className="mono">{a.soeid}</td>
                    <td><span className={`pill ${V(a.role === 'Manager' ? 'accent' : 'plain')}`}>{a.role}</span></td>
                    <td className="nowrap">{a.group}</td>
                    <td>{a.shift}</td>
                    <td>{a.location}</td>
                    <td><span className={`pill ${V(a.status === 'online' ? 'good' : a.status === 'leave' ? 'warn' : 'plain')}`}>{a.status === 'leave' ? 'On leave' : a.status === 'online' ? 'Online' : 'Off shift'}</span></td>
                    <td className="small ink2">{a.skills.join(', ')}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      {adding && S.modal({
        title: 'Add team member',
        onClose: 'team.addClose',
        footer: <><button className="btn" data-click="team.addClose">Cancel</button>
          <button className="btn primary" {...P(attrs({ disabled: !m.name.trim() || !/^[A-Z]{2}\d{5}$/.test(m.soeid) }))} data-click="team.addSave">Add member</button></>,
        body: <div className="form-grid">
          <label className="field"><span>Full name</span><Input id="nm-name" className="in" value={m.name} data-input="team.m" data-f="name" /></label>
          <label className="field"><span>SOEID <span className="hint">2 letters + 5 digits</span></span><Input id="nm-soeid" className="in mono" value={m.soeid} data-input="team.m" data-f="soeid" placeholder="AB12345" /></label>
          <label className="field"><span>Access role</span><Select id="nm-role" className="in" data-change="team.m" data-f="role">{K(['Analyst', 'Manager'].map((g) => opt(g, m.role)))}</Select></label>
          <label className="field"><span>Assignment group</span><Select id="nm-group" className="in" data-change="team.m" data-f="group">{K(['Service Desk L2', 'Apps Support', 'Infra Ops'].map((g) => opt(g, m.group)))}</Select></label>
          <label className="field"><span>Default shift</span><Select id="nm-shift" className="in" data-change="team.m" data-f="shift">{K(['Early', 'Mid', 'Late'].map((g) => opt(g, m.shift)))}</Select></label>
          <label className="field"><span>Base location</span><Select id="nm-loc" className="in" data-change="team.m" data-f="location">{K(['WFH', 'Onsite'].map((g) => opt(g, m.location)))}</Select></label>
        </div>,
      })}</>
  }

  // ---------- Schedule ----------
  const schedUi = () => S.ui('p:team:sched', () => ({
    leaves: [
      { id: 'LV-2291', who: 'a9', type: 'Personal leave', from: NOW + 19 * DAY, days: 3, status: 'Pending' },
      { id: 'LV-2302', who: 'a4', type: 'Personal leave', from: NOW + 9 * DAY, days: 1, status: 'Pending' },
      { id: 'LV-2288', who: 'a10', type: 'Sick leave', from: NOW - 1 * DAY, days: 2, status: 'Approved' },
    ],
  }))

  function schedule(route?: any) {
    const state = S.state
    const lead = state.role === 'lead'
    const { leaves } = schedUi()
    const people = state.analysts
    return <>{S.shiftCalendar(route)}
      <section className="grid g-2">
        <div className="card">
          <div className="card-h"><h3>Leave requests</h3></div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>ID</th><th>Analyst</th><th>Type</th><th>From</th><th className="r">Days</th><th>Status</th></tr></thead>
              <tbody>
                {leaves.map((l, _i) => <tr key={l.id} data-key={l.id}>
                    <td className="mono">{l.id}</td><td className="nowrap">{byId[l.who].name}</td><td>{l.type}</td><td className="nowrap">{fmtDate(l.from)}</td><td className="r">{l.days}</td>
                    <td className="nowrap">{l.status === 'Pending' && lead ? <span className="row tight">
                        <button className="btn primary sm" data-click="team.leave" data-v={l.id} data-status="Approved">Approve</button>
                        <button className="btn sm" data-click="team.leave" data-v={l.id} data-status="Rejected">Reject</button>
                      </span> : <span className={`pill ${V(l.status === 'Approved' ? 'good' : l.status === 'Rejected' ? 'crit' : 'warn')}`}>{l.status}</span>}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Holidays & weekend rota</h3></div>
          <div className="card-b stack">
            {[
              [state.schedule.days[11], 'Public holiday', `Skeleton crew: ${people.slice(0, 3).map((a) => a.name.split(' ')[0]).join(', ')}`],
              [state.schedule.days[5], 'Weekend duty', people.filter((a) => state.schedule.sched[a.id]?.[5] === 'W').map((a) => a.name).join(', ') || 'Nobody assigned'],
              [state.schedule.days[6], 'Weekend duty', people.filter((a) => state.schedule.sched[a.id]?.[6] === 'W').map((a) => a.name).join(', ') || 'Nobody assigned'],
              [state.schedule.days[12], 'Weekend duty', people.filter((a) => state.schedule.sched[a.id]?.[12] === 'W').map((a) => a.name).join(', ') || 'Nobody assigned'],
            ].map(([d, t, who], _i) => <div key={_i} className="list-row small"><b style={{ width: "70px" }}>{fmtDay(d)}</b><span className={`pill ${V(t === 'Public holiday' ? 'warn' : 'plain')}`}>{t}</span><span className="ink2">{who}</span></div>)}
          </div>
        </div>
      </section></>
  }

  // ---------- Attendance ----------
  function attendance() {
    const state = S.state
    const todayIdx = Math.floor((state.now - weekStart(state.now)) / DAY)
    const rows = state.analysts.map((a, i) => {
      const code = state.schedule.sched[a.id]?.[todayIdx] || 'OFF'
      const shift = SHIFT_CODES[code]
      let status = 'Not yet due', tone = 'plain', inAt = '—'
      if (shift.kind === 'leave') { status = shift.label; tone = 'warn' }
      else if (shift.kind !== 'shift') { status = shift.label }
      else if (a.status === 'online') {
        const late = [3, 6].includes(i) ? 12 + i : 0
        const [h, mm] = shift.time.split('–')[0].split(':').map(Number)
        const d = new Date(state.now); d.setHours(h, mm + late - (late ? 0 : 4), 0, 0)
        inAt = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        status = late ? `Late ${late}m` : 'On time'; tone = late ? 'warn' : 'good'
      }
      return { a, code, shift, status, tone, inAt, loc: shift.kind === 'shift' ? locationOn(a, todayIdx) : '—' }
    })
    const month = state.analysts.map((a, i) => ({ a, onTime: 0.86 + ((i * 7) % 12) / 100, lates: (i * 3) % 5, absences: i % 4 === 3 ? 1 : 0, leave: (i * 2) % 4 }))
    return <><section className="grid g-kpi">
        {S.kpi({ label: 'Clocked in today', icon: 'clock', value: rows.filter((r) => r.inAt !== '—').length, unit: `/ ${rows.filter((r) => r.shift.kind === 'shift').length} scheduled` })}
        {S.kpi({ label: 'Late arrivals', icon: 'alert', value: rows.filter((r) => r.status.startsWith('Late')).length, state: 'warn' })}
        {S.kpi({ label: 'On leave', icon: 'cal', tone: 'azure', value: rows.filter((r) => r.shift.kind === 'leave').length })}
        {S.kpi({ label: 'Team on-time rate (30d)', icon: 'check', tone: 'navy', value: `${Math.round(month.reduce((s, m) => s + m.onTime, 0) / month.length * 100)}%` })}
      </section>
      <section className="grid g-2">
        <div className="card">
          <div className="card-h"><h3>Today</h3></div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Analyst</th><th>Shift</th><th>Clock-in</th><th>Location</th><th>Status</th></tr></thead>
              <tbody>{rows.map((r, _i) => <tr key={r.a.id} data-key={r.a.id}><td className="nowrap">{r.a.name}</td><td className="nowrap">{r.shift.label}<span className="muted small"> {r.shift.time}</span></td><td className="mono">{r.inAt}</td><td>{r.loc}</td><td><span className={`pill ${V(r.tone)}`}>{r.status}</span></td></tr>)}</tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <div className="card-h"><h3>Last 30 days</h3></div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Analyst</th><th className="r">On time</th><th className="r">Lates</th><th className="r">Absences</th><th className="r">Leave days</th></tr></thead>
              <tbody>{month.map((m, _i) => <tr key={m.a.id} data-key={m.a.id}><td className="nowrap">{m.a.name}</td><td className="r">{Math.round(m.onTime * 100)}%</td><td className="r">{m.lates}</td><td className="r" style={sx(`${V(style({ color: m.absences ? 'var(--crit)' : undefined }))}`)}>{m.absences}</td><td className="r">{m.leave}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      </section></>
  }

  // ---------- Password vault ----------
  const POLICY_DAYS = 90
  const genPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*?'
    const a = new Uint32Array(18); crypto.getRandomValues(a)
    return Array.from(a, (x) => chars[x % chars.length]).join('')
  }
  const strengthOf = (p?: any) => {
    let s = 0
    if (p.length >= 12) s++
    if (p.length >= 16) s++
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++
    if (/\d/.test(p)) s++
    if (/[^A-Za-z0-9]/.test(p)) s++
    return s >= 5 ? 'Strong' : s >= 3 ? 'Fair' : 'Weak'
  }
  const vaultStatus = (v?: any, now?: any) => {
    if (v.expiresAt == null) return { label: 'No expiry set', tone: 'plain', days: null }
    const days = Math.ceil((v.expiresAt - now) / DAY)
    if (days <= 0) return { label: 'Expired', tone: 'crit', days }
    if (days <= v.reminderDays) return { label: `Expires in ${days}d`, tone: 'warn', days }
    return { label: 'Healthy', tone: 'good', days }
  }

  const FLOW = [
    ['plus', 'Add', 'App, username, password'],
    ['cal', 'Set expiry', '30 / 60 / 90 days or a date'],
    ['bell', 'Get reminded', 'Bell + banner at your lead time'],
    ['refresh', 'Rotate', 'Generate, update the app, confirm'],
    ['check', 'Age resets', 'New expiry, audit entry'],
  ]

  // edit: the item being edited (the original), with its form copy in "f".
  // rotate: the item being rotated, with its form in "r".
  const vaultUi = () => S.ui('p:team:vault', { edit: null, f: null, show: false, rotate: null, r: null, unlocked: false, unlock: false, shown: {}, del: null })
  const openRotate = (v?: any) => S.set(vaultUi(), { rotate: v, r: { secret: genPassword(), cycle: 90, done: false } })
  const openEdit = (item?: any) => S.set(vaultUi(), { edit: item, f: { ...item }, show: false })

  function vault() {
    const state = S.state
    const me = S.currentUser(state)
    const lead = state.role === 'lead'
    const u = vaultUi()
    const { edit, rotate, unlocked, unlock, shown, del } = u
    const items = state.vault.map((v) => ({ v, s: vaultStatus(v, state.now), age: Math.floor((state.now - v.changedAt) / DAY) }))
      .sort((a, b) => (a.s.days ?? 999) - (b.s.days ?? 999))
    const due = items.filter((i) => i.s.tone === 'crit' || i.s.tone === 'warn')
    return <><section className="card">
        <div className="card-h"><h3>How the vault works</h3><span className="muted small">Each analyst sees only their own credentials for third-party apps.</span></div>
        <div className="card-b">
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "8px" }}>
            {FLOW.map(([ic, t, s], i) => <div key={i} className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                <span className="qa-ic">{icon(ic, 16)}</span>
                <div className="stack" style={{ gap: "0" }}><b className="small">{i + 1}. {t}</b><span className="small muted">{s}</span></div>
              </div>)}
          </div>
        </div>
      </section>

      {due.length > 0 && <div className={`callout ${V(due.some((d) => d.s.tone === 'crit') ? 'crit' : 'warn')}`} style={{ alignItems: "center", flexWrap: "wrap" }}>
          {icon('key')}
          <span style={{ flex: "1", minWidth: "200px" }}><b>{due.length} password{due.length > 1 ? 's' : ''} need{due.length > 1 ? '' : 's'} rotating:</b> {due.map((d) => `${d.v.app} (${d.s.label.toLowerCase()})`).join(', ')}</span>
          <button className="btn sm" data-click="vault.rotate" data-v={due[0].v.id}>Rotate {due[0].v.app}</button>
        </div>}

      <section className="card">
        <div className="card-h">
          <h3>My credentials</h3><span className="muted small">{me.name} · {me.soeid}</span>
          <span className="spacer" />
          {unlocked ? <span className="pill good">{icon('lock', 11)}Unlocked for this session</span> : <button className="btn sm" data-click="vault.unlockOpen">{icon('lock', 14)}Unlock to reveal</button>}
          <button className="btn primary sm" data-click="vault.add">{icon('plus', 14)}Add credential</button>
        </div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>App</th><th>Username</th><th>Password</th><th>Password age</th><th>Expires</th><th>Reminder</th><th>Status</th><th /></tr></thead>
            <tbody>
              {items.map(({ v, s, age }, _i) => <tr key={v.id} data-key={v.id}>
                  <td><b>{v.app}</b><div className="small muted">Strength: {v.strength}</div></td>
                  <td className="mono">{v.user}</td>
                  <td className="nowrap">
                    <span className="mono">{unlocked && shown[v.id] ? v.secret : '••••••••••••'}</span>
                    <button className="btn ghost sm" aria-label="Show password" data-click="vault.show" data-v={v.id}>{icon('eye', 14)}</button>
                    <button className="btn ghost sm" aria-label="Copy password" data-click="vault.copy" data-v={v.id}>{icon('copy', 14)}</button>
                  </td>
                  <td style={{ minWidth: "130px" }}>
                    <div className="row tight"><b className="num">{age}d</b><span className="muted small">/ {POLICY_DAYS}d policy</span></div>
                    <div className="meter" style={{ height: "5px" }}><i style={sx(`${V(style({ width: `${Math.min(100, (age / POLICY_DAYS) * 100)}%`, background: age >= POLICY_DAYS ? 'var(--crit)' : age >= POLICY_DAYS * 0.8 ? 'var(--warn)' : 'var(--good)' }))}`)} /></div>
                  </td>
                  <td className="nowrap small">{v.expiresAt ? fmtDate(v.expiresAt) : <span className="muted">Not set</span>}</td>
                  <td className="nowrap small">{v.expiresAt ? `${v.reminderDays} days before` : '—'}</td>
                  <td><span className={`pill ${V(s.tone)}`}>{s.label}</span></td>
                  <td className="nowrap">
                    {del === v.id ? <span className="row tight"><span className="small">Remove?</span><button className="btn danger sm" data-click="vault.delete" data-v={v.id}>Remove</button><button className="btn sm" data-click="vault.del" data-v="">Keep</button></span> : <span className="row tight">
                        <button className="btn sm" data-click="vault.rotate" data-v={v.id}>{icon('refresh', 13)}Rotate</button>
                        <button className="btn ghost sm" data-click="vault.edit" data-v={v.id}>Edit</button>
                        <button className="btn ghost sm" data-click="vault.del" data-v={v.id} aria-label="Remove">{icon('x', 13)}</button>
                      </span>}
                  </td>
                </tr>)}
            </tbody>
          </table>
          {!items.length && <div className="empty">Your vault is empty. Add the first third-party app credential.</div>}
        </div>
        <div className="small muted" style={{ padding: "12px" }}>Prototype only: values are generated samples. In production, secrets are encrypted client-side and the server never sees them in plain text.</div>
      </section>

      {lead && <section className="card">
          <div className="card-h"><h3>Team vault compliance</h3><span className="muted small">Counts only. Managers never see analysts' passwords.</span></div>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Analyst</th><th className="r">Credentials</th><th className="r">Expiring soon</th><th className="r">Expired</th><th className="r">Weak</th><th /></tr></thead>
              <tbody>{TEAM_VAULT_SUMMARY.map((t, _i) => <tr key={t.id} data-key={t.id}>
                  <td className="nowrap">{byId[t.id].name}</td><td className="r">{t.total}</td>
                  <td className="r" style={sx(`${V(style({ color: t.expiring ? 'var(--warn)' : undefined }))}`)}>{t.expiring}</td>
                  <td className="r" style={sx(`${V(style({ color: t.expired ? 'var(--crit)' : undefined }))}`)}>{t.expired}</td>
                  <td className="r">{t.weak}</td>
                  <td>{t.expired || t.expiring ? <button className="btn sm" data-click="vault.remind" data-v={t.id}>Send reminder</button> : <span className="pill good">Compliant</span>}</td>
                </tr>)}</tbody>
            </table>
          </div>
        </section>}

      {unlock && S.modal({
        title: "Confirm it's you",
        sub: 'Revealing or copying passwords needs a fresh sign-in check.',
        onClose: 'vault.unlockClose',
        footer: <><button className="btn" data-click="vault.unlockClose">Cancel</button>
          <button className="btn primary" data-click="vault.verify">Verify</button></>,
        body: <><label className="field"><span>SSO PIN or authenticator code</span><Input id="vault-pin" className="in mono" inputMode="numeric" placeholder="Any 6 digits in this prototype" maxLength="6" /></label>
          <div className="small muted">The vault locks again after 10 minutes or when you leave the page.</div></>,
      })}
      {edit && vaultForm(edit, u)}
      {rotate && rotateForm(rotate, u)}</>
  }

  function vaultForm(item?: any, u?: any) {
    const f = u.f
    const show = u.show
    const st = strengthOf(f.secret || '')
    const expiresAt = f.expiry === 'none' ? null : f.expiry === 'date' ? (f.date ? new Date(f.date + 'T23:59').getTime() : null) : Date.now() + Number(f.expiry) * DAY
    return S.modal({
      title: item.id ? `Edit ${item.app}` : 'Add credential',
      onClose: 'vault.editClose',
      footer: <><button className="btn" data-click="vault.editClose">Cancel</button>
        <button className="btn primary" {...P(attrs({ disabled: !f.app.trim() || !f.user.trim() || !f.secret || (f.expiry === 'date' && !f.date) }))} data-click="vault.save">{item.id ? 'Save changes' : 'Add to vault'}</button></>,
      body: <><div className="form-grid">
          <label className="field"><span>Third-party app</span><Input id="v-app" className="in" value={f.app} data-input="vault.f" data-f="app" placeholder="e.g. Jira Service Management" /></label>
          <label className="field"><span>Username</span><Input id="v-user" className="in mono" value={f.user} data-input="vault.f" data-f="user" /></label>
        </div>
        <label className="field"><span>Password</span>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <Input id="v-secret" className="in mono" style={{ flex: "1" }} type={show ? 'text' : 'password'} value={f.secret} data-input="vault.f" data-f="secret" />
            <button className="btn sm" type="button" data-click="vault.toggleShow">{icon('eye', 14)}</button>
            <button className="btn sm" type="button" data-click="vault.gen">{icon('refresh', 14)}Generate</button>
          </div>
          <span className="small" style={sx(`color:${V(st === 'Strong' ? 'var(--good)' : st === 'Fair' ? 'var(--warn)' : 'var(--crit)')}`)}>Strength: {st}</span>
        </label>
        <div className="form-grid">
          <label className="field"><span>Expiry</span>
            <Select id="v-expiry" className="in" data-change="vault.f" data-f="expiry">
              {opt('none', f.expiry, 'No expiry')}{opt('30', f.expiry, '30 days from today')}{opt('60', f.expiry, '60 days from today')}{opt('90', f.expiry, '90 days from today')}{opt('date', f.expiry, 'Pick a date…')}
            </Select>
          </label>
          {f.expiry === 'date' && <label className="field"><span>Expiry date</span><Input id="v-date" type="date" className="in" value={f.date || ''} data-input="vault.f" data-f="date" /></label>}
          <label className="field"><span>Remind me</span>
            <Select id="v-remind" className="in" {...P(attrs({ disabled: f.expiry === 'none' }))} data-change="vault.f" data-f="reminderDays">
              {opt('1', f.reminderDays, '1 day before')}{opt('7', f.reminderDays, '7 days before')}{opt('14', f.reminderDays, '14 days before')}{opt('30', f.reminderDays, '30 days before')}
            </Select>
          </label>
        </div>
        {expiresAt && <div className="callout accent small">{icon('bell', 16)}Expires {fmtDate(expiresAt)}. You'll get a bell notification and a vault banner from {fmtDate(expiresAt - Number(f.reminderDays) * DAY)}, repeating daily until you rotate it.</div>}
        {f.expiry === 'none' && <div className="callout warn small">{icon('alert', 16)}Without an expiry you won't get reminders. Team policy is rotation every {POLICY_DAYS} days.</div>}</>,
    })
  }

  function rotateForm(item?: any, u?: any) {
    const { secret, cycle, done } = u.r
    return S.modal({
      title: `Rotate ${item.app} password`,
      sub: `Current password is ${Math.floor((Date.now() - item.changedAt) / DAY)} days old`,
      onClose: 'vault.rotateClose',
      footer: <><button className="btn" data-click="vault.rotateClose">Cancel</button>
        <button className="btn primary" {...P(attrs({ disabled: !done }))} data-click="vault.rotateSave">Save new password</button></>,
      body: <><div className="stack">
          <span className="section-title">1. New password</span>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <Input id="rot-secret" className="in mono" style={{ flex: "1" }} value={secret} data-input="vault.r" />
            <button className="btn sm" data-click="vault.regen">{icon('refresh', 14)}Regenerate</button>
            <button className="btn sm" data-click="vault.rotCopy">{icon('copy', 14)}Copy</button>
          </div>
          <span className="small muted">Strength: {strengthOf(secret)}</span>
        </div>
        <div className="stack">
          <span className="section-title">2. Change it in {item.app}</span>
          <label className="check small"><Input id="rot-done" type="checkbox" {...P(attrs({ checked: done }))} data-change="vault.rotDone" />I've updated the password in {item.app} and signed in successfully</label>
        </div>
        <div className="stack">
          <span className="section-title">3. Next expiry</span>
          {seg([{ id: 30, label: '30 days' }, { id: 60, label: '60 days' }, { id: 90, label: '90 days' }], cycle, 'vault.cycle')}
          {item.expiresAt == null && <span className="small muted">This credential has no expiry, so the cycle is ignored. Edit it to add one.</span>}
        </div></>,
    })
  }

  // ---------- Handlers ----------
  const vaultItem = (id?: any) => S.state.vault.find((v) => v.id === id)
  S.on({
    'team.tab': (el?: any) => {
      const u = S.ui('p:team')
      if (u.tab === el.dataset.v) return
      S.resetUi('p:team:')
      S.resetUi('p:cal')
      S.set(u, { tab: el.dataset.v })
    },
    // Roster
    'team.addOpen': () => S.set(rosterUi(), { adding: true }),
    'team.addClose': () => S.set(rosterUi(), { adding: false }),
    'team.m': (el?: any) => {
      const r = rosterUi()
      const v = el.dataset.f === 'soeid' ? el.value.toUpperCase() : el.value
      // Re-render: the Add button's disabled state (and the upper-cased SOEID) depend on it.
      S.set(r, { m: { ...r.m, [el.dataset.f]: v } })
    },
    'team.addSave': () => {
      const r = rosterUi()
      S.dispatch({ type: 'addMember', member: r.m })
      S.set(r, { adding: false })
    },
    // Schedule
    'team.leave': (el?: any) => {
      const s = schedUi()
      S.set(s, { leaves: s.leaves.map((x) => (x.id === el.dataset.v ? { ...x, status: el.dataset.status } : x)) })
    },
    // Vault
    'vault.rotate': (el?: any) => openRotate(vaultItem(el.dataset.v)),
    'vault.unlockOpen': () => S.set(vaultUi(), { unlock: true }),
    'vault.unlockClose': () => S.set(vaultUi(), { unlock: false }),
    'vault.verify': () => S.set(vaultUi(), { unlocked: true, unlock: false }),
    'vault.add': () => {
      const me = S.currentUser(S.state)
      openEdit({ id: null, app: '', user: me.soeid.toLowerCase(), secret: genPassword(), expiry: '90', reminderDays: 7 })
    },
    'vault.show': (el?: any) => {
      const u = vaultUi()
      if (u.unlocked) S.set(u, { shown: { ...u.shown, [el.dataset.v]: !u.shown[el.dataset.v] } })
      else S.set(u, { unlock: true })
    },
    'vault.copy': (el?: any) => {
      const u = vaultUi()
      if (u.unlocked) S.copyText(vaultItem(el.dataset.v).secret)
      else S.set(u, { unlock: true })
    },
    'vault.edit': (el?: any) => {
      const v = vaultItem(el.dataset.v)
      openEdit({ ...v, expiry: v.expiresAt ? 'date' : 'none', date: v.expiresAt ? new Date(v.expiresAt).toISOString().slice(0, 10) : '' })
    },
    'vault.del': (el?: any) => S.set(vaultUi(), { del: el.dataset.v || null }),
    'vault.delete': (el?: any) => {
      S.dispatch({ type: 'vaultDelete', id: el.dataset.v })
      S.set(vaultUi(), { del: null })
    },
    'vault.remind': (el?: any) => S.dispatch({ type: 'toast', text: `Reminder sent to ${byId[el.dataset.v].name}` }),
    // Add / edit form
    'vault.editClose': () => S.set(vaultUi(), { edit: null, f: null }),
    'vault.f': (el?: any) => { const u = vaultUi(); S.set(u, { f: { ...u.f, [el.dataset.f]: el.value } }) },
    'vault.toggleShow': () => { const u = vaultUi(); S.set(u, { show: !u.show }) },
    'vault.gen': () => { const u = vaultUi(); S.set(u, { f: { ...u.f, secret: genPassword() } }) },
    'vault.save': () => {
      const u = vaultUi()
      const item = u.edit, f = u.f
      const st = strengthOf(f.secret || '')
      const expiresAt = f.expiry === 'none' ? null : f.expiry === 'date' ? (f.date ? new Date(f.date + 'T23:59').getTime() : null) : Date.now() + Number(f.expiry) * DAY
      S.dispatch({ type: 'vaultSave', item: { id: f.id || Math.random().toString(36).slice(2, 9), app: f.app.trim(), user: f.user.trim(), secret: f.secret, changedAt: item.id && item.secret === f.secret ? item.changedAt : Date.now(), expiresAt, reminderDays: Number(f.reminderDays), strength: st } })
      S.set(u, { edit: null, f: null })
    },
    // Rotate form
    'vault.rotateClose': () => S.set(vaultUi(), { rotate: null, r: null }),
    'vault.r': (el?: any) => { const u = vaultUi(); S.set(u, { r: { ...u.r, secret: el.value } }) },
    'vault.regen': () => { const u = vaultUi(); S.set(u, { r: { ...u.r, secret: genPassword() } }) },
    'vault.rotCopy': () => S.copyText(vaultUi().r.secret),
    'vault.rotDone': (el?: any) => { const u = vaultUi(); S.set(u, { r: { ...u.r, done: el.checked } }) },
    'vault.cycle': (el?: any) => { const u = vaultUi(); S.set(u, { r: { ...u.r, cycle: Number(el.dataset.v) } }) },
    'vault.rotateSave': () => {
      const u = vaultUi()
      S.dispatch({ type: 'vaultRotate', id: u.rotate.id, secret: u.r.secret, cycleDays: u.r.cycle })
      S.set(u, { rotate: null, r: null })
    },
  })

  S.ACCESS = ACCESS
})()
