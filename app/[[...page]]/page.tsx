'use client'
// Every Scope page (/, /qm, /handover, /explorer, /reports, /team, /kb, /copilot, /settings)
// is drawn by the same client-only app: it reads the browser's storage and the team's ops log.
import dynamic from 'next/dynamic'

const ScopeRoot = dynamic(() => import('@/components/ScopeRoot'), {
  ssr: false,
  loading: () => <p style={{ padding: 32, fontFamily: 'sans-serif' }}>Loading Scope…</p>,
})

export default function Page() {
  return <ScopeRoot />
}
