# Scope: Solution Center Hub (Next.js)

Scope is the Solution Center's operations hub: queue management on the team's real ServiceNow exports, fair hand-out, 3-Strike, the Proci rota and shift schedule, handovers, end-of-day and monthly reports, the resolution code Knowledge Base and Copilot.

This is the Next.js and React build of [Scope Lite](https://github.com/zeandarra-giva/scope-lite). It has the same pages, rules and data, ported from Scope Lite's plain-JavaScript modules into TSX that renders with React. Scope Lite's PowerShell server is replaced by Next.js API routes over the same files.

## Run it

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev                                    # http://localhost:3000
```

Sign in by picking your name from the roster. **Change workspace** on the sign-in card opens the workspace cards; Scope opens in Solution Center unless this browser picked another. Your role and shift for today come from Team Management (the Proci rota and Schedule & coverage). Its **Team Roster** tab also shows attendance: sign-in time against the shift start, today's changes, and days signed in out of days scheduled over the last 30 days. A **Lead** gets the Manager view.

## Team data

Everything lives in `data/`, next to `package.json`, and is committed with the code so every device gets the same team and log. This repo is public, so the roster and log are public too. Set `SCOPE_DATA_DIR` to keep the data somewhere else.

| File | What it is |
|---|---|
| `data/roster.json` | The team: `[{ "soeid", "name", "accessRole": "Lead" \| "Analyst", "title"?, "active" }]`. `title` (e.g. "Manager") is shown instead of the access role; a Manager has Lead access. `roster.example.json` shows the format |
| `data/ops.jsonl` | The shared operations log: one event per line (imports, assignments, tags, rota, leave, handovers, codes…). Browsers fold it into what you see. Back it up by copying it |
| `data/suggestions.jsonl` | The Suggestions board (hidden for now) |

The ops log is never repaired silently. If a line is broken or out of order, Scope stops saving and the API says which line to fix.

## API routes

| Route | Does |
|---|---|
| `GET /api/roster` | The roster |
| `GET /api/ops`, `POST /api/ops` | Read the whole log, or append one event. The server checks the event type, that the sender is active on the roster, and which events only a Lead may send. It numbers each event and stamps its time. A resent event (same `eid`) is written once |
| `GET/POST /api/events` | Suggestions board events |
| `POST /api/copilot` | Copilot answers, streamed as NDJSON |
| `GET /api/health` | `{"ok":true}` |

## Copilot

Copilot answers "which resolution code fixes it?" from the code library and the tickets the team resolved with each code. Codes in an answer open in the Knowledge Base.

In this prototype Copilot uses **Claude**: a model picker in the composer offers Claude Opus 5.5 (the default), Claude Sonnet 5.5, Claude Haiku 5.5, or Rules (no AI). Claude needs credentials on the machine that runs the server: `ant auth login` (or set `ANTHROPIC_API_KEY`). Without them, or if the model can't be reached, the rules answer is shown and labelled. `COPILOT_MODEL` changes the default model. **Before production, start the server with `COPILOT_MODE=rules`**: the lead decided Copilot runs without AI until Scope has a CSI ID, so no ticket text leaves the machine.

**Summarize this month** on the Monthly report (or the starter on the Copilot page) summarizes that month from the report's own KPIs and insights. Quick chips cover common symptoms (each maps to a standard code), and three sample conversations in History show how Copilot helps resolve a ticket with the code and runbook cited. **History** on the left keeps each person's conversations in their browser (the last 50): open one to carry on, or delete it. It collapses to a slim rail.

## Dev button (prototype only)

The **Dev** button at the bottom right opens the prototype controls (Shift + Alt + D). They write to the team's ops log like a real export would: use them on test data.

- **Live feed:** switch on automatic intake (a pull every 10, 20 or 45 s) or **Pull now**. A pull takes the current ServiceNow queue through Scope's own intake and hands new tickets out; the first pull into an empty queue brings a full morning queue. Simulated tickets say "(simulated)".
- **Queue:** **Clear queue** starts over (no tickets, feed off, handover draft reset). Empty, Calm, Busy or Critical loads a queue in that state. **Empty queue at sign-in** (on by default) makes every sign-in start with no tickets. **Seed end of day** fills End of day, My queue and the handover.
- **Handover:** simulate Budapest's handover to us, or send ours now.
- Onboarding tour.

The header shows the **ServiceNow live feed** health: Live, Paused, Stale, Failing or Not pulled yet, the last and next pull. Click it for recent pulls (result, size, time taken), the switch and Pull now; **Load an export** stays there as a fallback.

The **Monthly report** always has data: besides the team's own tickets it reads a seeded 90-day sample history for the people on the roster (`report-seed.tsx`). It is computed in the browser, never written to the log or shown in the queue, and a day with real tickets shows only those.

## Automatic shift handover

The Handover page is one card with two tabs:

- **Handovers:** every handover received and given. Budapest's handover arrives at the start of our Early shift with the tickets they left us and their report. After the call, **Verify & take tickets** marks it verified and puts its tickets in our queue: tickets we don't have yet are added the way an export would add them, then handed out.
- **To hand over to Budapest:** our shift's unfinished tickets (open, still Assigned), with a suggested report (shown as an AI suggestion; **Rewrite with AI** has Copilot's model rewrite it) written from today's queue (volumes, P1/P2, SLO breaches, tickets to pick up first with their last note). Untick a ticket or edit the report. Scope sends it when the Late shift ends, or use **Send now**. **Mark verified** records the call.

Budapest isn't on Scope yet, so its side is simulated from the Dev panel.

## Project structure

```
app/
  [[...page]]/page.tsx   every Scope page (/, /qm, /handover, /explorer, /reports, /team, /kb, /copilot, /settings)
  api/                   roster, ops, events, copilot, health
components/ScopeRoot.tsx the React root: draws S.App() and re-renders when Scope's state changes
lib/scope/
  core.tsx               the runtime: S, delegated events (data-click…), S.ui state, overlays, form controls
  index.ts               loads every module in order
  app.tsx                shell: sign-in, sidebar, header, notifications, Dev panel
  pages/ components/     pages and shared UI (ported)
  qm, queue, rota, schedule, strike, handover, eod, report-*…   the real-data features (ported)
  llm-copilot.tsx        the Copilot chat page
  live-feed.tsx          the simulated live ServiceNow feed (Dev panel)
  auto-handover.tsx      the automatic shift handover with Budapest (Handover page)
  dev-states.tsx         Dev panel: queue states, Clear queue, empty queue at sign-in, end-of-day seed
  report-seed.tsx        the Monthly report's seeded sample history
lib/server/data.ts       the files in data/ and the ops log's rules
styles/                  Scope Lite's design system (base, lite, defined) + app.css
tools/port-from-lite/    re-ports Scope Lite modules into lib/scope
```

### How the code is written

Each module in `lib/scope` adds its pieces to the shared `S` object, as in Scope Lite. Pages and components are plain functions that return JSX. Interactions name a handler in markup (`data-click="home.rebalance"`) that the module registers with `S.on`, and values travel in `data-*` attributes. `S.dispatch`, `S.set` and `S.render` schedule one React render per frame. See Scope Lite's `docs/CONVENTIONS.md` for the full pattern.

### Bringing in new Scope Lite work

```bash
tools/port-from-lite/port.sh ../scope-lite
npx tsc --noEmit
```

This regenerates the ported modules in `lib/scope` and re-applies the hand edits in `patch.py`. Files written by hand (`core.tsx`, `index.ts`, `llm-copilot.tsx`, `live-feed.tsx`, `auto-handover.tsx`, `dev-states.tsx`, `report-seed.tsx`) aren't touched. Keep edits to ported modules in `patch.py`, or they're lost on the next port.
