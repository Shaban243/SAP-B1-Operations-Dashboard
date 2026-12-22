# Connecting a real SAP Business One system

You do not need this guide to run the project with sample data. For that, follow [README.md](README.md).

You need access to an SAP Business One **Service Layer** over HTTPS, and an SAP user with read-only rights.

## 1. Backend settings

In the `Backend` folder, copy `.env.example` to `.env` and set:

| Variable | Value |
|---|---|
| `USE_SAMPLE_DATA` | `false` |
| `SAP_BASE_URL` | Service Layer address. It must start with `https://` and end in `/b1s/v2`. |
| `SAP_COMPANY_DB` | SAP company database |
| `SAP_USERNAME`, `SAP_PASSWORD` | Read-only SAP user |
| `DEV_BEARER_TOKEN` | Random text of at least 16 characters |
| `AI_PROVIDER` | `ollama` or `openai`, or keep `keyword` |

Generate a token:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

If `USE_SAMPLE_DATA` is `false` and an SAP setting is missing, the backend stops and names the missing variable. It does not switch back to sample data.

SAP field names use the standard Service Layer names. Different names can be set with the `SAP_*` variables listed in `Backend/src/config/env.validation.ts`.

## 2. Certificate

Service Layer often uses a self-signed certificate. Ask IT for the CA certificate file, then set it in the same terminal before starting the backend:

| Windows Command Prompt | macOS / Linux |
|---|---|
| `set NODE_EXTRA_CA_CERTS=C:\certs\sap-ca.pem` | `export NODE_EXTRA_CA_CERTS=/path/sap-ca.pem` |

Do not turn certificate checking off.

## 3. Frontend settings

In the `Frontend` folder, copy `.env.example` to `.env` and set `VITE_DEV_BEARER_TOKEN` to the same value as `DEV_BEARER_TOKEN`.

## 4. Start and check

Start both servers as described in the README. The "Sample data" strip at the top of the page should be gone.

| Problem | Fix |
|---|---|
| 401 error | The two tokens differ. Correct them and restart both servers. |
| 403 error | Set `DEV_USER_ROLE=MANAGEMENT` in `Backend/.env` |
| `self-signed certificate` | Set `NODE_EXTRA_CA_CERTS` (step 2) |
| Production Orders "not permitted" | The SAP user needs Production Order authorization |

## Before production use

Sign-in is not checked yet, and every request shares one token that is visible in the browser. Add real user accounts before anyone outside a trusted network can reach the app.
