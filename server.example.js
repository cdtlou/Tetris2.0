/* Example Express server for PayPal Checkout integration
 * - Install: npm install express node-fetch dotenv
 * - Set env vars: PAYPAL_CLIENT_ID, PAYPAL_SECRET
 * - Run: node server.example.js
 *
 * This is a minimal example for demo purposes. In production you must:
 * - Use HTTPS
 * - Authenticate/verify requests and associate purchases with a user account
 * - Persist fulfilled purchases server-side
 * - Handle webhooks for orders and captures
 */

const express = require('express');
const fetch = require('node-fetch');
require('dotenv').config();
const app = express();
app.use(express.json());

const PAYPAL_API = process.env.PAYPAL_ENV === 'sandbox' ? 'https://api.sandbox.paypal.com' : 'https://api.paypal.com';

async function getAccessToken(){
  const id = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_SECRET;
  const res = await fetch(`${PAYPAL_API}/v1/oauth2/token`,{
    method:'POST', headers:{ 'Authorization':'Basic '+ Buffer.from(id+':'+secret).toString('base64'), 'Content-Type':'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' });
  const data = await res.json(); return data.access_token;
}

// Accepts: { offerId }
app.post('/api/create-paypal-order', async (req, res)=>{
  try{
    const { offerId } = req.body;
    // In a real server, resolve the offerId to an amount and description, and associate it with the user
    const offers = { off_1: {price:1}, off_5:{price:5}, off_10:{price:10}, off_20:{price:20} };
    const o = offers[offerId] || offers['off_1'];
    const access = await getAccessToken();
    const orderRes = await fetch(`${PAYPAL_API}/v2/checkout/orders`, {
      method:'POST', headers: { 'Content-Type':'application/json', 'Authorization': `Bearer ${access}` },
      body: JSON.stringify({ intent: 'CAPTURE', purchase_units:[{ amount:{ currency_code:'EUR', value: String(o.price) }, description: `Achat ${o.price}€ - ${o.coins || 'pieces'}`, custom_id: offerId }] })
    });
    const order = await orderRes.json(); res.json({ orderID: order.id });
  }catch(e){ console.error(e); res.status(500).json({ error:'create-order-failed' }); }
});

// Create order and return approval/redirect URL so the client can redirect the buyer to PayPal
app.post('/api/create-paypal-order-redirect', async (req, res)=>{
  try{
    const { offerId } = req.body;
    const offers = { off_1: {price:1}, off_5:{price:5}, off_10:{price:10}, off_20:{price:20} };
    const o = offers[offerId] || offers['off_1'];
    const access = await getAccessToken();
    const orderRes = await fetch(`${PAYPAL_API}/v2/checkout/orders`, {
      method:'POST', headers: { 'Content-Type':'application/json', 'Authorization': `Bearer ${access}` },
      body: JSON.stringify({ intent: 'CAPTURE', purchase_units:[{ amount:{ currency_code:'EUR', value: String(o.price) }, description: `Achat ${o.price}€ - ${o.coins || 'pieces'}`, custom_id: offerId }], application_context: { return_url: (process.env.FRONTEND_URL || 'http://localhost:3000') + '/paypal/return', cancel_url: (process.env.FRONTEND_URL || 'http://localhost:3000') + '/paypal/cancel' } })
    });
    const order = await orderRes.json();
    // find approval link
    const approveLink = order.links && order.links.find(l=>l.rel==='approve');
    res.json({ approvalUrl: approveLink ? approveLink.href : null, order });
  }catch(e){ console.error(e); res.status(500).json({ error:'create-order-redirect-failed' }); }
});

// PayPal redirects buyers back to /paypal/return?token=<ORDER_ID>
app.get('/paypal/return', async (req, res)=>{
  try{
    const orderID = req.query.token;
    if(!orderID) return res.status(400).send('Missing token');
    const access = await getAccessToken();
    const capRes = await fetch(`${PAYPAL_API}/v2/checkout/orders/${orderID}/capture`, { method:'POST', headers:{ 'Content-Type':'application/json','Authorization':`Bearer ${access}` } });
    const cap = await capRes.json();
    const status = cap.status || (cap.purchase_units && cap.purchase_units[0] && cap.purchase_units[0].payments && cap.purchase_units[0].payments.captures && cap.purchase_units[0].payments.captures[0] && cap.purchase_units[0].payments.captures[0].status);
    if(status === 'COMPLETED'){
      // Determine coins to award (in a real server, map order to an offer and store transaction)
      const coins = 100; // default example
      // redirect back to frontend with coins as query param
      const frontend = process.env.FRONTEND_URL || 'http://localhost:3000';
      return res.redirect(`${frontend}/?paypal_success=1&coins=${coins}`);
    }
    return res.status(400).send('Payment not completed');
  }catch(e){ console.error(e); res.status(500).send('Capture failed'); }
});

app.get('/paypal/cancel', (req,res)=>{ const frontend = process.env.FRONTEND_URL || 'http://localhost:3000'; res.redirect(frontend + '?paypal_cancel=1'); });

// Accepts { orderID, offerId }
app.get('/api/ping', (req,res)=>{ res.json({ ok:true, time: Date.now() }); });

app.post('/api/capture-paypal-order', async (req, res)=>{
  try{
    const { orderID, offerId } = req.body;
    const access = await getAccessToken();
    const capRes = await fetch(`${PAYPAL_API}/v2/checkout/orders/${orderID}/capture`, { method:'POST', headers:{ 'Content-Type':'application/json','Authorization':`Bearer ${access}` } });
    const cap = await capRes.json();
    // Inspect cap to ensure status COMPLETED
    const status = cap.status || (cap.purchase_units && cap.purchase_units[0] && cap.purchase_units[0].payments && cap.purchase_units[0].payments.captures && cap.purchase_units[0].payments.captures[0] && cap.purchase_units[0].payments.captures[0].status);
    if(status === 'COMPLETED'){
      // Try to read custom_id from the captured order so we know which offer was purchased
      let resolvedOfferId = offerId;
      try{ if(!resolvedOfferId && cap.purchase_units && cap.purchase_units[0] && cap.purchase_units[0].custom_id) resolvedOfferId = cap.purchase_units[0].custom_id; }catch(e){}
      const mapping = { off_1:100, off_5:600, off_10:1300, off_20:3000 };
      const coins = mapping[resolvedOfferId] || mapping[offerId] || 100;
      // TODO: Persist transaction, verify it's not duplicated, associate with user
      return res.json({ status: 'COMPLETED', coins });
    }
    return res.status(400).json({ status: 'NOT_COMPLETED', details: cap });
  }catch(e){ console.error(e); res.status(500).json({ error:'capture-failed' }); }
});

const port = process.env.PORT || 3000; app.listen(port, ()=> console.log('PayPal demo server listening on', port));