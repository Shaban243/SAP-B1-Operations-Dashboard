# Backend

NestJS API for the SAP B1 Operations Dashboard. It starts with sample data unless a real SAP system is configured. For setup, see the [main README](../README.md).

| Command | Purpose |
|---|---|
| `npm run start:dev` | Start on http://localhost:3000 and reload on changes |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types |
| `npm run build`, then `npm start` | Build and run without watching for changes |

## Routes

All routes start with `/api`. With a real SAP system, every route except `/health` needs `Authorization: Bearer <DEV_BEARER_TOKEN>`.

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Server status and whether sample data is used |
| GET | `/sap/session-status` | Tests the SAP sign-in |
| GET | `/sales/customers` | Customers |
| GET | `/sales/invoices?from=&to=` | Sales invoices |
| GET | `/sales/customer-summary?from=&to=` | Invoice totals by customer |
| GET | `/vendors` | Vendors and open balances |
| GET | `/vendors/purchase-invoices?from=&to=` | Purchase invoices |
| GET | `/purchase/orders?from=&to=` | Purchase orders |
| GET | `/purchase/grpo/open` | Goods received but not fully invoiced |
| GET | `/inventory/balance` | Item stock |
| GET | `/inventory/in-stock` | Items in stock, with totals by warehouse |
| GET | `/inventory/low-stock` | Items at or below minimum stock |
| GET | `/production/orders?from=&to=` | Production orders |
| GET | `/production/orders/open` | Open production orders |
| POST | `/ai/chat` | Ask the AI Assistant |
| GET | `/email/status` | Email schedule and history |
| PUT | `/email/settings` | Change the email schedule |
| GET | `/email/preview` | Preview the email |
| POST | `/email/verify` | Test the mail server |
| POST | `/email/send-now` | Send the email now (simulated with sample data) |

Dates use `YYYY-MM-DD`. List routes also accept `top` (1 to 5000).
