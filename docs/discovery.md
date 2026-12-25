# Discovery note: NDR rescue pilot for Dellivery

Based on the client brief and the kick-off call with Ritu (operations head), Karan (TMS engineer) and Fatima (NDR desk lead).

## The problem

About 18% of cash-on-delivery parcels fail on the first attempt. A 40-person desk calls customers from a spreadsheet and reaches about 35% of them, often after the courier has already marked the parcel for return. Each return costs the brand Rs 150 to 200 in freight, and brands are leaving over it.

## Users

| Who | What they need |
|---|---|
| Customer | A quick fix in their own language, without a phone call |
| Fatima's desk | To see every chat, and step in when the bot is stuck |
| Ritu | Rescue numbers and the cost per rescue |
| Karan's TMS team | No duplicate bookings, and no more than 30 calls a minute |
| Brands | Fewer returns, and no promises made in their name |

## Today, and with the pilot

Today: failure is recorded, exported to a spreadsheet, called by hand, noted, then typed into the TMS.
Pilot: failure is read from the TMS, the customer is messaged, a fix is agreed and read back, then saved in the TMS once. The desk handles only what the bot cannot.

## Success after 4 weeks

| Measure | Now | Target |
|---|---|---|
| Return rate on pilot brands | 31% | Below 24% |
| Re-attempt success rate | Not given, to be measured in week 1 | Above 70% |
| First contact after a failure | Often after the return is marked | Within 30 minutes |
| Median time to resolve | Not given | Under 2 hours |
| Cost per rescued parcel, AI and messages | None | Under Rs 10 |
| Double bookings | At least one last quarter | Zero |

The sandbox never reports a completed delivery. So the console measures "fix saved in the TMS", which is an early signal and not proof of a delivery.

## In scope

Five failure reasons, four languages, new slot, corrected address, switch to prepaid, return, opt-out, one reminder, human takeover, metrics, and settings per brand.

## Not in scope, and why

| Left out | Reason |
|---|---|
| Real WhatsApp | Needs business approval that a 5-day pilot cannot get. The chat page stands in for it |
| Calls to real phones | Needs a phone line. The voice agent itself works in the browser |
| The TMS webhook | Karan said it drops events, so polling is needed anyway |
| Changing a finished booking | The TMS accepts a second booking, which sends two couriers. A person handles it |
| Refunds and discounts | Nobody may promise them |

## What we found by testing the TMS

1. Fixing an address or switching to prepaid **does not book a visit**. The bot asks for a slot afterwards.
2. The TMS accepts a re-attempt **after a return is confirmed**. We block that ourselves.
3. The same idempotency key returns the first result, even if the content is different. A new key books again.
4. Failed calls also count towards the 30 per minute.

Details are in [tms-behaviour.md](tms-behaviour.md).

## Risks

| Risk | What we do |
|---|---|
| Wrong day booked | The full date is read back, and nothing is saved without a yes |
| Double booking | One database row per parcel, one key per write |
| Personal data in AI logs | Addresses are read by our own code. The AI gets masked text |
| A promise made by the bot or a person | The bot uses fixed sentences. Desk messages are checked too |
| AI is down or over budget | A rule-based reader takes over |
| Poor Tamil or Hindi wording | Sentences need a review by fluent speakers before launch |

## Questions still open for the client

1. Should we stay silent at night? That conflicts with "within 30 minutes".
2. Does STOP cover one brand or all of them? We assume all.
3. Who follows up if a payment link is not paid?
4. Is a parcel "rescued" when it is booked, or when it is delivered?
