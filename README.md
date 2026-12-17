# InsightBrew

Sales analytics and day-to-day operations for a multi-branch café, in one web app: what sold, what it earned,
who is rostered, what is running low, which bills are due, and what to do about it.

It runs entirely on your own machine: a React client, an Express API and a PostgreSQL database. A built-in
demonstration dataset (three Melbourne branches, fourteen months of trading) means every screen has something
real to show the moment it starts.

![Dashboard](docs/screenshots/dashboard.png)

| Sales analytics                                    | Roster planner                         |
| -------------------------------------------------- | -------------------------------------- |
| ![Sales analytics](docs/screenshots/analytics.png) | ![Roster](docs/screenshots/roster.png) |

| Suggested actions                                | Ask your data                                |
| ------------------------------------------------ | -------------------------------------------- |
| ![AI insights](docs/screenshots/ai-insights.png) | ![Assistant](docs/screenshots/assistant.png) |

## What it does

**Sales**

- Dashboard of today so far and the month to date, each compared like for like (same weekday, same time of day)
- Analytics by day, hour, weekday, category, channel and payment type, with a seven-day forecast
- Orders: record a sale, apply a promotion, refund; prices and GST are always worked out on the server
- Products with margin after GST, branches side by side, loyalty members with segments and lapsed regulars
- Campaigns measured by the sales that actually used their promo code

**Operations**

- Stockroom where every change is a movement (delivery, usage, waste) and can be reversed
- Staff records, award pay rates and penalty multipliers under the Restaurant Industry Award
- A weekly roster per branch, priced as you build it, with public holidays and each person's availability shown
- Leave requests and weekly availability, answered by staff in their own portal

**Finance**

- A profit-and-loss ledger fed automatically by sales, payroll and supplier invoices
- Supplier invoices with due dates, overdue tracking and payment
- GST position and BAS worksheet, labour-cost ratio, surcharge and delivery-commission settings
- Reports for any period as CSV or PDF, and an optional weekly email digest

**Insight**

- A pattern engine that watches for sales drops, low stock, quiet periods and regulars who have stopped coming,
  and writes a suggested action for each
- An assistant that answers questions from your own data. It can read; it cannot change anything.

## Quick start

You need **Node.js 20.19 or later** (22 recommended, see `.nvmrc`) and **PostgreSQL 14 or later** running locally.
On macOS with Homebrew: `brew install postgresql@16 && brew services start postgresql@16`.

```bash
git clone https://github.com/abrartoha/Sales-Analysis.git
cd Sales-Analysis

npm run setup      # install dependencies and create backend/.env with freshly generated secrets
npm run db:setup   # create the database, apply migrations, load the demo data (about 40 seconds)
npm run dev        # API on http://localhost:4000, web client on http://localhost:5173
```

Then open <http://localhost:5173>.

`backend/.env` assumes PostgreSQL accepts your macOS or Linux user without a password, which is how Homebrew and
Postgres.app set it up. If yours needs a username and password, edit `DATABASE_URL` in `backend/.env` before
running `npm run db:setup`.

**Already have an `insightbrew` database from an earlier version of this project?** `npm run db:setup` upgrades it
in place and keeps what is in it, so the demo data is not loaded. Run `npm run db:reset` instead to rebuild the
database from nothing with the demo data (this removes the old rows and the old sign-in accounts).

### Signing in

- **Dashboard** — the first account you create on the sign-in page becomes the administrator. After that,
  registration is closed; add people with `npm run user:create` (`--role viewer` for a read-only account).
- **Staff portal** — <http://localhost:5173/staff_login>. Use any demo staff email, for example
  `mia.thompson@insightbrew.example`, with the password that `npm run db:setup` prints when it finishes. To choose
  the password yourself, run the seed with `SEED_STAFF_PASSWORD=...`, or set one per person on the Staff page.

No passwords are stored in this repository. Demo customers and staff use reserved addresses (`example.com`,
`insightbrew.example`) and phone numbers set aside for fiction, so nothing the app sends can reach a real person.

## The demonstration data

`npm run db:setup` loads about 290,000 orders across three branches, with the stock, rosters, payroll, supplier
invoices, campaigns and loyalty members that go with them. The data is generated, not random: the same date always
produces the same trading day, so figures are reproducible and tests can check them.

While the server runs with `DEMO_LIVE_SALES=true` (the default in `.env`), a simulator plays the part of the
tills, adding orders up to the present minute and doing the bookkeeping that follows. If the server has been off
for a week, it catches the week up when it starts. It only ever runs in a database that was seeded as a demo.

| Command                         | Effect                                                                  |
| ------------------------------- | ----------------------------------------------------------------------- |
| `npm run db:seed`               | Replace business data with a fresh demo set. Sign-in accounts are kept. |
| `npm run db:seed -- --months=6` | The same, with a shorter history                                        |
| `npm run db:reset`              | Drop everything, including accounts, and rebuild from nothing           |

## The assistant

The assistant works out of the box. With no API key it uses a built-in analyst that answers common questions
(sales, best sellers, branches, stock, roster, invoices, forecasts) directly from the database, and suggestions
are written by a rule-based playbook. The interface says which one is answering.

To use a language model, create a key in the [Claude Console](https://platform.claude.com), add it to
`backend/.env` and restart:

```ini
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-5-5
```

The model is given fifteen read-only tools (for example `get_sales_summary`, `get_inventory_status`,
`get_invoices_due`), each with validated arguments. It has no tool that writes, so nothing it is persuaded to say
can change the data. If the API is unreachable or refuses a request, the built-in analyst answers instead.

With a key set, each conversation, the query results needed to answer it, and the findings behind each suggested
action are sent to the model provider. These are summaries: totals, product names, and the names of staff and
loyalty members where a question calls for them. They never include email addresses, phone numbers, tax details
or sign-in details, and the test suite checks that by running every tool with every option.

## Email (optional)

Rosters, availability requests, customer messages and the weekly digest can be emailed once `EMAIL_USER` and
`EMAIL_PASS` are set in `backend/.env` (for Gmail, an app password). Without them, everything else still works:
rosters are published to the staff portal instead, and the interface explains why sending is unavailable.

## What leaves your machine

The app, its data and its accounts stay on your computer. The server contacts the internet in three cases only:

| What                  | When                                         | What is sent                                                                |
| --------------------- | -------------------------------------------- | --------------------------------------------------------------------------- |
| Weather forecast      | By default; `WEATHER_ENABLED=false` stops it | Melbourne's coordinates, to Open-Meteo. No key, nothing about the business. |
| The assistant's model | Only with `ANTHROPIC_API_KEY` set            | The conversation and the summaries described above                          |
| Email                 | Only with `EMAIL_USER` and `EMAIL_PASS` set  | The messages you choose to send, through your SMTP server                   |

The web client loads no fonts, scripts or analytics from other sites.

## Commands

Run these from the repository root.

| Command               | What it does                                                    |
| --------------------- | --------------------------------------------------------------- |
| `npm run setup`       | Install all dependencies and create `backend/.env`              |
| `npm run dev`         | Start the API and the web client together, restarting on change |
| `npm run db:setup`    | Create the database, migrate, and seed it if it is empty        |
| `npm run db:migrate`  | Apply pending migrations (`-- status` lists them)               |
| `npm run db:seed`     | Load the demo data                                              |
| `npm run db:reset`    | Rebuild the database from nothing                               |
| `npm run user:create` | Create a dashboard account or reset a password                  |
| `npm test`            | Run the API and web client test suites                          |
| `npm run lint`        | ESLint for both packages                                        |
| `npm run format`      | Prettier                                                        |
| `npm run build`       | Production build of the web client                              |

## How it is put together

```
backend/
  src/
    config/       environment, validated once at start-up
    db/           connection pool, migration runner, SQL migrations
    middleware/   authentication, validation, rate limits, error handling
    routes/       one router per area of the business; HTTP only
    services/     business rules: orders, ledger, payroll, rosters, tokens
    ai/           pattern engine, assistant, read-only tools, guardrails
    jobs/         scheduled work (scans, alerts, housekeeping, simulator)
    demo/         the deterministic demonstration dataset
    utils/        dates, GST, public holidays, award rates, CSV, mail
  scripts/        database and account commands
  test/           unit and integration tests
frontend/
  src/
    api/          HTTP client with silent token refresh
    components/   shared interface components
    context/      session, theme, notifications
    hooks/        data loading
    pages/        one file per screen
```

A few decisions worth knowing about, explained in full in [docs/architecture.md](docs/architecture.md):

- **Money is decided on the server.** A sale is priced from the catalogue, never from what the browser sends.
- **One ledger.** Sales post to it day by day, wages accrue from the roster, and supplier invoices count from the
  day they are raised, so the profit shown always agrees with the orders, to the cent.
- **Dates are calendar dates in the business's time zone.** "Today" means the same day on every device, and
  comparisons line up weekdays instead of counting back a fixed number of days.
- **Schema changes are migrations**, applied in order and recorded with a checksum.

## Security

- **Sessions.** A 15-minute access token is held in memory only. The refresh token lives in an `httpOnly`,
  `SameSite=Strict` cookie, is stored only as a keyed hash, and is replaced on every use; replaying an old one
  ends the session. Signing out or changing a password ends it immediately.
- **Passwords** are hashed with bcrypt and must pass a length and common-password check.
- **Roles.** Administrators can change data; viewer accounts can only read. Staff sign in to a separate portal
  whose tokens the dashboard API does not accept, and can only see their own roster and requests.
- **Input.** Every request body, query string and path parameter is validated against a schema before a handler
  runs. All SQL is parameterised.
- **Abuse.** Sign-in locks after ten failed attempts per address and account for fifteen minutes; the API,
  email, imports and the assistant each have their own limits.
- **Transport and headers.** Helmet's headers with a deny-by-default content security policy, an allow-list for
  cross-origin requests, and `Cache-Control: no-store` on business data.
- **Network.** The API listens on the loopback address, so only this computer can reach it. Other machines on
  the same Wi-Fi cannot, unless `HOST` is changed.
- **Secrets** live in `backend/.env`, which is git-ignored and readable only by you (mode 600). The server
  validates its configuration at start-up and refuses to run with a token secret that is missing, short, or one
  of the values published with an earlier version. `npm run setup` generates new ones, and repairs an existing
  file that still has the published ones without touching anything else in it.
- **One-time links** for staff availability carry a random token that is stored only as a hash, works once and
  expires.
- **No default accounts.** The first version of this project created `admin@insightbrew.com` with a fixed
  password. This one creates no account for you, and if it finds that account still using that password in an
  upgraded database it locks it at start-up until a new password is set.

## Accessibility

Every page was checked with axe-core against WCAG 2.1 levels A and AA, in the light and the dark theme, with each
page's tabs, filters and dialogs opened in turn, along with the sign-in pages, the staff portal and the public
availability form. It reports no violations. In practice that means text meets the 4.5:1 contrast ratio, every
field has a label tied to it, every button has a name (icon-only ones included), and wide tables and the chat can
be scrolled from the keyboard. An automated check finds only part of what can go wrong, so treat this as a floor.

## Tests

```bash
npm test
```

runs both suites: about 250 tests of the API (Node's built-in test runner) and 50 of the web client (Vitest).

The API's integration tests drive the real application against a real database. They use a database of their own,
named after yours with `_test` added (`insightbrew_test`), created automatically, and they refuse to run against
anything whose name does not end in `_test`. They cover sign-in and session handling, roles, validation, orders
and refunds, the ledger, invoices, stock (including concurrent withdrawals), rosters, availability, the
assistant with and without a model behind it, upgrading a database from the first version, and the invariants of
the demo data.

## Configuration

All settings are in `backend/.env`; `backend/.env.example` documents each one.

| Variable                                      | Default                                   | Purpose                                           |
| --------------------------------------------- | ----------------------------------------- | ------------------------------------------------- |
| `DATABASE_URL`                                | `postgresql://localhost:5432/insightbrew` | PostgreSQL connection                             |
| `PORT`                                        | `4000`                                    | API port                                          |
| `HOST`                                        | `127.0.0.1`                               | Interface the API listens on (this computer only) |
| `CLIENT_ORIGIN`                               | `http://localhost:5173`                   | Origin allowed to call the API                    |
| `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET` | generated by `npm run setup`              | Signing keys, at least 32 characters each         |
| `BUSINESS_TIMEZONE`                           | `Australia/Melbourne`                     | Defines the trading day                           |
| `ALLOW_REGISTRATION`                          | `false`                                   | Open sign-up for read-only accounts               |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`        | none, `claude-sonnet-5-5`                 | Language model for the assistant (optional)       |
| `EMAIL_USER`, `EMAIL_PASS`                    | none                                      | SMTP credentials (optional)                       |
| `DEMO_LIVE_SALES`                             | `true`                                    | Keep the demo data current while the server runs  |
| `WEATHER_ENABLED`                             | `true`                                    | Look up Melbourne's forecast for the suggestions  |
| `AUTO_MIGRATE`                                | `true`                                    | Apply pending migrations at start-up              |

## Troubleshooting

- **"Cannot reach PostgreSQL" on start-up** — PostgreSQL is not running, or `DATABASE_URL` points somewhere
  else. `pg_isready` tells you which.
- **`role "..." does not exist`** — PostgreSQL has no user with your login name. Create one
  (`createuser -s "$USER"`) or put a username and password in `DATABASE_URL`.
- **"Invalid environment configuration"** — the message lists what is wrong. `npm run setup` creates a valid file.
- **Port 4000 or 5173 already in use** — stop the other process. To move the API instead, change `PORT` and the
  proxy target in `frontend/vite.config.js`; to move the web client, change `CLIENT_ORIGIN` to its new address.
- **"The database could not be brought up to date"** — a migration failed, usually on a database left by a much
  older version. Nothing was changed (each migration is one transaction). `npm run db:reset` rebuilds the
  database from nothing.
- **The old sign-in `admin@insightbrew.com` no longer works** — see "No default accounts" above. Create your own
  account on the sign-in page if there are none yet, or run
  `npm run user:create -- --email admin@insightbrew.com --reset-password`.
- **The staff portal password was lost** — set a new one for any staff member on the Staff page, or run
  `npm run db:seed` again.

## A note on the figures

Award rates, public holidays and tax rules in the app reflect Victorian and Commonwealth settings at the time of
writing and are there to make the demonstration realistic. They change, usually every July. Check current rates
with Fair Work and the ATO before relying on them to pay wages or lodge a BAS.
