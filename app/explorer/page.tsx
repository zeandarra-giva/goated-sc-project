'use client'
// Ticket Explorer: every ticket Scope has seen, open or closed, with its history.
import { useState } from 'react'
import { useScope } from '@/components/ScopeProvider'
import { PageHead } from '@/components/Shell'
import { QueueTable } from '@/components/QueueTable'
import { TicketDrawer } from '@/components/TicketDrawer'
import { Icon } from '@/components/Icon'
import { Seg } from '@/components/ui'

type F = 'all' | 'open' | 'Resolved' | 'Transferred'

export default function Explorer() {
  const { state } = useScope()
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [f, setF] = useState<F>('all')
  const [who, setWho] = useState('')
  const s = state!
  const needle = q.trim().toLowerCase()
  const rows = s.tickets
    .filter((t) => f === 'all' || (f === 'open' ? ['Assigned', 'On Hold'].includes(t.tag) : t.tag === f))
    .filter((t) => !who || t.assignee === who)
    .filter((t) => !needle || [t.n, t.short, t.app, t.res?.code].some((x) => String(x || '').toLowerCase().includes(needle)))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 150)
  return (
    <>
      <PageHead title="Ticket Explorer" desc="Every ticket's history: when it came in, who approved it, who had it and how it ended." />
      <section className="card">
        <div className="card-h">
          <Seg<F> value={f} onChange={setF} options={[{ id: 'all', label: 'All' }, { id: 'open', label: 'Open' }, { id: 'Resolved', label: 'Resolved' }, { id: 'Transferred', label: 'Transferred' }]} />
          <span className="spacer" />
          <div className="kb-search"><Icon name="search" size={15} /><input type="search" placeholder="INC number, description, code" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="in sm" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{s.roster.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </div>
        <div className="card-pad"><QueueTable tickets={rows} onOpen={setOpen} sel={open} empty="No tickets match." /></div>
      </section>
      {open && <TicketDrawer n={open} onClose={() => setOpen(null)} />}
    </>
  )
}
