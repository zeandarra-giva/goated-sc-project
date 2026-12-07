import { db } from '@/lib/store'

export const dynamic = 'force-dynamic'

// GET /api/now/table/incident/{sys_id or number}
export async function GET(_req: Request, ctx: { params: Promise<{ sys_id: string }> }) {
  const { sys_id } = await ctx.params
  const inc = db().incidents.find((i) => i.sys_id === sys_id || i.number === sys_id)
  if (!inc) return Response.json({ error: { message: 'No Record found', detail: 'Record doesn\'t exist or ACL restricts the record retrieval' }, status: 'failure' }, { status: 404 })
  return Response.json({ result: inc })
}
