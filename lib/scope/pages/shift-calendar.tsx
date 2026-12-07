// Ported from Scope Lite (js/pages/shift-calendar.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, style, icon, seg, SHIFT_CODES, addDays, codeAt, dayIndex, dayKey, initials, locationOn, startOfDay, weekStart } = S

  const MIN = { weekday: { total: 5, E: 2, L: 1 }, weekend: { W: 2 }, holiday: { total: 3 } }
  const EVENTS = ['PL', 'SL', 'W']
  const ORDER = ['E', 'M', 'L', 'W', 'PL', 'SL', 'H', 'OFF']
  const MAX_LANES = 3
  const H0 = 6, H1 = 23
  const isWeekend = (ts?: any) => [0, 6].includes(new Date(ts).getDay())
  const first = (name?: any) => name.split(' ')[0]
  const span = (time?: any) => time.split('–').map((s) => { const [h, m] = s.split(':').map(Number); return h + m / 60 })
  const sameDay = (a?: any, b?: any) => dayKey(a) === dayKey(b)

  function coverage(codes?: any, weekend?: any) {
    const n = (c?: any) => codes.filter((x) => x === c).length
    if (weekend) return { ok: n('W') >= MIN.weekend.W, label: `${n('W')} W`, title: `Minimum ${MIN.weekend.W} on weekend duty` }
    const tot = n('E') + n('M') + n('L')
    const label = `${n('E')}E ${n('M')}M ${n('L')}L`
    if (n('H') > codes.length / 2) return { ok: tot >= MIN.holiday.total, label, title: `Public holiday: skeleton crew of ${MIN.holiday.total}` }
    return { ok: tot >= MIN.weekday.total && n('E') >= MIN.weekday.E && n('L') >= MIN.weekday.L, label, title: `Minimum ${MIN.weekday.total} on shift, ${MIN.weekday.E} early, ${MIN.weekday.L} late` }
  }

  const avatar = (name?: any) => <span className="ev-av" aria-hidden="true">{initials(name)}</span>

  // Calendar state lives under a "p:" key, so it resets on navigation like the
  // React component (which remounts with the page). Team also resets it when
  // you switch tabs, because the React calendar unmounts with its tab.
  const KEY = 'p:cal'
  const cal = (initial: any = {}) => S.ui(KEY, () => ({
    view: initial.view || 'month',
    cursor: initial.date ? startOfDay(+initial.date) : startOfDay(S.state.now),
    edit: null,
    pick: null,
  }))

  function shiftCalendar(initial: any = {}) {
    const state = S.state
    const u = cal(initial)
    const lead = state.role === 'lead'
    const me = S.currentUser(state)
    const people = state.analysts
    const today = startOfDay(state.now)
    const { view, cursor, edit } = u
    const code = (aid?: any, ts?: any) => codeAt(state.schedule, people, aid, ts)
    const covOn = (ts?: any) => coverage(people.map((a) => code(a.id, ts)), isWeekend(ts))

    // Visible range, used for the title and the coverage status.
    let range
    if (view === 'day') range = [cursor]
    else if (view === 'week') { const s = weekStart(cursor); range = Array.from({ length: 7 }, (_, i) => addDays(s, i)) }
    else {
      const d = new Date(cursor); d.setDate(1)
      const s = weekStart(d.getTime())
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getTime()
      const weeks = Math.ceil((Math.round((last - s) / 86400000) + 1) / 7)
      range = Array.from({ length: weeks * 7 }, (_, i) => addDays(s, i))
    }
    const month = new Date(cursor).getMonth()
    const inScope = view === 'month' ? range.filter((d) => new Date(d).getMonth() === month) : range
    const short = inScope.filter((d) => !covOn(d).ok).length

    const title = view === 'month'
      ? new Date(cursor).toLocaleDateString([], { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${new Date(range[0]).toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${new Date(range[6]).toLocaleDateString([], { month: new Date(range[0]).getMonth() === new Date(range[6]).getMonth() ? undefined : 'short', day: 'numeric' })}, ${new Date(range[6]).getFullYear()}`
        : new Date(cursor).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })

    const ctx = { people, me, lead, today, code, covOn }
    return <section className="card cal">
      <div className="cal-top">
        {seg([{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }], view, 'cal.view')}
        <span className="spacer" />
        <div className={`cal-status ${V(short ? 'low' : 'ok')}`} role="status">
          <span className="cal-status-ic">{icon(short ? 'alert' : 'check', 15, { stroke: 2.4 })}</span>
          <div className="stack" style={{ gap: "0" }}>
            <b>{short ? 'Coverage gaps' : 'Fully covered'}</b>
            <span className="small muted">{short ? `${short} day${short > 1 ? 's' : ''} below minimum` : `Every ${view === 'day' ? 'shift' : 'day'} meets minimums`}</span>
          </div>
        </div>
      </div>
      <div className="cal-head">
        <h2>{title}</h2>
        <span className="spacer" />
        {!range.some((d) => sameDay(d, today)) || (view === 'month' && month !== new Date(today).getMonth())
          ? <button className="btn sm" data-click="cal.today">Today</button> : null}
        <button className="cal-nav" data-click="cal.step" data-v="-1" aria-label={`Previous ${V(view)}`}>{icon('chevL', 16)}</button>
        <button className="cal-nav" data-click="cal.step" data-v="1" aria-label={`Next ${V(view)}`}>{icon('chevR', 16)}</button>
      </div>
      <div className="cal-legend">
        {Object.entries<any>(SHIFT_CODES).filter(([k]) => k !== 'OFF').map(([k, v], _i) => <span key={_i}><i className={`ev-sw ${V(k)}`} />{v.label}{v.time && <span className="muted"> {v.time}</span>}</span>)}
      </div>
      {view === 'month' && monthView({ days: range, month, ...ctx })}
      {view === 'week' && weekView({ days: range, ...ctx })}
      {view === 'day' && dayView({ day: cursor, ...ctx })}
      <div className="small muted cal-foot">
        {lead
          ? view === 'month' ? 'Month shows leave, weekend duty and holidays; regular shifts are summarised as coverage. Click a bar to change it, or a date to open that day.' : 'Click anyone to change their shift, leave or weekend duty. Coverage turns red when a day drops below minimums.'
          : 'Read-only for analysts. Ask your manager to swap shifts.'}
      </div>
      {edit && shiftEditor(edit, u, code)}
    </section>
  }

  // ---------- Month ----------
  function weekBars(days?: any, people?: any, code?: any) {
    const bars: any = []
    people.forEach((a) => {
      let i = 0
      while (i < 7) {
        const c = code(a.id, days[i])
        if (!EVENTS.includes(c)) { i++; continue }
        let j = i
        while (j + 1 < 7 && code(a.id, days[j + 1]) === c) j++
        bars.push({ key: `${a.id}-${i}`, aid: a.id, name: a.name, code: c, start: i, span: j - i + 1 })
        i = j + 1
      }
    })
    // Holidays are one bar for the whole team rather than one per person.
    const off = days.map((d) => people.filter((a) => code(a.id, d) === 'H').length)
    for (let i = 0; i < 7; i++) {
      if (!off[i]) continue
      let j = i
      while (j + 1 < 7 && off[j + 1]) j++
      bars.push({ key: `h-${i}`, code: 'H', start: i, span: j - i + 1, count: Math.max(...off.slice(i, j + 1)) })
      i = j
    }
    // Holidays first, then longer bars, then by start; greedy lane packing.
    bars.sort((a, b) => (a.code === 'H' ? -1 : 0) - (b.code === 'H' ? -1 : 0) || a.start - b.start || b.span - a.span)
    const lanes: any = []
    bars.forEach((b) => {
      let l = lanes.findIndex((end) => end < b.start)
      if (l === -1) { l = lanes.length; lanes.push(-1) }
      lanes[l] = b.start + b.span - 1
      b.lane = l
    })
    return bars
  }

  function monthView({ days, month, people, me, lead, today, code, covOn }: any) {
    const weeks = Array.from({ length: days.length / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7))
    return <div className="cal-month" role="grid" aria-label="Month">
      <div className="cal-dow" role="row">{weeks[0].map((d, _i) => <span key={_i} role="columnheader">{K(new Date(d).toLocaleDateString([], { weekday: 'short' }).slice(0, 2))}</span>)}</div>
      {weeks.map((wd, _i) => {
        const bars = weekBars(wd, people, code)
        const shown = bars.filter((b) => b.lane < MAX_LANES)
        const lanes = Math.min(MAX_LANES, Math.max(0, ...bars.map((b) => b.lane + 1)))
        const hidden = wd.map((_, i) => bars.filter((b) => b.lane >= MAX_LANES && i >= b.start && i < b.start + b.span).length)
        return <div key={`w${V(wd[0])}`} className="cal-week" role="row" data-key={`w${V(wd[0])}`} style={sx(`${V(style({ gridTemplateRows: `34px repeat(${lanes}, 32px) minmax(30px, 1fr)` }))}`)}>
          {wd.map((d, i) => {
            const cov = covOn(d)
            const out = new Date(d).getMonth() !== month
            return <button key={`d${V(d)}`} className={cls('cal-day', out && 'out', isWeekend(d) && 'we')} data-key={`d${V(d)}`} style={sx(`grid-column:${V(i + 1)};grid-row:1 / -1`)} data-click="cal.openDay" data-v={d} aria-label={`${V(new Date(d).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))}, coverage ${V(cov.label)}${V(cov.ok ? '' : ', below minimum')}`}>
              <span className={cls('cal-num', sameDay(d, today) && 'today')}>{new Date(d).getDate()}</span>
              <span className="cal-cell-foot">
                {hidden[i] > 0 && <span className="cal-more">+{hidden[i]} more</span>}
                <span className={`cov ${V(cov.ok ? 'ok' : 'low')}`} title={cov.title}>{cov.label}{!cov.ok && ' ⚠'}</span>
              </span>
            </button>
          })}
          {shown.map((b, _i) => {
            const label = b.code === 'H' ? `Public holiday · ${b.count} off` : `${first(b.name)} · ${SHIFT_CODES[b.code].label}`
            const body = <>{b.code === 'H' ? <span className="ev-av">{icon('flag', 13)}</span> : avatar(b.name)}<span className="ev-t">{label}</span></>
            const st = `grid-column:${b.start + 1} / span ${b.span};grid-row:${b.lane + 2}`
            const c = cls('ev', b.code, b.aid === me.id && 'mine')
            return lead && b.code !== 'H'
              ? <button key={`b${V(b.key)}`} className={c} data-key={`b${V(b.key)}`} style={sx(`${V(st)}`)} title={label} data-click="cal.edit" data-arg={JSON.stringify({ aid: b.aid, from: wd[b.start], days: b.span })}>{body}</button>
              : <button key={`b${V(b.key)}`} className={c} data-key={`b${V(b.key)}`} style={sx(`${V(st)}`)} title={label} data-click="cal.openDay" data-v={wd[b.start]}>{body}</button>
          })}
        </div>
      })}
    </div>
  }

  // ---------- Week ----------
  function chip({ a, c, ts, me, lead, sub }: any) {
    const label = `${a.name} · ${SHIFT_CODES[c].label}`
    const inner = <>{avatar(a.name)}<span className="ev-t">{first(a.name)}{a.id === me.id && ' (you)'}</span><span className="ev-c">{sub != null ? sub : c}</span></>
    const c2 = cls('ev', c, a.id === me.id && 'mine')
    return lead
      ? <button key={`c${V(a.id)}`} className={c2} data-key={`c${V(a.id)}`} title={label} data-click="cal.edit" data-arg={JSON.stringify({ aid: a.id, from: ts, days: 1 })}>{inner}</button>
      : <div key={`c${V(a.id)}`} className={c2} data-key={`c${V(a.id)}`} title={label}>{inner}</div>
  }

  function weekView({ days, people, me, lead, today, code, covOn }: any) {
    return <div className="cal-wk">
      {days.map((d, _i) => {
        const list = people.map((a) => ({ a, c: code(a.id, d) })).sort((x, y) => ORDER.indexOf(x.c) - ORDER.indexOf(y.c))
        const on = list.filter((x) => x.c !== 'OFF')
        const rest = list.length - on.length
        const cov = covOn(d)
        return <div key={`wk${V(d)}`} className={cls('cal-wk-col', isWeekend(d) && 'we')} data-key={`wk${V(d)}`}>
          <button className="cal-wk-h" data-click="cal.openDay" data-v={d}>
            <span className="muted small">{new Date(d).toLocaleDateString([], { weekday: 'short' })}</span>
            <span className={cls('cal-num', sameDay(d, today) && 'today')}>{new Date(d).getDate()}</span>
          </button>
          <div className="stack" style={{ gap: "6px" }}>
            {K(on.map(({ a, c }) => chip({ a, c, ts: d, me, lead })))}
            {rest > 0 && <span className="small muted" style={{ padding: "2px 4px" }}>{rest} on rest day</span>}
          </div>
          <span className={`cov ${V(cov.ok ? 'ok' : 'low')}`} title={cov.title} style={{ marginTop: "auto" }}>{cov.label}{!cov.ok && ' ⚠'}</span>
        </div>
      })}
    </div>
  }

  // ---------- Day ----------
  function dayView({ day, people, me, lead, today, code, covOn }: any) {
    const list = people.map((a) => ({ a, c: code(a.id, day) })).sort((x, y) => ORDER.indexOf(x.c) - ORDER.indexOf(y.c))
    const on = list.filter((x) => SHIFT_CODES[x.c].kind === 'shift')
    const off = list.filter((x) => SHIFT_CODES[x.c].kind !== 'shift')
    const cov = covOn(day)
    const pct = (h?: any) => `${((h - H0) / (H1 - H0)) * 100}%`
    const nowH = new Date().getHours() + new Date().getMinutes() / 60
    const isToday = sameDay(day, today)
    // locationOn uses the rota day index; the pattern only depends on weekday.
    const loc = (a?: any) => locationOn(a, (new Date(day).getDay() + 6) % 7)
    return <div className="stack lg">
      <div className="row">
        <span className={`cov ${V(cov.ok ? 'ok' : 'low')}`} title={cov.title}>Coverage {cov.label}{!cov.ok && ' ⚠ below minimum'}</span>
        <span className="small muted">{on.length} on shift · {off.length} off</span>
      </div>
      <div className="cal-day-tl">
        <div className="cal-tl-axis">
          <span />
          <div className="cal-tl-track">
            {Array.from({ length: H1 - H0 + 1 }, (_, i) => H0 + i).filter((h) => h % 2 === 0).map((h, _i) => <span key={_i} style={sx(`left:${V(pct(h))}`)}>{String(h).padStart(2, '0')}:00</span>)}
          </div>
        </div>
        {on.length === 0 && <div className="muted small" style={{ padding: "12px" }}>Nobody is scheduled on shift.</div>}
        {on.map(({ a, c }, _i) => {
          const [s, e] = span(SHIFT_CODES[c].time)
          const inner = <>{avatar(a.name)}<span className="ev-t">{SHIFT_CODES[c].label} {SHIFT_CODES[c].time}</span><span className="ev-c">{loc(a)}</span></>
          const st = `left:${pct(s)};width:calc(${pct(e)} - ${pct(s)})`
          const c2 = cls('ev', c, a.id === me.id && 'mine')
          return <div key={`r${V(a.id)}`} className="cal-tl-row" data-key={`r${V(a.id)}`}>
            <span className="cal-tl-name">{a.name}{a.id === me.id && <span className="muted"> (you)</span>}</span>
            <div className="cal-tl-track">
              {isToday && nowH >= H0 && nowH <= H1 && <i className="cal-now" style={sx(`left:${V(pct(nowH))}`)} />}
              {lead
                ? <button className={c2} style={sx(`${V(st)}`)} data-click="cal.edit" data-arg={JSON.stringify({ aid: a.id, from: day, days: 1 })}>{inner}</button>
                : <div className={c2} style={sx(`${V(st)}`)}>{inner}</div>}
            </div>
          </div>
        })}
      </div>
      {off.length > 0 && <div className="stack">
        <span className="section-title">Not on shift</span>
        <div className="row">{K(off.map(({ a, c }) => chip({ a, c, ts: day, me, lead, sub: SHIFT_CODES[c].label })))}</div>
      </div>}
    </div>
  }

  // ---------- Editor ----------
  function shiftEditor(edit?: any, u?: any, code?: any) {
    const state = S.state
    const a = state.analysts.find((x) => x.id === edit.aid)
    const days = Array.from({ length: edit.days }, (_, i) => addDays(edit.from, i))
    const pick = u.pick
    const fmt = (ts?: any) => new Date(ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
    const seeded = dayIndex(state.schedule, edit.from)
    return S.modal({
      title: a.name,
      sub: days.length > 1 ? `${fmt(days[0])} – ${fmt(days[days.length - 1])} · ${days.length} days` : fmt(edit.from),
      onClose: 'cal.close',
      footer: <><button className="btn" data-click="cal.close">Cancel</button><button className="btn primary" data-click="cal.save">Save</button></>,
      body: <><div className="code-grid" role="radiogroup" aria-label="Shift">
          {Object.entries<any>(SHIFT_CODES).map(([k, v], _i) => <button key={_i} role="radio" aria-checked={pick === k} className={cls('code-opt', pick === k && 'on')} data-click="cal.pick" data-v={k}>
              <i className={`ev-sw ${V(k)}`} />
              <span className="stack" style={{ gap: "0" }}><b>{v.label}</b><span className="small muted">{v.time || (v.kind === 'off' ? 'Not working' : 'Full day')}</span></span>
            </button>)}
        </div>
        {seeded < 0 || seeded > 13
          ? <span className="small muted">Outside the published two-week rota, so this saves as a planned change.</span>
          : <span className="small muted">Updates the published rota, Home schedule and coverage straight away.</span>}</>,
    })
  }

  // ---------- Home preview ----------
  // A read-only, one-week slice of the calendar. Clicking a day or bar opens
  // the full calendar on that day.
  const PREVIEW_LANES = 2

  // Who is working today, collapsed to one line. Opens a dropdown with names.
  // Uses the shared popover (S.pop), so a click outside or Escape closes it.
  function todayDropdown(groups?: any, detail?: any) {
    const open = S.pop === 'cal-today'
    return <div className="today-dd" data-pop-anchor="cal-today">
      <button className="today-btn" aria-expanded={open} aria-haspopup="true" data-click="cal.todayPop">
        <b>Today</b>
        {groups.map(([l, list, tone], _i) => <span key={_i} className="today-chip"><i className={`ev-sw ${V(tone)}`} />{l} <b className="num">{list.length}</b></span>)}
        <span className="spacer" />
        {icon(open ? 'chevUp' : 'chevDown', 16)}
      </button>
      {open && <div className="today-pop" role="dialog" aria-label="Who is working today">
        {groups.map(([l, list, tone], _i) => <div key={_i} className="today-g">
            <span className="eyebrow"><i className={`ev-sw ${V(tone)}`} />{l} · {list.length}</span>
            {list.length ? list.map((a, _i) => <div key={_i} className="today-row"><span className="ev-av">{initials(a.name)}</span><span className="ev-t">{a.name}</span><span className="small muted">{detail(a)}</span></div>) : <span className="small muted">Nobody</span>}
          </div>)}
      </div>}
    </div>
  }

  // onOpen: action name. "Open schedule" calls it with no data-arg; a day or a
  // bar calls it with data-arg {"view":"day","date":<ts>}, so the handler is
  // (el) => S.nav('team', { tab: 'schedule', ...(S.arg(el) || {}) })
  function weekPreview({ onOpen }: any) {
    const state = S.state
    const me = S.currentUser(state)
    const people = state.analysts
    const today = startOfDay(state.now)
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart(today), i))
    const code = (aid?: any, ts?: any) => codeAt(state.schedule, people, aid, ts)
    const covOn = (ts?: any) => coverage(people.map((a) => code(a.id, ts)), isWeekend(ts))
    const short = days.filter((d) => !covOn(d).ok).length
    const dow = (new Date(today).getDay() + 6) % 7
    const onShift = (a?: any) => SHIFT_CODES[code(a.id, today)].kind === 'shift'
    const groups = [
      ['Online now', people.filter((a) => a.status === 'online'), 'E'],
      ['Onsite', people.filter((a) => onShift(a) && locationOn(a, dow) === 'Onsite'), 'M'],
      ['WFH', people.filter((a) => onShift(a) && locationOn(a, dow) === 'WFH'), 'ice'],
      ['On leave', people.filter((a) => ['PL', 'SL'].includes(code(a.id, today))), 'PL'],
    ]
    const bars = weekBars(days, people, code)
    const lanes = Math.min(PREVIEW_LANES, Math.max(0, ...bars.map((b) => b.lane + 1)))
    const hidden = days.map((_, i) => bars.filter((b) => b.lane >= PREVIEW_LANES && i >= b.start && i < b.start + b.span).length)
    return <div className="card cal cal-preview" data-tour="schedule">
      <div className="cal-head">
        <div className="stack" style={{ gap: "2px" }}>
          <h2>Schedule this week</h2>
          <span className="muted small">{new Date(days[0]).toLocaleDateString([], { month: 'short', day: 'numeric' })} – {new Date(days[6]).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
        </div>
        <span className="spacer" />
        <span className={`pill ${V(short ? 'crit' : 'good')}`}>{icon(short ? 'alert' : 'check', 12, { stroke: 2.4 })}{short ? `${short} day${short > 1 ? 's' : ''} short` : 'Fully covered'}</span>
        <button className="btn ghost sm" data-click={onOpen}>Open schedule {icon('arrowR', 14)}</button>
      </div>
      {todayDropdown(groups, (a) => {
        const c = code(a.id, today)
        return SHIFT_CODES[c].kind === 'shift' ? `${SHIFT_CODES[c].label} · ${locationOn(a, dow)}` : SHIFT_CODES[c].label
      })}
      <div className="cal-month">
        <div className="cal-dow">{days.map((d, _i) => <span key={_i}>{K(new Date(d).toLocaleDateString([], { weekday: 'short' }).slice(0, 2))}</span>)}</div>
        <div className="cal-week" style={sx(`${V(style({ gridTemplateRows: `32px repeat(${lanes}, 30px) minmax(44px, 1fr)` }))}`)}>
          {days.map((d, i) => {
            const cov = covOn(d)
            const working = people.filter((a) => SHIFT_CODES[code(a.id, d)].kind === 'shift').length
            return <button key={`d${V(d)}`} className={cls('cal-day', isWeekend(d) && 'we')} data-key={`d${V(d)}`} style={sx(`grid-column:${V(i + 1)};grid-row:1 / -1`)} data-click={onOpen} data-arg={JSON.stringify({ view: 'day', date: d })} aria-label={`${V(new Date(d).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }))}: ${V(working)} working, coverage ${V(cov.label)}${V(cov.ok ? '' : ', below minimum')}`}>
              <span className={cls('cal-num', sameDay(d, today) && 'today')}>{new Date(d).getDate()}</span>
              <span className="cal-cell-foot">
                {hidden[i] > 0 && <span className="cal-more">+{hidden[i]}</span>}
                <span className="cal-working"><b className="num">{working}</b> on</span>
                <span className={`cov ${V(cov.ok ? 'ok' : 'low')}`} title={cov.title}>{cov.label}{!cov.ok && ' ⚠'}</span>
              </span>
            </button>
          })}
          {bars.filter((b) => b.lane < PREVIEW_LANES).map((b, _i) => {
            const label = b.code === 'H' ? `Holiday · ${b.count} off` : `${first(b.name)} · ${b.code}`
            return <button key={`b${V(b.key)}`} className={cls('ev', b.code, b.aid === me.id && 'mine')} data-key={`b${V(b.key)}`} style={sx(`grid-column:${V(b.start + 1)} / span ${V(b.span)};grid-row:${V(b.lane + 2)}`)} title={b.code === 'H' ? label : `${b.name} · ${SHIFT_CODES[b.code].label}`} data-click={onOpen} data-arg={JSON.stringify({ view: 'day', date: days[b.start] })}>
              {b.code === 'H' ? <span className="ev-av">{icon('flag', 12)}</span> : avatar(b.name)}
              <span className="ev-t">{label}</span>
            </button>
          })}
        </div>
      </div>
    </div>
  }

  // ---------- Handlers ----------
  const u = () => S.ui(KEY)
  S.on({
    'cal.view': (el?: any) => S.set(u(), { view: el.dataset.v }),
    'cal.today': () => S.set(u(), { cursor: startOfDay(S.state.now) }),
    'cal.step': (el?: any) => {
      const c = u()
      const dir = Number(el.dataset.v)
      const d = new Date(c.cursor)
      if (c.view === 'month') { d.setDate(1); d.setMonth(d.getMonth() + dir) }
      else d.setDate(d.getDate() + dir * (c.view === 'week' ? 7 : 1))
      S.set(c, { cursor: startOfDay(d.getTime()) })
    },
    'cal.openDay': (el?: any) => S.set(u(), { cursor: Number(el.dataset.v), view: 'day' }),
    'cal.edit': (el?: any) => {
      const edit = S.arg(el)
      S.set(u(), { edit, pick: codeAt(S.state.schedule, S.state.analysts, edit.aid, edit.from) })
    },
    'cal.pick': (el?: any) => S.set(u(), { pick: el.dataset.v }),
    'cal.close': () => S.set(u(), { edit: null }),
    'cal.save': () => {
      const { edit, pick } = u()
      const a = S.state.analysts.find((x) => x.id === edit.aid)
      const days = Array.from({ length: edit.days }, (_, i) => addDays(edit.from, i))
      const fmt = (ts?: any) => new Date(ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
      S.dispatch({ type: 'setShift', items: days.map((ts) => ({ aid: a.id, ts, code: pick })) })
      S.dispatch({ type: 'toast', text: `${first(a.name)}: ${SHIFT_CODES[pick].label} on ${days.length > 1 ? `${days.length} days` : fmt(edit.from)}` })
      S.set(u(), { edit: null })
    },
    'cal.todayPop': () => S.togglePop('cal-today'),
  })

  Object.assign(S, { MIN, coverage, shiftCalendar, weekPreview })
})()
