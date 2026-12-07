'use client'
// Simulated ServiceNow live feed (prototype only, Dev panel). While it's on, this browser plays
// "Scope pulls the queue from ServiceNow" every few seconds: it builds the current ServiceNow
// export (every ticket still in the queue, plus 1-3 new incidents, minus most of the ones the
// team resolved or transferred, as ServiceNow would close them) and loads it through Scope's own
// intake, the same path as Load ServiceNow export: a ticketsImported event in the team's ops
// log, then the automatic hand-out. So everyone sees new tickets arrive and get assigned live.
//
// It runs in the browser that switched it on (remembered there), only while someone from the
// roster is signed in. Tickets it makes are numbered INC09xxxxxxx and say "(simulated)".
import { S, Input } from './core'

const KEY = 'scope-live-feed'
const CHUNK = 150
const SPEEDS = [10, 20, 45] // seconds between pulls

const ISSUES = [
  'Account locked after password change', 'Unable to login - MFA prompt not received', 'VPN drops every few minutes',
  'Access request pending approval for 3 days', 'Shared mailbox not visible in Outlook', 'Password reset loop on self-service portal',
  'Cannot access SharePoint site - access denied', 'New joiner has no application access', 'Role missing after transfer to new team',
  'SSO error when opening the HR portal', 'Certificate expired warning on login page', 'Distribution list membership not updated',
  'Service account password expiring', 'Token not syncing with authenticator app', 'Leaver account still active',
]
const LOCATIONS = ['SAMPLE BUSINESS PARK A', 'SAMPLE BUSINESS PARK B', 'TEST TOWER 1', 'TEST TOWER 2', 'Remote Worker Lakeside']
const PRIOS = [['3 - Moderate', 3, 55], ['4 - Low', 4, 30], ['2 - High', 2, 12], ['1 - Critical', 1, 3]] as const
const FIELDS = ['n', 'opened', 'updated', 'short', 'priority', 'p', 'state', 'group', 'sn', 'createdBy', 'location', 'eers']

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
const load = () => { try { return JSON.parse(S.storage.get(KEY) || '{}') } catch { return {} } }
const feed: any = { on: false, every: 20, pulled: 0, added: 0, closed: 0, last: null, history: [], nextAt: 0, busy: false, error: '', ...load(), timer: null }
const save = () => S.storage.set(KEY, JSON.stringify({ on: feed.on, every: feed.every, pulled: feed.pulled, added: feed.added, closed: feed.closed, last: feed.last, history: feed.history.slice(0, 20) }))
const logPull = (x: any) => { feed.history = [x, ...(feed.history || [])].slice(0, 20) }

function newIncident(taken: Set<string>, morning = false) {
  let n
  do n = `INC09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`
  while (taken.has(n))
  taken.add(n)
  let r = Math.random() * 100
  const pr = PRIOS.find((x) => (r -= x[2]) < 0) || PRIOS[0]
  const eers = Math.random() < 0.12
  const now = Date.now()
  // A first pull (empty queue) is the morning's queue: some of it created overnight (backlog).
  const opened = now - (morning ? Math.floor(5 + Math.random() * 600) : Math.floor(Math.random() * 8)) * 6e4
  return {
    n, opened, updated: opened, short: `${eers ? '#EERS ' : ''}${pick(ISSUES)} (simulated)`, priority: pr[0], p: pr[1], state: 'New',
    group: S.queue.view().tickets.find((t: any) => t.group)?.group || 'SOLUTION CENTER', sn: '', createdBy: `XX${String(Math.floor(Math.random() * 1e5)).padStart(5, '0')}`,
    location: pick(LOCATIONS), eers: eers ? 'EERS keyword in the description' : '',
  }
}

async function pull() {
  if (feed.busy || !S.qm.me()) return
  feed.busy = true
  feed.error = ''
  const t0 = Date.now()
  S.render()
  try {
    const v = S.queue.view()
    const inQueue = v.tickets.filter((t: any) => t.inLatest && (t.lastQueue || 'inc') === 'inc')
    // ServiceNow closes most of what the team resolved or transferred in Scope.
    const closing = inQueue.filter((t: any) => (t.tag === 'Resolved' || t.tag === 'Transferred') && Math.random() < 0.7)
    const rows: any[] = inQueue.filter((t: any) => !closing.includes(t)).map((t: any) => {
      const r: any = {}
      for (const f of FIELDS) r[f] = t[f] ?? ''
      if (t.tag === 'On Hold') r.state = 'On Hold'
      return r
    })
    const taken = new Set<string>(v.tickets.map((t: any) => t.n))
    const first = !inQueue.length
    const fresh = Array.from({ length: first ? 12 + Math.floor(Math.random() * 9) : 1 + (Math.random() < 0.4 ? 1 : 0) + (Math.random() < 0.15 ? 1 : 0) }, () => newIncident(taken, first))
    rows.push(...fresh)
    const importId = S.uid('imp')
    const parts = Math.max(1, Math.ceil(rows.length / CHUNK))
    let ok = true
    for (let k = 0; k < parts && ok; k++) {
      ok = await S.qm.send({ type: 'ticketsImported', importId, queue: 'inc', file: 'ServiceNow live feed (simulated)', total: rows.length, part: k + 1, parts, rows: rows.slice(k * CHUNK, (k + 1) * CHUNK) })
    }
    if (!ok) throw new Error("Scope couldn't save the pull")
    const p = await S.queue.handOut(importId)
    logPull({ at: Date.now(), ok: true, ms: Date.now() - t0, rows: rows.length, added: fresh.length, closed: closing.length, assigned: p ? p.list.length : 0 })
    Object.assign(feed, { pulled: feed.pulled + 1, added: feed.added + fresh.length, closed: feed.closed + closing.length, last: { at: Date.now(), added: fresh.length, closed: closing.length, assigned: p ? p.list.length : 0, ns: fresh.map((r) => r.n) } })
    save()
    if (first) S.dispatch({ type: 'toast', text: `Pulled ServiceNow's queue: ${fresh.length} open incidents, ${p ? p.list.length : 0} handed out` })
  } catch (e) {
    feed.error = e instanceof Error ? e.message : 'The pull failed'
    logPull({ at: Date.now(), ok: false, ms: Date.now() - t0, error: feed.error })
    save()
  }
  feed.busy = false
  S.render()
}

function schedule() {
  clearTimeout(feed.timer)
  if (!feed.on) { feed.nextAt = 0; return }
  feed.nextAt = Date.now() + feed.every * 1000
  feed.timer = setTimeout(async () => { await pull(); schedule() }, feed.every * 1000)
}
// The countdown in the panel and the live dot on the Dev button.
let ticks = 0
setInterval(() => { ticks++; if (!S.qm || !S.qm.me()) return; if (S.pop === 'dev' || S.pop === 'snow' || (feed.on && ticks % 5 === 0)) S.render() }, 1000)

function setOn(on: boolean) {
  feed.on = on
  save()
  if (on) { pull().then(schedule) } else schedule()
  S.dispatch({ type: 'toast', text: on ? `Live ServiceNow feed on: a pull every ${feed.every} s` : 'Live ServiceNow feed off' })
}

function panel() {
  const real = S.schedule && S.schedule.real() && S.qm.me()
  const secs = feed.nextAt ? Math.max(0, Math.ceil((feed.nextAt - Date.now()) / 1000)) : null
  return <div className="stack dev-sec">
    <div className="row dev-row">
      <span className="eyebrow">Live feed</span>
      <span className="small muted">{!real ? 'Sign in first' : feed.on ? (feed.busy ? 'Pulling…' : `next in ${secs ?? '…'} s`) : 'off'}</span>
      <span className="spacer" />
      <label className={S.cls('switch', !real && 'locked')} title={feed.on ? 'Turn the feed off' : 'Turn the feed on'}>
        <Input type="checkbox" role="switch" checked={!!feed.on} disabled={!real} aria-label="Simulated live ServiceNow feed" data-change="feed.toggle" />
        <span className="switch-track"><span className="switch-thumb" /></span>
      </label>
    </div>
    <div className="row tight">
      <div className="seg" role="group" aria-label="Pull every">{SPEEDS.map((s) => <button key={s} aria-pressed={feed.every === s} data-click="feed.every" data-v={s}>{s} s</button>)}</div>
      <span className="spacer" />
      <button className="btn sm" data-click="feed.pull" disabled={!real || feed.busy}>{S.icon('refresh', 14)}Pull now</button>
    </div>
    {feed.error && <div className="callout crit small">{S.icon('alert', 14)}<span>{feed.error}</span></div>}
    {S.devStates && S.devStates.panel()}
    {S.autoHandover && S.autoHandover.devPanel()}
  </div>
}

// ---------- Header: the feed's health (replaces "ServiceNow import · Import data") ----------
const ago = (ms: number) => { const s2 = Math.max(0, Math.round(ms / 1000)); return s2 < 60 ? `${s2} s` : s2 < 3600 ? `${Math.round(s2 / 60)} min` : `${Math.floor(s2 / 3600)} h ${Math.round((s2 % 3600) / 60)} min` }
function status() {
  const v = S.queue.view()
  const now = Date.now()
  // The sign-in reset (Dev panel: Empty) isn't a pull: it doesn't count as data arriving.
  const real = (v.imports || []).filter((x: any) => x.queue === 'inc' && !/^Dev panel: Empty/.test(x.file || '') && !v.undone.has(x.id))
  // After a reset (empty queue at sign-in, Clear queue), nothing has been pulled yet.
  const incs = (v.imports || []).filter((x: any) => x.queue === 'inc' && !v.undone.has(x.id))
  const reset = incs.length && /^Dev panel: Empty/.test(incs[incs.length - 1].file || '')
  const lastAt = !reset && real.length ? real[real.length - 1].at : null
  const fresh = Number(v.settings.uploadReminder || 30) * 60e3
  const recent = (feed.history || []).slice(0, 10)
  const fails = recent.filter((x: any) => !x.ok).length
  if (feed.error) return { tone: 'crit', dot: 'crit', label: 'Failing', lastAt, recent, fails }
  if (feed.busy) return { tone: 'good', dot: 'live', label: 'Pulling…', lastAt, recent, fails }
  if (feed.on) return { tone: 'good', dot: 'live', label: 'Live', lastAt, recent, fails }
  if (!lastAt) return { tone: 'warn', dot: 'warn', label: 'Not pulled yet', lastAt, recent, fails }
  if (now - lastAt > fresh) return { tone: 'warn', dot: 'warn', label: 'Stale', lastAt, recent, fails }
  return { tone: 'sky', dot: '', label: 'Paused', lastAt, recent, fails }
}
function monitor() {
  const st = status()
  const now = Date.now()
  const secs = feed.on && feed.nextAt ? Math.max(0, Math.ceil((feed.nextAt - now) / 1000)) : null
  const open = S.pop === 'snow'
  const line = st.lastAt ? `${st.label} · pulled ${ago(now - st.lastAt)} ago${secs != null ? ` · next in ${secs} s` : ''}` : st.label
  const okN = st.recent.filter((x: any) => x.ok).length
  const avgMs = okN ? Math.round(st.recent.filter((x: any) => x.ok).reduce((a: number, x: any) => a + x.ms, 0) / okN) : null
  const v = S.queue.view()
  return <div className="pop-anchor" data-pop-anchor="snow" data-tour="snow">
    <button className={S.cls('snow-pill', 'feed-pill', feed.on && 'on')} data-click="app.pop" data-v="snow" aria-expanded={open} title="ServiceNow live feed: health of the automatic pull">
      <span className="snow-ic">{S.icon(feed.busy ? 'refresh' : 'bolt', 15)}</span>
      <b>ServiceNow live feed</b>
      <span className="row tight muted snow-live"><span className={S.cls('dot', st.dot)} />{line}</span>
    </button>
    {open && <div className="popover popover-center" style={{ width: 'min(520px, calc(100vw - 32px))' }}>
      <div className="card-h"><h3>Feed health</h3><span className="spacer" /><span className={S.cls('pill', st.tone)}>{st.label}</span></div>
      <div className="card-b stack">
        <div className="feed-stats">
          <span><b className="num">{feed.on ? `${feed.every} s` : 'Off'}</b><span className="small muted">pull interval</span></span>
          <span><b className="num">{st.lastAt ? ago(now - st.lastAt) : '—'}</b><span className="small muted">since the last pull</span></span>
          <span><b className="num">{st.recent.length ? `${okN}/${st.recent.length}` : '—'}</b><span className="small muted">recent pulls OK</span></span>
          <span><b className="num">{avgMs != null ? `${avgMs} ms` : '—'}</b><span className="small muted">average pull</span></span>
        </div>
        {feed.error && <div className="callout crit small">{S.icon('alert', 14)}<span><b>Last pull failed:</b> {feed.error}</span></div>}
        <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Recent pulls</span>
          {st.recent.length ? <table className="tbl qm-compact"><thead><tr><th>Time</th><th>Result</th><th className="r">In queue</th><th className="r">New</th><th className="r">Closed</th><th className="r">Handed out</th><th className="r">Took</th></tr></thead>
            <tbody>{st.recent.slice(0, 8).map((x: any, i: number) => <tr key={i}>
              <td className="small nowrap">{new Date(x.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
              <td>{x.ok ? <span className="pill good">OK</span> : <span className="pill crit" title={x.error}>Failed</span>}</td>
              <td className="r">{x.ok ? x.rows : '—'}</td><td className="r">{x.ok ? x.added : '—'}</td><td className="r">{x.ok ? x.closed : '—'}</td><td className="r">{x.ok ? x.assigned : '—'}</td><td className="r small">{x.ms} ms</td></tr>)}</tbody></table>
            : <span className="small muted">No pulls yet in this browser. Switch the feed on or use Pull now.</span>}
        </div>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <span className="stack" style={{ gap: 2 }}><b className="small">Automatic intake</b><span className="small muted">{feed.on ? `Pulls the ServiceNow queue every ${feed.every} s and hands new tickets out.` : 'Off: the queue only changes on Pull now.'}</span></span>
          <label className="switch"><Input type="checkbox" role="switch" checked={!!feed.on} aria-label="Live ServiceNow feed" data-change="feed.toggle" /><span className="switch-track"><span className="switch-thumb" /></span></label>
        </div>
        <div className="row tight"><span className="small muted">{v.latest ? `Latest data: ${v.latest.file || 'ServiceNow'}` : 'No data yet'}</span><span className="spacer" />
          <button className="btn ghost sm" data-click="queue.goImport" title="Fallback if the feed is down: load a ServiceNow CSV export by hand">{S.icon('upload', 13)}Load an export</button>
          <button className="btn sm primary" data-click="feed.pull" disabled={feed.busy}>{S.icon('refresh', 14)}Pull now</button></div>
        <span className="small muted">Prototype: the pull is simulated from the current queue.</span>
      </div>
    </div>}
  </div>
}

S.on({
  'feed.toggle': () => setOn(!feed.on),
  'feed.every': (el: HTMLElement) => { feed.every = Number(el.dataset.v) || 20; save(); schedule(); S.render() },
  'feed.pull': () => pull().then(schedule),
})

// Dev panel "Start over": feed off, counters and pull history cleared (this browser).
function reset() { feed.on = false; clearTimeout(feed.timer); Object.assign(feed, { nextAt: 0, pulled: 0, added: 0, closed: 0, last: null, history: [], error: '' }); save() }

S.liveFeed = { panel, monitor, on: () => !!feed.on, pull, setOn, reset }
// Carry on after a reload if it was on in this browser.
if (feed.on) setTimeout(schedule, 3000)
