# Paystack for Fourside

What the code already does: checkout (`/api/pay/start`), the signed webhook (`/api/pay/webhook`), the return page (`/pay/done`), a check with Paystack for any payment still waiting after a minute, prices per currency, plans and MW bundles, refunds taking MW back. Payments stay switched off until `PAYSTACK_SECRET_KEY` is set.

## What you do

1. **Make the account.** paystack.com → Create account. Choose the business type:
   - **Starter business** if you have no CAC registration yet: a government ID (NIN slip, voter's card, driver's licence or passport), your BVN and a personal bank account, all in the same name. Collections are capped (₦8,000,000 at the time of writing); payments pause at the cap until you upgrade.
   - **Registered business** with a CAC business name (BN): certificate, BN number, Form CAC BN 1, owner details, proof of address. A company (RC) needs more (memorandum, TIN, status report, directors). Every director's BVN is checked. No cap.
   - You can start as a starter business and upgrade later in Compliance → Profile.
2. **Fill in compliance** (Dashboard → Compliance): business description ("online football management game; sells in-game coins and monthly plans"), website (your domain with the Terms and Privacy pages live), support email, settlement bank account.
3. **Test mode first.** Settings → API Keys & Webhooks:
   - copy the **Test Secret Key** (`sk_test_...`) into `.env` as `PAYSTACK_SECRET_KEY=`;
   - set the **Test Webhook URL** to `https://YOUR-DOMAIN/api/pay/webhook`;
   - leave the callback URL empty (Fourside sends `/pay/done` with every payment).
4. **Set the rest of `.env`:** `PUBLIC_URL=https://YOUR-DOMAIN`, `PAYSTACK_CURRENCIES=NGN`, `COOKIE_SECURE=1`, `TRUST_PROXY=1`. Restart the server.
5. **Try it:** game menu → Plans → buy 500 MW. Pay with a Paystack test card (listed in Paystack's docs under "Test payments"). You should land on `/pay/done`, see the MW, and see the payment on the owner page (Money tab).
6. **Go live** once Paystack approves you: copy the **Live Secret Key** (`sk_live_...`), set the **Live Webhook URL** to the same address, restart. Make one real ₦500 purchase, then refund it from the Paystack dashboard and check the MW are taken back.
7. **Never** paste a secret key in chat, email, GitHub or the bot's files. If one leaks, roll it in the dashboard (Settings → API Keys → generate new) and update `.env`.

## Dollars and other countries

- USD for a Nigerian business needs Paystack's approval and a USD settlement account; when it's on, set `PAYSTACK_CURRENCIES=NGN,USD`.
- GHS, ZAR and KES need a Paystack business registered in Ghana, South Africa or Kenya.

## If something goes wrong

- Owner page → Money: "Waiting or failed" and "amount mismatches". A mismatch means the amount Paystack reports differs from the price: nothing is given, check it in the Paystack dashboard.
- A player says they paid but got nothing: find the reference in the Paystack dashboard; the server re-checks waiting payments every minute.
