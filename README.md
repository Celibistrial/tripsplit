# TripSplit

**Plan the route. Split the bill. Stay friends.**

TripSplit is a collaborative group-trip planner: multi-stop routes with a travel mode for every leg, shared expenses that respect who was actually on the trip when, and an end-of-trip report that settles everyone up in the fewest possible payments.

- **Live app:** https://tripsplit-1402x.web.app
- **Try it in one tap:** open the app → **Try the demo trip**. You land in the problem statement's Rajasthan scenario (Delhi → Jaipur → Ajmer → Pushkar → Udaipur) on Day 5, with a late joiner (Neha, Day 4), an early leaver (Karan, Day 5), fixed costs, exact/shares splits and a live settlement. Open a second browser (or incognito window) with the invite link to see real-time sync between two people.

Built solo for **PromptWars × CodersOfIITP** (GDG IIT Patna).

---

## Screenshots

| Overview | Route + map | End-of-trip report |
|---|---|---|
| ![Overview](docs/screenshots/overview.png) | ![Route](docs/screenshots/route.png) | ![Report](docs/screenshots/report.png) |

| Mobile overview | Quick expense entry | Joining mid-trip |
|---|---|---|
| ![Mobile](docs/screenshots/mobile-overview.png) | ![Expense form](docs/screenshots/mobile-expense.png) | ![Join](docs/screenshots/mobile-join.png) |

---

## Features

### Core requirements

| Requirement | How TripSplit does it |
|---|---|
| **Trips** with name, origin, destination, dates, base currency | "Start a trip" form. 11 base currencies. |
| **Invite** by link or code | 6-character join code, shareable link, QR code, WhatsApp / native share. |
| **Join any time**, join time recorded | Joining records the exact join time and shows it to the person before they confirm. |
| **Mark people as left** from a given point | Admins set a "left at" date-time. Later expenses don't include them. |
| **Roles**: Trip Admin and Member | Admins manage people, join/leave times, trip settings, closing the trip. Enforced in Firestore security rules, not just the UI. |
| **Shared, synced data** | Real-time via Firestore listeners. Every change shows up for everyone instantly (bonus requirement). |
| **Multi-stop routes** | Origin, destination and any number of stops. Add, edit, delete, **drag to reorder** (or use arrow buttons), and **insert a stop between any two stops**. |
| **Travel mode per journey** | Car/cab, bus, train, flight, bike/two-wheeler, walking, set per leg. Each leg can use a different mode. |
| **Stop details** | Arrival/departure date-time, duration of stay, notes. |
| **Expenses** | Title, amount, category (stay, food, transport, activities, shopping, other), date-time, who paid, who it's split among. |
| **Split types** | **Equal** and **Exact**, plus **Shares** and **Percent** as extras. |
| **Late-joiner / early-leaver rule** | By default an expense only includes people on the trip at its date-time. Admins can still include someone on purpose, which shows as an *Admin override* badge. |
| **Fixed / pre-booked costs** | Mark any expense as fixed (hotel, rentals, tickets) and pick exactly who must pay. Filterable in the Expenses tab. |
| **Exact rounding** | All money is integer paise. Shares always add up to the expense total exactly. |
| **Live balances** | Each person's running net balance on the Overview, plus a **time-travel slider** showing balances at the end of any day. |
| **End-of-trip analysis** | Total and per-person spend, category donut, day-by-day trend with running total, paid vs consumed per person, settlement plan. |
| **Minimised settlement** | Provably minimum number of payments (see below). |
| **Responsive UI** | Mobile-first (floating bottom dock with the add-expense button in thumb reach, bottom-sheet forms), desktop layout with tabs. One consistent "ticket" design system: paper, ink and a single marigold accent, Archivo + Martian Mono type, perforated ticket stubs for the headline figures. Loading skeletons, empty states, error messages. Light and dark mode. |
| **Deployment** | Firebase Hosting + Firestore + Firebase Auth. |

### Edge cases (Section 5)

| Scenario | Behaviour |
|---|---|
| Person joins mid-trip | Not included in expenses dated before their join time unless an admin explicitly adds them. |
| Person leaves early | Not included in expenses dated after they left. If they're marked as left after the fact, the admin is offered to re-split the affected expenses without them. |
| Split among only some people | Only selected people get a share; everyone else's balance is untouched. |
| Payer is part of the split | Payer is credited the full amount and debited their own share, so it cancels. Never "owed to themselves". |
| Amounts that don't divide evenly | Largest-remainder rounding in integer paise. Totals always match exactly. |
| Circular debts (A→B→C→A) | Cancelled automatically: only net balances are settled. |
| Two people editing at the same time | Separate documents per item, field-level updates, and versioned expense edits (details below). No silent overwrites. |
| New stop between two existing stops | Fractional ordering key, so the route order updates for everyone. Both new journeys inherit the old travel mode. |
| Travel mode changed between two stops | Stored per journey (`fromStop → toStop`) and shown on the route, the overview strip and the map. |

### Extra features

1. **Real-time sync** across all members (Firestore `onSnapshot`), with a *Live / Syncing / Offline* indicator.
2. **Offline support**: Firestore persistent cache. Add expenses with no signal and they sync when you reconnect.
3. **One-tap demo trip**: the problem statement's sample scenario, pre-filled and live.
4. **Interactive route map** (Leaflet + OpenStreetMap): numbered stops, legs coloured by travel mode, dashed for flights.
5. **Distance and travel-time estimates** per leg and for the whole route (deterministic: distance × mode speed). Places are geocoded with OpenStreetMap Nominatim, rate-limited and cached, and the app keeps working if it's down.
6. **Settle up in-app**: *Mark paid* records a payment and updates everyone's balances. **UPI pay links** open GPay/PhonePe/Paytm with the amount pre-filled when the recipient has added their UPI ID. Share the whole plan on WhatsApp or copy it.
7. **Balance time-travel**: slide to see who owed what at the end of any day.
8. **Foreign-currency expenses** with live exchange rates (Frankfurter / ECB), editable, with a manual fallback when the API is unavailable.
9. **Shares and percentage splits** in addition to equal and exact.
10. **Fair rounding rotation**: the leftover paisa goes to a different person on different expenses (seeded by the expense id) instead of always the same person.
11. **Placeholder members**: admins can add friends who aren't on the app yet, and those friends claim their spot later from the invite link.
12. **Group budget** with a progress bar and over-budget warning.
13. **Activity feed**: who added, edited, joined, left or moved what.
14. **Retroactive join/leave re-split**: change a join or leave time after the fact and TripSplit re-splits the affected expenses for you.
15. **Settle up after closing**: the trip locks expenses when closed, but payments can still be recorded until everyone is square.
16. **Conflict resolution UI**: if someone else saved an expense while you were editing it, you see their version and choose which to keep.
17. **Smart category guess** from the expense title ("dinner" → food, "cab" → transport).
18. **Search and filters** for expenses by category, person, fixed costs and payments, with per-person share totals.
19. **CSV export** with per-person share columns, and **print / save as PDF** for the report.
20. **QR code invites**, WhatsApp and native share sheet.
21. **Google sign-in** (optional): links to your anonymous account so trips follow you across devices.
22. **Dark mode** and a web-app manifest, so it can be added to the home screen.

---

## How the money logic works

All money code is deterministic TypeScript in [`src/lib/split.ts`](src/lib/split.ts) and [`src/lib/settle.ts`](src/lib/settle.ts), covered by unit and fuzz tests in [`src/lib/engine.test.ts`](src/lib/engine.test.ts). No LLM is involved anywhere in money calculations.

### Integer money and exact rounding
Amounts are stored as **integer minor units** (paise). A split never uses floating point division:

- **Equal / shares / percent** use the *largest remainder method*. Each person gets `floor(total × weight / Σweights)`. The leftover units (always fewer than the number of people) go one each to the people with the largest remainders. Ties are broken by a rotation seeded from the expense id, so across many expenses nobody always pays the extra paisa.
- **Exact** must add up to the total. The form shows "₹X left to assign" live and blocks saving until it matches.

So ₹100 split three ways is ₹33.34 + ₹33.33 + ₹33.33. Always exactly ₹100.

### Late joiners and early leavers
Each member has `joinedAt` and optional `leftAt` timestamps. A member is *active* for an expense dated `t` if `joinedAt ≤ t < leftAt`, compared at minute precision because expense times are entered to the minute.

- When you add an expense, the split defaults to **everyone active at the expense date**. Changing the date updates the default.
- Inactive people are shown greyed out with the reason ("Joined 6 Dec (Day 4)"). Only an **admin** can tick them, which records an explicit override (`overrides` on the expense, shown as a badge).
- If an admin changes someone's join or leave time **after** expenses were logged (e.g. marks Karan as having left on Day 5 morning), TripSplit lists every expense that would now charge them for time they weren't there and asks: **remove them** (each expense is re-split among the others in the same ratios, still adding up exactly) or **keep them in** (recorded as an admin override). It's all one atomic batch, so balances update for everyone at once. Any leftover mismatches are flagged in the Expenses list with one-tap *Remove / Keep* buttons for admins.

### Balances
For every expense, the payer is credited the full amount and each participant (payer included) is debited their share:

```
net[payer] += amount
net[p]     -= share[p]   for every participant p
```

If the payer is part of the split, their own share cancels out. Recorded settlement payments move money directly (`net[from] += x`, `net[to] -= x`). Balances always sum to exactly zero (tested), and can be computed *as of* any moment for the time-travel slider.

### Minimum-transaction settlement
Settling `n` non-zero balances needs at least `n − k` payments, where `k` is the largest number of disjoint groups whose balances each sum to zero (a group of size `s` settles in `s − 1` payments). TripSplit finds `k` **exactly** with a dynamic program over subsets:

```
dp[mask] = max over i in mask of dp[mask without i]  +  (1 if sum(mask) == 0)
```

That's O(2ⁿ·n), instant for groups up to 18 people with non-zero balances. It then walks back through the DP to recover the zero-sum groups and settles each group greedily (largest debtor pays largest creditor). Groups larger than 18 fall back to the greedy heuristic (at most n − 1 payments). Circular debts like A→B→C→A cancel automatically because only net balances are settled.

---

## Concurrency and data integrity

- **One document per item**: each stop, leg, expense and member is its own Firestore document, so two people adding things at once never overwrite each other.
- **Field-level updates**: editing a stop only writes the fields you changed.
- **Fractional ordering**: moving or inserting a stop writes a single `order` number between its neighbours, so concurrent reorders can't corrupt the list. Travel modes are stored per journey and carried through moves (the gap a stop leaves keeps its mode, and the two new journeys inherit the mode of the one it was dropped into).
- **Optimistic concurrency for expenses**: every expense has a `version`. Edits run in a Firestore transaction that only applies if the version hasn't changed since you opened it. The security rules also require `version == previous + 1`, so a stale write is rejected server-side. If someone else saved first, you see their version and choose what to keep.
- **Security rules** ([`firestore.rules`](firestore.rules)): only members can read or write a trip's route and expenses. Only admins can change trip settings, roles or join/leave times, close the trip, or include someone in an expense from before they joined. Joining can only add *your own* uid, with a join time near the server's clock (no backdating), and placeholders can only be claimed while joining. Expenses, stops and travel modes are schema-checked (positive integer money, known categories, split types and modes). Removed members lose access. Expenses are locked once the trip is closed (payments still allowed). The rules were tested against the emulator with an 83-case allow/deny matrix.

---

## Tech stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Recharts, Leaflet / react-leaflet, dnd-kit, lucide icons
- **Backend:** Firebase Auth (anonymous + Google), Cloud Firestore (real-time, offline cache, security rules), Firebase Hosting
- **APIs (optional, free, no keys):** OpenStreetMap tiles and Nominatim geocoding, Frankfurter exchange rates. Both fail gracefully.
- **Testing:** Vitest (engine unit and fuzz tests), Playwright (two- and three-browser end-to-end runs against the Firebase emulators and the live site), an 83-case security-rules matrix

Open-source libraries are listed in `package.json`. No boilerplate templates beyond `npm create vite`.

---

## Running locally

```bash
git clone https://github.com/Celibistrial/tripsplit.git && cd tripsplit
npm install

# Option A — fully local, no Firebase account needed (requires Java for the emulators)
npm run emulators          # terminal 1: Auth + Firestore emulators
npm run dev:emu            # terminal 2: app at http://localhost:5173 using .env.emulator

# Option B — your own Firebase project
cp .env.example .env       # fill in your web app config
npm run dev

npm test                   # money engine tests
```

### Environment variables

See [`.env.example`](.env.example). All are public Firebase web-app identifiers; access is enforced by `firestore.rules`.

| Variable | Purpose |
|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Firebase web app config |
| `VITE_USE_EMULATORS` | `true` to use the local Firebase emulators |

### Deploying

```bash
firebase use <your-project-id>
npm run deploy             # builds, then deploys hosting + Firestore rules
```

In the Firebase console enable **Authentication → Sign-in method → Anonymous** (and optionally Google).

---

## Project structure

```
src/
  lib/
    split.ts        share computation, rounding, late-joiner rule
    settle.ts       balances, minimum-transaction settlement, analytics
    engine.test.ts  unit + fuzz tests for the above
    db.ts           all Firestore writes (batched, versioned)
    useTrip.ts      real-time subscription to a trip
    demo.ts         one-tap demo trip seed
    geo.ts / fx.ts  geocoding + distance estimates / exchange rates
  pages/            Home, Join, Trip shell
  trip/             Overview, Route (+ map), Expenses, People, Report, Settlement, ExpenseForm
firestore.rules     security rules
```
