// The shared operations log (data/ops.jsonl): GET the whole log, POST one event.
import fs from 'node:fs'
import { LEAD_ONLY, MANAGER_ONLY, isManager, OPS_FILE, OPS_TYPES, json, jsonArray, opsIndex, readBody, readLines, readRoster, serial, text } from '@/lib/server/data'
export const dynamic = 'force-dynamic'

export function GET() {
  return json(jsonArray(readLines(OPS_FILE)))
}

export async function POST(req: Request) {
  const { raw, tooBig } = await readBody(req)
  if (tooBig) return text(413, 'That is too long to save.')
  let obj: any = null
  try { obj = JSON.parse(raw) } catch { /* not JSON */ }
  if (!obj || !raw.startsWith('{') || !OPS_TYPES.has(obj.type) || !obj.eid || !obj.by) return text(400, "That isn't an event Scope knows.")
  // Who: must be an active person on the roster. Honour system until there is SSO.
  const me = (readRoster() || []).find((p) => p.soeid === obj.by && p.active !== false)
  if (!me) return text(403, `${obj.by} isn't on the active roster (data/roster.json).`)
  if (MANAGER_ONLY.has(obj.type) && !isManager(me)) return text(403, 'Only the manager can verify or reject manual entries.')
  if (LEAD_ONLY.has(obj.type) && me.accessRole !== 'Lead') return text(403, 'Only a lead can do that.')
  // Light shape check; the browser's fold applies the full rules.
  if (obj.type === 'manualIncAdd') {
    const bad = !/^INC\d{7,}$/.test(String(obj.inc || '')) ? 'The INC number should look like INC0012345.'
      : typeof obj.handledAt !== 'number' ? 'Add when you handled it.'
        : obj.handledAt > Date.now() + 5 * 6e4 ? 'The handled time is in the future.'
          : !String(obj.actions || '').trim() ? 'Describe the actions you took.'
            : !String(obj.reason || '').trim() ? 'Give the reason for the manual entry.' : null
    if (bad) return text(400, bad)
  }
  return serial(() => {
    const idx = opsIndex()
    if (idx.broken) return text(500, idx.broken)
    // A resent event (same eid) is accepted but not written twice.
    if (idx.eids.has(String(obj.eid))) return json('{"ok":true,"duplicate":true}')
    const seq = idx.seq + 1
    fs.appendFileSync(OPS_FILE, JSON.stringify({ seq, at: Date.now(), by: String(obj.by), e: obj }) + '\n')
    idx.seq = seq
    idx.eids.add(String(obj.eid))
    idx.size = fs.statSync(OPS_FILE).size
    return json(JSON.stringify({ ok: true, seq }))
  })
}
