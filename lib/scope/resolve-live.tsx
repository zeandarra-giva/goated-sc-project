// Ported from Scope Lite (js/resolve-live.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon, ROOT_CAUSES, BREACH_REASONS } = S
  const qm = S.qm
  const Q = () => S.queue
  const STEPS = [
    { label: 'Detection', hint: 'What was reported' },
    { label: 'Diagnosis', hint: 'Root cause' },
    { label: 'Fix applied', hint: 'What you changed' },
    { label: 'Validation', hint: 'User confirmed' },
    { label: 'Close', hint: 'Code & copy' },
  ]
  const options = (items?: any, cur?: any) => items.map(([v, l], _i) => <option key={_i} value={v} {...P(attrs({ selected: String(v) === String(cur) }))}>{l}</option>)
  const words = (s?: any) => new Set(String(s || '').toLowerCase().match(/[a-z0-9]{4,}/g) || [])
  const ui = () => S.ui('lres', { n: null, step: 0, f: null })
  const ticket = () => { const n = ui().n; return n && Q().view().tickets.find((t) => t.n === n) }

  // Resolution Assist, rules only: resolved tickets whose short description shares words
  // with this one vote for their code.
  function suggest(t?: any, v?: any) {
    const mine = words(t.short)
    if (!mine.size) return null
    const votes = new Map()
    let sample = 0
    for (const x of v.tickets) {
      if (!x.res || x.n === t.n) continue
      const w = words(x.short)
      const both = [...mine].filter((k) => w.has(k)).length
      const sim = both / (mine.size + w.size - both || 1)
      if (sim < 0.25) continue
      sample++
      votes.set(x.res.code, (votes.get(x.res.code) || 0) + sim)
    }
    const top = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]
    const c = top && v.codes.find((k) => k.code === top[0] && !k.archived)
    return c ? { code: c, sample } : null
  }

  function start(n?: any) {
    const t = Q().view().tickets.find((x) => x.n === n)
    if (!t) return
    const sg = suggest(t, Q().view())
    const cause = sg ? sg.code.cause : Object.keys(ROOT_CAUSES)[0]
    S.set(ui(), {
      n, step: 0,
      f: {
        symptom: t.short || '', impact: 'Single user',
        cause, sub: sg ? sg.code.sub : Object.keys(ROOT_CAUSES[cause].subs)[0], diagNote: '',
        pick: sg ? sg.code.code : '', fix: '', runbook: '',
        validated: true, validNote: '', fcr: false, transfers: 0, escalatedTo: '', breachCode: '', closeNote: '',
      },
    })
  }

  function derive(t?: any, f?: any, v?: any) {
    const prefix = `${f.cause}-${f.sub}-`
    // Archived codes can't be picked, but keep their number so it's never reused.
    const all = v.codes.filter((c) => c.code.startsWith(prefix))
    const same = all.filter((c) => !c.archived)
    const picked = f.pick && same.find((c) => c.code === f.pick)
    const next = String(Math.max(0, ...all.map((c) => Number(c.code.slice(prefix.length)) || 0)) + 1).padStart(2, '0')
    const code = picked ? { ...picked, isNew: false } : { code: prefix + next, cause: f.cause, sub: f.sub, title: f.fix.trim(), runbook: f.runbook.trim(), isNew: true }
    const breached = t.inLatest && Q().health(t, v.settings).slaBreached
    const escalated = Number(f.transfers) > 0
    const category = `${ROOT_CAUSES[f.cause].label} › ${ROOT_CAUSES[f.cause].subs[f.sub]}`
    const valid = [!!f.symptom.trim(), !!(f.cause && f.sub), picked ? true : !!f.fix.trim(), f.validated || !!f.validNote.trim(), (!breached || !!f.breachCode) && (!escalated || !!f.escalatedTo.trim())]
    return { same, code, breached, escalated, category, valid, canFinish: valid.every(Boolean) }
  }

  // What the analyst pastes into ServiceNow's resolution fields.
  function snText(t?: any, r?: any) {
    return [
      `Resolution code: ${r.code} – ${r.title}`,
      `Root cause: ${r.category}`,
      r.symptom && `Symptom: ${r.symptom}${r.impact ? ` (impact: ${r.impact})` : ''}`,
      r.diagNote && `Diagnosis: ${r.diagNote}`,
      `Fix: ${r.fix || r.title}${r.runbook ? ` (runbook: ${r.runbook})` : ''}`,
      `Validated: ${r.validated ? 'yes' : 'no'}${r.validNote ? ` – ${r.validNote}` : ''}`,
      r.transfers > 0 && `Transfers: ${r.transfers}${r.escalatedTo ? `, escalated to ${r.escalatedTo}` : ''}`,
      r.breachCode && `SLA breach reason: ${r.breachCode} ${BREACH_REASONS[r.breachCode] || ''}`,
      r.closeNote && `Close notes: ${r.closeNote}`,
    ].filter(Boolean).join('\n')
  }
  const copy = (text?: any, ok?: any) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => S.dispatch({ type: 'toast', text: ok }), () => S.dispatch({ type: 'toast', text: "Couldn't copy; open the ticket and select the text instead" }))

  function modal() {
    const u = ui()
    const t = ticket()
    if (!t || !u.f) return ''
    const v = Q().view()
    const { step, f } = u
    const { same, code, breached, escalated, category, valid, canFinish } = derive(t, f, v)
    const sg = suggest(t, v)
    const k = (name?: any) => <>data-k="{name}"</>
    const owner = Q().owner(t)
    const footer = <><span className="muted small" style={{ marginRight: "auto", alignSelf: "center" }}>The code goes into Scope's library; copy it into ServiceNow when you resolve the ticket there.</span>
      <button className="btn" data-click="lres.close">Cancel</button>
      {step > 0 && <button className="btn" data-click="lres.go" data-v={step - 1}>Back</button>}
      {step < STEPS.length - 1
        ? <button className="btn primary" {...P(attrs({ disabled: !valid[step] }))} data-click="lres.go" data-v={step + 1}>Next: {STEPS[step + 1].label}</button>
        : <button className="btn primary" {...P(attrs({ disabled: !canFinish }))} data-click="lres.finish">{icon('check', 16)}Resolve with {code.code}</button>}</>
    const body = <><div className="stepper">{STEPS.map((s, i) => <button key={i} className={i < step ? 'done' : i === step ? 'cur' : ''} data-click="lres.go" data-v={i} {...P(attrs({ disabled: i > step && !valid.slice(0, i).every(Boolean) }))}><b>{i + 1}. {s.label}</b>{s.hint}</button>)}</div>
      <div className="rj-context">
        <span><span className="eyebrow">Owner</span>{owner ? Q().nameOf(owner) : 'Unassigned'}</span>
        <span><span className="eyebrow">Priority</span>{t.priority || '—'}</span>
        <span><span className="eyebrow">Problem category</span>{category}</span>
        <span><span className="eyebrow">Health</span>{breached ? <span className="pill crit">Past SLA</span> : <span className="pill good">Within SLA</span>}</span>
      </div>
      {step === 0 && <div className="stack lg">
        <label className="field"><span>Symptom as reported and verified</span><TextArea className="in" data-input="lres.f" {...P(k('symptom'))} value={V(f.symptom)} /></label>
        <label className="field" style={{ maxWidth: "280px" }}><span>Business impact</span><Select className="in" data-change="lres.f" {...P(k('impact'))}>{options(['Single user', 'Team', 'Site', 'Enterprise-wide'].map((x) => [x, x]), f.impact)}</Select></label>
        <div className="small muted">{t.group} · ServiceNow state {t.state} · opened {new Date(t.opened).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</div>
      </div>}
      {step === 1 && <div className="stack lg">
        <div className="form-grid">
          <label className="field"><span>Root cause category</span><Select className="in" data-change="lres.cause">{options(Object.entries<any>(ROOT_CAUSES).map(([c, x]) => [c, x.label]), f.cause)}</Select></label>
          <label className="field"><span>Subcategory</span><Select className="in" data-change="lres.sub">{options(Object.entries<any>(ROOT_CAUSES[f.cause].subs), f.sub)}</Select></label>
        </div>
        <label className="field"><span>Diagnosis note <span className="hint">(optional)</span></span><TextArea className="in" data-input="lres.f" {...P(k('diagNote'))} placeholder="What you checked, what ruled other causes out" value={V(f.diagNote)} /></label>
        {sg ? <div className="callout accent small">{icon('spark', 16)}<span>Resolution Assist: <b>{sg.code.code}</b> ({sg.code.title}) was used on {sg.sample} similar ticket{sg.sample > 1 ? 's' : ''}.</span></div>
          : <div className="muted small">{v.codes.length ? 'No similar resolved tickets yet.' : 'No resolution codes yet: the library grows from the team\'s own resolutions.'}</div>}
      </div>}
      {step === 2 && <div className="stack lg">
        {same.length > 0 && <label className="field"><span>Resolution code</span><Select className="in" data-change="lres.f" {...P(k('pick'))}>
          {options([['', `New code (${code.isNew ? code.code : `${f.cause}-${f.sub}-…`})`], ...same.map((c) => [c.code, `${c.code} · ${c.title} (used ${c.uses}×)`])], f.pick)}</Select></label>}
        {code.isNew ? <><label className="field"><span>Fix applied <span className="hint">(becomes the code's title)</span></span><TextArea className="in" data-input="lres.f" {...P(k('fix'))} placeholder="e.g. Reset the user's VPN profile and reissued the certificate" value={V(f.fix)} /></label>
          <label className="field" style={{ maxWidth: "360px" }}><span>Runbook or KB followed <span className="hint">(optional)</span></span><Input className="in" value={f.runbook} data-input="lres.f" {...P(k('runbook'))} /></label></>
          : <><div className="callout good small">{icon('check', 16)}<span><b>{code.code}</b> · {code.title}{code.runbook && <> · runbook {code.runbook}</>}</span></div>
          <label className="field"><span>What you did on this ticket <span className="hint">(optional)</span></span><TextArea className="in" data-input="lres.f" {...P(k('fix'))} value={V(f.fix)} /></label></>}
      </div>}
      {step === 3 && <div className="stack lg">
        <label className="check"><Input type="checkbox" {...P(attrs({ checked: f.validated }))} data-change="lres.f" {...P(k('validated'))} />The user confirmed the service is restored</label>
        <label className="field"><span>{f.validated ? 'Validation note (optional)' : 'Why was it not confirmed? (required)'}</span><TextArea className="in" data-input="lres.f" {...P(k('validNote'))} value={V(f.validNote)} /></label>
      </div>}
      {step === 4 && <div className="stack lg">
        <div className="form-grid">
          <label className="field"><span>First contact resolution</span><Select className="in" data-change="lres.f" {...P(k('fcr'))}>{options([['true', 'Yes'], ['false', 'No']], String(f.fcr))}</Select></label>
          <label className="field"><span>Transfers before reaching you</span><Input type="number" min="0" max="9" className="in" value={f.transfers} data-input="lres.f" {...P(k('transfers'))} /></label>
          <label className="field"><span>Escalated to <span className="hint">{escalated ? '(required: it was transferred)' : '(only when transferred)'}</span></span><Input className="in" value={f.escalatedTo} data-input="lres.f" {...P(k('escalatedTo'))} {...P(attrs({ disabled: !escalated }))} placeholder="Resolver group" /></label>
          <label className="field"><span>SLA breach reason <span className="hint">{breached ? '(required: past SLA)' : '(only when past SLA)'}</span></span><Select className="in" data-change="lres.f" {...P(k('breachCode'))} {...P(attrs({ disabled: !breached }))}>
            {options([['', breached ? 'Why did it miss the SLA?' : 'Not needed'], ...Object.entries<any>(BREACH_REASONS).map(([c, l]) => [c, `${c} · ${l}`])], breached ? f.breachCode : '')}</Select></label>
        </div>
        <label className="field"><span>Close notes <span className="hint">(optional)</span></span><TextArea className="in" data-input="lres.f" {...P(k('closeNote'))} value={V(f.closeNote)} /></label>
        <div className="callout good" style={{ alignItems: "center" }}>{icon('check')}
          <div className="stack" style={{ gap: "2px", flex: "1" }}>
            <div className="row"><span className="eyebrow">Resolution code</span><span className="code-chip" style={{ fontSize: "14px" }}>{code.code}</span>{code.isNew && <span className="pill warn">New code</span>}</div>
            <span className="small">{category} — {code.title || <span className="muted">add the fix on step 3</span>}</span>
          </div>
        </div>
      </div>}</>
    return S.modal({ title: 'Resolution journey', sub: `${t.n} · ${t.short}`, onClose: 'lres.close', wide: true, footer, body })
  }

  async function finish() {
    const u = ui()
    const t = ticket()
    if (!t) return
    const v = Q().view()
    const f = u.f
    const d = derive(t, f, v)
    if (!d.canFinish) return
    const res = {
      code: d.code.code, cause: f.cause, sub: f.sub, title: d.code.title, runbook: d.code.runbook || '', isNew: d.code.isNew, category: d.category,
      symptom: f.symptom.trim(), impact: f.impact, diagNote: f.diagNote.trim(), fix: f.fix.trim(),
      validated: !!f.validated, validNote: f.validNote.trim(), fcr: !!f.fcr, transfers: Number(f.transfers) || 0,
      escalatedTo: d.escalated ? f.escalatedTo.trim() : '', breachCode: d.breached ? f.breachCode : '', closeNote: f.closeNote.trim(),
    }
    if (!(await qm.send({ type: 'ticketTag', n: t.n, tag: 'Resolved', res }))) return
    S.set(u, { n: null, f: null, step: 0 })
    copy(snText(t, res), `${t.n} resolved with ${res.code}. Notes copied for ServiceNow`)
  }

  S.liveResolve = { modal, start, snText, BREACH_REASONS }
  S.on({
    'lres.open': (el?: any) => start(el.dataset.v),
    'lres.close': () => S.set(ui(), { n: null, f: null, step: 0 }),
    'lres.go': (el?: any) => S.set(ui(), { step: Number(el.dataset.v) }),
    'lres.f': (el?: any) => {
      const u = ui()
      const val = el.type === 'checkbox' ? el.checked : el.dataset.k === 'fcr' ? el.value === 'true' : el.value
      u.f = { ...u.f, [el.dataset.k]: val }
      S.render()
    },
    'lres.cause': (el?: any) => { const u = ui(); S.set(u, { f: { ...u.f, cause: el.value, sub: Object.keys(ROOT_CAUSES[el.value].subs)[0], pick: '' } }) },
    'lres.sub': (el?: any) => { const u = ui(); S.set(u, { f: { ...u.f, sub: el.value, pick: '' } }) },
    'lres.finish': () => finish(),
    'lres.copy': (el?: any) => { const t = Q().view().tickets.find((x) => x.n === el.dataset.v); if (t && t.res) copy(snText(t, t.res), 'Resolution copied for ServiceNow') },
  })
})()
