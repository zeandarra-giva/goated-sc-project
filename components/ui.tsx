'use client'
// Shared UI pieces, ported from Scope Lite's ui.js (same class names, same design system).
import { useEffect } from 'react'
import { Icon } from './Icon'
import type { Person, Prio, SlaInfo } from '@/lib/types'

export const cls = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export function fmtAgo(ms: number, now = Date.now()) {
  const m = Math.max(0, Math.round((now - ms) / 6e4))
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ${m % 60 ? `${m % 60}m ` : ''}ago`
  return `${Math.floor(h / 24)}d ago`
}
export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const fmtWhen = (ms: number) => new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
export function fmtLeft(ms: number) {
  const m = Math.round(Math.abs(ms) / 6e4)
  const s = m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`
  return ms < 0 ? `${s} over` : `${s} left`
}
export const nameOf = (roster: Person[], id: string | null | undefined) => (id === 'Scope' || id === 'ServiceNow' ? id : roster.find((p) => p.id === id)?.name || id || '—')
export const initials = (n: string) => n.split(' ').map((w) => w[0]).slice(0, 2).join('')

export function useEsc(fn: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') fn() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [fn])
}

export function Kpi({ label, icon, value, unit, foot, tone = 'sky', state, onClick }: { label: string; icon?: string; value: React.ReactNode; unit?: string; foot?: React.ReactNode; tone?: string; state?: 'good' | 'warn' | 'crit' | null; onClick?: () => void }) {
  return (
    <div className={cls('card kpi', `k-${state || tone}`, state && `state-${state}`)} onClick={onClick} style={onClick ? { cursor: 'pointer' } : undefined}>
      {icon && <span className="kpi-art" aria-hidden="true"><Icon name={icon} size={132} filled /></span>}
      <div className="kpi-label">{label}</div>
      <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <div className="kpi-v">{value}{unit && <small>{unit}</small>}</div>
      </div>
      {foot && <div className="kpi-foot">{foot}</div>}
    </div>
  )
}

export function Seg<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return <div className="seg" role="group">{options.map((o) => <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>
}

export function Modal({ title, sub, children, footer, onClose, wide }: { title: string; sub?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; onClose: () => void; wide?: boolean }) {
  useEsc(onClose)
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={cls('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-h">
          <div className="stack" style={{ gap: 2, flex: 1 }}><h2>{title}</h2>{sub && <div className="muted small">{sub}</div>}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  )
}

export function Drawer({ title, sub, actions, children, onClose, width }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; onClose: () => void; width?: number }) {
  useEsc(onClose)
  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" style={width ? { width: `min(${width}px, calc(100vw - 24px))` } : undefined}>
        <div className="drawer-h">
          <div className="stack" style={{ gap: 4, flex: 1, minWidth: 0 }}>{title}{sub}</div>
          {actions}
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        <div className="drawer-b">{children}</div>
      </aside>
    </>
  )
}

export const PrioPill = ({ p }: { p: Prio }) => <span className={`prio ${p}`}>{p}</span>
export const SlaPill = ({ s }: { s: SlaInfo }) => <span className={cls('pill', s.status === 'Breached' ? 'crit' : s.status === 'At risk' ? 'warn' : 'good')} title={`${s.status} · ${s.target} target`}>{s.status === 'Breached' && <b>!</b>}{fmtLeft(s.leftMs)}</span>
export const TagPill = ({ tag }: { tag: string }) => <span className={cls('pill', tag === 'Resolved' ? 'good' : tag === 'On Hold' ? 'warn' : tag === 'Transferred' || tag === 'Assigned' ? 'accent' : '')}>{tag}</span>
export const Avatar = ({ name, size = 26 }: { name: string; size?: number }) => <span className="av" style={{ width: size, height: size, fontSize: size * 0.4 }}>{initials(name)}</span>

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>
}
