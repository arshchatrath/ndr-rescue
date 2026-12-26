# Architecture

**One idea: the AI labels, the code decides.** Clear messages are read by our own rules, and the AI is asked about the rest. It cannot write to the TMS, choose what is allowed, or write to a customer.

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
3. `privacy.ts` looks for an address or pincode. If it finds one, the AI is not called at all. A new pincode brings its own city, and a region we cannot name goes to a person.
4. If the rules see one clear day and time, and no "not" or word for yesterday, they answer. Otherwise names, phone numbers and places are masked, and `ai.ts` returns five labels: intent, language, date, slot, and whether a promise was asked for.
5. `decide.ts` turns the state plus the labels into the next step. It is a pure function: no network, no database, no AI.
6. The details are read back. Only a yes leads to a write. For a return, an unclear yes is asked again, because a return cannot be undone.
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
- **Their idempotency key.** It is built from the NDR id, the action and the content. Every retry sends the same key. If a customer corrects a saved address, the correction gets a number in its key, or the TMS would replay the old answer.

**Anyone can test this.** On `/try`, "Lose the answer" sets a flag on that chat. `tms.ts` then throws away the first good answer to a write, so the normal retry runs with the same key. Afterwards `writes.ts` reads the shipment back and counts the bookings in the TMS's own timeline. The flag is ignored on live parcels, and a test checks that.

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
| `events` | The timeline, including who read each message and as what. Rows are only added. The masked words the AI was shown are kept only for `/try` chats |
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
| After the first full sync, reading inwards from both ends of the list until a page has nothing new | 2 calls on a quiet round instead of 40 | Assumes new failures appear at an end. If a round runs out of time, the next one walks every page |
| Vercel's scheduler on the free plan | Nothing extra to run, and a lock keeps two rounds from overlapping | Every 15 minutes at best, and up to 15 minutes late. An open desk or a visitor also starts a round, and the desk warns when nothing ran for 20. A pilot needs a 5-minute schedule |

## Known limits

- On a voice call, Gnani receives the caller's audio and every sentence we speak, and that includes the address when it is read back. Only the text sent to a model for labelling is masked.
- Anyone with the public test login can change brand settings. The grader's chats ignore those settings.
- STOP covers all brands on live parcels with that phone. The TMS is told for the parcel where it was said.
- Masking free text is never perfect. A place name with no number and no word like "road" or "nagar", or an uncommon way to give a name, can reach the AI. When we ask for an address, the answer is never sent to the AI.
- Customer details are stored in Postgres in plain form, because the desk needs them. A production version needs field encryption and a deletion policy.
- There is one shared desk login. A real rollout needs a login per person.
- A Hindi sentence with an unlisted opt-out phrase depends on the AI to spot it.
