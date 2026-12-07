import { apply, db, type Action } from '@/lib/store'

export const dynamic = 'force-dynamic'

// Scope's own actions (approve intake, tag, resolve, rebalance, codes…). One endpoint, like a
// reducer: { type, ...fields }. Returns the result and the new state.
export async function POST(req: Request) {
  let a: Action
  try { a = (await req.json()) as Action } catch { return Response.json({ ok: false, error: 'Bad JSON' }, { status: 400 }) }
  const r = apply(a)
  return Response.json({ ...r, state: db() }, { status: r.ok ? 200 : 400 })
}
