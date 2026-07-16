/* ============================================================
   PROJECT ASCEND — APP LOGIC (v2 — Supabase-backed)
   ============================================================ */

// STATE is now populated by cloudBootstrap() (see js/sync.js) right
// after sign-in. Until then, it's an empty shell so the script can
// load without errors. loadState()/saveState() have been replaced
// by cloudBootstrap()/cloudPersist() — see sync.js.
let STATE = {
  unlocked: false,
  operative: null,
  days: {},
  letter: "",
  seenCeremonies: [],
  lastRankByOp: {},
  config: freshDefaultConfig()
};

function saveState(){
  // fire-and-forget: writes the local cache synchronously, then
  // pushes to Supabase in the background. Callers don't need to
  // await this — the in-memory STATE (and therefore the UI) is
  // already correct the moment they call it.
  cloudPersist();
}

function getConfig(){ return STATE.config; }

function myPrefs(op){
  const cfg = getConfig();
  op = op || STATE.operative;
  if(!cfg.participantPrefs) cfg.participantPrefs = {};
  if(op && op !== "admin" && !cfg.participantPrefs[op]){
    cfg.participantPrefs[op] = { theme: op === "mari" ? "sakura" : "midnight", musicVolume: 0.7, sfxVolume: 0.7, particleIntensity: 1, glassIntensity: 1 };
  }
  return (op && cfg.participantPrefs[op]) || { theme: "midnight", musicVolume: 0.7, sfxVolume: 0.7, particleIntensity: 1, glassIntensity: 1 };
}

function dayData(d){
  if(!STATE.days[d]){
    STATE.days[d] = {
      felipe: { orders:{}, nonneg:{}, reflection:{q1:"",q2:"",q3:""}, note:"", closed:false },
      mari:   { orders:{}, nonneg:{}, reflection:{q1:"",q2:"",q3:""}, note:"", closed:false }
    };
  }
  return STATE.days[d];
}

/* ============================================================
   CONFIG-DRIVEN CONTENT GETTERS
   ============================================================ */
function getPillars(){
  const base = getConfig().pillars && getConfig().pillars.length ? getConfig().pillars : DEFAULT_PILLARS;
  const op = currentOp();
  const personal = PILLAR_PERSONAL[op] || {};
  if(op === "admin") return base;
  return base.map(p=>{
    const override = personal[p.id];
    return override ? Object.assign({}, p, override) : p;
  });
}
function getNonNegotiables(){
  const cfg = getConfig();
  const op = currentOp();
  if(cfg.nonNegotiablesCustomized && cfg.nonNegotiables && cfg.nonNegotiables.length) return cfg.nonNegotiables;
  return (PERSONAL_NONNEGOTIABLES[op] && PERSONAL_NONNEGOTIABLES[op].length) ? PERSONAL_NONNEGOTIABLES[op] : DEFAULT_NON_NEGOTIABLES;
}
function getOrderPool(op){
  const cfg = getConfig();
  if(cfg.orderPoolCustomized && cfg.orderPool && cfg.orderPool.length) return cfg.orderPool;
  return (PERSONAL_MISSIONS[op] && PERSONAL_MISSIONS[op].length) ? PERSONAL_MISSIONS[op] : DEFAULT_ORDER_POOL;
}
function getSeasonLength(){ return getConfig().seasonLength || 31; }
function getOrdersForDay(d){
  const op = currentOp();
  const pool = getOrderPool(op);
  const orders = [];
  for(let i=0; i<3; i++) orders.push(pool[(d - 1 + i) % pool.length]);
  return orders;
}
function getParticipantName(op){ return (getConfig().participantNames && getConfig().participantNames[op]) || (op === "mari" ? "Mari" : "Felipe"); }
function getMilestones(){
  const len = getSeasonLength();
  const days = MILESTONE_FRACTIONS.map(f => Math.max(1, Math.min(len, Math.round(f * len))));
  // keep them strictly meaningful even on very short seasons
  return days.map((d,i)=> ({ day: d, index: i, content: MILESTONE_CONTENT[i] }));
}

/* ============================================================
   CALENDAR — the date controls the experience
   ============================================================ */
function isSeasonStarted(){ return !!getConfig().seasonStartDate; }

function getCurrentDay(){
  const cfg = getConfig();
  if(cfg.devDayOverride) return Math.min(cfg.devDayOverride, getSeasonLength());
  if(!cfg.seasonStartDate) return 1;
  const start = new Date(cfg.seasonStartDate + "T00:00:00");
  const effectiveToday = cfg.seasonPausedAt ? new Date(cfg.seasonPausedAt + "T00:00:00") : new Date();
  effectiveToday.setHours(0,0,0,0);
  const diff = Math.floor((effectiveToday - start) / 86400000);
  return Math.min(Math.max(diff + 1, 1), getSeasonLength());
}

function resumeSeason(){
  const cfg = getConfig();
  if(!cfg.seasonPausedAt) return;
  const pausedDate = new Date(cfg.seasonPausedAt + "T00:00:00");
  const today = new Date(); today.setHours(0,0,0,0);
  const pausedDays = Math.max(0, Math.floor((today - pausedDate) / 86400000));
  const start = new Date(cfg.seasonStartDate + "T00:00:00");
  start.setDate(start.getDate() + pausedDays);
  cfg.seasonStartDate = start.toISOString().slice(0,10);
  cfg.seasonPausedAt = null;
  saveState();
}

/* ============================================================
   SCREEN TRANSITIONS
   ============================================================ */
function showScreen(id){
  document.querySelectorAll(".screen").forEach(s=>{
    s.classList.remove("visible");
    s.setAttribute("aria-hidden","true");
  });
  const el = document.getElementById(id);
  el.classList.add("visible");
  el.setAttribute("aria-hidden","false");
  document.getElementById("sky").classList.toggle("sky-active", id === "app");
}

/* ============================================================
   0. PORTAL
   ============================================================ */
const portalInput = document.getElementById("portal-input");
const portalHint = document.getElementById("portal-hint");

function normalizeCode(s){
  return (s || "").trim().toLowerCase().replace(/[\s\-_]/g, "");
}

let portalStep = "role";   // "role" -> "password"
let portalPendingRole = null;

function initPortal(){
  showScreen("portal");
  setTimeout(()=> portalInput.focus(), 800);
  portalInput.addEventListener("keydown", (e)=>{
    if(e.key !== "Enter") return;
    if(portalStep === "role") handlePortalRoleStep();
    else handlePortalPasswordStep();
  });
}

function handlePortalRoleStep(){
  const val = normalizeCode(portalInput.value);
  if(val === "felipe" || val === "mari" || val === "admin"){
    portalPendingRole = val;
    portalStep = "password";
    portalInput.value = "";
    portalInput.type = "password";
    portalHint.textContent = "Contraseña";
  }else{
    shakePortalHint();
  }
}

async function handlePortalPasswordStep(){
  const password = portalInput.value;
  portalInput.value = "";
  portalInput.disabled = true;
  portalHint.textContent = "Verificando…";
  const { error } = await signIn(portalPendingRole, password);
  portalInput.disabled = false;
  if(error){
    shakePortalHint();
    portalHint.textContent = "Contraseña";
    portalInput.focus();
    return;
  }
  await enterAsRole(portalPendingRole);
}

function shakePortalHint(){
  portalHint.textContent = COPY.wrongHint;
  portalHint.classList.remove("shake"); void portalHint.offsetWidth;
  portalHint.classList.add("shake");
  portalInput.value = "";
}

/* Called after a successful sign-in, whether just now at the portal
   or resumed from a persisted session on page load. */
async function enterAsRole(role){
  await cloudBootstrap(role);
  STATE.unlocked = true;
  STATE.operative = role;
  releasePortalInput();
  cloudStartRealtime(handleRemoteChange);

  if(role === "admin"){
    goToApp(true);
    return;
  }
  if(!STATE.config.introSeenByOp[role]){
    STATE.config.introSeenByOp[role] = true;
    saveState();
    runAct1();
  }else{
    goToApp(true);
  }
}

/* Re-render whatever is on screen when a change arrives from the
   other device/person, without asking anyone to refresh. */
function handleRemoteChange(table){
  if(STATE.operative === "admin") return; // admin room re-reads on its own actions
  if(document.getElementById("app").classList.contains("visible")){
    renderMission();
    if(document.getElementById("view-home").classList.contains("active")) renderHome();
    if(document.getElementById("view-archive").classList.contains("active")) renderArchive();
    if(document.getElementById("view-signal").classList.contains("active")) renderSignal();
    updateSky();
  }
}

async function switchProfile(){
  await signOut();
  location.reload();
}

function releasePortalInput(){
  portalInput.blur();
  portalInput.disabled = true;
  portalInput.setAttribute("tabindex", "-1");
}

const WRITABLE_SELECTOR = '.reflection-q textarea, #note-input, #letter-textarea, .admin-field, .admin-textarea';
document.addEventListener("mousedown", (e)=>{
  if(e.target.closest(WRITABLE_SELECTOR) || e.target === portalInput) return;
  const active = document.activeElement;
  if(active && active !== document.body && typeof active.blur === "function"){
    active.blur();
  }
});

/* ============================================================
   ACT I — SILENCE
   ============================================================ */
function runAct1(){
  showScreen("act1");
  const lines = document.querySelectorAll(".act1-line");
  setTimeout(()=>{ animateLine(lines[0], 3200); }, 1400);
  setTimeout(()=>{ animateLine(lines[1], 3200); }, 1400 + 3200 + 4800);
  setTimeout(()=>{ runActEvent(); }, 1400 + 3200 + 4800 + 3200 + 4200);
}
function animateLine(el, dur){
  el.style.transition = `opacity ${dur}ms var(--ease-slow)`;
  requestAnimationFrame(()=>{ el.style.opacity = "1"; });
}

/* ============================================================
   ACT I.5 — EL EVENTO (establishing beat)
   ============================================================ */
function runActEvent(){
  showScreen("actEvent");
  buildEventStars();
  const lines = document.querySelectorAll(".event-line");
  setTimeout(()=>{ animateLine(lines[0], 2800); }, 1200);
  setTimeout(()=>{ animateLine(lines[1], 2800); }, 1200 + 2800 + 4200);
  setTimeout(()=>{ runAct2(); }, 1200 + 2800 + 4200 + 2800 + 3200);
}
function buildEventStars(){
  const wrap = document.querySelector(".event-stars");
  if(wrap.children.length) return;
  for(let i=0; i<40; i++){
    const s = document.createElement("span");
    s.style.left = (seededRandom(i*1.9) * 100) + "%";
    s.style.top = (seededRandom(i*3.3) * 100) + "%";
    s.style.animationDelay = (seededRandom(i*5.1) * 4) + "s";
    wrap.appendChild(s);
  }
  requestAnimationFrame(()=>{
    wrap.querySelectorAll("span").forEach(s=>{ s.style.transition = "opacity 2s ease"; s.style.opacity = "0.6"; });
  });
}

/* ============================================================
   ACT II — BRIEFING
   ============================================================ */
function runAct2(){
  showScreen("act2");
  const lines = document.querySelectorAll(".term-line");
  let t = 500;
  lines.forEach((line)=>{
    setTimeout(()=>{ line.style.transition = "opacity .5s ease"; line.style.opacity = "1"; }, t);
    t += 620;
  });
  setTimeout(()=>{
    document.querySelector(".terminal").style.transition = "opacity 1s ease";
    document.querySelector(".terminal").style.opacity = "0";
    document.querySelector(".briefing-reveal").classList.add("show");
  }, t + 900);

  setTimeout(()=>{
    goToApp(false);
  }, t + 900 + 6800);
}

/* ============================================================
   ACT III — DESCENT + IDENTITY + APP
   ============================================================ */
function goToApp(skipDescentAnim){
  showScreen("app");
  const descent = document.getElementById("descent");

  if(skipDescentAnim){
    descent.classList.add("hide");
  }else{
    descent.classList.remove("hide");
    setTimeout(()=> descent.classList.add("hide"), 1600);
  }
  // hard safety net — no matter what happens below, this screen never stays black forever
  const safetyTimer = setTimeout(()=> descent.classList.add("hide"), 6000);

  const afterDescent = skipDescentAnim ? 0 : 1700;
  setTimeout(()=>{
    try{
      mountApp();
    }catch(err){
      console.error("PROJECT ASCEND — fallo al entrar, cerrando sesión:", err);
      descent.classList.add("hide");
      switchProfile();
    }finally{
      clearTimeout(safetyTimer);
    }
  }, afterDescent);
}

/* profile chip signs out — with real accounts, "switching profile"
   means actually switching accounts, password and all. */
document.getElementById("operative-chip").addEventListener("click", ()=>{
  if(confirm(`¿Cerrar la sesión de ${getParticipantName(STATE.operative)}?`)) switchProfile();
});

document.getElementById("settings-btn").addEventListener("click", openSettingsPanel);

function openSettingsPanel(){
  if(!STATE.operative || STATE.operative === "admin") return;
  const op = STATE.operative;
  const cfg = getConfig();
  const prefs = myPrefs(op);
  const overlay = document.createElement("div");
  overlay.className = "admin-room show";
  overlay.id = "settings-room";
  overlay.innerHTML = `
    <div class="admin-scroll" style="max-width:520px;">
      <div class="admin-header">
        <div>
          <p class="ceremony-eyebrow" style="margin-bottom:6px;">Ajustes de ${getParticipantName(op)}</p>
          <p class="admin-sub">Solo tú puedes ver ni cambiar esto.</p>
        </div>
        <button id="settings-exit" class="ceremony-close">Cerrar</button>
      </div>
      <section class="admin-panel">
        <h4>Tu perfil</h4>
        <label>Nombre</label>
        <input class="admin-field" id="set-name" value="${getParticipantName(op)}">
        <label style="margin-top:12px; display:block;">Foto</label>
        <input type="file" accept="image/*" id="set-photo" class="admin-field">
        <button class="btn-primary" id="save-profile" style="margin-top:14px;">Guardar perfil</button>
      </section>
      <section class="admin-panel">
        <h4>Tu contraseña</h4>
        <p class="admin-hint">Cambia tu propia contraseña de acceso.</p>
        <label>Nueva contraseña</label>
        <input class="admin-field" type="password" id="set-password" placeholder="deja vacío para no cambiarla">
        <button class="btn-primary" id="save-password" style="margin-top:14px;">Actualizar contraseña</button>
      </section>
      <section class="admin-panel">
        <h4>Tu entorno</h4>
        <p class="admin-hint">Todo esto es solo tuyo — ${getParticipantName(op==="felipe"?"mari":"felipe")} tiene el suyo propio, completamente independiente.</p>
        <div class="theme-grid" id="theme-grid">
          ${Object.entries(THEMES).map(([key,t])=>`
            <button class="theme-swatch ${prefs.theme===key?"active":""}" data-theme="${key}" style="--sw-bg:${t.bg}; --sw-accent:${t.accent};">
              <span class="theme-dot"></span>${t.label}
            </button>`).join("")}
        </div>
        <div class="pers-slider">
          <label>Volumen de la música — <span id="lbl-music">${Math.round(prefs.musicVolume*100)}%</span></label>
          <input type="range" min="0" max="1" step="0.05" id="set-music-vol" value="${prefs.musicVolume}">
        </div>
        <div class="pers-slider">
          <label>Volumen de efectos — <span id="lbl-sfx">${Math.round(prefs.sfxVolume*100)}%</span></label>
          <input type="range" min="0" max="1" step="0.05" id="set-sfx-vol" value="${prefs.sfxVolume}">
        </div>
        <div class="pers-slider">
          <label>Partículas ambientales — <span id="lbl-particles">${Math.round(prefs.particleIntensity*100)}%</span></label>
          <input type="range" min="0" max="1.5" step="0.05" id="set-particles" value="${prefs.particleIntensity}">
        </div>
        <div class="pers-slider">
          <label>Intensidad del cristal — <span id="lbl-glass">${Math.round(prefs.glassIntensity*100)}%</span></label>
          <input type="range" min="0" max="1.5" step="0.05" id="set-glass" value="${prefs.glassIntensity}">
        </div>
      </section>
    </div>`;
  document.body.appendChild(overlay);

  overlay.querySelector("#settings-exit").addEventListener("click", ()=>{
    overlay.classList.remove("show"); setTimeout(()=> overlay.remove(), 500);
  });
  overlay.querySelector("#save-profile").addEventListener("click", ()=>{
    cfg.participantNames[op] = overlay.querySelector("#set-name").value.trim() || getParticipantName(op);
    const file = overlay.querySelector("#set-photo").files[0];
    const finish = ()=>{
      saveState(); showToast("Perfil actualizado.");
      const chip = document.getElementById("operative-chip");
      const photo = cfg.participantPhotos[op];
      chip.innerHTML = photo ? `<img src="${photo}" alt="" class="chip-photo">` : getParticipantName(op)[0].toUpperCase();
    };
    if(file){ const r = new FileReader(); r.onload = ()=>{ cfg.participantPhotos[op] = r.result; finish(); }; r.readAsDataURL(file); }
    else finish();
  });
  overlay.querySelector("#save-password").addEventListener("click", async ()=>{
    const val = overlay.querySelector("#set-password").value;
    if(!val){ showToast("Escribe una contraseña nueva primero."); return; }
    if(val.length < 6){ showToast("La contraseña necesita al menos 6 caracteres."); return; }
    const c = client();
    if(!c){ showToast("Sin conexión con Supabase."); return; }
    const { error } = await c.auth.updateUser({ password: val });
    if(error){ showToast("No se pudo actualizar: " + error.message); return; }
    showToast("Contraseña actualizada.");
    overlay.querySelector("#set-password").value = "";
  });

  overlay.querySelectorAll(".theme-swatch").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      prefs.theme = btn.dataset.theme;
      saveState();
      applyTheme();
      overlay.querySelectorAll(".theme-swatch").forEach(b=> b.classList.toggle("active", b === btn));
    });
  });
  const bindSlider = (id, label, key, onInput)=>{
    const input = overlay.querySelector(id);
    input.addEventListener("input", ()=>{
      const val = parseFloat(input.value);
      prefs[key] = val;
      overlay.querySelector(label).textContent = Math.round(val*100) + "%";
      saveState();
      if(onInput) onInput(val);
    });
  };
  bindSlider("#set-music-vol", "#lbl-music", "musicVolume", (v)=>{ if(ambientChain) ambientChain.master.gain.linearRampToValueAtTime(0.09*v, audioCtx.currentTime+0.3); });
  bindSlider("#set-sfx-vol", "#lbl-sfx", "sfxVolume");
  bindSlider("#set-particles", "#lbl-particles", "particleIntensity", applyTheme);
  bindSlider("#set-glass", "#lbl-glass", "glassIntensity", applyTheme);
}

/* ============================================================
   DAILY CLOSE CEREMONY — a short, personalized cinematic beat
   ============================================================ */
function showDailyCloseCeremony(op, d){
  const personalLine = DAILY_CLOSE_LINES[(d - 1) % DAILY_CLOSE_LINES.length].replace(/\{name\}/g, getParticipantName(op));
  const overlay = document.createElement("div");
  overlay.className = "ceremony-overlay day-end";
  overlay.innerHTML = `
    <div class="ceremony-body">
      <p>Día completado.</p>
      <p>${personalLine}</p>
      <p>Descansa.</p>
      <p>Mañana continúa el ascenso.</p>
    </div>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(()=> overlay.classList.add("show"));
  if(ambientPlaying) duckAmbient();

  const paras = overlay.querySelectorAll(".ceremony-body p");
  paras.forEach((p,i)=>{
    setTimeout(()=>{ p.style.transition="opacity 1.4s ease"; p.style.opacity="1"; }, 500 + i*1500);
  });
  const totalDuration = 500 + paras.length*1500 + 1800;
  setTimeout(()=>{
    overlay.classList.remove("show");
    setTimeout(()=>{
      overlay.remove();
      const milestone = pendingMilestone();
      if(milestone) showCeremony(milestone.index, milestone.content, ()=> showDayLockScreen(op, d));
      else showDayLockScreen(op, d);
    }, 1200);
  }, totalDuration);
}

function duckAmbient(){
  if(!ambientChain) return;
  const ctx = audioCtx;
  const target = 0.03 * (myPrefs(STATE.operative).musicVolume ?? 0.7);
  ambientChain.master.gain.linearRampToValueAtTime(target, ctx.currentTime + 2);
}

let dayLockCountdownTimer = null;
function showDayLockScreen(op, d){
  const existing = document.getElementById("day-lock-screen");
  if(existing) existing.remove();
  const overlay = document.createElement("div");
  overlay.id = "day-lock-screen";
  overlay.className = "day-lock show";
  overlay.innerHTML = `
    <p class="day-lock-eyebrow">Día ${String(d).padStart(2,"0")} archivado</p>
    <p class="day-lock-date" id="day-lock-date"></p>
    <p class="day-lock-time" id="day-lock-time"></p>
    <p class="day-lock-countdown" id="day-lock-countdown">--:--:--</p>
    <p class="day-lock-hint">Próxima misión</p>
    <button class="ceremony-close" id="day-lock-switch">Cambiar de perfil</button>`;
  document.body.appendChild(overlay);
  document.getElementById("day-lock-date").textContent = new Date().toLocaleDateString("es-ES", { weekday:"long", day:"numeric", month:"long" });

  updateDayLockCountdown();
  clearInterval(dayLockCountdownTimer);
  dayLockCountdownTimer = setInterval(updateDayLockCountdown, 1000);

  overlay.querySelector("#day-lock-switch").addEventListener("click", ()=>{
    switchProfile();
  });
}
function hideDayLockScreen(){
  const el = document.getElementById("day-lock-screen");
  clearInterval(dayLockCountdownTimer);
  if(el){ el.classList.remove("show"); setTimeout(()=> el.remove(), 700); }
}
function updateDayLockCountdown(){
  const el = document.getElementById("day-lock-countdown");
  if(!el){ clearInterval(dayLockCountdownTimer); return; }
  const now = new Date();
  const timeEl = document.getElementById("day-lock-time");
  if(timeEl) timeEl.textContent = String(now.getHours()).padStart(2,"0") + ":" + String(now.getMinutes()).padStart(2,"0") + ":" + String(now.getSeconds()).padStart(2,"0");
  const next = new Date(); next.setHours(24,0,0,0);
  const ms = Math.max(0, next - now);
  const h = String(Math.floor(ms/3600000)).padStart(2,"0");
  const m = String(Math.floor((ms%3600000)/60000)).padStart(2,"0");
  const s = String(Math.floor((ms%60000)/1000)).padStart(2,"0");
  el.textContent = `${h}:${m}:${s}`;
  if(ms <= 0) location.reload();
}

function isDayLockedForOp(op, d){
  const dd = STATE.days[d];
  return !!(dd && dd[op] && dd[op].closed && d === getCurrentDay());
}

/* ============================================================
   MOUNT APP
   ============================================================ */
function mountApp(){
  if(STATE.operative === "admin"){
    document.querySelector(".topbar").style.display = "none";
    document.querySelectorAll(".view").forEach(v=> v.classList.remove("active"));
    openAdminRoom(true);
    return;
  }
  document.querySelector(".topbar").style.display = "flex";
  document.querySelectorAll(".nav-btn").forEach(b=> b.classList.toggle("active", b.dataset.view === "home"));
  document.querySelectorAll(".view").forEach(v=>{
    const isHome = v.id === "view-home";
    v.classList.toggle("active", isHome);
    v.classList.toggle("view-in", isHome);
  });
  const chip = document.getElementById("operative-chip");
  const photo = getConfig().participantPhotos[STATE.operative];
  chip.innerHTML = photo ? `<img src="${photo}" alt="" class="chip-photo">` : getParticipantName(STATE.operative)[0].toUpperCase();

  renderHome();
  renderMission();
  renderPillars();
  renderArchive();
  renderSignal();
  maybeShowCeremony();
  updateSky();
  observeReveals(document);
  startClock();
  applyTheme();
  maybeShowDailyWelcome();
  if(isDayLockedForOp(STATE.operative, getCurrentDay())){
    setTimeout(()=> showDayLockScreen(STATE.operative, getCurrentDay()), 200);
  }
}

/* nav — cinematic slide+blur crossfade, paired with a whoosh */
document.querySelectorAll(".nav-btn").forEach(btn=>{
  btn.addEventListener("click", ()=>{
    const current = document.querySelector(".view.active");
    const next = document.getElementById("view-" + btn.dataset.view);
    if(next === current) return;

    playWhooshSfx();
    document.querySelectorAll(".nav-btn").forEach(b=>b.classList.remove("active"));
    btn.classList.add("active");

    if(current){
      current.classList.remove("view-in");
      current.classList.add("view-out");
      setTimeout(()=>{ current.classList.remove("active","view-out"); }, 500);
    }
    next.classList.add("active");
    next.style.transform = "translateY(14px)";
    requestAnimationFrame(()=>{
      requestAnimationFrame(()=>{
        next.classList.add("view-in");
        next.style.transform = "";
      });
    });
    observeReveals(next);
  });
});

/* ============================================================
   MISSION VIEW
   ============================================================ */
function currentOp(){ return STATE.operative || "felipe"; }

/* ============================================================
   OPERATOR STATS + RANK
   ============================================================ */
function statMaxima(){
  const len = getSeasonLength();
  const max = {}; STAT_KEYS.forEach(k=> max[k]=0);
  for(let d=1; d<=len; d++){
    getOrdersForDay(d).forEach(o=> (o.stats||["discipline"]).forEach(s=>{ if(max[s]!==undefined) max[s]++; }));
    getNonNegotiables().forEach(n=> (n.stats||["discipline"]).forEach(s=>{ if(max[s]!==undefined) max[s]++; }));
  }
  return max;
}

function computeStats(op){
  const len = getSeasonLength();
  const counts = {}; STAT_KEYS.forEach(k=> counts[k]=0);
  for(let d=1; d<=len; d++){
    const dd = STATE.days[d];
    if(!dd || !dd[op]) continue;
    const orders = getOrdersForDay(d);
    orders.forEach((o,i)=>{
      if(dd[op].orders["o"+i]) (o.stats||["discipline"]).forEach(s=>{ if(counts[s]!==undefined) counts[s]++; });
    });
    getNonNegotiables().forEach(n=>{
      if(dd[op].nonneg[n.id]) (n.stats||["discipline"]).forEach(s=>{ if(counts[s]!==undefined) counts[s]++; });
    });
  }
  const max = statMaxima();
  const pct = {};
  STAT_KEYS.forEach(k=> pct[k] = max[k] ? Math.min(100, Math.round(counts[k]/max[k]*100)) : 0);
  return pct;
}

function overallScore(stats){
  return STAT_KEYS.reduce((s,k)=> s + stats[k], 0) / STAT_KEYS.length;
}

function getRankFor(score){
  let rank = RANKS[0];
  RANKS.forEach(r=>{ if(score >= r.min) rank = r; });
  return rank;
}

function weakestStat(stats){
  return STAT_KEYS.reduce((min,k)=> stats[k] < stats[min] ? k : min, STAT_KEYS[0]);
}

function renderRadar(stats){
  const cx = 150, cy = 150, maxR = 108;
  const n = STAT_KEYS.length;
  const angleFor = i => (-90 + i * (360/n)) * Math.PI/180;
  const pt = (i, r) => [cx + r*Math.cos(angleFor(i)), cy + r*Math.sin(angleFor(i))];

  const rings = [0.25, 0.5, 0.75, 1].map(f=>{
    const pts = STAT_KEYS.map((_,i)=> pt(i, maxR*f).join(",")).join(" ");
    return `<polygon points="${pts}" class="radar-ring" />`;
  }).join("");

  const axes = STAT_KEYS.map((_,i)=>{
    const [x,y] = pt(i, maxR);
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="radar-axis" />`;
  }).join("");

  const dataPts = STAT_KEYS.map((k,i)=> pt(i, maxR * (stats[k]/100)).join(",")).join(" ");

  const labels = STAT_KEYS.map((k,i)=>{
    const [x,y] = pt(i, maxR + 30);
    return `<text x="${x}" y="${y}" class="radar-label" text-anchor="middle" dominant-baseline="middle">${STAT_LABELS[k]}</text>`;
  }).join("");

  const dots = STAT_KEYS.map((k,i)=>{
    const [x,y] = pt(i, maxR * (stats[k]/100));
    return `<circle cx="${x}" cy="${y}" r="3" class="radar-dot" />`;
  }).join("");

  return `
    <svg viewBox="0 0 300 300" class="radar-svg">
      ${rings}
      ${axes}
      <polygon points="${dataPts}" class="radar-shape" />
      ${dots}
      ${labels}
    </svg>`;
}

function checkRankPromotion(op, newRankKey){
  if(!STATE.lastRankByOp) STATE.lastRankByOp = {};
  const prev = STATE.lastRankByOp[op];
  if(prev && prev !== newRankKey){
    const newIndex = RANKS.findIndex(r=>r.key===newRankKey);
    const prevIndex = RANKS.findIndex(r=>r.key===prev);
    if(newIndex > prevIndex) showRankPromotion(RANKS[newIndex]);
  }
  STATE.lastRankByOp[op] = newRankKey;
  saveState();
}

function showRankPromotion(rank){
  playPromotionSound();
  const overlay = document.createElement("div");
  overlay.className = "ceremony-overlay rank-promotion";
  overlay.innerHTML = `
    <p class="ceremony-eyebrow">Ascenso de rango</p>
    <div class="rank-promo-icon">${rank.icon}</div>
    <p class="rank-promo-label">${rank.label}</p>
    <button class="ceremony-close">Continuar</button>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(()=> overlay.classList.add("show"));
  overlay.querySelector(".ceremony-close").addEventListener("click", ()=>{
    overlay.classList.remove("show");
    setTimeout(()=> overlay.remove(), 1200);
  });
}

function playPromotionSound(){
  [440, 554, 659, 880].forEach((f,i)=>{
    setTimeout(()=> playTone(f, 0.7, "sine", 0.05), i*150);
  });
}

/* ============================================================
   HOME VIEW — personal landing page
   ============================================================ */
function renderHome(){
  const op = currentOp();
  const content = HOME_CONTENT[op] || HOME_CONTENT.felipe;
  const photo = getConfig().participantPhotos[op];
  const photoEl = document.getElementById("home-photo");
  photoEl.style.backgroundImage = photo ? `url(${photo})` : "none";

  document.getElementById("home-eyebrow").textContent = `Season I — Día ${getCurrentDay()} de ${getSeasonLength()}`;
  document.getElementById("home-name").textContent = getParticipantName(op);
  document.getElementById("home-intro").textContent = content.intro;
  document.getElementById("home-why").textContent = content.why;
  document.getElementById("home-vision").textContent = content.vision;
  document.getElementById("home-dream").textContent = content.dream;
  document.getElementById("home-quote").textContent = "\u201C" + content.quote + "\u201D";

  const stats = computeStats(op);
  const rank = getRankFor(overallScore(stats));
  document.getElementById("rank-icon").textContent = rank.icon;
  document.getElementById("rank-label").textContent = rank.label;
  checkRankPromotion(op, rank.key);
  const radarWrap = document.getElementById("radar-wrap");
  radarWrap.innerHTML = renderRadar({ mind:0, body:0, faith:0, business:0, creativity:0, discipline:0 });
  requestAnimationFrame(()=>{
    setTimeout(()=>{ radarWrap.innerHTML = renderRadar(stats); }, 350);
  });

  const d = getCurrentDay();
  const orders = getOrdersForDay(d);
  document.getElementById("home-current").textContent = isSeasonStarted()
    ? `Hoy: ${orders.map(o=>o.verb).join(" · ")}.`
    : "La temporada aún no ha comenzado.";

  const goBtn = document.getElementById("home-go-mission");
  goBtn.onclick = ()=> document.querySelector('.nav-btn[data-view="mission"]').click();

  const advicePool = DAILY_ADVICE[op] || DAILY_ADVICE.felipe;
  document.getElementById("home-advice").textContent = advicePool[(d - 1) % advicePool.length];
}

function renderMission(){
  const d = getCurrentDay();
  const dd = dayData(d);
  const op = currentOp();
  const opData = dd[op];
  const orders = getOrdersForDay(d);
  const seasonLen = getSeasonLength();
  const started = isSeasonStarted();

  document.getElementById("current-day").textContent = String(d).padStart(2,"0");
  document.querySelector(".ascent-day .of").textContent = "/ " + seasonLen;

  const missionMain = document.getElementById("view-mission");
  let notice = missionMain.querySelector(".season-notice");
  const paused = isSeasonStarted() && !!getConfig().seasonPausedAt;
  if(!started || paused){
    if(!notice){
      notice = document.createElement("p");
      notice.className = "season-notice reveal";
      missionMain.insertBefore(notice, missionMain.firstChild);
    }
    notice.textContent = paused ? "La temporada está pausada por el Administrador. Vuestro progreso está a salvo." : COPY.seasonNotStarted;
  }else if(notice){
    notice.remove();
  }

  // orders
  const ordersList = document.getElementById("orders-list");
  ordersList.innerHTML = "";
  orders.forEach((o, i)=>{
    const key = "o" + i;
    const checked = !!opData.orders[key];
    const li = document.createElement("li");
    li.className = "order-item";
    li.innerHTML = `
      <div class="item-check ${checked ? "checked":""}" data-key="${key}" data-kind="orders"></div>
      <div class="item-text">
        <div class="item-verb">${o.verb}</div>
        <div class="item-detail">${o.detail}</div>
      </div>`;
    ordersList.appendChild(li);
  });

  // non-negotiables
  const nnList = document.getElementById("nonneg-list");
  nnList.innerHTML = "";
  getNonNegotiables().forEach(nn=>{
    const checked = !!opData.nonneg[nn.id];
    const li = document.createElement("li");
    li.className = "nn-item" + (nn.private ? " private":"");
    li.innerHTML = `
      <div class="item-check ${checked?"checked":""}" data-key="${nn.id}" data-kind="nonneg"></div>
      <div class="nn-label">${nn.label}</div>`;
    nnList.appendChild(li);
  });

  bindChecks(dd, op, d, !started);

  const qs = document.querySelectorAll('.reflection-q textarea');
  qs.forEach(t=>{
    const key = "q" + t.dataset.q;
    t.value = opData.reflection[key] || "";
    t.disabled = opData.closed || !started;
    t.oninput = ()=>{ opData.reflection[key] = t.value; saveState(); };
  });

  const noteInput = document.getElementById("note-input");
  noteInput.value = opData.note || "";
  noteInput.disabled = opData.closed || !started;
  noteInput.oninput = ()=>{ opData.note = noteInput.value; saveState(); };

  const closeBtn = document.getElementById("close-day-btn");
  closeBtn.disabled = opData.closed || !started;
  closeBtn.textContent = opData.closed ? "Día cerrado" : "Cerrar el día";
  closeBtn.onclick = ()=> closeDay(d);

  renderFlame(d);
  renderAscent(d);
}

function bindChecks(dd, op, d, lockedBySeason){
  document.querySelectorAll(".item-check").forEach(box=>{
    box.onclick = ()=>{
      if(dd[op].closed || lockedBySeason) return;
      const key = box.dataset.key, kind = box.dataset.kind;
      dd[op][kind][key] = !dd[op][kind][key];
      box.classList.toggle("checked");
      playCheckSfx(dd[op][kind][key]);
      saveState();
      renderFlame(d);
      renderAscent(d);
      updateSky();
    };
  });
}

function dayCompletionRatio(d){
  const dd = dayData(d);
  const totalPerOp = getOrdersForDay(d).length + getNonNegotiables().length;
  let done = 0;
  ["felipe","mari"].forEach(op=>{
    done += Object.values(dd[op].orders).filter(Boolean).length;
    done += Object.values(dd[op].nonneg).filter(Boolean).length;
  });
  return done / (totalPerOp * 2);
}

function renderFlame(d){
  const ratio = dayCompletionRatio(d);
  let state = "empty";
  if(ratio >= 0.8) state = "full";
  else if(ratio >= 0.4) state = "building";
  else if(ratio > 0) state = "dim";
  document.getElementById("flame-visual").dataset.state = state;
  document.getElementById("flame-label").textContent = COPY.flameStates[state];
}

/* ============================================================
   ASCENT VISUAL
   ============================================================ */
function renderAscent(currentD){
  const path = document.getElementById("ascent-path-fill");
  const totalLen = path.getTotalLength();
  const seasonLen = getSeasonLength();
  const progress = Math.min(1, (currentD - 1 + dayCompletionRatio(currentD)) / seasonLen);
  path.style.strokeDasharray = totalLen;
  path.style.strokeDashoffset = String(totalLen * (1 - progress));

  const nodesWrap = document.getElementById("ascent-nodes");
  nodesWrap.innerHTML = "";
  const checkpointDays = getMilestones().map(m=>m.day);
  const wrapRect = { w: 1000, h: 220 };
  const step = seasonLen > 60 ? Math.ceil(seasonLen/60) : 1; // keep node count sane on long seasons
  for(let d=1; d<=seasonLen; d += step){
    const t = (d-1)/(seasonLen-1 || 1);
    const pt = path.getPointAtLength(t * totalLen);
    const node = document.createElement("div");
    node.className = "ascent-node" + (checkpointDays.includes(d) ? " checkpoint":"");
    if(d < currentD || (d===currentD && dayCompletionRatio(d) >= 0.8)) node.classList.add("passed");
    node.style.left = (pt.x / wrapRect.w * 100) + "%";
    node.style.top = (pt.y / wrapRect.h * 100) + "%";
    if(checkpointDays.includes(d)){
      const label = document.createElement("div");
      label.className = "ascent-node-label";
      label.textContent = "D" + d;
      node.appendChild(label);
    }
    nodesWrap.appendChild(node);
  }
}

/* ============================================================
   CLOSE DAY — archives; the calendar (not this action) advances
   ============================================================ */
function closeDay(d){
  const dd = dayData(d);
  const op = currentOp();
  dd[op].closed = true;
  saveState();
  showDailyCloseCeremony(op, d);
  setTimeout(()=>{
    renderMission();
    renderArchive();
    renderSignal();
    updateSky();
    cloudCreateBackup(`Automático — día ${d} (${getParticipantName(op)})`);
  }, 0);
}

function showToast(text){
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = text;
  document.body.appendChild(toast);
  requestAnimationFrame(()=> toast.classList.add("show"));
  setTimeout(()=>{
    toast.classList.remove("show");
    setTimeout(()=> toast.remove(), 900);
  }, 2400);
}

/* ============================================================
   PILLARS VIEW
   ============================================================ */
function renderPillars(){
  const grid = document.getElementById("pillars-grid");
  grid.innerHTML = "";
  getPillars().forEach(p=>{
    const card = document.createElement("div");
    card.className = "pillar-card reveal";
    card.style.setProperty("--pillar-accent", PILLAR_COLORS[p.id] || "var(--ember)");
    const itemsHtml = `<ul class="pillar-items">${p.items.map(i=>`<li>${i}</li>`).join("")}</ul>`;
    card.innerHTML = `
      <h3 class="pillar-name">${p.name}</h3>
      <p class="pillar-tag">${p.tag}</p>
      <p class="pillar-desc">${p.desc}</p>
      ${itemsHtml}`;
    card.addEventListener("click", ()=> card.classList.toggle("expanded"));
    grid.appendChild(card);
  });
  observeReveals(grid);
}

/* ============================================================
   ARCHIVE VIEW
   ============================================================ */
function renderArchive(){
  const list = document.getElementById("archive-list");
  list.innerHTML = "";
  const op = currentOp();
  const today = getCurrentDay();
  let any = false;
  for(let d=1; d<today; d++){
    const dd = STATE.days[d];
    any = true;
    const entry = document.createElement("div");
    entry.className = "archive-entry reveal";
    if(!dd || !dd[op] || !dd[op].closed){
      entry.classList.add("missed");
      entry.innerHTML = `<p class="archive-day">DÍA ${String(d).padStart(2,"0")}</p><p class="archive-a missed-label">Día incompleto — no se cerró a tiempo.</p>`;
    }else{
      const r = dd[op].reflection;
      entry.innerHTML = `
        <p class="archive-day">DÍA ${String(d).padStart(2,"0")}</p>
        ${r.q1 ? `<p class="archive-q">Qué hice bien</p><p class="archive-a">${escapeHtml(r.q1)}</p>`:""}
        ${r.q2 ? `<p class="archive-q">Qué me costó más</p><p class="archive-a">${escapeHtml(r.q2)}</p>`:""}
        ${r.q3 ? `<p class="archive-q">Qué haré mejor mañana</p><p class="archive-a">${escapeHtml(r.q3)}</p>`:""}
      `;
    }
    list.appendChild(entry);
  }
  if(!any){
    list.innerHTML = `<p class="archive-empty">El archivo está vacío. Se irá llenando noche tras noche.</p>`;
  }
  observeReveals(list);
}

/* ============================================================
   SIGNAL VIEW (shared messages)
   ============================================================ */
function renderSignal(){
  const list = document.getElementById("signal-list");
  list.innerHTML = "";
  let any = false;
  const today = getCurrentDay();
  for(let d=1; d<=today; d++){
    const dd = STATE.days[d];
    if(!dd) continue;
    const bothClosed = dd.felipe.closed && dd.mari.closed;
    const hasNotes = dd.felipe.note || dd.mari.note;
    if(!hasNotes) continue;
    any = true;
    const entry = document.createElement("div");
    entry.className = "signal-entry reveal";
    if(bothClosed){
      entry.innerHTML = `
        <p class="signal-day">DÍA ${String(d).padStart(2,"0")}</p>
        ${dd.felipe.note ? `<p class="signal-body">"${escapeHtml(dd.felipe.note)}" — ${getParticipantName("felipe")}</p>`:""}
        ${dd.mari.note ? `<p class="signal-body">"${escapeHtml(dd.mari.note)}" — ${getParticipantName("mari")}</p>`:""}`;
    }else{
      entry.innerHTML = `
        <p class="signal-day">DÍA ${String(d).padStart(2,"0")}</p>
        <p class="signal-locked">Un mensaje espera a que ambos cerréis el día.</p>`;
    }
    list.appendChild(entry);
  }
  if(!any){
    list.innerHTML = `<p class="signal-empty">Todavía no hay señales. Escribe algo esta noche.</p>`;
  }
  observeReveals(list);
}

function escapeHtml(str){
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

/* ============================================================
   CEREMONIES (milestone beats)
   ============================================================ */
function pendingMilestone(){
  const d = getCurrentDay();
  const milestone = getMilestones().find(m=>m.day === d);
  if(!milestone) return null;
  if(getConfig().ceremoniesLocked[milestone.index]) return null;
  if(STATE.seenCeremonies.includes(milestone.index)) return null;
  return milestone;
}

function maybeShowCeremony(){
  const milestone = pendingMilestone();
  if(milestone) showCeremony(milestone.index, milestone.content);
}

function showCeremony(index, ceremony, onClose, previewOnly){
  const overlay = document.createElement("div");
  overlay.className = "ceremony-overlay";
  const bodyHtml = ceremony.body.map(line=>`<p>${line}</p>`).join("");
  let extra = "";
  if(ceremony.letter) extra = `<div id="letter-box" style="max-width:560px;"></div>`;
  if(ceremony.final){
    extra = `
      <p class="reveal-title" style="font-size:clamp(32px,6vw,64px); margin-top:10px;">PROJECT ASCEND</p>
      <p class="reveal-tag">Season I — Completed</p>
      <p style="font-family:var(--f-display); font-style:italic; color:var(--text-dim); margin-top:26px;">Nos vemos en la próxima misión.</p>
      <div class="classified-card">Season II — Clasificado</div>`;
  }
  overlay.innerHTML = `
    <p class="ceremony-eyebrow">${ceremony.title}${previewOnly ? " (vista previa)" : ""}</p>
    <div class="ceremony-body">${bodyHtml}</div>
    ${extra}
    <button class="ceremony-close">Continuar</button>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(()=> overlay.classList.add("show"));

  const paras = overlay.querySelectorAll(".ceremony-body p");
  paras.forEach((p,i)=>{
    setTimeout(()=>{ p.style.transition="opacity 1.2s ease"; p.style.opacity="1"; }, 500 + i*1100);
  });
  if(ceremony.final){
    const cc = overlay.querySelector(".classified-card");
    setTimeout(()=>{ cc.style.transition = "opacity 1.5s ease"; cc.style.opacity = "1"; }, 500 + paras.length*1100 + 1600);
  }
  if(ceremony.letter){
    const box = overlay.querySelector("#letter-box");
    setTimeout(()=>{
      box.innerHTML = STATE.letter
        ? `<p style="font-family:var(--f-display); font-style:italic; color:var(--text); font-size:16px; line-height:1.7; white-space:pre-wrap;">${escapeHtml(STATE.letter)}</p>`
        : `<p style="color:var(--text-faint); font-size:13px;">No se guardó ninguna carta en el día 1.</p>`;
      box.style.transition = "opacity 1.2s ease"; box.style.opacity="0";
      requestAnimationFrame(()=> box.style.opacity = "1");
    }, 500 + paras.length*1100);
  }
  overlay.querySelector(".ceremony-close").addEventListener("click", ()=>{
    if(!previewOnly){ STATE.seenCeremonies.push(index); saveState(); }
    overlay.classList.remove("show");
    setTimeout(()=>{ overlay.remove(); if(onClose) onClose(); }, 1200);
  });
}

/* ============================================================
   DAY 1 — capture letter to future self
   ============================================================ */
function maybeShowLetterCapture(){
  if(getCurrentDay() !== 1 || STATE.letter || STATE.seenCeremonies.includes("letter-capture")) return;
  const overlay = document.createElement("div");
  overlay.className = "ceremony-overlay";
  overlay.innerHTML = `
    <p class="ceremony-eyebrow">Antes de empezar</p>
    <div class="ceremony-body"><p style="opacity:1;">Escribid una carta a quienes seréis cerca del final.</p></div>
    <textarea id="letter-textarea" rows="6" style="width:100%; max-width:560px; background:var(--surface); border:1px solid var(--border); border-radius:4px; color:var(--text); padding:14px; font-size:14px; margin-top:20px;" placeholder="Querido nosotros del futuro..."></textarea>
    <button class="ceremony-close" id="letter-save">Sellar la carta</button>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(()=> overlay.classList.add("show"));
  overlay.querySelector("#letter-save").addEventListener("click", ()=>{
    STATE.letter = overlay.querySelector("#letter-textarea").value.trim();
    STATE.seenCeremonies.push("letter-capture");
    saveState();
    overlay.classList.remove("show");
    setTimeout(()=> overlay.remove(), 1000);
  });
}

/* ============================================================
   AMBIENT SOUND — optional, never autoplay
   A small generative engine: an evolving pad that drifts through
   a slow chord progression, a soft filter sweep, and a sparse,
   never-quite-repeating arpeggio for movement.
   ============================================================ */
let audioCtx = null;
let ambientPlaying = false;
let ambientChain = null;      // persistent nodes (master, filter, delay)
let padVoices = [];           // oscillators currently sounding the pad
let arpTimer = null;
let chordTimer = null;
let heartbeatTimer = null;
let chimeTimer = null;
let chordIndex = 0;

// four cinematic-leaning chords (root frequencies, Hz) — A minor add9 family,
// plus a fifth brighter "lift" chord that surfaces occasionally for contrast.
const CHORDS = [
  [110.00, 130.81, 164.81, 196.00],   // Am9-ish
  [98.00,  130.81, 174.61, 220.00],   // Fmaj9-ish
  [130.81, 164.81, 196.00, 246.94],   // Cmaj9-ish
  [110.00, 146.83, 196.00, 220.00],   // Gsus2/A-ish
  [146.83, 185.00, 220.00, 293.66]    // D major add9 — the "lift"
];
const ARP_SCALE = [220.00, 246.94, 293.66, 329.63, 392.00, 440.00]; // A pentatonic-ish, one octave up

function toggleAmbient(){
  if(!audioCtx){
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return;
    audioCtx = new AC();
  }
  if(audioCtx.state === "suspended") audioCtx.resume();
  ambientPlaying ? stopAmbient() : startAmbient();
}

function buildChain(){
  const ctx = audioCtx;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  filter.Q.value = 0.4;

  // gentle slow sweep on the filter so the pad seems to breathe
  const filterLfo = ctx.createOscillator();
  filterLfo.frequency.value = 0.015;
  const filterLfoGain = ctx.createGain();
  filterLfoGain.gain.value = 420;
  filterLfo.connect(filterLfoGain);
  filterLfoGain.connect(filter.frequency);
  filterLfo.start();

  // short feedback delay for width/space, used mainly by the arpeggio
  const delay = ctx.createDelay(1.2);
  delay.delayTime.value = 0.42;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.32;
  const delayWet = ctx.createGain();
  delayWet.gain.value = 0.5;
  delay.connect(feedback); feedback.connect(delay);
  delay.connect(delayWet); delayWet.connect(filter);

  filter.connect(master);
  master.connect(ctx.destination);

  return { master, filter, delay, filterLfo, filterLfoGain };
}

function startPadChord(freqs, transitionTime){
  const ctx = audioCtx;
  const newVoices = [];
  freqs.forEach((f, i)=>{
    const osc = ctx.createOscillator();
    osc.type = i === 0 ? "sine" : "triangle";
    osc.frequency.setValueAtTime(f, ctx.currentTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.11 / (i + 1), ctx.currentTime + transitionTime);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if(pan) pan.pan.value = (i % 2 === 0 ? -1 : 1) * (0.15 + i * 0.08);
    osc.connect(gain);
    if(pan){ gain.connect(pan); pan.connect(ambientChain.filter); }
    else{ gain.connect(ambientChain.filter); }
    osc.start();
    newVoices.push({ osc, gain });
  });
  // fade out and stop the previous chord's voices
  const oldVoices = padVoices;
  oldVoices.forEach(v=>{
    v.gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + transitionTime);
    setTimeout(()=>{ try{ v.osc.stop(); }catch(e){} }, (transitionTime + 0.3) * 1000);
  });
  padVoices = newVoices;
}

function scheduleChordProgression(){
  startPadChord(CHORDS[chordIndex], 5);
  chordTimer = setTimeout(()=>{
    // mostly step forward through the darker progression; sometimes reach for the lift chord
    chordIndex = Math.random() < 0.22 ? 4 : (chordIndex + 1) % 4;
    scheduleChordProgression();
  }, 24000 + Math.random() * 9000);
}

function playChime(){
  if(!ambientPlaying) return;
  const ctx = audioCtx;
  const vol = myPrefs(STATE.operative).musicVolume ?? 0.7;
  const freq = ARP_SCALE[ARP_SCALE.length - 1] * 2;
  const osc = ctx.createOscillator();
  osc.type = "sine"; osc.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.02 * vol, ctx.currentTime + 0.6);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 6);
  osc.connect(gain); gain.connect(ambientChain.delay); gain.connect(ambientChain.filter);
  osc.start(); osc.stop(ctx.currentTime + 6.2);
  chimeTimer = setTimeout(playChime, 40000 + Math.random() * 30000);
}

function pulseHeartbeat(){
  if(!ambientPlaying) return;
  const ctx = audioCtx;
  const root = CHORDS[chordIndex][0] / 2; // an octave below the current chord root
  [0, 0.18].forEach((offset, i)=>{
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = root;
    const g = ctx.createGain();
    const startAt = ctx.currentTime + offset;
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(i === 0 ? 0.05 : 0.035, startAt + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + (i === 0 ? 0.5 : 0.35));
    osc.connect(g); g.connect(ambientChain.filter);
    osc.start(startAt); osc.stop(startAt + 0.6);
  });
  heartbeatTimer = setTimeout(pulseHeartbeat, 11000 + Math.random() * 6000);
}

function pluckArpNote(){
  if(!ambientPlaying) return;
  const ctx = audioCtx;
  const freq = ARP_SCALE[Math.floor(Math.random() * ARP_SCALE.length)];
  const vol = myPrefs(STATE.operative).musicVolume ?? 0.7;

  // two detuned partials + a soft attack/decay shape reads more like a felt piano than a synth blip
  [1, 2.01].forEach((mult, i)=>{
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq * mult;
    const gain = ctx.createGain();
    const peak = (i === 0 ? 0.05 : 0.014) * vol;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(peak, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (i === 0 ? 3.4 : 1.6));
    osc.connect(gain);
    gain.connect(ambientChain.delay);
    gain.connect(ambientChain.filter);
    osc.start();
    osc.stop(ctx.currentTime + 3.5);
  });

  arpTimer = setTimeout(pluckArpNote, 5500 + Math.random() * 7500);
}

function startAmbient(){
  ambientChain = buildChain();
  const vol = myPrefs(STATE.operative).musicVolume ?? 0.7;
  ambientChain.master.gain.linearRampToValueAtTime(0.09 * vol, audioCtx.currentTime + 3);
  chordIndex = 0;
  scheduleChordProgression();
  arpTimer = setTimeout(pluckArpNote, 4000);
  heartbeatTimer = setTimeout(pulseHeartbeat, 9000);
  chimeTimer = setTimeout(playChime, 22000);
  ambientPlaying = true;
  updateAmbientBtn();
}

function stopAmbient(){
  ambientPlaying = false;
  clearTimeout(arpTimer);
  clearTimeout(chordTimer);
  clearTimeout(heartbeatTimer);
  clearTimeout(chimeTimer);
  if(ambientChain){
    const ctx = audioCtx;
    const chain = ambientChain;
    chain.master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 1.8);
    const voices = padVoices.slice();
    setTimeout(()=>{
      voices.forEach(v=>{ try{ v.osc.stop(); }catch(e){} });
      try{ chain.filterLfo.stop(); }catch(e){}
    }, 2000);
    padVoices = [];
  }
  updateAmbientBtn();
}

function updateAmbientBtn(){
  const btn = document.getElementById("ambient-btn");
  if(!btn) return;
  btn.textContent = ambientPlaying ? "🔇 Silencio" : "🎵 Activar ambiente";
  btn.classList.toggle("playing", ambientPlaying);
}
document.getElementById("ambient-btn").addEventListener("click", toggleAmbient);

/* ============================================================
   SOUND EFFECTS — clicks, navigation, scroll reveals
   Synthesized (no audio files), always short and quiet.
   ============================================================ */
let sfxCtx = null;
function ensureSfxCtx(){
  if(!sfxCtx){
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return null;
    sfxCtx = new AC();
  }
  if(sfxCtx.state === "suspended") sfxCtx.resume();
  return sfxCtx;
}

function sfxVol(){ return myPrefs(STATE.operative).sfxVolume ?? 0.7; }

function playTone(freq, duration, type, peak){
  const ctx = ensureSfxCtx(); if(!ctx) return;
  const osc = ctx.createOscillator(); osc.type = type || "sine"; osc.frequency.value = freq;
  const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 2400; filter.Q.value = 0.3;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.linearRampToValueAtTime(peak * sfxVol(), ctx.currentTime + 0.035);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  osc.connect(filter); filter.connect(g); g.connect(ctx.destination);
  osc.start(); osc.stop(ctx.currentTime + duration + 0.03);
}

function playClickSfx(){ playTone(520, 0.16, "sine", 0.025); }
function playCheckSfx(on){ playTone(on ? 660 : 440, 0.22, "sine", 0.03); }
function playRevealTick(){ playTone(980, 0.09, "sine", 0.008); }

function playWhooshSfx(){
  const ctx = ensureSfxCtx(); if(!ctx) return;
  const len = ctx.sampleRate * 0.5;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for(let i=0;i<len;i++) data[i] = (Math.random()*2-1) * (1 - i/len);
  const noise = ctx.createBufferSource(); noise.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = "bandpass"; filter.Q.value = 0.5;
  filter.frequency.setValueAtTime(1100, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.5);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.045 * sfxVol(), ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
  noise.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
  noise.start(); noise.stop(ctx.currentTime + 0.52);
}

document.addEventListener("click", (e)=>{
  if(e.target.closest(".item-check")) return; // handled separately, with on/off pitch
  if(e.target.closest("button, .identity-btn, .pillar-card")) playClickSfx();
});

/* throttled tick whenever a section breathes into view while scrolling */
let lastRevealTick = 0;
function maybeTick(){
  const now = performance.now();
  if(now - lastRevealTick > 220){ playRevealTick(); lastRevealTick = now; }
}

/* ============================================================
   SCROLL REVEAL
   ============================================================ */
const revealObserver = new IntersectionObserver((entries)=>{
  entries.forEach(entry=>{
    if(entry.isIntersecting){
      entry.target.classList.add("in-view");
      revealObserver.unobserve(entry.target);
      maybeTick();
    }
  });
}, { threshold: 0.12 });
function observeReveals(root){
  root.querySelectorAll(".reveal:not(.in-view)").forEach(el=> revealObserver.observe(el));
}

/* ============================================================
   CINEMATIC SCROLL PARALLAX
   Deliberately native scrolling — no wheel-event hijacking.
   Premium sites (Apple, Linear, Arc, Stripe) all rely on the
   browser's own scroll physics; trying to reimplement it in JS
   is what made this feel "off" no matter how it was tuned.
   ============================================================ */
(function setupScrollParallax(){
  const app = document.getElementById("app");
  const sky = document.getElementById("sky");
  let ticking = false;
  function applyParallax(){
    if(sky) sky.style.transform = `translateY(${Math.min(app.scrollTop * 0.12, 70)}px)`;
    ticking = false;
  }
  app.addEventListener("scroll", ()=>{
    if(!ticking){ ticking = true; requestAnimationFrame(applyParallax); }
  }, { passive: true });
})();

/* ============================================================
   LIVING BACKGROUND — sky gradient, fog, dust, stars
   ============================================================ */
function lerp(a,b,t){ return a + (b-a)*t; }
function lerpColor(c1, c2, t){
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t))
  ].join(",");
}

function seededRandom(seed){
  let x = Math.sin(seed * 999) * 10000;
  return x - Math.floor(x);
}

function initDust(){
  const wrap = document.getElementById("sky-dust");
  if(!wrap || wrap.children.length) return;
  const count = 15;
  for(let i=0; i<count; i++){
    const dot = document.createElement("span");
    dot.className = "dust-mote";
    const left = seededRandom(i*3.1) * 100;
    const delay = seededRandom(i*7.7) * 14;
    const dur = 14 + seededRandom(i*5.3) * 12;
    const size = 1.5 + seededRandom(i*2.2) * 2;
    dot.style.left = left + "%";
    dot.style.animationDelay = "-" + delay + "s";
    dot.style.animationDuration = dur + "s";
    dot.style.width = size + "px";
    dot.style.height = size + "px";
    wrap.appendChild(dot);
  }
}

function updateSky(){
  const d = getCurrentDay();
  const len = getSeasonLength();
  const progress = Math.max(0, Math.min(1, (d - 1) / Math.max(1,(len-1))));

  const horizon = lerpColor([48,26,14], [20,14,34], progress);      // warm ember dawn -> cool dusk
  const mid = lerpColor([20,14,20], [12,10,26], progress);
  const auroraA = lerpColor([232,163,61], [124,92,214], progress);  // ember -> violet aurora
  const auroraB = lerpColor([200,90,60], [70,140,190], progress);   // ember-rose -> teal aurora
  const grad = document.getElementById("sky-gradient");
  if(grad){
    grad.style.background = `
      radial-gradient(ellipse 70% 40% at 15% 100%, rgba(${auroraA},0.16), transparent 60%),
      radial-gradient(ellipse 60% 35% at 85% 15%, rgba(${auroraB},0.12), transparent 65%),
      linear-gradient(to top, rgba(${horizon},0.55) 0%, rgba(${mid},0.5) 45%, rgba(5,6,10,0) 100%)`;
  }

  // stars accumulate with cumulative discipline across the whole archive
  let totalDone = 0, totalPossible = 0;
  const nnCount = getNonNegotiables().length;
  for(let dd=1; dd<=len; dd++){
    const day = STATE.days[dd];
    const orders = getOrdersForDay(dd);
    totalPossible += (orders.length + nnCount) * 2;
    if(!day) continue;
    ["felipe","mari"].forEach(op=>{
      totalDone += Object.values(day[op].orders).filter(Boolean).length;
      totalDone += Object.values(day[op].nonneg).filter(Boolean).length;
    });
  }
  const maxStars = 48;
  const starCount = Math.round(maxStars * Math.min(1, totalPossible ? totalDone/totalPossible : 0) + progress * 10);
  renderStars(Math.min(maxStars, starCount));

  initDust();
}

function renderStars(count){
  const wrap = document.getElementById("sky-stars");
  if(!wrap) return;
  const existing = wrap.children.length;
  if(count <= existing) return;
  for(let i=existing; i<count; i++){
    const star = document.createElement("span");
    star.className = "star";
    star.style.left = (seededRandom(i*1.37) * 100) + "%";
    star.style.top = (seededRandom(i*2.71) * 62) + "%";
    const size = 1 + seededRandom(i*4.13) * 1.6;
    star.style.width = size + "px";
    star.style.height = size + "px";
    star.style.animationDelay = (seededRandom(i*6.5) * 4) + "s";
    wrap.appendChild(star);
    requestAnimationFrame(()=> star.classList.add("in"));
  }
}

/* ============================================================
   LIVE CLOCK
   ============================================================ */
let clockInterval = null;
let lastClockHour = null;
function startClock(){
  if(clockInterval) return;
  tickClock();
  clockInterval = setInterval(tickClock, 1000);
}
function tickClock(){
  const el = document.getElementById("clock-time");
  const wrap = document.getElementById("live-clock");
  if(!el) return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2,"0");
  const mm = String(now.getMinutes()).padStart(2,"0");
  const text = `${hh}:${mm}`;
  if(el.textContent !== text){
    if(lastClockHour !== null && lastClockHour !== hh){
      wrap.classList.add("tick");
      playRevealTick();
      setTimeout(()=> wrap.classList.remove("tick"), 550);
    }
    lastClockHour = hh;
    el.textContent = text;
  }
}

/* ============================================================
   THEME + PERSONALIZATION
   ============================================================ */
function currentThemeKey(){
  const op = STATE.operative;
  if(op && op !== "admin") return myPrefs(op).theme;
  return getConfig().theme || "midnight";
}

function applyTheme(){
  const themeKey = currentThemeKey();
  const prefs = myPrefs(STATE.operative);
  const theme = THEMES[themeKey] || THEMES.midnight;
  const root = document.documentElement.style;
  root.setProperty("--bg", theme.bg);
  root.setProperty("--surface", theme.surface);
  root.setProperty("--text", theme.text);
  root.setProperty("--ember", theme.accent);
  root.setProperty("--ember-dim", theme.accentDim);
  root.setProperty("--ember-glow", theme.accent + "59");
  root.setProperty("--particle-opacity", prefs.particleIntensity);
  const isMobile = window.matchMedia("(max-width: 720px)").matches;
  root.setProperty("--glass-blur", (prefs.glassIntensity * (isMobile ? 10 : 18)) + "px");
  document.body.dataset.theme = themeKey;
}

/* ============================================================
   DAILY WELCOME — a short personalized greeting once per calendar day
   ============================================================ */
function yesterdayStats(op){
  const d = getCurrentDay();
  if(d <= 1) return null;
  const dd = STATE.days[d - 1];
  if(!dd || !dd[op]) return { closed: false, ratio: 0 };
  const opData = dd[op];
  const done = Object.values(opData.orders).filter(Boolean).length + Object.values(opData.nonneg).filter(Boolean).length;
  const possible = 3 + getNonNegotiables().length;
  return { closed: opData.closed, ratio: possible ? done/possible : 0 };
}

function pickWelcomeMessage(op){
  const d = getCurrentDay();
  if(d <= 1) return WELCOME_MESSAGES.first[0];
  const stats = yesterdayStats(op);
  let base;
  if(!stats || !stats.closed) base = pick(WELCOME_MESSAGES.missed);
  else if(stats.ratio >= 0.85) base = pick(WELCOME_MESSAGES.great);
  else if(stats.ratio >= 0.5) base = pick(WELCOME_MESSAGES.good);
  else base = pick(WELCOME_MESSAGES.partial);

  // occasionally fold in a note about their weakest attribute, for real variety
  if(d % 3 === 0){
    const allStats = computeStats(op);
    const weak = weakestStat(allStats);
    if(allStats[weak] < 60){
      base += ` ${STAT_LABELS[weak]} es donde más te está costando ahora mismo — un poco cada día basta.`;
    }
  }
  return base;
}
function pick(arr){ return arr[Math.floor(Math.random()*arr.length)]; }

function maybeShowDailyWelcome(){
  const op = STATE.operative;
  const d = getCurrentDay();
  const cfg = getConfig();
  if(!cfg.lastWelcomeShownDay) cfg.lastWelcomeShownDay = { felipe:0, mari:0 };
  if(cfg.lastWelcomeShownDay[op] === d) return;
  cfg.lastWelcomeShownDay[op] = d;
  saveState();

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Buenos días" : hour < 20 ? "Buenas tardes" : "Buenas noches";
  const message = pickWelcomeMessage(op);

  const overlay = document.createElement("div");
  overlay.className = "ceremony-overlay welcome-overlay";
  overlay.innerHTML = `
    <p class="ceremony-eyebrow">${greeting}, ${getParticipantName(op)}.</p>
    <div class="ceremony-body">
      <p style="opacity:1;">Día ${d} de PROJECT ASCEND</p>
      <p>${message}</p>
    </div>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(()=> overlay.classList.add("show"));
  const paras = overlay.querySelectorAll(".ceremony-body p");
  paras[1].style.transition = "opacity 1.2s ease";
  setTimeout(()=>{ paras[1].style.opacity = "1"; }, 900);
  const dismiss = ()=>{
    overlay.classList.remove("show");
    setTimeout(()=> overlay.remove(), 1000);
  };
  overlay.addEventListener("click", dismiss);
  setTimeout(dismiss, 5000);
}


function openAdminRoom(fromMount){
  document.querySelectorAll(".view").forEach(v=>{ v.classList.remove("active"); v.classList.remove("view-in"); });
  let room = document.getElementById("admin-room");
  if(room) room.remove();
  room = document.createElement("div");
  room.id = "admin-room";
  room.className = "admin-room";
  room.innerHTML = adminRoomTemplate();
  document.body.appendChild(room);
  requestAnimationFrame(()=> room.classList.add("show"));
  bindAdminRoom(room);
}

function closeAdminRoom(){
  const room = document.getElementById("admin-room");
  if(room){ room.classList.remove("show"); setTimeout(()=> room.remove(), 500); }
  if(STATE.operative === "admin") switchProfile();
}

function adminRoomTemplate(){
  const cfg = getConfig();
  const milestones = getMilestones();
  return `
  <div class="admin-scroll">
    <div class="admin-header">
      <div>
        <p class="ceremony-eyebrow" style="margin-bottom:6px;">Sala de Control</p>
        <p class="admin-sub">Configura la misión sin tocar el código.</p>
      </div>
      <button id="admin-exit" class="ceremony-close">Salir</button>
    </div>

    <section class="admin-panel">
      <h4>Participantes</h4>
      <div class="admin-row">
        <div class="admin-col">
          <label>Nombre — Operativo 1</label>
          <input class="admin-field" id="cfg-name-felipe" value="${cfg.participantNames.felipe}">
          <label>Foto</label>
          <input type="file" accept="image/*" id="cfg-photo-felipe" class="admin-field">
        </div>
        <div class="admin-col">
          <label>Nombre — Operativo 2</label>
          <input class="admin-field" id="cfg-name-mari" value="${cfg.participantNames.mari}">
          <label>Foto</label>
          <input type="file" accept="image/*" id="cfg-photo-mari" class="admin-field">
        </div>
      </div>
      <button class="btn-primary" id="save-participants">Guardar participantes</button>
    </section>

    <section class="admin-panel">
      <h4>Temporada</h4>
      <div class="admin-row">
        <div class="admin-col">
          <label>Duración (días)</label>
          <input class="admin-field" type="number" min="1" max="365" id="cfg-season-length" value="${cfg.seasonLength}">
        </div>
        <div class="admin-col">
          <label>Fecha de inicio</label>
          <input class="admin-field" type="date" id="cfg-start-date" value="${cfg.seasonStartDate || ""}">
        </div>
      </div>
      <div class="admin-row" style="margin-top:10px;">
        <button class="btn-primary" id="start-season-today">Iniciar temporada hoy</button>
        <button class="btn-secondary" id="save-start-date">Guardar fecha manual</button>
        ${cfg.seasonPausedAt
          ? `<button class="btn-secondary" id="resume-season">Reanudar temporada</button>`
          : `<button class="btn-secondary" id="pause-season">Pausar temporada</button>`}
        <button class="btn-danger" id="finish-season">Finalizar temporada ahora</button>
      </div>
      <p class="admin-status">${cfg.seasonPausedAt ? `⏸ Pausada desde ${cfg.seasonPausedAt}. ` : ""}${cfg.seasonStartDate ? `Temporada activa desde ${cfg.seasonStartDate}. Día calculado hoy: ${getCurrentDay()} / ${cfg.seasonLength}.` : "La temporada todavía no ha comenzado."}</p>

      <div class="admin-row" style="margin-top:18px;">
        <div class="admin-col">
          <label>Modo desarrollador — saltar al día</label>
          <input class="admin-field" type="number" min="1" max="${cfg.seasonLength}" id="cfg-dev-day" value="${cfg.devDayOverride || ""}" placeholder="vacío = usar fecha real">
        </div>
      </div>
      <div class="admin-row" style="margin-top:10px;">
        <button class="btn-primary" id="apply-dev-day">Aplicar salto</button>
        <button class="btn-secondary" id="clear-dev-day">Usar fecha real</button>
      </div>
    </section>

    <section class="admin-panel">
      <h4>Pilares</h4>
      <p class="admin-hint">Felipe y Mari ya tienen su propia etiqueta y descripción personalizada para cada pilar. Aquí controlas el nombre y los elementos.</p>
      <div id="pillars-editor"></div>
      <button class="btn-primary" id="save-pillars">Guardar pilares</button>
    </section>

    <section class="admin-panel">
      <h4>Misiones diarias (Órdenes)</h4>
      <p class="admin-hint">Una por línea, formato: Verbo | detalle</p>
      <p class="admin-hint">Esto sobrescribe las misiones personalizadas de ambos. Déjalo tal cual si prefieres mantener las misiones personalizadas de Felipe y Mari.</p>
      <textarea class="admin-textarea" id="cfg-orders" rows="6">${(cfg.orderPoolCustomized ? cfg.orderPool : DEFAULT_ORDER_POOL).map(o=>`${o.verb} | ${o.detail}`).join("\n")}</textarea>
      <button class="btn-primary" id="save-orders">Guardar misiones</button>
      <button class="btn-secondary" id="restore-personal-orders">Restaurar misiones personalizadas</button>
    </section>

    <section class="admin-panel">
      <h4>Innegociables</h4>
      <p class="admin-hint">Uno por línea. Felipe y Mari ya tienen los suyos personalizados — esto sobrescribe ambos si lo guardas.</p>
      <textarea class="admin-textarea" id="cfg-nonneg" rows="6">${(cfg.nonNegotiablesCustomized ? cfg.nonNegotiables : DEFAULT_NON_NEGOTIABLES).map(n=>n.label).join("\n")}</textarea>
      <button class="btn-primary" id="save-nonneg">Guardar innegociables</button>
      <button class="btn-secondary" id="restore-personal-nonneg">Restaurar innegociables personalizados</button>
    </section>

    <section class="admin-panel">
      <h4>Ceremonias</h4>
      <div class="admin-ceremonies">
        ${milestones.map(m=>`
          <label class="admin-toggle">
            <input type="checkbox" data-idx="${m.index}" class="ceremony-lock-toggle" ${cfg.ceremoniesLocked[m.index] ? "checked":""}>
            <span>${m.content.title} — día ${m.day} ${cfg.ceremoniesLocked[m.index] ? "(bloqueada)":"(activa)"}</span>
          </label>`).join("")}
      </div>
      <div class="admin-row" style="margin-top:14px;">
        ${milestones.map(m=>`<button class="btn-secondary ceremony-replay-btn" data-idx="${m.index}">Repetir: ${m.content.title}</button>`).join("")}
      </div>
    </section>

    <section class="admin-panel">
      <h4>Cuentas y contraseñas</h4>
      <p class="admin-hint">Ya no hay códigos locales — Felipe, Mari y Administrador son cuentas reales de Supabase Auth. Cada uno puede cambiar su propia contraseña desde sus propios Ajustes (⚙).</p>
      <p class="admin-hint">Si alguien olvida su contraseña, resetéala desde el Dashboard de Supabase → Authentication → Users → selecciona la cuenta → "Reset password".</p>
    </section>

    <section class="admin-panel">
      <h4>Exportar / Importar</h4>
      <div class="admin-row">
        <button class="btn-secondary" id="export-progress">Exportar progreso</button>
        <label class="btn-secondary" style="cursor:pointer;">
          Importar progreso
          <input type="file" accept="application/json" id="import-progress" style="display:none;">
        </label>
      </div>
    </section>

    <section class="admin-panel">
      <h4>Copias de seguridad</h4>
      <p class="admin-hint">Se crea una automáticamente cada vez que alguien cierra un día. Se guardan las últimas 30.</p>
      <button class="btn-secondary" id="manual-backup" style="margin-bottom:14px;">Crear copia manual ahora</button>
      <div id="backups-list" class="backups-list"></div>
    </section>

    <section class="admin-panel">
      <h4>Desarrollador</h4>
      <p class="admin-hint">Sonidos</p>
      <div class="admin-row" style="margin-bottom:16px;">
        <button class="btn-secondary dev-sfx-btn" data-sfx="click">Clic</button>
        <button class="btn-secondary dev-sfx-btn" data-sfx="checkOn">Casilla ✓</button>
        <button class="btn-secondary dev-sfx-btn" data-sfx="checkOff">Casilla ✗</button>
        <button class="btn-secondary dev-sfx-btn" data-sfx="whoosh">Whoosh</button>
        <button class="btn-secondary dev-sfx-btn" data-sfx="tick">Tick</button>
        <button class="btn-secondary dev-sfx-btn" data-sfx="promotion">Ascenso</button>
      </div>
      <p class="admin-hint">Animaciones</p>
      <div class="admin-row" style="margin-bottom:16px;">
        <button class="btn-secondary" id="dev-preview-lock">Vista previa: bloqueo de día</button>
        <button class="btn-secondary" id="dev-preview-welcome">Vista previa: bienvenida</button>
        <button class="btn-secondary" id="dev-preview-rank">Vista previa: ascenso de rango</button>
      </div>
      <p class="admin-hint">Almacenamiento</p>
      <div id="storage-viewer" class="storage-viewer"></div>
    </section>

    <section class="admin-panel">
      <h4>Repetir la introducción</h4>
      <p class="admin-hint">Vuelve a ver el portal, el silencio y el briefing desde cero — sin borrar el progreso ni la configuración.</p>
      <button class="btn-secondary" id="replay-intro">Repetir introducción</button>
    </section>

    <section class="admin-panel admin-danger">
      <h4>Reinicios (solo pruebas)</h4>
      <div class="admin-row">
        <button class="btn-danger" id="restart-season">Reiniciar temporada completa</button>
        <button class="btn-danger" id="restart-felipe">Reiniciar a ${getParticipantName("felipe")}</button>
        <button class="btn-danger" id="restart-mari">Reiniciar a ${getParticipantName("mari")}</button>
        <button class="btn-danger" id="wipe-all">Borrar todo</button>
      </div>
    </section>
  </div>`;
}

async function renderBackupsList(room){
  const wrap = room.querySelector("#backups-list");
  wrap.innerHTML = `<p class="admin-hint">Cargando…</p>`;
  const list = await cloudListBackups();
  if(!list.length){
    wrap.innerHTML = `<p class="admin-hint">Todavía no hay copias de seguridad.</p>`;
    return;
  }
  wrap.innerHTML = list.map(b=>`
    <div class="backup-row" data-id="${b.id}">
      <div>
        <p class="backup-label">${escapeHtml(b.label)}</p>
        <p class="backup-date">${new Date(b.created_at).toLocaleString("es-ES")}</p>
      </div>
      <div class="backup-actions">
        <button class="btn-secondary backup-restore" data-id="${b.id}">Restaurar</button>
        <button class="btn-danger backup-delete" data-id="${b.id}">Borrar</button>
      </div>
    </div>`).join("");
  wrap.querySelectorAll(".backup-restore").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      if(!confirm("¿Restaurar esta copia? Sustituirá el progreso actual de ambos.")) return;
      btn.textContent = "Restaurando…"; btn.disabled = true;
      const { error } = await cloudRestoreBackup(parseInt(btn.dataset.id,10));
      if(error){ showToast("No se pudo restaurar."); btn.disabled = false; btn.textContent = "Restaurar"; return; }
      showToast("Copia restaurada."); location.reload();
    });
  });
  wrap.querySelectorAll(".backup-delete").forEach(btn=>{
    btn.addEventListener("click", async ()=>{
      await cloudDeleteBackup(parseInt(btn.dataset.id,10));
      renderBackupsList(room);
    });
  });
}

async function renderStorageViewer(room){
  const wrap = room.querySelector("#storage-viewer");
  const backups = await cloudListBackups();
  const daysLogged = Object.keys(STATE.days || {}).length;
  wrap.innerHTML = `
    <p class="admin-status">Conexión: ${isCloudOnline() ? "en línea con Supabase" : "sin conexión — usando caché local"} · ${daysLogged} días registrados · ${backups.length} copias guardadas.</p>
    <details class="storage-dump">
      <summary>Ver estado local (caché) en JSON</summary>
      <pre>${escapeHtml(JSON.stringify(STATE, null, 2))}</pre>
    </details>`;
}


function pillarEditorBlock(p, idx){
  return `
    <div class="pillar-edit-block" data-idx="${idx}">
      <div class="admin-row">
        <div class="admin-col"><label>Nombre</label><input class="admin-field pe-name" value="${p.name}"></div>
        <div class="admin-col"><label>Etiqueta</label><input class="admin-field pe-tag" value="${p.tag}"></div>
      </div>
      <label>Descripción</label>
      <input class="admin-field pe-desc" value="${p.desc}">
      <label>Elementos — uno por línea</label>
      <textarea class="admin-textarea pe-items" rows="4">${p.items.join("\n")}</textarea>
    </div>`;
}

function bindAdminRoom(room){
  const editorWrap = room.querySelector("#pillars-editor");
  getPillars().forEach((p, idx)=> editorWrap.insertAdjacentHTML("beforeend", pillarEditorBlock(p, idx)));

  room.querySelector("#admin-exit").addEventListener("click", closeAdminRoom);

  room.querySelector("#save-participants").addEventListener("click", ()=>{
    getConfig().participantNames.felipe = room.querySelector("#cfg-name-felipe").value.trim() || "Felipe";
    getConfig().participantNames.mari = room.querySelector("#cfg-name-mari").value.trim() || "Mari";
    const fFile = room.querySelector("#cfg-photo-felipe").files[0];
    const mFile = room.querySelector("#cfg-photo-mari").files[0];
    const finish = ()=>{ saveState(); showToast("Participantes actualizados."); };
    let pending = 0;
    if(fFile){ pending++; const r = new FileReader(); r.onload = ()=>{ getConfig().participantPhotos.felipe = r.result; if(--pending===0) finish(); }; r.readAsDataURL(fFile); }
    if(mFile){ pending++; const r = new FileReader(); r.onload = ()=>{ getConfig().participantPhotos.mari = r.result; if(--pending===0) finish(); }; r.readAsDataURL(mFile); }
    if(pending === 0) finish();
  });

  room.querySelector("#start-season-today").addEventListener("click", ()=>{
    const iso = new Date().toISOString().slice(0,10);
    getConfig().seasonStartDate = iso; getConfig().devDayOverride = null;
    saveState(); showToast("Temporada iniciada hoy."); openAdminRoom();
  });
  room.querySelector("#save-start-date").addEventListener("click", ()=>{
    const val = room.querySelector("#cfg-start-date").value;
    getConfig().seasonStartDate = val || null;
    saveState(); showToast("Fecha de inicio guardada."); openAdminRoom();
  });
  room.querySelector("#pause-season")?.addEventListener("click", ()=>{
    getConfig().seasonPausedAt = new Date().toISOString().slice(0,10);
    saveState(); showToast("Temporada pausada."); openAdminRoom();
  });
  room.querySelector("#resume-season")?.addEventListener("click", ()=>{
    resumeSeason();
    showToast("Temporada reanudada."); openAdminRoom();
  });
  room.querySelector("#finish-season").addEventListener("click", ()=>{
    if(!confirm("¿Saltar directamente al último día y cerrar la temporada?")) return;
    getConfig().devDayOverride = getSeasonLength();
    saveState(); showToast("Temporada saltada al último día."); openAdminRoom();
  });
  room.querySelector("#apply-dev-day").addEventListener("click", ()=>{
    const val = parseInt(room.querySelector("#cfg-dev-day").value, 10);
    getConfig().devDayOverride = val > 0 ? val : null;
    saveState(); showToast("Salto de día aplicado."); openAdminRoom();
  });
  room.querySelector("#clear-dev-day").addEventListener("click", ()=>{
    getConfig().devDayOverride = null;
    saveState(); showToast("Usando fecha real de nuevo."); openAdminRoom();
  });

  room.querySelector("#cfg-season-length").addEventListener("change", (e)=>{
    const v = parseInt(e.target.value,10);
    if(v > 0){ getConfig().seasonLength = v; saveState(); }
  });

  room.querySelector("#save-pillars").addEventListener("click", ()=>{
    const blocks = editorWrap.querySelectorAll(".pillar-edit-block");
    const updated = getPillars().map((p, idx)=>{
      const b = blocks[idx];
      return {
        id: p.id,
        name: b.querySelector(".pe-name").value.trim(),
        tag: b.querySelector(".pe-tag").value.trim(),
        desc: b.querySelector(".pe-desc").value.trim(),
        items: b.querySelector(".pe-items").value.split("\n").map(s=>s.trim()).filter(Boolean)
      };
    });
    getConfig().pillars = updated;
    saveState(); showToast("Pilares actualizados.");
  });

  room.querySelector("#save-orders").addEventListener("click", ()=>{
    const lines = room.querySelector("#cfg-orders").value.split("\n").map(l=>l.trim()).filter(Boolean);
    const parsed = lines.map(l=>{
      const [verb, ...rest] = l.split("|");
      return { verb: (verb||"").trim() || "Misión", detail: rest.join("|").trim() };
    });
    if(parsed.length){ getConfig().orderPool = parsed; getConfig().orderPoolCustomized = true; saveState(); showToast("Misiones actualizadas para ambos."); }
  });
  room.querySelector("#restore-personal-orders").addEventListener("click", ()=>{
    getConfig().orderPoolCustomized = false;
    saveState(); showToast("Misiones personalizadas de Felipe y Mari restauradas.");
    openAdminRoom();
  });

  room.querySelector("#save-nonneg").addEventListener("click", ()=>{
    const lines = room.querySelector("#cfg-nonneg").value.split("\n").map(l=>l.trim()).filter(Boolean);
    if(lines.length){
      getConfig().nonNegotiables = lines.map((label,i)=> ({ id: "nn-custom-"+i, label, private: /porno/i.test(label) }));
      getConfig().nonNegotiablesCustomized = true;
      saveState(); showToast("Innegociables actualizados para ambos.");
    }
  });
  room.querySelector("#restore-personal-nonneg")?.addEventListener("click", ()=>{
    getConfig().nonNegotiablesCustomized = false;
    saveState(); showToast("Innegociables personalizados restaurados.");
    openAdminRoom();
  });

  room.querySelectorAll(".ceremony-lock-toggle").forEach(cb=>{
    cb.addEventListener("change", ()=>{
      getConfig().ceremoniesLocked[parseInt(cb.dataset.idx,10)] = cb.checked;
      saveState(); openAdminRoom();
    });
  });
  room.querySelectorAll(".ceremony-replay-btn").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const idx = parseInt(btn.dataset.idx, 10);
      const m = getMilestones()[idx];
      if(m) showCeremony(idx, m.content, null, true);
    });
  });

  room.querySelector("#export-progress").addEventListener("click", ()=>{
    const blob = new Blob([JSON.stringify(STATE, null, 2)], {type:"application/json"});
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "project-ascend-progreso.json";
    a.click();
  });
  room.querySelector("#import-progress").addEventListener("change", (e)=>{
    const file = e.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = async ()=>{
      try{
        const parsed = JSON.parse(reader.result);
        parsed.config = Object.assign(freshDefaultConfig(), parsed.config || {});
        if(!confirm("¿Importar este progreso? Sustituirá los datos actuales en la nube para ambos.")) return;
        await cloudImportSnapshot(parsed);
        showToast("Progreso importado.");
        location.reload();
      }catch(err){ showToast("El archivo no es válido."); }
    };
    reader.readAsText(file);
  });

  room.querySelector("#replay-intro").addEventListener("click", async ()=>{
    await cloudRestartIntro();
    showToast("Introducción reiniciada para Felipe y Mari — la verán de nuevo en su próximo acceso.");
  });

  room.querySelector("#restart-season").addEventListener("click", async ()=>{
    if(!confirm("¿Reiniciar toda la temporada? Esto borra el progreso de ambos operativos.")) return;
    await cloudRestartSeason();
    showToast("Temporada reiniciada.");
    location.reload();
  });
  room.querySelector("#restart-felipe").addEventListener("click", ()=> restartParticipant("felipe"));
  room.querySelector("#restart-mari").addEventListener("click", ()=> restartParticipant("mari"));
  room.querySelector("#wipe-all").addEventListener("click", async ()=>{
    if(!confirm("¿Borrar TODO el progreso y la configuración de la temporada? Esta acción no se puede deshacer.")) return;
    await cloudRestartSeason();
    await updateSeason({ season_length: 31, ceremonies_locked: [false,false,false,false], order_pool_customized: false, order_pool: null, nonneg_customized: false, nonneg: null, pillars: null });
    try{ localStorage.clear(); }catch(e){}
    location.reload();
  });

  renderBackupsList(room);
  room.querySelector("#manual-backup").addEventListener("click", async ()=>{
    await cloudCreateBackup("Manual");
    showToast("Copia de seguridad creada.");
    renderBackupsList(room);
  });

  const sfxMap = {
    click: playClickSfx,
    checkOn: ()=> playCheckSfx(true),
    checkOff: ()=> playCheckSfx(false),
    whoosh: playWhooshSfx,
    tick: playRevealTick,
    promotion: playPromotionSound
  };
  room.querySelectorAll(".dev-sfx-btn").forEach(btn=>{
    btn.addEventListener("click", ()=>{ const fn = sfxMap[btn.dataset.sfx]; if(fn) fn(); });
  });
  room.querySelector("#dev-preview-lock").addEventListener("click", ()=> showDayLockScreen(currentOp() === "admin" ? "felipe" : currentOp(), getCurrentDay()));
  room.querySelector("#dev-preview-welcome").addEventListener("click", ()=>{
    const op = STATE.operative === "admin" ? "felipe" : STATE.operative;
    const overlay = document.createElement("div");
    overlay.className = "ceremony-overlay welcome-overlay";
    overlay.innerHTML = `
      <p class="ceremony-eyebrow">Vista previa — Buenos días, ${getParticipantName(op)}.</p>
      <div class="ceremony-body"><p style="opacity:1;">Día ${getCurrentDay()} de PROJECT ASCEND</p><p style="opacity:1;">${pickWelcomeMessage(op)}</p></div>`;
    document.body.appendChild(overlay);
    requestAnimationFrame(()=> overlay.classList.add("show"));
    setTimeout(()=>{ overlay.classList.remove("show"); setTimeout(()=> overlay.remove(), 1000); }, 4500);
  });
  room.querySelector("#dev-preview-rank").addEventListener("click", ()=> showRankPromotion(RANKS[Math.floor(Math.random()*RANKS.length)]));

  renderStorageViewer(room);

  async function restartParticipant(op){
    if(!confirm(`¿Reiniciar el progreso de ${getParticipantName(op)}?`)) return;
    await cloudRestartParticipant(op);
    showToast(`${getParticipantName(op)} reiniciado.`);
    location.reload();
  }
}

/* ============================================================
   INIT
   ============================================================ */
window.onSyncStatusChange = function(status){
  const dot = document.getElementById("sync-dot");
  if(!dot) return;
  dot.classList.remove("online","offline");
  if(status === "SUBSCRIBED") dot.classList.add("online");
  else if(status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") dot.classList.add("offline");
};

window.addEventListener("error", (e)=>{
  console.error("PROJECT ASCEND — error inesperado:", e.error || e.message);
  const descent = document.getElementById("descent");
  if(descent && !descent.classList.contains("hide")) descent.classList.add("hide");
});

/* ============================================================
   MENTOR IA — architecture placeholder for a future season.
   sendToMentor() is the single integration point: a future version
   can replace its body with a real API call and nothing else in
   the app needs to change.
   ============================================================ */
function sendToMentor(message){
  // Future: send { message, operative: STATE.operative, progress: summarizeProgress() }
  // to a real model and render its reply into #mentor-log.
  return Promise.resolve("El Mentor IA todavía no está conectado en esta temporada.");
}
function summarizeProgress(){
  // Future: a compact snapshot (days closed, streak, pillars) the Mentor IA can reason over.
  return { day: getCurrentDay(), seasonLength: getSeasonLength(), operative: STATE.operative };
}

window.addEventListener("DOMContentLoaded", async ()=>{
  applyTheme();
  setupCustomCursor();
  setupMagnetic();
  setupPillarTilt();

  const c = initSupabase();
  if(!c){
    showConfigMissingScreen();
    return;
  }

  const session = await getSession();
  if(session){
    const role = roleFromEmail(session.user.email);
    if(role){
      await enterAsRole(role);
      return;
    }
  }
  initPortal();
});

function showConfigMissingScreen(){
  showScreen("portal");
  portalInput.disabled = true;
  portalHint.textContent = "Falta configurar js/config.js con tu proyecto de Supabase.";
}

/* ---- custom cursor (desktop only) ---- */
function setupCustomCursor(){
  if(!window.matchMedia("(pointer: fine)").matches) return;
  document.body.classList.add("custom-cursor-active");
  const dot = document.createElement("div"); dot.className = "cursor-dot";
  const ring = document.createElement("div"); ring.className = "cursor-ring";
  document.body.appendChild(dot); document.body.appendChild(ring);

  let mx=innerWidth/2, my=innerHeight/2, rx=mx, ry=my;
  document.addEventListener("mousemove", (e)=>{
    mx = e.clientX; my = e.clientY;
    dot.style.transform = `translate(${mx}px, ${my}px)`;
  });
  (function loop(){
    rx += (mx - rx) * 0.32; ry += (my - ry) * 0.32;
    ring.style.transform = `translate(${rx}px, ${ry}px)`;
    requestAnimationFrame(loop);
  })();

  const hoverSelector = 'button, a, .item-check, .pillar-card, input, textarea, .identity-btn';
  document.addEventListener("mouseover", (e)=>{
    if(e.target.closest(hoverSelector)) ring.classList.add("hover");
  });
  document.addEventListener("mouseout", (e)=>{
    if(e.target.closest(hoverSelector)) ring.classList.remove("hover");
  });
  document.addEventListener("mousedown", ()=> ring.classList.add("press"));
  document.addEventListener("mouseup", ()=> ring.classList.remove("press"));
}

/* ---- magnetic pull on primary buttons ---- */
function setupMagnetic(){
  if(!window.matchMedia("(pointer: fine)").matches) return;
  document.body.addEventListener("mousemove", (e)=>{
    const el = e.target.closest(".btn-primary, .ambient-btn, .identity-btn");
    if(!el) return;
    const r = el.getBoundingClientRect();
    const relX = e.clientX - (r.left + r.width/2);
    const relY = e.clientY - (r.top + r.height/2);
    el.style.transform = `translate(${relX*0.18}px, ${relY*0.22}px)`;
  });
  document.body.addEventListener("mouseout", (e)=>{
    const el = e.target.closest(".btn-primary, .ambient-btn, .identity-btn");
    if(el) el.style.transform = "";
  });
}

/* ---- subtle 3D tilt on pillar cards ---- */
function setupPillarTilt(){
  if(!window.matchMedia("(pointer: fine)").matches) return;
  document.body.addEventListener("mousemove", (e)=>{
    const card = e.target.closest(".pillar-card");
    if(!card) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(700px) rotateX(${py * -6}deg) rotateY(${px * 8}deg) translateY(-3px)`;
  });
  document.body.addEventListener("mouseout", (e)=>{
    const card = e.target.closest(".pillar-card");
    if(card) card.style.transform = "";
  });
}

const _origMountApp = mountApp;
mountApp = function(){
  _origMountApp();
  if(STATE.operative !== "admin" && getCurrentDay() === 1) setTimeout(maybeShowLetterCapture, 900);
};
