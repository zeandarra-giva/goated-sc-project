// Pure rules shared by the server and the browser: SLA, fair share, and the code matcher
// that grounds Copilot (ported from Scope Lite's copilot-rules.js).
import type { Person, ResCode, Settings, SlaInfo, Ticket } from './types'
import { ROOT_CAUSES } from './catalog'

export const DAY = 864e5
export const HOUR = 36e5
export const OPEN_TAGS = ['Assigned', 'On Hold']
export const isOpen = (t: Ticket) => OPEN_TAGS.includes(t.tag)

// ---------- SLA ----------
// Critical (P1) beats EERS, EERS beats a regular INC. Clock runs from creation in ServiceNow.
export function sla(t: Ticket, s: Settings, now: number): SlaInfo {
  const target = t.priority === 'P1' ? 'P1' : t.eers ? 'EERS' : 'INC'
  const hours = target === 'P1' ? s.critSlaHours : target === 'EERS' ? s.eersSlaHours : s.incSlaHours
  const dueAt = t.createdAt + hours * HOUR
  const leftMs = dueAt - now
  const status = leftMs <= 0 ? 'Breached' : leftMs <= hours * HOUR * 0.25 ? 'At risk' : 'On track'
  return { status, dueAt, leftMs, target }
}

// ---------- Fair share ----------
// EERS → today's Proci Backup (if in the queue). Everything else → whoever in the queue holds
// the fewest open tickets; ties go to whoever was handed a ticket least recently.
export function pickAssignee(t: Pick<Ticket, 'eers'>, roster: Person[], tickets: Ticket[], s: Settings): { to: string | null; reason: string } {
  const pool = roster.filter((p) => p.inQueue && (s.mainProciGetsTickets || p.duty !== 'Main Proci'))
  if (!pool.length) return { to: null, reason: 'Nobody is switched on in the queue' }
  if (t.eers) {
    const backup = roster.find((p) => p.duty === 'Proci Backup' && p.inQueue)
    if (backup) return { to: backup.id, reason: 'EERS ticket: goes to today\'s Proci Backup' }
  }
  const load = (id: string) => tickets.filter((x) => x.assignee === id && isOpen(x)).length
  const last = (id: string) => Math.max(0, ...tickets.filter((x) => x.assignee === id).map((x) => x.ingestedAt))
  const ranked = [...pool].sort((a, b) => load(a.id) - load(b.id) || last(a.id) - last(b.id))
  const p = ranked[0]
  const n = load(p.id)
  return { to: p.id, reason: `Fewest open tickets (${n}) among ${pool.length} in the queue` }
}

// ---------- Copilot retrieval (rules) ----------
const STOP = new Set(('the and for with that this from have has had not but are was were can cant cannot could would should will '
  + 'how what why when where who which does did doing done get gets got its into onto out over our your you they them '
  + 'his her him she user users ticket tickets issue issues problem problems help please need needs want wants unable '
  + 'able any some all also just like still again keep keeps getting after before since about there their then than '
  + 'fix fixed fixing resolve resolved resolving solve solved error errors working work works code codes '
  + 'in on to is it my me we an of at by or be as if so no do up am few every minute minutes day days time times now today'
).split(' '))
const SYNONYMS = [
  ['lock', 'locked', 'lockout', 'lockouts', 'locking', 'unlock', 'unlocked'],
  ['password', 'passwords', 'pwd', 'passcode', 'credential', 'credentials', 'creds'],
  ['mfa', '2fa', 'authenticator', 'otp', 'token', 'factor', 'enrol', 'enroll', 'enrolment', 'enrollment'],
  ['access', 'permission', 'permissions', 'entitlement', 'entitlements', 'role', 'roles', 'rights', 'denied', 'approver'],
  ['vpn', 'tunnel', 'remote', 'disconnect', 'disconnects', 'drops'],
  ['dns', 'hostname', 'nslookup', 'lookup'],
  ['certificate', 'certificates', 'cert', 'certs', 'ssl', 'tls', 'expired', 'expiry'],
  ['profile', 'profiles', 'corrupt', 'corrupted', 'resets'],
  ['patch', 'patches', 'update', 'updates', 'upgrade', 'rollback'],
  ['hardware', 'laptop', 'monitor', 'monitors', 'dock', 'docking', 'device', 'broken', 'faulty', 'replace', 'audio'],
  ['config', 'configuration', 'misconfigured', 'setting', 'settings', '500'],
  ['slow', 'latency', 'lag', 'hang', 'hangs', 'freeze', 'freezes', 'frozen'],
  ['crash', 'crashes', 'crashing', 'down', 'outage', 'unavailable', 'restart', 'service', 'broker'],
  ['email', 'mail', 'outlook', 'mailbox', 'inbox'],
  ['login', 'logon', 'signin', 'sign-in', 'sso', 'sign'],
  ['batch', 'pending', 'stuck', 'integration', 'messages', 'queue'],
  ['howto', 'how-to', 'guidance', 'guide', 'steps', 'walk', 'explain', 'setup'],
]
const SYN = new Map<string, string>()
for (const g of SYNONYMS) for (const w of g) SYN.set(w, g[0])
const stem = (w: string) => (w.length > 5 && w.endsWith('ing') ? w.slice(0, -3) : w.length > 4 && w.endsWith('ed') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)
function termMap(s: string) {
  const out = new Map<string, string>()
  for (const raw of String(s || '').toLowerCase().match(/[a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9]{2,}/g) || []) {
    if (STOP.has(raw) || raw.length < 2 || /^\d+$/.test(raw) && raw !== '500') continue
    const k = SYN.get(raw) || SYN.get(stem(raw)) || stem(raw)
    out.set(k, out.has(k) ? `${out.get(k)}/${raw}` : raw)
  }
  return out
}
const terms = (s: string) => new Set(termMap(s).keys())

export interface Match { code: ResCode; score: number; conf: 'High' | 'Medium' | 'Low'; hits: string[]; similar: Ticket[]; similarN: number }

export function rankCodes(question: string, codes: ResCode[], tickets: Ticket[], skip?: string) {
  const said = termMap(question)
  const qt = new Set(said.keys())
  if (!qt.size) return { results: [] as Match[], similar: 0 }
  const sims: { t: Ticket; sim: number }[] = []
  for (const t of tickets) {
    if (!t.res || t.n === skip) continue
    const w = terms(t.short)
    let both = 0
    for (const k of qt) if (w.has(k)) both++
    if (!both) continue
    const cover = both / qt.size
    if (cover < 0.5 && both < 2) continue
    sims.push({ t, sim: cover })
  }
  sims.sort((a, b) => b.sim - a.sim || b.t.res!.at - a.t.res!.at)
  const votes = new Map<string, Ticket[]>()
  for (const s of sims) votes.set(s.t.res!.code, [...(votes.get(s.t.res!.code) || []), s.t])
  const results: Match[] = []
  for (const c of codes) {
    if (c.archived) continue
    const r = ROOT_CAUSES[c.cause] || { label: c.cause, subs: {} as Record<string, string> }
    const title = terms(c.title), cat = terms(`${r.label} ${r.subs[c.sub] || ''}`), body = terms(`${c.steps} ${c.runbook}`)
    let pts = 0
    const hits: string[] = []
    for (const k of qt) {
      const p = title.has(k) ? 3 : cat.has(k) ? 2 : body.has(k) ? 1 : 0
      if (p) { pts += p; hits.push(said.get(k)!) }
    }
    const text = pts / (3 * qt.size)
    const mine = votes.get(c.code) || []
    const share = sims.length ? mine.length / sims.length : 0
    const score = 0.6 * text + 0.4 * share
    if (score < 0.12) continue
    let conf: Match['conf'] = score >= 0.5 ? 'High' : score >= 0.28 ? 'Medium' : 'Low'
    if (sims.length && !mine.length) conf = conf === 'High' ? 'Medium' : 'Low'
    results.push({ code: c, score, conf, hits, similar: mine.slice(0, 3), similarN: mine.length })
  }
  results.sort((a, b) => b.score - a.score)
  const best = results.length ? results[0].score : 0
  return { results: results.filter((x) => x.score >= best * 0.4).slice(0, 3), similar: sims.length }
}

export const uses30 = (code: string, tickets: Ticket[], now: number) => tickets.filter((t) => t.res?.code === code && t.res.at >= now - 30 * DAY).length
export const usesAll = (code: string, tickets: Ticket[]) => tickets.filter((t) => t.res?.code === code).length

export const CODE_RE = /\b[A-Z]{2,5}-[A-Z]{2,5}-\d{2,3}\b/g
export const INC_RE = /\bINC\d{7,}\b/
