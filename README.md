# NDR Rescue

When a delivery fails, this messages the customer in English, Hindi, Hinglish or Tamil, agrees a fix, and saves it in the courier system (TMS) once. The desk can watch every chat and take over.

Built for the Dellivery pilot in India AI Open, Round 2.

- **Live site:** https://ndr-rescue-neon.vercel.app
- **Try it as a customer:** [/try](https://ndr-rescue-neon.vercel.app/try), no login needed
- **Try to make it book twice:** [/try?drill=1](https://ndr-rescue-neon.vercel.app/try?drill=1)
- **Desk login:** user `desk`. The sign-in page fills in the test password for you
- **How it works:** [ARCHITECTURE.md](ARCHITECTURE.md), [discovery note](docs/discovery.md), [what the TMS really does](docs/tms-behaviour.md)

## See it in two minutes

1. Open [/try?drill=1](https://ndr-rescue-neon.vercel.app/try?drill=1) and start a chat. It creates a real failed delivery in the TMS sandbox.
2. Write `kal 2-4 pm aa jao`, or anything else, in any of the four languages. The timeline says who read the message, and when it was the AI, the masked words it was shown.
3. Say yes. The TMS saves the booking and **we throw its answer away**. The bot sends it again with the same key.
4. The page then counts the bookings in the TMS's own timeline. It should say 1.
5. Sign in to the [desk](https://ndr-rescue-neon.vercel.app/desk), find that chat, and take it over.

![The drill: sent twice, booked once](docs/drill.png)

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
| No double booking after retries, lost replies or double clicks | Working. Tested against a fake TMS that loses replies, and anyone can lose a real one on `/try` |
| 30 calls a minute limit, shared by all servers | Working |
| Desk: live list with search, takeover, booking, address correction, payment link, return, and a timeline with every bot reply | Working |
| Metrics and brand settings | Working |
| Reminder, then handover when a customer is silent | Working |
| Automated voice call after an unanswered reminder | Working in the browser on `/try`. It speaks, listens and books. **It does not ring real phones**: the pilot has no phone line, so live shipments go from the reminder to a person |
| Brand tone, allowed actions and languages | Working, tested. Formal tone covers the whole chat |
| AI reading of messages | Working, on free limits only. Groq first, then Gnani, then our own rules |
| Own model server (`LOCAL_LLM_URL`) | Built, tested only against a fake model server |
| Real WhatsApp messages | Not built. `/try` stands in for it |

## Test results

A chat counts as correct only if the right thing, and nothing else, was written to the TMS.

**New chats, scored before any fix was made for them.** This is the fair guide to how it does on messages it has not seen.

| Set | Rules only | With AI | Which AI |
|---|---|---|---|
| **Fifth blind set, 40 chats, 27 December** | **34 (85%)** | **37 (93%)** | Groq, then Gnani, as in the live app |
| First blind set, 40 chats | 24 (60%) | 38 (95%) | Gnani Evon |
| Second blind set, 30 chats | 15 (50%) | 28 (93%) | Gnani Evon |
| Third blind set, 30 chats | 15 (50%) | 24 (80%) | Gnani Evon |
| Fourth blind set, 30 chats | 13 (43%) | 26 (87%) | Groq gpt-oss-120b |
| Fourth blind set, 30 chats | 13 (43%) | 25 (83%) | Groq gpt-oss-20b |

The first four sets are from 24 December, and the bot changed between them. The fifth was written on 27 December without looking at the rules, committed before any fix, and scored once. Its three AI misses were "first thing" read as afternoon, "land at noon, come once it's dark" booked for the afternoon, and "only the pincode is wrong", where the bot asked for the street again. The first two were read back to the customer before saving, but the test customer said yes. All three are fixed and are now tests, so the set is no longer blind.

Looking for more messages like those, we found that "2-4 pm" was read as evening, because only the 4 pm was seen. That is fixed too.

One Groq miss saved a wrong slot: "any time after 5" was booked for the afternoon after the customer said yes to it. That bug was in our rules and is fixed. In the live app a model that hits its limit hands over to the next one; these runs used one model at a time.

Free limits seen on our account: 100 requests a day for each Groq model, and 100,000 tokens a day on Gnani. Clear messages never use them, because the rules answer those.

In the third set, two of the AI misses came from cut-off model answers and two from times or prices read as house numbers. Those are fixed, and the set now scores 30 of 30, but it is no longer blind. One answer in our key was also too strict and was corrected.

**Chats we have already learned from, rules only.** These catch things that break. They do not predict new messages.

| Set | Correct |
|---|---|
| Client's sample chats | 300 of 300 |
| Our own chats | 68 of 68 |
| The five blind sets above, after the fixes | 167 of 170 |
| Spoken chats, 40, said by seven computer voices and written down by speech to text | 37 of 40 |

The spoken set first scored 30 of 40. Part of the gain is a fairer address check, not only better code. For spoken addresses we check the pincode, the house number and that a landmark was kept, because speech comes back in either script. The three spoken misses were misheard words. Nothing wrong was saved: the bot asked again. Computer voices in a quiet room are easier than real callers.

The client's samples are not in this repo.

**25 December: a review.** A separate AI agent was told to act as a strict judge and find every fault. It found 42, among them "no, don't cancel it" returning a parcel. Its messages are now in `test/tricky.test.mjs`, and the scheduler faults are in `test/tick.test.mjs`. Both the review and the blind sets were written with an AI, so real Hindi and Tamil speakers may still find gaps.

The "Simulated" chats on the desk are our own test messages with invented customers, played against the fake TMS.

## Background checks

`POST /api/tick` looks for new failures, sends reminders and finishes late saves. Vercel's scheduler calls it every 15 minutes (`vercel.json`), and on the free plan a call can come up to 15 minutes late. We first used GitHub Actions, whose runs came hours apart. An open desk or a visitor on `/try` also starts a round when the last one is over 15 minutes old. The desk shows a red line when nothing has run for 20 minutes. For a pilot, a paid plan or any outside scheduler can call the same address every 5 minutes, with the header `Authorization: Bearer <CRON_SECRET>`.

## AI usage log

| Where | What was used |
|---|---|
| In the product | OpenAI's open gpt-oss models on Groq label customer messages, and Gnani's Evon does when Groq is out. They get masked text only, and never write to a customer or to the TMS |
| In the product | Gnani speaks the voice calls and writes down what the caller says |
| Building it | Claude Code (Claude Opus 5.6) wrote most of the code, tests, screens and documents in this repo, from my instructions and decisions |
| Test chats | All chats in `eval/*.json`, blind sets included, were written with Claude Code |
| Checks | Automated tests, the evals above, and two live chats compared with the TMS record |
