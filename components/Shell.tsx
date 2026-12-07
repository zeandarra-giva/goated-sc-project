'use client'
// App shell: demo sign-in (pick someone from the roster), the black sidebar, the header with
// the ServiceNow connection pill, and toasts.
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { useScope } from './ScopeProvider'
import { Icon } from './Icon'
import { Avatar, cls, fmtTime } from './ui'
import { isOpen, sla } from '@/lib/rules'

const NAV: [string, { href: string; label: string; icon: string }[]][] = [
  ['General', [
    { href: '/', label: 'Home', icon: 'home' },
    { href: '/intake', label: 'ServiceNow intake', icon: 'upload' },
    { href: '/my-queue', label: 'My queue', icon: 'clip' },
  ]],
  ['Reports', [{ href: '/explorer', label: 'Ticket Explorer', icon: 'search' }]],
  ['Tools', [
    { href: '/team', label: 'Team Management', icon: 'team' },
    { href: '/kb', label: 'Knowledge Base', icon: 'book' },
    { href: '/copilot', label: 'Copilot', icon: 'spark' },
  ]],
]

function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  return Math.ceil(((+t - +new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 864e5 + 1) / 7)
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { state, me, signIn, toasts, theme, setTheme, act, feed } = useScope()
  const path = usePathname()
  const [menu, setMenu] = useState(false)

  if (!state) return <div className="boot">Loading Scope…</div>
  if (!me) return <><SignIn />{toastLayer(toasts)}</>

  const now = state.now
  const pending = state.intake.filter((i) => i.status === 'pending').length
  const breached = state.tickets.filter((t) => isOpen(t) && sla(t, state.settings, now).status === 'Breached').length
  const mine = state.tickets.filter((t) => t.assignee === me.id && isOpen(t)).length
  const last = state.apiLog.find((l) => l.dir === 'in')
  const d = new Date(now)

  return (
    <>
      <div className="app">
        <nav className="rail" aria-label="Main">
          <div className="brand">
            <div className="brand-mark">SC</div>
            <div className="brand-text"><div className="brand-name">scope</div><div className="brand-sub">Solution Center Hub</div></div>
          </div>
          <div className="rail-nav">
            {NAV.map(([group, items]) => (
              <div key={group} style={{ display: 'contents' }}>
                <div className="rail-group">{group}</div>
                {items.map((p) => {
                  const on = p.href === '/' ? path === '/' : path.startsWith(p.href)
                  return (
                    <Link key={p.href} href={p.href} className="nav-btn" aria-current={on ? 'page' : undefined}>
                      <Icon name={p.icon} /><span className="nav-label">{p.label}</span>
                      {p.href === '/' && breached > 0 && <span className="nav-count" title="Tickets past SLA">{breached}</span>}
                      {p.href === '/intake' && pending > 0 && <span className="nav-count sugg-count" title="Waiting for the Proci to approve">{pending}</span>}
                      {p.href === '/my-queue' && mine > 0 && <span className="nav-count nav-plain" title="Your open tickets">{mine}</span>}
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>
          <div className="rail-foot">Prototype · simulated ServiceNow</div>
          <div className="profile-wrap">
            <button className="profile-btn" onClick={() => setMenu((m) => !m)} aria-expanded={menu}>
              <Avatar name={me.name} size={32} />
              <span className="profile-text"><b>{me.name}</b><span>{me.duty === 'Analyst' ? me.accessRole : me.duty}</span></span>
              <Icon name="chevUp" size={14} />
            </button>
            {menu && (
              <div className="profile-menu" onMouseLeave={() => setMenu(false)}>
                <div className="pm-h">View as (demo)</div>
                {state.roster.map((p) => (
                  <button key={p.id} className={cls('pm-item', p.id === me.id && 'on')} onClick={() => { signIn(p.id); setMenu(false) }}>
                    <Avatar name={p.name} size={22} />{p.name}<span className="muted small">{p.duty !== 'Analyst' ? p.duty : p.accessRole}</span>
                  </button>
                ))}
                <div className="pm-sep" />
                <button className="pm-item" onClick={() => { if (confirm('Reset all demo data?')) act({ type: 'reset' }); setMenu(false) }}><Icon name="refresh" size={15} />Reset demo data</button>
                <button className="pm-item" onClick={() => { signIn(null); setMenu(false) }}><Icon name="logout" size={15} />Sign out</button>
              </div>
            )}
          </div>
        </nav>
        <div className="main">
          <header className="header">
            <div />
            <div className="header-center">
              <Link href="/intake" className="snow-pill">
                <span className="snow-ic"><Icon name="refresh" size={15} /></span>
                <b>ServiceNow</b>
                <span className="row tight muted snow-live"><span className={cls('dot', 'live')} />{feed ? `Live feed · every ${feed}s` : 'Connected'}{last ? ` · last ${fmtTime(last.at)}` : ''}</span>
                {pending > 0 && <span className="pill warn">{pending} to approve</span>}
              </Link>
            </div>
            <div className="header-right">
              <div className="date-chip" title="Local time">
                <b>{d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}</b>
                <span className="muted small">{fmtTime(now)} · Week {isoWeek(d)}</span>
              </div>
              <button className="icon-btn theme-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
            </div>
          </header>
          <main className="page">{children}</main>
        </div>
      </div>
      {toastLayer(toasts)}
    </>
  )
}

function toastLayer(toasts: { id: number; text: string; tone?: 'crit' }[]) {
  return <div className="toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={cls('toast', t.tone === 'crit' && 'toast-crit')}><Icon name={t.tone === 'crit' ? 'alert' : 'check'} size={16} />{t.text}</div>)}</div>
}

function SignIn() {
  const { state, signIn } = useScope()
  return (
    <div className="signin">
      <div className="signin-card">
        <div className="brand" style={{ padding: 0 }}><div className="brand-mark">SC</div><div><div className="brand-name" style={{ color: 'var(--ink)' }}>scope</div><div className="muted small">Solution Center Hub</div></div></div>
        <h1>Sign in</h1>
        <p className="muted">Prototype sign-in: pick who you are today. In production this is SSO.</p>
        <div className="stack">
          {state!.roster.map((p) => (
            <button key={p.id} className="signin-row" onClick={() => signIn(p.id)}>
              <Avatar name={p.name} size={34} />
              <span className="stack" style={{ gap: 0, flex: 1, textAlign: 'left' }}><b>{p.name}</b><span className="muted small">{p.accessRole} · {p.shift} shift</span></span>
              {p.duty !== 'Analyst' && <span className="pill accent">{p.duty}</span>}
              <Icon name="arrowR" size={16} />
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function PageHead({ title, desc, aside }: { title: string; desc?: string; aside?: React.ReactNode }) {
  return <div className="page-head"><div className="page-head-t"><h1>{title}</h1>{desc && <p>{desc}</p>}</div>{aside}</div>
}
