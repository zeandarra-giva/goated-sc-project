'use client'
// Home: queue command. Today's queue, SLA health, who holds what, and Rebalance.
import Link from 'next/link'
import { useState } from 'react'
import { useScope } from '@/components/ScopeProvider'
import { PageHead } from '@/components/Shell'
import { QueueTable } from '@/components/QueueTable'
import { TicketDrawer } from '@/components/TicketDrawer'
import { Icon } from '@/components/Icon'
import { Kpi, Seg } from '@/components/ui'
import { DAY, isOpen, sla } from '@/lib/rules'

type View = 'open' | 'breached' | 'eers' | 'unassigned'

export default function Home() {
  const { state, act } = useScope()
  const [open, setOpen] = useState<string | null>(null)
  const [view, setView] = useState<View>('open')
  const s = state!
  const now = s.now
  const openT = s.tickets.filter(isOpen)
  const health = (t: (typeof openT)[number]) => sla(t, s.settings, now).status
  const breached = openT.filter((t) => health(t) === 'Breached')
  const risk = openT.filter((t) => health(t) === 'At risk')
  const pending = s.intake.filter((i) => i.status === 'pending')
  const today = new Date(now); today.setHours(0, 0, 0, 0)
  const resolvedToday = s.tickets.filter((t) => t.res && t.res.at >= +today).length
  const resolved30 = s.tickets.filter((t) => t.res && t.res.at >= now - 30 * DAY).length
  const rows = (view === 'breached' ? breached : view === 'eers' ? openT.filter((t) => t.eers) : view === 'unassigned' ? openT.filter((t) => !t.assignee) : openT)
    .sort((a, b) => sla(a, s.settings, now).leftMs - sla(b, s.settings, now).leftMs)
  const pool = s.roster.filter((p) => p.inQueue)
  const maxLoad = Math.max(1, ...s.roster.map((p) => openT.filter((t) => t.assignee === p.id).length))

  return (
    <>
      <PageHead title="Queue command" desc="Today's queue from ServiceNow: SLA health, who holds what, and fair-share hand-out." aside={<button className="btn primary" onClick={() => act({ type: 'rebalance' })}><Icon name="swap" size={15} />Rebalance</button>} />
      <section className="grid g-kpi">
        <Kpi label="Open in queue" icon="clip" value={openT.length} foot={`${openT.filter((t) => t.tag === 'On Hold').length} on hold · ${openT.filter((t) => t.eers).length} EERS`} />
        <Kpi label="Past SLA" icon="alert" value={breached.length} state={breached.length ? 'crit' : 'good'} foot={`${risk.length} at risk in the next stretch`} onClick={() => setView('breached')} />
        <Link href="/intake" style={{ textDecoration: 'none', color: 'inherit', display: 'contents' }}>
          <Kpi label="Waiting for the Proci" icon="bell" tone="navy" value={pending.length} state={pending.length > 3 ? 'warn' : null} foot={pending.length ? 'Approve them into the queue →' : 'Intake is clear'} />
        </Link>
        <Kpi label="Resolved today" icon="check" tone="ice" value={resolvedToday} foot={`${resolved30} in the last 30 days`} />
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card-h"><h2>Team queue</h2>
            <Seg<View> value={view} onChange={setView} options={[{ id: 'open', label: `Open (${openT.length})` }, { id: 'breached', label: `Past SLA (${breached.length})` }, { id: 'eers', label: 'EERS' }, { id: 'unassigned', label: 'Unassigned' }]} />
          </div>
          <div className="card-pad"><QueueTable tickets={rows} onOpen={setOpen} sel={open} empty={view === 'open' ? 'The queue is empty. Trigger an incident on the ServiceNow intake page.' : 'Nothing here.'} /></div>
        </section>
        <section className="card">
          <div className="card-h"><h2>Who holds what</h2><span className="spacer" /><span className="muted small">{pool.length} in the queue</span></div>
          <div className="card-pad stack lg">
            {s.roster.map((p) => {
              const mine = openT.filter((t) => t.assignee === p.id)
              const eers = mine.filter((t) => t.eers).length
              const hold = mine.filter((t) => !t.eers && t.tag === 'On Hold').length
              const rest = mine.length - eers - hold
              return (
                <div key={p.id} className="load-row" style={{ opacity: p.inQueue ? 1 : 0.5 }}>
                  <span className="stack" style={{ gap: 0 }}><b style={{ fontWeight: 500 }}>{p.name}</b><span className="muted" style={{ fontSize: 11.5 }}>{p.duty !== 'Analyst' ? p.duty : p.inQueue ? 'In queue' : 'Not in queue'}</span></span>
                  <span className="load-bar" title={`${rest} assigned · ${hold} on hold · ${eers} EERS`}>
                    <i style={{ width: `${(rest / maxLoad) * 100}%` }} /><i className="hold" style={{ width: `${(hold / maxLoad) * 100}%` }} /><i className="eers" style={{ width: `${(eers / maxLoad) * 100}%` }} />
                  </span>
                  <b className="num r">{mine.length}</b>
                </div>
              )
            })}
            <div className="row small muted"><span className="row tight"><i className="dot" style={{ background: 'var(--accent)' }} />Assigned</span><span className="row tight"><i className="dot" style={{ background: 'var(--butter)' }} />On hold</span><span className="row tight"><i className="dot" style={{ background: 'var(--pink)' }} />EERS (Proci Backup)</span></div>
            <div className="callout small"><Icon name="info" size={16} /><span>New tickets go to whoever in the queue holds the fewest open tickets. EERS goes to the Proci Backup. <b>Rebalance</b> evens out the counts and moves tickets off anyone who left the queue.</span></div>
          </div>
        </section>
      </div>
      {open && <TicketDrawer n={open} onClose={() => setOpen(null)} />}
    </>
  )
}
