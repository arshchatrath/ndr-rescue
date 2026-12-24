# How the TMS sandbox really behaves

Tested on 24 December 2026 with our own keys. The sandbox documentation does not mention most of this.

| We tried | What happened | What we do about it |
|---|---|---|
| Same key, same booking | Same answer, one booking | Every retry reuses its key |
| Same key, different slot | Success, but with the **old** slot | The key includes the content of the write |
| New key, second booking | Accepted, two bookings on the timeline | One row per parcel in our database |
| Booking after a confirmed return | Accepted | Booking and return share that one row |
| Address or prepaid update | Saved, but no visit is booked | The bot asks for a slot next |
| Any write after opt-out | 409 `OPTED_OUT` | We stop on our side first |
| Sunday | 422 `SUNDAY` | We offer the next working day before writing |
| Pincode we do not serve | 422 `NOT_SERVICEABLE` | We check the pincode endpoint first |
| 5-digit pincode | `valid: false` | We catch it without a call |
| More than 30 calls | 429 with `Retry-After`, up to 53 seconds seen | One shared counter for all servers, and we stop at 28 |
| 404 and 500 answers | They count towards the limit | We count every call |
| Test shipments | All share one phone number | On test chats, STOP applies to the shipment. On live ones it applies to the phone |
