# NDR Rescue

When a delivery fails, this messages the customer in English, Hindi, Hinglish or Tamil, agrees a fix, and saves it in the courier system (TMS) once. The desk can watch every chat and take over.

Built for the Dellivery pilot in India AI Open, Round 2.

- **Live site:** https://ndr-rescue-neon.vercel.app
- **Try it as a customer:** [/try](https://ndr-rescue-neon.vercel.app/try), no login needed
- **Desk login:** user `desk`. The sign-in page fills in the test password for you
- **How it works:** [ARCHITECTURE.md](ARCHITECTURE.md), [discovery note](docs/discovery.md), [what the TMS really does](docs/tms-behaviour.md)

## Run it locally

Needs Node 22. No accounts or keys: it uses an in-process database and a fake TMS.

```bash
npm install
node scripts/local-tms.mjs          # terminal 1
TMS_URL=http://127.0.0.1:4010 TMS_API_KEY=local OPS_USER=desk OPS_PASSWORD=desk CRON_SECRET=dev EVAL_HOOKS=1 npm run dev   # terminal 2
curl -X POST localhost:3000/api/tick -H "Authorization: Bearer dev"   # reads failures and contacts customers
```

For real services, copy `.env.example` to `.env.local`, fill it in, and run `node --env-file=.env.local scripts/db-setup.mjs` once.

```bash
npm test             # write safety, rate limit, privacy, language rules
npm run typecheck
npm run eval         # 68 whole conversations against the fake TMS
```

## Grader endpoints

On when `EVAL_HOOKS=1`. Both answer only after the TMS write is finished.

```
POST /api/eval/conversations                 {"awb": "...", "tms_api_key": "..."}
POST /api/eval/conversations/{id}/messages   {"text": "kal shaam ko aa jao"}
```

## Feature status

| Feature | Status |
|---|---|
| New slot, address fix, prepaid switch, return, opt-out | Working |
| Four languages, and switching between them | Working. Hindi and Tamil wording still needs a fluent reader |
| No double booking after retries, lost replies or double clicks | Working, tested against a fake TMS that loses replies |
| 30 calls a minute limit, shared by all servers | Working |
| Desk: live list, takeover, booking, timeline | Working |
| Metrics and brand settings | Working |
| Reminder, then handover when a customer is silent | Working |
| AI reading of messages | Built, **not yet tested with a real model**. Until AI credit is active the rule-based reader answers |
| Real WhatsApp messages | Not built. `/try` stands in for it |

## Test results, 24 December 2026

A chat counts as correct only if the right thing, and nothing else, was written to the TMS.

| Set | AI | Correct |
|---|---|---|
| Client's sample chats | Off | 296 of 300 (98.7%) |
| Our own chats | Off | 66 of 68 (97.1%) |

Read these with care. The rules were improved while looking at failures from both sets, so new messages will score lower. The client's samples are not in this repo.

The "Simulated" chats on the desk are our own test messages with invented customers, played against the fake TMS.

## AI usage log

| Where | What was used |
|---|---|
| In the product | Claude Opus 5.6 labels customer messages. It gets masked text only, and never writes to a customer or to the TMS |
| Building it | Claude Code (Claude Opus 5.6) wrote most of the code, tests, screens and documents in this repo, from my instructions and decisions |
| Test chats | The 68 chats in `eval/unseen.json` were written with Claude Code |
| Checks | Automated tests, the evals above, and two live chats compared with the TMS record |
