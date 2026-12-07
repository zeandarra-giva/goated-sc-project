# Demo script (about 10 minutes)

Before: `npm run dev`, open http://localhost:3000, profile menu → **Reset demo data**, sign in as **Paolo Reyes (Main Proci)**. Optional: set Claude credentials so Copilot uses the model (its header shows the model name; "Offline" means rules only).

1. **Home (1 min).** Today's queue: SLA health, the breached EERS ticket, who holds what. "Scope pulls ServiceNow's queue and hands tickets out fairly."
2. **A ticket arrives (2 min).** ServiceNow intake → **Incoming ticket**, then **Critical P1**. They land in *Waiting for approval* and the integration log shows ServiceNow's POST and the webhook into Scope, with the JSON. Point at **Goes to**: Scope already knows who gets it.
3. **Proci approves (1 min).** **Approve** one, then **Approve all**. The log shows Scope's PATCH back to ServiceNow (In Progress, assigned to…). Back on Home the rows flash in.
4. **Only the Proci approves (30 s).** Profile menu → switch to **Jonas Lim**: approval is locked, with the reason. Switch back.
5. **EERS (30 s).** **EERS ticket** → approve → it goes to Mika Garcia, the Proci Backup.
6. **Live feed (30 s).** Set **Live feed: every 8 s**. Tickets keep arriving and the header pill counts them. Turn it off.
7. **Resolve with a code (2 min).** My queue → open a ticket → **Resolve with code**. Suggested codes come from the Knowledge Base and similar resolved tickets. Resolve: the log shows the write-back with the close code.
8. **Knowledge Base (1 min).** Codes with uses in the last 30 days; open one: steps, runbook, tickets resolved with it. **Log a code** to show the team can grow it.
9. **Copilot (2 min).** Ask "Account locked after password change" and "Which code fits INC…" (use a number from My queue). The answer cites codes that link to the Knowledge Base, and "Grounded on" shows what it was given.
10. **Close.** The ServiceNow API is shaped like the real Table API, so going live means pointing at the instance, adding auth, and running the model through the approved gateway.

Terminal trick: create an incident from outside the app while the intake page is open:

```bash
curl -X POST http://localhost:3000/api/now/table/incident -H 'Content-Type: application/json' \
  -d '{"short_description":"Printer on 5F not printing","priority":"4","cmdb_ci":"Printer"}'
```
