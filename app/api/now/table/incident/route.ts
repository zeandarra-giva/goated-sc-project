import { createIncident, db } from '@/lib/store'

export const dynamic = 'force-dynamic'

// Mock of the ServiceNow Table API: GET/POST /api/now/table/incident.
// POST creates an incident the way a caller or the service portal would; ServiceNow's
// outbound webhook then pushes it to Scope's intake, where the Proci approves it.
//
//   curl -X POST localhost:3000/api/now/table/incident \
//     -H 'Content-Type: application/json' \
//     -d '{"short_description":"VPN keeps dropping","priority":"3","cmdb_ci":"GlobalConnect VPN"}'
export function GET(req: Request) {
  const u = new URL(req.url)
  const limit = Math.min(200, Number(u.searchParams.get('sysparm_limit')) || 50)
  const state = u.searchParams.get('state')
  const rows = db().incidents.filter((i) => !state || i.state === state).slice(-limit).reverse()
  return Response.json({ result: rows })
}

export async function POST(req: Request) {
  let body: Record<string, string> = {}
  try { body = await req.json() } catch { /* empty body = a random sample incident */ }
  const inc = createIncident(db(), body, 'POST')
  return Response.json({ result: inc }, { status: 201 })
}
