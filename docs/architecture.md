# Architecture

This document explains how InsightBrew is built and why. The [README](../README.md) covers how to run it.

## Shape

```
Browser ── React client (Vite, port 5173)
              │  /api and /auth, proxied in development
              ▼
           Express API (port 4000) ── PostgreSQL
              │
              ├─ scheduled jobs (insight scans, alerts, housekeeping, demo simulator)
              └─ optional: SMTP for email, a language model for the assistant
```

There are two front doors. The dashboard is for owners and managers. The staff portal (`/staff_login`) is for
everyone else, and shows a person only their own roster and requests. Each has its own sign-in, its own cookie
and its own kind of access token, and the API will not accept one in place of the other.

## The API, layer by layer

A request passes through the same stages in the same order:

1. **Logging.** Each request gets an id, returned in `X-Request-Id` and in every error body, so a failure
   reported by a user can be found in the logs. Only paths are logged, never query strings or bodies.
2. **Headers and CORS.** Helmet, a content security policy that allows nothing (the API returns only JSON and
   CSV), and an allow-list of origins.
3. **Rate limits.** A general ceiling, plus tighter limits on sign-in, token refresh, email, imports, the
   assistant and the public availability form.
4. **Authentication** (`middleware/auth.js`). The access token is verified, and viewer accounts are stopped
   here if the request would change anything.
5. **Validation** (`middleware/validate.js`). Body, query and path parameters are parsed against zod schemas.
   Handlers read only the parsed result (`req.valid`), so nothing unvalidated reaches a query.
6. **The handler** (`routes/`), which is kept to HTTP concerns and calls into `services/` for business rules.
7. **Errors** (`middleware/errorHandler.js`). Every failure leaves in one shape:
   `{ "error": "...", "code": "VALIDATION_ERROR", "details": [...], "requestId": "..." }`. Database errors
   caused by the caller (a malformed id, a duplicate) are translated to 400 or 409; anything unexpected is
   logged with its stack and answered with a plain 500.

`app.js` builds the application and `server.js` starts it. Keeping them apart is what lets the tests drive the
real app in-process without opening a port.

## Sessions

Signing in returns a short-lived access token (a signed JWT, 15 minutes) in the response body and a refresh
token in an `httpOnly`, `SameSite=Strict` cookie scoped to `/auth`. The client keeps the access token in memory
only, so there is nothing for an injected script to read from storage, and when it expires the client asks for
a new one once and retries the request.

A session is a family of refresh tokens, each replacing the last. A token leaves service in one of two ways,
and they are recorded separately:

- **Rotated**: it was exchanged for its successor. Presenting it again later means two parties hold tokens from
  the same session, so the whole family is revoked. A grace period of a few seconds covers two tabs refreshing
  at once.
- **Revoked**: its session was ended by signing out, changing a password, deactivation or the replay above.
  This is final at once, with no grace period.

Only a keyed hash of each refresh token is stored, so a copy of the table cannot be replayed. Because the
refresh endpoints are authenticated by cookie alone, they also check the `Origin` header.

## Dates and comparisons

A trading day is a calendar date in the business's time zone, stored and passed around as `YYYY-MM-DD`. The
server never asks the machine what day it is in local time; it asks what day it is in
`BUSINESS_TIMEZONE`. Named periods (`today`, `last_week`, `this_quarter`...) are resolved on the server for the
same reason, so "today" cannot differ between a laptop and a phone.

Comparisons are like for like. A single day is compared with the same weekday a week earlier, a range is moved
back by whole weeks so its weekdays line up, a whole month is compared with the whole month before, and when a
range includes today the earlier period is cut off at the same time of day. Without that last rule, every
morning would show sales "down 60%" against a full day.

## The ledger

`orders` is the record of what was sold. `finance_entries` is the profit-and-loss ledger. Each ledger entry
records where it came from:

| Source    | Posted when                         | Notes                                                                      |
| --------- | ----------------------------------- | -------------------------------------------------------------------------- |
| `pos`     | An order is recorded or refunded    | One entry per day, revenue line and GST treatment; re-posted, not appended |
| `payroll` | Each finished day                   | Ordinary pay, penalties and superannuation, from the roster                |
| `invoice` | A supplier invoice is raised        | Dated on the issue date; paying it changes what is owed, not the cost      |
| `manual`  | Someone enters income or an expense | The only kind that can be edited in the ledger itself                      |

Costs are recognised when they are incurred rather than when they are paid, so a month's profit does not depend
on which day its bills were settled. Each posting is idempotent (keyed on source and a reference), so it can be
repeated safely, and a day's ledger total equals its order total exactly: rounding is done per day with the
residual cent assigned to the largest line.

Prices are GST-inclusive, as they are on an Australian menu. Each product is flagged if it is GST-free, each
order stores the GST it contains, and the BAS worksheet is built from the ledger.

## Stock and rosters: writes that can race

Stock is never set directly. Each change is a movement written in the same transaction that updates the level,
with the item row locked, so two withdrawals arriving together cannot both read the same quantity. The test
suite sends eight at once for stock that covers five and checks that exactly five succeed.

A roster belongs to one branch and one week. Shifts are checked for overlap across branches, because one person
cannot be in two places, and the check takes an advisory lock on the person and day so that concurrent requests
cannot both pass it. A unique index backs the one-shift-per-day rule.

## The assistant and the insight engine

The **pattern engine** runs on a schedule and looks for four things in the data: a branch trading well below
its usual level for the time of day, stock at or below its reorder level, regulars who have been away much
longer than their own usual gap, and a predictably quiet period tomorrow. Each finding becomes a trigger, and
each trigger gets a suggested action.

The **assistant** answers questions. With an API key, a language model is given fifteen tools, all read-only,
each with a validated argument schema, and decides which to call. Guardrails sit in layers: an input screen for
obvious prompt injection, a per-user rate limit, a system prompt that fixes the role, the tool surface, and an
output screen. The tool surface is the one that matters: there is no tool that writes, so no instruction the
model is talked into can change data.

Neither depends on the model being available. Suggestions fall back to a rule-based playbook and questions to a
built-in analyst that recognises common intents and answers from the same tools. The interface labels which one
produced each answer.

## The demonstration data

The dataset is a function, not a file. `generateDay(branch, date)` returns the same orders every time for the
same inputs, driven by a seeded random number generator and a model of the business: weekly and seasonal
patterns, weather, public holidays, growth, promotions, and members with their own habits. Identifiers are
derived from names, so regenerating a day produces the same rows.

That determinism is what makes the live simulator safe. It releases the orders the model has for the time since
it last ran, and if the server was off for a week it generates that week on start-up. Every generator is
idempotent, and the simulator does nothing in a database that was not seeded as a demo.

## Schema changes

`src/db/migrations` holds numbered SQL files. The runner applies the pending ones in order, each in its own
transaction, under an advisory lock so two servers starting together do not both migrate. It records a checksum
for each file and warns if an applied file is later edited.

A database created by the first version of the project, which had one `schema.sql` and no migrations, is adopted
by recording the first migration as applied and running the rest. Those migrations therefore have to cope with
whatever that version allowed: two rosters for one week, the same person asked for the same week's availability
three times, stock below zero, customer tables made by hand. Each one settles such rows before it adds the rule
that forbids them. The test suite rebuilds a database of that vintage from the original `schema.sql`, fills it
with exactly those rows, upgrades it, and checks that its columns, constraints, indexes and triggers come out
identical to a new database's.

Migrations that change the meaning of existing rows say so and convert them: for example, moving refresh-token
rotation into its own column reclassifies the tokens already issued, and hashing availability link tokens
hashes the ones already sent so those links keep working.

## Testing

Unit tests cover the pure modules that every figure depends on: date arithmetic, public holidays, GST, award
pay, rounding, CSV escaping and the demo generators.

Integration tests start the real application in-process and talk to it over HTTP against a real PostgreSQL
database. Each test starts from empty tables. Files run as separate processes but share one test database,
so each holds an advisory lock while it runs; however the runner schedules them, they never overlap.

The assistant is tested with a stub standing in for the model provider, which covers the whole loop (question,
tool calls, tool results, answer) and what happens when the provider is down or rejects the key, with no key and
no network. A second set of tests runs every tool with every option against the demo data and checks that no table
changed and no contact detail came back.

The suite also seeds a month of demo data and checks what must always be true of it: the ledger equals the
tills to the cent, every order adds up from its lines, each member's totals match their visits, nobody in the
data could be contacted by mistake, and deleting three days and letting the simulator catch up restores exactly
the same orders.

The web client's tests cover the session logic in the HTTP client (one refresh for a burst of failures, no
retry loops, no token shared between the dashboard and the portal), the shared components, and the formatting
and date helpers.

## Trade-offs

- **JavaScript with JSDoc, not TypeScript.** The project started in JavaScript. Validation schemas at the edge
  and typed JSDoc on service functions cover the cases where types catch most mistakes.
- **No ORM.** The reporting queries are the heart of the app and are clearer as SQL. Every query is
  parameterised, and dynamic fragments are assembled only from constants.
- **Rate limits are held in memory.** That is correct for one process. Running several behind a load balancer
  would need a shared store.
- **Award pay is simplified.** One multiplier per day type, with no overtime or late-night loadings. The pay
  calculator states its assumptions at the top of the file.
