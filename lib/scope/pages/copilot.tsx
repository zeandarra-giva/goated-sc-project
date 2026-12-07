// Ported from Scope Lite (js/pages/copilot.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon } = S
  const R = () => S.copilotRules
  const Q = () => S.queue
  const MAX_CHATS = 40
  const isLead = () => ((S.qm.me && S.qm.me()) || {}).accessRole === 'Lead'
  const meId = () => ((S.qm.me && S.qm.me()) || {}).soeid || ''

  // Everyone on the team can use it (kept for older pages that ask).
  S.canUseCopilot = () => true

  // ---------- Chats, saved per person ----------
  // chat: { id, title, at, ticket, msgs: [{ id, q, tk }] } (tk: the ticket it was about)
  const KEY = () => `scope-copilot-chats:${meId()}`
  let cache: any = { key: null, list: [] }
  function chats() {
    if (cache.key !== KEY()) {
      let list: any = []
      try { list = JSON.parse(S.storage.get(KEY(), '[]')) || [] } catch { list = [] }
      cache = { key: KEY(), list: Array.isArray(list) ? list.filter((c) => c && c.id && Array.isArray(c.msgs)) : [] }
    }
    return cache.list
  }
  function saveChats(list?: any) {
    cache = { key: KEY(), list: list.slice(0, MAX_CHATS) }
    S.storage.set(KEY(), JSON.stringify(cache.list))
  }
  const ui = () => S.ui('cp', { active: null, routeKey: null })
  const current = () => chats().find((c) => c.id === ui().active) || null

  function ask(text?: any, ticket?: any) {
    const q = String(text || '').trim()
    if (!q) return
    const u = ui()
    let c = current()
    const named = (q.toUpperCase().match(/\bINC\d{7,}\b/) || [])[0]
    // A ticket handed over from another page starts its own chat.
    if (!c || (ticket && c.ticket !== ticket)) c = { id: S.uid('ch'), title: '', at: 0, ticket: null, msgs: [] }
    const tk = named || ticket || c.ticket
    const ans = R().ask(q, { ticket: tk })
    const next = {
      ...c,
      title: c.title || (q.length > 60 ? `${q.slice(0, 59)}…` : q),
      at: Date.now(),
      ticket: ans.ticket ? ans.ticket.n : named ? null : c.ticket,
      msgs: [...c.msgs, { id: S.uid('m'), q, tk: tk || null }],
    }
    saveChats([next, ...chats().filter((x) => x.id !== c.id)])
    S.set(u, { active: next.id })
  }
  // Answers, worked out again from today's codes (cached until the shared log changes).
  let answers: any = { v: null, map: new Map() }
  function answerFor(m?: any) {
    const v = Q().view()
    if (answers.v !== v) answers = { v, map: new Map() }
    if (!answers.map.has(m.id)) answers.map.set(m.id, R().ask(m.q, { ticket: m.tk }))
    return answers.map.get(m.id)
  }
  let scrolled = ''
  function scrollDown() {
    const log = document.querySelector('.cp-log')
    const c = current()
    const sig = c ? `${c.id}:${c.msgs.length}` : ''
    if (log && scrolled !== sig) { scrolled = sig; log.scrollTop = log.scrollHeight }
  }
  const when = (at?: any) => {
    const d = new Date(at)
    return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' })
  }
  function chatList() {
    const list = chats()
    const active = ui().active
    return <div className="stack" style={{ gap: "2px" }}>
      {!list.length && <span className="muted small cp-side-empty">Your chats appear here. They're kept in this browser, for you only.</span>}
      {list.map((c, _i) => <div key={c.id} className="cp-thread-row" data-key={c.id}>
        <button className="cp-thread" {...P(attrs({ 'aria-current': c.id === active ? 'true' : null }))} data-click="cp.pick" data-v={c.id}>
          {icon(c.ticket ? 'clip' : 'msg', 14)}
          <span className="stack" style={{ gap: "0", minWidth: "0", flex: "1" }}>
            <span className="cp-thread-t">{c.title}</span>
            <span className="muted small">{c.msgs.length} question{c.msgs.length === 1 ? '' : 's'} · {when(c.at)}{c.ticket ? <> · <span className="mono">{c.ticket}</span></> : ''}</span>
          </span>
        </button>
        <button className="icon-btn cp-thread-x" data-click="cp.del" data-v={c.id} aria-label="Delete this chat" title="Delete this chat">{icon('trash', 13)}</button>
      </div>)}
    </div>
  }

  // Can I resolve this ticket from here? Its owner or a lead, while it's open in the queue.
  function canResolve(t?: any) {
    if (!t || !S.liveResolve || !Q().isOpen(t) || !t.inLatest) return false
    const me = S.qm.me()
    return !!me && (Q().owner(t) === me.soeid || isLead())
  }

  function codeCard(x?: any, ticket?: any) {
    const q = Q()
    const c = x.code
    const now = Date.now()
    const n30 = R().uses30(c, now)
    const why = [
      x.hits.length && <>matched <b>{x.hits.join('/').split('/').join(', ')}</b></>,
      x.similarN > 0 && !x.exact && <>{x.similarN} similar resolved ticket{x.similarN === 1 ? '' : 's'} used it</>,
    ].filter(Boolean)
    return <div key={c.code} className="cp-code" data-key={c.code}>
      <div className="row tight" style={{ flexWrap: "wrap" }}>
        <span className="code-chip" style={{ fontSize: "13px" }}>{c.code}</span><b>{c.title}</b>
        {x.conf && <span className={cls('pill', x.conf === 'High' ? 'good' : x.conf === 'Medium' ? 'warn' : '')} title="How closely it matches: words in the code, and how the team resolved similar tickets">{x.conf} match</span>}
        {c.archived && <span className="pill">Archived</span>}
      </div>
      <div className="small muted">{R().catLabel(c)} · used {c.uses}× ({n30} in 30 days){c.runbook && <> · {icon('doc', 12)} {c.runbook}</>}</div>
      {c.steps ? <div className="ho-body small">{c.steps}</div> : <div className="small muted">No steps written for this code yet.</div>}
      {why.length > 0 && <div className="small ink2">{icon('info', 12)} Why: {why.map((w, i) => <Fragment key={i}>{i ? ' · ' : ''}{w}</Fragment>)}</div>}
      {x.similar.length > 0 && <div className="small cp-similar"><span className="muted">{x.exact ? 'Recent tickets:' : 'Similar:'}</span> {x.similar.map((t, _i) => <span key={_i} className="nowrap"><span className="mono">{t.n}</span> <span className="ink2">{t.short || ''}</span></span>)}</div>}
      <div className="row tight">
        <button className="btn ghost sm" data-click="cp.copy" data-v={c.code}>{icon('copy', 13)}Copy</button>
        <button className="btn ghost sm" data-click="cp.openCode" data-v={c.code}>{icon('book', 13)}Open in Knowledge Base</button>
        {!c.archived && canResolve(ticket) && <button className="btn sm primary" data-click="cp.resolve" data-v={ticket.n} data-code={c.code}>{icon('check', 13)}Resolve {ticket.n} with it</button>}
      </div>
    </div>
  }

  function answer(a?: any) {
    const q = Q()
    const t = a.ticket
    return <div className="cp-body">
      {t && <div className="small muted">{icon('clip', 12)} <span className="mono">{t.n}</span> · {t.priority || ''} · {q.owner(t) ? q.nameOf(q.owner(t)) : 'Unassigned'} · {t.tag}</div>}
      <p>{a.text}</p>
      {a.cards && a.cards.map((x) => codeCard(x, t))}
      {a.list && <div className="cp-table"><table className="tbl qm-compact"><thead><tr><th>Code</th><th>Fix</th><th className="r">{a.show30 ? '30 days' : 'Uses'}</th></tr></thead>
        <tbody>{a.list.map((c, _i) => <tr key={c.code} className="click" data-click="cp.askCode" data-v={c.code} data-key={c.code}><td><span className="code-chip">{c.code}</span></td><td>{c.title}</td><td className="r num">{a.show30 ? R().uses30(c, Date.now()) : c.uses}</td></tr>)}</tbody></table></div>}
      {a.note && <p className="small muted">{a.note}</p>}
      {(a.kind === 'none' || a.kind === 'empty') && <div><button className="btn ghost sm" data-click="cp.goKb">{icon('plus', 13)}Log a code in Knowledge Base</button></div>}
    </div>
  }

  function page() {
    if (!Q() || !S.qm.me || !S.qm.me()) return <div className="card"><div className="card-b empty">Sign in from the team roster to use Copilot.</div></div>
    const u = ui()
    // A ticket handed over from another page: ask about it once, in a new chat.
    if (S.route.ticket && u.routeKey !== S.route.key) { u.routeKey = S.route.key; setTimeout(() => ask(`Which code fits ${S.route.ticket}?`, S.route.ticket)) }
    const c = current()
    const codes = Q().view().codes.filter((x) => !x.archived).length
    const tk = c && c.ticket && Q().view().ticketMap.get(c.ticket)
    return <><section className="card cp-shell cp-rules">
      <aside className="cp-side" aria-label="Chat history">
        <div className="cp-side-h"><span className="cp-side-title">{icon('msg', 15)}Chats</span><span className="spacer" />
          <button className="btn sm cp-new" data-click="cp.new" title="Start a new chat">{icon('plus', 14)}New chat</button></div>
        <div className="cp-side-b">{chatList()}</div>
      </aside>
      <div className="cp-main">
        <div className="cp-main-h"><h3>{c ? c.title : 'Ask about a fix'}</h3>
          <span className="pill plain" title="No AI: Copilot matches your words to the resolution codes and to the tickets the team resolved with them">{icon('book', 12)}Rules only · {codes} codes</span>
        </div>
        <div className="cp-wrap">
          <div className="cp-log" aria-live="polite">
            {!c ? <div className="cp-empty">
                <span className="cp-av lg">{icon('spark', 22)}</span>
                <h3>Which code fixes it?</h3>
                <p className="muted small">Describe the symptom, paste an INC number or name a code. Answers come from the Knowledge Base's resolution codes and the tickets the team resolved with them, and say why they match.</p>
                <div className="cp-starters">{R().starters().map((s, _i) => <button key={_i} className="cp-starter" data-click="cp.suggest" data-v={s}>{icon('msg', 15)}<span>{s}</span></button>)}</div>
              </div>
              : c.msgs.map((m, _i) => <Fragment key={_i}><div key={m.id} className="cp-user" data-key={m.id}>{m.q}</div>
                <div key={`${V(m.id)}-a`} className="cp-msg" data-key={`${V(m.id)}-a`}><span className="cp-av">{icon('spark', 15)}</span>{answer(answerFor(m))}</div></Fragment>)}
          </div>
          <form className="cp-compose" data-submit="cp.send">
            {tk && <div className="row tight"><span className="pill plain">{icon('clip', 12)}<span className="mono">{tk.n}</span><button type="button" className="pill-x" aria-label="Stop asking about this ticket" data-click="cp.rmCtx">{icon('x', 11)}</button></span><span className="muted small">Follow-ups are about this ticket</span></div>}
            <div className="cp-input">
              <label className="sr-only" htmlFor="cp-q">Ask Copilot</label>
              <TextArea id="cp-q" className="in" rows="1" placeholder={tk ? `Ask about ${tk.n}, or describe what you found…` : 'e.g. user locked out after password change, or INC0012345'} data-keydown="cp.key" data-autofocus />
              <button className="icon-btn cp-send" type="submit" aria-label="Send">{icon('send', 17)}</button>
            </div>
            <span className="muted small cp-meta">Rules only, no AI · it suggests, you decide · copy the code into ServiceNow yourself</span>
          </form>
        </div>
      </div>
    </section>
    {S.liveResolve ? S.liveResolve.modal() : ''}</>
  }

  S.pages.copilot = () => page()
  S.after(scrollDown)

  const copy = (c?: any) => {
    const text = [`${c.code} – ${c.title}`, `Category: ${R().catLabel(c)}`, c.steps && `Steps:\n${c.steps}`, c.runbook && `Runbook / KB: ${c.runbook}`].filter(Boolean).join('\n')
    return (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => S.dispatch({ type: 'toast', text: `${c.code} copied` }), () => S.dispatch({ type: 'toast', text: "Couldn't copy; select the text instead" }))
  }
  const send = () => { const el = document.getElementById('cp-q'); if (!el || !(el as any).value.trim()) return; const v = (el as any).value; (el as any).value = ''; ask(v) }

  S.on({
    'cp.send': () => send(),
    'cp.key': (el?: any, ev?: any) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send() } },
    'cp.suggest': (el?: any) => ask(el.dataset.v),
    'cp.askCode': (el?: any) => ask(el.dataset.v),
    'cp.new': () => { S.set(ui(), { active: null }); setTimeout(() => { const el = document.getElementById('cp-q'); if (el) el.focus() }) },
    'cp.pick': (el?: any) => S.set(ui(), { active: el.dataset.v }),
    'cp.del': (el?: any) => { saveChats(chats().filter((c) => c.id !== el.dataset.v)); const u = ui(); S.set(u, { active: u.active === el.dataset.v ? null : u.active }) },
    'cp.rmCtx': () => { const c = current(); if (!c) return; saveChats(chats().map((x) => (x.id === c.id ? { ...x, ticket: null } : x))); S.render() },
    'cp.copy': (el?: any) => { const c = Q().view().codes.find((x) => x.code === el.dataset.v); if (c) copy(c) },
    'cp.openCode': (el?: any) => S.nav('kb', { code: el.dataset.v }),
    'cp.goKb': () => S.nav('kb'),
    'cp.askTicket': (el?: any) => S.nav('copilot', { ticket: el.dataset.v }),
    'cp.resolve': (el?: any) => {
      const c = Q().view().codes.find((x) => x.code === el.dataset.code)
      if (!c) return
      S.liveResolve.start(el.dataset.v)
      const u = S.ui('lres')
      if (u.f) S.set(u, { f: { ...u.f, cause: c.cause, sub: c.sub, pick: c.code } })
    },
  })
})()
