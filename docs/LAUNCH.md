# Launching Fourside

What it takes to put the site online for real players. Everything here is a one-time setup unless it says otherwise.

## 1. A server

- A small VPS is enough to start (2 vCPU, 2 GB RAM, 40 GB disk): Hetzner, DigitalOcean, Vultr or a Lagos-region host.
- Ubuntu 24.04 LTS, Node.js 22 (`nodejs.org` LTS), git, nginx.
- Make a `volta` user, clone or copy the project to `/home/volta/volta-web`, run `npm install --omit=dev` (there's only one dependency, `ws`).
- Copy `.env.example` to `.env` and fill it in (see section 4).
- Install the service: `deploy/volta.service` (systemd). It restarts by itself if it crashes or the server reboots.

## 2. Domain and Cloudflare

- Point the domain at Cloudflare (free plan), and an A record at the server, proxied (orange cloud).
- SSL/TLS mode **Full (strict)**, with a Cloudflare Origin Certificate on the server (`deploy/nginx-volta.conf`).
- WebSockets on (Network tab). Cloudflare sends `CF-IPCountry`, which picks the currency shown.
- Firewall: only ports 22, 80 and 443 open; port 1984 only from the server itself.

## 3. Paystack

Step by step (full version: `docs/PAYSTACK.md`):

1. Sign up at paystack.com and pick the business type. **Starter business** (no CAC yet): your ID, BVN and a personal bank account in the same name; collections are capped (₦8,000,000 at the time of writing) until you upgrade. **Registered business** (CAC business name or company): CAC documents, proof of address and each director's BVN check; no cap.
2. While Paystack reviews you, use **test mode**: Settings → API Keys & Webhooks → copy the **test secret key** (`sk_test_…`) into `PAYSTACK_SECRET_KEY` in `.env`.
3. Same page, **Test Webhook URL**: `https://YOUR-DOMAIN/api/pay/webhook`. MW and plans are only given when this signed call arrives (or when the server checks with Paystack itself).
4. Restart, buy ₦500 of MW with a Paystack test card, check the MW arrived and the owner page shows the payment.
5. Once Paystack activates you: copy the **live secret key** (`sk_live_…`) and set the **Live Webhook URL** to the same address. Restart.
6. Currencies: a Nigerian business charges NGN; USD needs Paystack's approval and a dollar settlement account. Put the ones that are on in `PAYSTACK_CURRENCIES` (e.g. `NGN` or `NGN,USD`). Ghana, South Africa and Kenya need a Paystack business registered in that country.

## 4. The .env file

| Setting | What |
|---|---|
| `PORT` | 1984 |
| `PUBLIC_URL` | `https://your-domain` (needed for payments: Paystack sends players back here) |
| `COOKIE_SECURE=1` | once on https |
| `TRUST_PROXY=1` | behind Cloudflare and nginx |
| `OWNER_EMAIL` | Dogara's email (the owner area) |
| `AI_MANAGERS` | 10 (the AI managers who start the game; 0 = none) |
| `PAYSTACK_SECRET_KEY`, `PAYSTACK_CURRENCIES` | payments |
| `RESEND_API_KEY`, `MAIL_FROM` | password reset emails (resend.com, free tier is plenty; verify the domain there) |

Never commit `.env`. Never copy the WhatsApp bot's `.env`, session folder or logs to the server.

## 5. Backups

- The server keeps rolling copies in `data/backups` already.
- Also send one off the server every night: `deploy/backup.sh` with rclone (Cloudflare R2 or Backblaze B2 cost almost nothing at this size). Test a restore once: stop the service, untar into a fresh folder, start with `DATA_DIR` pointing there.

## 6. Before opening the doors

- [ ] `npm run preflight` says "Ready to launch." It reads `.env` and lists every setting still missing (owner email, https address, secure cookies, proxy, reset emails, payments mode). It changes nothing.
- [ ] Start from an empty game: `npm run reset` (stop the server first). The 10 AI managers join at the next start and begin playing; you sign up again with `OWNER_EMAIL`.

- [ ] `npm test` passes on the server.
- [ ] Sign up, log in, forgot password (the email arrives), log out, on a phone and a PC.
- [ ] A test-mode purchase of MW and of a plan; then one real ₦500 purchase with the live key, and a refund of it from the Paystack dashboard (MW are taken back).
- [ ] The owner account sees `/api/owner/payments` and can make a redeem code.
- [ ] `/health` style check: `https://your-domain/api/health` says ok. Add it to a free uptime monitor (UptimeRobot, Better Stack).
- [ ] Terms and Privacy pages read right for you (written for Nigeria and its Data Protection Act; have a lawyer look once before money is taken).
- [ ] Songs: only with written permission from each artist.
- [ ] Rotate any key that was ever in the bot's zip.

## 7. After launch

- Watch the owner inbox: the moderation bots, coin watch, market watch and payment problems all report there.
- The economy meter suggests price and reward changes weekly; change prices by hand in `packages/game-core`.
- Update: `git pull && npm install --omit=dev && npm test && sudo systemctl restart volta` (a restart finishes or calls off live matches cleanly).
