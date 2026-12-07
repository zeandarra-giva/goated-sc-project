// Ported from Scope Lite (js/queue.js). Renders with React through lib/scope/core.
/* eslint-disable */
import { Fragment } from 'react'
import { S, P, V, K, sx, Input, TextArea, Select } from '@/lib/scope/core'

;(function () {
  const { html, cls, attrs, icon, uid } = S
  const qm = S.qm
  const HOUR = 3600e3
  const INC_RE = /^INC\d{7,}$/
  const CODE_RE = /^[A-Z]{2,5}-[A-Z]{2,5}-\d{2,3}$/
  const clipS = (x?: any, n?: any) => String(x == null ? '' : x).trim().slice(0, n)
  const TAGS = ['Assigned', 'On Hold', 'Transferred', 'Resolved']
  const TAG_TONE = { Assigned: 'sky', 'On Hold': 'warn', Transferred: 'navy', Resolved: 'good' }
  const OPEN_TAGS = ['Assigned', 'On Hold']
  const CHUNK = 150 // rows per import event, to stay well under the server's body limit

  // ---------- Team settings (D14) ----------
  // Seeded from QueueManager's tbl_GlobalSettings / tbl_Queues / tbl_Shifts (2026-11-12).
  const SETTINGS = [
    // SLA targets (team, 2026-11-24): regular INC 4 h, EERS 1 h, critical 30 min.
    // Critical = priority 1 in the export; it beats EERS when a ticket is both.
    { key: 'inc.sloHours', group: 'Targets', label: 'Regular INC: SLO', unit: 'hours', type: 'num', def: 4 },
    { key: 'inc.slaHours', group: 'Targets', label: 'Regular INC: SLA', unit: 'hours', type: 'num', def: 4 },
    { key: 'eers.sloHours', group: 'Targets', label: 'EERS: SLO', unit: 'hours', type: 'num', def: 1 },
    { key: 'eers.slaHours', group: 'Targets', label: 'EERS: SLA', unit: 'hours', type: 'num', def: 1 },
    { key: 'crit.sloHours', group: 'Targets', label: 'Critical (P1): SLO', unit: 'hours (0.5 = 30 minutes)', type: 'num', def: 0.5 },
    { key: 'crit.slaHours', group: 'Targets', label: 'Critical (P1): SLA', unit: 'hours (0.5 = 30 minutes)', type: 'num', def: 0.5 },
    { key: 'early.start', group: 'Shifts', label: 'Early shift starts', type: 'time', def: '05:00' },
    { key: 'early.end', group: 'Shifts', label: 'Early shift ends', type: 'time', def: '14:00' },
    { key: 'late.start', group: 'Shifts', label: 'Late shift starts', type: 'time', def: '06:00' },
    { key: 'late.end', group: 'Shifts', label: 'Late shift ends', type: 'time', def: '15:00' },
    { key: 'minEarly', group: 'Shifts', label: 'At least on Early', unit: 'people, each weekday', type: 'num', def: 2 },
    { key: 'minLate', group: 'Shifts', label: 'At least on Late', unit: 'people, each weekday', type: 'num', def: 1 },
    { key: 'cutoffMinutes', group: 'Shifts', label: 'Stop handing out tickets', unit: 'minutes before the shift ends', type: 'num', def: 30 },
    { key: 'eersKeywords', group: 'Assignment', label: 'EERS keywords', unit: 'whole words, comma-separated, in the short description or description', type: 'text', def: 'EERS, #EERS', hidden: true }, // now on the EERS queue (Queues tab); kept to seed it from older logs // QueueManager's keywords (lead, 2026-11-19; 'entitlement' matched too much)
    { key: 'autoHandout', group: 'Assignment', label: 'Hand out new tickets automatically', unit: 'as soon as they load, to everyone scheduled today', type: 'bool', def: true },
    { key: 'pool.mainProci', group: 'Assignment', label: 'Main Proci gets regular tickets', type: 'bool', def: true },
    { key: 'pool.backup', group: 'Assignment', label: 'Proci Backup gets regular tickets too', type: 'bool', def: true },
    { key: 'uploadReminder', group: 'Data', label: 'Remind to load a new export after', unit: 'minutes', type: 'num', def: 45 },
    { key: 'snowUrl', group: 'Data', label: 'ServiceNow address', unit: 'e.g. https://yourcompany.service-now.com: every INC number opens that ticket in ServiceNow', type: 'url', def: '' },
    { key: 'exportTz', group: 'Data', label: 'Time zone of the export\'s dates', type: 'tz', def: 'local' },
  ]
  const TZ_OPTIONS = [['local', "Same as this computer's clock"], ...Array.from({ length: 27 }, (_, i) => i - 12).flatMap((h) => (h === 5 ? [[String(h), 'UTC+5'], ['5.5', 'UTC+5:30']] : [[String(h), h === 0 ? 'UTC' : `UTC${h > 0 ? '+' : ''}${h}`]]))]
  const def = Object.fromEntries(SETTINGS.map((s) => [s.key, s.def]))

  // ---------- Queues (Team settings) ----------
  // Each ServiceNow export Scope loads belongs to a queue. The standard INC queue runs all
  // day. 3-Strike queues are separate ServiceNow views, one per region, each worked in its
  // own window (PHT) from the team's 3-Strike Monitoring Schedule (lead, 2026-11-24). Their
  // tickets are handed out automatically when the window opens, until the cutoff; after the
  // cutoff only the Proci or a lead hands out. A ticket handed out but not attempted by
  // the end of the window is "Not finished in window". Times are edited here when daylight
  // saving moves the regions' working hours.
  const DEFAULT_QUEUES = [
    { id: 'inc', kind: 'inc', name: 'Standard INC', view: '', start: '', end: '', cutoff: 0, active: true },
    // EERS (lead, 2026-12-02): not a separate export but the INC tickets whose short
    // description or description has one of its keywords. They go to the Proci Backup.
    // Inactive = no ticket is tagged EERS on the next loads.
    { id: 'eers', kind: 'eers', name: 'EERS', view: '', start: '', end: '', cutoff: 0, active: true, keywords: 'EERS, #EERS', handlers: ['PROCI_BACKUP'], people: [] },
    { id: 'strike-nam', kind: 'strike', name: 'NAM & LATAM', view: 'NAM - 3 Strike (2 Hours)', start: '06:00', end: '08:00', cutoff: 30, active: true },
    { id: 'strike-apac-xin', kind: 'strike', name: 'APAC (excl. India)', view: 'APAC (Excluding India) - 3 Strike (2 Hours)', start: '08:00', end: '11:30', cutoff: 30, active: true },
    { id: 'strike-apac', kind: 'strike', name: 'APAC (incl. India)', view: 'APAC - 3 Strike (2 Hours)', start: '11:30', end: '16:00', cutoff: 30, active: true },
  ]
  const TIME_RE = /^\d{2}:\d{2}$/
  function cleanQueue(q?: any) {
    if (!q || typeof q !== 'object' || !/^[a-z0-9-]{2,40}$/.test(q.id || '')) return null
    const kind = q.id === 'inc' ? 'inc' : q.id === 'eers' ? 'eers' : 'strike'
    const out = { id: q.id, kind, name: String(q.name || '').trim().slice(0, 60), view: String(q.view || '').trim().slice(0, 120), start: String(q.start || ''), end: String(q.end || ''), cutoff: Math.max(0, Number(q.cutoff) || 0), active: kind === 'inc' || q.active !== false }
    // Who works the queue (lead, 2026-12-08): roles of the day and/or named people. Both empty =
    // everyone scheduled. EERS defaults to the Proci Backup.
    const DUTY_IDS = ['MAIN_PROCI', 'PROCI_BACKUP', 'WEEKEND_SUPPORT', 'ANALYST']
    ;(out as any).handlers = Array.isArray(q.handlers) ? [...new Set(q.handlers.filter((x) => DUTY_IDS.includes(x)))] : kind === 'eers' ? ['PROCI_BACKUP'] : []
    ;(out as any).people = Array.isArray(q.people) ? [...new Set(q.people.map(String).filter((x) => /^[A-Za-z0-9._-]{2,40}$/.test(x)))].slice(0, 50) : []
    if (kind === 'eers') { (out as any).keywords = String(q.keywords || '').trim().slice(0, 300); out.view = ''; out.start = ''; out.end = ''; out.cutoff = 0 }
    if (!out.name) return null
    if (kind === 'strike' && !(TIME_RE.test(out.start) && TIME_RE.test(out.end) && out.start < out.end)) return null
    return out
  }

  // ---------- Who handles a queue ----------
  const restricted = (q?: any) => !!q && ((q.handlers || []).length > 0 || (q.people || []).length > 0)
  const canHandle = (q?: any, p?: any) => !restricted(q) || (q.handlers || []).includes(p.duty) || (q.people || []).includes(p.soeid)
  // "Proci Backup", "Proci Backup + Ana Cruz", or "Everyone on shift".
  function handlersLabel(q?: any) {
    if (!restricted(q)) return 'Everyone on shift'
    const roles = (q.handlers || []).map((d) => S.dutyLabel(d))
    const people = (q.people || []).map((x) => nameOf(x))
    return [...roles, ...people].join(' + ')
  }
  // The queue a ticket is worked from: EERS when it matched the (active) EERS queue, else INC.
  const queueOfTicket = (t?: any, v: any = view()) => (t.eers && v.queues.find((q) => q.kind === 'eers' && q.active)) || v.queues.find((q) => q.id === 'inc')

  // ---------- Fold ----------
  // Memoised on the loaded log: every render reads the same folded view.
  let memo: any = { events: null }
  const isLead = (soeid?: any) => ((qm.roster.find((p) => p.soeid === soeid) || {}).accessRole === 'Lead')
  const dayOf = (ms?: any) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const norm = (s?: any) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()

  // ---------- 3-Strike ----------
  // Strikes done: the higher of what Scope logged since the ticket went On Hold and
  // "Contact attempt N" in the ServiceNow short description (the team writes it there).
  const ATTEMPT_RE = /contact\s*attempt\s*#?\s*([123])/i
  // Strikes done: the higher of the attempts Scope logged since the user was last reached
  // and "Contact attempt N" in the ServiceNow short description.
  function strikeCount(t?: any) {
    const m = ATTEMPT_RE.exec(t.short || '')
    const logs = (t.sk || []).map((w) => w.log).filter(Boolean).sort((a, b) => a.at - b.at)
    let logged = 0
    for (const l of logs) logged = l.reached ? 0 : logged + 1
    return Math.max(m ? Number(m[1]) : 0, logged)
  }
  // Who can hand out or move 3-Strike tickets by hand, at any time (also after the cutoff):
  // the day's Main Proci, Proci Backup or Weekend Support, or a lead (lead, 2026-11-24).
  function canOverrideStrikes(soeid?: any, day?: any) {
    if (isLead(soeid)) return true
    const r = S.rota && S.rota.dayRoles(day)
    return !!r && (r.main === soeid || r.backup === soeid || r.weekend === soeid)
  }
  const TIME_DAY_RE = /^\d{4}-\d{2}-\d{2}$/
  const queueName = (queues?: any, id?: any) => ((queues.find((q) => q.id === id) || {}).name || id)

  function fold(events?: any) {
    const undone = new Set(events.filter((ev) => ev.e && ev.e.type === 'importUndo').filter((ev) => {
      const imp = events.find((x) => x.e && x.e.type === 'ticketsImported' && x.e.importId === ev.e.importId)
      return imp && (ev.by === imp.by || isLead(ev.by))
    }).map((ev) => ev.e.importId))
    const settings = { ...def }
    const settingsLog: any = []
    const withEers = (list?: any) => (list.some((q) => q.kind === 'eers') ? list : [list[0], { ...DEFAULT_QUEUES[1], keywords: String(settings.eersKeywords || DEFAULT_QUEUES[1].keywords) }, ...list.slice(1)])
    let queues: any[] = DEFAULT_QUEUES.map((q) => ({ ...q }))
    const inQueue = new Map() // `${day}|${soeid}` -> { on, limit, by, at }
    let queuesBy = null
    const queuesLog: any = [] // { by, at, from, to }: every saved change to the queues, for the Queues tab
    const presence = new Map() // `${day}|${soeid}` -> { soeid, duty, shift, at }
    const tickets = new Map()
    const imports = new Map()
    // Resolution codes logged or edited on the Knowledge Base page (codeSave) and archived or
    // restored there (codeArchive). Anyone on the roster can do either; every change is kept.
    const codeDefs = new Map() // code -> { cause, sub, title, steps, runbook, by, at, editBy, editAt }
    const codeArch = new Map() // code -> { archived, by, at }
    const codeLog = new Map() // code -> [{ what, by, at, note }]
    const logCode = (code?: any, x?: any) => { const l = codeLog.get(code) || []; l.push(x); codeLog.set(code, l) }
    const codeUsed = (code?: any) => { for (const t of tickets.values()) if (t.res && t.res.code === code) return true; return false }
    for (const c of S.RESOLUTION_CODES || []) {
      if (!CODE_RE.test(c.code || '') || codeDefs.has(c.code)) continue
      const steps = (S.RUNBOOK_STEPS && S.RUNBOOK_STEPS.default || []).map((s, i) => `${i + 1}. ${s === 'Apply runbook fix' ? `Apply the fix: ${c.fix || c.title}` : s}`).join('\n')
      codeDefs.set(c.code, { cause: c.cause, sub: c.sub, title: c.title, steps, runbook: c.runbook || '', by: 'Scope', at: 0, editBy: null, editAt: null })
    }
    for (const ev of events) {
      const e = ev.e || {}
      // Team settings and queues: anyone on the roster can change them (lead, 2026-12-02; was
      // leads only). Every save is recorded with who and when, and goes to everyone's bell.
      if (e.type === 'settingsSet' && qm.roster.some((p) => p.soeid === ev.by) && e.values && typeof e.values === 'object') {
        for (const [k, v] of Object.entries<any>(e.values)) if (k in def) { settingsLog.push({ key: k, from: settings[k], to: v, by: ev.by, at: ev.at }); settings[k] = v }
      } else if (e.type === 'queueSet' && TIME_DAY_RE.test(e.day || '') && e.soeid && qm.roster.some((p) => p.soeid === ev.by)) {
        // Team roster → In queue: put someone in or out of today's hand-out whether or not
        // they've signed in, with an optional ticket limit for the day. Anyone on the roster
        // can switch anyone (lead, 2026-12-02; was leads and the day's Proci only).
        const lim = Number(e.limit)
        inQueue.set(`${e.day}|${e.soeid}`, { on: e.on === null || e.on === undefined ? null : !!e.on, limit: lim > 0 ? Math.floor(lim) : null, by: ev.by, at: ev.at })
      } else if (e.type === 'queuesSet' && qm.roster.some((p) => p.soeid === ev.by) && Array.isArray(e.queues)) {
        const list = withEers(e.queues.map(cleanQueue).filter(Boolean))
        if (list.some((q) => q.id === 'inc') && new Set(list.map((q) => q.id)).size === list.length) { queuesLog.push({ by: ev.by, at: ev.at, seq: ev.seq, from: queues, to: list }); queues = list; queuesBy = { by: ev.by, at: ev.at } }
      } else if (e.type === 'shiftStart' && e.day) {
        // firstAt: their first sign-in today (edits to role or shift don't count as signing in).
        const prev = presence.get(`${e.day}|${ev.by}`)
        presence.set(`${e.day}|${ev.by}`, { soeid: ev.by, duty: e.duty, shift: e.shift, at: ev.at, day: e.day, edited: !!e.edited, firstAt: prev ? prev.firstAt : ev.at })
      } else if (e.type === 'ticketsImported' && !undone.has(e.importId) && Array.isArray(e.rows)) {
        // queue: which export this is (older loads have none: the standard INC queue).
        const qid = /^[a-z0-9-]{2,40}$/.test(e.queue || '') ? e.queue : 'inc'
        // Standard INC and EERS exports are both INC tickets worked all day; anything else is
        // a 3-Strike queue. An EERS export's tickets are all EERS (set when it's read).
        const strikeQ = qid !== 'inc' && qid !== 'eers'
        const imp = imports.get(e.importId) || { id: e.importId, queue: qid, by: ev.by, at: ev.at, day: dayOf(ev.at), file: e.file || '', total: e.total || 0, rows: 0, added: 0, updated: 0, ns: [] }
        imports.set(e.importId, imp)
        for (const r of e.rows) {
          if (!r || !INC_RE.test(r.n)) continue
          imp.rows++; imp.ns.push(r.n)
          let t = tickets.get(r.n)
          if (!t) {
            t = { ...r, eers: strikeQ ? '' : r.eers, firstSeen: ev.at, incSeen: strikeQ ? null : ev.at, importId: e.importId, lastImport: strikeQ ? null : e.importId, lastQueue: strikeQ ? null : qid, to: null, assignedAt: null, reason: '', assignedBy: null, tag: 'Assigned', tagAt: null, tagBy: null, notes: [], history: [], opens: [], sk: [] }
            tickets.set(r.n, t)
            imp.added++
          } else {
            if ((r.updated || 0) > (t.updated || 0)) { const keep = t.eers; Object.assign(t, r); if (strikeQ) t.eers = keep; imp.updated++ } else if (!strikeQ) { t.eers = r.eers; t.sn = r.sn } // keywords may have changed
            if (!strikeQ) { t.lastImport = e.importId; t.lastQueue = qid; if (!t.incSeen) t.incSeen = ev.at }
          }
        }
      } else if (e.type === 'ticketsAssigned' && !undone.has(e.importId) && Array.isArray(e.list)) {
        for (const a of e.list) {
          const t = a && tickets.get(a.n)
          const target = a && qm.roster.find((p) => p.soeid === a.to)
          if (!t || !target) continue
          if (t.to && !(e.override && qm.roster.some((p) => p.soeid === ev.by))) continue // first assignment wins; anyone on the roster can move a ticket (lead, 2026-11-19)
          t.history.push({ kind: 'assign', to: a.to, what: t.to ? `moved from ${nameOf(t.to)} to ${target.name}` : `assigned to ${target.name}`, by: ev.by, at: ev.at, note: a.reason || '' })
          Object.assign(t, { to: a.to, assignedAt: ev.at, reason: a.reason || '', assignedBy: ev.by })
        }
      } else if (e.type === 'ticketTag' && TAGS.includes(e.tag)) {
        const t = tickets.get(e.n)
        if (t && (ev.by === owner(t) || isLead(ev.by))) {
          const res = e.tag === 'Resolved' && e.res && typeof e.res === 'object' && /^[A-Z]{2,5}-[A-Z]{2,5}-\d{2,3}$/.test(e.res.code || '') ? { ...e.res, by: ev.by, at: ev.at } : null
          t.history.push({ kind: 'tag', tag: e.tag, what: `tagged ${e.tag}${res ? ` with ${res.code}` : ''}`, by: ev.by, at: ev.at, note: '' })
          Object.assign(t, { tag: e.tag, tagAt: ev.at, tagBy: ev.by, res: e.tag === 'Resolved' ? res : null })
          // On Hold: the ticket leaves this queue in ServiceNow for the user's regional
          // 3-Strike queue, and comes back to Scope through that queue's export.
        }
      } else if (e.type === 'strikeAssign' && TIME_DAY_RE.test(e.day || '') && /^[a-z0-9-]{2,40}$/.test(e.queue || '') && Array.isArray(e.list)) {
        // A 3-Strike window's tickets handed out: automatically by any browser while the
        // window is open (first hand-out wins), or by the day's Proci or a lead at any time
        // (override: moves a ticket, or hands out after the cutoff).
        const over = !!e.override
        if (over && !canOverrideStrikes(ev.by, e.day)) continue
        if (!qm.roster.some((p) => p.soeid === ev.by)) continue
        const key = `${e.day}|${e.queue}`
        for (const a of e.list) {
          const t = a && tickets.get(a.n)
          if (!t || !qm.roster.some((p) => p.soeid === a.to)) continue
          const w = t.sk.find((x) => x.key === key)
          if (w && (!over || w.log)) continue // first hand-out wins; an attempted one stays put
          if (w) Object.assign(w, { to: a.to, at: ev.at, by: ev.by, reason: String(a.reason || ''), override: true })
          else t.sk.push({ key, day: e.day, queue: e.queue, to: a.to, at: ev.at, by: ev.by, reason: String(a.reason || ''), override: over, log: null })
          t.history.push({ what: `3-Strike ${e.day} (${queueName(queues, e.queue)}) ${w ? 'moved' : 'given'} to ${nameOf(a.to)}`, by: ev.by, at: ev.at, note: String(a.reason || '') })
        }
      } else if (e.type === 'strikeLog') {
        // A contact attempt on a handed-out 3-Strike ticket. Reached: logged, and the ticket
        // carries on in ServiceNow. Not reached: the next strike. Not reached on Strike 3:
        // Resolved (set it Resolved in ServiceNow too).
        const t = tickets.get(e.n)
        const w = t && t.sk.find((x) => x.key === e.key)
        if (!w || w.log || !(ev.by === w.to || canOverrideStrikes(ev.by, w.day))) continue
        const n = strikeCount(t) + 1
        w.log = { strike: n, reached: !!e.reached, by: ev.by, at: ev.at }
        if (e.reached) t.history.push({ what: `reached the user on Strike ${n}`, by: ev.by, at: ev.at, note: '' })
        else if (n >= 3) {
          t.history.push({ what: 'Strike 3: user not reached, Resolved', by: ev.by, at: ev.at, note: '' })
          Object.assign(t, { tag: 'Resolved', tagAt: ev.at, tagBy: ev.by, res: null, strikeClosed: true })
        } else t.history.push({ what: `Strike ${n}: user not reached`, by: ev.by, at: ev.at, note: '' })
      } else if (e.type === 'ticketOpened') {
        // Someone clicked the INC link to open the ticket in ServiceNow. Every click is kept;
        // the history shows the first one per person after each assignment.
        const t = tickets.get(e.n)
        if (!t || !qm.roster.some((p) => p.soeid === ev.by)) continue
        if (!t.opens.some((o) => o.by === ev.by && o.at >= (t.assignedAt || 0))) t.history.push({ kind: 'open', what: 'opened it in ServiceNow', by: ev.by, at: ev.at, note: '' })
        t.opens.push({ by: ev.by, at: ev.at })
      } else if (e.type === 'codeSave' && CODE_RE.test(e.code || '') && qm.roster.some((p) => p.soeid === ev.by) && String(e.title || '').trim()) {
        const rc = S.ROOT_CAUSES[e.cause]
        if (!rc || !rc.subs[e.sub] || !e.code.startsWith(`${e.cause}-${e.sub}-`)) continue
        const d = codeDefs.get(e.code)
        const exists = !!d || codeUsed(e.code)
        if (e.mode === 'new' && exists) continue // two people took the same number: the first one keeps it
        const vals = { cause: e.cause, sub: e.sub, title: clipS(e.title, 200), steps: clipS(e.steps, 4000), runbook: clipS(e.runbook, 300) }
        if (d) Object.assign(d, vals, { editBy: ev.by, editAt: ev.at })
        else codeDefs.set(e.code, { ...vals, by: ev.by, at: ev.at, editBy: exists ? ev.by : null, editAt: exists ? ev.at : null })
        logCode(e.code, { what: exists ? 'edited' : 'logged', by: ev.by, at: ev.at, note: clipS(e.note, 300) })
      } else if (e.type === 'codeArchive' && CODE_RE.test(e.code || '') && qm.roster.some((p) => p.soeid === ev.by)) {
        if (!codeDefs.has(e.code) && !codeUsed(e.code)) continue
        const on = !!e.archived
        if (!!(codeArch.get(e.code) || {}).archived === on) continue
        codeArch.set(e.code, { archived: on, by: ev.by, at: ev.at })
        logCode(e.code, { what: on ? 'archived' : 'restored', by: ev.by, at: ev.at, note: clipS(e.note, 300) })
      } else if (e.type === 'ticketNote' && String(e.text || '').trim()) {
        const t = tickets.get(e.n)
        if (t) t.notes.push({ by: ev.by, at: ev.at, text: String(e.text).trim() })
      }
    }
    // The INC queue is whatever the latest export of each all-day queue holds: a ticket is in
    // the queue while the last export it came in (Standard INC or EERS) is that queue's latest.
    const latest = [...imports.values()].filter((x) => x.queue === 'inc').pop() || null
    const latestOf = { inc: latest, eers: [...imports.values()].filter((x) => x.queue === 'eers').pop() || null }
    for (const t of tickets.values()) { const l = latestOf[t.lastQueue || 'inc']; t.inLatest = !!l && t.lastImport === l.id }
    // Resolution code library: codes logged on the Knowledge Base page plus codes first made in
    // a resolution journey (the first use names those). A later edit on the page wins.
    const codes = new Map()
    const blank = (code?: any, x?: any) => ({ code, cause: x.cause, sub: x.sub, title: x.title, steps: '', runbook: x.runbook || '', uses: 0, first: null, lastUsed: null, tickets: [], by: x.by, at: x.at })
    for (const t of tickets.values()) {
      if (!t.res) continue
      const c = codes.get(t.res.code) || blank(t.res.code, t.res)
      if (c.first == null || t.res.at < c.first) Object.assign(c, { title: t.res.title, runbook: t.res.runbook || '', first: t.res.at, by: t.res.by, at: t.res.at })
      if (c.lastUsed == null || t.res.at > c.lastUsed) c.lastUsed = t.res.at
      c.uses++; c.tickets.push({ n: t.n, by: t.res.by, at: t.res.at, short: t.short || '' })
      codes.set(c.code, c)
    }
    for (const [code, d] of codeDefs) {
      const c = codes.get(code) || blank(code, d)
      Object.assign(c, { cause: d.cause, sub: d.sub, title: d.title, steps: d.steps, runbook: d.runbook, editBy: d.editBy, editAt: d.editAt })
      if (d.at < c.at) Object.assign(c, { by: d.by, at: d.at })
      codes.set(code, c)
    }
    for (const c of codes.values()) {
      const a = codeArch.get(c.code)
      Object.assign(c, { archived: !!(a && a.archived), archivedBy: a && a.archived ? a.by : null, archivedAt: a && a.archived ? a.at : null, log: codeLog.get(c.code) || [] })
      c.tickets.sort((x, y) => y.at - x.at)
    }
    // Never saved from the Queues tab: the EERS queue takes the keywords from the old Team setting.
    if (!queuesBy) queues = queues.map((q) => (q.kind === 'eers' ? { ...q, keywords: String(settings.eersKeywords || q.keywords) } : q))
    return { settings, settingsLog, queues, queuesBy, queuesLog, inQueue, presence, tickets: [...tickets.values()], ticketMap: tickets, imports: [...imports.values()], latest, undone, codes: [...codes.values()].sort((a, b) => a.code.localeCompare(b.code)) }
  }
  function view() {
    if (memo.events !== qm.events || memo.roster !== qm.roster) memo = { events: qm.events, roster: qm.roster, v: fold(qm.events || []) }
    return memo.v
  }

  // ---------- People, shifts, load ----------
  const nameOf = (soeid?: any) => ((qm.roster.find((p) => p.soeid === soeid) || {}).name || soeid)
  // The ticket's owner: whoever Scope assigned it to, else the roster person ServiceNow names.
  // The ticket's owner is whoever Scope gave it to. ServiceNow's "assigned to" doesn't decide
  // it (lead, 2026-11-19, replaces D20): every ticket in the export is shared evenly across
  // everyone scheduled today, and the analyst reassigns it in ServiceNow to match.
  function owner(t?: any) {
    return t.to || null
  }
  // The active team member ServiceNow names in "assigned to", if any (shown, never used to assign).
  const snMember = (t?: any) => (t.sn ? qm.roster.find((x) => x.active !== false && norm(x.name) === norm(t.sn)) || null : null)
  const minutes = (hhmm?: any) => { const [h, m] = String(hhmm || '').split(':').map(Number); return (h || 0) * 60 + (m || 0) }
  const at = (now?: any, hhmm?: any) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime() + minutes(hhmm) * 60e3 }
  function shiftWindow(shiftId?: any, s?: any, now?: any) {
    const k = shiftId === 'LATE' ? 'late' : 'early' // the weekend runs on Early hours
    const start = at(now, s[`${k}.start`])
    const end = at(now, s[`${k}.end`])
    return { start, end, cutoff: end - (Number(s.cutoffMinutes) || 0) * 60e3 }
  }
  // People signed in today with a shift, from the shared log. When the week's Proci
  // is set in the rota, the rota decides who is Main, Backup and Weekend Support
  // (rota.js); otherwise the role picked at sign-in counts. People on leave drop out.
  function onShift(now: any = Date.now()) {
    const v = view()
    const day = dayOf(now)
    return [...v.presence.values()].filter((p) => p.day === day)
      .map((p) => {
        // A change made after signing in (with a reason) beats the rota.
        const r = !p.edited && S.rota ? S.rota.roleOf(p.soeid, day) : null
        return { ...p, duty: r && r !== 'REST' ? r : p.duty, fromRota: !!r, person: qm.roster.find((x) => x.soeid === p.soeid), w: shiftWindow(p.shift, v.settings, now) }
      })
      .filter((p) => p.person && p.person.active !== false && p.duty !== 'LEAVE')
      .sort((a, b) => a.person.name.localeCompare(b.person.name))
  }
  // Who shares today's tickets (lead, 2026-11-19): everyone SCHEDULED to work today in Team
  // Management (a shift, not on leave, not a rest day), whether or not they have signed in yet.
  // Signing in doesn't decide it, so the first person in doesn't get the whole backlog.
  // Role: a change made after signing in (with a reason) wins; otherwise the rota's.
  function scheduledToday(now: any = Date.now()) {
    if (!S.schedule) return []
    const day = dayOf(now)
    const signed = new Map([...view().presence.values()].filter((p) => p.day === day).map((p) => [p.soeid, p]))
    return qm.roster.filter((p) => p.active !== false).map((person) => inQueueToday(person, day, signed))
      .filter((p) => p.ok).sort((a, b) => a.person.name.localeCompare(b.person.name))
  }
  // Is this person in today's hand-out? (Team roster → In queue, lead 2026-11-27.)
  //  - On leave: never.
  //  - Signing in puts them in automatically.
  //  - Anyone on the roster can switch anyone in or out in Team Management → Roster → In
  //    queue, signed in or not (lead, 2026-12-02; before, leads and the day's Proci only,
  //    and signed-in people were locked in). Whichever came last wins: a switch made after
  //    their first sign-in today holds (reloading or editing today's shift doesn't undo it);
  //    a first sign-in after the switch puts them back in. Switched on while not signed in,
  //    they get their equal share as if they were online (lead, 2026-11-27).
  // limit: the most tickets they get today (INC + 3-Strike handed out), or null.
  function inQueueToday(person?: any, day: any = dayOf(Date.now()), signed: any = null) {
    const pl = S.schedule.planFor(person.soeid, day)
    const pres = signed || new Map([...view().presence.values()].filter((p) => p.day === day).map((p) => [p.soeid, p]))
    const pr = pres.get(person.soeid)
    const duty = pr && pr.edited ? pr.duty : pl.role || 'ANALYST'
    const leave = pl.role === 'LEAVE' || duty === 'LEAVE'
    const scheduled = !!pl.shift && pl.shift !== 'OFF' && pl.role !== 'REST'
    const set = view().inQueue.get(`${day}|${person.soeid}`) || null
    const switched = !!set && set.on != null && (!pr || set.at >= (pr.firstAt || pr.at))
    const why = leave ? 'leave' : switched ? 'toggle' : pr ? 'signed' : 'offline'
    const ok = !leave && (switched ? set.on : !!pr)
    return { soeid: person.soeid, person, duty, shift: pl.shift, w: { cutoff: Infinity }, ok, why, scheduled, signedIn: !!pr, limit: set ? set.limit : null, set }
  }
  // Tickets given to someone today, for the limit: INC that became theirs + 3-Strike handed out.
  function givenToday(soeid?: any, now: any = Date.now(), tickets: any = view().tickets) {
    const day = dayOf(now)
    return loadToday(soeid, now, tickets).tickets + tickets.reduce((a, t) => a + (t.sk || []).filter((w) => w.day === day && w.to === soeid).length, 0)
  }
  const underLimit = (p?: any, extra: any = 0, now: any = Date.now()) => !p.limit || givenToday(p.soeid, now) + extra < p.limit
  const startOfDay = (now?: any) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime() }
  // What each person holds now: open tickets on them (Assigned or On Hold), whatever day
  // they got them. Distribution and rebalancing even THIS out (lead, 2026-11-19: "all
  // tickets must be evenly distributed"), so tickets carried over from earlier days count.
  const openLoad = (soeid?: any, tickets: any = view().tickets) => tickets.filter((x) => isOpen(x) && owner(x) === soeid).length
  // Handled today = tickets that became theirs today (any tag, Transferred included)
  // plus verified manual entries handled today (D12). Shown as "+N new today"; no longer
  // what distribution balances on.
  function loadToday(soeid?: any, now: any = Date.now(), tickets: any = view().tickets) {
    const from = startOfDay(now)
    const t = tickets.filter((x) => owner(x) === soeid && (x.to ? x.assignedAt : x.firstSeen) >= from).length
    const m = (qm.entries || []).filter((x) => x.by === soeid && x.status === 'Verified' && x.handledAt >= from).length
    return { total: t + m, tickets: t, manual: m }
  }

  // ---------- Health ----------
  // Which SLO/SLA a ticket is held to: critical (P1), else EERS, else regular INC.
  function targets(t?: any, s?: any) {
    const k = t.p === 1 ? 'crit' : t.eers ? 'eers' : 'inc'
    return { kind: { crit: 'Critical', eers: 'EERS', inc: 'Regular INC' }[k], slo: Number(s[`${k}.sloHours`]) * HOUR, sla: Number(s[`${k}.slaHours`]) * HOUR }
  }
  function health(t?: any, s?: any, now: any = Date.now()) {
    const { slo, sla } = targets(t, s)
    const untouched = now - (t.updated || t.opened || now)
    // Backlog (lead, 2026-11-24): created in ServiceNow before today's Early shift start, or
    // on an earlier day. Follows the Early shift time in Team settings.
    const created = t.created || t.opened || now
    return { untouched, sloBreached: untouched > slo, slaBreached: untouched > sla, backlog: created < at(now, s['early.start']) }
  }
  const isOpen = (t?: any) => t.inLatest && OPEN_TAGS.includes(t.tag)
  // Total age counts from when the ticket was created in ServiceNow (sys_created_on, else
  // opened_at). Queue age counts from when it came into our INC queue: the export has no
  // "entered the group" date, so it's the first standard INC export Scope saw it in.
  const createdAt = (t?: any) => t.created || t.opened || null
  const queuedAt = (t?: any) => t.incSeen || t.firstSeen || null
  // SLA status: queue age against the team's SLO/SLA targets (EERS has its own).
  function queueHealth(t?: any, s?: any, now: any = Date.now()) {
    const { slo, sla } = targets(t, s)
    const q = queuedAt(t)
    const end = isOpen(t) ? now : (t.tagAt || now)
    const age = q ? Math.max(0, end - q) : 0
    return { age, slo, sla, kind: targets(t, s).kind, sloBreached: age > slo, slaBreached: age > sla }
  }

  // ---------- Automatic assignment (D15) ----------
  // Pure: given the folded tickets, who's scheduled today and the settings, decide who gets what.
  function plan({ tickets, people, settings, now, load, queues }: any) {
    const pool = people.filter((p) => now < p.w.cutoff)
    const counts = new Map(pool.map((p) => [p.soeid, load(p.soeid)]))
    const last = new Map() // tie-break: whoever got a ticket least recently in this batch
    // Shared out: every ticket Scope hasn't given to anyone yet, whatever ServiceNow's
    // "assigned to" says (lead, 2026-11-19).
    const todo = tickets.filter((t) => t.inLatest && !t.to && !owner(t) && t.tag === 'Assigned')
      .sort((a, b) => (a.p || 9) - (b.p || 9) || (a.opened || 0) - (b.opened || 0))
    const regular = pool.filter((p) => (p.duty !== 'MAIN_PROCI' || settings['pool.mainProci'] !== false) && (p.duty !== 'PROCI_BACKUP' || settings['pool.backup'] !== false))
    const qs = queues || view().queues
    const eersQ = qs.find((q) => q.kind === 'eers' && q.active); const incQ = qs.find((q) => q.id === 'inc')
    // A queue limited to some roles or people: only they get its tickets. Everyone-queues use
    // the regular pool (the Main Proci / Backup switches in Team settings still apply).
    const poolFor = (q?: any) => (restricted(q) ? pool.filter((p) => canHandle(q, p)) : regular.length ? regular : pool)
    const extra = new Map() // given in this batch, for the daily limit
    const pick = (list?: any) => list.filter((p) => underLimit(p, extra.get(p.soeid) || 0, now)).sort((a, b) => +(counts.get(a.soeid)) - +(counts.get(b.soeid)) || (last.get(a.soeid) || 0) - (last.get(b.soeid) || 0) || a.person.name.localeCompare(b.person.name))[0]
    const out: any = []
    const left: any = []
    let i = 0
    for (const t of todo) {
      let who; let why
      const q = (t.eers && eersQ) || incQ
      const list = poolFor(q)
      who = pick(list)
      if (who) why = restricted(q) ? `${q.kind === 'eers' ? `EERS (${t.eers})` : q.name} → handled by ${handlersLabel(q)}: ${who.person.name} had ${counts.get(who.soeid)} open` : `Fewest open tickets (${counts.get(who.soeid)}) of ${list.length} on shift`
      else if (restricted(q)) {
        // Nobody who handles this queue is on shift: share it out rather than let it wait.
        who = pick(regular.length ? regular : pool)
        if (who) why = `${q.kind === 'eers' ? `EERS (${t.eers})` : q.name}, but no ${handlersLabel(q)} on shift. Fewest open tickets (${counts.get(who.soeid)})`
      }
      if (!who) { left.push(t); continue }
      if (t.sn) { const m = snMember(t); if (!m || m.soeid !== who.soeid) why += m ? `. In ServiceNow it's with ${m.name}: reassign it there` : '. In ServiceNow it\'s assigned to someone not on the active team: reassign it there' }
      out.push({ n: t.n, to: who.soeid, reason: why })
      counts.set(who.soeid, (counts as any).get(who.soeid) + 1)
      extra.set(who.soeid, (extra.get(who.soeid) || 0) + 1)
      last.set(who.soeid, ++i)
    }
    return { list: out, left, pool }
  }
  async function handOut(importId?: any) {
    const now = Date.now()
    const v = view()
    const p = plan({ tickets: v.tickets, people: scheduledToday(now), settings: v.settings, now, load: (s?: any) => openLoad(s, v.tickets) })
    if (!p.list.length) return p
    for (let k = 0; k < p.list.length; k += 300) {
      if (!(await qm.send({ type: 'ticketsAssigned', importId: importId || null, list: p.list.slice(k, k + 300) }))) break
    }
    return p
  }

  // ---------- Rebalance (manual button for anyone, and automatic) ----------
  // Pure. Two kinds of move, both only for tickets Scope assigned that are still tagged
  // Assigned (On Hold means someone is working it; ServiceNow-assigned ones stay put):
  //  1. Off people who no longer get tickets (past cutoff, signed out, on leave).
  //  2. From whoever holds the most open tickets to whoever holds the fewest, until the
  //     gap is 1 or less. Any day's tickets can move (still Assigned, not EERS).
  // EERS tickets only move to a Proci Backup.
  // untouchedOnly (the automatic even-out): also skip any ticket updated in ServiceNow since
  // Scope gave it out, so a ticket someone has started on stays with them.
  function rebalancePlan({ tickets, people, now, load, untouchedOnly = false, queues }: any) {
    const pool = people.filter((p) => now < p.w.cutoff)
    const qs = queues || view().queues
    const eersQ = qs.find((q) => q.kind === 'eers' && q.active); const incQ = qs.find((q) => q.id === 'inc')
    const qOf = (t?: any) => (t.eers && eersQ) || incQ
    const elig = (t?: any) => { const q = qOf(t); const l = pool.filter((p) => canHandle(q, p)); return l.length ? l : pool }
    const inPool = new Set(pool.map((p) => p.soeid))
    const counts = new Map(pool.map((p) => [p.soeid, load(p.soeid)]))
    const backups = eersQ && restricted(eersQ) ? pool.filter((p) => canHandle(eersQ, p)) : []
    const movable = tickets.filter((t) => t.inLatest && t.to && t.tag === 'Assigned' && (!untouchedOnly || (t.updated || 0) <= (t.assignedAt || 0)))
    const got = new Map()
    const open = (p?: any) => underLimit(p, got.get(p.soeid) || 0, now)
    const least = (list?: any) => list.filter(open).sort((a, b) => +(counts.get(a.soeid)) - +(counts.get(b.soeid)) || a.person.name.localeCompare(b.person.name))[0]
    const moves: any = []
    for (const t of movable.filter((x) => !inPool.has(x.to))) {
      const who = least(elig(t))
      if (!who) break
      moves.push({ n: t.n, from: t.to, to: who.soeid, reason: `Rebalanced: ${nameOf(t.to)} no longer gets tickets; ${who.person.name} had the fewest open (${counts.get(who.soeid)})` })
      counts.set(who.soeid, (counts as any).get(who.soeid) + 1); got.set(who.soeid, (got.get(who.soeid) || 0) + 1)
    }
    // EERS belongs with the Proci Backup (lead, 2026-12-02). One handed out while no Backup was
    // in the queue (or moved to the only person switched on first) goes to the Backup as soon as
    // one is in, unless someone moved it there by hand ("Moved by …"), which stays.
    const handMoved = (t?: any) => { const a = [...t.history].reverse().find((h) => h.kind === 'assign'); return !!a && /^Moved by /.test(a.note || '') }
    const backupIds = new Set(backups.map((p) => p.soeid))
    if (backups.length) {
      for (const t of movable.filter((x) => x.eers && !backupIds.has(x.to) && !moves.some((m) => m.n === x.n) && !handMoved(x))) {
        const who = least(backups)
        if (!who) break
        const from = t.to
        moves.push({ n: t.n, from, to: who.soeid, reason: `EERS is handled by ${handlersLabel(eersQ)}: moved from ${nameOf(from)} to ${who.person.name}` })
        if (counts.has(from)) counts.set(from, +(counts.get(from)) - 1)
        counts.set(who.soeid, (counts as any).get(who.soeid) + 1); got.set(who.soeid, (got.get(who.soeid) || 0) + 1)
      }
    }
    const moved = new Set(moves.map((m) => m.n))
    const stuck = new Set() // people with nothing left that can move
    for (let guard = 0; guard < 500 && pool.length > 1; guard++) {
      const sorted = pool.slice().sort((a, b) => +(counts.get(b.soeid)) - +(counts.get(a.soeid)) || a.person.name.localeCompare(b.person.name))
      const hi = sorted.find((p) => !stuck.has(p.soeid))
      const lo = sorted.filter((p) => open(p) && canHandle(incQ, p)).pop()
      if (!hi || !lo || hi === lo || +(counts.get(hi.soeid)) - +(counts.get(lo.soeid)) <= 1) break
      const t = movable.filter((x) => x.to === hi.soeid && !moved.has(x.n) && !(x.eers && eersQ)).sort((a, b) => (b.p || 9) - (a.p || 9) || b.assignedAt - a.assignedAt)[0]
      if (!t) { stuck.add(hi.soeid); continue } // nothing of theirs can move; look at the next person
      moves.push({ n: t.n, from: hi.soeid, to: lo.soeid, reason: `Rebalanced: ${hi.person.name} had ${counts.get(hi.soeid)} open, ${lo.person.name} ${counts.get(lo.soeid)}` })
      moved.add(t.n)
      counts.set(hi.soeid, +(counts.get(hi.soeid)) - 1)
      counts.set(lo.soeid, (counts as any).get(lo.soeid) + 1); got.set(lo.soeid, (got.get(lo.soeid) || 0) + 1)
    }
    return { moves, pool }
  }
  function rebalancePreview(now: any = Date.now(), untouchedOnly: any = false) {
    const v = view()
    return rebalancePlan({ tickets: v.tickets, people: scheduledToday(now), now, load: (s?: any) => openLoad(s, v.tickets), untouchedOnly })
  }
  async function rebalance() {
    const handed = await handOut(null)
    const p = rebalancePreview()
    if (p.moves.length) await qm.send({ type: 'ticketsAssigned', override: true, list: p.moves.map(({ n, to, reason }) => ({ n, to, reason })) })
    // Still uneven after moving: say why the rest can't move.
    const now = Date.now(); const v = view()
    const people = scheduledToday(now)
    const counts = people.map((x) => openLoad(x.soeid, v.tickets))
    const spread = counts.length ? Math.max(...counts) - Math.min(...counts) : 0
    const why = !people.length ? 'Nobody is scheduled to work today.'
      : spread > 1 ? "The rest can't move: they're On Hold, EERS with the Proci Backup, or verified manual entries, which stay with their person." : ''
    return { handed: handed.list.length, moved: p.moves.length, why }
  }

  // Why open tickets are still waiting for an owner, in words (Home's "Waiting" card).
  function waitingReason(v: any = view(), now: any = Date.now()) {
    const waiting = v.tickets.filter((t) => isOpen(t) && !owner(t))
    if (!waiting.length) return null
    if (v.settings.autoHandout === false || v.settings.autoHandout === 'false') return 'Automatic hand-out is off in Team settings. Use Hand out in Team queue.'
    const on = scheduledToday(now)
    if (!on.length) return 'Nobody is in today\'s queue yet: people join when they sign in, or anyone can switch them on in Team Management → Roster → In queue.'
    if (!plan({ tickets: v.tickets, people: on, settings: v.settings, now, load: (s?: any) => openLoad(s, v.tickets) }).list.length) return 'Nobody scheduled today takes these tickets: check "Main Proci gets regular tickets" and "Proci Backup gets regular tickets too" in Team settings.'
    return 'Handing them out now…'
  }

  // ---------- Automatic hand-out ----------
  // After every render (new data arrives every 15 s), if there are unassigned tickets and
  // someone on shift can take them, hand them out. One attempt at a time per browser,
  // at most every 10 s; the log's first-assignment-wins rule absorbs two browsers racing.
  // Then even things out (lead, 2026-11-19): when someone scheduled today has 2+ more tickets
  // than someone else, untouched tickets (still Assigned and not updated in ServiceNow since
  // Scope gave them out) move to whoever has the fewest. Tickets of people not working today
  // (leave, rest day) move too. Every move records its reason; Rebalance stays as a button.
  let autoBusy = false; let autoLast = 0
  S.after(() => {
    if (autoBusy || !qm.online || !qm.me() || Date.now() - autoLast < 10e3) return
    const v = view()
    if (v.settings.autoHandout === false || v.settings.autoHandout === 'false') return
    const now = Date.now()
    const people = scheduledToday(now)
    const waiting = v.tickets.some((t) => t.inLatest && !t.to && !owner(t) && t.tag === 'Assigned') &&
      plan({ tickets: v.tickets, people, settings: v.settings, now, load: (s?: any) => openLoad(s, v.tickets) }).list.length > 0
    const even = !waiting && rebalancePreview(now, true).moves
    if (!waiting && !(even && even.length)) return
    autoBusy = true; autoLast = now
    const run = waiting
      ? handOut(null).then((p) => { if (p.list.length) S.dispatch({ type: 'toast', text: `Handed out ${p.list.length} new ticket${p.list.length > 1 ? 's' : ''} automatically` }) })
      : qm.send({ type: 'ticketsAssigned', override: true, list: even.map(({ n, to, reason }) => ({ n, to, reason: `${reason} (automatic)` })) })
        .then((ok) => { if (ok) S.dispatch({ type: 'toast', text: `Evened out: moved ${even.length} untouched ticket${even.length > 1 ? 's' : ''}` }) })
    run.finally(() => { autoBusy = false })
  })


  // ---------- A new export loaded: tell everyone (lead, 2026-11-27) ----------
  // Every open browser except the one that loaded it shows who loaded it, how many tickets
  // were shared out and how many are theirs. (Each ticket of theirs also rings below.)
  let lastLoadSeen = null
  S.after(() => {
    const me = qm.me()
    if (!me || !qm.loadedAt) return
    const L = view().latest
    if (!L) return
    if (lastLoadSeen === null) { lastLoadSeen = L.id; return }
    if (L.id === lastLoadSeen) return
    lastLoadSeen = L.id
    if (L.by === me.soeid) return
    setTimeout(() => {
      const mine = view().tickets.filter((t) => t.to === me.soeid && t.assignedAt >= L.at && t.assignedAt < L.at + 5 * 60e3).length
      S.dispatch({ type: 'toast', text: `${nameOf(L.by).split(' ')[0]} loaded the ServiceNow export: ${L.added} new ticket${L.added === 1 ? '' : 's'}${mine ? ` · ${mine} for you` : ''}` })
    }, 2500)
  })

  // ---------- "Assigned to you": toast + sound ----------
  // When a ticket becomes mine (automatic hand-out, a rebalance or someone moving it to me),
  // this browser shows a toast and plays a short chime; the bell lists it under Needs action.
  // What was already mine when the page opened doesn't ring. The chime is a Web Audio tone
  // (no sound file); browsers only allow it after the first click on the page. Each person
  // can turn it off in the profile menu (kept in this browser).
  const SOUND_KEY = 'scope-lite-sound'
  const soundOn = () => S.storage ? S.storage.get(SOUND_KEY) !== 'off' : true
  let actx = null
  function chime() {
    if (!soundOn()) return
    try {
      actx = actx || new (window.AudioContext || (window as any).webkitAudioContext)()
      if (actx.state === 'suspended') actx.resume()
      const t0 = actx.currentTime
      ;[[880, 0], [1320, 0.14]].forEach(([f, d]) => {
        const o = actx.createOscillator(); const g = actx.createGain()
        o.type = 'sine'; o.frequency.value = f
        g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.35)
        o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.4)
      })
    } catch { /* audio blocked or unavailable: the toast and bell still show it */ }
  }
  // Unlock audio on the first click, so a later assignment can ring.
  window.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || (window as any).webkitAudioContext)(); if (actx.state === 'suspended') actx.resume() } catch {} }, { once: true })
  let mineSeen = null; let mineFor = null
  S.after(() => {
    const me = qm.me()
    if (!me || !qm.loadedAt) return
    const keys = view().tickets.filter((t) => t.to === me.soeid && isOpen(t)).map((t) => `${t.n}|${t.assignedAt}`)
    if (mineFor !== me.soeid || !mineSeen) { mineSeen = new Set(keys); mineFor = me.soeid; return }
    const fresh = keys.filter((k) => !mineSeen.has(k))
    if (!fresh.length) return
    fresh.forEach((k) => mineSeen.add(k))
    const ns = fresh.map((k) => k.split('|')[0])
    chime()
    S.dispatch({ type: 'toast', text: ns.length === 1 ? `${ns[0]} was assigned to you` : `${ns.length} tickets were assigned to you` })
  })

  // ---------- CSV import ----------
  // RFC 4180: quoted fields, doubled quotes, line breaks inside quotes.
  function parseCsv(text?: any) {
    const rows: any = []; let row: any = []; let f = ''; let q = false
    text = text.replace(/^﻿/, '')
    for (let i = 0; i < text.length; i++) {
      const c = text[i]
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c
      } else if (c === '"') q = true
      else if (c === ',') { row.push(f); f = '' }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = '' }
      else f += c
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row) }
    return rows.filter((r) => r.some((x) => x.trim() !== ''))
  }
  // Try UTF-8 first; a file Excel saved in the Windows code page falls back to it.
  async function readText(file?: any) {
    const buf = await file.arrayBuffer()
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), enc: 'UTF-8' } } catch { return { text: new TextDecoder('windows-1252').decode(buf), enc: 'Windows-1252' } }
  }
  // ServiceNow column names, plus the display labels in case a list is exported with those.
  const COLS = {
    n: ['number'], opened: ['opened_at', 'opened'], priority: ['priority'], updated: ['sys_updated_on', 'updated'],
    short: ['short_description', 'short description'], desc: ['description'], state: ['state'],
    group: ['assignment_group', 'assignment group'], sn: ['assigned_to', 'assigned to'],
    createdBy: ['sys_created_by', 'created by'], location: ['location'],
    created: ['sys_created_on', 'created'], // optional: when the ticket was created (else opened_at)
    sysId: ['sys_id'], // optional: when the export includes it, the link opens the exact record
  }
  const REQUIRED = ['n', 'opened', 'updated', 'short', 'state', 'group', 'sn']
  const REQUIRED_STRIKE = ['n', 'opened', 'updated', 'short'] // the 3-Strike views' columns aren't confirmed yet
  const clean = (s?: any) => String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\\\|/g, '|').replace(/\s+/g, ' ').trim()
  // "2026-11-11 09:26" or "2026-11-11 09:26:05", read in the export's time zone.
  function parseWhen(s?: any, tz?: any) {
    const m = String(s || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/)
    if (!m) return null
    const [y, mo, d, h, mi, se] = m.slice(1).map((x) => Number(x || 0))
    return tz === 'local' || tz == null ? new Date(y, mo - 1, d, h, mi, se).getTime() : Date.UTC(y, mo - 1, d, h, mi, se) - Number(tz) * HOUR
  }
  const escRe = (s?: any) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  function eersMatch(short?: any, desc?: any, keywords?: any) {
    for (const kw of String(keywords || '').split(',').map((k) => k.trim().replace(/^#/, '')).filter(Boolean)) {
      const re = new RegExp(`(^|[^A-Za-z0-9])#?${escRe(kw)}($|[^A-Za-z0-9])`, 'i')
      if (re.test(short)) return `"${kw}" in the short description`
      if (re.test(desc)) return `"${kw}" in the description`
    }
    return ''
  }
  function normalise(table?: any, settings?: any, strike: any = false) {
    const head = table[0].map((h) => h.trim().toLowerCase())
    const idx: any = {}
    for (const [k, names] of Object.entries<any>(COLS)) idx[k] = head.findIndex((h) => names.includes(h))
    const missing = (strike ? REQUIRED_STRIKE : REQUIRED).filter((k) => idx[k] < 0).map((k) => COLS[k][0])
    if (missing.length) return { error: `This doesn't look like a ServiceNow incident export: no ${missing.join(', ')} column.` }
    const byN = new Map(); const skipped: any = []
    table.slice(1).forEach((r, i) => {
      const get = (k?: any) => (idx[k] >= 0 ? r[idx[k]] || '' : '')
      const n = get('n').trim().toUpperCase()
      if (!INC_RE.test(n)) { skipped.push({ line: i + 2, why: n ? `"${n.slice(0, 20)}" isn't an INC number` : 'no INC number' }); return }
      const opened = parseWhen(get('opened'), settings.exportTz)
      const updated = parseWhen(get('updated'), settings.exportTz)
      if (opened == null || updated == null) { skipped.push({ line: i + 2, why: `${n}: unreadable opened or updated date` }); return }
      const short = clean(get('short')).slice(0, 300)
      const created = parseWhen(get('created'), settings.exportTz)
      const priority = clean(get('priority')).slice(0, 40)
      const row = {
        n, opened, ...(created != null && { created }), updated, short, priority, p: Number((priority.match(/^\d/) || [9])[0]),
        state: clean(get('state')).slice(0, 40), group: clean(get('group')).slice(0, 120), sn: clean(get('sn')).slice(0, 120),
        createdBy: clean(get('createdBy')).slice(0, 40), location: clean(get('location')).slice(0, 120),
        ...(/^[0-9a-f]{32}$/i.test(get('sysId').trim()) && { sysId: get('sysId').trim().toLowerCase() }),
        eers: eersMatch(short, clean(get('desc')), settings.eersKeywords), // the description itself is dropped here
      }
      const prev = byN.get(n)
      if (!prev || row.updated > prev.updated) byN.set(n, row)
    })
    return { rows: [...byN.values()], skipped, dupes: table.length - 1 - skipped.length - byN.size }
  }
  // ---------- Loading exports (lead, 2026-12-02) ----------
  // The import holds one or more slots: each is a queue picked up front ("Load into") and the
  // file for it. "+ Add another export" adds a slot, so the Standard INC, EERS and a 3-Strike
  // export can go in together. Each slot reads and previews on its own; "Load" sends them in
  // order and hands out what's due.
  const queueKind = (qid?: any) => (qid === 'inc' ? 'inc' : qid === 'eers' ? 'eers' : 'strike')
  const loadable = (v: any = view()) => v.queues.filter((q) => q.active)
  const newSlot = (queue?: any) => ({ key: uid('sl'), queue, file: null, preview: null, error: null, busy: false, hint: '' })
  const slotOf = (key?: any) => imp().slots.find((x) => x.key === key)
  // Looks like a 3-Strike export (nearly every row On Hold)? Then say so if it's going elsewhere.
  function looksStrike(table?: any) {
    const head = (table && table[0] || []).map((h) => h.trim().toLowerCase())
    const si = head.findIndex((h) => COLS.state.includes(h))
    const rows = table ? table.slice(1).filter((r) => r.some((c) => c && c.trim())) : []
    return si >= 0 && rows.length > 0 && rows.filter((r) => /on hold/i.test(r[si] || '')).length / rows.length >= 0.8
  }
  async function readFile(file?: any, key?: any) {
    const u = imp()
    const sl = (key && slotOf(key)) || u.slots[0]
    if (!file || !sl) return
    if (!/\.csv$/i.test(file.name)) { Object.assign(sl, { error: `${file.name} isn't a .csv file. Export the list from ServiceNow as CSV.`, preview: null }); S.render(); return }
    Object.assign(sl, { busy: true, error: null, preview: null, file }); S.render()
    const { text, enc } = await readText(file)
    const table = parseCsv(text)
    const kind = queueKind(sl.queue)
    const strike = kind === 'strike'
    const out = normalise(table, { ...view().settings, eersKeywords: eersKeywords() }, strike)
    if (out.error) { Object.assign(sl, { busy: false, error: out.error }); S.render(); return }
    // Everything in the EERS export is EERS, keywords or not.
    if (kind === 'eers') for (const r of out.rows) if (!r.eers) r.eers = 'in the EERS export'
    const v = view()
    const known = new Map(v.tickets.map((t) => [t.n, t]))
    const fresh = out.rows.filter((r) => !known.has(r.n))
    const newer = out.rows.filter((r) => known.has(r.n) && r.updated > ((known.get(r.n) as any).updated || 0))
    const inFile = new Set(out.rows.map((r) => r.n))
    const gone = strike ? [] : v.tickets.filter((t) => t.inLatest && (t.lastQueue || 'inc') === sl.queue && !inFile.has(t.n))
    const hint = !strike && looksStrike(table) && loadable(v).some((q) => q.kind === 'strike') ? 'Nearly every ticket in this file is On Hold: is it a 3-Strike export? Pick its queue above if so.' : ''
    Object.assign(sl, { busy: false, hint, preview: { queue: sl.queue, file: file.name, enc, rows: out.rows, skipped: out.skipped, dupes: out.dupes, fresh: fresh.length, newer: newer.length, same: out.rows.length - fresh.length - newer.length, gone: gone.length, eers: out.rows.filter((r) => r.eers).length, snAssigned: out.rows.filter((r) => r.sn).length } })
    S.render()
  }
  async function confirmImport() {
    const u = imp()
    const ready = u.slots.filter((x) => x.preview && x.preview.rows.length)
    if (!ready.length || u.busy) return
    S.set(u, { busy: true })
    const done: any = []
    for (const sl of ready) {
      const pv = sl.preview
      const importId = uid('imp')
      const parts = Math.max(1, Math.ceil(pv.rows.length / CHUNK))
      let ok = true
      for (let k = 0; k < parts && ok; k++) ok = await qm.send({ type: 'ticketsImported', importId, queue: pv.queue, file: pv.file, total: pv.rows.length, part: k + 1, parts, rows: pv.rows.slice(k * CHUNK, (k + 1) * CHUNK) })
      if (!ok) break
      const q = view().queues.find((x) => x.id === pv.queue)
      const name = q ? q.name : pv.queue
      if (queueKind(pv.queue) === 'strike') done.push({ importId, rows: pv.rows.length, name, strike: true })
      else { const p = await handOut(importId); done.push({ importId, rows: pv.rows.length, name, assigned: p.list.length, left: p.left.length, pool: p.pool.length }) }
    }
    S.set(u, { busy: false, last: done.length ? done : u.last, slots: done.length === ready.length ? [newSlot(u.slots[0].queue)] : u.slots.filter((x) => !ready.slice(0, done.length).includes(x)) })
    if (done.length) S.dispatch({ type: 'toast', text: done.map((d) => `${d.name}: ${d.rows} loaded${d.strike ? '' : ` · ${d.assigned} handed out`}`).join(' · ') })
      }

  const strikeCutoff = (q?: any) => { const m = minutes(q.end) - (Number(q.cutoff) || 0); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

  // ---------- UI helpers ----------
  const imp = () => S.ui('p:qm:import', () => ({ open: false, busy: false, last: null, drag: null, slots: [newSlot('inc')] }))
  // The EERS queue's keywords while it's active; none (no EERS tagging) while it isn't.
  function eersKeywords(v: any = view()) { const q = v.queues.find((x) => x.kind === 'eers'); return q ? (q.active ? q.keywords || '' : '') : v.settings.eersKeywords }
  const fmtWhen = (ms?: any) => (ms ? new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—')
  const fmtAgo = (ms?: any) => { const m = Math.round(ms / 60e3); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} days` }
  const ageShort = (ms?: any) => { const m = Math.max(0, Math.round(ms / 60e3)); return m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d` }
  const fmtShort = (ms?: any) => (startOfDay(ms) === startOfDay(Date.now()) ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : new Date(ms).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))
  const tagPill = (tag?: any) => <span className={cls('pill', TAG_TONE[tag])}>{tag}</span>
  const fmtHm = (ms?: any) => { const m = Math.max(0, Math.round(ms / 60e3)); const p2 = (x?: any) => String(x).padStart(2, '0'); return m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${p2(m % 60)}m` : `${Math.floor(m / 1440)}d ${p2(Math.floor(m / 60) % 24)}h ${p2(m % 60)}m` }
  // The time in our queue, colored against the goal (lead, 2026-11-24): red once it's past the
  // SLA target (4 h for regular INC, EERS its own), green while it's still within it.
  function slaPill(t?: any, s?: any) {
    const h = queueHealth(t, s)
    const tip = `In our queue since ${fmtWhen(queuedAt(t))}. ${h.kind} goal: within ${fmtHm(h.sla)}. ${h.slaBreached ? 'Past the goal.' : 'Within the goal.'}`
    return <span className={cls('sla-time nowrap', h.slaBreached ? 'over' : 'within')} title={tip}>{fmtHm(h.age)}</span>
  }
  function healthPills(t?: any, s?: any) {
    const h = health(t, s)
    return <span className="row tight nowrap">
      {h.slaBreached ? <span className="pill crit" title="Untouched longer than the SLA">SLA</span> : h.sloBreached ? <span className="pill warn" title="Untouched longer than the SLO">SLO</span> : <span className="pill good">OK</span>}
      {h.backlog && <span className="pill" title={backlogTip(s)}>Backlog</span>}
      <span className="muted small">{fmtAgo(h.untouched)}</span></span>
  }
  // Untouched time (since ServiceNow's last update) and the backlog flag; the SLA pill lives
  // in the SLA status column on My tickets.
  const backlogTip = (s?: any) => `Backlog: created in ServiceNow before ${s['early.start']} today (the Early shift start) or on an earlier day`
  function untouchedCell(t?: any, s?: any) {
    const h = health(t, s)
    return <span className="row tight nowrap">{h.backlog && <span className="pill" title={backlogTip(s)}>Backlog</span>}<span className="muted small" title={`Since ServiceNow last updated it: ${V(fmtWhen(t.updated))}`}>{fmtAgo(h.untouched)}</span></span>
  }
  // The INC number links to the ticket in ServiceNow once a lead sets the ServiceNow address
  // in Team settings (the export has no link of its own). With sys_id in the export the
  // link opens that exact record; otherwise ServiceNow looks the number up.
  function snowHref(n?: any, sysId?: any) {
    const base = String(view().settings.snowUrl || '').trim().replace(/\/+$/, '')
    if (!/^https:\/\//i.test(base) || !INC_RE.test(n)) return null
    return sysId ? `${base}/incident.do?sys_id=${encodeURIComponent(sysId)}` : `${base}/incident.do?sysparm_query=${encodeURIComponent(`number=${n}`)}`
  }
  // INC number for tables: a link to ServiceNow, or (no address set) the button that opens the drawer.
  const incLink = (n?: any, sysId?: any, { open = 'queue.open', v = n }: any = {}) => {
    const href = snowHref(n, sysId)
    return href ? <a className="inc-link mono" href={href} target="_blank" rel="noopener noreferrer" title={`Open ${V(n)} in ServiceNow`} data-click="queue.snOpen" data-v={n}>{n}{icon('external', 12)}</a>
      : <button className="btn ghost sm mono" data-click={open} data-v={v}>{n}</button>
  }
  // With the link on the number, the description (or a small button) opens Scope's drawer.
  const detailsBtn = (n?: any, sysId?: any, { open = 'queue.open', v = n }: any = {}) => snowHref(n, sysId) && <button className="btn ghost sm inc-details" data-click={open} data-v={v} aria-label={`Details of ${V(n)} in Scope`} title="Details in Scope">{icon('eye', 14)}</button>
  const eersPill = (t?: any) => t.eers && <span className="pill sky" title={t.eers}>EERS</span>
  // Who the ticket's queue is limited to, e.g. "→ Proci Backup".
  const handledByTag = (t?: any) => { const q = queueOfTicket(t); return q && restricted(q) ? <span className="hb-tag" title={`${V(q.name)} is handled by ${V(handlersLabel(q))} (Team Management → Queues)`}>{icon('user', 11)}{handlersLabel(q)}</span> : '' }
  // People who handle the queue today by role or name but aren't in the hand-out yet.
  const waitingFor = (q?: any) => !S.schedule ? [] : qm.roster.filter((p) => p.active !== false).map((p) => inQueueToday(p)).filter((x) => !x.ok && x.duty !== 'LEAVE' && x.scheduled && canHandle(q, x))
  // Does the ticket's owner fit its queue today (role or named)?
  const ownerFits = (t?: any) => { const q = queueOfTicket(t); const o = owner(t); if (!q || !restricted(q) || !o) return true; const p = scheduledToday().find((x) => x.soeid === o); return (q.people || []).includes(o) || (!!p && (q.handlers || []).includes(p.duty)) }
  const ownerCell = (t?: any) => {
    const o = owner(t)
    if (o) return <>{nameOf(o)}</>
    if (t.sn) return <span className="pill warn" title="Not shared out yet. ServiceNow's 'assigned to' doesn't decide who gets it in Scope.">Unassigned</span>
    return <span className="pill warn">Unassigned</span>
  }

  // Team queue: anyone can move an open ticket to someone else (lead, 2026-11-19).
  // Every move is logged on the ticket with who did it.
  const ownerPick = (t?: any) => {
    const o = owner(t)
    const people = qm.roster.filter((p) => p.active !== false || p.soeid === o)
    return <><Select className="in sm owner-sel" aria-label={`Owner of ${V(t.n)}`} title={`Move ${V(t.n)} to someone else`} data-change="queue.reassign" data-v={t.n}>
        {!o && <option value="" selected>Unassigned</option>}
        {people.map((p, _i) => <option key={_i} value={p.soeid} {...P(attrs({ selected: p.soeid === o }))}>{p.name}</option>)}
      </Select>{o && !t.to && <div className="muted small" title="Assigned in ServiceNow">(ServiceNow)</div>}</>
  }

  // ---------- My tickets (D13) ----------
  // My tickets: a plain table of what I still have to work, longest untouched first.
  // Setting a status moves it out: On Hold → the 3-Strike queue (Home), Transferred out,
  // Resolved → the resolution journey first.
  const workingOn = (t?: any, soeid?: any) => owner(t) === soeid && t.inLatest && t.tag === 'Assigned'
  function myTickets(me?: any) {
    const v = view()
    const list = v.tickets.filter((t) => workingOn(t, me.soeid))
      .sort((a, b) => health(b, v.settings).untouched - health(a, v.settings).untouched)
    return list.length ? ticketTable(list, v.settings, { mine: true })
      : <div className="empty">{!v.latest ? 'No tickets yet. They appear here once someone loads the ServiceNow export on Home.' : 'Nothing open on you.'}</div>
  }

  function ticketTable(list?: any, s?: any, { mine = false, compact = false, byAnalyst = false }: any = {}) {
    const sel = S.ui('p:qm').tsel
    // Home → Team queue: QueueManager's columns (Ticket # with its description, Priority,
    // Queue, Total age, Queue age, Assigned at, Tag), plus the owner, which anyone can change.
    // Notes are left out of the table for now (they're in the drawer, and resolution notes
    // come from the resolution journey). byAnalyst groups the rows under each owner.
    if (compact) {
      const now = Date.now()
      const row = (t?: any) => <tr key={t.n} data-key={t.n} className={cls(sel === t.n && 'sel', !t.inLatest && 'muted')}>
        <td className="qm-tcell"><div className="row tight nowrap">{incLink(t.n, t.sysId)}</div>
          <button className="small ink2 qm-tdesc link-plain" data-click="queue.open" data-v={t.n} title={`${V(t.short)} (details in Scope)`}>{t.short || <span className="muted">(no short description)</span>}</button></td>
        <td className="nowrap">{t.p ? <span className={cls('prio', `P${t.p}`)} title={t.priority}>P{t.p}</span> : t.priority}</td>
        <td className="tq-queue">{t.eers ? <div className="stack" style={{ gap: '3px' }}>{eersPill(t)}{handledByTag(t)}</div> : <span className="small ink2" title={t.group}>{t.group || '—'}</span>}</td>
        <td>{t.inLatest && OPEN_TAGS.includes(t.tag) && qm.me() ? ownerPick(t) : <div>{ownerCell(t)}</div>}</td>
        <td className="nowrap small" title={`Since the ticket was created: ${V(fmtWhen(createdAt(t)))}`}>{createdAt(t) ? ageShort(now - createdAt(t)) : '—'}</td>
        <td className="nowrap small" title={`Since it came into our INC queue (Scope's first export with it): ${V(fmtWhen(queuedAt(t)))}`}>{queuedAt(t) ? ageShort(now - queuedAt(t)) : '—'}</td>
        <td className="nowrap small">{t.to ? <span title={fmtWhen(t.assignedAt)}>{fmtShort(t.assignedAt)}</span> : '—'}</td>
        <td className="tq-tag"><span className="row tight" style={{ flexWrap: "nowrap" }}>{t.inLatest ? tagPill(t.tag) : <span className="pill" title="Not in the latest export: closed or moved to another group in ServiceNow">Left the queue</span>}
          {t.inLatest && OPEN_TAGS.includes(t.tag) && healthPills(t, s)}</span></td>
      </tr>
      let body
      if (byAnalyst) {
        const groups = new Map()
        for (const t of list) { const o = owner(t) || ''; if (!groups.has(o)) groups.set(o, []); groups.get(o).push(t) }
        const label = (k?: any) => (!k ? 'Unassigned' : nameOf(k))
        const keys = [...groups.keys()].sort((a, b) => +((!a)) - +((!b)) || label(a).localeCompare(label(b)))
        body = keys.map((k, _i) => <Fragment key={_i}><tr key={`grp-${V(k || 'none')}`} className="tq-grp" data-key={`grp-${V(k || 'none')}`}><td colSpan={8}><span className="row tight">{k ? <span className="avatar xs">{S.initials(label(k))}</span> : ''}<b>{label(k)}</b><span className="muted small">{groups.get(k).length} ticket{groups.get(k).length > 1 ? 's' : ''}</span></span></td></tr>
          {K(groups.get(k).map(row))}</Fragment>)
      } else body = list.map(row)
      return <div className="tbl-wrap tbl-scroll"><table className="tbl qm-tbl qm-compact">
      <thead><tr><th>Ticket #</th><th>Priority</th><th>Queue</th><th>Owner</th><th>Total age</th><th>Queue age</th><th>Assigned at</th><th>Tag</th></tr></thead>
      <tbody>{body}</tbody></table></div>
    }
    // My tickets: the ticket number and its description in one column, when it was given to
    // me, the SLA status (age in our queue), total age (since created) and untouched time.
    const now = Date.now()
    return <div className="tbl-wrap tbl-scroll"><table className="tbl qm-tbl">
      <thead><tr><th>Ticket</th><th>Priority</th>{!mine && <th>Owner</th>}<th>{mine ? 'Status' : 'Tag'}</th><th>Assigned at</th><th>SLA status</th><th>Total age</th><th>Untouched</th><th>ServiceNow state</th></tr></thead>
      <tbody>{list.map((t, _i) => <tr key={t.n} data-key={t.n} className={cls(sel === t.n && 'sel', !t.inLatest && 'muted')}>
        <td className="qm-tcell"><span className="row tight" style={{ flexWrap: "nowrap" }}>{incLink(t.n, t.sysId)}{eersPill(t)}</span>
          <button className="small ink2 qm-tdesc link-plain" data-click="queue.open" data-v={t.n} title={`${V(t.short)} (details in Scope)`}>{t.short || <span className="muted">(no short description)</span>}</button></td>
        <td className="nowrap">{t.priority}</td>
        {!mine && <td className="nowrap">{ownerCell(t)}</td>}
        <td className="nowrap">{mine && t.inLatest ? <Select className={cls('in sm tag-sel', TAG_TONE[t.tag])} aria-label={`Status of ${V(t.n)}`} data-change="queue.tagSel" data-v={t.n}>{TAGS.map((g, _i) => <option key={_i} value={g} {...P(attrs({ selected: t.tag === g }))}>{g === 'Resolved' ? 'Resolved…' : g}</option>)}</Select>
          : !t.inLatest ? <span className="pill" title="Not in the latest export: closed or moved to another group in ServiceNow">Left the queue</span> : tagPill(t.tag)}{t.res && <span className="code-chip" title={t.res.title}>{t.res.code}</span>}</td>
        <td className="nowrap small">{t.assignedAt ? <span title={fmtWhen(t.assignedAt)}>{fmtShort(t.assignedAt)}</span> : '—'}</td>
        <td>{queuedAt(t) ? slaPill(t, s) : <span className="muted small">—</span>}</td>
        <td className="nowrap small" title={`Since the ticket was created: ${V(fmtWhen(createdAt(t)))}`}>{createdAt(t) ? fmtHm(now - createdAt(t)) : '—'}</td>
        <td>{t.inLatest && OPEN_TAGS.includes(t.tag) ? untouchedCell(t, s) : <span className="muted small">—</span>}</td>
        <td className="nowrap small">{t.state}</td>
      </tr>)}</tbody></table></div>
  }

  function ticketDrawer(t?: any, me?: any) {
    const v = view()
    const o = owner(t)
    const canTag = me && (me.soeid === o || me.accessRole === 'Lead')
    const u = S.ui('p:qm')
    S.drawer({
      className: 'qm-drawer',
      onClose: 'queue.close',
      title: <><span className="row tight">{tagPill(t.tag)}{eersPill(t)}</span><h2 className="drawer-title mono">{snowHref(t.n, t.sysId) ? <a className="inc-link" href={snowHref(t.n, t.sysId)} target="_blank" rel="noopener noreferrer" title={`Open ${V(t.n)} in ServiceNow`} data-click="queue.snOpen" data-v={t.n}>{t.n}{icon('external', 16)}</a> : t.n}</h2></>,
      sub: <span className="muted small">{t.short}</span>,
      body: <div className="stack" style={{ gap: "16px" }}>
        <dl className="qm-dl">
          <dt>Owner</dt><dd>{ownerCell(t)}</dd>
          {t.reason && <><dt>Why them</dt><dd>{t.reason}<div className="muted small">{fmtWhen(t.assignedAt)}</div></dd></>}
          <dt>Priority</dt><dd>{t.priority}</dd>
          <dt>ServiceNow</dt><dd>{t.state} · {t.group}{t.sn && (snMember(t) ? <> · assigned to {snMember(t).name}{snMember(t).soeid !== t.to ? ' (reassign it there)' : ''}</> : <> · assigned to someone not on the active team</>)}</dd>
          <dt>Opened</dt><dd>{fmtWhen(t.opened)}</dd>
          <dt>Last updated</dt><dd>{fmtWhen(t.updated)} {t.inLatest && healthPills(t, v.settings)}</dd>
          {t.eers && <><dt>EERS because</dt><dd>{t.eers}</dd></>}
          {(() => { const q = queueOfTicket(t, v); return q && restricted(q) ? <><dt>Handled by</dt><dd><span className="row tight">{handledByTag(t)}{owner(t) && !ownerFits(t) && <span className="pill warn xs" title="The owner isn't one of the queue's roles or people today">{icon('alert', 11)}Not a {handlersLabel(q)}</span>}</span><div className="muted small">Set in Team Management → Queues.</div></dd></> : '' })()}
          {t.res && <><dt>Resolution</dt><dd><span className="code-chip">{t.res.code}</span> {t.res.title}<div className="muted small">{t.res.category || ''}{t.res.fcr ? ' · first contact' : ''} · by {nameOf(t.res.by)}, {fmtWhen(t.res.at)}</div>
            {S.liveResolve && <button className="btn ghost sm" data-click="lres.copy" data-v={t.n}>{icon('copy', 13)}Copy for ServiceNow</button>}</dd></>}
          {t.location && <><dt>Location</dt><dd>{t.location}</dd></>}
          {!t.inLatest && <><dt>Queue</dt><dd>Not in the latest export: closed, or moved to another group in ServiceNow.</dd></>}
        </dl>
        {canTag && <div className="stack" style={{ gap: "8px" }}>
          <span className="eyebrow">Tag</span>
          <div className="row tight">{TAGS.map((g, _i) => <button key={_i} className={cls('btn sm', t.tag === g && 'primary')} data-click={g === 'Resolved' && S.liveResolve ? 'lres.open' : 'queue.tag'} data-v={t.n} data-t={g} {...P(attrs({ 'aria-pressed': String(t.tag === g) }))}>{g === 'Resolved' && S.liveResolve ? <>{icon('check', 13)}Resolve with code</> : g}</button>)}</div>
          {!t.res && S.copilotRules && <div><button className="btn ghost sm" data-click="cp.askTicket" data-v={t.n}>{icon('spark', 13)}Ask Copilot which code fits</button></div>}
          <span className="muted small">Resolving walks you through the resolution journey and gives the ticket a resolution code to copy into ServiceNow. Transferred still counts as handled.</span>
        </div>}
        {me && t.inLatest && <div className="stack" style={{ gap: "8px" }}>
          <span className="eyebrow">Move to someone else</span>
          <div className="row tight">
            <Select className="in" aria-label="New owner" data-change="queue.moveTo">
              <option value="">Pick a person</option>
              {qm.roster.filter((p) => p.active !== false && p.soeid !== o).map((p, _i) => <option key={_i} value={p.soeid} {...P(attrs({ selected: u.moveTo === p.soeid }))}>{p.name}</option>)}
            </Select>
            <button className="btn sm" data-click="queue.move" data-v={t.n} {...P(attrs({ disabled: !u.moveTo }))}>Move</button>
          </div>
        </div>}
        <div className="stack" style={{ gap: "8px" }}>
          <span className="eyebrow">Notes</span>
          {t.notes.length ? t.notes.map((n, _i) => <div key={_i} className="small"><b>{nameOf(n.by)}</b> · <span className="muted">{fmtWhen(n.at)}</span><div className="qm-pre ink2">{n.text}</div></div>) : <span className="muted small">No notes yet.</span>}
          <TextArea className="in" rows="2" maxLength="2000" placeholder="Add a note for the team (no passwords or personal details)" data-input="queue.noteText" value={V(u.tnote || '')} />
          <div className="row"><span className="spacer" /><button className="btn sm" data-click="queue.note" data-v={t.n} {...P(attrs({ disabled: !(u.tnote || '').trim() }))}>Add note</button></div>
        </div>
        {t.history.length > 0 && <div className="stack" style={{ gap: "6px" }}><span className="eyebrow">History</span>
          {t.history.map((h, _i) => <div key={_i} className="small"><b>{nameOf(h.by)}</b> {h.what} · <span className="muted">{fmtWhen(h.at)}</span>{h.note && <div className="muted">{h.note}</div>}</div>)}</div>}
      </div>,
    })
    if (S.liveResolve) S.liveResolve.modal()
  }

  // ---------- Team queue: load the export, see the spread ----------
  function freshness(v?: any) {
    if (!v.latest) return <div className="callout warn">{icon('upload', 16)}<span><b>No export loaded yet.</b> Export the incident list from ServiceNow as CSV and drop it here.</span></div>
    const age = Date.now() - v.latest.at
    const stale = age > Number(v.settings.uploadReminder) * 60e3
    return <div className={cls('callout', stale ? 'warn' : 'accent')}>{icon(stale ? 'alert' : 'refresh', 16)}<span>
      <b>Data {fmtAgo(age)} old</b>, loaded by {nameOf(v.latest.by)} at {S.fmtTime(v.latest.at)} ({v.latest.file || 'export'}, {v.latest.rows} tickets).{' '}
      {stale && <> Time for a fresh export: the team loads one every {v.settings.uploadReminder} minutes. Anyone can do it.</>}</span></div>
  }

  function importCard(me?: any) {
    const u = imp()
    const v = view()
    const qs = loadable(v)
    const canUndo = (id?: any) => { const x = v.imports.find((i) => i.id === id); return x && !v.undone.has(x.id) && (x.by === me.soeid || me.accessRole === 'Lead') }
    const label = (q?: any) => (q.kind === 'strike' ? `3-Strike · ${q.name} (${q.start}–${q.end})` : q.name)
    const ready = u.slots.filter((x) => x.preview && x.preview.rows.length)
    return <div className="stack" style={{ gap: "12px" }}>
      {freshness(v)}
      {u.slots.map((sl, i) => { const pv = sl.preview; const kind = queueKind(sl.queue); const q = qs.find((x) => x.id === sl.queue); return <div key={sl.key} className="imp-slot stack" style={{ gap: "10px" }} data-key={sl.key}>
        <div className="row tight">
          <label className="row tight imp-into"><b>Load into</b>
            <Select className="in sm" data-change="queue.slotQueue" data-v={sl.key} aria-label="Which queue this export is for">{qs.map((x, _i) => <option key={_i} value={x.id} {...P(attrs({ selected: x.id === sl.queue }))}>{label(x)}</option>)}</Select></label>
          <span className="muted small">{kind === 'eers' ? `Every ticket in it counts as EERS and goes to ${handlersLabel(q)}.` : kind === 'strike' ? 'Handed out while its window is open.' : 'Handed out as soon as it loads.'}</span>
          <span className="spacer" />
          {u.slots.length > 1 && <button className="icon-btn" data-click="queue.slotDel" data-v={sl.key} aria-label="Remove this export">{icon('x', 14)}</button>}
        </div>
        {!pv ? <label className={cls('qm-drop', u.drag === sl.key && 'on')} data-dragover="queue.dragover" data-dragleave="queue.dragleave" data-drop="queue.drop" data-v={sl.key}>
            {icon('upload', 20)}
            <span><b>Drop the {q ? q.name : ''} export here</b> or <u>choose the file</u></span>
            <span className="muted small">CSV with the usual columns (number, opened_at, sys_updated_on, short_description, state, assignment_group, assigned_to…). Descriptions are only checked for EERS keywords, never stored.</span>
            <Input type="file" accept=".csv,text/csv" className="sr-only" data-change="queue.file" data-v={sl.key} />
          </label>
          : <div className="stack" style={{ gap: "10px" }}>
            <div className="row"><span className="mono small">{pv.file}</span><span className="muted small">{pv.rows.length} tickets · read as {pv.enc}</span><span className="spacer" /><button className="btn ghost sm" data-click="queue.slotClear" data-v={sl.key}>Choose another file</button></div>
            {kind === 'strike' ? <div className="callout accent small">{icon('clock', 16)}<span><b>{pv.rows.length} tickets for 3-Strike · {q ? q.name : pv.queue}.</b> {pv.fresh} not seen before in Scope.</span></div> : <><div className="grid g-kpi">
              {S.kpi({ label: 'New', icon: 'plus', tone: 'good', value: pv.fresh, foot: 'Not seen before' })}
              {S.kpi({ label: 'Updated', icon: 'refresh', tone: 'sky', value: pv.newer, foot: 'Newer in ServiceNow' })}
              {S.kpi({ label: 'EERS', icon: 'key', tone: 'navy', value: pv.eers, foot: `Go to ${handlersLabel(view().queues.find((x) => x.kind === 'eers'))}` })}
              {S.kpi({ label: 'Left the queue', icon: 'swap', tone: 'warn', value: pv.gone, foot: `Open before in ${q ? q.name : 'this queue'}, not in this file` })}
            </div>
            <div className="muted small">{pv.same} unchanged · {pv.snAssigned} with an 'assigned to' in ServiceNow (shared out like the rest){pv.dupes > 0 && ` · ${pv.dupes} repeated rows merged`}</div></>}
            {pv.skipped.length > 0 && <details className="small"><summary>{pv.skipped.length} rows skipped</summary><ul>{pv.skipped.slice(0, 20).map((x, _i) => <li key={_i}>Line {x.line}: {x.why}</li>)}</ul></details>}
          </div>}
        {sl.busy && <div className="muted small">Reading…</div>}
        {sl.hint && <div className="callout warn small">{icon('alert', 15)}<span>{sl.hint}</span></div>}
        {sl.error && <div className="callout crit small">{icon('alert', 16)}<span>{sl.error}</span></div>}
      </div> })}
      <div className="row">
        {u.slots.length < qs.length && <button className="btn ghost sm" data-click="queue.slotAdd">{icon('plus', 14)}Add another export</button>}
        <span className="spacer" />
        {ready.length > 0 && <button className="btn ghost" data-click="queue.cancel">Cancel</button>}
        <button className="btn primary" data-click="queue.confirm" {...P(attrs({ disabled: u.busy || !ready.length || u.slots.some((x) => x.busy) }))}>{icon('check', 15)}{u.busy ? 'Loading…' : ready.length > 1 ? `Load ${ready.length} exports and hand out` : 'Load and hand out'}</button>
      </div>
      {u.last && !ready.length && <div className="stack" style={{ gap: "8px" }}>{u.last.map((d, _i) => <div key={d.importId} className="callout good small" data-key={d.importId}>{icon('check', 16)}<span>{d.strike ? `Loaded ${d.rows} tickets into 3-Strike · ${d.name}. They're handed out while the window is open; see Home → 3-Strike.` : <>Loaded {d.rows} tickets into {d.name}. Handed out {d.assigned} to {d.pool} in today's queue.{d.left > 0 && <><b>{d.left} left unassigned</b>: nobody in the queue before their cutoff.</>}</>}</span>
        {canUndo(d.importId) && <><span className="spacer" /><button className="btn sm" data-click="queue.undo" data-v={d.importId}>Undo this load</button></>}</div>)}</div>}
    </div>
  }

  // Home's top-right action: how old the data is, and the button that opens the import.
  function importAction() {
    const v = view()
    const h = importHealth(v)
    return <div className="row home-actions">
      <span className="spacer" />
      <span className="row tight small muted" title={v.latest ? `Loaded by ${nameOf(v.latest.by)} at ${S.fmtTime(v.latest.at)} (${v.latest.file || 'export'})` : ''}><span className={cls('dot', { good: 'live', warn: 'warn', crit: 'crit' }[h.tone])} />{h.age == null ? 'No export loaded yet' : `Data ${fmtAgo(h.age)} old`}</span>
      <button className={cls('btn', h.tone === 'good' ? '' : 'primary')} data-click="queue.impOpen">{icon('upload', 15)}Load ServiceNow export</button>
    </div>
  }
  function importModal(me?: any) {
    if (!imp().open) return
    S.modal({ title: 'Load ServiceNow exports', sub: 'Pick the queue, then drop its export. Use + for more than one. Anyone can load them. The team loads a fresh one about every ' + view().settings.uploadReminder + ' minutes.', wide: true, onClose: 'queue.impClose', body: importCard(me) })
  }

  // Who is on shift right now, as a row of circles (Queue Management header). The
  // per-person counts and balancing live on Home ("Tickets per person today").
  function onShiftStack() {
    if (!qm.loadedAt || !qm.roster.length || !qm.me()) return ''
    const now = Date.now()
    const people = onShift(now).filter((p) => now < p.w.end)
    const shown = people.slice(0, 6)
    const tip = (p?: any) => `${p.person.name} · ${S.dutyLabel(p.duty)} · ${S.shiftLabel(p.shift)}${now < p.w.cutoff ? ` · gets tickets until ${S.fmtTime(p.w.cutoff)}` : ' · past cutoff'}`
    return <div className="shift-stack" aria-label={`${V(people.length)} on shift now`}>
      <div className="shift-avatars">{shown.map((p, _i) => <span key={p.soeid} className={cls('avatar', now >= p.w.cutoff && 'past')} data-key={p.soeid} title={tip(p)}>{S.initials(p.person.name)}<i className={`dot ${V(now < p.w.cutoff ? 'live' : '')}`} /></span>)}
        {people.length > shown.length && <span className="avatar more" title={people.slice(6).map((p) => p.person.name).join(', ')}>+{people.length - shown.length}</span>}</div>
      <span className="small muted">{people.length ? <><b className="num">{people.length}</b> on shift</> : 'Nobody on shift yet'}</span>
    </div>
  }

  // ---------- Shift handover ----------
  // Lives on its own page now (handover.js, sidebar → Handover; lead 2026-12-02).
  function handover() { return S.handover ? S.handover.page() : '' }


  // The whole team's tickets. Queue health, loading the export and the per-person
  // spread are on Home; this is the list you work from.
  function teamQueue(me?: any, opts: any = {}) {
    const v = view()
    const key = opts.eers ? 'p:qm:queue:eers' : 'p:qm:queue'
    const u = S.ui(key, { show: 'all', q: '' })
    const q = u.q.trim().toLowerCase()
    const unassigned = v.tickets.filter((t) => t.inLatest && !owner(t) && t.tag === 'Assigned')
    const list = v.tickets
      // Everything open in the queue, narrowed by the filter.
      .filter((t) => isOpen(t) && (!opts.eers || t.eers) && (u.show === 'assigned' ? t.tag === 'Assigned' : u.show === 'backlog' ? health(t, v.settings).backlog
        : u.show === 'priority' ? t.p && t.p <= 2 : u.show === 'slo' ? health(t, v.settings).sloBreached : true))
      .filter((t) => !q || [t.n, t.short, t.group, t.sn, nameOf(owner(t))].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (a.p || 9) - (b.p || 9) || (a.opened || 0) - (b.opened || 0))
    // Who this queue is limited to (Team Management → Queues), and who that is today.
    const hq = opts.eers ? v.queues.find((x) => x.kind === 'eers' && x.active) : v.queues.find((x) => x.id === 'inc')
    const hbBar = hq && restricted(hq) ? (() => {
      const today = scheduledToday().filter((p) => canHandle(hq, p))
      const open = list.filter((t) => owner(t))
      const off = open.filter((t) => !ownerFits(t)).length
      return <div className="hb-bar" data-key="hb-bar">
        <span className="hb-bar-ic">{icon('shield', 15)}</span>
        <span><b>{hq.name} is handled by {handlersLabel(hq)}.</b> <span className="muted">{today.length ? <>Today: {today.map((p, i) => <Fragment key={p.soeid}>{i ? ', ' : ''}<b className="ink">{p.person.name}</b> <span className="small">({S.dutyLabel(p.duty)} · {openLoad(p.soeid, v.tickets)} open)</span></Fragment>)}. New tickets go only to {today.length === 1 ? 'them' : 'them, fewest open first'}.</> : <>{waitingFor(hq).length ? <>{waitingFor(hq).map((x) => x.person.name).join(', ')} {waitingFor(hq).length === 1 ? 'is' : 'are'} on it today but not in the queue yet (not signed in). Until then, its tickets are shared out like the rest.</> : 'Nobody who handles it is scheduled today, so its tickets are shared out like the rest.'}</>}</span></span>
        <span className="spacer" />
        {off > 0 && <span className="pill warn xs" title="Owned by someone outside the queue's roles or people today: they were moved by hand, or nobody who handles the queue was on shift">{off} with someone else</span>}
        <button className="btn ghost sm" data-click="queue.toQueues">{icon('edit', 13)}Change</button>
      </div>
    })() : ''
    return <div>
        {hbBar}
        <div className="card-h qm-toolbar">
          <div className="kb-search tq-search">{icon('search', 16)}<Input type="search" placeholder="Search INC, description, group, owner" value={u.q} data-input="queue.q" data-u={key} aria-label="Search tickets" /></div>
          <Select className="in" aria-label="Show" data-change="queue.qshow" data-u={key} title={`All: every open ticket · Assigned: being worked (not On Hold) · Backlog: created before ${V(v.settings['early.start'])} today (Early shift start) or earlier · Priority: P1 and P2 · SLO breach: untouched longer than the SLO`}>
            {[['all', 'All'], ['assigned', 'Assigned'], ['backlog', 'Backlog'], ['priority', 'Priority'], ['slo', 'SLO Breach']].map(([k, l], _i) => <option key={_i} value={k} {...P(attrs({ selected: u.show === k }))}>{l}</option>)}
          </Select>
          <label className="row tight small nowrap tq-by"><Input type="checkbox" data-change="queue.byAnalyst" data-u={key} {...P(attrs({ checked: !!u.byAnalyst }))} />View by analyst</label>
          {unassigned.length > 0 && <button className="btn sm primary" data-click="queue.handout">{icon('send', 14)}Hand out {unassigned.length} now</button>}
        </div>
        {list.length ? ticketTable(list, v.settings, { compact: true, byAnalyst: !!u.byAnalyst }) : <div className="empty">{!v.latest ? 'No export loaded yet. Use Import data in the header.' : opts.eers && !u.q && u.show === 'all' ? `No open EERS tickets. A ticket is EERS when its short description or description has one of the EERS queue's keywords (${eersKeywords(v) || 'none: the queue is inactive'}).` : 'Nothing matches.'}</div>}
      </div>
  }

  // ---------- Team settings tab (Team Management) ----------
  function settingsPanel() {
    if (location.protocol === 'file:' || !qm.loadedAt) return <div className="card"><div className="card-b empty">Team settings live on the Scope Lite server. Start Scope with run.bat or share.bat.</div></div>
    const v = view()
    const me = qm.me()
    const lead = !!me // anyone on the roster can change Team settings (lead, 2026-12-02)
    const u = S.ui('p:team:settings', () => ({ draft: {}, tried: false }))
    const val = (s?: any) => (s.key in u.draft ? u.draft[s.key] : v.settings[s.key])
    const errs = Object.fromEntries(SETTINGS.map((s) => [s.key, checkSetting(s, val(s))]))
    const dirty = Object.keys(u.draft).filter((k) => String(u.draft[k]) !== String(v.settings[k]))
    const groups = [...new Set(SETTINGS.filter((s) => !s.hidden).map((s) => s.group))]
    return <div className="stack" style={{ gap: "16px" }}>
      <div className="callout accent">{icon('gear', 16)}<span><b>Settings the whole team follows.</b> {lead ? 'Anyone on the team can change them. Nothing changes until you press Save; then everyone gets a notification, and the change is recorded with your name.' : 'Sign in to change them.'} Seeded from QueueManager's settings. When the shift mode changes, update the shift times here.</span></div>
      {groups.map((g, _i) => <div key={_i} className="card"><div className="card-h"><b>{g}</b></div><div className="card-b form-grid qm-settings">
        {SETTINGS.filter((s) => s.group === g && !s.hidden).map((s, _i) => <label key={_i} className="field"><span>{s.label}{s.unit && <span className="hint">{s.unit}</span>}</span>
          {s.type === 'bool' ? <Select className="in" data-change="queue.set" data-k={s.key} {...P(attrs({ disabled: !lead }))}><option value="true" {...P(attrs({ selected: val(s) === true || val(s) === 'true' }))}>Yes</option><option value="false" {...P(attrs({ selected: val(s) === false || val(s) === 'false' }))}>No</option></Select>
            : s.type === 'tz' ? <Select className="in" data-change="queue.set" data-k={s.key} {...P(attrs({ disabled: !lead }))}>{TZ_OPTIONS.map(([k, l], _i) => <option key={_i} value={k} {...P(attrs({ selected: String(val(s)) === k }))}>{l}</option>)}</Select>
            : <Input className="in" {...P(attrs({ type: s.type === 'num' ? 'number' : s.type === 'time' ? 'time' : s.type === 'url' ? 'url' : 'text', placeholder: s.type === 'url' ? 'https://yourcompany.service-now.com' : null, min: s.type === 'num' ? '0' : null, step: s.type === 'num' ? 'any' : null, disabled: !lead }))} value={val(s)} data-input="queue.set" data-k={s.key} />}
          {u.tried && errs[s.key] && <span className="qm-err" role="alert">{errs[s.key]}</span>}</label>)}
      </div></div>)}
      {lead && <div className="row"><span className="muted small">{dirty.length ? `${dirty.length} unsaved change${dirty.length > 1 ? 's' : ''}` : 'No changes'}</span><span className="spacer" />
        <button className="btn ghost" data-click="queue.setReset" {...P(attrs({ disabled: !dirty.length }))}>Discard</button>
        <button className="btn primary" data-click="queue.setSave" {...P(attrs({ disabled: !dirty.length }))}>{icon('check', 15)}Save for the team</button></div>}
      <div className="callout small">{icon('list', 15)}<span>Queues (3-Strike windows and cutoffs) moved to their own tab: <button className="btn ghost sm" data-click="team.tab" data-v="queues">Team Management → Queues {icon('arrowR', 13)}</button></span></div>
      <div className="card"><div className="card-h"><b>Change history</b></div>
        {v.settingsLog.length ? <div className="tbl-wrap"><table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Setting</th><th>From</th><th>To</th></tr></thead>
          <tbody>{v.settingsLog.slice().reverse().slice(0, 50).map((x, i) => <tr key={i} data-key={i}><td className="nowrap">{fmtWhen(x.at)}</td><td>{nameOf(x.by)}</td><td>{(SETTINGS.find((s) => s.key === x.key) || {}).label}</td><td>{String(x.from)}</td><td><b>{String(x.to)}</b></td></tr>)}</tbody></table></div>
          : <div className="card-b empty">No changes yet: the values above are QueueManager's.</div>}
      </div>
    </div>
  }
  // ---------- Queues card ----------
  function queueErr(q?: any, list?: any, i?: any) {
    if (!String(q.name || '').trim()) return 'Give it a name.'
    if (list.some((x, j) => j !== i && x.name.trim().toLowerCase() === q.name.trim().toLowerCase())) return 'Two queues have this name.'
    if (q.kind === 'inc') return null
    if (q.kind === 'eers') return String(q.keywords || '').split(',').some((k) => k.trim()) ? null : 'Add at least one keyword, comma-separated.'
    if (!TIME_RE.test(q.start || '') || !TIME_RE.test(q.end || '')) return 'Set the window, HH:MM to HH:MM.'
    if (q.start >= q.end) return 'The window must end after it starts (same day).'
    if (q.cutoff === '' || isNaN(Number(q.cutoff)) || Number(q.cutoff) < 0) return 'Cutoff: minutes, 0 or more.'
    if (minutes(q.end) - Number(q.cutoff) < minutes(q.start)) return 'The cutoff falls before the window opens.'
    return null
  }
  function checkSetting(s?: any, v?: any) {
    if (s.type === 'num') return v === '' || isNaN(Number(v)) || Number(v) < 0 ? 'Enter a number (0 or more).' : null
    if (s.type === 'time') return /^\d{2}:\d{2}$/.test(String(v)) ? null : 'Use HH:MM.'
    if (s.type === 'text') return String(v).trim() ? null : 'Add at least one keyword.'
    if (s.type === 'url') return !String(v).trim() || /^https:\/\/[^\s/]+\.[^\s/]+\/?$/i.test(String(v).trim()) ? null : 'Use the address only, starting with https:// (e.g. https://yourcompany.service-now.com).'
    return null
  }
  async function saveSettings() {
    const u = S.ui('p:team:settings')
    const v = view()
    if (SETTINGS.some((s) => checkSetting(s, s.key in u.draft ? u.draft[s.key] : v.settings[s.key]))) { S.set(u, { tried: true }); return }
    const values: any = {}
    for (const [k, raw] of Object.entries<any>(u.draft)) {
      const s = SETTINGS.find((x) => x.key === k)
      const val = s.type === 'num' ? Number(raw) : s.type === 'bool' ? raw === true || raw === 'true' : String(raw).trim()
      if (String(val) !== String(v.settings[k])) values[k] = val
    }
    if (!Object.keys(values).length) return
    if (await qm.send({ type: 'settingsSet', values })) { S.set(u, { draft: {}, tried: false }); S.dispatch({ type: 'toast', text: 'Settings saved. The team has been notified.' }) }
  }

  // Shift times in the sign-in come from the team settings.
  for (const sh of S.SHIFTS) {
    Object.defineProperty(sh, 'times', {
      configurable: true,
      get() {
        const s = qm.events ? view().settings : def
        if (sh.id === 'WEEKEND') return `Saturday–Sunday, ${s['early.start']}–${s['early.end']}`
        const k = sh.id === 'LATE' ? 'late' : 'early'
        return `${s[`${k}.start`]}–${s[`${k}.end`]}`
      },
    })
  }

  // ---------- Header: ServiceNow import health (replaces the simulated sync pill) ----------
  // Healthy while the last load is younger than the team's upload reminder, Due up to
  // twice that, then Stale. No load yet = No data.
  function importHealth(v: any = view(), now: any = Date.now()) {
    const lim = Number(v.settings.uploadReminder) * 60e3
    if (!v.latest) return { tone: 'warn', label: 'No data', age: null }
    const age = now - v.latest.at
    return age <= lim ? { tone: 'good', label: 'Healthy', age } : age <= 2 * lim ? { tone: 'warn', label: 'Due', age } : { tone: 'crit', label: 'Stale', age }
  }
  function importPill() {
    const v = view()
    const h = importHealth(v)
    const open = v.tickets.filter(isOpen)
    const p1 = open.filter((t) => t.p === 1).length
    const unassigned = open.filter((t) => !owner(t)).length
    const breached = open.filter((t) => health(t, v.settings).slaBreached).length
    const today = startOfDay(Date.now())
    const loadsToday = v.imports.filter((x) => x.at >= today && !v.undone.has(x.id))
    const pop = S.pop === 'snow'
    const dot = { good: 'live', warn: 'warn', crit: 'crit' }[h.tone]
    return <div className="pop-anchor" data-pop-anchor="snow" data-tour="snow">
      <button className="snow-pill" data-click="app.pop" data-v="snow" aria-expanded={pop} title={`ServiceNow export: ${V(h.label)}`}>
        <span className="snow-ic">{icon('upload', 15)}</span>
        <b>ServiceNow import</b>
        <span className="row tight muted snow-live"><span className={cls('dot', dot)} />{h.age == null ? 'No export yet' : `${h.label} · ${fmtAgo(h.age)} ago`}</span>
      </button>
      <button className="btn sm primary snow-import" data-click="queue.goImport">{icon('upload', 14)}Import data</button>
      {pop && <div className="popover popover-center" style={{ width: "min(480px, calc(100vw - 32px))" }}>
        <div className="card-h"><h3>Import health</h3><span className="spacer" /><span className={cls('pill', h.tone)}>{h.label}</span></div>
        <div className="card-b stack">
          {(v.latest ? [
            ['Source', 'ServiceNow incident export (CSV)'],
            ['Last load', `${S.fmtTime(v.latest.at)} by ${nameOf(v.latest.by)}`],
            ['File', v.latest.file || '—'],
            ['Data age', `${fmtAgo(h.age)} · fresh within ${v.settings.uploadReminder} min`],
            ['In the last load', `${v.latest.rows} tickets · ${v.latest.added} new · ${v.latest.updated} updated`],
            ['Loads today', loadsToday.length],
            ['Open tickets', `${open.length} · ${open.filter((t) => t.eers).length} EERS`],
            ['P1 open', p1],
            ['Waiting for someone on shift', unassigned],
            ['Past SLA', breached],
            ['Export time zone', v.settings.exportTz === 'local' ? "This computer's clock" : `UTC${Number(v.settings.exportTz) >= 0 ? '+' : ''}${v.settings.exportTz}`],
          ] : [['Source', 'ServiceNow incident export (CSV)'], ['Status', 'Nothing loaded yet']]).map(([k, val], _i) => <div key={_i} className="row" style={{ justifyContent: "space-between", gap: "16px", flexWrap: "nowrap" }}><span className="muted nowrap" style={{ flex: "none" }}>{k}</span><b className="num" style={{ textAlign: "right", minWidth: "0" }}>{val}</b></div>)}
          {h.tone !== 'good' && <div className="muted small">{v.latest ? 'The team loads a fresh export every ' + v.settings.uploadReminder + ' minutes; anyone can do it.' : 'Export the incident list from ServiceNow as CSV and load it.'}</div>}
          <label className={cls('qm-drop sm', imp().drag && 'on')} style={{ marginTop: "6px" }} data-dragover="queue.dragover" data-dragleave="queue.dragleave" data-drop="queue.popDrop">
            {icon('upload', 16)}
            <span><b>Drop the CSV here</b> or <u>choose the file</u></span>
            <Input type="file" accept=".csv,text/csv" className="sr-only" data-change="queue.popFile" />
          </label>
          <div className="row"><span className="spacer" /><button className="btn sm ghost" data-click="queue.goQueue">Open Team queue</button></div>
        </div>
      </div>}
    </div>
  }

  // ---------- Exports ----------
  S.queueErr = (q?: any, list?: any, i?: any) => queueErr(q, list, i)
  const settingLabel = (k?: any) => (SETTINGS.find((s) => s.key === k) || {}).label || k
  S.on({ 'queue.toQueues': () => { S.nav('team'); S.set(S.ui('p:team'), { tab: 'queues' }) } })
  S.queue = { waitingFor, restricted, canHandle, handlersLabel, queueOfTicket, handledByTag, ownerFits, settingLabel, eersKeywords, inQueueToday, givenToday, underLimit, targets, createdAt, queuedAt, queueHealth, slaPill, fmtHm, fmtWhen, soundOn, chime, SOUND_KEY, scheduledToday, waitingReason, snowHref, incLink, detailsBtn, parseCsv, readText, workingOn, strikeCount, canOverrideStrikes, dayOf, at, minutes, startOfDay, DEFAULT_QUEUES, cleanQueue, strikeCutoff, tagPill, eersPill, ownerCell, healthPills, importHealth, importPill, importAction, importModal, onShiftStack, handover, ticketTable, view, owner, onShift, loadToday, health, isOpen, plan, handOut, rebalancePlan, rebalancePreview, rebalance, TAGS, myTickets, teamQueue, ticketDrawer, settingsPanel, nameOf,
    _test: { parseCsv, normalise, parseWhen, eersMatch, fold, shiftWindow, rebalancePlan } }

  // Loading the export lives on Home; the ticket list on Queue Management → Team queue.
  function goImport() { S.pop = null; if (S.route.page !== 'home') S.nav('home'); S.set(imp(), { open: true }) }
  function goQueue() { S.pop = null; S.nav('home'); S.set(S.ui('p:home:tabs', { tab: 'queue' }), { tab: 'queue' }) }

  // ---------- Handlers ----------
  const page = () => S.ui('p:qm')
  S.on({
    'queue.qshow': (el?: any) => S.set(S.ui(el.dataset.u || 'p:qm:queue'), { show: el.value }),
    'queue.byAnalyst': (el?: any) => S.set(S.ui(el.dataset.u || 'p:qm:queue'), { byAnalyst: el.checked }),
    'queue.q': (el?: any) => S.set(S.ui(el.dataset.u || 'p:qm:queue'), { q: el.value }),
    'queue.open': (el?: any) => S.set(page(), { tsel: el.dataset.v, tnote: '', moveTo: '' }),
    'queue.close': () => S.set(page(), { tsel: null }),
    // The INC link opens ServiceNow in a new tab (the browser does that); this only logs when.
    // One log per person per assignment is enough for the ticket history.
    'queue.snOpen': (el?: any) => {
      const me = qm.me()
      const t = view().ticketMap.get(el.dataset.v)
      if (!me || !t || t.opens.some((o) => o.by === me.soeid && o.at >= (t.assignedAt || 0))) return
      qm.send({ type: 'ticketOpened', n: t.n })
    },
    'queue.noteText': (el?: any) => { const p = page(); const was = !!(p.tnote || '').trim(); p.tnote = el.value; if (was !== !!el.value.trim()) S.render() },
    'queue.note': async (el?: any) => { const p = page(); if (await qm.send({ type: 'ticketNote', n: el.dataset.v, text: (p.tnote || '').trim() })) S.set(p, { tnote: '' }) },
    'queue.tagSel': async (el?: any) => {
      const n = el.dataset.v
      const g = el.value
      if (g === 'Resolved' && S.liveResolve) { el.value = 'Assigned'; S.liveResolve.start(n); return }
      if (await qm.send({ type: 'ticketTag', n, tag: g })) S.dispatch({ type: 'toast', text: g === 'On Hold' ? `${n} is On Hold: in ServiceNow it moves to the user's regional 3-Strike queue` : `${n} tagged ${g}` })
      else S.render()
    },
    'queue.tag': async (el?: any) => { if (await qm.send({ type: 'ticketTag', n: el.dataset.v, tag: el.dataset.t })) S.dispatch({ type: 'toast', text: `${el.dataset.v} tagged ${el.dataset.t}` }) },
    'queue.moveTo': (el?: any) => S.set(page(), { moveTo: el.value }),
    'queue.move': async (el?: any) => {
      const p = page()
      if (p.moveTo && await qm.send({ type: 'ticketsAssigned', override: true, list: [{ n: el.dataset.v, to: p.moveTo, reason: `Moved by ${nameOf((qm.me() || {}).soeid)}` }] })) {
        S.dispatch({ type: 'toast', text: `${el.dataset.v} moved to ${nameOf(p.moveTo)}` }); S.set(p, { moveTo: '' })
      }
    },
    'queue.reassign': async (el?: any) => {
      const n = el.dataset.v
      const t = view().tickets.find((x) => x.n === n)
      if (!t || !el.value || el.value === owner(t)) return
      if (await qm.send({ type: 'ticketsAssigned', override: true, list: [{ n, to: el.value, reason: `Moved by ${nameOf((qm.me() || {}).soeid)}` }] })) S.dispatch({ type: 'toast', text: `${n} moved to ${nameOf(el.value)}` })
      else S.render()
    },
    'queue.file': (el?: any) => { readFile(el.files && el.files[0], el.dataset.v); el.value = '' },
    'queue.dragover': (el?: any, ev?: any) => { ev.preventDefault(); if (imp().drag !== (el.dataset.v || true)) S.set(imp(), { drag: el.dataset.v || true }) },
    'queue.dragleave': () => S.set(imp(), { drag: null }),
    'queue.drop': (el?: any, ev?: any) => { ev.preventDefault(); S.set(imp(), { drag: null }); readFile(ev.dataTransfer && ev.dataTransfer.files[0], el.dataset.v) },
    'queue.cancel': () => S.set(imp(), { slots: [newSlot(imp().slots[0].queue)] }),
    'queue.slotQueue': (el?: any) => { const sl = slotOf(el.dataset.v); if (!sl) return; sl.queue = el.value; sl.hint = ''; if (sl.file) readFile(sl.file, sl.key); else S.render() },
    'queue.slotAdd': () => { const u = imp(); const used = new Set(u.slots.map((x) => x.queue)); const next = loadable().find((q) => !used.has(q.id)); S.set(u, { slots: [...u.slots, newSlot(next ? next.id : 'inc')] }) },
    'queue.slotDel': (el?: any) => { const u = imp(); S.set(u, { slots: u.slots.filter((x) => x.key !== el.dataset.v) }) },
    'queue.slotClear': (el?: any) => { const sl = slotOf(el.dataset.v); if (sl) { Object.assign(sl, { file: null, preview: null, error: null, hint: '' }); S.render() } },
    'queue.confirm': () => confirmImport(),
    'queue.undo': async (el?: any) => { if (await qm.send({ type: 'importUndo', importId: el.dataset.v })) { S.set(imp(), { last: null }); S.dispatch({ type: 'toast', text: 'Load undone' }) } },
    'queue.handout': async () => { const p = await handOut(null); S.dispatch({ type: 'toast', text: p.list.length ? `Handed out ${p.list.length} tickets` : 'Nobody on shift before their cutoff' }) },
    'queue.set': (el?: any) => { const u = S.ui('p:team:settings'); u.draft = { ...u.draft, [el.dataset.k]: el.value }; S.render() },
    'queue.setReset': () => S.set(S.ui('p:team:settings'), { draft: {}, tried: false }),
    'queue.setSave': () => saveSettings(),
    'queue.goImport': () => goImport(),
    'queue.goQueue': () => goQueue(),
    'queue.impOpen': () => S.set(imp(), { open: true }),
    'queue.impClose': () => S.set(imp(), { open: false, last: null, busy: false, slots: [newSlot('inc')] }),
    // From the header popover: go Home and open the import first (navigating resets the
    // import state), then read the file so its preview shows next to "Load and hand out".
    'queue.popFile': (el?: any) => { const f = el.files && el.files[0]; el.value = ''; if (f) { goImport(); readFile(f) } },
    'queue.popDrop': (el?: any, ev?: any) => { ev.preventDefault(); const f = ev.dataTransfer && ev.dataTransfer.files[0]; S.set(imp(), { drag: null }); if (f) { goImport(); readFile(f) } },
  })
})()
