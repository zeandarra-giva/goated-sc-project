// Shared types for Scope (Next.js demo).
// ServiceNow is simulated: /api/now/table/incident mimics the ServiceNow Table API, and every
// new incident is pushed to Scope's intake, where the Proci approves it into the queue.

export type Duty = 'Main Proci' | 'Proci Backup' | 'Analyst'
export type AccessRole = 'Lead' | 'Analyst'
export type Shift = 'Early' | 'Late'

export interface Person {
  id: string // demo ID, e.g. AS10001 (fictional)
  name: string
  accessRole: AccessRole
  duty: Duty // today's role
  shift: Shift
  inQueue: boolean // switched on to receive tickets today
}

// ServiceNow incident record, shaped like the Table API's result rows.
export interface SnowIncident {
  sys_id: string
  number: string
  short_description: string
  description: string
  priority: '1' | '2' | '3' | '4'
  state: '1' | '2' | '3' | '6' | '8' // New, In Progress, On Hold, Resolved, Canceled
  caller_id: string
  assignment_group: string
  category: string
  cmdb_ci: string
  assigned_to: string
  close_code: string
  close_notes: string
  sys_created_on: string
  sys_updated_on: string
}

export type IntakeStatus = 'pending' | 'approved' | 'rejected'
export interface IntakeItem {
  number: string
  sys_id: string
  receivedAt: number
  status: IntakeStatus
  eers: boolean
  decidedBy?: string
  decidedAt?: number
  note?: string
}

export type Tag = 'Assigned' | 'On Hold' | 'Transferred' | 'Resolved'
export type Prio = 'P1' | 'P2' | 'P3' | 'P4'

export interface TicketEvent { at: number; by: string; what: string }
export interface Resolution { code: string; by: string; at: number; note: string }

export interface Ticket {
  n: string
  sys_id: string
  short: string
  app: string
  priority: Prio
  eers: boolean
  createdAt: number // in ServiceNow
  ingestedAt: number // approved into Scope's queue
  approvedBy: string
  assignee: string | null
  reason: string // why it went to this person
  tag: Tag
  res?: Resolution
  history: TicketEvent[]
}

export interface CodeLog { at: number; by: string; what: string }
export interface ResCode {
  code: string
  cause: string
  sub: string
  title: string
  steps: string
  runbook: string
  archived: boolean
  by: string
  at: number
  log: CodeLog[]
}

export interface ApiLogEntry {
  id: number
  at: number
  dir: 'in' | 'out' // in = ServiceNow → Scope, out = Scope → ServiceNow
  method: string
  path: string
  status: number
  summary: string
  body?: unknown
}

export interface Settings {
  incSlaHours: number
  eersSlaHours: number
  critSlaHours: number
  mainProciGetsTickets: boolean
}

export interface ScopeState {
  now: number
  roster: Person[]
  tickets: Ticket[]
  intake: IntakeItem[]
  incidents: SnowIncident[]
  codes: ResCode[]
  apiLog: ApiLogEntry[]
  settings: Settings
}

export interface SlaInfo { status: 'On track' | 'At risk' | 'Breached'; dueAt: number; leftMs: number; target: 'P1' | 'EERS' | 'INC' }
