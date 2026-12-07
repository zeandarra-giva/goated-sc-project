// Ported from Scope Lite (js/pages/knowledge-base.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon, ROOT_CAUSES } = S
  const qm = { me: () => S.qm.me(), send: (e?: any) => S.qm.send(e) } // qm.js loads after the pages
  const Q = () => S.queue
  const DAY = 864e5
  const top = () => S.ui('p:kb', () => ({ show: S.route.code && (codes().find((c) => c.code === S.route.code) || {}).archived ? 'archived' : 'active', q: '', cause: '', open: S.route.code || null, form: null })) // { code } opens that code (from Copilot)
  const options = (items?: any, cur?: any) => items.map(([v, l], _i) => <option key={_i} value={v} {...P(attrs({ selected: String(v) === String(cur) }))}>{l}</option>)
  const catOf = (c?: any) => { const r = ROOT_CAUSES[c.cause]; return r ? `${r.label} › ${r.subs[c.sub] || c.sub}` : `${c.cause} › ${c.sub}` }
  const uses30 = (c?: any, now?: any) => c.tickets.filter((t) => t.at >= now - 30 * DAY).length
  const codes = () => Q().view().codes
  const find = (code?: any) => codes().find((c) => c.code === code)

  // The next free number for CAUSE-SUB (archived codes keep theirs, so it's never reused).
  function nextCode(cause?: any, sub?: any) {
    const prefix = `${cause}-${sub}-`
    const n = Math.max(0, ...codes().filter((c) => c.code.startsWith(prefix)).map((c) => Number(c.code.slice(prefix.length)) || 0)) + 1
    return prefix + String(n).padStart(2, '0')
  }

  // What an analyst pastes into ServiceNow or Teams.
  const text = (c?: any) => [`${c.code} – ${c.title}`, `Category: ${catOf(c)}`, c.steps && `Steps:\n${c.steps}`, c.runbook && `Runbook / KB: ${c.runbook}`].filter(Boolean).join('\n')

  let lastRouteCode: any = null
  function page() {
    const q = Q()
    if (!q || !qm.me()) return <div className="card"><div className="card-b empty">Sign in from the team roster to see the resolution codes.</div></div>
    const u = top()
    // A notification (or any link) asking for a code opens it, even when the page was open before.
    if (S.route.code && S.route.code !== lastRouteCode) { lastRouteCode = S.route.code; const c = codes().find((x) => x.code === S.route.code); if (c) Object.assign(u, { open: c.code, show: c.archived ? 'archived' : 'active', q: '', cause: '' }) }
    if (!S.route.code) lastRouteCode = null
    const now = Date.now()
    const all = codes()
    const active = all.filter((c) => !c.archived)
    const archived = all.length - active.length
    const used30 = active.filter((c) => uses30(c, now) > 0).length
    const idle = active.filter((c) => !uses30(c, now)).length
    const needle = u.q.trim().toLowerCase()
    const rows = all
      .filter((c) => (u.show === 'archived' ? c.archived : !c.archived))
      .filter((c) => !u.cause || c.cause === u.cause)
      .filter((c) => !needle || [c.code, c.title, c.steps, c.runbook, catOf(c)].some((x) => String(x || '').toLowerCase().includes(needle)))
      .sort((a, b) => uses30(b, now) - uses30(a, now) || b.uses - a.uses || a.code.localeCompare(b.code))
    const cur = u.open && find(u.open)
    return <div className="stack lg">
      <section className="grid g-kpi">
        {S.kpi({ label: 'Active codes', icon: 'code', value: active.length, foot: `${archived} archived`,
          info: <><span>Codes the team can pick when resolving a ticket: logged on this page or made in a resolution journey.</span><span>Archived codes are hidden from the resolution journey but kept, with their history and the tickets that used them.</span></> })}
        {S.kpi({ label: 'Used in the last 30 days', icon: 'check', tone: 'navy', value: used30, unit: ` of ${active.length}`, foot: `${active.reduce((n, c) => n + uses30(c, now), 0)} resolutions with a code`,
          info: <><span>Active codes saved on at least one ticket resolved in Scope in the last 30 days (Resolve with code on the ticket).</span><span>Tickets resolved in ServiceNow without going through Scope don't count.</span></> })}
        {S.kpi({ label: 'Not used in 30 days', icon: 'clock', value: idle, foot: idle ? 'Worth a look: still needed, or archive it?' : 'Every active code is in use',
          info: <span>Active codes nobody has resolved a ticket with in the last 30 days, including new codes not used yet.</span> })}
      </section>
      <section className="card kb-codes" data-fill="vh">
        <div className="card-h"><h2>Resolution codes</h2>
          {S.seg([{ id: 'active', label: `Active (${active.length})` }, { id: 'archived', label: `Archived (${archived})` }], u.show, 'kb.show')}
          <span className="spacer" />
          <div className="kb-search">{icon('search', 15)}<Input type="search" placeholder="Search code, fix, steps" value={u.q} data-input="kb.q" aria-label="Search resolution codes" /></div>
          <Select className="in sm" data-change="kb.cause" aria-label="Category"><option value="">All categories</option>{options(Object.entries<any>(ROOT_CAUSES).map(([k, r]) => [k, r.label]), u.cause)}</Select>
          {missingStandard().length > 0 && <button className="btn sm" data-click="kb.standard" title={`Adds ${missingStandard().map((c) => c.code).join(', ')}`}>{icon('download', 14)}Add {missingStandard().length} standard code{missingStandard().length === 1 ? '' : 's'}</button>}
          <button className="btn sm primary" data-click="kb.new">{icon('plus', 14)}Log a code</button>
        </div>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>Code</th><th>Fix</th><th>Category</th><th className="r">Uses (30d)</th><th className="r">All time</th><th>Last used</th><th /></tr></thead>
          <tbody>{rows.map((c, _i) => <tr key={c.code} className={cls('click', u.open === c.code && 'sel')} data-click="kb.open" data-v={c.code} data-key={c.code}>
            <td><span className="code-chip">{c.code}</span></td>
            <td className="kb-fix"><div>{c.title}</div>{c.runbook && <div className="small muted">{icon('doc', 12)} {c.runbook}</div>}</td>
            <td className="small ink2 kb-cat">{catOf(c)}</td>
            <td className="r num">{uses30(c, now) || <span className="muted">0</span>}</td>
            <td className="r num">{c.uses || <span className="muted">0</span>}</td>
            <td className="small nowrap">{c.lastUsed ? q.fmtWhen(c.lastUsed) : <span className="muted">Never</span>}</td>
            <td className="r nowrap">
              <button className="btn ghost sm" data-click="kb.copy" data-v={c.code} title="Copy for ServiceNow" aria-label={`Copy ${V(c.code)}`}>{icon('copy', 13)}</button>
              {c.archived ? <button className="btn sm" data-click="kb.archive" data-v={c.code} data-a="0">{icon('refresh', 13)}Restore</button>
                : <><button className="btn ghost sm" data-click="kb.edit" data-v={c.code} title="Edit" aria-label={`Edit ${V(c.code)}`}>{icon('edit', 13)}</button><button className="btn ghost sm" data-click="kb.archive" data-v={c.code} data-a="1" title="Archive" aria-label={`Archive ${V(c.code)}`}>{icon('folder', 13)}</button></>}
            </td></tr>)}</tbody></table>
          {!rows.length && <div className="empty">{needle || u.cause ? 'No codes match.'
            : u.show === 'archived' ? 'No archived codes.'
            : <>No resolution codes yet. Use <b>Add standard codes</b> for the {S.RESOLUTION_CODES.length} standard ones, or <b>Log a code</b> to add the team's own; codes made while resolving a ticket show up here too.</>}</div>}
        </div>
      </section>
      {cur && drawer(cur)}
      {formModal()}
    </div>
  }

  function drawer(c?: any) {
    const q = Q()
    const made = c.log.some((l) => l.what === 'logged') ? 'Logged' : 'First used'
    const hist = [{ what: made === 'Logged' ? 'logged' : 'made it in a resolution journey', by: c.by, at: c.at, note: '' }, ...c.log.filter((l) => l.what !== 'logged')].sort((a, b) => b.at - a.at)
    S.drawer({
      className: 'kb-drawer', onClose: 'kb.close',
      title: <><span className="row tight"><span className="code-chip" style={{ fontSize: "13px" }}>{c.code}</span>{c.archived && <span className="pill">Archived</span>}</span><h2 className="drawer-title">{c.title}</h2></>,
      sub: <span className="muted small">{catOf(c)}</span>,
      actions: <><button className="btn ghost sm" data-click="kb.copy" data-v={c.code}>{icon('copy', 14)}Copy</button>
        {c.archived ? <button className="btn sm" data-click="kb.archive" data-v={c.code} data-a="0">{icon('refresh', 14)}Restore</button>
          : <><button className="btn sm" data-click="kb.edit" data-v={c.code}>{icon('edit', 14)}Edit</button><button className="btn ghost sm" data-click="kb.archive" data-v={c.code} data-a="1">{icon('folder', 14)}Archive</button></>}</>,
      body: <div className="stack lg">
        {c.archived && <div className="callout small">{icon('info', 16)}<span>Archived by {q.nameOf(c.archivedBy)}, {q.fmtWhen(c.archivedAt)}. It can't be picked when resolving a ticket. Restore it to use it again.</span></div>}
        <div className="stack" style={{ gap: "6px" }}><span className="eyebrow">Steps</span>{c.steps ? <div className="ho-body">{c.steps}</div> : <span className="muted small">No steps yet. {!c.archived && <button className="btn ghost sm" data-click="kb.edit" data-v={c.code}>Add them</button>}</span>}</div>
        <dl className="qm-dl">
          <dt>Runbook / KB</dt><dd>{c.runbook || <span className="muted">—</span>}</dd>
          <dt>{made}</dt><dd>{c.by ? `${q.nameOf(c.by)}, ${q.fmtWhen(c.at)}` : '—'}</dd>
          {c.editBy && <><dt>Last edited</dt><dd>{q.nameOf(c.editBy)}, {q.fmtWhen(c.editAt)}</dd></>}
          <dt>Used</dt><dd>{c.uses} ticket{c.uses === 1 ? '' : 's'}{c.lastUsed ? `, last ${q.fmtWhen(c.lastUsed)}` : ''}</dd>
        </dl>
        <div className="stack" style={{ gap: "6px" }}><span className="eyebrow">Tickets resolved with it ({c.tickets.length})</span>
          {c.tickets.length ? <><table className="tbl qm-compact"><thead><tr><th>Ticket</th><th>By</th><th>When</th></tr></thead><tbody>{c.tickets.slice(0, 25).map((t, _i) => <tr key={t.n} data-key={t.n}>
            <td><span className="mono">{t.n}</span><div className="small ink2">{t.short || '—'}</div></td>
            <td className="small nowrap">{q.nameOf(t.by)}</td><td className="small nowrap">{q.fmtWhen(t.at)}</td></tr>)}</tbody></table>
            {c.tickets.length > 25 && <span className="muted small">Showing the latest 25.</span>}</>
            : <span className="muted small">Not used on a ticket yet.</span>}</div>
        <div className="stack" style={{ gap: "6px" }}><span className="eyebrow">History</span>
          <ul className="kb-hist">{hist.map((h, _i) => <li key={_i}><b>{q.nameOf(h.by)}</b> {h.what} · <span className="muted">{q.fmtWhen(h.at)}</span>{h.note && <div className="small ink2">{h.note}</div>}</li>)}</ul></div>
      </div>,
    })
    return ''
  }

  // Log a code / Edit a code.
  function formModal() {
    const f = top().form
    if (!f) return ''
    const editing = !!f.code
    const code = editing ? f.code : nextCode(f.cause, f.sub)
    const bad = f.tried && !f.title.trim()
    S.modal({
      title: editing ? `Edit ${f.code}` : 'Log a resolution code',
      sub: editing ? 'Changes show for everyone straight away. Tickets already resolved keep this code.' : 'For a fix the team uses again and again. Anyone on the team can pick it when resolving a ticket.',
      onClose: 'kb.formClose',
      body: <div className="stack lg">
        <div className="form-grid">
          <label className="field"><span>Category</span><Select className="in" data-change="kb.fCause" {...P(attrs({ disabled: editing }))}>{options(Object.entries<any>(ROOT_CAUSES).map(([k, r]) => [k, r.label]), f.cause)}</Select></label>
          <label className="field"><span>Subcategory</span><Select className="in" data-change="kb.fSub" {...P(attrs({ disabled: editing }))}>{options(Object.entries<any>(ROOT_CAUSES[f.cause].subs), f.sub)}</Select></label>
        </div>
        <div className="row tight"><span className="eyebrow">Code</span><span className="code-chip" style={{ fontSize: "14px" }}>{code}</span>{!editing && <span className="muted small">next free number in {ROOT_CAUSES[f.cause].label} › {ROOT_CAUSES[f.cause].subs[f.sub]}</span>}</div>
        <label className="field"><span>Fix <span className="hint">(one line: what resolves it)</span></span><Input className={cls('in', bad && 'err')} maxLength="200" value={f.title} data-input="kb.f" data-k="title" placeholder="e.g. Reset the VPN client profile and reissue the certificate" data-autofocus />
          {bad && <span className="small" style={{ color: "var(--crit)" }}>Say what the fix is.</span>}</label>
        <label className="field"><span>Steps <span className="hint">(optional: how to apply it, one per line)</span></span><TextArea className="in" rows="6" maxLength="4000" data-input="kb.f" data-k="steps" placeholder="1. Check …&#10;2. Run …&#10;3. Confirm with the user …" value={V(f.steps)} /></label>
        <label className="field"><span>Runbook or KB article <span className="hint">(optional)</span></span><Input className="in" maxLength="300" value={f.runbook} data-input="kb.f" data-k="runbook" placeholder="KB number or title" /></label>
        {editing && <label className="field"><span>What changed <span className="hint">(optional, shown in the history)</span></span><Input className="in" maxLength="300" value={f.note} data-input="kb.f" data-k="note" /></label>}
      </div>,
      footer: <><button className="btn ghost" data-click="kb.formClose">Cancel</button><button className="btn primary" data-click="kb.save">{icon('check', 15)}{editing ? 'Save changes' : `Log ${code}`}</button></>,
    })
    return ''
  }

  // Standard codes not in the library yet (archived ones count as there).
  const missingStandard = () => (S.RESOLUTION_CODES || []).filter((c) => !find(c.code))
  async function addStandard() {
    const list = missingStandard()
    if (!list.length) return
    let n = 0
    for (const c of list) {
      const steps = (S.RUNBOOK_STEPS.default || []).map((s, i) => `${i + 1}. ${s === 'Apply runbook fix' ? `Apply the fix: ${c.fix || c.title}` : s}`).join('\n')
      if (await qm.send({ type: 'codeSave', mode: 'new', code: c.code, cause: c.cause, sub: c.sub, title: c.title, steps, runbook: c.runbook || '', note: 'Standard code' })) n++
      else break
    }
    S.dispatch({ type: 'toast', text: n ? `Added ${n} standard code${n === 1 ? '' : 's'} to the library` : "Couldn't add the standard codes" })
  }

  async function save() {
    const u = top()
    const f = u.form
    if (!f) return
    if (!f.title.trim()) { S.set(u, { form: { ...f, tried: true } }); return }
    const editing = !!f.code
    const code = editing ? f.code : nextCode(f.cause, f.sub)
    const e = { type: 'codeSave', mode: editing ? 'edit' : 'new', code, cause: f.cause, sub: f.sub, title: f.title.trim(), steps: f.steps.trim(), runbook: f.runbook.trim(), note: (f.note || '').trim() }
    if (!(await qm.send(e))) return
    const c = find(code)
    const me = qm.me()
    if (!editing && c && c.by !== me.soeid) { S.dispatch({ type: 'toast', tone: 'crit', text: `Someone logged ${code} a moment ago. Check it's not the same fix, then try again.` }); S.set(u, { form: { ...f, tried: false } }); return }
    S.set(u, { form: null, open: code, show: 'active' })
    S.dispatch({ type: 'toast', text: editing ? `${code} saved. The team has been notified.` : `${code} logged and the team has been notified. They can pick it when resolving a ticket` })
  }

  const copy = (c?: any) => (navigator.clipboard ? navigator.clipboard.writeText(text(c)) : Promise.reject()).then(() => S.dispatch({ type: 'toast', text: `${c.code} copied` }), () => S.dispatch({ type: 'toast', text: "Couldn't copy; select the text instead" }))

  S.pages.kb = () => page()
  S.on({
    'kb.show': (el?: any) => S.set(top(), { show: el.dataset.v }),
    'kb.q': (el?: any) => S.set(top(), { q: el.value }),
    'kb.cause': (el?: any) => S.set(top(), { cause: el.value }),
    'kb.open': (el?: any) => S.set(top(), { open: el.dataset.v }),
    'kb.close': () => S.set(top(), { open: null }),
    'kb.copy': (el?: any) => { const c = find(el.dataset.v); if (c) copy(c) },
    'kb.new': () => {
      const u = top()
      const cause = u.cause || Object.keys(ROOT_CAUSES)[0]
      S.set(u, { form: { code: null, cause, sub: Object.keys(ROOT_CAUSES[cause].subs)[0], title: '', steps: '', runbook: '', note: '', tried: false } })
    },
    'kb.edit': (el?: any) => {
      const c = find(el.dataset.v)
      if (!c || !ROOT_CAUSES[c.cause]) return
      S.set(top(), { form: { code: c.code, cause: c.cause, sub: c.sub, title: c.title || '', steps: c.steps || '', runbook: c.runbook || '', note: '', tried: false } })
    },
    'kb.formClose': () => S.set(top(), { form: null }),
    'kb.fCause': (el?: any) => { const u = top(); S.set(u, { form: { ...u.form, cause: el.value, sub: Object.keys(ROOT_CAUSES[el.value].subs)[0] } }) },
    'kb.fSub': (el?: any) => { const u = top(); S.set(u, { form: { ...u.form, sub: el.value } }) },
    'kb.f': (el?: any) => { const u = top(); u.form = { ...u.form, [el.dataset.k]: el.value }; if (el.dataset.k === 'title' && u.form.tried) S.render() },
    'kb.save': () => save(),
    'kb.standard': () => addStandard(),
    'kb.archive': async (el?: any) => {
      const on = el.dataset.a === '1'
      if (await qm.send({ type: 'codeArchive', code: el.dataset.v, archived: on })) S.dispatch({ type: 'toast', text: on ? `${el.dataset.v} archived and the team notified. It's hidden when resolving tickets; restore it from Archived` : `${el.dataset.v} restored. The team has been notified.` })
    },
  })
})()
