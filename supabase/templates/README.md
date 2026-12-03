# Supabase auth email templates

## Confirm signup

Files:

- `confirmation.html` — paste into **Authentication → Emails → Confirm signup → Message body**
- `confirmation.subject.txt` — paste into **Subject**

### Where to paste it

1. Open the Supabase Dashboard for the CardNight project.
2. Go to **Authentication → Emails** (or **Auth → Email Templates**).
3. Select **Confirm signup**.
4. Set the subject to:

   ```text
   Confirm your CardNight account
   ```

5. Paste the full contents of `confirmation.html` into the message body.
6. Keep **Email confirmations** enabled under **Authentication → Providers → Email**.
7. Confirm the project’s **Site URL** and **Redirect URLs** are set to the deployed
   CardNight URL (and `http://localhost:3000` for local development).
8. Send a test email, or register a new account and open the confirmation link.

### Template variables used

| Variable | Where it appears |
| --- | --- |
| `{{ .ConfirmationURL }}` | Primary button + fallback link |
| `{{ .Email }}` | “Account” chip |
| `{{ .SiteURL }}` | Footer “Open CardNight” link |

These are Supabase's Go-template variables and must stay exactly as written.
The `{{ .ConfirmationURL }}` link is what marks the account as confirmed.

### Design notes

- Dark charcoal background with the CardNight lime accent.
- Table-based layout with inline styles for broad email-client support.
- Responsive at 620 px and below.
- Includes an Outlook VML fallback button.
- Hidden preheader text is included for inbox previews.
- The footer includes the “Play responsibly” disclaimer.
- No remote images or web fonts are required, so the email renders even when
  image loading is blocked or the client strips external CSS.

### Optional: use it in the local Supabase stack

The local stack currently has `enable_confirmations: false`, so signup emails
are not sent there. If you want local confirmation emails while developing, add
this under `auth.email` in `supabase/config.jsonc`:

```jsonc
"template": {
  "confirmation": {
    "subject": "Confirm your CardNight account",
    "content_path": "./supabase/templates/confirmation.html"
  }
}
```

Then set `"enable_confirmations": true` and restart the local stack.

### Previewing

Open `confirmation.html` in a browser. Replace the template variables with
sample values for a quick visual check:

```text
{{ .ConfirmationURL }} → http://localhost:3000/auth/confirm?token=preview
{{ .Email }}           → player@example.com
{{ .SiteURL }}         → http://localhost:3000
```
