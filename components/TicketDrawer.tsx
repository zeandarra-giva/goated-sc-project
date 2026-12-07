'use client'
// One ticket: status, SLA, why it went to its owner, its full history, and the actions
// (tag, resolve with a code, move to someone else, ask Copilot).
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useScope } from './ScopeProvider'
import { Icon } from './Icon'
import { Drawer, Modal, PrioPill, SlaPill, TagPill, cls, fmtWhen, nameOf } from './ui'
import { isOpen, rankCodes, sla } from '@/lib/rules'
import { catLabel } from '@/lib/catalog'
import type { Tag, Ticket } from '@/lib/types'

export function TicketDrawer({ n, onClose }: { n: string; onClose: () => void }) {
  const { state, me, act } = useScope()
  const [resolving, setResolving] = useState(false)
  const t = state!.tickets.find((x) => x.n === n)
  if (!t) return null
  const s = sla(t, state!.settings, state!.now)
  const roster = state!.roster
  const open = isOpen(t)
  const inc = state!.incidents.find((i) => i.sys_id === t.sys_id)

  return (
    <>
      <Drawer
        onClose={onClose}
        width={640}
        title={<><span className="row tight"><span className="mono">{t.n}</span><PrioPill p={t.priority} />{t.eers && <span className="pill" style={{ background: 'var(--tag-pink)', color: 'var(--tag-pink-ink)' }}>EERS</span>}<TagPill tag={t.tag} /></span><h2 className="drawer-title">{t.short}</h2></>}
        sub={<span className="muted small">{t.app} · created {fmtWhen(t.createdAt)}</span>}
      >
        <div className="stack lg">
          {open && <div className="row"><SlaPill s={s} /><span className="muted small">{s.target} target · due {fmtWhen(s.dueAt)}</span></div>}
          {open && (
            <div className="row">
              <button className="btn primary sm" onClick={() => setResolving(true)}><Icon name="check" size={14} />Resolve with code</button>
              {(['Assigned', 'On Hold', 'Transferred'] as Tag[]).filter((x) => x !== t.tag).map((x) => <button key={x} className="btn sm" onClick={() => act({ type: 'tag', n: t.n, tag: x })}>Tag {x}</button>)}
              <Link className="btn ghost sm" href={`/copilot?q=${encodeURIComponent(`Which code fits ${t.n}?`)}`}><Icon name="spark" size={14} />Ask Copilot</Link>
            </div>
          )}
          <dl className="qm-dl">
            <dt>Owner</dt>
            <dd>
              {open ? (
                <select className="in sm" value={t.assignee || ''} onChange={(e) => act({ type: 'reassign', n: t.n, to: e.target.value })}>
                  {!t.assignee && <option value="">Unassigned</option>}
                  {roster.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === me?.id ? ' (you)' : ''}</option>)}
                </select>
              ) : nameOf(roster, t.assignee)}
            </dd>
            <dt>Why them</dt><dd className="ink2">{t.reason || '—'}</dd>
            <dt>Approved by</dt><dd>{nameOf(roster, t.approvedBy)}, {fmtWhen(t.ingestedAt)}</dd>
            {t.res && <><dt>Resolution</dt><dd><Link className="code-chip" href={`/kb?code=${t.res.code}`}>{t.res.code}</Link> by {nameOf(roster, t.res.by)}, {fmtWhen(t.res.at)}{t.res.note && <div className="small ink2">{t.res.note}</div>}</dd></>}
            {inc && <><dt>In ServiceNow</dt><dd className="small ink2">state {({ '1': 'New', '2': 'In Progress', '3': 'On Hold', '6': 'Resolved', '8': 'Canceled' } as Record<string, string>)[inc.state]}{inc.assigned_to && ` · assigned to ${inc.assigned_to}`}{inc.close_code && ` · close code ${inc.close_code}`} · caller {inc.caller_id}</dd></>}
          </dl>
          <div className="stack" style={{ gap: 8 }}>
            <span className="eyebrow">History</span>
            <div className="timeline">
              {[...t.history].reverse().map((h, i) => <div key={i} className="tl-item"><div>{h.what}</div><div className="muted">{nameOf(roster, h.by)} · {fmtWhen(h.at)}</div></div>)}
            </div>
          </div>
        </div>
      </Drawer>
      {resolving && <ResolveModal t={t} onClose={() => setResolving(false)} />}
    </>
  )
}

export function ResolveModal({ t, onClose }: { t: Ticket; onClose: () => void }) {
  const { state, act } = useScope()
  const ranked = useMemo(() => rankCodes(t.short, state!.codes, state!.tickets, t.n).results, [t, state])
  const [code, setCode] = useState(ranked[0]?.code.code || '')
  const [note, setNote] = useState('')
  const [q, setQ] = useState('')
  const active = state!.codes.filter((c) => !c.archived)
  const sugg = new Map(ranked.map((r) => [r.code.code, r]))
  const list = [...active].filter((c) => !q || `${c.code} ${c.title}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (sugg.has(b.code) ? 1 : 0) - (sugg.has(a.code) ? 1 : 0) || a.code.localeCompare(b.code))
  return (
    <Modal title={`Resolve ${t.n}`} sub={t.short} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!code} onClick={async () => { if (await act({ type: 'resolve', n: t.n, code, note })) onClose() }}><Icon name="check" size={14} />Resolve with {code || 'a code'}</button></>}>
      {ranked.length > 0 && <div className="callout accent"><Icon name="spark" size={16} /><span>Suggested from the Knowledge Base and similar resolved tickets: <b>{ranked.map((r) => `${r.code.code} (${r.conf})`).join(', ')}</b></span></div>}
      <input className="in" placeholder="Search codes" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="code-pick">
        {list.map((c) => (
          <button key={c.code} className={cls('code-opt', code === c.code && 'on')} onClick={() => setCode(c.code)}>
            <span className="code-chip">{c.code}</span>
            <span className="stack" style={{ gap: 0, flex: 1 }}><span>{c.title}</span><span className="muted small">{catLabel(c.cause, c.sub)}</span></span>
            {sugg.has(c.code) && <span className="pill accent">{sugg.get(c.code)!.conf}</span>}
          </button>
        ))}
      </div>
      <label className="field"><span>Resolution note (optional)</span><textarea className="in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you did, for the next person" /></label>
      <span className="muted small">Scope writes the state and close code back to ServiceNow (simulated in this prototype).</span>
    </Modal>
  )
}
