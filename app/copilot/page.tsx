'use client'
// Copilot chat. Streams from /api/copilot (Claude, grounded on the Knowledge Base codes and
// the team's resolved tickets; offline rules answer when no model is reachable). Codes in an
// answer become links to the Knowledge Base. Chats live in this browser only.
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Fragment, Suspense, useEffect, useRef, useState } from 'react'
import { useScope } from '@/components/ScopeProvider'
import { Icon } from '@/components/Icon'
import { cls } from '@/components/ui'

type Meta = { mode: 'llm' | 'offline'; model: string; note?: string; matches: { code: string; title: string; conf: string; similarN: number }[] }
type Msg = { role: 'user' | 'assistant'; content: string; meta?: Meta; streaming?: boolean }

export default function CopilotPage() {
  return <Suspense><Copilot /></Suspense>
}

function Copilot() {
  const { state, me } = useScope()
  const params = useSearchParams()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)
  const asked = useRef(false)
  const codes = new Set(state!.codes.map((c) => c.code))
  const myOpen = state!.tickets.find((t) => t.assignee === me!.id && t.tag === 'Assigned')

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }) }, [msgs])
  useEffect(() => {
    const q = params.get('q')
    if (q && !asked.current) { asked.current = true; send(q) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  async function send(text: string) {
    const q = text.trim()
    if (!q || busy) return
    setInput('')
    setBusy(true)
    const history: Msg[] = [...msgs, { role: 'user', content: q }]
    setMsgs([...history, { role: 'assistant', content: '', streaming: true }])
    try {
      const r = await fetch('/api/copilot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }) })
      const reader = r.body!.getReader()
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
          setMsgs((m) => {
            const last = { ...m[m.length - 1] }
            if (ev.type === 'meta') last.meta = ev
            if (ev.type === 'text') last.content += ev.text
            if (ev.type === 'done') last.streaming = false
            return [...m.slice(0, -1), last]
          })
        }
      }
    } catch {
      setMsgs((m) => [...m.slice(0, -1), { role: 'assistant', content: 'Copilot is unreachable. Check that the Scope server is running.' }])
    }
    setMsgs((m) => [...m.slice(0, -1), { ...m[m.length - 1], streaming: false }])
    setBusy(false)
  }

  // Turn code numbers and INC numbers in the answer into links.
  function render(text: string) {
    return text.split(/(\b[A-Z]{2,5}-[A-Z]{2,5}-\d{2,3}\b|\*\*[^*]+\*\*)/g).map((part, i) => {
      if (codes.has(part)) return <Link key={i} className="code-chip" href={`/kb?code=${part}`}>{part}</Link>
      if (/^\*\*.+\*\*$/.test(part)) return <b key={i}>{part.slice(2, -2)}</b>
      return <Fragment key={i}>{part}</Fragment>
    })
  }

  const starters = [
    'Account locked after password change, user cannot sign in',
    'VPN keeps disconnecting every few minutes',
    myOpen ? `Which code fits ${myOpen.n}?` : 'Payment batch stuck in pending',
    'Which codes are used most this month?',
  ]
  const lastMeta = [...msgs].reverse().find((m) => m.meta)?.meta

  return (
    <div className="chat">
      <div className="chat-head">
        <h1>Copilot</h1>
        <span className={cls('pill', lastMeta?.mode === 'offline' ? 'warn' : 'accent')} title={lastMeta?.note}>
          <Icon name="spark" size={12} />{lastMeta ? (lastMeta.mode === 'llm' ? lastMeta.model : `Offline · ${lastMeta.note}`) : 'LLM · grounded on the Knowledge Base'}
        </span>
        <span className="spacer" />
        {msgs.length > 0 && <button className="btn sm ghost" onClick={() => setMsgs([])} disabled={busy}><Icon name="plus" size={14} />New chat</button>}
      </div>
      <div className="chat-log" ref={logRef}>
        {!msgs.length && (
          <div className="stack lg" style={{ marginTop: '8vh' }}>
            <div className="stack" style={{ gap: 4 }}>
              <h2 style={{ font: '500 24px/1.2 var(--f-ui)', letterSpacing: '-.02em' }}>Which resolution code fixes it?</h2>
              <p className="muted">Describe the symptom, paste an INC number or name a code. Answers come from the {state!.codes.filter((c) => !c.archived).length} codes in the Knowledge Base and the tickets the team resolved with them. Copilot suggests; you resolve.</p>
            </div>
            <div className="starters">{starters.map((s) => <button key={s} className="starter" onClick={() => send(s)}>{s}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => m.role === 'user'
          ? <div key={i} className="msg user"><div className="bubble">{m.content}</div></div>
          : <div key={i} className="msg bot">
              <span className="bot-ic"><Icon name="spark" size={16} /></span>
              <div style={{ minWidth: 0 }}>
                <div className={cls('bubble', m.streaming && 'typing')}>{m.content ? render(m.content) : m.streaming ? <span className="muted">Looking through the codes…</span> : ''}</div>
                {m.meta && !m.streaming && (
                  <div className="bubble-meta">
                    {m.meta.matches.length > 0 && <>Grounded on: {m.meta.matches.map((x) => <Link key={x.code} className="code-chip" href={`/kb?code=${x.code}`} title={`${x.title} · ${x.conf} · ${x.similarN} similar tickets`}>{x.code}</Link>)}</>}
                    <span>· {m.meta.mode === 'llm' ? m.meta.model : 'rules (offline)'}</span>
                    <button className="btn ghost sm" onClick={() => navigator.clipboard?.writeText(m.content)}><Icon name="copy" size={12} />Copy</button>
                  </div>
                )}
              </div>
            </div>)}
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(input) }}>
        <textarea rows={1} value={input} placeholder="Describe the problem, or paste an INC number…" onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }} />
        <button className="icon-btn" type="submit" disabled={busy || !input.trim()} aria-label="Send"><Icon name="send" size={16} /></button>
      </form>
    </div>
  )
}
