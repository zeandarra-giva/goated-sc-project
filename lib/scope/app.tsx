// Ported from Scope Lite (js/app.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

; (function () {
  const { html, cls, attrs, icon, seg, storage, byId, initials, fmtTime, slaInfo, workspaceById, WORKSPACES } = S

  // Account profile is reached from the profile menu at the bottom of the sidebar.
  // managerOnly pages are hidden from analysts and fall back to Home if opened by link.
  const PAGES = [
    { id: 'home', label: 'Home', icon: 'home', title: 'Queue command', desc: 'Live incident queue, queue health and today\'s staffing.', noHead: () => !!(S.homeLive && S.schedule && S.schedule.real() && S.qm.me()) },
    { id: 'qm', label: 'My queue', icon: 'clip', title: 'My queue', desc: 'Work your tickets and log the ones you handled outside your queue.', aside: () => S.queue && S.queue.onShiftStack() },
    { id: 'handover', label: 'Handover', icon: 'swap', title: 'Shift handover', desc: 'Automatic shift handover with Budapest: the one we receive at the start of the shift, and the one Scope writes for them from our unfinished tickets. The call only verifies it.', live: true },
    { id: 'explorer', label: 'Ticket Explorer', icon: 'search', title: 'Ticket Explorer', desc: "Every ticket's history: when it came in, who had it and how it ended." },
    // subs: sidebar items under the page (lead, 2026-12-02: Reports → End of day, Monthly on real data).
    { id: 'reports', label: 'Reports', icon: 'chart', title: 'Reports', subs: () => (S.reportLive && S.schedule && S.schedule.real() && S.qm.me() ? [{ id: 'eod', label: 'End of day', icon: 'clock' }, { id: 'monthly', label: 'Monthly', icon: 'cal' }] : null), subOn: () => S.reportsTab && S.reportsTab(), desc: 'Performance, quality and coaching, plus self-serve questions answered in your browser.', aside: () => S.reportsAside && S.reportsAside() },
    { id: 'team', label: 'Team Management', icon: 'team', title: 'Team Management', desc: 'Team roster with attendance, shift coverage, queues and settings.' },
    { id: 'kb', label: 'Knowledge Base', icon: 'book', title: 'Knowledge Base', desc: "The team's resolution codes: what each one fixes and how. Log, edit and archive them here." },
    { id: 'copilot', label: 'Copilot', icon: 'spark', title: 'Copilot', bare: true, desc: 'Which resolution code fixes it? Answers from the Knowledge Base codes and the team’s past resolutions.' },
    { id: 'suggestions', label: 'Suggestions', icon: 'bulb', title: 'Suggestions', managerOnly: true, desc: 'Ideas, bugs and workarounds from the team. File one in a few seconds; everyone sees the same list.' },
    { id: 'settings', label: 'Account profile', icon: 'user', title: 'Account profile', desc: 'Your profile, access, attendance history, shifts and leave.' },
  ]
  // The Suggestions board (Team feedback) and the sidebar's Suggest button are hidden for now
  // (lead, 2026-11-19). Saved suggestions stay in data/suggestions.jsonl; set this to true to bring them back.
  const FEEDBACK_ON = false
  const NAV_GROUPS = [['General', ['home', 'qm', 'handover']], ['Reports', ['explorer', 'reports']], ['Tools', ['team', 'kb', 'copilot']], ...(FEEDBACK_ON ? [['Team feedback', ['suggestions']]] : [])]

  // Pages register themselves here: S.pages.home = (route) => markup
  S.pages = S.pages || {}
  S.PAGES = PAGES

  // Two sign-in roles. 'lead' is the Manager role's id in state and saved sessions.
  const isManager = (st?: any) => st.role === 'lead'
  S.isManager = isManager
  // live: pages that only exist on real team data (a roster and a signed-in person).
  const canOpen = (p?: any) => (p.id !== 'suggestions' || FEEDBACK_ON) && (!p.managerOnly || isManager(S.state)) && (!p.live || !!(S.schedule && S.schedule.real() && S.qm && S.qm.me()))

  // ---------- Routing ----------
  // Each page has its own URL: / is Home, /qm is My queue, /kb the Knowledge Base, and so on.
  // An old #page link still opens that page.
  const pathOf = (page) => (page === 'home' ? '/' : '/' + page)
  const urlPage = () => { const h = location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || location.hash.replace('#', ''); return PAGES.some((p) => p.id === h) ? h : 'home' }
  S.route = { page: urlPage(), key: 0 }
  window.addEventListener('popstate', () => { S.resetUi('p:'); S.pop = null; S.route = { page: urlPage(), key: Date.now() }; S.render() })
  // nav(page, opts): opts carry deep links such as { tab, ticket, approval }.
  S.nav = (page?: any, opts: any = {}) => {
    S.resetUi('p:')
    S.pop = null
    S.route = { ...opts, page, key: Date.now() }
    try { if (location.pathname !== pathOf(page)) history.pushState(null, '', pathOf(page)) } catch { /* sandboxed frame */ }
    window.scrollTo(0, 0)
    S.render()
  }

  // ---------- Session ----------
  // The signed-in role and workspace are remembered per browser so a reload doesn't sign you out.
  const SESSION_KEY = 'scope-session'
  const WS_KEY = 'scope-workspace'
  const app = {
    session: storage.get(SESSION_KEY),
    signedOut: false,
    // The workspace picker is off for now (lead, 2026-11-19): Scope opens straight into the
    // Solution Center. workspacePicker() stays for when the other workspaces come back.
    wsId: workspaceById(storage.get(WS_KEY)) ? storage.get(WS_KEY) : 'sc',
    // Sidebar collapsed to icons (remembered in this browser).
    railCollapsed: storage.get('scope-rail') === 'collapsed',
    switchOpen: false, // profile menu → Switch account list
  }
  if (app.session && app.session !== S.state.role) S.state = { ...S.state, role: app.session }
  const pickWs = (id?: any) => { storage.set(WS_KEY, id); app.wsId = id; S.render() }
  const signIn = (role?: any) => {
    S.dispatch({ type: 'role', role })
    storage.set(SESSION_KEY, role)
    Object.assign(app, { session: role, signedOut: false })
    S.nav('home')
  }
  // Sign in as a roster person with today's role and shift from Team Management. When it has
  // none (not set, rest day, leave), sign in without going on shift: no tickets until it's set.
  const loginAs = (p?: any) => {
    const pl = S.schedule ? S.schedule.planFor(p.soeid) : { ready: false }
    if (pl.ready) S.qm.signIn(p.soeid, pl.role, pl.shift, { auto: true })
    else S.qm.signInOnly(p.soeid)
    signIn(p.accessRole === 'Lead' ? 'lead' : 'analyst')
    if (S.devStates) S.devStates.onSignIn()
  }
  const signOut = () => { S.qm.signOut(); storage.set(SESSION_KEY, null); Object.assign(app, { session: null, signedOut: true }); S.render() }
  // Each workspace is its own sign-in, so switching signs you out and returns to the picker.
  const switchWs = () => { S.qm.signOut(); storage.set(SESSION_KEY, null); Object.assign(app, { session: null, signedOut: false }); pickWs(null) }

  // ---------- Theme ----------
  const readTheme = () => storage.get('scope-theme') || storage.get('serviceops-theme') || 'light'
  const applyTheme = (t?: any) => { document.documentElement.setAttribute('data-app-theme', t); storage.set('scope-theme', t) }
  applyTheme(readTheme())

  // ---------- Shell ----------
  S.App = function App() {
    const ws = workspaceById(app.wsId)
    if (!ws) return <>{workspacePicker()}{S.toasts()}{S.takeOverlays()}</>
    // One UI (lead, 2026-11-27): when the server has a team roster, Scope always runs on the
    // team's real data. A browser that isn't signed in as someone on the roster (an old
    // sample sign-in, for example) goes to the roster sign-in instead of the prototype's
    // sample screens. The sample screens only remain when Scope opens without the server.
    if (app.session && S.qm.loadedAt && S.qm.roster.length && !S.qm.me()) { storage.set(SESSION_KEY, null); app.session = null }
    if (!app.session) return <>{signInPage(ws)}{S.toasts()}{S.takeOverlays()}</>
    const asked = PAGES.find((p) => p.id === S.route.page)
    const rosterPending = asked && asked.live && !S.qm.loadedAt
    if (!rosterPending && !canOpen(asked)) {
      S.route = { page: 'home', key: Date.now() }
      setTimeout(() => { try { if (location.pathname !== '/') history.replaceState(null, '', '/') } catch { /* sandboxed frame */ } })
    }
    const route = S.route
    const page = PAGES.find((p) => p.id === route.page)
    // Home's badge: tickets past SLA (real export on live data, sample tickets otherwise).
    const breached = S.schedule && S.schedule.real() && S.qm.me() ? S.queue.view().tickets.filter((t) => S.queue.isOpen(t) && S.queue.health(t, S.queue.view().settings).slaBreached).length : S.state.tickets.filter((t) => slaInfo(t, S.state.now).status === 'Breached').length
    // Render the page first: its modals and drawers land in the overlay layer below.
    const body = S.pages[page.id] ? S.pages[page.id](route) : notPorted(page)
    return <><div className={cls('app', app.railCollapsed && 'rail-collapsed')}>
        <nav className="rail" aria-label="Main" data-tour="rail">
          <div className="brand">
            <div className={`brand-mark ws-${V(ws.tone)}`} title={app.railCollapsed ? `scope · ${ws.name}${ws.home ? ' Hub' : ''}` : ''}>{ws.short}</div>
            <div className="brand-text">
              <div className="brand-name">scope</div>
              <div className="brand-sub">{ws.name}{ws.home ? ' Hub' : ''}</div>
            </div>
            <button className="rail-toggle" data-click="app.rail" aria-label={app.railCollapsed ? 'Expand the sidebar' : 'Collapse the sidebar'} aria-expanded={!app.railCollapsed} title={app.railCollapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}>{icon(app.railCollapsed ? 'chevR' : 'chevL', 16)}</button>
          </div>
          <div className="rail-nav">
            {NAV_GROUPS.filter(([, ids]) => PAGES.some((p) => ids.includes(p.id) && canOpen(p))).map(([group, ids], _i) => <div key={_i} style={{ display: "contents" }}>
              <div className="rail-group">{group}</div>
              {PAGES.filter((p) => ids.includes(p.id) && canOpen(p)).map((p, _i) => <Fragment key={_i}><button className={cls('nav-btn', p.subs && p.subs() && 'has-subs')} {...P(attrs({ 'aria-current': route.page === p.id ? 'page' : null, title: app.railCollapsed ? p.label : null, 'aria-label': app.railCollapsed ? p.label : null }))} data-click="app.nav" data-v={p.id}>
                  {icon(p.icon)}<span className="nav-label">{p.label}</span>
                  {p.id === 'home' && breached > 0 && <span className="nav-count" title="Tickets past SLA">{breached}</span>}
                  {p.id === 'handover' && S.handover && S.handover.due() && <span className="nav-count nav-due" title={S.handover.due().dir === 'in' ? 'Receiving the handover is due' : 'The closing handover is due'}>Due</span>}
                  {p.id === 'qm' && S.qm && S.qm.badge() > 0 && <span className="nav-count sugg-count" title="Manual INC entries waiting for you to verify">{S.qm.badge()}</span>}
                  {p.id === 'suggestions' && S.sugg && S.sugg.openCount() > 0 && <span className="nav-count sugg-count" title="Open suggestions">{S.sugg.openCount()}</span>}
                </button>
                {p.subs && (p.subs() || []).map((sb, _i) => { const on = route.page === p.id && p.subOn() === sb.id; return <button key={_i} className="nav-btn nav-sub" {...P(attrs({ 'aria-current': on ? 'page' : null, title: app.railCollapsed ? `${p.label}: ${sb.label}` : null, 'aria-label': app.railCollapsed ? `${p.label}: ${sb.label}` : null }))} data-click="app.navSub" data-v={p.id} data-t={sb.id}>
                  {icon(sb.icon, 16)}<span className="nav-label">{sb.label}</span>
                </button> })}</Fragment>)}
            </div>)}
          </div>
          <div className="rail-foot" />
          {FEEDBACK_ON && <button className="rail-suggest" data-click="sugg.open" title="Suggest an idea, report a bug or share a workaround">
            <span className="rail-suggest-ic">{icon('bulb', 16)}</span>
            <span className="stack" style={{ gap: "0", minWidth: "0" }}><b>Suggest</b><span>Idea, bug or workaround</span></span>
          </button>}
          {profileMenu(ws, route.page === 'settings')}
        </nav>
        <div className="main">
          {header(page, ws)}
          <main key={`page-${V(route.page)}-${V(route.key)}`} className="page" data-key={`page-${V(route.page)}-${V(route.key)}`}>
            {!page.bare && !(page.noHead && page.noHead()) && <div className="page-head">
              <div className="page-head-t"><h1>{page.title}</h1><p>{page.desc}</p></div>
              {page.aside && page.aside()}
            </div>}
            {!ws.home && <div className="callout accent ws-demo">{icon('info', 16)}<span><b>{ws.name} workspace (demo).</b> It runs the same modules as Solution Center for {ws.groups.join(', ')}. This prototype only has Solution Center sample data, so that's what you see here.</span></div>}
            {body}
          </main>
        </div>
      </div>
      {S.toasts()}
      {devTools()}
      {S.state.tour && S.Tour ? S.Tour() : ''}
      {S.suggestModal ? S.suggestModal() : ''}
      <div className="overlay-layer">{S.takeOverlays()}</div></>
  }

  const notPorted = (page?: any) => <div className="card"><div className="card-b empty">
    {icon('code', 20)}<p><b>{page.label}</b> isn't in this build yet.</p>
    <button className="btn sm" data-click="sugg.open" data-v="idea">{icon('bulb', 14)}Suggest what it should do</button>
  </div></div>

  function isoWeek(d?: any) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
    const day = t.getUTCDay() || 7
    t.setUTCDate(t.getUTCDate() + 4 - day)
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
    return Math.ceil(((+(t) - +(y0)) / 864e5 + 1) / 7)
  }

  function header(page?: any, ws?: any) {
    const now = new Date(S.state.now)
    const dark = readTheme() === 'dark'
    // The breadcrumb only shows once the trail is 3+ levels deep; pages add levels via S.nav(page, { crumbs: [...] }).
    const trail = [ws.name, page.label, ...(S.route.crumbs || [])]
    const sep = <span className="crumb-sep">{icon('arrowR', 14)}</span>
    return <header className="header">
      {trail.length >= 3 ? <nav className="crumb" aria-label="Breadcrumb"><span className="crumb-back" aria-hidden="true">{icon(page.icon, 16)}</span>{trail.slice(0, -1).map((c, _i) => <Fragment key={_i}><span className="crumb-root">{c}</span>{sep}</Fragment>)}<b>{trail[trail.length - 1]}</b></nav> : <div />}
      <div className="header-center">{snowStatus()}</div>
      <div className="header-right">
        <div className="date-chip" title="Local time">
          <b>{now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</b>
          <span className="muted small">{fmtTime(S.state.now)} · Week {isoWeek(now)}</span>
        </div>
        <button className="icon-btn theme-btn" data-click="app.theme" aria-pressed={dark} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{icon(dark ? 'sun' : 'moon', 18)}</button>
        {notifications()}
      </div>
    </header>
  }

  function snowStatus() {
    // On real team data, the header shows the ServiceNow export's import health instead (queue.js).
    if (S.schedule && S.schedule.real() && S.qm.me()) return S.liveFeed && S.liveFeed.monitor ? S.liveFeed.monitor() : S.queue.importPill()
    const st = S.state
    const open = S.pop === 'snow'
    const ago = Math.max(0, Math.round((Date.now() - st.snow.lastSync) / 1000))
    const open_ = st.tickets.length
    const p1 = st.tickets.filter((t) => t.priority === 'P1').length
    const unassigned = st.tickets.filter((t) => !t.assignedTo).length
    return <div className="pop-anchor" data-pop-anchor="snow" data-tour="snow">
      <button className="snow-pill" data-click="app.pop" data-v="snow" aria-expanded={open}>
        <span className="snow-ic">{icon('refresh', 15)}</span>
        <b>ServiceNow</b>
        <span className="row tight muted snow-live"><span className="dot live" />Live · {ago < 60 ? `${ago}s` : `${Math.round(ago / 60)}m`} ago</span>
        <span className="muted small snow-in">In:</span>
        <span className="dash-chip">{open_} open</span>
        <span className="dash-chip">P1 {p1}</span>
        <span className="dash-chip">{unassigned} waiting</span>
      </button>
      {open && <div className="popover popover-center" style={{ width: "320px" }}>
        <div className="card-h"><h3>ServiceNow sync</h3><span className="spacer" /><span className="pill good">Healthy</span></div>
        <div className="card-b stack">
          {[
          ['Instance', 'corp.service-now.com (simulated)'],
          ['Last sync', `${fmtTime(st.snow.lastSync)} · every 30s`],
          ['API latency', `${st.snow.latencyMs} ms`],
          ['Open incidents in queue', open_],
          ['P1 open', p1],
          ['Waiting for an analyst', unassigned],
          ['Pulled in the last hour', st.snow.intakeLastHour],
        ].map(([k, v], _i) => <div key={_i} className="row" style={{ justifyContent: "space-between" }}><span className="muted">{k}</span><b className="num">{v}</b></div>)}
          <div className="row" style={{ marginTop: "6px" }}>
            <button className="btn sm" data-click="app.sync">{icon('refresh', 14)}Sync now</button>
          </div>
        </div>
      </div>}
    </div>
  }

  const NOTIF_ICON = { rota: 'swap', shift: 'cal', sla: 'clock', approval: 'bolt', handover: 'clip', leave: 'cal', coverage: 'team', info: 'book', kb: 'book', password: 'key', p1: 'alert', assign: 'user' }
  let notifList: any = []

  function notifications() {
    const st = S.state
    const u = S.ui('notif', { tab: 'action' })
    const open = S.pop === 'notif'
    const all = S.buildNotifications(st)
    notifList = all
    const unread = all.filter((n) => !st.read[n.id])
    const list = all.filter((n) => n.group === u.tab)
    return <div className="pop-anchor" data-pop-anchor="notif" data-tour="notif">
      <button className="icon-btn" data-click="app.pop" data-v="notif" aria-label={`Notifications, ${V(unread.length)} unread`} aria-expanded={open}>
        {icon('bell')}
        {unread.length > 0 && <span className="badge">{unread.length > 99 ? '99+' : unread.length}</span>}
      </button>
      {open && <div className="popover">
        <div className="card-h" style={{ paddingBottom: "6px" }}>
          <h3>Notifications</h3>
          <span className="spacer" />
          <button className="btn ghost sm" data-click="app.readAll">Mark all read</button>
        </div>
        <div style={{ padding: "0 8px" }}>
          <div className="tabs">
            {[['action', 'Needs action'], ['update', 'Updates']].map(([id, l], _i) => <button key={_i} className="tab" aria-selected={u.tab === id} data-click="app.notifTab" data-v={id}>
                {l}<span className="ct">{all.filter((n) => n.group === id && !st.read[n.id]).length}</span>
              </button>)}
          </div>
        </div>
        <div style={{ maxHeight: "420px", overflowY: "auto" }}>
          {list.length === 0 && <div className="empty">Nothing here. You're caught up.</div>}
          {list.map((n, _i) => <button key={`n-${V(n.id)}`} className={cls('notif', !st.read[n.id] && 'unread')} data-click="app.notif" data-v={n.id} data-key={`n-${V(n.id)}`}>
              <span className={`notif-ic ${V(n.tone)}`}>{icon(NOTIF_ICON[n.kind] || 'bell', 15)}</span>
              <span className="stack" style={{ gap: "2px", minWidth: "0" }}>
                <b style={{ fontSize: "13px" }}>{n.title}</b>
                {n.sub && <span className="muted small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.sub}</span>}
                <span className="muted small">{fmtTime(n.at)}</span>
              </span>
            </button>)}
        </div>
        <div className="muted small" style={{ padding: "8px 14px", borderTop: "1px solid var(--line)" }}>
          {S.qm.me() && S.schedule && S.schedule.real() ? 'Rota gaps, leave clashes and schedule changes, plus tickets waiting or past SLA.' : st.role === 'lead' ? 'Manager view: SLA risk across the whole queue, fix approvals, handovers, leave and coverage.' : 'Analyst view: your SLA risk, new assignments, fix decisions and password reminders.'}
        </div>
      </div>}
    </div>
  }

  function profileMenu(ws?: any, active?: any) {
    // Signed in from the team roster: show the real person and today's duty. Otherwise
    // the sample user that the rest of the prototype's data is built around.
    const real = S.qm.me()
    const today = S.qm.today()
    const me = real ? { name: real.name, soeid: real.soeid, role: today ? `${S.dutyLabel(today.duty)} · ${S.shiftLabel(today.shift)}` : real.accessRole } : S.currentUser(S.state)
    const open = S.pop === 'profile'
    if (!open) app.switchOpen = false
    if (S.schedule) S.schedule.editModal() // the guarded "change today's role or shift" dialog
    return <div className="profile-wrap" data-pop-anchor="profile" data-tour="profile">
      {open && <div className="profile-menu" role="menu" aria-label="Account">
        <div className="profile-menu-head">
          <span className="avatar">{initials(me.name)}</span>
          <div className="stack" style={{ gap: "0", minWidth: "0" }}>
            <b className="small">{me.name}</b>
            <span className="muted small mono">{me.soeid} · {me.role}</span>
          </div>
        </div>
        {real && <button role="menuitem" className="menu-item" data-click="sched.editOpen">{icon('edit', 16)}{today ? "Change today's role or shift" : "Start today's shift"}</button>}
        {real && S.queue && <button role="menuitemcheckbox" aria-checked={S.queue.soundOn()} className="menu-item" data-click="app.sound">{icon('bell', 16)}Sound for new tickets<span className="spacer" /><span className="muted small">{S.queue.soundOn() ? 'On' : 'Off'}</span></button>}
        <button role="menuitem" className="menu-item" data-click="app.profile" data-v="settings">{icon('user', 16)}Account profile</button>
        {real && S.qm.roster.length > 1 && <button role="menuitem" className="menu-item" aria-expanded={!!app.switchOpen} data-click="app.switchList">{icon('swap', 16)}Switch account<span className="spacer" />{icon(app.switchOpen ? 'chevUp' : 'chevDown', 14)}</button>}
        {real && app.switchOpen && <div className="switch-list" role="group" aria-label="Switch to">
          {S.qm.roster.filter((p) => p.active !== false && p.soeid !== real.soeid).map((p) => { const pl = S.schedule ? S.schedule.planFor(p.soeid) : null; const sub = [p.title || (p.accessRole === 'Lead' ? 'Lead' : 'Analyst'), pl && pl.role && !['ANALYST', 'LEAVE', 'REST'].includes(pl.role) ? S.dutyLabel(pl.role) : pl && pl.role === 'LEAVE' ? 'On leave' : ''].filter(Boolean).join(' · ')
            return <button key={p.soeid} role="menuitem" className="menu-item switch-item" data-click="app.switchTo" data-v={p.soeid}><span className="avatar xs">{initials(p.name)}</span><span className="stack" style={{ gap: '0', minWidth: '0' }}><span className="switch-name">{p.name}</span><span className="muted small">{sub}</span></span></button> })}
        </div>}
        <button role="menuitem" className="menu-item danger" data-click="app.profile" data-v="logout">{icon('logout', 16)}Log out</button>
      </div>}
      <button className={cls('profile-btn', active && 'active')} data-click="app.pop" data-v="profile" aria-haspopup="menu" aria-expanded={open} {...P(attrs({ title: app.railCollapsed ? `${me.name} · ${me.role}` : null }))}>
        <span className="avatar sm">{initials(me.name)}</span>
        <span className="profile-text"><b>{me.name}</b><span>{me.role}</span></span>
        {icon(open ? 'chevDown' : 'chevUp', 15)}
      </button>
    </div>
  }

  // ---------- Sign in ----------
  // Sign in from the team roster (data/roster.json). No password yet (the honour system
  // until company SSO is connected), but the person is real, so Queue Management puts
  // their SOEID on everything they log. Role and shift are never picked here: they come
  // from Team Management (Proci rota and Schedule & coverage). A Lead gets the Manager view.
  const hasRoster = () => !!(S.qm && S.qm.roster.some((p) => p.active !== false))
  // What Team Management says for this person today, in words.
  function planLine(pl?: any) {
    if (pl.role === 'LEAVE') return { tone: 'warn', text: <><b>On leave today.</b> You can still sign in; you won't get tickets.</> }
    if (pl.role === 'REST') return { tone: 'warn', text: <><b>Rest day today.</b> You can still sign in; you won't get tickets.</> }
    if (pl.off) return { tone: 'warn', text: <><b>Not scheduled today.</b> You can still sign in; you won't get tickets.</> }
    if (!pl.role || !pl.shift) {
      const missing = [!pl.role && 'role (the Proci rota)', !pl.shift && 'shift'].filter(Boolean).join(' and ')
      return { tone: 'warn', text: <><b>Today's {missing} isn't set in Team Management yet.</b> You can sign in, but you won't get tickets until a lead sets it or you start your shift from the profile menu.</> }
    }
    return { tone: 'accent', text: <>Today: <b>{S.dutyLabel(pl.role)} · {S.shiftLabel(pl.shift)} shift</b> <span className="muted">({(S.SHIFTS.find((x) => x.id === pl.shift) || {}).times})</span></> }
  }
  function rosterLogin(u?: any) {
    const people = S.qm.roster.filter((p) => p.active !== false).sort((a, b) => a.name.localeCompare(b.name))
    const q = u.q.trim().toLowerCase()
    const list = people.filter((p) => !q || `${p.name} ${p.soeid}`.toLowerCase().includes(q))
    const who = people.find((p) => p.soeid === u.who)
    const pl = who && S.schedule ? S.schedule.planFor(who.soeid) : null
    const line = pl && planLine(pl)
    return <section className="stack roster-login" aria-label="Pick your name">
      <div className="kb-search roster-search">{icon('search', 16)}<Input type="search" placeholder="Search name or SOEID" value={u.q} data-input="app.rosterQ" aria-label="Search the team roster" data-autofocus /></div>
      <div className="roster-list" role="listbox" aria-label="Team roster">
        {list.map((p, _i) => <button key={p.soeid} className={cls('roster-row', u.who === p.soeid && 'on')} role="option" aria-selected={u.who === p.soeid} data-key={p.soeid} data-click="app.who" data-dblclick="app.rosterLogin" data-v={p.soeid}>
          <span className="avatar sm">{initials(p.name)}</span>
          <span className="stack" style={{ gap: "0", minWidth: "0" }}><b>{p.name}</b><span className="small muted mono">{p.soeid}</span></span>
          <span className="spacer" />
          <span className={cls('pill', p.accessRole === 'Lead' ? 'accent' : '')} title={p.title ? `${p.title} (${p.accessRole === 'Lead' ? 'Lead' : 'Analyst'} access)` : undefined}>{p.title || (p.accessRole === 'Lead' ? 'Lead' : 'Analyst')}</span>
        </button>)}
        {!list.length && <div className="empty small">No one matches “{u.q}”.</div>}
      </div>
      {line && <div className={cls('callout', line.tone)} aria-live="polite">{icon(line.tone === 'accent' ? 'cal' : 'alert', 16)}<span>{line.text}</span></div>}
      <button className="btn primary" data-click="app.rosterLogin" {...P(attrs({ disabled: !who }))}>{icon('logout', 15)}{who ? `Sign in as ${who.name.split(' ')[0]}` : 'Sign in'}</button>
    </section>
  }

  function signInPage(ws?: any) {
    const u = S.ui('signin', { q: '', who: null })
    const loading = S.qm && S.qm.online === null
    return <div className="signin">
      <main className="signin-main">
        <div className="signin-brand">
          <div className={`brand-mark ws-${V(ws.tone)}`}>{ws.short}</div>
          <div>
            <div className="brand-name">scope</div>
            <div className="brand-sub">{ws.name}{ws.home ? ' Hub' : ''}</div>
          </div>
        </div>
        <div className="card signin-card">
          <div className="ws-chosen">
            <span className={`ws-mark ${V(ws.tone)}`}>{ws.short}</span>
            <span className="stack" style={{ gap: "0", minWidth: "0" }}>
              <span className="small muted">Workspace</span>
              <b>{ws.name}</b>
            </span>
            <span className="spacer" />
            <button type="button" className="link-btn small" data-click="app.changeWs">Change workspace</button>
          </div>
          <h1>Sign in</h1>
          {hasRoster() ? rosterLogin(u)
        : loading ? <div className="muted small">Loading the team roster…</div>
          : <div className="callout warn">{icon('alert', 16)}<span>{location.protocol === 'file:'
            ? <><b>Scope needs its server to sign you in.</b> Close this tab and start Scope with <span className="code-chip">run.bat</span> (or <span className="code-chip">share.bat</span> for the team).</>
            : <><b>No team roster on this server.</b> The lead copies <span className="code-chip">data\roster.example.json</span> to <span className="code-chip">data\roster.json</span> on the host, fills in the team, then reloads this page.</>}</span></div>}
        </div>
      </main>
    </div>
  }

  // First screen: pick the team workspace, then sign in to it. Each one is the same app,
  // configured with that team's queues, roster, codes and knowledge base.
  function workspacePicker() {
    const u = S.ui('wsPicker', { newNote: false })
    return <div className="signin">
      <main className="signin-main ws-main">
        <div className="signin-brand">
          <div className="brand-mark">SC</div>
          <div>
            <div className="brand-name">scope</div>
            <div className="brand-sub">Operations hub for resolver teams</div>
          </div>
        </div>
        <div className="ws-head">
          <h1>Choose a workspace</h1>
          <p>Pick your team, then sign in. Each team gets the same queue, explorer, reports, knowledge base and Copilot, set up for its own work.</p>
        </div>
        <div className="ws-grid">
          {WORKSPACES.map((w, _i) => <button key={_i} className="ws-card" data-ws={w.id} data-click="app.pickWs" data-v={w.id}>
              <span className="row" style={{ flexWrap: "nowrap", gap: "10px" }}>
                <span className={`ws-mark ${V(w.tone)}`}>{w.short}</span>
                <span className="stack" style={{ gap: "0", minWidth: "0" }}>
                  <b className="ws-name">{w.name}</b>
                  <span className="small muted">{w.groups.length} assignment group{w.groups.length > 1 ? 's' : ''}</span>
                </span>
                <span className="spacer" />
                {icon('arrowR', 16)}
              </span>
              <span className="small ink2 ws-desc">{w.desc}</span>
              <span className="ws-stats">
                <span><b className="num">{w.home ? S.state.tickets.length : w.open}</b> open</span>
                <span><b className="num">{w.members}</b> people</span>
                <span><b className="num">{w.kbPages}</b> KB pages</span>
              </span>
              <span className="ws-groups">{w.groups.map((g, _i) => <span key={_i} className="dash-chip">{g}</span>)}</span>
              <span className="small muted">Codes: <span className="mono">{w.codes.join(' · ')}</span></span>
            </button>)}
          <button className="ws-card ws-new" data-click="app.wsNew" aria-expanded={u.newNote}>
            <span className="row" style={{ gap: "10px" }}>
              <span className="ws-mark">{icon('plus', 16)}</span>
              <b className="ws-name">New workspace</b>
            </span>
            {u.newNote ? <span className="small ink2 ws-desc">A platform admin sets up a team in four steps, with no code changes:{' '}
                <ol>
                  <li>Link its ServiceNow assignment groups</li>
                  <li>Add the roster and shift pattern</li>
                  <li>Choose a resolution code prefix</li>
                  <li>Create or link a knowledge base</li>
                </ol>
              </span> : <span className="small muted ws-desc">Onboard another resolver team, such as Network, Cloud or Identity.</span>}
          </button>
        </div>
      </main>
    </div>
  }

  // ---------- Prototype controls ----------
  // Everything here simulates the outside world (ServiceNow intake, who is
  // signed in) and is not part of the product UI.
  function devTools() {
    const open = S.pop === 'dev'
    const st = S.state
    return <div className="dev" data-pop-anchor="dev">
      {open && <div className="dev-panel" role="dialog" aria-label="Prototype controls">
        <div className="row">
          <b>Prototype controls</b>
          <span className="spacer" />
          <span className="dash-chip">Dev only</span>
        </div>
        {S.liveFeed && S.liveFeed.panel()}
        <div className="stack">
          <span className="eyebrow">Onboarding</span>
          <button className="btn sm primary" style={{ alignSelf: "flex-start" }} data-click="dev.tour">{icon('flag', 14)}Start onboarding tour</button>
        </div>
        {!(S.schedule && S.schedule.real() && S.qm.me()) && <><div className="stack">
          <span className="eyebrow">ServiceNow intake</span>
          <div className="dev-actions">
            <button className="btn sm" data-click="dev.intake">{icon('plus', 14)}Pull incident</button>
            <button className="btn sm" data-click="dev.intake" data-v="P1">{icon('alert', 14)}Pull P1</button>
            <button className="btn sm" data-click="dev.burst">{icon('bolt', 14)}Burst of 5</button>
            <button className="btn sm" data-click="app.sync">{icon('refresh', 14)}Force sync</button>
          </div>
        </div>
        <div className="stack">
          <span className="eyebrow">Knowledge base</span>
          <label className="check small"><Input type="checkbox" {...P(attrs({ checked: st.devFailIndex }))} data-change="dev.failIndex" />Fail the next publish (indexing timeout)</label>
        </div>
        <div className="stack">
          <span className="eyebrow">Data</span>
          <div className="dev-actions">
            <button className="btn sm danger" data-click="dev.reset">{icon('refresh', 14)}Reset sample data</button>
          </div>
        </div></>}
        <span className="small muted">Shortcut: <span className="kbd">Shift</span> + <span className="kbd">Alt</span> + <span className="kbd">D</span></span>
      </div>}
      <button className="dev-fab" data-click="app.pop" data-v="dev" aria-expanded={open} aria-label="Prototype controls" title="Prototype controls">
        {icon(open ? 'x' : 'code', 18)}<span>Dev</span>{S.liveFeed && S.liveFeed.on() && <span className="dev-live" title="Live ServiceNow feed is on" />}
      </button>
    </div>
  }
  window.addEventListener('keydown', (e) => { if (e.shiftKey && e.altKey && e.code === 'KeyD' && app.session) S.togglePop('dev') })

  // ---------- Handlers ----------
  S.on({
    'app.nav': (el?: any) => S.nav(el.dataset.v),
    'app.navSub': (el?: any) => S.nav(el.dataset.v, { tab: el.dataset.t }),
    'app.pop': (el?: any) => S.togglePop(el.dataset.v),
    'app.sync': () => S.dispatch({ type: 'sync' }),
    'app.theme': () => { applyTheme(readTheme() === 'dark' ? 'light' : 'dark'); S.render() },
    'app.readAll': () => S.dispatch({ type: 'readAll', ids: notifList.map((n) => n.id) }),
    'app.notifTab': (el?: any) => S.set(S.ui('notif'), { tab: el.dataset.v }),
    'app.notif': (el?: any) => {
      const n = notifList.find((x) => x.id === el.dataset.v)
      if (!n) return
      S.dispatch({ type: 'read', id: n.id })
      S.nav(n.page, { tab: n.tab, ticket: n.ticket, approval: n.approval, code: n.code })
    },
    'app.sound': () => { const on = !S.queue.soundOn(); storage.set(S.queue.SOUND_KEY, on ? null : 'off'); if (on) S.queue.chime(); S.render() },
    'app.rail': () => { app.railCollapsed = !app.railCollapsed; storage.set('scope-rail', app.railCollapsed ? 'collapsed' : null); S.pop = null; S.render() },
    'app.profile': (el?: any) => {
      S.pop = null
      const v = el.dataset.v
      if (v === 'settings') S.nav('settings')
      else if (v === 'switch') switchWs()
      else signOut()
    },
    'app.pickWs': (el?: any) => pickWs(el.dataset.v),
    'app.wsNew': () => { const u = S.ui('wsPicker'); S.set(u, { newNote: !u.newNote }) },
    'app.changeWs': () => { app.signedOut = false; pickWs(null) },
    'app.rosterQ': (el?: any) => S.set(S.ui('signin'), { q: el.value }),
    'app.who': (el?: any) => S.set(S.ui('signin'), { who: el.dataset.v }),
    // Sign in with today's role and shift from Team Management. When it has none (not
    // set, rest day, leave), sign in without going on shift: no tickets until it's set.
    'app.rosterLogin': (el?: any) => {
      const u = S.ui('signin')
      const p = S.qm.roster.find((x) => x.soeid === (el.dataset.v || u.who))
      if (!p) return
      Object.assign(u, { q: '', who: null })
      loginAs(p)
    },
    // Profile menu → Switch account: show the team, then sign in as the one picked.
    'app.switchList': () => { app.switchOpen = !app.switchOpen; S.render() },
    'app.switchTo': (el?: any) => {
      const p = S.qm.roster.find((x) => x.soeid === el.dataset.v && x.active !== false)
      if (!p) return
      S.pop = null; app.switchOpen = false
      S.qm.signOut()
      loginAs(p)
      S.dispatch({ type: 'toast', text: `Switched to ${p.name}` })
    },
    'dev.tour': () => { S.pop = null; S.dispatch({ type: 'tourStart' }) },
    'dev.intake': (el?: any) => S.dispatch({ type: 'intake', priority: el.dataset.v }),
    'dev.burst': () => { for (let i = 0; i < 5; i++) S.dispatch({ type: 'intake' }) },
    'dev.failIndex': (el?: any) => S.dispatch({ type: 'devFailIndex', on: el.checked }),
    'dev.reset': () => S.dispatch({ type: 'reset' }),
  })

  // On phones the nav is a horizontal strip; keep the current page's button in view.
  let lastStripPage = null
  S.after(() => {
    if (lastStripPage === S.route.page) return
    lastStripPage = S.route.page
    const strip = document.querySelector('.rail-nav')
    const cur = strip && strip.querySelector('[aria-current="page"]')
    if (strip && cur && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = (cur as any).offsetLeft - (strip as any).offsetLeft - 12
  })

  S.render()
})()
