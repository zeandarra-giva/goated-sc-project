// Ported from Scope Lite (js/components/workspace.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, attrs, icon, prio, slaPill } = S
  const { BREACH_REASONS, ESCALATION_TARGETS, HOUR, PRIORITIES, ROOT_CAUSES, computeAssist, deflection, initials, byId, codeInfo, fmtDateTime, fmtDur, fmtH, fmtTime, slaInfo } = S

  // <option> list for a select. items: strings, or [value, label] pairs.
  const options = (items?: any, cur?: any) => items.map((x, _i) => {
    const [v, l] = Array.isArray(x) ? x : [x, x]
    return <option key={_i} value={v} {...P(attrs({ selected: v === cur }))}>{l}</option>
  })
  const STATES = ['New', 'In Progress', 'Awaiting Customer', 'On Hold', 'Resolved']

  // ---------- Resolution Assist ----------
  // Deterministic: keyword overlap against resolved history picks similar
  // incidents; the resolution codes they used vote for the likely fix.
  // (Was the useAssist hook; it's a plain function of the current state.)
  function assist(desc?: any, hintCode?: any, excludeId?: any) {
    const st = S.state
    return computeAssist(st.history, st.codes, desc, hintCode, excludeId)
  }

  function resolutionAssist(ticket?: any, { compact }: any = {}) {
    const state = S.state
    const a = assist(ticket.desc, ticket.hintCode, ticket.id)
    const pending = state.approvals.find((x) => x.ticket === ticket.id)
    if (!a.top) return <div className="callout">No similar resolved incidents yet. Use the runbook library in Ticket Explorer.</div>
    const info = a.top.info
    const fixArg = JSON.stringify({ ticket: ticket.id, code: info.code, fix: info.fix })
    return <div className="stack lg">
      <div className="row">
        <span className="pill accent plain">{icon('spark', 12)}Resolution Assist</span>
        <span className="muted small">Rules-based match on {a.sample} similar resolved incidents. No AI, runs in your browser.</span>
      </div>
      <div className="callout accent" style={{ flexDirection: "column", gap: "6px" }}>
        <div className="row"><span className="eyebrow">Likely fix</span><span className="code-chip">{info.code}</span><span className="muted small">{Math.round(a.top.conf * 100)}% of matches</span></div>
        <b>{info.title}</b>
        <div className="small ink2">Typical resolution {fmtH(a.typicalRes)} · first-contact resolution {a.fcrRate == null ? '—' : Math.round(a.fcrRate * 100) + '%'}</div>
      </div>
      <div className="stack">
        <div className="section-title">Suggested next actions</div>
        <ol style={{ margin: "0", paddingLeft: "18px" }} className="stack small">
          <li>Confirm scope: is anyone else on <b>{ticket.businessApp}</b> affected? Check for a parent major incident.</li>
          <li>Follow <b>{info.runbook}</b> for {ROOT_CAUSES[info.cause].subs[info.sub].toLowerCase()}.</li>
          <li>{info.title}.</li>
          <li>Ask {ticket.caller} to confirm service is restored, then log the contact.</li>
        </ol>
      </div>
      {!compact && a.ranked.length > 1 && <div className="stack">
          <div className="section-title">Other candidate codes</div>
          {a.ranked.slice(1).map((r, _i) => <div key={r.code} className="row small" data-key={r.code}><span className="code-chip">{r.code}</span><span className="ink2">{r.info.title}</span><span className="spacer" /><span className="muted">{Math.round(r.conf * 100)}%</span></div>)}
        </div>}
      <div className="stack">
        <div className="section-title">Similar incidents</div>
        {a.similar.slice(0, compact ? 3 : 5).map((h, _i) => <div key={h.id} className="list-row small" data-key={h.id}>
            <span className="mono">{h.id}</span>
            <span className="ink2" style={{ flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.desc}</span>
            <span className="code-chip">{h.code}</span>
            <span className="num muted">{fmtH(h.resH)}</span>
          </div>)}
      </div>
      <div className="stack">
        <div className="section-title">Runbooks</div>
        <div className="row">
          <span className="pill plain">{icon('book', 12)}{info.runbook}</span>
          {a.ranked.slice(1).map((r, _i) => <span key={r.code} className="pill plain" data-key={r.code}>{icon('book', 12)}{r.info.runbook}</span>)}
        </div>
      </div>
      {info.automatable && <div className="callout" style={{ alignItems: "center", flexWrap: "wrap" }}>
          {icon('bolt')}
          <div className="stack" style={{ gap: "2px", flex: "1", minWidth: "180px" }}>
            <b>Automated fix available</b>
            <span className="small ink2">{info.fix}. Runs only after a manager approves it.</span>
          </div>
          {pending
            ? <span className={`pill ${V(pending.status === 'Approved' ? 'good' : pending.status === 'Rejected' ? 'crit' : 'warn')}`}>{pending.id} · {pending.status}</span>
            : state.role === 'lead'
              ? <button className="btn primary sm" data-click="ws.requestFix" data-arg={fixArg}>Propose fix</button>
              : <button className="btn primary sm" data-click="ws.requestFix" data-arg={fixArg}>Request approval</button>}
        </div>}
    </div>
  }

  // ---------- Ticket workspace (resolution steps, contact log, assist) ----------
  // onResolve: action name, called with the ticket id in el.dataset.v.
  function ticketWorkspace(ticket?: any, { onResolve }: any = {}) {
    const state = S.state
    // Contact form state, one per ticket (a fresh form like a new mount).
    const entry = S.ui('p:ws:entry:' + ticket.id, { channel: 'Phone', note: '' })
    const sla = slaInfo(ticket, state.now)
    const done = ticket.steps.filter((s) => s.done).length
    const canCopilot = S.canUseCopilot ? S.canUseCopilot(state) : state.role === 'lead' || state.copilot.config.access.analysts
    return <div className="stack lg">
      <div className="stack" style={{ gap: "6px" }}>
        <div className="row"><span className="mono">{ticket.id}</span>{prio(ticket.priority)}{slaPill(sla.status)}<span className="pill plain">{ticket.state}</span></div>
        <h3 style={{ font: "600 17px/1.3 var(--f-cond)" }}>{ticket.desc}</h3>
        <div className="small ink2">{ticket.businessApp} · {ticket.productGroup} · via {ticket.channel} · caller {ticket.caller}</div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: "10px" }}>
        {[
          ['SLA remaining', sla.remaining > 0 ? fmtDur(sla.remaining) : `Over by ${fmtDur(-sla.remaining)}`],
          ['Total age', fmtDur(state.now - ticket.openedAt)],
          ['In queue', fmtDur(state.now - ticket.queuedAt)],
          ['Assigned to', ticket.assignedTo ? byId[ticket.assignedTo].name : 'Unassigned'],
        ].map(([k, v], _i) => <div key={_i} className="stack" style={{ gap: "2px" }}><span className="eyebrow">{k}</span><b className="num">{v}</b></div>)}
      </div>
      {ticket.assignReason && <div className="small muted">Auto-assigned {ticket.assignedAt ? fmtTime(ticket.assignedAt) : ''} · {ticket.assignReason}</div>}

      <div className="stack">
        <div className="row"><div className="section-title">Resolution steps</div><span className="muted small">{done}/{ticket.steps.length} done</span></div>
        <div className="meter"><i style={sx(`width:${V((done / ticket.steps.length) * 100)}%;background:var(--good)`)} /></div>
        {ticket.steps.map((s, i) => <label key={i} className="check small"><Input type="checkbox" {...P(attrs({ checked: s.done }))} data-change="ws.step" data-v={ticket.id} data-i={i} />{s.label}</label>)}
      </div>

      <div className="stack">
        <div className="section-title">Customer contact log</div>
        {ticket.contacts.length === 0 && <div className="muted small">No contact logged yet. QA scoring expects at least one.</div>}
        {ticket.contacts.map((c, _i) => <div key={_i} className="list-row small" style={{ alignItems: "flex-start" }}>
            <span className="pill plain">{icon('phone', 11)}{c.channel}</span>
            <span style={{ flex: "1" }}>{c.note}</span>
            <span className="muted nowrap">{fmtDateTime(c.at)}</span>
          </div>)}
        <form className="row" data-submit="ws.contact" data-v={ticket.id}>
          <Select id={`ch-${V(ticket.id)}`} className="in sm" aria-label="Contact channel" data-change="ws.entry" data-k="channel" data-v={ticket.id}>
            {options(['Phone', 'Chat', 'Email', 'Teams call'], entry.channel)}
          </Select>
          <Input id={`note-${V(ticket.id)}`} className="in" style={{ flex: "1", minWidth: "160px" }} placeholder="What did you tell the customer?" value={entry.note} data-input="ws.entry" data-k="note" data-v={ticket.id} />
          <button className="btn sm" type="submit">Log contact</button>
        </form>
      </div>

      {canCopilot && <div className="callout accent" style={{ alignItems: "center", flexWrap: "wrap" }}>
          {icon('spark')}
          <div className="stack" style={{ gap: "2px", flex: "1", minWidth: "180px" }}>
            <b>Work this ticket with Copilot</b>
            <span className="small ink2">Steps from the published runbook, escalation contacts, similar incidents and a customer update draft.</span>
          </div>
          <button className="btn primary sm" data-click="ws.copilot" data-v={ticket.id}>Ask Copilot</button>
        </div>}
      <hr className="sep" />
      {resolutionAssist(ticket, { compact: true })}
      <hr className="sep" />
      <div className="row">
        <Select className="in" aria-label="Ticket state" data-change="ws.state" data-v={ticket.id} {...P(attrs({ 'data-onresolve': onResolve }))}>
          {options(STATES, ticket.state)}
        </Select>
        <span className="spacer" />
        <button className="btn primary" {...P(attrs({ 'data-click': onResolve }))} data-v={ticket.id}>{icon('check', 16)}Document & resolve</button>
      </div>
    </div>
  }

  // ---------- Resolution journey modal ----------
  const STEPS = [
    { id: 'detect', label: 'Detection', hint: 'What was reported' },
    { id: 'diag', label: 'Diagnosis', hint: 'Root cause' },
    { id: 'fix', label: 'Fix applied', hint: 'What you changed' },
    { id: 'valid', label: 'Validation', hint: 'Customer confirmed' },
    { id: 'close', label: 'Close', hint: 'Contact & code' },
  ]

  // The open modal's ticket and the caller's onClose action (set while rendering).
  let rj: any = { ticket: null, onClose: null }
  const rjKey = (ticket?: any) => 'p:rj:' + ticket.id
  const rjState = (ticket?: any) => S.ui(rjKey(ticket), () => {
    const a = assist(ticket.desc, ticket.hintCode, ticket.id)
    const guess = (a.top && a.top.info) || codeInfo(ticket.hintCode)
    return {
      step: 0,
      f: {
        symptom: ticket.desc,
        impact: 'Single user',
        cause: guess.cause,
        sub: guess.sub,
        diagNote: '',
        fix: guess.title,
        runbook: guess.runbook,
        newFix: false,
        validated: true,
        validNote: `${ticket.caller} confirmed service restored.`,
        fcr: ticket.channel === 'Phone' || ticket.channel === 'Chat',
        transfers: 0,
        escalatedTo: '',
        breachCode: '',
        deflectFlag: null,
        closeNote: '',
      },
    }
  })

  // Everything the modal derives from the form (was useMemo + inline consts).
  function derive(ticket?: any, f?: any) {
    const prefix = `${f.cause}-${f.sub}-`
    const same = S.state.codes.filter((c) => c.code.startsWith(prefix))
    let code
    if (same.length && !f.newFix) {
      const exact = same.find((c) => c.title === f.fix) || same[0]
      code = { ...exact, isNew: false }
    } else {
      const seq = String(same.length + 1).padStart(2, '0')
      code = { code: prefix + seq, cause: f.cause, sub: f.sub, title: f.fix, runbook: f.runbook || 'Runbook pending', automatable: false, isNew: true }
    }
    const breached = slaInfo(ticket, Date.now()).status === 'Breached'
    const escalated = Number(f.transfers) > 0
    const solver = byId[ticket.assignedTo]
    const category = `${ROOT_CAUSES[f.cause].label} › ${ROOT_CAUSES[f.cause].subs[f.sub]}`
    const ageH = (Date.now() - ticket.openedAt) / HOUR
    const overH = Math.max(0, ageH - PRIORITIES[ticket.priority].slaH)
    const resNowH = (Date.now() - (ticket.assignedAt || ticket.queuedAt)) / HOUR
    // Deflection: the rule suggests, the analyst confirms (null = follow the rule).
    const autoDeflect = deflection({ priority: ticket.priority, resH: resNowH, code: `${f.cause}-${f.sub}-01` })
    const isDeflect = f.deflectFlag === null ? !!autoDeflect : f.deflectFlag
    const deflectReason = isDeflect ? autoDeflect || 'Flagged by the resolving analyst' : null
    const valid = [f.symptom.trim(), f.cause && f.sub, f.fix.trim(), !f.validated ? f.validNote.trim() : true, (!breached || f.breachCode) && (!escalated || f.escalatedTo)]
    const canFinish = valid.every(Boolean)
    return { code, breached, escalated, solver, category, overH, autoDeflect, isDeflect, deflectReason, valid, canFinish }
  }

  function finish() {
    const ticket = rj.ticket
    const f = rjState(ticket).f
    const { code, category, breached, escalated } = derive(ticket, f)
    const start = ticket.assignedAt || ticket.queuedAt
    const now = Date.now()
    const span = Math.max(now - start, 10 * 60e3)
    const journey = [
      { stage: 'Detection', at: ticket.openedAt, note: `${f.symptom} Impact: ${f.impact}.` },
      { stage: 'Queued', at: ticket.queuedAt, note: `Auto-assigned to ${byId[ticket.assignedTo]?.name || 'analyst'}. ${ticket.assignReason}` },
      ...(Number(f.transfers) > 0 ? [{ stage: 'Transfer', at: start + span * 0.15, note: `Transferred ${f.transfers}× before resolution.` }] : []),
      { stage: 'Diagnosis', at: start + span * 0.4, note: `${ROOT_CAUSES[f.cause].label}: ${ROOT_CAUSES[f.cause].subs[f.sub]}. ${f.diagNote}`.trim() },
      { stage: 'Fix applied', at: start + span * 0.85, note: `${f.fix} (${f.runbook || 'no runbook'}).` },
      { stage: 'Validated', at: now, note: f.validated ? f.validNote : `Not confirmed by customer: ${f.validNote}` },
    ]
    S.dispatch({ type: 'resolve', id: ticket.id, code: { code: code.code, cause: code.cause, sub: code.sub, title: code.title, runbook: code.runbook, automatable: code.automatable }, journey, fcr: f.fcr, transfers: Number(f.transfers), validated: f.validated,
      diagNote: `${category}. ${f.diagNote}`.trim(),
      fixNote: `${f.fix} (${f.runbook || 'no runbook'}).`,
      breachCode: breached ? f.breachCode : null, escalatedTo: escalated ? f.escalatedTo : null, deflectFlag: f.deflectFlag })
    close()
  }

  // Closing forgets the form (React unmounted it) and tells the caller.
  function close(el?: any, ev?: any) {
    const onClose = rj.onClose
    if (rj.ticket) S.resetUi(rjKey(rj.ticket))
    rj = { ticket: null, onClose: null }
    if (onClose) S.call(onClose, el, ev)
    S.render()
  }

  // onClose: action name, called when the modal closes (cancel, Escape, scrim or resolved).
  function resolveModal(ticket?: any, { onClose }: any = {}) {
    rj = { ticket, onClose }
    const u = rjState(ticket)
    const { step, f } = u
    const a = assist(ticket.desc, ticket.hintCode, ticket.id)
    const { code, breached, escalated, solver, category, overH, autoDeflect, isDeflect, deflectReason, valid, canFinish } = derive(ticket, f)
    // Text and select fields: data-k names the field in the form.
    const field = (k?: any) => <>data-k="{k}"</>

    const footer = <><span className="muted small" style={{ marginRight: "auto", alignSelf: "center" }}>Every resolved ticket gets a resolution code. It feeds Ticket Explorer, QA scoring and Resolution Assist.</span>
      <button className="btn" data-click="ws.rjClose">Cancel</button>
      {step > 0 && <button className="btn" data-click="ws.rjGo" data-v={step - 1}>Back</button>}
      {step < STEPS.length - 1
        ? <button className="btn primary" {...P(attrs({ disabled: !valid[step] }))} data-click="ws.rjGo" data-v={step + 1}>Next: {STEPS[step + 1].label}</button>
        : <button className="btn primary" {...P(attrs({ disabled: !canFinish }))} data-click="ws.rjFinish">{icon('check', 16)}Resolve with {code.code}</button>}</>

    const body = <><div className="stepper">
        {STEPS.map((s, i) => <button key={i} className={i < step ? 'done' : i === step ? 'cur' : ''} data-click="ws.rjStep" data-v={i}>
            <b>{i + 1}. {s.label}</b>{s.hint}
          </button>)}
      </div>
      <div className="rj-context">
        <span><span className="eyebrow">Solved by</span><span className="row tight"><span className="avatar sm">{initials(solver?.name || '?')}</span>{solver?.name || 'Unassigned'}</span></span>
        <span><span className="eyebrow">Business application</span>{ticket.businessApp}</span>
        <span><span className="eyebrow">Problem category</span>{category}</span>
        <span><span className="eyebrow">SLA</span>{breached ? <span className="pill crit">Breached · +{fmtH(overH)}</span> : <span className="pill good">Within SLA</span>}</span>
      </div>

      {step === 0 && <div className="stack lg">
          <label className="field"><span>Symptom as reported and verified</span><TextArea id="rj-symptom" className="in" data-input="ws.rjField" {...P(field('symptom'))} value={V(f.symptom)} /></label>
          <label className="field" style={{ maxWidth: "280px" }}><span>Business impact</span>
            <Select id="rj-impact" className="in" data-change="ws.rjField" {...P(field('impact'))}>{options(['Single user', 'Team', 'Site', 'Enterprise-wide'], f.impact)}</Select>
          </label>
          <div className="small muted">Opened {fmtDateTime(ticket.openedAt)} via {ticket.channel}. Total age {fmtDur(Date.now() - ticket.openedAt)}.</div>
        </div>}
      {step === 1 && <div className="stack lg">
          <div className="form-grid">
            <label className="field"><span>Root cause category</span>
              <Select id="rj-cause" className="in" data-change="ws.rjCause">
                {options(Object.entries<any>(ROOT_CAUSES).map(([k, v]) => [k, v.label]), f.cause)}
              </Select>
            </label>
            <label className="field"><span>Subcategory</span>
              <Select id="rj-sub" className="in" data-change="ws.rjField" {...P(field('sub'))}>
                {options(Object.entries<any>(ROOT_CAUSES[f.cause].subs), f.sub)}
              </Select>
            </label>
          </div>
          <label className="field"><span>Diagnosis note <span className="hint">(optional)</span></span><TextArea id="rj-diag" className="in" data-input="ws.rjField" {...P(field('diagNote'))} placeholder="Logs checked, recent changes, what ruled other causes out" value={V(f.diagNote)} /></label>
          {a.top && <div className="callout accent small">{icon('spark', 16)}Resolution Assist suggests <b>{ROOT_CAUSES[a.top.info.cause].label} · {ROOT_CAUSES[a.top.info.cause].subs[a.top.info.sub]}</b> based on {a.sample} similar incidents.</div>}
        </div>}
      {step === 2 && <div className="stack lg">
          <label className="field"><span>Remedy / fix note <span className="hint">(action taken)</span></span><TextArea id="rj-fix" className="in" data-input="ws.rjField" {...P(field('fix'))} value={V(f.fix)} /></label>
          <label className="field" style={{ maxWidth: "360px" }}><span>Runbook followed</span><Input id="rj-runbook" className="in" value={f.runbook} data-input="ws.rjField" {...P(field('runbook'))} /></label>
          <label className="check small"><Input id="rj-new" type="checkbox" {...P(attrs({ checked: f.newFix }))} data-change="ws.rjField" {...P(field('newFix'))} />This is a new fix that no existing resolution code covers. Mint a new code.</label>
        </div>}
      {step === 3 && <div className="stack lg">
          <label className="check"><Input id="rj-valid" type="checkbox" {...P(attrs({ checked: f.validated }))} data-change="ws.rjField" {...P(field('validated'))} />Customer confirmed the service is restored</label>
          <label className="field"><span>{f.validated ? 'Validation note' : 'Why was it not confirmed? (required)'}</span><TextArea id="rj-validnote" className="in" data-input="ws.rjField" {...P(field('validNote'))} value={V(f.validNote)} /></label>
        </div>}
      {step === 4 && <div className="stack lg">
          <div className="form-grid">
            <label className="field"><span>First contact resolution</span>
              <Select id="rj-fcr" className="in" data-change="ws.rjFcr">{options([['yes', 'Yes, solved on first contact'], ['no', 'No']], f.fcr ? 'yes' : 'no')}</Select>
            </label>
            <label className="field"><span>Transfers before reaching you</span><Input id="rj-transfers" type="number" min="0" max="9" className="in" value={f.transfers} data-input="ws.rjField" {...P(field('transfers'))} /></label>
            <label className="field"><span>Escalation target resolver <span className="hint">{escalated ? '(required: ticket was transferred)' : '(only when transferred)'}</span></span>
              <Select id="rj-esc" className="in" data-change="ws.rjField" {...P(field('escalatedTo'))} {...P(attrs({ disabled: !escalated }))}>
                {options([['', escalated ? 'Choose a resolver group…' : 'Not escalated'], ...[...new Set(Object.values<any>(ESCALATION_TARGETS))]], escalated ? f.escalatedTo : '')}
              </Select>
            </label>
            <label className="field"><span>Breach reason code <span className="hint">{breached ? `(required: ${fmtH(overH)} over the ${PRIORITIES[ticket.priority].slaH}h SLA)` : '(only when the SLA is breached)'}</span></span>
              <Select id="rj-breach" className="in" data-change="ws.rjField" {...P(field('breachCode'))} {...P(attrs({ disabled: !breached }))}>
                {options([['', breached ? 'Why did it miss the SLA?' : 'SLA met: not needed'], ...Object.entries<any>(BREACH_REASONS).map(([k, v]) => [k, `${k} · ${v}`])], breached ? f.breachCode : '')}
              </Select>
            </label>
            <label className="field"><span>Deflection candidate <span className="hint">(could the Solution Center have resolved it at first contact?)</span></span>
              <Select id="rj-deflect" className="in" data-change="ws.rjDeflect">
                {options([['auto', `Suggested: ${autoDeflect ? 'Yes' : 'No'}`], ['yes', 'Yes, flag as deflection candidate'], ['no', 'No']], f.deflectFlag === null ? 'auto' : f.deflectFlag ? 'yes' : 'no')}
              </Select>
            </label>
          </div>
          <label className="field"><span>Close notes for the customer <span className="hint">(optional)</span></span><TextArea id="rj-close" className="in" data-input="ws.rjField" {...P(field('closeNote'))} value={V(f.closeNote)} /></label>
          <div className="stack">
            <div className="row"><span className="section-title">Resolution details</span><span className="muted small">saved to Ticket Explorer</span></div>
            <dl className="details">
              <dt>Solved by</dt><dd>{solver?.name || 'Unassigned'} · {solver?.group || 'Service Desk L2'}</dd>
              <dt>Problem category</dt><dd>{category}</dd>
              <dt>Business application</dt><dd>{ticket.businessApp}</dd>
              <dt>Diagnosis note</dt><dd>{`${category}. ${f.diagNote}`.trim()}</dd>
              <dt>Remedy / fix note</dt><dd>{f.fix} ({f.runbook || 'no runbook'})</dd>
              <dt>Breach reason</dt><dd>{breached ? (f.breachCode ? <><span className="pill crit">{f.breachCode}</span> {BREACH_REASONS[f.breachCode]} · +{fmtH(overH)}</> : <span style={{ color: "var(--crit)" }}>Required: choose a breach reason</span>) : <span className="muted">SLA met</span>}</dd>
              <dt>Deflection candidate</dt><dd>{isDeflect ? <><span className="pill accent">Yes</span> {deflectReason}</> : <span className="muted">No</span>}</dd>
              <dt>Escalation target</dt><dd>{escalated ? (f.escalatedTo ? `${f.escalatedTo} (${f.transfers} transfer${Number(f.transfers) > 1 ? 's' : ''})` : <span style={{ color: "var(--crit)" }}>Required: choose a resolver group</span>) : <span className="muted">Not escalated</span>}</dd>
            </dl>
          </div>
          <div className="callout good" style={{ alignItems: "center" }}>
            {icon('check')}
            <div className="stack" style={{ gap: "2px", flex: "1" }}>
              <div className="row"><span className="eyebrow">Resolution code</span><span className="code-chip" style={{ fontSize: "14px" }}>{code.code}</span>{code.isNew && <span className="pill warn">New code</span>}</div>
              <span className="small">{ROOT_CAUSES[f.cause].label} · {ROOT_CAUSES[f.cause].subs[f.sub]} — {code.title}</span>
            </div>
          </div>
          <div className="small muted">RES MTTR will be {fmtH((Date.now() - (ticket.assignedAt || ticket.queuedAt)) / HOUR)}, E2E MTTR {fmtH((Date.now() - ticket.openedAt) / HOUR)}.</div>
        </div>}</>

    return S.modal({ title: 'Resolution journey', sub: `${ticket.id} · ${ticket.desc}`, onClose: 'ws.rjClose', wide: true, footer, body })
  }

  // ---------- Handlers ----------
  const ticketOf = (id?: any) => S.state.tickets.find((t) => t.id === id)
  const setF = (patch?: any) => { const u = rjState(rj.ticket); S.set(u, { f: { ...u.f, ...patch } }) }
  S.on({
    'ws.requestFix': (el?: any) => {
      const { ticket, code, fix } = S.arg(el)
      S.dispatch({ type: 'requestFix', ticket, code, fix, by: S.currentUser(S.state).name })
    },
    'ws.step': (el?: any) => S.dispatch({ type: 'toggleStep', id: el.dataset.v, i: +el.dataset.i }),
    'ws.entry': (el?: any) => {
      const entry = S.ui('p:ws:entry:' + el.dataset.v)
      S.set(entry, { [el.dataset.k]: el.value })
    },
    'ws.contact': (el?: any) => {
      const id = el.dataset.v
      const entry = S.ui('p:ws:entry:' + id, { channel: 'Phone', note: '' })
      if (!entry.note.trim()) return
      S.dispatch({ type: 'addContact', id, entry: { ...entry, by: S.currentUser(S.state).name } })
      S.set(entry, { note: '' })
    },
    'ws.copilot': (el?: any) => S.nav('copilot', { ticket: el.dataset.v }),
    'ws.state': (el?: any, ev?: any) => {
      const t = ticketOf(el.dataset.v)
      if (!t) return
      if (el.value === 'Resolved') {
        // The select stays on the ticket's real state until the journey is done.
        el.value = t.state
        if (el.dataset.onresolve) S.call(el.dataset.onresolve, el, ev)
      } else S.dispatch({ type: 'setState', id: t.id, state: el.value })
    },
    'ws.rjClose': (el?: any, ev?: any) => close(el, ev),
    'ws.rjFinish': () => finish(),
    'ws.rjGo': (el?: any) => S.set(rjState(rj.ticket), { step: +el.dataset.v }),
    'ws.rjStep': (el?: any) => {
      const i = +el.dataset.v
      const u = rjState(rj.ticket)
      const { valid } = derive(rj.ticket, u.f)
      if (i <= u.step || valid.slice(0, i).every(Boolean)) S.set(u, { step: i })
    },
    'ws.rjField': (el?: any) => setF({ [el.dataset.k]: el.type === 'checkbox' ? el.checked : el.value }),
    'ws.rjCause': (el?: any) => setF({ cause: el.value, sub: Object.keys(ROOT_CAUSES[el.value].subs)[0] }),
    'ws.rjFcr': (el?: any) => setF({ fcr: el.value === 'yes' }),
    'ws.rjDeflect': (el?: any) => setF({ deflectFlag: el.value === 'auto' ? null : el.value === 'yes' }),
  })

  Object.assign(S, { assist, resolutionAssist, ticketWorkspace, resolveModal })
})()
