# Expense Tracker (MERN)

![CI](https://github.com/Rahul315777/ExpenseTracker/actions/workflows/ci.yml/badge.svg)

A full-stack personal finance manager: track income and expenses, set budgets, manage wallets, plan savings goals and get insights from your own data.

**Stack:** React 19 + Vite + Tailwind v4 + Recharts (frontend) · Node.js + Express + MongoDB/Mongoose (backend) · JWT auth

## Features
- **Auth:** signup/login with JWT, profile and password change
- **Income & Expenses:** add/edit/delete, Excel export, search, filters, pagination, bulk actions
- **Dashboard:** totals, savings rate, charts, monthly comparison, spending trends (daily/weekly/monthly), upcoming payments
- **Budget Planner:** monthly limit per category with 80% / 100% alerts
- **Wallets:** cash/bank/UPI balances and money transfers
- **Recurring & Subscriptions:** automatic entries for rent, salary, EMIs, subscriptions
- **Savings Goals:** progress, monthly amount needed, add/withdraw history
- **Financial Calendar:** daily income/spend and upcoming dues
- **Quick Add:** type "Aaj 250 ka lunch kiya" and it becomes an expense (rule-based parser, English + Hinglish)
- **Smart Categories:** category suggestions that learn from your own history
- **AI Assistant (optional):** ask questions about your finances in English/Hinglish, powered by the Claude API (needs `ANTHROPIC_API_KEY` on the backend)
- **CSV Import:** bring in bank statements with column detection, date-format detection, duplicate skipping and a preview before saving
- **Receipts:** attach a bill photo to any transaction (shrunk in the browser, stored privately)
- **Split Expense:** divide a bill between friends (equal or custom), track who has paid back
- **Net Worth:** assets minus liabilities (wallets, debts, loans plus FDs, gold, etc.) with a monthly trend
- **Loans & EMI:** EMI calculator (reducing balance), full payment schedule, outstanding balance, EMI reminders
- **Debt Manager:** money lent/borrowed, repayments, due dates and per-person balances
- **Smart Insights:** monthly report, unusual-expense detection and saving tips (rule-based, computed from your data)

## Quality and security
- **Tests:** unit tests for the money logic (EMI and amortization, split balances, debts, goals, recurring dates, insights, text parser, receipt validation) using Node's built-in test runner: `cd backend && npm test`
- **CI:** GitHub Actions runs the tests and a production frontend build on every push
- **Security:** `helmet` headers, rate limiting (failed logins, sign-ups, general API), NoSQL-injection sanitizing, JWT auth with every query scoped to the logged-in user, bcrypt password hashing, strict receipt upload checks (real image bytes only, no SVG)
- **Startup checks:** the server refuses to start with a missing or placeholder `MONGO_URI` / `JWT_SECRET`
- **Health check:** `GET /health` reports whether the database is connected
- **Docker:** `docker compose up --build` starts the API with a local MongoDB (see `docker-compose.yml`)

## Run locally
### Backend
```bash
cd backend
npm install
copy .env.example .env      # Mac/Linux: cp .env.example .env
# fill MONGO_URI and JWT_SECRET in .env
npm run dev                 # http://localhost:4000
```
### Frontend (new terminal)
```bash
cd frontend
npm install
copy .env.example .env      # Mac/Linux: cp .env.example .env
npm run dev                 # http://localhost:5173
```

## Deploy
1. **Database:** MongoDB Atlas (free). Allow access from anywhere (0.0.0.0/0) for hosting.
2. **Backend (Render):** Root Directory `backend`, Build `npm install`, Start `npm start`. Env vars: `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL` (your frontend URL).
3. **Frontend (Vercel/Netlify):** Root Directory `frontend`, Build `npm run build`, Output `dist`. Env var: `VITE_API_URL=https://<your-render-app>.onrender.com/api`.

Optional AI Assistant: add `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`) to the backend env. Without it the rest of the app works normally.

Note: recurring entries are created when the app is opened (the free Render server sleeps, so there is no background scheduler).

- Insights & analytics dashboard support

- Debt and loan tracking module

- Net worth overview and expense splits

- Receipt handling and AI assistant

- CSV import parser, security hardening, and unit tests
