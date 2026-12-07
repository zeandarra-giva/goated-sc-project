// The Suggestions board (data/suggestions.jsonl): GET every event, POST one.
import fs from 'node:fs'
import { SUGG_FILE, SUGG_TYPES, json, jsonArray, readBody, readLines, serial, text } from '@/lib/server/data'
export const dynamic = 'force-dynamic'

export function GET() {
  return json(jsonArray(readLines(SUGG_FILE)))
}

export async function POST(req: Request) {
  const { raw, tooBig } = await readBody(req)
  if (tooBig) return text(413, 'That is too long to save.')
  let obj: any = null
  try { obj = JSON.parse(raw) } catch { /* not JSON */ }
  // Only accept a single JSON object with a known type; the client builds everything else.
  if (!obj || !raw.startsWith('{') || !SUGG_TYPES.has(obj.type)) return text(400, "That doesn't look like a suggestion.")
  return serial(() => {
    readLines(SUGG_FILE)
    fs.appendFileSync(SUGG_FILE, JSON.stringify({ at: Date.now(), e: obj }) + '\n')
    return json('{"ok":true}')
  })
}
