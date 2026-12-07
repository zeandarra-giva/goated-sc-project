// Ported from Scope Lite (js/copilot-rules.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const DAY = 864e5
  const CODE_RE = /\b[A-Z]{2,5}-[A-Z]{2,5}-\d{2,3}\b/
  const INC_RE = /\bINC\d{7,}\b/
  const STOP = new Set(('the and for with that this from have has had not but are was were can cant cannot could would should will '
    + 'how what why when where who which does did doing done get gets got its into onto out over our your you they them '
    + 'his her him she user users ticket tickets issue issues problem problems help please need needs want wants unable '
    + 'able any some all also just like still again keep keeps getting after before since about there their then than '
    + 'fix fixed fixing resolve resolved resolving solve solved error errors working work works code codes').split(' '))
  // Words analysts use for the same thing. A default the team can grow: each group is one
  // meaning, and any word in it counts as the first one.
  const SYNONYMS = [
    ['lock', 'locked', 'lockout', 'lockouts', 'locking', 'unlock', 'unlocked'],
    ['password', 'passwords', 'pwd', 'passcode', 'credential', 'credentials', 'creds'],
    ['mfa', '2fa', 'authenticator', 'otp', 'token', 'factor', 'enrol', 'enroll', 'enrolment', 'enrollment'],
    ['access', 'permission', 'permissions', 'entitlement', 'entitlements', 'role', 'roles', 'rights', 'denied', 'unauthorized', 'unauthorised'],
    ['vpn', 'tunnel', 'remote', 'globalprotect', 'anyconnect'],
    ['dns', 'hostname', 'resolve', 'nslookup', 'lookup'],
    ['wifi', 'wireless', 'wi-fi', 'wlan'],
    ['certificate', 'certificates', 'cert', 'certs', 'ssl', 'tls', 'expired', 'expiry'],
    ['profile', 'profiles', 'corrupt', 'corrupted', 'corruption', 'temp'],
    ['patch', 'patches', 'update', 'updates', 'upgrade', 'windows', 'rollback'],
    ['hardware', 'laptop', 'desktop', 'monitor', 'keyboard', 'mouse', 'device', 'broken', 'faulty', 'replace', 'replacement'],
    ['config', 'configuration', 'misconfigured', 'setting', 'settings'],
    ['slow', 'slowness', 'latency', 'lag', 'performance', 'hang', 'hangs', 'freeze', 'freezes', 'frozen'],
    ['crash', 'crashes', 'crashing', 'down', 'outage', 'unavailable', 'restart', 'service'],
    ['email', 'mail', 'outlook', 'mailbox', 'inbox'],
    ['print', 'printer', 'printing', 'printers'],
    ['install', 'installation', 'software', 'application', 'app', 'apps'],
    ['login', 'logon', 'signin', 'sign-in', 'log-in', 'sso'],
    ['howto', 'how-to', 'guidance', 'guide', 'steps', 'walk', 'explain', 'question'],
  ]
  const SYN = new Map()
  for (const g of SYNONYMS) for (const w of g) SYN.set(w, g[0])
  const stem = (w?: any) => w.length > 5 && w.endsWith('ing') ? w.slice(0, -3) : w.length > 4 && w.endsWith('ed') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w
  // Meaning -> the word as typed (so "Why" shows the analyst's own words).
  function termMap(s?: any) {
    const out = new Map()
    for (const raw of String(s || '').toLowerCase().match(/[a-z0-9][a-z0-9-]*[a-z0-9]|[a-z0-9]{2,}/g) || []) {
      if (STOP.has(raw) || raw.length < 2 || /^\d+$/.test(raw)) continue
      const k = SYN.get(raw) || SYN.get(stem(raw)) || stem(raw)
      out.set(k, out.has(k) ? `${out.get(k)}/${raw}` : raw)
    }
    return out
  }
  const terms = (s?: any) => new Set(termMap(s).keys())

  const Q = () => S.queue
  const RC = () => S.ROOT_CAUSES || {}
  const catLabel = (c?: any) => { const r = RC()[c.cause]; return r ? `${r.label} › ${r.subs[c.sub] || c.sub}` : `${c.cause} › ${c.sub}` }
  const uses30 = (c?: any, now?: any) => c.tickets.filter((t) => t.at >= now - 30 * DAY).length

  // Each code's searchable words, by field weight.
  function codeTerms(c?: any) {
    const r = RC()[c.cause] || { label: c.cause, subs: {} }
    return { title: terms(c.title), cat: terms(`${r.label} ${r.subs[c.sub] || ''}`), body: terms(`${c.steps || ''} ${c.runbook || ''}`) }
  }

  // Resolved tickets whose short description (and logged symptom) reads like the question.
  function similarTickets(qt?: any, v?: any) {
    const out: any = []
    for (const t of v.tickets) {
      if (!t.res) continue
      const w = terms(`${t.short || ''} ${t.res.symptom || ''}`)
      let both = 0
      for (const k of qt) if (w.has(k)) both++
      if (!both) continue
      const cover = both / qt.size
      if (cover < 0.5 && both < 2) continue
      out.push({ t, sim: cover })
    }
    return out.sort((a, b) => b.sim - a.sim || b.t.res.at - a.t.res.at)
  }

  function rank(question?: any, { skipTicket }: any = {}) {
    const v = Q().view()
    const said = termMap(question)
    const qt = new Set(said.keys())
    if (!qt.size) return { qt, results: [], similar: 0 }
    const sims = similarTickets(qt, v).filter((x) => x.t.n !== skipTicket)
    const votes = new Map()
    for (const s of sims) { const l = votes.get(s.t.res.code) || []; l.push(s); votes.set(s.t.res.code, l) }
    const results: any = []
    for (const c of v.codes) {
      if (c.archived) continue
      const ct = codeTerms(c)
      let pts = 0
      const hits: any = []
      for (const k of qt) {
        const p = ct.title.has(k) ? 3 : ct.cat.has(k) ? 2 : ct.body.has(k) ? 1 : 0
        if (p) { pts += p; hits.push(said.get(k)) }
      }
      const text = pts / (3 * qt.size)
      const mine = votes.get(c.code) || []
      const share = sims.length ? mine.length / sims.length : 0
      const score = 0.6 * text + 0.4 * share
      if (score < 0.12) continue
      // A word match the team's own resolutions don't back up is one level less sure.
      let conf = score >= 0.5 ? 'High' : score >= 0.28 ? 'Medium' : 'Low'
      if (sims.length && !mine.length) conf = conf === 'High' ? 'Medium' : 'Low'
      results.push({ code: c, score, text, hits, similar: mine.slice(0, 3).map((x) => x.t), similarN: mine.length, conf })
    }
    results.sort((a, b) => b.score - a.score || b.code.uses - a.code.uses)
    // Runners-up far behind the best one are noise.
    const best = results.length ? results[0].score : 0
    return { qt, results: results.filter((x) => x.score >= best * 0.4).slice(0, 3), similar: sims.length }
  }

  // The answer: { kind, text, cards: [rank result], list: [code], ticket, note }
  function ask(question?: any, ctx: any = {}) {
    const q = String(question || '').trim()
    const v = Q().view()
    const now = Date.now()
    const active = v.codes.filter((c) => !c.archived)
    if (!v.codes.length) return { kind: 'empty', text: "There are no resolution codes yet, so I have nothing to go on. Log the team's codes on the Knowledge Base page and I'll use them straight away." }

    const codeM = (q.toUpperCase().match(CODE_RE) || [])[0]
    if (codeM) {
      const c = v.codes.find((x) => x.code === codeM)
      if (!c) return { kind: 'none', text: `${codeM} isn't in the code library.`, note: 'Check the number, or log it on the Knowledge Base page.' }
      return { kind: 'code', text: c.archived ? `${c.code} is archived: the team stopped using it.` : `Here's ${c.code}.`, cards: [{ code: c, conf: null, hits: [], similar: c.tickets.slice(0, 3), similarN: c.tickets.length, exact: true }] }
    }

    const incM = (q.toUpperCase().match(INC_RE) || [])[0] || (ctx.ticket && !/\b(list|codes for|most used|top)\b/i.test(q) && ctx.ticket)
    if (incM) {
      const t = v.ticketMap.get(incM)
      if (!t) return { kind: 'none', text: `${incM} isn't in Scope's ServiceNow export.`, note: "Describe the problem in a few words instead (for example \"account locked after password change\") and I'll match it to a code." }
      if (t.res) {
        const c = v.codes.find((x) => x.code === t.res.code)
        return { kind: 'ticket', ticket: t, text: `${t.n} was resolved with ${t.res.code} by ${Q().nameOf(t.res.by)}.`, cards: c ? [{ code: c, conf: null, hits: [], similar: c.tickets.filter((x) => x.n !== t.n).slice(0, 3), similarN: c.tickets.length - 1, exact: true }] : [] }
      }
      const extra = q.replace(INC_RE, ' ')
      const r = rank(`${t.short || ''} ${extra}`, { skipTicket: t.n })
      return r.results.length
        ? { kind: 'match', ticket: t, text: `For ${t.n} (“${t.short || 'no short description'}”), the closest codes are:`, cards: r.results, similar: r.similar }
        : { kind: 'none', ticket: t, text: `No code matches ${t.n}'s short description (“${t.short || '—'}”).`, note: 'Tell me what you found when you diagnosed it, or log a new code once you know the fix.' }
    }

    if (/^(hi|hello|hey|help|what can you do|\?)\b/i.test(q) || /\bwhat can you\b/i.test(q)) {
      return { kind: 'help', text: `I find the right resolution code for a problem, from the ${active.length} active codes in the Knowledge Base and the tickets the team has resolved with them. Describe the symptom, paste an INC number, or name a code. I don't use AI: I match words and the team's past resolutions, and I show why.` }
    }

    if (/\b(most|top|popular|common)\b.*\b(used|codes?)\b/i.test(q)) {
      const list = [...active].sort((a, b) => uses30(b, now) - uses30(a, now) || b.uses - a.uses).slice(0, 8)
      return { kind: 'list', text: 'The codes used most in the last 30 days:', list, show30: true }
    }
    if (/\b(list|all|show|which|what)\b.*\bcodes\b|\bcodes (for|in|under)\b/i.test(q)) {
      const qt = terms(q)
      const cats = Object.entries<any>(RC()).filter(([k, r]) => [...terms(`${r.label} ${k}`)].some((w) => qt.has(w)))
      const list = (cats.length ? active.filter((c) => cats.some(([k]) => k === c.cause)) : active).sort((a, b) => a.code.localeCompare(b.code))
      return { kind: 'list', text: cats.length ? `Codes for ${cats.map(([, r]) => r.label).join(', ')} (${list.length}):` : `All ${list.length} active codes:`, list }
    }

    const r = rank(q)
    if (!r.results.length) return { kind: 'none', text: "I couldn't match that to a resolution code.", note: r.qt.size ? 'Try the words a user would put in the ticket (for example "VPN keeps disconnecting"), paste the INC number, or log a new code once the fix is known.' : 'Describe the problem in a few words, or paste an INC number.' }
    return { kind: 'match', text: r.results[0].conf === 'High' ? 'This looks like:' : 'These are the closest codes I found:', cards: r.results, similar: r.similar }
  }

  // Starters for an empty chat, from the codes the team uses most.
  function starters() {
    const now = Date.now()
    const top = Q().view().codes.filter((c) => !c.archived).sort((a, b) => uses30(b, now) - uses30(a, now) || b.uses - a.uses)
    const fromTicket = top.map((c) => c.tickets[0] && c.tickets[0].short).filter(Boolean).slice(0, 2)
    return [...fromTicket, 'Which codes are used most?', 'List the codes for Identity & access'].slice(0, 4)
  }

  S.copilotRules = { ask, rank, terms, starters, catLabel, uses30, SYNONYMS }
})()
