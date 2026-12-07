// Copilot: answers "which resolution code fixes this?" with a real LLM, grounded on the
// Knowledge Base codes and the team's past resolutions (retrieved by the same rules
// matcher Scope Lite uses). Prototype only:
//  - With Claude credentials on this machine (ANTHROPIC_API_KEY or `ant auth login`), it
//    streams from the Claude API.
//  - Without them, or if the call fails, it streams an answer built from the rules match,
//    labelled "offline" in the UI, so the demo never breaks.
// Set COPILOT_MODE=offline to force the offline answer.
//
// Response: NDJSON lines. {type:'meta',mode,model,matches} then {type:'text',text}… then {type:'done'}.
import Anthropic from '@anthropic-ai/sdk'
import { db } from '@/lib/store'
import { catLabel } from '@/lib/catalog'
import { INC_RE, rankCodes, uses30, usesAll, type Match } from '@/lib/rules'
import type { ScopeState, Ticket } from '@/lib/types'

export const dynamic = 'force-dynamic'

const MODEL = process.env.COPILOT_MODEL || 'claude-opus-5-5'

type ChatMsg = { role: 'user' | 'assistant'; content: string }

// Stable instructions first (cacheable), the day's knowledge after.
const SYSTEM = `You are Scope Copilot, an assistant for a service desk team (the Solution Center).
Analysts ask which resolution code fixes a ticket, how to apply it, or about the team's codes.

Rules:
- Answer only from the KNOWLEDGE BASE and TEAM HISTORY you are given. Never invent a resolution code, runbook or step.
- Always write codes exactly as they appear (e.g. IAM-LOCK-01) so the app can link them.
- Lead with the best code and one line on why, then the key steps as a short numbered list. Mention a runner-up only if it's genuinely close.
- Say how sure you are (High / Medium / Low) and what would change your mind (one thing to check).
- If nothing fits, say so plainly and suggest logging a new code on the Knowledge Base page.
- You propose, you never act: the analyst resolves the ticket. Keep answers under 180 words. Plain text, no tables, no headings.`

function knowledge(s: ScopeState, question: string) {
  const now = Date.now()
  const active = s.codes.filter((c) => !c.archived)
  const inc = (question.toUpperCase().match(INC_RE) || [])[0]
  const ticket = inc ? s.tickets.find((t) => t.n === inc) || null : null
  const r = rankCodes(ticket ? `${ticket.short} ${question.replace(INC_RE, ' ')}` : question, s.codes, s.tickets, ticket?.n)
  const kb = active.map((c) => `${c.code} | ${catLabel(c.cause, c.sub)} | ${c.title} | runbook ${c.runbook || '-'} | used ${uses30(c.code, s.tickets, now)}x in 30 days, ${usesAll(c.code, s.tickets)}x total\n  steps: ${c.steps.replace(/\n/g, ' ')}`).join('\n')
  const matches = r.results.map((m) => `${m.code.code} (rules score ${m.score.toFixed(2)}, ${m.conf}; words matched: ${m.hits.join(', ') || 'none'}; ${m.similarN} similar resolved tickets used it: ${m.similar.map((t) => `${t.n} "${t.short}"`).join('; ') || 'none'})`).join('\n')
  const tk = ticket ? `TICKET ASKED ABOUT: ${ticket.n} | ${ticket.priority}${ticket.eers ? ' EERS' : ''} | "${ticket.short}" | CI ${ticket.app} | status ${ticket.tag}${ticket.res ? ` | already resolved with ${ticket.res.code}` : ''}` : inc ? `TICKET ASKED ABOUT: ${inc} is not in Scope's queue.` : ''
  const text = `KNOWLEDGE BASE (active resolution codes):\n${kb}\n\nTEAM HISTORY (rules matcher, best first):\n${matches || 'No code matched the question\'s words or similar resolved tickets.'}\n${tk ? `\n${tk}\n` : ''}`
  return { text, results: r.results, ticket }
}

function offlineAnswer(q: string, results: Match[], ticket: Ticket | null) {
  if (/^(hi|hello|hey|help)\b/i.test(q.trim())) return 'Hi! Describe the symptom, paste an INC number or name a code, and I\'ll find the resolution code that fits, from the Knowledge Base and the tickets the team has resolved.'
  if (ticket?.res) return `${ticket.n} was already resolved with ${ticket.res.code}. Open it in the Knowledge Base for the steps.`
  if (!results.length) return 'I couldn\'t match that to a resolution code. Try the words a user would put in the ticket (for example "VPN keeps disconnecting"), paste the INC number, or log a new code on the Knowledge Base page once the fix is known.'
  const [b, ...rest] = results
  const steps = b.code.steps.split('\n').slice(0, 4).join('\n')
  return `${ticket ? `For ${ticket.n} ("${ticket.short}"), the` : 'The'} best fit is ${b.code.code}: ${b.code.title}.\n\nWhy: matched ${b.hits.join(', ') || 'the category'}${b.similarN ? `, and ${b.similarN} similar ticket${b.similarN === 1 ? ' was' : 's were'} resolved with it` : ''}. Confidence: ${b.conf}.\n\n${steps}\n${rest.length ? `\nAlso close: ${rest.map((m) => m.code.code).join(', ')}.` : ''}\nCheck first: confirm the symptom with the user before applying the fix.`
}

export async function POST(req: Request) {
  const { messages } = (await req.json()) as { messages: ChatMsg[] }
  const history = (messages || []).filter((m) => m.content?.trim()).slice(-12)
  const q = history[history.length - 1]?.content || ''
  const k = knowledge(db(), q)
  const enc = new TextEncoder()
  const line = (o: unknown) => enc.encode(JSON.stringify(o) + '\n')
  const matches = k.results.map((m) => ({ code: m.code.code, title: m.code.title, conf: m.conf, similarN: m.similarN }))

  const stream = new ReadableStream({
    async start(ctrl) {
      const offline = async (why: string) => {
        ctrl.enqueue(line({ type: 'meta', mode: 'offline', model: 'Rules (offline)', note: why, matches }))
        for (const w of offlineAnswer(q, k.results, k.ticket).split(/(?<=\s)/)) {
          ctrl.enqueue(line({ type: 'text', text: w }))
          await new Promise((r) => setTimeout(r, 18))
        }
      }
      try {
        if (process.env.COPILOT_MODE === 'offline') await offline('COPILOT_MODE=offline')
        else {
          let client: Anthropic
          try { client = new Anthropic() } catch { await offline('No Claude credentials on this machine'); ctrl.enqueue(line({ type: 'done' })); ctrl.close(); return }
          const s = client.beta.messages.stream({
            model: MODEL,
            max_tokens: 2048,
            output_config: { effort: 'low' },
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
            messages: [
              ...history.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
              { role: 'user' as const, content: `${k.text}\nQUESTION: ${q}` },
            ],
          })
          let started = false
          try {
            for await (const ev of s) {
              if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
                if (!started) { started = true; ctrl.enqueue(line({ type: 'meta', mode: 'llm', model: MODEL, matches })) }
                ctrl.enqueue(line({ type: 'text', text: ev.delta.text }))
              }
            }
            const final = await s.finalMessage()
            if (final.stop_reason === 'refusal' && !started) await offline('The model declined; showing the rules answer')
            else if (!started) await offline('The model returned no text')
          } catch (e) {
            if (started) ctrl.enqueue(line({ type: 'text', text: '\n\n(Connection to the model dropped.)' }))
            else {
              console.warn('[copilot] model call failed, using the offline answer:', e instanceof Error ? e.message : e)
              const msg = e instanceof Error ? e.message : ''
              await offline(e instanceof Anthropic.AuthenticationError || /api ?key|auth|credential/i.test(msg) ? 'No Claude credentials on this machine' : e instanceof Anthropic.APIConnectionError ? 'Can\'t reach the Claude API' : `Model call failed (${e instanceof Anthropic.APIError ? e.status : 'error'})`)
            }
          }
        }
      } catch {
        await offline('Copilot error')
      }
      ctrl.enqueue(line({ type: 'done' }))
      ctrl.close()
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } })
}
