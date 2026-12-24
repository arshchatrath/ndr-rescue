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
npm run eval -- eval/heldout3.json --ai --parallel 1   # with the AI, needs a key
npm run eval:voice   # speaks our chats, listens back and scores them, needs GNANI_API_KEY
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
| Automated voice call after an unanswered reminder | Working in the browser on `/try`. It speaks, listens and books. **It does not ring real phones**: the pilot has no phone line, so live shipments go from the reminder to a person |
| Brand tone, allowed actions and languages | Working, tested. Formal tone covers the whole chat |
| AI reading of messages | Claude is built in but **not yet tested**, because its credit is not active. Until then Gnani's model stands in, and the rules answer if that fails too |
| Own model server (`LOCAL_LLM_URL`) | Built, tested only against a stand-in server |
| Real WhatsApp messages | Not built. `/try` stands in for it |

## Test results, 24 December 2026

A chat counts as correct only if the right thing, and nothing else, was written to the TMS.

**New chats, scored before any fix was made for them.** This is the fair guide to how it does on messages it has not seen.

| Set | Rules only | With the stand-in AI |
|---|---|---|
| First blind set, 40 chats | 24 (60%) | 38 (95%) |
| Second blind set, 30 chats | 15 (50%) | 28 (93%) |
| Third blind set, 30 chats | 15 (50%) | 24 (80%) |

In the third set, two of the AI misses came from cut-off model answers and two from times or prices read as house numbers. Those are fixed, and the set now scores 30 of 30, but it is no longer blind. One answer in our key was also too strict and was corrected.

**Chats we have already learned from, rules only.** These catch things that break. They do not predict new messages.

| Set | Correct |
|---|---|
| Client's sample chats | 300 of 300 |
| Our own chats | 68 of 68 |
| Spoken chats, 40, said by seven computer voices and written down by speech to text | 37 of 40 |

The spoken set first scored 30 of 40. Part of the gain is a fairer address check, not only better code. For spoken addresses we check the pincode, the house number and that a landmark was kept, because speech comes back in either script. The three spoken misses were misheard words. Nothing wrong was saved: the bot asked again. Computer voices in a quiet room are easier than real callers.

The client's samples are not in this repo.

The "Simulated" chats on the desk are our own test messages with invented customers, played against the fake TMS.

## AI usage log

| Where | What was used |
|---|---|
| In the product | Claude Opus 5.6 labels customer messages. It gets masked text only, and never writes to a customer or to the TMS |
| In the product | Gnani speaks and writes down the voice calls, and its Evon model labels masked messages while Claude is unavailable |
| Building it | Claude Code (Claude Opus 5.6) wrote most of the code, tests, screens and documents in this repo, from my instructions and decisions |
| Test chats | All chats in `eval/*.json`, blind sets included, were written with Claude Code |
| Checks | Automated tests, the evals above, and two live chats compared with the TMS record |
