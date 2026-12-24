# Architecture

**One idea: the AI understands, the code decides.** The AI labels a message. It cannot write to the TMS, choose what is allowed, or write to a customer.

```mermaid
flowchart LR
  TMS[(TMS)] -->|poll every 15 min| T[tick]
  T --> DB[(Postgres)]
  C[Customer chat] --> A[agent.ts]
  G[Grader endpoints] --> A
  A --> P[privacy.ts<br/>find and mask details]
  P --> AI[ai.ts<br/>label the message]
  AI -.->|all models down| R[rules.ts]
  AI --> D[decide.ts<br/>the rulebook]
  R --> D
  D --> S[replies.ts<br/>fixed sentences]
  D -->|only after a yes| W[writes.ts<br/>save once]
  W --> TMS
  W --> DB
  V[Voice call<br/>call.ts + voice.ts] <-->|same agent, spoken| A
  O[Ops console] --> DB
  O -->|take over, book, return| W
```

## One message, step by step

1. `agent.ts` locks the conversation, so two messages cannot be handled at once.
2. `rules.ts` checks for STOP. This is a legal rule, so no AI is involved.
3. `privacy.ts` looks for an address or pincode. If it finds one, the AI is not called at all.
4. Otherwise names, phone numbers and places are masked, and `ai.ts` returns five labels: intent, language, date, slot, and whether a promise was asked for.
5. `decide.ts` turns the state plus the labels into the next step. It is a pure function: no network, no database, no AI.
6. The details are read back. Only a yes leads to a write.
7. `writes.ts` saves the outcome once. The customer hears "booked" only after the TMS says so.

## Three readers, in order

1. **Groq**, with an open model (gpt-oss-120b, then the smaller 20b). Limits are counted per model.
2. **Gnani's Evon**, on the same key as the voice calls.
3. **The rules.** On new wording they understand about half of messages. When they do not, they ask again and save nothing.

A model that is out of its free limit is skipped until the time it gives us, so customers do not wait. No model is asked when the rules already have a clear day and time. A date from a model is dropped unless the message really asks for a day. Setting `LOCAL_LLM_URL` replaces both with your own server, so messages stay in-house.

## The voice call

Silence leads to one reminder, then one call, then a person. The call is another way in and out of the same agent: speech to text, `handleCustomer`, text to speech. So the read-back, the yes and the save-once rules are the same. It says it is automated, never calls someone who said STOP, and does not count silence against the customer. A phone that rings for 45 seconds is a missed call.

It rings in the browser on `/try` only. For real phones, a telephony provider would replace the screen and `call.ts` would stay.

## Saving exactly once

A retry is only safe if the TMS can recognise it, and the TMS does not stop us from booking twice with two keys. So there are two guards:

- **Our database.** `tms_writes` is unique on parcel and group. Booking and return share the group `final`, so only one can exist, even with two servers or two clicks.
- **Their idempotency key.** It is built from the NDR id, the action and the content. Every retry sends the same key.

If the TMS stays silent, the row stays `pending`, the customer is told we are still confirming, and the tick finishes it with the same key.

## Rate limit

Vercel runs many copies of the app, so a counter in memory would be wrong. The last minute of calls is an array on the tenant row, updated in one atomic statement. We stop at 28 of 30. Background work stops at 14, so customers always go first.

## Data model

| Table | Purpose |
|---|---|
| `tenants` | One TMS key each, encrypted, with its call counter |
| `shipments` | The failed delivery and its latest TMS state |
| `conversations` | State, language, bot or human in control, outcome |
| `messages` | What was said |
| `tms_writes` | One row per outcome, with key and status |
| `events` | The timeline. Rows are only added |
| `opt_outs` | Hashed phone numbers |
| `brand_config` | Tone, allowed actions, languages |
| `ai_calls` | Tokens, cost and time. No message text |

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| Fixed sentences instead of AI-written replies | Cannot promise a discount, and can be reviewed | Less natural on unusual questions |
| Rules read addresses, not the AI | Addresses stay with us | An unusual address may take an extra question |
| No change after booking | No double courier runs | A person handles the change |
| Refreshing every few seconds instead of a live socket | Simple, works on free hosting | A few seconds of delay |
| Polling only the first and last page after the first full sync | 2 calls instead of 40 | Assumes new failures appear at one end of the list |
| GitHub Actions as the scheduler | Free | Runs can be late, so an open desk also starts one after 15 minutes |

## Known limits

- On a voice call, Gnani receives the caller's audio and every sentence we speak, and that includes the address when it is read back. Only the text sent to a model for labelling is masked.
- Masking free text is never perfect. A place name with no number and no word like "road" or "nagar" can reach the AI. When we ask for an address, the answer is never sent to the AI.
- Customer details are stored in Postgres in plain form, because the desk needs them. A production version needs field encryption and a deletion policy.
- There is one shared desk login. A real rollout needs a login per person.
- A Hindi sentence with an unlisted opt-out phrase depends on the AI to spot it.
