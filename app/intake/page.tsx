'use client'
// ServiceNow intake: incidents ServiceNow pushes to Scope wait here until the Proci (Main
// Proci, Proci Backup or a lead) approves them into the queue. Approval hands each ticket out
// by fair share and writes the assignment back to ServiceNow (simulated).
// The right column is the prototype's ServiceNow simulator and the integration log.
import { useState } from 'react'
import { useScope } from '@/components/ScopeProvider'
import { PageHead } from '@/components/Shell'
import { Icon } from '@/components/Icon'
import { Empty, Modal, PrioPill, cls, fmtAgo, fmtTime, nameOf } from '@/components/ui'
import { pickAssignee } from '@/lib/rules'
import type { ApiLogEntry, IntakeItem } from '@/lib/types'

export default function Intake() {
  const { state, me, act, toast, feed, setFeed } = useScope()
  const [rejecting, setRejecting] = useState<IntakeItem | null>(null)
  const [why, setWhy] = useState('')
  const [form, setForm] = useState({ short_description: '', priority: '3', cmdb_ci: '' })
  const [openLog, setOpenLog] = useState<number | null>(null)
  const s = state!
  const now = s.now
  const canApprove = !!me && (me.accessRole === 'Lead' || me.duty !== 'Analyst')
  const pending = s.intake.filter((i) => i.status === 'pending').sort((a, b) => a.receivedAt - b.receivedAt)
  const decided = s.intake.filter((i) => i.status !== 'pending' && (i.decidedAt || 0) > now - 8 * 36e5).sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0)).slice(0, 8)
  const incOf = (i: IntakeItem) => s.incidents.find((x) => x.sys_id === i.sys_id)!
  const proci = s.roster.find((p) => p.duty === 'Main Proci')

  // Where each pending ticket would go if approved now (in order, so the preview stays fair).
  const preview = new Map<string, string>()
  {
    const sim = [...s.tickets]
    for (const it of pending) {
      const pick = pickAssignee({ eers: it.eers }, s.roster, sim, s.settings)
      preview.set(it.number, pick.to ? nameOf(s.roster, pick.to) : 'Nobody in the queue')
      if (pick.to) sim.push({ n: it.number, assignee: pick.to, tag: 'Assigned', ingestedAt: Date.now() + sim.length } as (typeof sim)[number])
    }
  }

  async function postIncident() {
    if (!form.short_description.trim()) return toast('Write a short description', 'crit')
    const r = await fetch('/api/now/table/incident', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
    const j = await r.json()
    toast(`ServiceNow created ${j.result.number}`)
    setForm({ short_description: '', priority: '3', cmdb_ci: '' })
  }

  return (
    <>
      <PageHead title="ServiceNow intake" desc="New incidents from ServiceNow wait here. The Proci approves them into the queue, and Scope hands each one out by fair share." />
      <div className="flow" aria-label="How a ticket flows">
        <span className="step">ServiceNow incident</span><Icon name="arrowR" size={14} />
        <span className="step">Webhook → Scope</span><Icon name="arrowR" size={14} />
        <span className="step on">Proci approves</span><Icon name="arrowR" size={14} />
        <span className="step">Fair-share hand-out</span><Icon name="arrowR" size={14} />
        <span className="step">Analyst resolves with a code</span><Icon name="arrowR" size={14} />
        <span className="step">Write-back to ServiceNow</span>
      </div>

      <div className="two-col">
        <div className="stack lg">
          <section className="card">
            <div className="card-h"><h2>Waiting for approval</h2><span className="pill warn">{pending.length}</span><span className="spacer" />
              <button className="btn primary sm" disabled={!canApprove || !pending.length} onClick={() => act({ type: 'approveAll' })}><Icon name="check" size={14} />Approve all</button>
            </div>
            <div className="card-pad stack">
              {!canApprove && <div className="callout warn small"><Icon name="lock" size={16} /><span>Only today&apos;s Main Proci{proci ? ` (${proci.name})` : ''}, the Proci Backup or a lead can approve intake. Switch who you are in the profile menu to try it.</span></div>}
              {pending.length ? (
                <div className="tbl-wrap"><table className="tbl">
                  <thead><tr><th>Incident</th><th>Pri</th><th>Short description</th><th>Goes to</th><th /></tr></thead>
                  <tbody>{pending.map((i) => { const inc = incOf(i); return (
                    <tr key={i.number} className={cls(now - i.receivedAt < 8000 && 'flash')}>
                      <td className="mono nowrap">{i.number}</td>
                      <td><PrioPill p={`P${inc.priority}` as 'P1'} /></td>
                      <td style={{ minWidth: 200 }}><div>{inc.short_description}</div><div className="small muted">{fmtAgo(i.receivedAt, now)} · {inc.cmdb_ci} · caller {inc.caller_id}{i.eers && <> · <b style={{ color: 'var(--tag-pink-ink)' }}>EERS</b></>}</div></td>
                      <td className="small nowrap">{preview.get(i.number)}<div className="muted" style={{ fontSize: 11.5 }}>{i.eers ? 'Proci Backup (EERS)' : 'fewest open tickets'}</div></td>
                      <td className="r nowrap">
                        <button className="btn sm primary" disabled={!canApprove} onClick={() => act({ type: 'approve', number: i.number })}>Approve</button>{' '}
                        <button className="btn sm ghost" disabled={!canApprove} onClick={() => { setWhy(''); setRejecting(i) }}>Reject</button>
                      </td>
                    </tr>) })}</tbody>
                </table></div>
              ) : <Empty>Intake is clear. Trigger an incident in the ServiceNow simulator on the right, or turn on the live feed.</Empty>}
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Decided in the last 8 hours</h2></div>
            <div className="card-pad">
              {decided.length ? <table className="tbl"><tbody>{decided.map((i) => { const inc = incOf(i); const t = s.tickets.find((x) => x.n === i.number); return (
                <tr key={i.number}>
                  <td className="mono nowrap">{i.number}</td>
                  <td className="small">{inc.short_description}</td>
                  <td><span className={cls('pill', i.status === 'approved' ? 'good' : 'crit')}>{i.status === 'approved' ? 'Approved' : 'Rejected'}</span></td>
                  <td className="small nowrap">{i.status === 'approved' ? <>→ {nameOf(s.roster, t?.assignee)}</> : <span className="muted">{i.note || 'no reason'}</span>}</td>
                  <td className="small muted nowrap">{nameOf(s.roster, i.decidedBy)} · {fmtTime(i.decidedAt!)}</td>
                </tr>) })}</tbody></table> : <Empty>Nothing decided yet.</Empty>}
            </div>
          </section>
        </div>

        <div className="stack lg">
          <section className="card">
            <div className="card-h"><h2>ServiceNow simulator</h2><span className="pill">prototype</span></div>
            <div className="card-pad stack lg">
              <div className="sim-grid">
                <button className="sim-btn" onClick={() => act({ type: 'simulate', kind: 'one' })}><b><Icon name="plus" size={14} />Incoming ticket</b><span>One random P2–P4 incident</span></button>
                <button className="sim-btn" onClick={() => act({ type: 'simulate', kind: 'p1' })}><b><Icon name="alert" size={14} />Critical P1</b><span>30-minute SLA</span></button>
                <button className="sim-btn" onClick={() => act({ type: 'simulate', kind: 'eers' })}><b><Icon name="flag" size={14} />EERS ticket</b><span>Goes to the Proci Backup</span></button>
                <button className="sim-btn" onClick={() => act({ type: 'simulate', kind: 'burst' })}><b><Icon name="bolt" size={14} />Burst of 5</b><span>Morning rush</span></button>
              </div>
              <label className="row" style={{ justifyContent: 'space-between' }}>
                <span className="stack" style={{ gap: 0 }}><b style={{ fontWeight: 500, fontSize: 13.5 }}>Live feed</b><span className="muted small">ServiceNow sends a new incident on its own</span></span>
                <select className="in sm" value={feed} onChange={(e) => setFeed(Number(e.target.value))}>
                  <option value={0}>Off</option><option value={8}>Every 8 s</option><option value={20}>Every 20 s</option><option value={45}>Every 45 s</option>
                </select>
              </label>
              <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
                <b style={{ fontWeight: 500, fontSize: 13.5 }}>Create an incident through the API</b>
                <input className="in" placeholder="Short description, e.g. Laptop can't connect to VPN" value={form.short_description} onChange={(e) => setForm({ ...form, short_description: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') postIncident() }} />
                <div className="row">
                  <select className="in sm" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{['1', '2', '3', '4'].map((p) => <option key={p} value={p}>P{p}</option>)}</select>
                  <input className="in" style={{ flex: 1, padding: '3px 12px', fontSize: 12.5 }} placeholder="Configuration item (optional)" value={form.cmdb_ci} onChange={(e) => setForm({ ...form, cmdb_ci: e.target.value })} />
                  <button className="btn sm primary" onClick={postIncident}><Icon name="send" size={13} />POST</button>
                </div>
                <pre className="json">{`curl -X POST http://localhost:3000/api/now/table/incident \\
  -H 'Content-Type: application/json' \\
  -d '{"short_description":"${form.short_description || 'VPN keeps dropping'}","priority":"${form.priority}"}'`}</pre>
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Integration log</h2><span className="spacer" /><span className="muted small">IN = ServiceNow → Scope · OUT = Scope → ServiceNow</span></div>
            <div className="card-pad apilog">
              {s.apiLog.slice(0, 40).map((l: ApiLogEntry) => (
                <div key={l.id} onClick={() => setOpenLog(openLog === l.id ? null : l.id)}>
                  <div className="apilog-row">
                    <span className="dir">{l.dir.toUpperCase()} {fmtTime(l.at)}</span>
                    <span className={cls('method', l.method)}>{l.method}</span>
                    <span><span className="mono" style={{ fontSize: 11.5 }}>{l.path}</span> <span className="muted">{l.status}</span><div>{l.summary}</div></span>
                  </div>
                  {openLog === l.id && l.body != null && <pre className="json">{JSON.stringify(l.body, null, 2)}</pre>}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {rejecting && (
        <Modal title={`Reject ${rejecting.number}?`} sub={incOf(rejecting).short_description} onClose={() => setRejecting(null)}
          footer={<><button className="btn" onClick={() => setRejecting(null)}>Cancel</button><button className="btn danger" onClick={async () => { await act({ type: 'reject', number: rejecting.number, note: why }); setRejecting(null) }}>Reject</button></>}>
          <label className="field"><span>Why (shown in the intake log)</span>
            <select className="in" value={why} onChange={(e) => setWhy(e.target.value)}>
              <option value="">Pick a reason</option><option>Duplicate of an open ticket</option><option>Wrong assignment group: send back</option><option>Not an incident: service request</option><option>Spam / test</option>
            </select>
          </label>
        </Modal>
      )}
    </>
  )
}
