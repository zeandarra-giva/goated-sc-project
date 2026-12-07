'use client'
// The one React root for Scope. It draws S.App() and re-renders whenever a Scope module calls
// S.render() (directly or through S.dispatch / S.set), at most once per frame.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { S } from '@/lib/scope'
import '@/lib/scope/llm-copilot'
import '@/lib/scope/auto-handover'
import '@/lib/scope/dev-states'
import '@/lib/scope/report-seed'
import '@/lib/scope/live-feed'

export default function ScopeRoot() {
  useSyncExternalStore(S.subscribe, S.getVersion, S.getVersion)
  const ref = useRef<HTMLDivElement>(null)
  S.resetOverlays()
  let tree
  try {
    tree = S.App()
  } catch (err) {
    console.error(err)
    tree = <div className="callout crit" style={{ margin: 24 }}><b>Something broke while drawing this page.</b> {err instanceof Error ? err.message : String(err)}. Reload the page; if it keeps happening, file it as a bug.</div>
  }
  useLayoutEffect(() => { if (ref.current) S.afterRender(ref.current) })
  return <div id="root" ref={ref}>{tree}</div>
}
