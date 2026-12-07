'use client'
// My queue: the signed-in analyst's tickets, worked one by one.
import { useState } from 'react'
import { useScope } from '@/components/ScopeProvider'
import { PageHead } from '@/components/Shell'
import { QueueTable } from '@/components/QueueTable'
import { TicketDrawer } from '@/components/TicketDrawer'
import { Kpi, Seg } from '@/components/ui'
import { isOpen, sla } from '@/lib/rules'

export default function MyQueue() {
  const { state, me, act } = useScope()
  const [open, setOpen] = useState<string | null>(null)
  const [view, setView] = useState<'open' | 'done'>('open')
  const s = state!
  const mine = s.tickets.filter((t) => t.assignee === me!.id)
  const openT = mine.filter(isOpen).sort((a, b) => sla(a, s.settings, s.now).leftMs - sla(b, s.settings, s.now).leftMs)
  const done = mine.filter((t) => !isOpen(t)).sort((a, b) => (b.res?.at || b.ingestedAt) - (a.res?.at || a.ingestedAt)).slice(0, 30)
  const breached = openT.filter((t) => sla(t, s.settings, s.now).status === 'Breached').length
  const today = new Date(s.now); today.setHours(0, 0, 0, 0)
  const handledToday = mine.filter((t) => (t.res && t.res.at >= +today) || (t.tag === 'Transferred' && t.history.some((h) => h.what === 'Tagged Transferred' && h.at >= +today))).length

  return (
    <>
      <PageHead title="My queue" desc="Your tickets, most urgent first. Resolve each with a code from the Knowledge Base."
        aside={<label className="row small"><span className="muted">In the queue</span><button className="switch" role="switch" aria-checked={me!.inQueue} onClick={() => act({ type: 'inQueue', id: me!.id, on: !me!.inQueue })} /></label>} />
      <section className="grid g-kpi">
        <Kpi label="Open" icon="clip" value={openT.length} foot={`${openT.filter((t) => t.tag === 'On Hold').length} on hold`} />
        <Kpi label="Past SLA" icon="alert" value={breached} state={breached ? 'crit' : 'good'} foot={breached ? 'Work these first' : 'All within target'} />
        <Kpi label="Handled today" icon="check" tone="ice" value={handledToday} foot="Resolved or transferred" />
      </section>
      <section className="card">
        <div className="card-h"><h2>{view === 'open' ? 'Open tickets' : 'Resolved and transferred'}</h2>
          <Seg value={view} onChange={setView} options={[{ id: 'open', label: `Open (${openT.length})` }, { id: 'done', label: 'Done' }]} />
        </div>
        <div className="card-pad"><QueueTable tickets={view === 'open' ? openT : done} onOpen={setOpen} sel={open} showOwner={false} empty={view === 'open' ? (me!.inQueue ? 'Nothing assigned to you right now.' : 'You are not in the queue, so no new tickets come to you.') : 'Nothing yet.'} /></div>
      </section>
      {open && <TicketDrawer n={open} onClose={() => setOpen(null)} />}
    </>
  )
}
