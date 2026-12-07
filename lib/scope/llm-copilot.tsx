'use client'
// Copilot chat (the Copilot page). Answers "which resolution code fixes it?" from the team's
// code library and its own resolutions (S.copilotRules: rules, in this browser).
//
// The rules answer is the default: the lead decided Copilot runs without AI until Scope has a
// CSI ID (2026-12-03). When the server is started with COPILOT_MODE=llm and Claude credentials,
// /api/copilot rewrites the answer with Claude, grounded on the same codes and matches;
// otherwise, or if the model can't be reached, it streams the rules answer back unchanged.
import { Fragment, useEffect, useRef, useState } from 'react'
import { S } from './core'

type Match = { code: string; title: string; conf: string | null; similarN: number }
type Meta = { mode: 'llm' | 'offline'; model: string; note?: string; matches: Match[] }
type Msg = { role: 'user' | 'assistant'; content: string; meta?: Meta; streaming?: boolean }

const CODE_SPLIT = /(\b[A-Z]{2,5}-[A-Z]{2,5}-\d{2,3}\b|\*\*[^*]+\*\*)/g
const KEY = 'scope-copilot-current' // this tab's open conversation
// Conversation history: each person's chats, in this browser (newest first, the last 50).
type Chat = { id: string; title: string; at: number; msgs: Msg[] }
const chatsKey = () => `scope-copilot-chats:${S.qm.me()?.soeid || 'guest'}`
const loadChats = (): Chat[] => { try { return JSON.parse(localStorage.getItem(chatsKey()) || '[]') } catch { return [] } }
const saveChats = (c: Chat[]) => { try { localStorage.setItem(chatsKey(), JSON.stringify(c.slice(0, 50))) } catch { /* storage full or blocked */ } }
const HIST_KEY = 'scope-copilot-history-open'
function when(at: number) {
  const d = new Date(at), now = new Date()
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5)
  return days === 0 ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : days === 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString([], { weekday: 'short' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}
const MODEL_KEY = 'scope-copilot-model'

const RESOLVE_CHIPS = [
  'User locked out again right after changing their password',
  'MFA prompt not arriving since the user got a new phone',
  'VPN drops every few minutes for a remote user',
  'Certificate expired warning on the login page',
  'New joiner is missing a role in the HR app',
  'App shows old settings after last night\'s deployment',
  'Laptop blue-screens since this week\'s patch',
  'How do I apply IAM-LOCK-01?',
]

// Sample conversations, added once to each person's history: what a good "help me resolve
// this" exchange looks like, citing the code and its runbook (the chips link to the KB).
const SAMPLE_KEY = 'scope-copilot-samples'
const sampleMeta = (codes: [string, string, string][]) => ({ mode: 'llm' as const, model: 'Sample conversation', matches: codes.map(([code, title, conf]) => ({ code, title, conf, similarN: 0 })) })
const SAMPLES: { title: string; msgs: Msg[] }[] = [
  { title: 'Sample · Account re-locks after a password change', msgs: [
    { role: 'user', content: 'User is locked out right after changing their password. I unlock them and 5 minutes later it locks again.' },
    { role: 'assistant', content: `Best fit: **IAM-LOCK-01**, Unlock AD account, clear cached credentials (confidence: High).\nWhy: re-locking minutes after an unlock means something is still signing in with the old password: a phone mail profile, a mapped drive or a saved VPN login.\n\n1. Confirm impact and affected users\n2. Check monitoring and recent changes: find the lockout source (device or app) in the AD lockout events\n3. Apply the fix: unlock the account and revoke stale sessions, then remove or update the old password on that device\n4. Validate with the user: they sign in and stay unlocked for 15 minutes\n5. Document and close\n\nRunbook: RB-201 Account lockout.\nIf there's no stale device and it still locks, check **IAM-MFA-01** next.`, meta: sampleMeta([['IAM-LOCK-01', 'Unlock AD account, clear cached credentials', 'High'], ['IAM-MFA-01', 'Re-enrol MFA factor after device change', 'Low']]) },
    { role: 'user', content: 'The lockout source is their old phone\'s mail app. What do I put in the close notes?' },
    { role: 'assistant', content: `Resolve with **IAM-LOCK-01**. Close notes you can paste:\n\n"Account kept re-locking from cached credentials on the user's old phone mail profile. Unlocked the account, revoked stale sessions and removed the old mail profile. User signed in and confirmed after 15 minutes with no new lockout. Resolution code IAM-LOCK-01 (runbook RB-201)."\n\nFirst-contact resolution: yes, if you fixed it on this call.`, meta: sampleMeta([['IAM-LOCK-01', 'Unlock AD account, clear cached credentials', 'High']]) },
  ] },
  { title: 'Sample · VPN keeps dropping', msgs: [
    { role: 'user', content: 'Remote user\'s VPN disconnects every few minutes. Internet is fine. Other users on the same site are OK.' },
    { role: 'assistant', content: `Best fit: **NET-VPN-01**, Reset VPN client profile and reissue certificate (confidence: High).\nWhy: one user affected, stable internet and drops on a timer point at that user's VPN profile or client certificate, not the network.\n\n1. Confirm impact: only this user, which client version\n2. Check monitoring and recent changes: certificate expiry date, a recent client update\n3. Apply the fix: push a fresh VPN profile and reissue the client certificate\n4. Validate with the user: connected for 20 minutes without a drop\n5. Document and close\n\nRunbook: RB-112 VPN client recovery.\nIf several users on one site drop together, it's not this code: escalate to Network.`, meta: sampleMeta([['NET-VPN-01', 'Reset VPN client profile and reissue certificate', 'High']]) },
  ] },
  { title: 'Sample · Certificate warning on the login page', msgs: [
    { role: 'user', content: 'Users see "certificate expired" on the HR portal login page since this morning.' },
    { role: 'assistant', content: `Best fit: **INF-CRT-01**, Renew and bind expired certificate (confidence: High).\nWhy: everyone sees it on one site from a set time, which is a server certificate expiring, not a user's machine.\n\n1. Confirm impact: all users, one site\n2. Check monitoring and recent changes: the certificate's expiry date and which server binds it\n3. Apply the fix: renew the certificate and bind it on the site (needs the platform team's change)\n4. Validate: the page loads without a warning in two browsers\n5. Document and close\n\nRunbook: RB-520 Certificate renewal.\nThis one usually goes to the platform team: tag it Transferred if you can't renew it yourself. Runner-up: **INF-SVC-01** if the site is down rather than warning.`, meta: sampleMeta([['INF-CRT-01', 'Renew and bind expired certificate', 'High'], ['INF-SVC-01', 'Restart failed service and confirm health checks', 'Low']]) },
  ] },
]
function addSamples() {
  const key = `${SAMPLE_KEY}:${S.qm.me()?.soeid || 'guest'}`
  try { if (localStorage.getItem(key)) return } catch { return }
  const now = Date.now()
  const samples: Chat[] = SAMPLES.map((x, i) => ({ id: `sample-${i}`, title: x.title, at: now - (i + 1) * 3600e3, msgs: x.msgs }))
  const have = loadChats()
  saveChats([...have.filter((c) => !c.id.startsWith('sample-')), ...samples].sort((a, b) => b.at - a.at))
  try { localStorage.setItem(key, '1') } catch { /* blocked */ }
}

// What Copilot is grounded on for one question: the rules answer (shown as is when there's
// no model) and the knowledge text the model gets.
// "Summarize this month's report": grounded on the Monthly report's own numbers and insights.
let reportK: string | null = null
function reportGround(q: string) {
  const RM = S.reportMonth
  if (!RM) return null
  const k = reportK || RM.current()
  const m = RM.build(k)
  const RI = S.reportInsights ? S.reportInsights(k) : { I: {}, kpis: [] }
  const label = RM.monthLabel(k)
  const ins: string[] = Object.values<any>(RI.I).flat().filter(Boolean)
  const kpis = RI.kpis.map((x: any) => `${x.label}: ${x.value}${x.d ? ` (${x.d})` : ''}`)
  const offline = [
    `**${label}** in short:`,
    `- ${m.total} tickets received, about ${Math.round(m.avg * 10) / 10} a day over ${m.activeDays} day${m.activeDays === 1 ? '' : 's'} with tickets, spread across ${m.n} analyst${m.n === 1 ? '' : 's'} (fewest ${m.min}, most ${m.max}).`,
    ...kpis.map((x: string) => `- ${x}`),
    ins.length ? `\nWhat stands out:\n${ins.slice(0, 6).map((x) => `- ${x}`).join('\n')}` : '\nNot enough resolved tickets yet for insights.',
  ].join('\n')
  const knowledge = `MONTHLY REPORT (${label}):\nTickets received ${m.total}; average ${m.avg} a day over ${m.activeDays} days; ${m.n} analysts, fewest ${m.min}, most ${m.max}, even share ${m.fair}.\nKPIs:\n${kpis.join('\n')}\nINSIGHTS:\n${ins.join('\n') || 'none yet'}\n`
  return { offline, knowledge, matches: [] as Match[] }
}

function ground(q: string) {
  if (/summar|recap|overview/i.test(q) && /report|month/i.test(q)) { const r = reportGround(q); if (r) return r }
  const R = S.copilotRules
  const v = S.queue.view()
  const now = Date.now()
  const a = R.ask(q)
  const cards = a.cards || []
  const lines = [a.text]
  for (const c of cards) {
    const steps = String(c.code.steps || '').split('\n').filter(Boolean).slice(0, 4).join('\n')
    lines.push(`\n**${c.code.code}**: ${c.code.title}${c.conf ? ` (confidence: ${c.conf})` : ''}${c.hits?.length ? `\nWhy: matched ${c.hits.join(', ')}` : ''}${c.similarN ? `${c.hits?.length ? ',' : '\nWhy:'} and ${c.similarN} similar ticket${c.similarN === 1 ? ' was' : 's were'} resolved with it` : ''}.${steps ? `\n${steps}` : ''}`)
  }
  for (const c of a.list || []) lines.push(`- ${c.code}: ${c.title}${a.show30 ? ` (${R.uses30(c, now)} in 30 days)` : ''}`)
  if (a.note) lines.push(`\n${a.note}`)
  const offline = lines.join('\n')

  const active = v.codes.filter((c: any) => !c.archived)
  const kb = active.map((c: any) => `${c.code} | ${R.catLabel(c)} | ${c.title} | runbook ${c.runbook || '-'} | used ${R.uses30(c, now)}x in 30 days, ${c.tickets.length}x total\n  steps: ${String(c.steps || '').replace(/\n/g, ' ')}`).join('\n')
  const matches = cards.map((m: any) => `${m.code.code} (${m.conf || 'named directly'}; words matched: ${(m.hits || []).join(', ') || 'none'}; ${m.similarN} similar resolved tickets used it: ${(m.similar || []).map((t: any) => `${t.n} "${t.short}"`).join('; ') || 'none'})`).join('\n')
  const t = a.ticket
  const tk = t ? `TICKET ASKED ABOUT: ${t.n} | ${t.priority || ''} | "${t.short || ''}" | status ${t.tag || ''}${t.res ? ` | already resolved with ${t.res.code}` : ''}` : ''
  const knowledge = `KNOWLEDGE BASE (active resolution codes):\n${kb || 'none yet'}\n\nRULES MATCHER (best first):\n${matches || 'No code matched.'}\n${tk ? `\n${tk}\n` : ''}`
  return { offline, knowledge, matches: cards.map((m: any): Match => ({ code: m.code.code, title: m.code.title, conf: m.conf, similarN: m.similarN })) }
}

function CopilotChat() {
  const [chats, setChats] = useState<Chat[]>(() => { addSamples(); return loadChats() })
  const [curId, setCurId] = useState<string>(() => { try { return sessionStorage.getItem(KEY) || S.uid('chat') } catch { return S.uid('chat') } })
  const [msgs, setMsgs] = useState<Msg[]>(() => chats.find((c) => c.id === curId)?.msgs || [])
  const [histOpen, setHistOpen] = useState<boolean>(() => { try { return localStorage.getItem(HIST_KEY) !== '0' } catch { return true } })
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [models, setModels] = useState<{ llm: boolean; models: { id: string; label: string }[] }>({ llm: false, models: [{ id: 'rules', label: 'Rules (no AI)' }] })
  const [model, setModel] = useState<string>(() => { try { return localStorage.getItem(MODEL_KEY) || '' } catch { return '' } })
  useEffect(() => { fetch('/api/copilot').then((r) => r.json()).then((x) => { setModels(x); setModel((m) => m || x.default) }).catch(() => {}) }, [])
  const logRef = useRef<HTMLDivElement>(null)
  const v = S.queue.view()
  const codes = new Set<string>(v.codes.map((c: any) => c.code))
  const active = v.codes.filter((c: any) => !c.archived).length

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }) }, [msgs])
  // Keep the open conversation in the history once it has a question in it.
  useEffect(() => {
    try { sessionStorage.setItem(KEY, curId) } catch { /* storage blocked */ }
    if (busy || !msgs.length) return
    const first = msgs.find((m) => m.role === 'user')?.content || 'New chat'
    const chat: Chat = { id: curId, title: first.slice(0, 80), at: Date.now(), msgs: msgs.slice(-40).map(({ streaming, ...m }) => m) }
    const next = [chat, ...loadChats().filter((c) => c.id !== curId)]
    saveChats(next); setChats(next)
  }, [msgs, busy, curId])
  function newChat() { setCurId(S.uid('chat')); setMsgs([]) }
  function openChat(id: string) { if (busy) return; const c = loadChats().find((x) => x.id === id); if (!c) return; setCurId(id); setMsgs(c.msgs) }
  function deleteChat(id: string) { const next = loadChats().filter((c) => c.id !== id); saveChats(next); setChats(next); if (id === curId) newChat() }
  function toggleHist() { setHistOpen((o) => { try { localStorage.setItem(HIST_KEY, o ? '0' : '1') } catch { /* blocked */ } return !o }) }
  // A deep link (S.nav('copilot', { ask })) asks straight away.
  useEffect(() => {
    const q = S.route.ask
    reportK = S.route.reportK || null
    if (q) { S.route = { ...S.route, ask: null }; send(q) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function send(text: string) {
    const q = text.trim()
    if (!q || busy) return
    setInput('')
    setBusy(true)
    const g = ground(q)
    const history: Msg[] = [...msgs, { role: 'user', content: q }]
    setMsgs([...history, { role: 'assistant', content: '', streaming: true }])
    const patch = (fn: (m: Msg) => Msg) => setMsgs((m) => [...m.slice(0, -1), fn({ ...m[m.length - 1] })])
    try {
      const r = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model || undefined, messages: history.map(({ role, content }) => ({ role, content })), knowledge: g.knowledge, offline: g.offline, matches: g.matches }),
      })
      if (!r.ok || !r.body) throw new Error(String(r.status))
      const reader = r.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() || ''
        for (const l of lines) {
          if (!l.trim()) continue
          const ev = JSON.parse(l)
          patch((last) => {
            if (ev.type === 'meta') last.meta = ev
            if (ev.type === 'text') last.content += ev.text
            if (ev.type === 'done') last.streaming = false
            return last
          })
        }
      }
    } catch {
      // No server route (or it failed): answer from the rules right here.
      patch(() => ({ role: 'assistant', content: g.offline, meta: { mode: 'offline', model: 'Rules', note: "Copilot's server didn't answer", matches: g.matches } }))
    }
    patch((last) => ({ ...last, streaming: false }))
    setBusy(false)
  }

  // Code numbers in an answer open that code in the Knowledge Base; **bold** stays bold.
  function render(text: string) {
    return text.split(CODE_SPLIT).map((part, i) => {
      if (codes.has(part)) return <button key={i} type="button" className="code-chip" data-click="cp.openCode" data-v={part}>{part}</button>
      if (/^\*\*.+\*\*$/.test(part)) return <b key={i}>{part.slice(2, -2)}</b>
      return <Fragment key={i}>{part}</Fragment>
    })
  }

  // Quick chips: real ticket symptoms that each map to a standard code, then library questions.
  const starters: string[] = [...RESOLVE_CHIPS, ...S.copilotRules.starters().filter((x: string) => !RESOLVE_CHIPS.includes(x))].slice(0, 10)
  if (S.reportMonth) starters.push("Summarize this month's report")
  const myOpen = S.qm.me() && v.tickets.find((t: any) => t.owner === S.qm.me().soeid && S.queue.isOpen(t) && !t.res)
  if (myOpen && starters.length) starters[starters.length - 1] = `Which code fits ${myOpen.n}?`
  const lastMeta = [...msgs].reverse().find((m) => m.meta)?.meta

  return (
    <div className={S.cls('cp-layout', histOpen ? 'with-hist' : 'hist-collapsed')}>
    {histOpen ? <aside className="cp-hist" aria-label="Conversation history">
      <div className="row tight"><span className="eyebrow">History</span><span className="spacer" /><button className="icon-btn" onClick={toggleHist} aria-label="Collapse history" aria-expanded="true" title="Collapse">{S.icon('chevL', 15)}</button></div>
      <button className="btn sm" onClick={newChat} disabled={busy}>{S.icon('plus', 14)}New chat</button>
      <div className="cp-hist-list">
        {chats.length ? chats.map((c) => <div key={c.id} className={S.cls('cp-hist-item', c.id === curId && 'sel')}>
          <button type="button" className="cp-hist-open" onClick={() => openChat(c.id)} title={c.title}><span className="cp-hist-t">{c.title}</span><span className="small muted">{when(c.at)} · {Math.ceil(c.msgs.length / 2)} question{c.msgs.length > 2 ? 's' : ''}</span></button>
          <button type="button" className="icon-btn cp-hist-x" onClick={() => deleteChat(c.id)} aria-label={`Delete "${c.title}"`} title="Delete">{S.icon('x', 12)}</button>
        </div>) : <span className="small muted">Your conversations show up here. They stay in this browser.</span>}
      </div>
    </aside>
      : <aside className="cp-hist cp-rail" aria-label="Conversation history (collapsed)">
        <button className="icon-btn" onClick={toggleHist} aria-label="Expand history" aria-expanded="false" title="History">{S.icon('chevR', 15)}</button>
        <button className="icon-btn" onClick={newChat} disabled={busy} aria-label="New chat" title="New chat">{S.icon('plus', 15)}</button>
        <button className="icon-btn cp-rail-ct" onClick={toggleHist} aria-label={`${chats.length} conversations`} title={`${chats.length} conversation${chats.length === 1 ? '' : 's'}`}>{S.icon('clock', 15)}{chats.length > 0 && <span>{chats.length}</span>}</button>
      </aside>}
    <div className="chat">
      <div className="chat-head">
        <h1>Copilot</h1>
        <span className={S.cls('pill', lastMeta?.mode === 'llm' ? 'accent' : '')} title={lastMeta?.note}>
          {S.icon('spark', 12)}{lastMeta ? (lastMeta.mode === 'llm' ? lastMeta.model : `Rules${lastMeta.note ? ` · ${lastMeta.note}` : ''}`) : 'Grounded on the Knowledge Base'}
        </span>
        <span className="spacer" />
        {msgs.length > 0 && <button className="btn sm ghost" onClick={newChat} disabled={busy}>{S.icon('plus', 14)}New chat</button>}
      </div>
      <div className="chat-log" ref={logRef}>
        {!msgs.length && (
          <div className="stack lg" style={{ marginTop: '8vh' }}>
            <div className="stack" style={{ gap: 4 }}>
              <h2 style={{ font: '500 24px/1.2 var(--f-ui)', letterSpacing: '-.02em' }}>Which resolution code fixes it?</h2>
              <p className="muted">Describe the symptom, paste an INC number or name a code. Answers come from the {active} codes in the Knowledge Base and the tickets the team resolved with them. Copilot suggests; you resolve.</p>
            </div>
            <div className="starters">{starters.map((s) => <button key={s} className="starter" onClick={() => send(s)}>{s}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => m.role === 'user'
          ? <div key={i} className="msg user"><div className="bubble">{m.content}</div></div>
          : <div key={i} className="msg bot">
            <span className="bot-ic">{S.icon('spark', 16)}</span>
            <div style={{ minWidth: 0 }}>
              <div className={S.cls('bubble', m.streaming && 'typing')}>{m.content ? render(m.content) : m.streaming ? <span className="muted">Looking through the codes…</span> : ''}</div>
              {m.meta && !m.streaming && (
                <div className="bubble-meta">
                  {m.meta.matches.length > 0 && <>Grounded on: {m.meta.matches.map((x) => <button key={x.code} type="button" className="code-chip" data-click="cp.openCode" data-v={x.code} title={`${x.title}${x.conf ? ` · ${x.conf}` : ''} · ${x.similarN} similar tickets`}>{x.code}</button>)}</>}
                  <span>· {m.meta.mode === 'llm' ? m.meta.model : 'rules'}</span>
                  <button className="btn ghost sm" onClick={() => S.copyText(m.content)}>{S.icon('copy', 12)}Copy</button>
                </div>
              )}
            </div>
          </div>)}
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(input) }}>
        <textarea rows={1} value={input} placeholder="Describe the problem, or paste an INC number…" onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }} />
        <select className="in sm chat-model" value={model} aria-label="Model" title={models.llm ? 'Which model answers' : 'AI is off on this server: answers come from the rules (start it with COPILOT_MODE=llm to use Claude)'} onChange={(e) => { setModel(e.target.value); try { localStorage.setItem(MODEL_KEY, e.target.value) } catch { /* storage blocked */ } }}>
          {models.models.map((m) => <option key={m.id} value={m.id} disabled={m.id !== 'rules' && !models.llm}>{m.label}{m.id !== 'rules' && !models.llm ? ' (AI off)' : ''}</option>)}
        </select>
        <button className="icon-btn" type="submit" disabled={busy || !input.trim()} aria-label="Send">{S.icon('send', 16)}</button>
      </form>
    </div>
    </div>
  )
}

S.pages.copilot = () => <CopilotChat />
