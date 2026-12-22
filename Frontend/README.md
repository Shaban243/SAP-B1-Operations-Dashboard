# Frontend

React app for the SAP B1 Operations Dashboard. For setup, see the [main README](../README.md).

| Command | Purpose |
|---|---|
| `npm run dev` | Start on http://localhost:5173 and reload on changes |
| `npm run build` | Build into `dist` |

```
src/
├── pages/        Login, dashboards, tabs, Email Sync, WhatsApp Sync, AI Assistant
├── components/   Sidebar, tables, cards, gauges, sample data banner
└── lib/          API client, session, dates, formatting, sample data check
```

`src/lib/api.ts` has one typed function for each backend route. `src/lib/mockData.ts` holds the fixed figures for panels marked "Static sample".
