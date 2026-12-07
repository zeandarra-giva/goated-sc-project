// The team roster (data/roster.json). data/roster.example.json shows the format.
import { json, readRoster, text } from '@/lib/server/data'
export const dynamic = 'force-dynamic'

export function GET() {
  const r = readRoster()
  if (r == null) return text(500, "data/roster.json isn't valid JSON. Compare it with data/roster.example.json.")
  return json(JSON.stringify(r))
}
