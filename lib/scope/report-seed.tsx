'use client'
// Prototype: the Monthly report always has history to show. Written by hand, not ported.
//
// The reports read S.reportView() instead of the queue's own view: the same data plus a seeded
// history of resolved and transferred tickets for the people on the roster, for the 90 days
// before today. It is computed in the browser (the same for everyone with the same roster),
// never written to the team's log, and never shown in the queue. A day that has real tickets
// keeps only its real ones, so today's pulls always show as they are.
import { S } from './core'

const DAYS = 90
const ISSUES = [
  'Account locked after password change', 'Unable to login - MFA prompt not received', 'VPN drops every few minutes',
  'Access request pending approval', 'Shared mailbox not visible in Outlook', 'Password reset loop on self-service portal',
  'Cannot access SharePoint site - access denied', 'New joiner has no application access', 'Role missing after transfer to new team',
  'SSO error when opening the HR portal', 'Certificate expired warning on login page', 'App shows old settings after deployment',
  'Laptop blue-screens after patch', 'Service account password expiring', 'Distribution list membership not updated',
]
// Which code each issue usually ends with (index into the standard codes by code).
const CODE_FOR = ['IAM-LOCK-01', 'IAM-MFA-01', 'NET-VPN-01', 'IAM-ROLE-01', 'APP-CFG-01', 'IAM-LOCK-01', 'IAM-ROLE-01', 'IAM-ROLE-01', 'IAM-ROLE-01', 'APP-CFG-01', 'INF-CRT-01', 'APP-CFG-01', 'EUC-OS-01', 'INF-SVC-01', 'USR-HOW-01']
const PRIO: [number, string, number][] = [[1, '1 - Critical', 3], [2, '2 - High', 12], [3, '3 - Moderate', 63], [4, '4 - Low', 22]]
const HOUR = 3600e3

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }

let memo: any = { key: '', list: [] }
function seeded(realDays: Set<string>) {
  const q = S.queue
  const people = (S.qm.roster || []).filter((p: any) => p.active !== false && !/manager/i.test(p.title || ''))
  const today = q.dayOf(Date.now())
  const key = `${today}|${people.map((p: any) => p.soeid).join(',')}|${[...realDays].sort().join(',')}`
  if (memo.key === key) return memo.list
  const list: any[] = []
  if (people.length) {
    const codes = new Map<string, any>((S.RESOLUTION_CODES || []).map((c: any) => [c.code, c]))
    const start = new Date(); start.setHours(0, 0, 0, 0)
    for (let d = DAYS; d >= 1; d--) {
      const day = new Date(start.getTime() - d * 24 * HOUR)
      const dk = q.dayOf(day.getTime())
      if (realDays.has(dk)) continue
      const r = rng(hash(`${dk}|${key.split('|')[1]}`))
      const weekend = day.getDay() === 0 || day.getDay() === 6
      const n = Math.round(people.length * (weekend ? 1 + r() * 2 : 5 + r() * 5))
      for (let i = 0; i < n; i++) {
        const owner = people[Math.floor(r() * people.length)].soeid
        // Created mostly through the morning, some overnight (backlog at the Early start).
        const hour = r() < 0.25 ? r() * 5 : 5 + r() * 9
        const created = day.getTime() + hour * HOUR
        const incSeen = created + (5 + r() * 35) * 60e3
        const assignedAt = incSeen + (1 + r() * 20) * 60e3
        const x = r()
        const resH = x < 0.55 ? 0.3 + r() * 2 : x < 0.85 ? 2 + r() * 3 : x < 0.96 ? 5 + r() * 19 : 24 + r() * 48
        const tagAt = assignedAt + resH * HOUR
        const issue = Math.floor(r() * ISSUES.length)
        let pr = r() * 100; const p = PRIO.find((y) => (pr -= y[2]) < 0) || PRIO[2]
        const transferred = r() < 0.1
        const c = codes.get(CODE_FOR[issue])
        list.push({
          n: `INC05${String(Math.floor(r() * 1e8)).padStart(8, '0')}`, short: `${ISSUES[issue]} (sample)`, p: p[0], priority: p[1],
          created, opened: created, updated: tagAt, incSeen, firstSeen: incSeen, to: owner, assignedAt, assignedBy: null,
          tag: transferred ? 'Transferred' : 'Resolved', tagAt, tagBy: owner, eers: r() < 0.08 ? 'EERS keyword in the description' : '',
          res: !transferred && c ? { code: c.code, cause: c.cause, sub: c.sub, title: c.title, runbook: c.runbook || '', by: owner, at: tagAt, fcr: r() < 0.7, validated: true } : null,
          inLatest: false, lastQueue: 'inc', sk: [], history: [], notes: [], opens: [], sample: true,
        })
      }
    }
  }
  memo = { key, list }
  return list
}

let vmemo: any = { v: null, key: '', out: null }
S.reportView = () => {
  const v = S.queue.view()
  const realDays = new Set<string>(v.tickets.filter((t: any) => t.incSeen).map((t: any) => S.queue.dayOf(t.incSeen)))
  const list = seeded(realDays)
  if (vmemo.v === v && vmemo.list === list) return vmemo.out
  const out = { ...v, tickets: [...v.tickets, ...list] }
  vmemo = { v, list, out }
  return out
}
S.reportSampleDays = () => DAYS
