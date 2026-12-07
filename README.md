# Scope: Solution Center Hub (Next.js prototype)

A clickable prototype of the **official Scope** app, ported from the Scope Lite prototype into Next.js. It runs on sample data and uses a **simulated ServiceNow API**: incidents come in from ServiceNow, the **Proci approves them into the queue**, Scope hands them out by fair share, and analysts resolve them with a code from the **Knowledge Base**. **Copilot** suggests the code through an LLM grounded on those codes.

Everything is fictional: names, IDs, incidents and apps. ServiceNow is mocked inside the app.

## Run it

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev        # http://localhost:3000
```

For Copilot to use a real model, give this machine Claude credentials: run `ant auth login` once, or copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`. Without them, Copilot still works: it answers offline from the rules and says so in its header.

Sign in by picking a person. **Paolo Reyes** is today's Main Proci and can approve intake. **Jonas Lim** is an analyst and can't. Switch people from the profile menu at the bottom of the sidebar, which also has **Reset demo data**.

## What's in it

| Page | What it shows |
|---|---|
| **Home** | Today's queue, SLA health (P1 30 min, EERS 1 h, INC 4 h), who holds what, **Rebalance** |
| **ServiceNow intake** | Incidents waiting for the Proci: approve, reject or approve all. The ServiceNow simulator (incoming ticket, P1, EERS, burst, live feed, a create-through-the-API form) and the integration log with every call's JSON |
| **My queue** | The signed-in analyst's tickets. Tag, move, **resolve with a code** (suggested codes first) |
| **Ticket Explorer** | Every ticket and its history: received, approved, assigned and why, resolved |
| **Team Management** | Today's roles (Main Proci, Proci Backup) and who is in the queue |
| **Knowledge Base** | The resolution code library: log, edit, archive and restore codes, with uses and tickets |
| **Copilot** | Chat: "which code fixes this?" Streams from Claude, grounded on the codes and the team's resolved tickets; codes in answers link to the Knowledge Base |

## The simulated ServiceNow API

It's shaped like the ServiceNow Table API, so swapping in the real instance later changes the URL and auth, not the flow.

```bash
# Create an incident (ServiceNow then pushes it to Scope's intake)
curl -X POST http://localhost:3000/api/now/table/incident \
  -H 'Content-Type: application/json' \
  -d '{"short_description":"VPN keeps dropping","priority":"3","cmdb_ci":"GlobalConnect VPN"}'

# Read incidents (state 1 New, 2 In Progress, 3 On Hold, 6 Resolved)
curl 'http://localhost:3000/api/now/table/incident?state=2&sysparm_limit=5'
curl http://localhost:3000/api/now/table/incident/INC004821572
```

How a ticket flows:

1. **ServiceNow → Scope:** a new incident is pushed to intake (in production a ServiceNow business rule or outbound REST message). Scope tags EERS from keywords.
2. **Proci approves:** only today's Main Proci, the Proci Backup or a lead can approve. The table shows who each ticket will go to.
3. **Fair share:** EERS goes to the Proci Backup. Everything else goes to whoever in the queue holds the fewest open tickets. Each assignment records why.
4. **Write-back:** approval PATCHes ServiceNow to *In Progress* with the assignee. Resolving with a code PATCHes it to *Resolved* with the close code. Each call shows in the integration log.

## Project structure

```
app/                 pages (one folder each) and API routes
  api/now/table/incident   mock ServiceNow Table API
  api/actions              Scope actions (approve, tag, resolve, rebalance, codes…)
  api/state                everything the UI shows (the browser polls it every 2 s)
  api/copilot              Copilot: retrieval + Claude, streamed as NDJSON
components/          shell, ticket drawer, queue table, UI pieces
lib/store.ts         in-memory demo store: ServiceNow mock + Scope state + seed data
lib/rules.ts         SLA, fair share, the code matcher that grounds Copilot
lib/catalog.ts       sample root causes, codes, issue templates, roster
styles/              Scope's design system (from Scope Lite) + app.css
```

State lives in memory on the server: a restart or **Reset demo data** rebuilds the seed. This prototype runs locally (`npm run dev` / `npm start`), not on serverless hosting, because the store is one process's memory.

## Not in this prototype yet

Handover, schedule and rota, 3-Strike, reports and analytics, real SSO, the real ServiceNow instance and the firm's AI gateway (company laptop: compliance). These stay in Scope Lite for now.
