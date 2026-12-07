'use client'
// Knowledge Base = the team's resolution code library. Log, edit, archive and restore codes;
// each code shows its fix, steps, runbook and the tickets resolved with it. Copilot answers
// from this list.
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { useScope } from '@/components/ScopeProvider'
import { PageHead } from '@/components/Shell'
import { Icon } from '@/components/Icon'
import { Drawer, Empty, Kpi, Modal, Seg, cls, fmtWhen, nameOf } from '@/components/ui'
import { ROOT_CAUSES, catLabel } from '@/lib/catalog'
import { uses30 } from '@/lib/rules'
import type { ResCode } from '@/lib/types'

export default function KbPage() {
  return <Suspense><Kb /></Suspense>
}

function Kb() {
  const { state, act, toast } = useScope()
  const params = useSearchParams()
  const s = state!
  const now = s.now
  const [show, setShow] = useState<'active' | 'archived'>('active')
  const [q, setQ] = useState('')
  const [cause, setCause] = useState('')
  const [open, setOpen] = useState<string | null>(params.get('code'))
  const [form, setForm] = useState<Partial<ResCode> | null>(null)
  const all = s.codes
  const active = all.filter((c) => !c.archived)
  const used = (c: ResCode) => uses30(c.code, s.tickets, now)
  const total = (c: ResCode) => s.tickets.filter((t) => t.res?.code === c.code).length
  const last = (c: ResCode) => Math.max(0, ...s.tickets.filter((t) => t.res?.code === c.code).map((t) => t.res!.at))
  const needle = q.trim().toLowerCase()
  const rows = all
    .filter((c) => (show === 'archived' ? c.archived : !c.archived))
    .filter((c) => !cause || c.cause === cause)
    .filter((c) => !needle || [c.code, c.title, c.steps, c.runbook, catLabel(c.cause, c.sub)].some((x) => x.toLowerCase().includes(needle)))
    .sort((a, b) => used(b) - used(a) || a.code.localeCompare(b.code))
  const cur = open ? all.find((c) => c.code === open) : null
  const copy = (c: ResCode) => { navigator.clipboard?.writeText(`${c.code} – ${c.title}\nCategory: ${catLabel(c.cause, c.sub)}\nSteps:\n${c.steps}\nRunbook / KB: ${c.runbook}`); toast(`${c.code} copied for ServiceNow`) }
  const idle = active.filter((c) => !used(c)).length

  return (
    <>
      <PageHead title="Knowledge Base" desc="The team's resolution codes: what each one fixes and how. Copilot answers from this list." />
      <section className="grid g-kpi">
        <Kpi label="Active codes" icon="book" value={active.length} foot={`${all.length - active.length} archived`} />
        <Kpi label="Used in the last 30 days" icon="check" tone="navy" value={active.length - idle} unit={` of ${active.length}`} foot={`${active.reduce((n, c) => n + used(c), 0)} resolutions with a code`} />
        <Kpi label="Not used in 30 days" icon="clock" tone="ice" value={idle} foot={idle ? 'Still needed, or archive it?' : 'Every active code is in use'} />
      </section>
      <section className="card">
        <div className="card-h"><h2>Resolution codes</h2>
          <Seg value={show} onChange={setShow} options={[{ id: 'active', label: `Active (${active.length})` }, { id: 'archived', label: `Archived (${all.length - active.length})` }]} />
          <span className="spacer" />
          <div className="kb-search"><Icon name="search" size={15} /><input type="search" placeholder="Search code, fix, steps" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="in sm" value={cause} onChange={(e) => setCause(e.target.value)}><option value="">All categories</option>{Object.entries(ROOT_CAUSES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</select>
          <button className="btn sm primary" onClick={() => setForm({ cause: 'NET', sub: 'DNS', title: '', steps: '', runbook: '' })}><Icon name="plus" size={14} />Log a code</button>
        </div>
        <div className="card-pad tbl-wrap">
          {rows.length ? <table className="tbl">
            <thead><tr><th>Code</th><th>Fix</th><th>Category</th><th className="r">Uses (30d)</th><th className="r">All time</th><th>Last used</th><th /></tr></thead>
            <tbody>{rows.map((c) => (
              <tr key={c.code} className={cls('click', open === c.code && 'sel')} onClick={() => setOpen(c.code)}>
                <td><span className="code-chip">{c.code}</span></td>
                <td><div>{c.title}</div><div className="small muted"><Icon name="doc" size={12} /> {c.runbook}</div></td>
                <td className="small ink2">{catLabel(c.cause, c.sub)}</td>
                <td className="r num">{used(c) || <span className="muted">0</span>}</td>
                <td className="r num">{total(c) || <span className="muted">0</span>}</td>
                <td className="small nowrap">{last(c) ? fmtWhen(last(c)) : <span className="muted">Never</span>}</td>
                <td className="r nowrap" onClick={(e) => e.stopPropagation()}>
                  <button className="btn ghost sm" title="Copy for ServiceNow" onClick={() => copy(c)}><Icon name="copy" size={13} /></button>
                  {c.archived ? <button className="btn sm" onClick={() => act({ type: 'codeArchive', code: c.code, archived: false })}><Icon name="refresh" size={13} />Restore</button>
                    : <><button className="btn ghost sm" title="Edit" onClick={() => setForm(c)}><Icon name="edit" size={13} /></button><button className="btn ghost sm" title="Archive" onClick={() => act({ type: 'codeArchive', code: c.code, archived: true })}><Icon name="folder" size={13} /></button></>}
                </td>
              </tr>))}</tbody>
          </table> : <Empty>{needle || cause ? 'No codes match.' : show === 'archived' ? 'No archived codes.' : 'No resolution codes yet.'}</Empty>}
        </div>
      </section>

      {cur && (
        <Drawer onClose={() => setOpen(null)} width={600}
          title={<><span className="row tight"><span className="code-chip" style={{ fontSize: 13 }}>{cur.code}</span>{cur.archived && <span className="pill">Archived</span>}</span><h2 className="drawer-title">{cur.title}</h2></>}
          sub={<span className="muted small">{catLabel(cur.cause, cur.sub)}</span>}
          actions={<><button className="btn ghost sm" onClick={() => copy(cur)}><Icon name="copy" size={14} />Copy</button>{!cur.archived && <button className="btn sm" onClick={() => setForm(cur)}><Icon name="edit" size={14} />Edit</button>}</>}>
          <div className="stack lg">
            <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Steps</span>{cur.steps ? <div className="ho-body">{cur.steps}</div> : <span className="muted small">No steps yet.</span>}</div>
            <dl className="qm-dl">
              <dt>Runbook / KB</dt><dd>{cur.runbook || '—'}</dd>
              <dt>Logged</dt><dd>{nameOf(s.roster, cur.by)}, {fmtWhen(cur.at)}</dd>
              <dt>Used</dt><dd>{total(cur)} tickets, {used(cur)} in the last 30 days</dd>
            </dl>
            <Link className="btn sm" href={`/copilot?q=${encodeURIComponent(`When should I use ${cur.code}?`)}`} style={{ alignSelf: 'flex-start' }}><Icon name="spark" size={14} />Ask Copilot about this code</Link>
            <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Tickets resolved with it</span>
              {s.tickets.filter((t) => t.res?.code === cur.code).sort((a, b) => b.res!.at - a.res!.at).slice(0, 15).map((t) => (
                <div key={t.n} className="row small" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                  <span><span className="mono">{t.n}</span> <span className="ink2">{t.short}</span></span><span className="muted nowrap">{nameOf(s.roster, t.res!.by)} · {fmtWhen(t.res!.at)}</span>
                </div>))}
            </div>
            <div className="stack" style={{ gap: 6 }}><span className="eyebrow">History</span>
              <div className="timeline">{[...cur.log].reverse().map((l, i) => <div key={i} className="tl-item"><div>{l.what}</div><div className="muted">{nameOf(s.roster, l.by)} · {fmtWhen(l.at)}</div></div>)}</div>
            </div>
          </div>
        </Drawer>
      )}

      {form && <CodeForm init={form} onClose={() => setForm(null)} onSave={async (d) => { if (await act({ type: 'codeSave', code: d as ResCode })) setForm(null) }} />}
    </>
  )
}

function CodeForm({ init, onClose, onSave }: { init: Partial<ResCode>; onClose: () => void; onSave: (d: Partial<ResCode>) => void }) {
  const [d, setD] = useState(init)
  const editing = !!init.code
  const subs = ROOT_CAUSES[d.cause || 'NET'].subs
  return (
    <Modal title={editing ? `Edit ${init.code}` : 'Log a resolution code'} sub={editing ? catLabel(init.cause!, init.sub!) : 'The number is the next free one in the category.'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => onSave(d)}>{editing ? 'Save' : 'Log code'}</button></>}>
      {!editing && <div className="row">
        <label className="field" style={{ flex: 1 }}><span>Category</span><select className="in" value={d.cause} onChange={(e) => setD({ ...d, cause: e.target.value, sub: Object.keys(ROOT_CAUSES[e.target.value].subs)[0] })}>{Object.entries(ROOT_CAUSES).map(([k, r]) => <option key={k} value={k}>{r.label}</option>)}</select></label>
        <label className="field" style={{ flex: 1 }}><span>Subcategory</span><select className="in" value={d.sub} onChange={(e) => setD({ ...d, sub: e.target.value })}>{Object.entries(subs).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>}
      <label className="field"><span>The fix (one line)</span><input className="in" value={d.title || ''} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="e.g. Reset VPN client profile and reissue certificate" /></label>
      <label className="field"><span>Steps</span><textarea className="in" rows={5} value={d.steps || ''} onChange={(e) => setD({ ...d, steps: e.target.value })} placeholder={'1. …\n2. …'} /></label>
      <label className="field"><span>Runbook / KB article</span><input className="in" value={d.runbook || ''} onChange={(e) => setD({ ...d, runbook: e.target.value })} placeholder="e.g. RB-112 VPN client recovery" /></label>
    </Modal>
  )
}
