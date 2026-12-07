'use client'
import { useScope } from './ScopeProvider'
import { Empty, PrioPill, SlaPill, TagPill, cls, fmtAgo, nameOf } from './ui'
import { isOpen, sla } from '@/lib/rules'
import type { Ticket } from '@/lib/types'

// Tickets table. Rows approved in the last 10 seconds flash so the audience sees them land.
export function QueueTable({ tickets, onOpen, sel, showOwner = true, empty }: { tickets: Ticket[]; onOpen: (n: string) => void; sel?: string | null; showOwner?: boolean; empty?: React.ReactNode }) {
  const { state } = useScope()
  const now = state!.now
  if (!tickets.length) return <Empty>{empty || 'No tickets.'}</Empty>
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead><tr><th>Ticket</th><th>Pri</th><th>Short description</th>{showOwner && <th>Owner</th>}<th>Status</th><th>SLA</th><th>Age</th></tr></thead>
        <tbody>
          {tickets.map((t) => {
            const s = sla(t, state!.settings, now)
            return (
              <tr key={t.n} className={cls('click', sel === t.n && 'sel', now - t.ingestedAt < 10000 && 'flash')} onClick={() => onOpen(t.n)}>
                <td className="mono nowrap">{t.n}</td>
                <td><PrioPill p={t.priority} /></td>
                <td style={{ minWidth: 220 }}><div>{t.short}</div><div className="small muted">{t.app}{t.eers && <> · <b style={{ color: 'var(--tag-pink-ink)' }}>EERS</b></>}</div></td>
                {showOwner && <td className="small nowrap" title={t.reason}>{nameOf(state!.roster, t.assignee)}</td>}
                <td><TagPill tag={t.tag} /></td>
                <td className="nowrap">{isOpen(t) ? <SlaPill s={s} /> : <span className="muted small">—</span>}</td>
                <td className="small nowrap muted">{fmtAgo(t.createdAt, now)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
