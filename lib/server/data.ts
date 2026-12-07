// Server-side storage for Scope's team data (ported from Scope Lite's server.ps1). Files live in
// data/ next to package.json and never go into git (the repo is public):
//   data/roster.json       the real team: [{ soeid, name, accessRole: Lead|Analyst, title?, active }]
//   data/ops.jsonl         the shared operations log, one event per line:
//                          {"seq":n,"at":ms,"by":"SOEID","e":{...}}
//   data/suggestions.jsonl the Suggestions board, one event per line: {"at":ms,"e":{...}}
// The server gives each ops event the next seq and the time; browsers fold the log into state.
import fs from 'node:fs'
import path from 'node:path'

export const DATA_DIR = process.env.SCOPE_DATA_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), 'data')
export const ROSTER_FILE = path.join(DATA_DIR, 'roster.json')
export const OPS_FILE = path.join(DATA_DIR, 'ops.jsonl')
export const SUGG_FILE = path.join(DATA_DIR, 'suggestions.jsonl')

// Event types the ops log accepts, and the ones only a Lead may send.
export const OPS_TYPES = new Set(['manualIncAdd', 'manualIncWithdraw', 'manualIncDecide', 'shiftStart', 'settingsSet', 'ticketsImported', 'ticketsAssigned', 'ticketTag', 'ticketNote', 'ticketOpened', 'importUndo', 'rotaSet', 'leaveAdd', 'leaveCancel', 'shiftPlanSet', 'shiftDaySet', 'rotaOrderSet', 'strikeAssign', 'strikeLog', 'queuesSet', 'queueSet', 'eodHistoryImported', 'eodHistoryUndo', 'handoverAdd', 'handoverAck', 'codeSave', 'codeArchive'])
// Verifying manual entries is the manager's alone (lead, 2026-12-08): the roster person titled Manager.
export const MANAGER_ONLY = new Set(['manualIncDecide'])
export const isManager = (p: any) => !!p && /manager/i.test(String(p.title || ''))
export const LEAD_ONLY = new Set(['rotaSet', 'shiftPlanSet', 'rotaOrderSet', 'eodHistoryImported', 'eodHistoryUndo']) // shiftDaySet: anyone for their own day (the fold checks)
export const SUGG_TYPES = new Set(['create', 'vote', 'status', 'comment'])
export const MAX_BODY = 1024 * 1024 // an import arrives in chunks of 150 rows

function ensure(file: string) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(file)) fs.writeFileSync(file, '')
}

export const readLines = (file: string) => { ensure(file); return fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()) }
export const jsonArray = (lines: string[]) => '[' + lines.join(',') + ']'

// null: roster.json isn't valid JSON. [] when there's no roster yet.
export function readRoster(): any[] | null {
  if (!fs.existsSync(ROSTER_FILE)) return []
  try { const r = JSON.parse(fs.readFileSync(ROSTER_FILE, 'utf8')); return (Array.isArray(r) ? r : [r]).filter((x) => x != null) } catch { return null }
}

// The ops log's last seq and the event ids already written (to ignore resent events). Read
// once per server process and kept up to date as events are appended.
// If the file changes outside Scope (restored from a backup, edited by hand), it's read again.
type OpsIdx = { seq: number; eids: Set<string>; broken: string | null; size: number }
const g = globalThis as unknown as { __scopeOps?: OpsIdx }
const fileSize = (f: string) => { try { return fs.statSync(f).size } catch { return 0 } }
export function opsIndex() {
  if (g.__scopeOps && g.__scopeOps.size === fileSize(OPS_FILE)) return g.__scopeOps
  const idx: OpsIdx = { seq: 0, eids: new Set<string>(), broken: null, size: 0 }
  readLines(OPS_FILE).forEach((line, i) => {
    if (idx.broken) return
    let o: any = null
    try { o = JSON.parse(line) } catch { /* broken */ }
    // Never repair the log silently: a broken line stops writes so someone can look at it.
    if (!o || !o.seq || +o.seq !== idx.seq + 1) { idx.broken = `data/ops.jsonl line ${i + 1} is broken or out of order. Fix or remove that line, then restart Scope.`; return }
    idx.seq = +o.seq
    if (o.e && o.e.eid) idx.eids.add(String(o.e.eid))
  })
  idx.size = fileSize(OPS_FILE)
  g.__scopeOps = idx
  return idx
}

// Appends run one at a time so two browsers never get the same seq.
let chain: Promise<unknown> = Promise.resolve()
export function serial<T>(fn: () => T | Promise<T>): Promise<T> {
  const p = chain.then(fn, fn)
  chain = p.catch(() => undefined)
  return p
}

export const text = (status: number, body: string) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
export const json = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })

export async function readBody(req: Request): Promise<{ raw: string; tooBig: boolean }> {
  const raw = await req.text()
  return { raw: raw.trim(), tooBig: Buffer.byteLength(raw) > MAX_BODY }
}
