'use client'
// Client state: polls /api/state, holds who is signed in (demo sign-in, per browser), sends
// actions, shows toasts, and runs the optional "live feed" that makes ServiceNow send a new
// incident every few seconds.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Person, ScopeState } from '@/lib/types'
import type { Action } from '@/lib/store'

type Toast = { id: number; text: string; tone?: 'crit' }
type DistAction = Action extends infer A ? (A extends { by: string } ? Omit<A, 'by'> : A) : never

interface Ctx {
  state: ScopeState | null
  me: Person | null
  signIn: (id: string | null) => void
  act: (a: DistAction) => Promise<boolean>
  toast: (text: string, tone?: 'crit') => void
  toasts: Toast[]
  feed: number // seconds between simulated incidents; 0 = off
  setFeed: (s: number) => void
  theme: 'light' | 'dark'
  setTheme: (t: 'light' | 'dark') => void
}
const C = createContext<Ctx | null>(null)
export const useScope = () => { const c = useContext(C); if (!c) throw new Error('ScopeProvider missing'); return c }

export function ScopeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ScopeState | null>(null)
  const [meId, setMeId] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [feed, setFeed] = useState(0)
  const [theme, setThemeS] = useState<'light' | 'dark'>('light')
  const tid = useRef(0)

  const load = useCallback(async () => {
    try { const r = await fetch('/api/state', { cache: 'no-store' }); if (r.ok) setState(await r.json()) } catch { /* server restarting */ }
  }, [])

  useEffect(() => {
    setMeId(localStorage.getItem('scope-me'))
    const t = (localStorage.getItem('scope-theme') as 'light' | 'dark') || 'light'
    setThemeS(t)
    document.documentElement.setAttribute('data-app-theme', t)
    load()
    const iv = setInterval(load, 2000)
    return () => clearInterval(iv)
  }, [load])

  const toast = useCallback((text: string, tone?: 'crit') => {
    const id = ++tid.current
    setToasts((l) => [...l, { id, text, tone }])
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), 3200)
  }, [])

  const act = useCallback(async (a: DistAction) => {
    const r = await fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...a, by: meId }) })
    const j = await r.json()
    if (j.state) setState(j.state)
    toast(j.ok ? j.msg : j.error, j.ok ? undefined : 'crit')
    return !!j.ok
  }, [meId, toast])

  // Live feed: ServiceNow sends a new incident every `feed` seconds (P1 / EERS now and then).
  useEffect(() => {
    if (!feed) return
    const iv = setInterval(() => {
      const r = Math.random()
      fetch('/api/actions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'simulate', kind: r < 0.08 ? 'p1' : r < 0.22 ? 'eers' : 'one' }) })
        .then((x) => x.json()).then((j) => { if (j.state) setState(j.state); if (j.ok) toast(`New from ServiceNow: ${j.msg.replace('ServiceNow sent ', '')}`) })
    }, feed * 1000)
    return () => clearInterval(iv)
  }, [feed, toast])

  const signIn = (id: string | null) => { if (id) localStorage.setItem('scope-me', id); else localStorage.removeItem('scope-me'); setMeId(id) }
  const setTheme = (t: 'light' | 'dark') => { localStorage.setItem('scope-theme', t); document.documentElement.setAttribute('data-app-theme', t); setThemeS(t) }
  const me = state?.roster.find((p) => p.id === meId) || null

  return <C.Provider value={{ state, me, signIn, act, toast, toasts, feed, setFeed, theme, setTheme }}>{children}</C.Provider>
}
