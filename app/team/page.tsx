'use client'
// Team Management: today's roles (Main Proci, Proci Backup), who is in the queue, and load.
import { useScope } from '@/components/ScopeProvider'
import { PageHead } from '@/components/Shell'
import { Avatar } from '@/components/ui'
import { Icon } from '@/components/Icon'
import { isOpen } from '@/lib/rules'
import type { Duty } from '@/lib/types'

export default function Team() {
  const { state, act } = useScope()
  const s = state!
  const today = new Date(s.now); today.setHours(0, 0, 0, 0)
  return (
    <>
      <PageHead title="Team Management" desc="Today's roles and who is taking tickets. The Main Proci approves intake; the Proci Backup takes EERS." />
      <section className="card">
        <div className="card-h"><h2>Roster · today</h2></div>
        <div className="card-pad tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Person</th><th>Access</th><th>Shift</th><th>Today&apos;s role</th><th className="r">Open</th><th className="r">Handled today</th><th>In the queue</th></tr></thead>
            <tbody>{s.roster.map((p) => {
              const open = s.tickets.filter((t) => t.assignee === p.id && isOpen(t)).length
              const handled = s.tickets.filter((t) => t.res?.by === p.id && t.res.at >= +today).length
              return (
                <tr key={p.id}>
                  <td><span className="row"><Avatar name={p.name} /><span className="stack" style={{ gap: 0 }}><b style={{ fontWeight: 500 }}>{p.name}</b><span className="mono muted" style={{ fontSize: 11 }}>{p.id}</span></span></span></td>
                  <td>{p.accessRole === 'Lead' ? <span className="pill accent">Lead</span> : 'Analyst'}</td>
                  <td>{p.shift}</td>
                  <td><select className="in sm" value={p.duty} onChange={(e) => act({ type: 'duty', id: p.id, duty: e.target.value as Duty })}>{['Analyst', 'Main Proci', 'Proci Backup'].map((d) => <option key={d}>{d}</option>)}</select></td>
                  <td className="r num">{open}</td>
                  <td className="r num">{handled}</td>
                  <td><button className="switch" role="switch" aria-checked={p.inQueue} aria-label={`${p.name} in the queue`} onClick={() => act({ type: 'inQueue', id: p.id, on: !p.inQueue })} /></td>
                </tr>
              )
            })}</tbody>
          </table>
        </div>
      </section>
      <div className="callout small"><Icon name="info" size={16} /><span>Switching someone out of the queue stops new tickets going to them. Press <b>Rebalance</b> on Home to move their open tickets to the others.</span></div>
    </>
  )
}
