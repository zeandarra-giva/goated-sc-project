// Copilot answers. The browser sends the question, the grounding it built from the team's code
// library and resolutions (knowledge, matches), and the rules answer (offline).
//
// Prototype default (2026-12-08): Claude writes the answer from the same grounding, with the
// model the page picks (needs `ant auth login` or ANTHROPIC_API_KEY on this machine). Before
// production, start with COPILOT_MODE=rules: the lead decided Copilot runs without AI until Scope
// has a CSI ID (2026-12-03), so no ticket text leaves the machine. "Rules" in the picker does that
// per question. If the model can't be reached, the rules answer is used
// and labelled, so the page never breaks.
//
// Response: NDJSON lines. {type:'meta',mode,model,matches,note?} then {type:'text',text}… then {type:'done'}.
import Anthropic from '@anthropic-ai/sdk'

export const dynamic = 'force-dynamic'

const MODEL = process.env.COPILOT_MODEL || 'claude-opus-5-5'
// Prototype: AI is on unless the server is started with COPILOT_MODE=rules.
const LLM_ON = process.env.COPILOT_MODE !== 'rules'
// The models the Copilot page can pick. 'rules' never leaves this machine. Haiku has no
// server-side refusal fallback, so it's sent without one.
const MODELS = [
  { id: 'rules', label: 'Rules (no AI)' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
]
const NO_FALLBACK = new Set(['claude-haiku-5-5'])

// What the page may offer: whether AI is on here, and the models.
export async function GET() {
  return Response.json({ llm: LLM_ON, models: MODELS, default: LLM_ON ? MODEL : 'rules' })
}

type ChatMsg = { role: 'user' | 'assistant'; content: string }
type Match = { code: string; title: string; conf: string | null; similarN: number }

// Stable instructions first (cacheable), the day's knowledge after.
const SYSTEM = `You are Scope Copilot, an assistant for a service desk team (the Solution Center).
Analysts ask which resolution code fixes a ticket, how to apply it, or about the team's codes.

Rules:
- Answer only from the KNOWLEDGE BASE and RULES MATCHER you are given. Never invent a resolution code, runbook or step.
- Always write codes exactly as they appear (e.g. IAM-LOCK-01) so the app can link them.
- Lead with the best code and one line on why, then the key steps as a short numbered list. Mention a runner-up only if it's genuinely close.
- Say how sure you are (High / Medium / Low) and what would change your mind (one thing to check).
- If nothing fits, say so plainly and suggest logging a new code on the Knowledge Base page.
- You propose, you never act: the analyst resolves the ticket. Keep answers under 180 words. Plain text, no tables, no headings.
- When asked to write a shift handover, use only the SHIFT HANDOVER DATA: one line on the shift (busy or quiet, volumes), then the tickets the next team should pick up first as "- INC… · why" lines, then anything to watch. Keep every INC number exactly. Under 180 words.
- When asked to summarize a monthly report, use only the MONTHLY REPORT data given: lead with the 2-3 things that matter most, then what to watch next month. Under 200 words.`

export async function POST(req: Request) {
  const body = (await req.json()) as { messages: ChatMsg[]; knowledge?: string; offline?: string; matches?: Match[]; model?: string }
  const pick = String(body.model || '')
  const model = MODELS.some((m) => m.id === pick && m.id !== 'rules') ? pick : MODEL
  const history = (body.messages || []).filter((m) => m.content?.trim()).slice(-12)
  const q = history[history.length - 1]?.content || ''
  const matches = (body.matches || []).slice(0, 5)
  const offlineText = String(body.offline || "I couldn't match that to a resolution code.")
  const enc = new TextEncoder()
  const line = (o: unknown) => enc.encode(JSON.stringify(o) + '\n')

  const stream = new ReadableStream({
    async start(ctrl) {
      const offline = async (why?: string) => {
        ctrl.enqueue(line({ type: 'meta', mode: 'offline', model: 'Rules', note: why, matches }))
        for (const w of offlineText.split(/(?<=\s)/)) {
          ctrl.enqueue(line({ type: 'text', text: w }))
          await new Promise((r) => setTimeout(r, 12))
        }
      }
      try {
        if (pick === 'rules') await offline()
        else if (!LLM_ON) await offline(pick ? 'AI is off on this server (COPILOT_MODE=rules)' : undefined)
        else {
          let client: Anthropic
          try { client = new Anthropic() } catch { await offline('No Claude credentials on this machine'); ctrl.enqueue(line({ type: 'done' })); ctrl.close(); return }
          const s = client.beta.messages.stream({
            model,
            max_tokens: 2048,
            output_config: { effort: 'low' },
            ...(NO_FALLBACK.has(model) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
            system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
            messages: [
              ...history.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
              { role: 'user' as const, content: `${body.knowledge || ''}\nQUESTION: ${q}` },
            ],
          })
          let started = false
          try {
            for await (const ev of s) {
              if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
                if (!started) { started = true; ctrl.enqueue(line({ type: 'meta', mode: 'llm', model: MODELS.find((m) => m.id === model)?.label || model, matches })) }
                ctrl.enqueue(line({ type: 'text', text: ev.delta.text }))
              }
            }
            const final = await s.finalMessage()
            if (final.stop_reason === 'refusal' && !started) await offline('The model declined; showing the rules answer')
            else if (!started) await offline('The model returned no text')
          } catch (e) {
            if (started) ctrl.enqueue(line({ type: 'text', text: '\n\n(Connection to the model dropped.)' }))
            else {
              console.warn('[copilot] model call failed, using the rules answer:', e instanceof Error ? e.message : e)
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
