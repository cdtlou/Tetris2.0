// Tetris Web — minimal mais fonctionnel
// FR: Implémente détection plateforme, écran de chargement, lobby, paramètres, boutique et gameplay

const $ = id => document.getElementById(id);

// Lightweight debug logger (console + loading status)
function appendDebug(msg){ const now = new Date().toLocaleTimeString(); const line = `[${now}] ${msg}`; console.log(line); const s = $('loading-status'); if(s) s.textContent = msg; }
// note: debug overlay removed — functions for dump/reset exist but are not exposed via UI
function resetLocalData(){ ['tetris-settings','tetris-shop','tetris-stats','tetris-daily-claimed'].forEach(k=> localStorage.removeItem(k)); console.log('Local storage reset via resetLocalData()'); location.reload(); }
function dumpState(){ try{ console.log('settingsData:', settingsData); console.log('shopData:', shopData); console.log('stats:', stats); }catch(e){ console.log('dumpState failed', e); } }

// Éléments
const loading = $('loading');
const lobby = $('lobby');
const settings = $('settings');
const shop = $('shop');
const credits = $('credits');
const gameScreen = $('game-screen');
const canvas = $('game-canvas');
const ctx = canvas.getContext('2d');

const btnPlay = $('btn-play');
const btnSettings = $('btn-settings');
const btnShop = $('btn-shop');
const btnCredits = $('btn-credits');
const btnBack = $('btn-back-lobby');
const btnBack2 = $('btn-back-lobby-2');
const btnBack3 = $('btn-back-lobby-3');
const btnSaveSettings = $('btn-save-settings');
const btnExit = $('btn-exit');
const coinCount = $('coin-count');
const lobbyScore = $('lobby-score');

const touchControls = $('touch-controls');
const touchLeft = $('touch-left');
const touchRight = $('touch-right');
const touchRotate = $('touch-rotate');
const touchDown = $('touch-down');
const touchDrop = $('touch-drop');

// State
let isMobile = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
let settingsData = JSON.parse(localStorage.getItem('tetris-settings')||'{}');
window.settingsData = settingsData; // accessible globalement pour helpers / audio
let shopData = JSON.parse(localStorage.getItem('tetris-shop')||'{}');
let stats = JSON.parse(localStorage.getItem('tetris-stats')||'{}');
if(!stats.coins) stats.coins = 0;
if(!stats.xp) stats.xp = 0;

coinCount.textContent = stats.coins;
if(lobbyScore) lobbyScore.textContent = stats.lastScore || 0;
if($('xp-total-val')) $('xp-total-val').textContent = stats.xp;

// Default control mappings (normalized keys like 'Space' and 'ArrowLeft')
const DEFAULT_CONTROLS = {
  // PC (fr) defaults: Q (gauche), D (droite), Z (tourner horaire), F (tourner anti-horaire), S (soft drop), Espace (hard drop)
  left: 'q',
  right: 'd',
  rotate: 'z',
  rotateCCW: 'f',
  softDrop: 's',
  hardDrop: 'Space'
};
// ensure settings has controls saved
settingsData.controls = settingsData.controls || Object.assign({}, DEFAULT_CONTROLS);

// Asset loading with retries and background re-tries
let assetsLoaded = false;
let assetsSkip = false;
let loadAttempts = 0;
const MAX_LOAD_ATTEMPTS = 3;
let loadRetryInterval = null;

function setLoadingStatus(text){ const s=$('loading-status'); if(s) s.textContent = text; }

async function attemptLoadOnce(){
  // Simulated load attempt — keep same simulated behavior but allow fail
  return new Promise((resolve)=>{
    try{
      const loader = loading && loading.querySelector ? loading.querySelector('.loader') : null;
      if(!loader){ appendDebug('attemptLoadOnce: missing loader element — consider it OK'); resolve(true); return; }
      let progress = 0; loader.textContent = 'Chargement… 0%';
      const iv = setInterval(()=>{
        progress += 25;
        loader.textContent = `Chargement… ${progress}% (tentative ${loadAttempts}/${MAX_LOAD_ATTEMPTS})`;
        if(progress>=100){ clearInterval(iv); setTimeout(()=>{ loader.textContent='Prêt !'; resolve(true); }, 200); }
      }, 220);
      // fail if it takes too long (5s)
      setTimeout(()=>{ clearInterval(iv); appendDebug('attemptLoadOnce: timeout'); resolve(false); }, 5200);
    }catch(e){ appendDebug('attemptLoadOnce: exception ' + e); resolve(false); }
  });
}

function startBackgroundRetries(){
  if(loadRetryInterval) return; // already running
  appendDebug('Background retry: starting, tentatives régulières activées');
  loadRetryInterval = setInterval(async ()=>{
    if(assetsLoaded || assetsSkip) return;
    loadAttempts++;
    setLoadingStatus(`Réessai automatique (${loadAttempts})`);
    const ok = await attemptLoadOnce();
    if(ok){ assetsLoaded = true; appendDebug('Background retry: assets chargés'); setLoadingStatus('Prêt !'); clearInterval(loadRetryInterval); loadRetryInterval = null; onAssetsReady(); }
    else { appendDebug('Background retry: tentative échouée'); }
  }, 10000);
}

async function loadAssets(){
  try{
    loadAttempts = 1;
    setLoadingStatus(`Chargement (tentative ${loadAttempts}/${MAX_LOAD_ATTEMPTS})`);
    const ok = await attemptLoadOnce();
    if(ok){ assetsLoaded = true; appendDebug('loadAssets: réussi (première tentative)'); setLoadingStatus('Prêt !'); return true; }
    // multiple immediate attempts
    while(loadAttempts < MAX_LOAD_ATTEMPTS && !assetsLoaded && !assetsSkip){
      loadAttempts++;
      setLoadingStatus(`Chargement (tentative ${loadAttempts}/${MAX_LOAD_ATTEMPTS})`);
      appendDebug(`loadAssets: tentative ${loadAttempts}`);
      const ok2 = await attemptLoadOnce(); if(ok2){ assetsLoaded = true; setLoadingStatus('Prêt !'); appendDebug('loadAssets: réussi'); return true; }
    }
    // if reached here, we failed the immediate attempts — enable background retry (but keep showing loading)
    appendDebug('loadAssets: échec des tentatives immédiates — activation du réessaie en arrière-plan');
    setLoadingStatus('Chargement bloqué — réessai automatique activé');
    startBackgroundRetries();
    return false;
  }catch(err){ appendDebug('loadAssets: erreur ' + err); startBackgroundRetries(); return false; }
}

function skipLoading(){ assetsSkip = true; appendDebug('skipLoading: user forced lobby'); try{ show(lobby); }catch(e){} }
const btnSkip = $('btn-skip-loading'); if(btnSkip){ btnSkip.addEventListener('click', skipLoading); }

// Global error handlers to avoid infinite loading on uncaught errors
window.addEventListener('error', (ev)=>{
  try{ console.error('Global error caught:', ev.error || ev.message); appendDebug('Global error: ' + (ev.error && ev.error.stack ? ev.error.stack : (ev.message||'unknown'))); if(!assetsLoaded) setLoadingStatus('Erreur détectée, réessai en arrière-plan'); startBackgroundRetries(); show(lobby); }catch(e){ console.error(e); }
});
window.addEventListener('unhandledrejection', (ev)=>{
  try{ console.error('Unhandled promise rejection:', ev.reason); appendDebug('Unhandled rejection: ' + (ev.reason && ev.reason.stack ? ev.reason.stack : JSON.stringify(ev.reason))); if(!assetsLoaded) setLoadingStatus('Erreur asynchrone détectée, réessai en arrière-plan'); startBackgroundRetries(); show(lobby); }catch(e){ console.error(e); }
});

function onAssetsReady(){
  // called when assets are successfully loaded (either immediate or background)
  // if we are still on loading screen and user didn't skip, move to lobby
  appendDebug('onAssetsReady: assets prêt');
  if(!assetsSkip){ try{ show(lobby); }catch(e){} }
  // update UI bits that rely on assets
  try{ renderShop(); renderLocker(); updateSkinPreview(); playEquippedMusic(); }catch(e){ appendDebug('onAssetsReady: update UI failed ' + e); }
}

// Wire debug overlay controls (safe if elements not present)


// Small audio helper (oscillator beeps)
class FX {
  constructor(){
    this.ctx = null;
    this.musicGain = 0.2;
    this.fxGain = 0.4;
  }
  init(){
    if(this.ctx) return;
    this.ctx = new (window.AudioContext||window.webkitAudioContext)();
  }
  beep(freq=440,dur=0.06,vol=0.2){
    if(!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type='sine'; o.frequency.value = freq;
    const fxVol = (window.settingsData && window.settingsData.fxVolume!=null) ? window.settingsData.fxVolume : 0.7;
    g.gain.value = vol * fxVol;
    o.connect(g); g.connect(this.ctx.destination);
    o.start(); setTimeout(()=>{ o.stop(); }, dur*1000);
  }

  playDefeat(){
    // short descending jingle for defeat
    if(!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [880, 660, 440];
    notes.forEach((f, i)=>{
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = f;
      const fxVol = (window.settingsData && window.settingsData.fxVolume!=null) ? window.settingsData.fxVolume : 0.7;
      g.gain.value = 0.08 * fxVol * (1 - i*0.18);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(now + i*0.08);
      o.stop(now + i*0.08 + 0.12);
    });
    // a short low 'thud' after the jingle
    const o2 = this.ctx.createOscillator(); const g2 = this.ctx.createGain();
    o2.type = 'sine'; o2.frequency.value = 120; g2.gain.value = 0.12 * ((window.settingsData && window.settingsData.fxVolume!=null) ? window.settingsData.fxVolume : 0.7);
    o2.connect(g2); g2.connect(this.ctx.destination);
    o2.start(now + 0.34); o2.stop(now + 0.60);
  }
}
const fx = new FX();

// App navigation
function show(el){
  // hide any modal overlays (game-over) to prevent accidental blocking
  const go = $('game-over'); if(go){ go.classList.add('hidden'); go.setAttribute('aria-hidden','true'); go.style.display='none'; }
  [loading, lobby, settings, shop, credits, gameScreen, locker].forEach(e=>e.classList.add('hidden'));
  // remove focus from any active element to avoid accidental re-triggering (e.g., apply buttons)
  try{ if(document.activeElement && document.activeElement instanceof HTMLElement) document.activeElement.blur(); }catch(e){}
  el.classList.remove('hidden');
  console.log('Showing screen:', el.id);
  // animate lobby entry
  if(el===lobby){
    el.classList.add('animate-in');
    const buttons = el.querySelectorAll('.menu-btn');
    buttons.forEach((b,i)=> { b.style.opacity=0; b.style.transform='translateY(12px)'; setTimeout(()=>{ b.style.transition='transform .45s cubic-bezier(.2,.9,.3,1), opacity .45s'; b.style.opacity='1'; b.style.transform='translateY(0)'; }, 120 + i*90); });
    // subtle pulse on hero bars
    const bars = el.querySelector('.hero-bars'); if(bars){ bars.style.transform='scaleX(0.96)'; bars.style.transition='transform .35s ease'; setTimeout(()=>{ bars.style.transform='scaleX(1)'; }, 160); }
    setTimeout(()=> el.classList.remove('animate-in'), 1400);
    try{ updateLobbyStatsUI(); }catch(e){}
  }
}

// Init
async function init(){
  console.log('init: start');
  show(loading);
  try{
    // load assets with watchdog
    console.log('init: loading assets...');
    const loadWatch = setTimeout(()=>{ console.warn('init: loadAssets timeout — forcing lobby'); alert('Le chargement prend trop de temps. On passe au lobby.'); show(lobby); }, 8000);
    await loadAssets(); clearTimeout(loadWatch);
    console.log('init: assets loaded');

    // init audio
    fx.init();
    // resume audio on first gesture (required by some browsers)
    document.addEventListener('pointerdown', ()=>{ if(fx.ctx && fx.ctx.state==='suspended') fx.ctx.resume(); }, {once:true});
    // apply settings defaults
    applySettingsToUI();
    // ensure game over overlay hidden at startup
    const go = $('game-over'); if(go) { go.classList.add('hidden'); go.setAttribute('aria-hidden','true'); go.style.display='none'; }
    // show lobby
    show(lobby);
    // Force play button placement inline to avoid CSS conflicts in some browsers
    try{ if(btnPlay){ btnPlay.style.position='fixed'; btnPlay.style.left='18px'; btnPlay.style.bottom='18px'; btnPlay.style.width='140px'; btnPlay.style.height='140px'; btnPlay.style.zIndex='30000'; btnPlay.style.display='inline-flex'; btnPlay.style.alignItems='center'; btnPlay.style.justifyContent='center'; } }catch(e){}
    console.log('init: done — lobby shown');
  }catch(err){
    console.error('init: failed', err);
    alert('Une erreur est survenue lors de l\'initialisation. Passage au lobby.');
    show(lobby);
  }
}

// UI wiring
if(btnPlay){ btnPlay.addEventListener('click', (e)=>{
  try{
    e.preventDefault(); e.stopPropagation(); btnPlay.blur(); btnPlay.focus();
    const go = $('game-over'); if(go){ go.classList.add('hidden'); go.setAttribute('aria-hidden','true'); go.style.display='none'; }
    console.log('Play clicked — overlay hidden and starting game');
    startGame();
  }catch(err){
    console.error('Error during Play click handler:', err);
    alert('Impossible de démarrer la partie — une erreur est survenue. Ouvre la console (F12) et copie l\'erreur ici.');
  }
}); } else { console.warn('btnPlay element not found — Play disabled'); }
btnSettings.addEventListener('click', ()=> show(settings));
btnShop.addEventListener('click', ()=> openShop());
btnCredits.addEventListener('click', ()=> { openCredits(); });

// --- Credits / Offers / Daily reward ---

let dailyTimer = null;

function normalizeKey(k){ if(!k) return ''; if(k===' ' || k==='Spacebar') return 'Space'; return k; }
function prettyKey(k){ if(!k) return '-'; if(k==='Space') return 'Espace'; if(k==='Escape') return 'Échap'; if(k==='Enter') return 'Entrée'; if(k==='ArrowLeft') return '←'; if(k==='ArrowRight') return '→'; if(k==='ArrowUp') return '↑'; if(k==='ArrowDown') return '↓'; if(k==='Shift') return 'Maj'; if(k==='Control' || k==='Ctrl') return 'Ctrl'; if(k==='Alt') return 'Alt'; if(k==='Backspace') return 'Retour'; return (k.length===1? k.toUpperCase() : k); }

function renderControlsUI(){
  const container = $('control-list'); if(!container) return; container.innerHTML='';
  const actions = [
    {key:'left', label:'Gauche'},
    {key:'right', label:'Droite'},
    {key:'rotate', label:'Tourner (horaire)'},
    {key:'rotateCCW', label:'Tourner (anti-horaire)'},
    {key:'softDrop', label:'Descendre (soft drop)'},
    {key:'hardDrop', label:'Chute instantanée (hard drop)'}
  ];
  actions.forEach(a=>{
    const tr = document.createElement('div'); tr.className='key-row';
    tr.innerHTML = `<div class="act">${a.label}</div><div class="key-val">${prettyKey(settingsData.controls[a.key]||'')}</div><div><button class="key-btn" data-action="${a.key}">Modifier</button></div>`;
    const btn = tr.querySelector('.key-btn');
    btn.addEventListener('click', ()=> startListening(a.key, btn));
    container.appendChild(tr);
  });
}

function startListening(action, btn){
  btn.textContent = 'Appuyez sur une touche…'; btn.classList.add('listening');
  const onKey = (e)=>{
    if(e.key === 'Escape'){ btn.textContent='Annulé'; btn.classList.remove('listening'); setTimeout(()=> renderControlsUI(), 220); window.removeEventListener('keydown', onKey); return; }
    const k = normalizeKey(e.key);
    settingsData.controls[action] = k;
    saveSettings();
    window.removeEventListener('keydown', onKey);
    renderControlsUI();
  };
  window.addEventListener('keydown', onKey);
}

function resetControlsToDefaults(){ settingsData.controls = Object.assign({}, DEFAULT_CONTROLS); saveSettings(); renderControlsUI(); }



// Real-payments flow: uses server endpoints to create/capture PayPal orders
// Server must implement POST /api/create-paypal-order { offerId }
// and POST /api/capture-paypal-order { orderID, offerId }
// offers removed; buyOffer disabled by request
function buyOffer(o, sourceEl){ console.log('buyOffer called but offers are disabled.'); openPurchaseModal({ id: o.id, name: o.label, price: o.price, coins: o.coins, type: 'offer' }, sourceEl); }

// helper to render PayPal buttons for the active modal offer
function setModalStatus(msg='', isError=false){ try{ const s = $('pm-status'); if(!s) return; s.textContent = msg; s.style.color = isError ? '#ff8a80' : '#ffd54f'; }catch(e){ console.log('setModalStatus failed', e); } }

function renderPaypalButtonsForOffer(offer){
  const container = $('paypal-buttons-container'); if(!container) return; container.innerHTML = '';
  setModalStatus('');
  // Check running from file:// (common local dev mistake)
  if(window.location.protocol === 'file:'){
    setModalStatus('Servez le dossier via HTTP (ex: `npx http-server`) pour activer le paiement.', true); return;
  }
  // Wait for the PayPal SDK to be available
  if(!window.paypal){ const warn = document.createElement('div'); warn.textContent = 'Le paiement PayPal n\'est pas disponible pour le moment.'; container.appendChild(warn); setModalStatus('SDK PayPal introuvable: vérifiez le Client ID dans index.html', true); return; }

  setModalStatus('Initialisation des boutons PayPal…');
  // Render PayPal Buttons, using server endpoints
  window.paypal.Buttons({
    createOrder: function(data, actions){
      setModalStatus('Contact du serveur pour créer la commande…');
      // call server to create an order
      return fetch('/api/create-paypal-order', {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ offerId: offer.id })
      }).then(res=>res.json()).then(data=>{
        if(data && data.orderID){ setModalStatus('Commande créée, prêt pour le paiement.'); return data.orderID; }
        throw new Error(JSON.stringify(data || 'Failed to create order'));
      }).catch(e=>{ setModalStatus('Erreur création commande: '+(e.message||e), true); console.log('createOrder failed', e); throw e; });
    },
    onApprove: function(data, actions){
      setModalStatus('Capture en cours…');
      // capture on server
      return fetch('/api/capture-paypal-order', {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ orderID: data.orderID, offerId: offer.id })
      }).then(res=>res.json()).then(result=>{
        if(result && result.status === 'COMPLETED'){
          // award coins as specified by server
          const awarded = result.coins || offer.coins || 0;
          stats.coins = (stats.coins||0) + awarded; localStorage.setItem('tetris-stats', JSON.stringify(stats)); coinCount.textContent = stats.coins;
          // animate coins
          animateFlyingCoins(window._pmSource || null, Math.min(20, Math.max(6, Math.round(awarded/10))));
          const walletEl = document.querySelector('.wallet'); if(walletEl){ walletEl.classList.add('pulse-success'); setTimeout(()=> walletEl.classList.remove('pulse-success'), 640); }
          closePurchaseModal(); setModalStatus('Paiement réussi !'); alert(`Paiement réussi: +${awarded} pièces !`);
        } else {
          setModalStatus('Le paiement n\'a pas pu être confirmé.', true); alert('Le paiement n\'a pas pu être confirmé.');
        }
      }).catch(e=>{ setModalStatus('Erreur lors de la capture du paiement.', true); console.log('capture failed', e); alert('Erreur lors de la capture du paiement.'); });
    },
    onError: function(err){ setModalStatus('Erreur du module de paiement PayPal.', true); console.log('PayPal Buttons error', err); alert('Erreur du module de paiement PayPal.'); }
  }).render('#paypal-buttons-container');
}

// If the frontend was redirected back by the server with paypal_success, award coins from URL
(function handlePayPalRedirect(){
  try{
    const qs = new URLSearchParams(window.location.search);
    if(qs.get('paypal_success')){
      const coins = parseInt(qs.get('coins')||'0',10);
      if(coins>0){ stats.coins = (stats.coins||0) + coins; localStorage.setItem('tetris-stats', JSON.stringify(stats)); // update UI
        if($('wallet-count-num')) $('wallet-count-num').textContent = stats.coins;
        animateFlyingCoins(null, Math.min(20, Math.max(6, Math.round(coins/10))));
        const w = document.querySelector('.wallet'); if(w){ w.classList.add('pulse-success'); setTimeout(()=> w.classList.remove('pulse-success'), 640); }
        alert(`Paiement reçu : +${coins} pièces !`);
      }
      // remove query params to avoid reprocessing
      const url = new URL(window.location.href); url.searchParams.delete('paypal_success'); url.searchParams.delete('coins'); window.history.replaceState({}, document.title, url.toString());
    }
    if(qs.get('paypal_cancel')){ alert('Paiement annulé.'); const url = new URL(window.location.href); url.searchParams.delete('paypal_cancel'); window.history.replaceState({}, document.title, url.toString()); }
  }catch(e){ console.log('handlePayPalRedirect failed', e); }
})();

function openCredits(){
  updateDailyUI(); show(credits);
}

function getLocalDateString(d){ // YYYY-MM-DD
  const y=d.getFullYear(); const m=String(d.getMonth()+1).padStart(2,'0'); const day=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${day}`;
}

function nextMidnight(){ const now=new Date(); const t=new Date(now); t.setHours(24,0,0,0); return t; }

function updateDailyUI(){
  const claimBtn = $('btn-claim-daily'); const countdown = $('daily-countdown'); const info = $('daily-info');
  const last = localStorage.getItem('tetris-daily-claimed');
  const today = getLocalDateString(new Date());
  const amount = 50; // daily amount in pieces
  if(last === today){ // already claimed today
    if(claimBtn) { claimBtn.disabled=true; claimBtn.textContent = `Réclamé (+${amount} pièces)`; }
    if(info) info.innerHTML = `Réclamé aujourd\'hui — <strong>+${amount} pièces</strong>`;
  } else {
    if(claimBtn){ claimBtn.disabled=false; claimBtn.textContent = `Réclamer (+${amount} pièces)`; }
    if(info) info.innerHTML = `Non réclamé aujourd\'hui — <strong>+${amount} pièces</strong>`; }
  // setup countdown
  if(dailyTimer) clearInterval(dailyTimer);
  dailyTimer = setInterval(()=>{
    const now = new Date(); const nm=nextMidnight(); const diff = nm - now; if(diff<=0) { // reset
      localStorage.removeItem('tetris-daily-claimed'); updateDailyUI(); return; }
    const h = String(Math.floor(diff/3600000)).padStart(2,'0'); const m = String(Math.floor((diff%3600000)/60000)).padStart(2,'0'); const s = String(Math.floor((diff%60000)/1000)).padStart(2,'0'); if(countdown) countdown.textContent = `${h}:${m}:${s}`;
  }, 1000);
}

function claimDaily(){
  const last = localStorage.getItem('tetris-daily-claimed'); const today = getLocalDateString(new Date());
  if(last === today){ alert('Tu as déjà réclamé le cadeau aujourd\'hui.'); return; }
  // grant free reward (e.g., 50 coins)
  const amount = 50; stats.coins += amount; localStorage.setItem('tetris-stats', JSON.stringify(stats)); coinCount.textContent = stats.coins;
  localStorage.setItem('tetris-daily-claimed', today);
  updateDailyUI(); alert(`Cadeau quotidien: +${amount} pièces !`);
}

const claimBtn = $('btn-claim-daily'); if(claimBtn) claimBtn.addEventListener('click', ()=> claimDaily());
btnBack.addEventListener('click', ()=> show(lobby));
btnBack2.addEventListener('click', ()=> show(lobby));
btnBack3.addEventListener('click', ()=> show(lobby));
btnSaveSettings.addEventListener('click', ()=> { saveSettings(); show(lobby);} );
btnExit.addEventListener('click', ()=> { stopGame(); show(lobby); });

// Game over / retry handlers
const btnRetry = $('btn-retry');
const btnQuit = $('btn-quit');
if(btnRetry) btnRetry.addEventListener('click', ()=>{ const go = $('game-over'); if(go){ go.classList.add('hidden'); go.setAttribute('aria-hidden','true'); go.style.display='none'; } startGame(); });
if(btnQuit) btnQuit.addEventListener('click', ()=>{ const go = $('game-over'); if(go){ go.classList.add('hidden'); go.setAttribute('aria-hidden','true'); go.style.display='none'; } stopGame(); show(lobby); });

// ESC to close game-over overlay and return to lobby (quick escape)
window.addEventListener('keydown', (e)=>{
  if(e.key === 'Escape'){
    const go = $('game-over'); if(go && !go.classList.contains('hidden')){ go.classList.add('hidden'); go.setAttribute('aria-hidden','true'); stopGame(); show(lobby); }
  }
});

function showGameOver(){
  // do not show overlay immediately on start; require a short grace period or a first interaction
  if(!allowGameOver){ console.log('Game over suppressed (early).'); console.trace(); return; }
  gameRunning=false; allowGameOver = false;
  if(dropTimer){ clearInterval(dropTimer); dropTimer = null; }
  // stop background music on game over
  try{ stopEquippedMusic(); }catch(e){ console.warn('stopEquippedMusic failed', e); }
  // store last score and refresh lobby stats
  stats.lastScore = score; localStorage.setItem('tetris-stats', JSON.stringify(stats));
  try{ updateLobbyStatsUI(); }catch(e){}
  // play defeat jingle and shake canvas, then show overlay
  try{ fx.playDefeat(); canvas.classList.add('shake'); canvas.addEventListener('animationend', ()=> canvas.classList.remove('shake'), {once:true}); }catch(e){ console.warn(e); }
  setTimeout(()=>{
    const go = $('game-over'); const goScore = $('go-score'); if(goScore) goScore.textContent = score;
    show(gameScreen);
    if(go){ go.style.display = ''; go.classList.remove('hidden'); go.setAttribute('aria-hidden','false'); console.log('Game over overlay shown'); console.trace(); }
    if(isMobile) touchControls.classList.add('hidden');
  }, 380);
}

// Touch controls visibility handled on game start/stop (shown only while playing)
// (kept hidden by default)

// Settings persistence
function applyTheme(){
  const theme = settingsData.theme || 'default';
  document.body.classList.remove('theme-dark','theme-fortnite');
  if(theme === 'dark') document.body.classList.add('theme-dark');
  if(theme === 'fortnite') document.body.classList.add('theme-fortnite');
}

function applySettingsToUI(){
  $('music-volume').value = settingsData.musicVolume ?? 0.5;
  $('fx-volume').value = settingsData.fxVolume ?? 0.7;
  $('language').value = settingsData.lang ?? 'fr';
  $('theme').value = settingsData.theme ?? 'default';
  // Music enabled toggle (default true)
  if(typeof settingsData.musicEnabled === 'undefined') settingsData.musicEnabled = true;
  const mEn = $('music-enabled'); if(mEn) mEn.checked = !!settingsData.musicEnabled;
  // Default behavior: standard Tetris feel (no advanced sliders shown)
  // Use classic defaults (no fall-speed slider)
  settingsData.fallSpeedMultiplier = 1.0;
  settingsData.softDropMultiplier = settingsData.softDropMultiplier ?? 20; // strong soft drop as in classic
  SOFT_DROP_MULT = settingsData.softDropMultiplier;
  // ensure controls exist
  settingsData.controls = settingsData.controls || Object.assign({}, DEFAULT_CONTROLS);
  // sync selected skin to runtime
  selectedSkin = settingsData.selectedSkin || null;
  applyTheme();
  // render controls UI (keybindings)
  renderControlsUI();
  const resetBtn = $('btn-reset-controls'); if(resetBtn){ resetBtn.addEventListener('click', ()=>{ resetControlsToDefaults(); }); }
  // wire reset visuals button
  const resetVis = $('btn-reset-visuals'); if(resetVis){ resetVis.addEventListener('click', ()=>{ resetVisualsToDefaults(); }); }
  // ensure touch controls default to bottom layout
  touchControls.classList.remove('layout-sides');
  // update drop interval for the current level
  updateDropInterval();
}
function saveSettings(){
  settingsData.musicVolume = Number($('music-volume').value);
  settingsData.fxVolume = Number($('fx-volume').value);
  settingsData.lang = $('language').value;
  settingsData.theme = $('theme').value;
  // Save only the basic options (music, fx, language, theme)
  settingsData.lang = $('language').value;
  settingsData.theme = $('theme').value;
  // Reset to classic defaults
  settingsData.fallSpeedMultiplier = 1.0;
  settingsData.softDropMultiplier = 20;
  SOFT_DROP_MULT = settingsData.softDropMultiplier;
  localStorage.setItem('tetris-settings', JSON.stringify(settingsData));
  // apply changes
  updateDropInterval();
  applyTheme();
}

// Shop
const shopItems = [
  // Popular / premium colors (30-60 pièces)
  {id:'skin-black', name:'Skin Noir', price:60, type:'skin', color:'#1f1f1f'},
  {id:'skin-purple', name:'Skin Violet', price:50, type:'skin', color:'#b388ff'},
  {id:'skin-indigo', name:'Skin Indigo', price:45, type:'skin', color:'#6572ff'},
  {id:'skin-pink', name:'Skin Rose', price:40, type:'skin', color:'#ff8a80'},
  {id:'skin-blue', name:'Skin Bleu', price:35, type:'skin', color:'#4fc3f7'},
  {id:'skin-teal', name:'Skin Sarcelle', price:32, type:'skin', color:'#26c6da'},

  // Regular / less popular colors (10-18 pièces)
  {id:'skin-red', name:'Skin Rouge', price:18, type:'skin', color:'#ff5252'},
  {id:'skin-orange', name:'Skin Orange', price:16, type:'skin', color:'#ff8a3d'},
  {id:'skin-yellow', name:'Skin Jaune', price:14, type:'skin', color:'#ffd54f'},
  {id:'skin-green', name:'Skin Vert', price:12, type:'skin', color:'#66bb6a'},
  {id:'skin-brown', name:'Skin Brun', price:12, type:'skin', color:'#a1887f'},
  {id:'skin-gray', name:'Skin Gris', price:10, type:'skin', color:'#90a4ae'},

  // Music tracks (detected from /music folder)
  {id:'music_tetris2', name:'Tetris 2 (Meloboom)', short:'Tetris2', price:150, type:'music', file:'music/tetris2 meloboom.mp3', preview:true, loop:true},
  {id:'music_theme_a', name:'Tetris Theme A (Meloboom)', short:'Theme A', price:120, type:'music', file:'music/tetris-theme-a meloboom.mp3', preview:true, loop:true},
  {id:'music_russian', name:'Tetris Russian Theme (Meloboom)', short:'Russian', price:180, type:'music', file:'music/tetris-russian-theme meloboom.mp3', preview:true, loop:true},
  {id:'music_tetris', name:'Tetris (Meloboom)', short:'Tetris', price:140, type:'music', file:'music/tetris meloboom.mp3', preview:true, loop:true},
  {id:'music_tetris_alt', name:'Tetris (Meloboom alt)', short:'TetrisAlt', price:110, type:'music', file:'music/tetris meloboom (1).mp3', preview:true, loop:true},
  {id:'music_spelled', name:'T-E-T-R-I-S (Meloboom)', short:'TETRIS', price:90, type:'music', file:'music/t-e-t-r-i-s meloboom.mp3', preview:true, loop:true},
  {id:'music_porta_rap', name:'Porta Tetris Rap (Meloboom)', short:'Porta Rap', price:200, type:'music', file:'music/porta-tetris-rap meloboom.mp3', preview:true, loop:true},
  {id:'music_backtracking', name:'Backtracking Tetris (Meloboom)', short:'Backtracking', price:160, type:'music', file:'music/backtracking-tetris meloboom.mp3', preview:true, loop:true},
];

function renderShop(){
  const container = $('shop-items'); if(!container) return; container.innerHTML='';
  const view = settingsData.shopView || (window.shopView || 'skins');

  // If view is skins, render skins only (sorted by name)
  if(view === 'skins'){
    const skins = shopItems.filter(i=>i.type==='skin').slice().sort((a,b)=> a.name.localeCompare(b.name, 'fr'));
    const h = document.createElement('h3'); h.textContent = 'Skins'; h.className='shop-section-title'; container.appendChild(h);
    if(!skins.length){ container.innerHTML = '<div class="shop-empty">Aucun skin disponible pour le moment.</div>'; return; }
    const grid = document.createElement('div'); grid.className='shop-grid';
    skins.forEach(item=>{
      const card = document.createElement('div'); card.className='shop-card'; card.style.position='relative';
      const preview = document.createElement('div'); preview.className='preview shimmer'; preview.style.background = item.color || 'linear-gradient(90deg,#222,#333)';
      const title = document.createElement('div'); title.className='title'; title.textContent = item.name;
      const meta = document.createElement('div'); meta.className='meta'; meta.textContent = 'Skin couleur';
      const priceEl = document.createElement('div'); priceEl.className='price'; priceEl.textContent = `${item.price} pièces`;
      const actions = document.createElement('div'); actions.className='card-actions';
      if(!shopData[item.id]){ const buyBtn = document.createElement('button'); buyBtn.className='buy-btn'; buyBtn.textContent = `Acheter (${item.price} pièces)`; buyBtn.addEventListener('click', ()=>{ buySkinWithCoins(item, buyBtn); }); actions.appendChild(buyBtn); }
      else { const applyBtn = document.createElement('button'); applyBtn.className='unlock'; const isActive = (settingsData.selectedSkin===item.id); applyBtn.textContent = isActive ? 'Équipé' : 'Équiper'; applyBtn.disabled = isActive; applyBtn.addEventListener('click', ()=>{ settingsData.selectedSkin = item.id; selectedSkin = item.id; localStorage.setItem('tetris-settings', JSON.stringify(settingsData)); updateSkinPreview(); renderLocker(); renderShop(); }); actions.appendChild(applyBtn); }
      card.appendChild(preview); card.appendChild(title); card.appendChild(meta); card.appendChild(priceEl); card.appendChild(actions); grid.appendChild(card);
    });
    container.appendChild(grid);
  }

  // If view is music, render music only (sorted by name)
  if(view === 'music'){
    const mus = shopItems.filter(i=>i.type==='music').slice().sort((a,b)=> a.name.localeCompare(b.name, 'fr'));
    const h2 = document.createElement('h3'); h2.textContent = 'Musique'; h2.className='shop-section-title'; container.appendChild(h2);
    if(!mus.length){ container.innerHTML = '<div class="shop-empty">Aucune musique disponible pour le moment.</div>'; return; }
    const grid2 = document.createElement('div'); grid2.className='shop-grid';
    mus.forEach(item=>{
      const card = document.createElement('div'); card.className='shop-card'; card.style.position='relative';
      const preview = document.createElement('div'); preview.className='music-preview';
      const playBtn = document.createElement('button'); playBtn.className = 'music-play-btn'; playBtn.type='button'; playBtn.textContent = '▶';
      const short = document.createElement('div'); short.className = 'music-short'; short.textContent = item.short || item.name;
      playBtn.addEventListener('click', (e)=>{ e.stopPropagation(); togglePreviewFor(item, playBtn); });
      preview.appendChild(playBtn); preview.appendChild(short);
      const title = document.createElement('div'); title.className='title'; title.textContent = item.name;
      const meta = document.createElement('div'); meta.className='meta'; meta.textContent = 'Musique';
      const priceEl = document.createElement('div'); priceEl.className='price'; priceEl.textContent = `${item.price} pièces`;
      const actions = document.createElement('div'); actions.className='card-actions';
      if(!shopData[item.id]){ const buyBtn = document.createElement('button'); buyBtn.className='buy-btn'; buyBtn.textContent = `Acheter (${item.price} pièces)`; buyBtn.addEventListener('click', ()=>{ buyMusicWithCoins(item, buyBtn); }); actions.appendChild(buyBtn); }
      else { const applyBtn = document.createElement('button'); applyBtn.className='unlock'; const isActive = (settingsData.equippedMusic===item.id); applyBtn.textContent = isActive ? 'Équipé' : 'Équiper'; applyBtn.disabled = isActive; applyBtn.addEventListener('click', ()=>{ equipMusicById(item.id); renderLocker(); renderShop(); }); actions.appendChild(applyBtn);
        if(isActive){ const badge = document.createElement('div'); badge.className='badge-active'; badge.textContent = 'Équipé'; card.appendChild(badge); }
      }
      card.appendChild(preview); card.appendChild(title); card.appendChild(meta); card.appendChild(priceEl); card.appendChild(actions); grid2.appendChild(card);
    });
    container.appendChild(grid2);
  }

  // update wallet display
  const wNum = $('wallet-count-num'); if(wNum) wNum.textContent = stats.coins || 0;
}

// Buy a skin using in-game coins
function buySkinWithCoins(item, sourceEl){
  try{
    if(!confirm(`Acheter ${item.name} pour ${item.price} pièces ?`)) return;
    const balance = stats.coins || 0;
    if(balance < item.price){ alert('Pas assez de pièces'); return; }
    stats.coins = balance - item.price;
    shopData[item.id] = true;
    localStorage.setItem('tetris-shop', JSON.stringify(shopData));
    localStorage.setItem('tetris-stats', JSON.stringify(stats));
    // animate spending from wallet to the purchase button
    animateSpendingCoins(sourceEl || null, Math.min(12, Math.max(4, Math.round(item.price/5))));
    // update UI
    const wNum = $('wallet-count-num'); if(wNum) wNum.textContent = stats.coins;
    renderShop(); renderLocker(); alert(`${item.name} débloqué !`);
  }catch(e){ console.log('buySkinWithCoins failed', e); alert('Erreur lors de l\'achat'); }
}

// ====== MUSIC support ======
let previewAudio = new Audio(); let previewPlayingId = null; const bgAudio = $('bg-audio');

function musicUrl(path){
  // encode only the filename portion to handle spaces/parentheses correctly
  try{ if(!path) return path; const parts = path.split('/'); const file = parts.pop(); return (parts.length? parts.join('/') + '/' : '') + encodeURIComponent(file); }catch(e){ return path; }
}

function togglePreviewFor(item, btn){
  try{
    // stop if same
    if(previewPlayingId === item.id){ previewAudio.pause(); previewAudio.currentTime = 0; previewPlayingId = null; btn.textContent = '▶'; return; }
    // otherwise start preview
    if(previewAudio){ previewAudio.pause(); previewAudio.currentTime = 0; }
    previewAudio = new Audio(musicUrl(item.file));
    previewAudio.volume = settingsData.musicVolume ?? 0.5;
    previewAudio.loop = false;
    previewAudio.play().then(()=>{ previewPlayingId = item.id; btn.textContent = '⏸'; }).catch(e=>{ console.log('Preview play failed', e); alert('Pré-écoute indisponible (fichier manquant ou navigateur).'); });
    // when ended, reset button
    previewAudio.onended = ()=>{ previewPlayingId = null; btn.textContent = '▶'; };
  }catch(e){ console.log('togglePreviewFor failed', e); alert('Erreur lors de la pré-écoute'); }
}

function buyMusicWithCoins(item, sourceEl){
  if(!confirm(`Acheter la piste « ${item.name} » pour ${item.price} pièces ?`)) return;
  const balance = stats.coins || 0; if(balance < item.price){ alert('Pas assez de pièces'); return; }
  stats.coins = balance - item.price; shopData[item.id] = true; localStorage.setItem('tetris-shop', JSON.stringify(shopData)); localStorage.setItem('tetris-stats', JSON.stringify(stats));
  animateSpendingCoins(sourceEl || null, Math.min(12, Math.max(4, Math.round(item.price/5))));
  const wNum = $('wallet-count-num'); if(wNum) wNum.textContent = stats.coins;
  renderShop(); renderLocker(); alert(`${item.name} débloqué !`);
  // if auto-equip preference is set (optional), equip immediately
  if(settingsData.autoEquipMusic){ equipMusicById(item.id); }
}

function equipMusicById(id){
  const item = shopItems.find(i=>i.id===id); if(!item) return; if(!shopData[id]){ alert('Tu n\'as pas débloqué cette piste.'); return; }
  settingsData.equippedMusic = id; localStorage.setItem('tetris-settings', JSON.stringify(settingsData));
  // Show HUD but DO NOT auto-play when changing equipment in menus — only play during an active game
  updateMusicHUD();
  if(gameRunning && settingsData.musicEnabled !== false){ playEquippedMusic(); } else { stopEquippedMusic(); }
  renderShop(); renderLocker();
}

function unequipMusic(){
  settingsData.equippedMusic = null; localStorage.setItem('tetris-settings', JSON.stringify(settingsData)); stopEquippedMusic(); renderShop(); renderLocker();
}

function playEquippedMusic(){
  try{
    if(!bgAudio) return;
    const eq = settingsData.equippedMusic; if(!eq){ bgAudio.pause(); bgAudio.currentTime = 0; updateMusicHUD(); return; }
    const item = shopItems.find(i=>i.id === eq && i.type === 'music'); if(!item) return;
    if(settingsData.musicEnabled === false){ updateMusicHUD(); return; }
    // prepare audio element
    bgAudio.muted = false; bgAudio.volume = settingsData.musicVolume ?? 0.5;
    // already loaded
    if(bgAudio.src && bgAudio.getAttribute('data-id') === eq){ bgAudio.volume = settingsData.musicVolume ?? 0.5; bgAudio.play().then(()=>{ window._bgPlayFailed = false; updateMusicHUD(); }).catch(e=>{ console.log('bgAudio play failed (already set)', e); window._bgPlayFailed = true; showTransientMessage('Lecture bloquée — cliquez une fois sur la page pour autoriser le son'); document.addEventListener('click', tryResumeAudio, {once:true}); }); return; }
    // set new source
    bgAudio.src = musicUrl(item.file); bgAudio.setAttribute('data-id', eq); bgAudio.loop = !!item.loop; bgAudio.volume = settingsData.musicVolume ?? 0.5;
    // helpful debug: attach onerror to surface loading problems
    bgAudio.onerror = (ev)=>{ console.log('bgAudio load error', ev, 'src=', bgAudio.src); showTransientMessage('Erreur: impossible de charger le fichier audio', 2600); };
    bgAudio.play().then(()=>{ window._bgPlayFailed = false; updateMusicHUD(); }).catch(e=>{ console.log('bgAudio play failed', e, 'src=', bgAudio.src); window._bgPlayFailed = true; showTransientMessage('Lecture bloquée — cliquez une fois sur la page pour autoriser le son'); document.addEventListener('click', tryResumeAudio, {once:true}); });
  }catch(e){ console.log('playEquippedMusic failed', e); }
}

function tryResumeAudio(){
  try{
    if(!bgAudio) return;
    bgAudio.play().then(()=>{ window._bgPlayFailed = false; showTransientMessage('Son activé — lecture démarrée', 1600); updateMusicHUD(); }).catch(e=>{ console.log('tryResumeAudio failed', e); showTransientMessage('Impossible de lire l’audio — vérifie les paramètres du navigateur', 2600); });
  }catch(e){ console.log('tryResumeAudio exception', e); }
}

function showTransientMessage(msg, duration=2200){
  try{
    let t = document.querySelector('.audio-toast'); if(!t){ t = document.createElement('div'); t.className='audio-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('visible'); setTimeout(()=>{ try{ t.classList.remove('visible'); }catch(e){} }, duration);
  }catch(e){ console.log('showTransientMessage failed', e); }
}

function stopEquippedMusic(){ try{ if(!bgAudio) return; bgAudio.pause(); bgAudio.currentTime = 0; bgAudio.removeAttribute('data-id'); updateMusicHUD(); }catch(e){ console.log('stopEquippedMusic failed', e); } }

// update volume control to affect both preview and bg audio
const musicVolEl = $('music-volume'); if(musicVolEl){ musicVolEl.addEventListener('input', ()=>{ settingsData.musicVolume = Number(musicVolEl.value); saveSettings(); try{ if(previewAudio) previewAudio.volume = settingsData.musicVolume; if(bgAudio) bgAudio.volume = settingsData.musicVolume; }catch(e){} }); }
// music enabled toggle
const musicEnableEl = $('music-enabled'); if(musicEnableEl){ musicEnableEl.addEventListener('change', ()=>{ settingsData.musicEnabled = !!musicEnableEl.checked; saveSettings(); // only start/stop playback if a game is running — toggling in menus shouldn't autoplay
    if(settingsData.musicEnabled){ if(gameRunning) playEquippedMusic(); } else { stopEquippedMusic(); } updateMusicHUD(); }); }

function updateMusicHUD(){ try{ const hud = $('music-hud'); const label = $('music-hud-label'); if(!hud) return; const eq = settingsData.equippedMusic; if(eq && shopData[eq] && settingsData.musicEnabled !== false){ const it = shopItems.find(i=>i.id===eq); hud.style.display='inline-block'; label.textContent = it ? (it.short || it.name) : 'Musique'; } else { hud.style.display='none'; label.textContent='Musique'; } }catch(e){ console.log('updateMusicHUD failed', e); } }

// ensure we play equipped music as soon as assets ready
// auto-start on page load removed so music plays only during an active game (startGame handles playback)

// (removed duplicate auto-start)

// ====== end music support ======


// Animate coins moving from wallet to a target (spending)
function animateSpendingCoins(targetEl, count=6){
  try{
    const wallet = document.querySelector('.wallet');
    const fromRect = wallet ? wallet.getBoundingClientRect() : {left: window.innerWidth - 60, top: 40, width:24, height:24};
    const toRect = targetEl ? targetEl.getBoundingClientRect() : {left: window.innerWidth/2, top: window.innerHeight/2, width:24, height:24};
    const container = document.createElement('div'); container.className='coins-container'; document.body.appendChild(container);
    for(let i=0;i<count;i++){
      const el = document.createElement('div'); el.className='flying-coin'; el.style.left = (fromRect.left + fromRect.width/2) + 'px'; el.style.top = (fromRect.top + fromRect.height/2) + 'px'; container.appendChild(el);
      const tx = toRect.left + toRect.width/2 + (Math.random()*30 - 15);
      const ty = toRect.top + toRect.height/2 + (Math.random()*20 - 10);
      setTimeout(()=>{ el.style.transform = `translate(${tx - (fromRect.left + fromRect.width/2)}px, ${ty - (fromRect.top + fromRect.height/2)}px) scale(0.6)`; el.style.opacity=0; }, 30 + i*60);
      setTimeout(()=>{ try{ el.remove(); }catch(e){} }, 900 + i*80);
    }
    setTimeout(()=>{ try{ container.remove(); }catch(e){} }, 1600);
  }catch(e){ console.log('animateSpendingCoins failed', e); }
}

// Purchase modal handling
function openPurchaseModal(item, sourceEl){
  const modal = $('purchase-modal'); if(!modal) return; modal.classList.remove('hidden'); modal.setAttribute('aria-hidden','false');
  window._pmSource = sourceEl || null;
  $('pm-preview').style.background = item.color || DEFAULT_PIECE_COLOR;
  $('pm-title').textContent = item.name;
  $('pm-desc').textContent = item.type === 'skin' ? 'Change la couleur des blocs lorsqu’équipée.' : 'Offre de pièces via PayPal.';
  $('pm-price').textContent = item.price + ' €';
  // Render PayPal buttons for offers
  const container = $('paypal-buttons-container'); if(container) container.innerHTML = '';
  if(item.type === 'offer'){
    // provide both options: embedded PayPal buttons or a redirect flow
    renderPaypalButtonsForOffer(item);
    // add a redirect button for direct PayPal approval page
    const redirectBtn = document.createElement('button'); redirectBtn.className='buy-confirm'; redirectBtn.textContent = `Payer ${item.price} € via PayPal`;
    redirectBtn.addEventListener('click', async ()=>{
      try{
        const resp = await fetch('/api/create-paypal-order-redirect', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ offerId: item.id }) });
        const data = await resp.json(); if(data && data.approvalUrl){ window.location = data.approvalUrl; } else { alert('Impossible d\'initialiser le paiement.'); }
      }catch(e){ console.log('redirect init failed', e); alert('Erreur lors de l\'initialisation du paiement.'); }
    });
    const container = $('paypal-buttons-container'); if(container) container.appendChild(redirectBtn);
  }
  // wire cancel
  const cancel = $('pm-cancel'); if(cancel) cancel.onclick = ()=>{ window._pmSource = null; closePurchaseModal(); };
}
function closePurchaseModal(){ const modal = $('purchase-modal'); if(!modal) return; modal.classList.add('hidden'); modal.setAttribute('aria-hidden','true'); }

// update buyItem to include UI animation for wallet and card
const originalBuyItem = buyItem; // keep original logic
function animateFlyingCoins(sourceEl, count=6){
  try{
    const fromRect = sourceEl ? sourceEl.getBoundingClientRect() : {left: window.innerWidth/2, top: window.innerHeight/2, width:24, height:24};
    const wallet = document.querySelector('.wallet');
    const toRect = wallet ? wallet.getBoundingClientRect() : {left: window.innerWidth - 60, top: 40, width:24, height:24};
    const container = document.createElement('div'); container.className='coins-container'; document.body.appendChild(container);
    for(let i=0;i<count;i++){
      const el = document.createElement('div'); el.className='flying-coin'; el.style.left = (fromRect.left + fromRect.width/2) + 'px'; el.style.top = (fromRect.top + fromRect.height/2) + 'px'; container.appendChild(el);
      const tx = toRect.left + toRect.width/2 + (Math.random()*30 - 15);
      const ty = toRect.top + toRect.height/2 + (Math.random()*20 - 10);
      setTimeout(()=>{ el.style.transform = `translate(${tx - (fromRect.left + fromRect.width/2)}px, ${ty - (fromRect.top + fromRect.height/2)}px) scale(0.6)`; el.style.opacity=0; }, 30 + i*80);
      setTimeout(()=>{ try{ el.remove(); }catch(e){} }, 900 + i*80);
    }
    setTimeout(()=>{ try{ container.remove(); }catch(e){} }, 1600);
  }catch(e){ console.log('animateFlyingCoins failed', e); }
}

function buyItem(item, sourceEl){
  // pre-check funds (UI quick guard)
  if(stats.coins < item.price) { alert('Pas assez de pièces'); return; }
  const wasOwned = !!shopData[item.id];
  // show wallet pulse
  const walletEl = document.querySelector('.wallet'); if(walletEl){ walletEl.classList.add('pulse-success'); setTimeout(()=> walletEl.classList.remove('pulse-success'), 640); }
  // perform purchase
  originalBuyItem(item);
  // if purchase succeeded (was not owned and now owned), animate coins towards wallet
  if(!wasOwned && shopData[item.id]){
    animateFlyingCoins(sourceEl || null, 6);
  }
  // quick feedback: re-render shop so buttons update
  setTimeout(()=>{ renderShop(); }, 240);
}

function setShopView(v){ window.shopView = v; settingsData.shopView = v; localStorage.setItem('tetris-settings', JSON.stringify(settingsData)); const btnS = $('shop-tab-skins'); const btnM = $('shop-tab-music'); if(btnS) btnS.classList.toggle('active', v==='skins'); if(btnM) btnM.classList.toggle('active', v==='music'); renderShop(); // ensure tabs and content are visible on small screens
  const tabs = document.querySelector('.shop-tabs'); if(tabs){ tabs.scrollIntoView({behavior:'smooth', block:'center'}); }
  const items = $('shop-items'); if(items){ items.scrollIntoView({behavior:'smooth', block:'center'}); }
}

function setLockerView(v){ window.lockerView = v; settingsData.lockerView = v; localStorage.setItem('tetris-settings', JSON.stringify(settingsData)); const btnS = $('locker-tab-skins'); const btnM = $('locker-tab-music'); if(btnS) btnS.classList.toggle('active', v==='skins'); if(btnM) btnM.classList.toggle('active', v==='music'); renderLocker(); }

function openShop(){ show(shop); try{ renderShop(); try{ // clear any status
      const ss = $('shop-status'); if(ss) ss.textContent=''; }catch(e){}
      // ensure tab buttons wired
      const bS = $('shop-tab-skins'); const bM = $('shop-tab-music'); if(bS && bM){ bS.onclick = ()=> setShopView('skins'); bM.onclick = ()=> setShopView('music'); const cur = settingsData.shopView || 'skins'; setShopView(cur); }
      // ensure tabs are scrolled into view on small screens
      setTimeout(()=>{ try{ const tabs = document.querySelector('.shop-tabs'); if(tabs) tabs.scrollIntoView({behavior:'smooth', block:'nearest'}); }catch(e){} }, 40);
  }catch(e){ console.error('renderShop failed', e); const ss = $('shop-status'); if(ss){ ss.textContent = 'Impossible d\'afficher la boutique pour le moment.'; } const container = $('shop-items'); if(container) container.innerHTML = '<div class="shop-error">Impossible d\'afficher la boutique pour le moment. Vérifiez la console pour plus d\'infos.</div>'; } }

function applySkinById(id){
  if(!shopData[id]){ console.warn('applySkinById: skin not owned', id); alert('Tu n\'as pas cet objet'); return; }
  settingsData.selectedSkin = id; selectedSkin = id; localStorage.setItem('tetris-settings', JSON.stringify(settingsData));
  // ensure focus is cleared and Play is focused so clicking Play works reliably after applying a skin
  try{ document.activeElement && document.activeElement.blur(); setTimeout(()=>{ if($('btn-play')) { $('btn-play').focus(); $('btn-play').blur(); } }, 30); }catch(e){}
  updateSkinPreview(); renderLocker(); renderShop();
}

function updateSkinPreview(){ const el = $('skin-preview'); if(!el) return; const skin = settingsData.selectedSkin || selectedSkin; if(skin && shopData[skin]){ const it = shopItems.find(i=>i.id===skin); el.style.background = it.color || '#999'; el.style.display='inline-block'; } else { el.style.background = DEFAULT_PIECE_COLOR; el.style.display='inline-block'; } }

// Locker (casier) — shows owned items and allows applying/unequipping
function openLocker(){
  show(locker);
  renderLocker();
}

function renderLocker(){
  const container = $('locker-items'); if(!container) return; container.innerHTML='';
  const view = settingsData.lockerView || (window.lockerView || 'skins');
  const ownedSkins = shopItems.filter(i=>i.type==='skin' && shopData[i.id]);
  const ownedMusic = shopItems.filter(i=>i.type==='music' && shopData[i.id]);

  if(!ownedSkins.length && !ownedMusic.length){ container.innerHTML = '<div class="locker-empty">Aucun objet débloqué pour l\'instant.</div>'; return; }

  if(view === 'skins'){
    if(!ownedSkins.length){ container.innerHTML = '<div class="locker-empty">Aucun skin débloqué pour l\'instant.</div>'; return; }
    const h = document.createElement('h3'); h.textContent = 'Skins débloqués'; container.appendChild(h);
    const grid = document.createElement('div'); grid.className = 'locker-grid';
    ownedSkins.forEach(item=>{
      const d = document.createElement('div'); d.className='locker-item';
      const previewEl = document.createElement('div'); previewEl.className='preview'; previewEl.style.background = item.color || '#888';
      const title = document.createElement('h4'); title.textContent = item.name;
      const desc = document.createElement('p'); desc.textContent = `${item.price} pièces`;
      d.appendChild(previewEl); d.appendChild(title); d.appendChild(desc);
      const btn = document.createElement('button');
      const active = (settingsData.selectedSkin === item.id);
      if(active){ d.classList.add('active'); btn.textContent = 'Équipé'; btn.disabled = true; }
      else { btn.textContent = 'Appliquer'; btn.addEventListener('click', ()=>{ settingsData.selectedSkin = item.id; selectedSkin = item.id; localStorage.setItem('tetris-settings', JSON.stringify(settingsData)); updateSkinPreview(); renderLocker(); }); }
      d.appendChild(btn);
      grid.appendChild(d);
    });
    container.appendChild(grid);
  }

  if(view === 'music'){
    if(!ownedMusic.length){ container.innerHTML = '<div class="locker-empty">Aucune musique débloquée pour l\'instant.</div>'; return; }
    const h2 = document.createElement('h3'); h2.textContent = 'Musiques débloquées'; container.appendChild(h2);
    const grid2 = document.createElement('div'); grid2.className = 'locker-grid';
    ownedMusic.forEach(item=>{
      const d = document.createElement('div'); d.className='locker-item';
      const previewEl = document.createElement('div'); previewEl.className='preview';
      const playBtn = document.createElement('button'); playBtn.className='music-play-btn'; playBtn.textContent = '▶'; playBtn.type='button'; playBtn.addEventListener('click', ()=>{ togglePreviewFor(item, playBtn); });
      const short = document.createElement('div'); short.className='music-short'; short.textContent = item.short || item.name;
      previewEl.appendChild(playBtn); previewEl.appendChild(short);
      const title = document.createElement('h4'); title.textContent = item.name;
      const desc = document.createElement('p'); desc.textContent = `${item.price} pièces`;
      d.appendChild(previewEl); d.appendChild(title); d.appendChild(desc);
      const btn = document.createElement('button');
      const active = (settingsData.equippedMusic === item.id);
      if(active){ d.classList.add('active'); btn.textContent = 'Équipé'; btn.disabled = true; }
      else { btn.textContent = 'Appliquer'; btn.addEventListener('click', ()=>{ equipMusicById(item.id); renderLocker(); }); }
      d.appendChild(btn);
      const unequip = document.createElement('button'); unequip.type='button'; unequip.style.marginLeft = '8px'; unequip.textContent = 'Déséquiper'; unequip.addEventListener('click', ()=>{ if(settingsData.equippedMusic === item.id){ settingsData.equippedMusic = null; stopEquippedMusic(); } localStorage.setItem('tetris-settings', JSON.stringify(settingsData)); renderLocker(); }); d.appendChild(unequip);
      grid2.appendChild(d);
    });
    container.appendChild(grid2);
  }
}

function resetVisualsToDefaults(){
  settingsData.selectedSkin = null;
  settingsData.selectedBG = null;
  selectedSkin = null;
  localStorage.setItem('tetris-settings', JSON.stringify(settingsData));
  applyTheme(); renderLocker();
  alert('Apparence réinitialisée aux valeurs par défaut.');
}

// wire locker buttons
const btnLocker = $('btn-locker'); if(btnLocker) btnLocker.addEventListener('click', ()=> openLocker());
const btnBack4 = $('btn-back-lobby-4'); if(btnBack4) btnBack4.addEventListener('click', ()=> show(lobby));
// ensure locker tabs wired when opening locker
function openLocker(){ show(locker); renderLocker(); const bs = $('locker-tab-skins'); const bm = $('locker-tab-music'); if(bs && bm){ bs.onclick = ()=> setLockerView('skins'); bm.onclick = ()=> setLockerView('music'); const cur = settingsData.lockerView || 'skins'; setLockerView(cur); }
  setTimeout(()=>{ try{ const tabs = document.querySelector('.locker-tabs'); if(tabs) tabs.scrollIntoView({behavior:'smooth', block:'nearest'}); }catch(e){} }, 40);
}

// update applyTheme to handle selectedBG (keeps theme classes behavior)
function applyTheme(){
  const theme = settingsData.theme || 'default';
  document.body.classList.remove('theme-dark','theme-fortnite');
  if(theme === 'dark') document.body.classList.add('theme-dark');
  if(theme === 'fortnite') document.body.classList.add('theme-fortnite');
  // apply custom background if selected (bg items)
  if(settingsData.selectedBG){ document.body.style.background = settingsData.selectedBG; } else {
    // if theme is set, keep theme styles else fallback to default body gradient defined in CSS
    if(theme === 'default') document.body.style.background = '';
  }
}

function buyItem(item){
  if(stats.coins < item.price) { alert('Pas assez de pièces'); return; }
  stats.coins -= item.price; shopData[item.id]=true; localStorage.setItem('tetris-shop', JSON.stringify(shopData));
  localStorage.setItem('tetris-stats', JSON.stringify(stats)); coinCount.textContent = stats.coins;
  try{ updateLobbyStatsUI(); }catch(e){}
  // update locker content immediately so it's available when the user opens the Casier
  try{ renderLocker(); }catch(e){}
  // optionally auto-equip purchased skin? for now do NOT auto-equip to avoid surprise
  alert(`Achat effectué : ${item.name} débloqué !`);
}

// --- GAME CORE ---
const COLS = 10; const ROWS = 20; const BLOCK = 24; // taille réduite pour un rendu plus réaliste
canvas.width = COLS * BLOCK; canvas.height = ROWS * BLOCK;

const PIECES = {
  I: [[1,1,1,1]],
  O: [[1,1],[1,1]],
  T: [[0,1,0],[1,1,1]],
  S: [[0,1,1],[1,1,0]],
  Z: [[1,1,0],[0,1,1]],
  J: [[1,0,0],[1,1,1]],
  L: [[0,0,1],[1,1,1]]
};
const PIECE_KEYS = Object.keys(PIECES);

let grid, current, curX, curY, dropInterval, dropTimer, score, level, lines;
let gameRunning=false;
let selectedSkin = settingsData.selectedSkin || null;
// Guard to avoid showing game over immediately on start; enabled after first gesture or short delay
let allowGameOver = false;
// Top-row flash state (frames)
let topFlashCounter = 0;
let topFlashFrames = 12; // ~200ms at 60fps

// Discrete drop variables (one cell per tick)
let dropAccumulator = 0; // ms accumulator for discrete drops
let softDropActive = false; // true when player holds down
let SOFT_DROP_MULT = settingsData.softDropMultiplier ?? 6; // multiplier when soft-dropping (configurable)
let lastTime = null; // last timestamp for RAF

// DAS/ARR (Delayed Auto Shift / Auto Repeat Rate) for left/right like classic Tetris
const DAS_MS = 170; // delay before auto-shift starts
const ARR_MS = 50;  // repeat interval after DAS
let dasTimer = null; let arrTimer = null; let activeDirection = 0;

function triggerTopRowFlash(){
  if(topFlashCounter>0) return; // already flashing
  topFlashCounter = topFlashFrames;
}

function resetGrid(){ grid = Array.from({length:ROWS}, ()=> Array(COLS).fill(0)); }

function updateLobbyStatsUI(){
  const coins = stats.coins || 0;
  const xp = stats.xp || 0;
  const playerLevel = Math.floor(xp / 1000) + 1; // 1k XP per level
  const elCoins = $('coin-count'); if(elCoins) elCoins.textContent = coins;
  const elLevel = $('lobby-level'); if(elLevel) elLevel.textContent = playerLevel;
  const elXP = $('lobby-xp'); if(elXP) elXP.textContent = xp;
  const elScore = $('lobby-score'); if(elScore) elScore.textContent = stats.lastScore || 0;
}

function addXP(amount){ stats.xp = (stats.xp||0) + amount; if($('xp')) $('xp').textContent = stats.xp; if($('xp-total-val')) $('xp-total-val').textContent = stats.xp; localStorage.setItem('tetris-stats', JSON.stringify(stats));
  // update lobby stats (level derived from total XP)
  try{ updateLobbyStatsUI(); }catch(e){}
  // visual floating feedback near HUD (no audio for XP gains)
  // only show this HUD-level float when NOT in an active game — in-game feedback uses small popups near the blocks
  const hud = $('hud'); if(hud && !gameRunning){ const el = document.createElement('div'); el.className = 'xp-float'; el.textContent = `+${amount} XP`; hud.appendChild(el); setTimeout(()=>{ try{ el.remove(); }catch(e){} }, 900); }
}

const DEFAULT_PIECE_COLOR = '#4fc3f7';
function getActivePieceColor(){
  const skin = settingsData.selectedSkin || selectedSkin;
  if(skin && shopData[skin]){ const it = shopItems.find(i=>i.id===skin); return (it && it.color) ? it.color : DEFAULT_PIECE_COLOR; }
  return DEFAULT_PIECE_COLOR;
}
function newPiece(){
  const key = PIECE_KEYS[Math.floor(Math.random()*PIECE_KEYS.length)];
  const shape = PIECES[key].map(r=>r.slice());
  // color selection: use active selected skin color if any, otherwise default single color
  let color = getActivePieceColor();
  current = {key,shape,color};
  curX = Math.floor((COLS - shape[0].length)/2); curY = -shape.length;
}

// show small XP near canvas grid position (gridX, gridY are cell coords)
function showXPAt(gridX, gridY, amount){
  try{
    const canvasRect = canvas.getBoundingClientRect();
    const x = Math.round(canvasRect.left + (gridX + 0.5) * BLOCK);
    const y = Math.round(canvasRect.top + (gridY + 0.5) * BLOCK);
    const el = document.createElement('div'); el.className = 'xp-float-small'; el.textContent = `+${amount} XP`;
    document.body.appendChild(el);
    el.style.left = x + 'px'; el.style.top = y + 'px';
    // animate up and remove
    setTimeout(()=>{ el.classList.add('hide'); }, 30);
    setTimeout(()=>{ try{ el.remove(); }catch(e){} }, 900);
  }catch(e){ console.log('showXPAt failed', e); }
}

function rotate(mat){
  // rotate clockwise
  const h = mat.length, w = mat[0].length; const res = Array.from({length:w}, ()=>Array(h).fill(0));
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) res[x][h-1-y]=mat[y][x];
  return res;
}

function collide(shape, x, y){
  for(let r=0;r<shape.length;r++) for(let c=0;c<shape[0].length;c++){
    if(!shape[r][c]) continue;
    let gx = x+c, gy = y+r;
    if(gx<0||gx>=COLS||gy>=ROWS) return true;
    if(gy>=0 && grid[gy][gx]) return true;
  }
  return false;
}

function merge(){
  const s = current.shape;
  let placedBlocks = 0;
  for(let r=0;r<s.length;r++) for(let c=0;c<s[0].length;c++){
    if(s[r][c] && curY+r>=0){ grid[curY+r][curX+c] = 1; placedBlocks++; }
  }
  // award random XP per placed block — uniform 1..4 XP per block
  let totalXP = 0;
  for(let i=0;i<placedBlocks;i++){ totalXP += (Math.floor(Math.random()*4) + 1); }
  // if placing caused any complete lines, let clearLines() handle XP to avoid double-counting
  const willClearLine = grid.some(row => row.every(v => v));
  if(!willClearLine && totalXP>0){ addXP(totalXP); // show small XP at piece lock location
    try{ showXPAt(curX + Math.floor(current.shape[0].length/2), curY + Math.floor(current.shape.length/2), totalXP); }catch(e){}
  }
}

function clearLines(){
  let cleared=0;
  for(let r=ROWS-1;r>=0;r--){
    if(grid[r].every(v=>v)){
      grid.splice(r,1); grid.unshift(Array(COLS).fill(0)); cleared++; r++; // re-check same row index after shift
    }
  }
  if(cleared>0){
    lines += cleared; score += cleared * 100 * level; stats.coins += cleared*1; // 1 coin per line
    // add XP: 1..4 XP per cleared line (random per line)
    let lineXP = 0;
    for(let i=0;i<cleared;i++){ lineXP += (Math.floor(Math.random()*4) + 1); }
    addXP(lineXP);
    try{ // show float near middle of the cleared area (approx at last lock position)
      const midRow = Math.max(0, Math.min(ROWS-1, (curY + Math.floor((current.shape.length)/2))));
      showXPAt(Math.floor(COLS/2), midRow, lineXP);
    }catch(e){}
    if(lines >= level*10){ level++; updateDropInterval(); }
    coinCount.textContent = stats.coins; $('score').textContent = score; $('level').textContent = level; $('lines').textContent = lines;
    localStorage.setItem('tetris-stats', JSON.stringify(stats));
    fx.beep(600,0.08,0.06);
  }
}

function drop(){
  if(!gameRunning) return;
  if(!collide(current.shape, curX, curY+1)){
    curY++;
  } else {
    // lock
    merge();
    clearLines();
    // If after locking and clearing, the top row has any block -> flash top row then check
    if(grid[0] && grid[0].some(v=>v)){
      triggerTopRowFlash();
      return;
    }
    // Otherwise spawn next piece; if spawn collides, it's also game over as a fallback
    newPiece();
    if(collide(current.shape, curX, curY)){
      showGameOver();
    }
  }
  dropTimer = 0;
}

function hardDrop(){
  while(!collide(current.shape, curX, curY+1)) curY++;
  drop();
  score += 2*level;
  $('score').textContent = score;
  fx.beep(400,0.03,0.05);
}

function move(dx){ if(!collide(current.shape, curX+dx, curY)) curX += dx; }

function rotatePiece(){
  const r = rotate(current.shape);
  if(!collide(r, curX, curY)) current.shape = r; else fx.beep(300,0.02,0.04);
}
function rotateCCW(){
  // rotate counter-clockwise by rotating 3 times clockwise
  const r1 = rotate(current.shape);
  const r2 = rotate(r1);
  const r3 = rotate(r2);
  if(!collide(r3, curX, curY)) current.shape = r3; else fx.beep(300,0.02,0.04);
}

function gameOver(){
  gameRunning=false; alert('Game Over! Score: '+score);
  stats.lastScore = score; localStorage.setItem('tetris-stats', JSON.stringify(stats));
  try{ updateLobbyStatsUI(); }catch(e){}
  show(lobby);
}

function draw(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  // grid blocks
  for(let r=0;r<ROWS;r++) for(let c=0;c<COLS;c++){
    if(grid[r][c]) { ctx.fillStyle = '#888'; ctx.fillRect(c*BLOCK, r*BLOCK, BLOCK-1, BLOCK-1); }
  }
  // current piece (discrete cell-by-cell rendering)
  if(current){ ctx.fillStyle = current.color; const s=current.shape; for(let r=0;r<s.length;r++) for(let c=0;c<s[0].length;c++){
      if(s[r][c]){
        const x=(curX+c)*BLOCK;
        const y=(curY+r)*BLOCK;
        if(y >= -BLOCK) ctx.fillRect(x, y, BLOCK-1, BLOCK-1);
      }
    }}

  // Top-row flash effect (visual warning before game over)
  if(topFlashCounter>0){
    const alpha = 0.55 * (topFlashCounter / topFlashFrames);
    ctx.save();
    ctx.fillStyle = `rgba(255,200,60,${alpha})`;
    ctx.fillRect(0, 0, canvas.width, BLOCK);
    // subtle glow lines
    ctx.strokeStyle = `rgba(255,220,100,${Math.min(0.8, alpha)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width-2, BLOCK-2);
    ctx.restore();
    topFlashCounter--;
    if(topFlashCounter===0){
      // final check: if top row still occupied -> game over
      if(grid[0] && grid[0].some(v=>v)){
        showGameOver();
      }
    }
  }
}

function gameLoop(ts){
  if(!gameRunning) return;
  if(lastTime==null) lastTime = ts;
  const dt = Math.min(ts - lastTime, 200); // cap to avoid spikes
  lastTime = ts;

  // effective multiplier for soft drop
  const effMultiplier = softDropActive ? SOFT_DROP_MULT : 1;
  // accumulate time scaled by soft drop
  dropAccumulator += dt * effMultiplier;

  // if enough time passed for one or more discrete drops, apply them
  while(dropAccumulator >= dropInterval){
    drop();
    dropAccumulator -= dropInterval;
    // drop() may set game over or other state; break if game ended
    if(!gameRunning) break;
  }

  draw();
}

// Per-level drop timings (ms per cell) — Tetris Guideline style (approximate)
const LEVEL_DROP_MS = [
  1000, 793, 618, 473, 355, 262, 190, 135, 94, 64,
  43, 28, 18, 11, 7, 5, 3, 2, 1, 1,
  1, 1, 1, 1, 1, 1, 1, 1, 1, 1
];
// Global speed factor to calibrate feel; <1 means faster, adjust if still slow
const SPEED_FACTOR = 0.5;

function updateDropInterval(){
  // Use a single fixed ms-per-cell value per level (level starts at 1)
  const idx = Math.max(0, Math.min(LEVEL_DROP_MS.length - 1, level - 1));
  dropInterval = Math.max(1, Math.floor(LEVEL_DROP_MS[idx] * SPEED_FACTOR));
  console.log(`Level ${level} -> dropInterval ${dropInterval} ms/cell`);
}

function startGame(){
  try{
    console.log('startGame: entering');
    // clear focus to avoid accidental button re-activation (from apply buttons etc)
    try{ if(document.activeElement && document.activeElement instanceof HTMLElement) document.activeElement.blur(); }catch(e){}
    // ensure overlay hidden before starting
    const go = $('game-over'); if(go){ go.classList.add('hidden'); go.setAttribute('aria-hidden','true'); go.style.display='none'; }
    show(gameScreen);
    // init
    resetGrid(); newPiece(); score=0; level=1; lines=0; gameRunning=true; if($('score')) $('score').textContent=0; if($('level')) $('level').textContent=1; if($('lines')) $('lines').textContent=0; if($('xp')) $('xp').textContent = stats.xp;
    // set drop interval based on level
    updateDropInterval();
    // show touch controls on mobile
    if(isMobile) touchControls.classList.remove('hidden');
    // allow game over only after a short grace period or after first player gesture
    allowGameOver = false;
    setTimeout(()=>{ allowGameOver = true; console.log('Grace period ended — game over detection enabled'); }, 1500);
    // on first user action also enable immediate game-over detection
    const enable = ()=>{ allowGameOver = true; document.removeEventListener('keydown', enable); document.removeEventListener('touchstart', enable); console.log('First player action detected — game over detection enabled'); };
    document.addEventListener('keydown', enable, {once:true});
    document.addEventListener('touchstart', enable, {once:true});
    // reset timing & accumulators for discrete drops
    lastTime = null; dropAccumulator = 0; softDropActive = false;
    // start the animation loop using gameLoop(ts)
    const raf = (ts)=>{ if(!gameRunning) return; gameLoop(ts); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    // stop any preview and play equipped background music (if enabled) — user gesture from Play allows autoplay
    try{
      if(previewAudio){ previewAudio.pause(); previewAudio.currentTime = 0; previewPlayingId = null; }
      if(settingsData.musicEnabled !== false){ playEquippedMusic(); } else { stopEquippedMusic(); }
    }catch(e){ console.log('startGame music handling failed', e); }
    console.log('startGame: OK — game loop started');
  }catch(err){
    console.error('startGame: error', err);
    alert('Erreur lors du démarrage de la partie — vérifie la console (F12) et envoie-moi l\'erreur. Je corrige ça tout de suite.');
    gameRunning=false;
  }
}

function stopGame(){
  gameRunning=false; if(dropTimer) clearInterval(dropTimer); if(isMobile) touchControls.classList.add('hidden'); try{ stopEquippedMusic(); }catch(e){} show(lobby);
}

// Controls
const keyState = {};
const defaultRepeat = 120; // ms
let movementRepeat = defaultRepeat;

// DAS/ARR helpers
function startDAS(dir){
  if(activeDirection === dir) return;
  activeDirection = dir; move(dir); // initial move
  if(dasTimer) clearTimeout(dasTimer); if(arrTimer){ clearInterval(arrTimer); arrTimer = null; }
  dasTimer = setTimeout(()=>{ arrTimer = setInterval(()=>{ if(gameRunning) move(dir); }, ARR_MS); }, DAS_MS);
}
function stopDAS(dir){
  if(activeDirection !== dir) return; activeDirection = 0; if(dasTimer){ clearTimeout(dasTimer); dasTimer=null; } if(arrTimer){ clearInterval(arrTimer); arrTimer=null; }
}

window.addEventListener('keydown', (e)=>{
  if(!gameRunning) return;
  const k = normalizeKey(e.key);
  const c = settingsData.controls || DEFAULT_CONTROLS;
  if(k === c.hardDrop){ e.preventDefault(); hardDrop(); return; }
  if(k === c.rotate){ rotatePiece(); return; }
  if(k === c.rotateCCW){ rotateCCW(); return; }
  if(k === c.left){ startDAS(-1); return; }
  if(k === c.right){ startDAS(1); return; }
  if(k === c.softDrop){ e.preventDefault(); drop(); softDropActive = true; return; }
});
window.addEventListener('keyup', (e)=>{
  if(!gameRunning) return;
  const k = normalizeKey(e.key);
  const c = settingsData.controls || DEFAULT_CONTROLS;
  if(k === c.left){ stopDAS(-1); }
  if(k === c.right){ stopDAS(1); }
  if(k === c.softDrop){ softDropActive=false; }
});


// Touch buttons
if(isMobile){
  const startAndHold = (fn)=>{
    return function(e){ e.preventDefault(); fn(); const sens = 120; const t = setInterval(fn, Math.max(40, sens)); const end = ()=>{ clearInterval(t); this.removeEventListener('touchend', end); this.removeEventListener('touchcancel', end); };
      this.addEventListener('touchend', end); this.addEventListener('touchcancel', end);
    };
  };
  touchLeft.addEventListener('touchstart', startAndHold(()=> move(-1))); touchLeft.addEventListener('touchmove', (e)=>e.preventDefault());
  touchRight.addEventListener('touchstart', startAndHold(()=> move(1))); touchRight.addEventListener('touchmove', (e)=>e.preventDefault());
  touchRotate.addEventListener('touchstart', (e)=>{ e.preventDefault(); rotatePiece(); });
  // For touch down: immediate drop + activate soft drop while held
  touchDown.addEventListener('touchstart', (e)=>{ e.preventDefault(); drop(); softDropActive = true; });
  touchDown.addEventListener('touchend', (e)=>{ e.preventDefault(); softDropActive = false; });
  touchDrop.addEventListener('touchstart', (e)=>{ e.preventDefault(); hardDrop(); });
}

// Init app
init();

// Expose some helpers for debugging
window._tetris = {startGame, stopGame, stats};
