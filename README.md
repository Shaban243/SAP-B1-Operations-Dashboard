# SAP B1 Operations Dashboard

A full stack dashboard that shows sales, purchasing, inventory and production data from SAP Business One in one place, with an AI assistant and scheduled email reports.

**You can run it in a few minutes. It needs no SAP system, no API key and no `.env` file.** It starts with built-in sample data. Every company, person and number in it is made up.

![Sales dashboard](docs/screenshots/sales.png)

## Run the project

You need [Node.js 22 LTS](https://nodejs.org) and [Git](https://git-scm.com).

**1. Get the code**

```bash
git clone https://github.com/Shaban243/sap-b1-operations-dashboard.git
cd sap-b1-operations-dashboard
```

**2. Start the backend**

```bash
cd Backend
npm ci
npm run start:dev
```

Wait for `Nest application successfully started` and leave this terminal open.

**3. Start the frontend** in a second terminal, from the project folder

```bash
cd Frontend
npm ci
npm run dev
```

**4. Open http://localhost:5173 and press Login.** The form is already filled in.

On Windows you can double-click `start-dashboard.bat` instead of steps 2 to 4. The first run takes longer because it installs the packages.

## What to look at

| Page | What it shows |
|---|---|
| Sales | Monthly invoices and top customers |
| Customer | Amount due, payments, customer balances |
| Vendor | What the company owes and purchase invoices |
| Purchase | Purchase orders, and goods received but not yet invoiced |
| Inventory | Stock by item and warehouse, low stock |
| Production | Production orders by status and progress |
| Finance | Design preview with fixed sample figures |
| Email Sync | Schedules and previews the Customer dashboard as an email |
| WhatsApp Sync | Builds a summary message and opens it in WhatsApp |
| AI Assistant | Answers questions such as "Which purchase orders are overdue?" |

| Purchase | Production |
|---|---|
| ![Purchase page](docs/screenshots/purchase.png) | ![Production page](docs/screenshots/production.png) |
| **Inventory** | **AI Assistant** |
| ![Inventory page](docs/screenshots/inventory.png) | ![AI Assistant](docs/screenshots/assistant.png) |

## Why I built it

SAP Business One keeps sales, purchasing, stock and production on separate screens. A manager who wants to know "What is overdue?" or "What is running low?" has to open several reports. This dashboard answers those questions on one page for each area, and can send the same summary by email or WhatsApp.

## SAP Business One integration

The code for a real SAP system is included and is used when sample data is turned off:

- **Service Layer sessions:** login with session cookies, renewal before the session expires, one retry when SAP rejects it, and logout on shutdown.
- **OData queries:** `$filter`, `$select`, `$orderby` and `$top`, for Service Layer v1 and v2, with user input checked and escaped.
- **Large lists:** follows SAP's page links up to a set limit, and only on the same SAP server.
- **Sales documents:** quotations, orders, deliveries, A/R invoices and credit notes.
- **Purchasing documents:** purchase orders, goods receipt POs (GRPO) and A/P invoices.
- **Stock and production:** items, stock and minimum levels by warehouse, and production orders.
- **Business partners:** customers and vendors, including SAP's negative (credit) balances for vendors.
- **Clear errors:** SAP's own error message and code are shown instead of a general failure.

## Real or simulated?

With sample data, the project runs the same API, services and screens as it does with SAP. Only the outside systems are replaced:

| Part | With sample data | With a real SAP system |
|---|---|---|
| Business data | Generated sample data, dated relative to today | SAP Business One Service Layer |
| AI Assistant | Keyword matching, not an AI model | Ollama (local) or OpenAI, using the same read-only tools |
| Email Sync | Email is built and previewed but not sent | Sent through an SMTP server |
| WhatsApp Sync | Opens WhatsApp with sample text; nothing is sent until you press Send | The same, with live data |
| Login | Accepts anything | Also accepts anything for now; user accounts are not built yet |

Panels marked **Static sample** (the Finance page and four Inventory panels) use fixed figures in both versions.

## How it works

```
Browser (React)  ->  API (NestJS)  ->  Sample data in memory    (USE_SAMPLE_DATA=true)
                                   ->  SAP Service Layer, HTTPS (USE_SAMPLE_DATA=false)
```

**Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Recharts
**Backend:** Node.js, NestJS 11, TypeScript, Zod, Axios, Nodemailer, OpenAI SDK, Jest

Some parts worth reading:

- `Backend/src/sap/sap-client.service.ts`: SAP sessions, automatic re-login, safe paging. It only reads business data.
- `Backend/src/sap/sample/`: sample data generator and a small OData query engine, so every service runs unchanged without SAP.
- `Backend/src/ai/`: the assistant can call only a fixed list of read-only tools, each checked against the user's role.
- `Backend/src/email/`: daily schedule with catch-up and retry, and an email-safe version of the dashboard.
- `Backend/test/`: tests, including one that starts the whole API with sample data.

```
.
├── Backend/              NestJS API
│   ├── src/              sap, sales, purchase, inventory, vendors, production, ai, email, auth
│   └── test/             Jest tests
├── Frontend/             React app
│   └── src/              pages, components, lib
├── docs/screenshots/
└── start-dashboard.bat   Starts everything on Windows
```

## Tests

```bash
cd Backend
npm run typecheck
npm test
```

## If something goes wrong

| Problem | Fix |
|---|---|
| "The backend is not running" at the top of the page | Start the backend (step 2). The message clears by itself. |
| Port 3000 or 5173 is already in use | Close the other program using that port, then start again |
| `npm ci` fails | Check `node -v` shows version 22 |

To connect a real SAP Business One system, see [RUN_GUIDE.md](RUN_GUIDE.md).

## Use of this code

This repository is public so you can read the code and run the project. No licence is given to reuse or redistribute it. Changes and pull requests are not being accepted.

## Author

Muhammad Shaban, full stack developer ([@Shaban243](https://github.com/Shaban243))
