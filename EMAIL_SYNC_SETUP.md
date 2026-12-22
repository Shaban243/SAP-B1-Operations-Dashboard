# Email Sync

Emails the complete Customer dashboard every day, or when you press **Send now**. The email holds the summary cards, the monthly charts and the customers with balances, plus the full customer list as a CSV file for Excel.

**With sample data, no email is sent.** You can still change the schedule, preview the email and press **Send now** to see the full flow.

## Sending real emails

This needs a real SAP connection (`USE_SAMPLE_DATA=false`, see [RUN_GUIDE.md](RUN_GUIDE.md)). Set these in `Backend/.env` and restart the backend:

| Variable | Value |
|---|---|
| `SMTP_HOST` | Your mail server, for example `smtp.office365.com` or `smtp.gmail.com` |
| `SMTP_PORT` | `587` for Microsoft 365, `465` for Gmail and most company servers |
| `SMTP_USER`, `SMTP_PASS` | The mailbox that sends the report. Gmail needs an app password. |
| `MAIL_FROM` | Sender address |
| `EMAIL_DEFAULT_RECIPIENTS` | First recipients, separated by commas |

Then open **Email Sync** and press **Test mail server**, **Preview email** and **Send now**, in that order.

## How the schedule works

- The backend sends the email, so it must be running at the scheduled time.
- If it was off, the email goes out when it starts again, up to 90 minutes late.
- If sending fails, it tries again every 5 minutes within those 90 minutes.
- Settings and history are saved in `Backend/data/email-sync.json`, which is not committed to Git.
