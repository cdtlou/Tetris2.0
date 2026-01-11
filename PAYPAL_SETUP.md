PayPal integration (example)

This project contains a simple example to integrate PayPal Checkout and award in-game coins when a purchase completes.

WARNING / SECURITY
- Never store PayPal secret(s) in client-side code.
- Always host server endpoints on HTTPS and verify/capture orders server-side.
- Persist transactions server-side and prevent duplicate fulfillment.

Quick steps (development)
1. Create PayPal REST app (developer.paypal.com) and get your Client ID and Secret (use Sandbox for testing).
2. Copy `server.example.js` to `server.js` and `npm install express node-fetch dotenv`.
3. Create a `.env` file with:
   PAYPAL_CLIENT_ID=your_client_id
   PAYPAL_SECRET=your_secret
   PAYPAL_ENV=sandbox
4. Run server: `node server.js` (exposed on port 3000 by default). Ensure it's reachable from your frontend.
5. Update `index.html` PayPal SDK script tag: replace `YOUR_PAYPAL_CLIENT_ID` with your client id.
6. Test flow: click an offer, follow PayPal checkout, complete payment — the server will capture the order and return awarded coins, and the client will credit the coins and animate the wallet.

Production notes
- Use proper user authentication and associate purchases with user accounts.
- Persist transactions and verify status to avoid replays.
- Consider verifying payment via webhooks for final confirmation.
- Use PayPal webhooks and reconcile on server side.

If you want, I can scaffold the server as a small Express app for your environment (add endpoints to verify authentication and persist transactions).