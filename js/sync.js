/* ============================================================
   PROJECT ASCEND — SYNC LAYER
   Bridges Supabase (source of truth) and STATE (what every render
   function in main.js already reads). Nothing in main.js's render
   functions needs to know Supabase exists — they just read STATE,
   exactly as before. This file's only job is keeping STATE honest.

   localStorage is used ONLY as a fast local cache now:
     · painted instantly on load, before the network reply arrives
     · fallback if the network request fails
   It is never the source of truth once the cloud is reachable.
   ============================================================ */

const CACHE_KEY = "ascend_cache_v3";
let cloudOnline = false;
function isCloudOnline(){ return cloudOnline; }

function readCache(){
  try{ return JSON.parse(localStorage.getItem(CACHE_KEY)); }catch(e){ return null; }
}
function writeCache(state){
  try{ localStorage.setItem(CACHE_KEY, JSON.stringify(state)); }catch(e){ /* non-fatal */ }
}

/* ============================================================
   ASSEMBLE STATE from separate Supabase tables
   ============================================================ */
function assembleState(profiles, season, seasonShared, progressRows, prevOperative){
  const cfg = freshDefaultConfig();
  const byRole = {};
  profiles.forEach(p => byRole[p.role] = p);

  ["felipe","mari"].forEach(op=>{
    const p = byRole[op];
    if(!p) return;
    cfg.participantNames[op] = p.display_name || (op === "mari" ? "Mari" : "Felipe");
    cfg.participantPhotos[op] = p.photo_url || null;
    cfg.participantPrefs[op] = {
      theme: p.theme || (op === "mari" ? "sakura" : "midnight"),
      musicVolume: p.music_volume ?? 0.7,
      sfxVolume: p.sfx_volume ?? 0.7,
      particleIntensity: p.particle_intensity ?? 1,
      glassIntensity: p.glass_intensity ?? 1
    };
    cfg.lastWelcomeShownDay[op] = p.last_welcome_day || 0;
    cfg.introSeenByOp[op] = season ? (p.intro_seen_season === season.season_number) : false;
  });

  if(season){
    cfg.seasonLength = season.season_length || 31;
    cfg.seasonStartDate = season.start_date || null;
    cfg.seasonPausedAt = season.paused_at || null;
    cfg.devDayOverride = season.dev_day_override || null;
    cfg.ceremoniesLocked = season.ceremonies_locked || [false,false,false,false];
    cfg.orderPoolCustomized = !!season.order_pool_customized;
    cfg.orderPool = season.order_pool || null;
    cfg.nonNegotiablesCustomized = !!season.nonneg_customized;
    cfg.nonNegotiables = season.nonneg || null;
    cfg.pillars = season.pillars || cfg.pillars;
  }

  const days = {};
  progressRows.forEach(row=>{
    const op = roleFromRowUserId(row.user_id, byRole);
    if(!op) return;
    if(!days[row.day]) days[row.day] = {
      felipe: emptyDayEntry(), mari: emptyDayEntry()
    };
    days[row.day][op] = {
      orders: row.orders || {},
      nonneg: row.nonneg || {},
      reflection: row.reflection || { q1:"", q2:"", q3:"" },
      note: row.note || "",
      closed: !!row.closed
    };
  });

  const lastRankByOp = {};
  ["felipe","mari"].forEach(op=>{ if(byRole[op]) lastRankByOp[op] = byRole[op].last_rank || "bronze"; });

  return {
    unlocked: true,
    operative: prevOperative || null,
    days,
    letter: seasonShared ? (seasonShared.sealed_letter || "") : "",
    seenCeremonies: seasonShared ? (seasonShared.seen_ceremonies || []) : [],
    lastRankByOp,
    config: cfg,
    _seasonNumber: season ? season.season_number : 1,
    _profileIds: { felipe: byRole.felipe?.id, mari: byRole.mari?.id, admin: byRole.admin?.id }
  };
}
function emptyDayEntry(){ return { orders:{}, nonneg:{}, reflection:{q1:"",q2:"",q3:""}, note:"", closed:false }; }
function roleFromRowUserId(userId, byRole){
  return Object.keys(byRole).find(role => byRole[role].id === userId) || null;
}

/* ============================================================
   BOOTSTRAP — call once, right after sign-in
   ============================================================ */
async function cloudBootstrap(operative){
  const cached = readCache();
  if(cached){
    STATE = cached;
    STATE.operative = operative;
  }

  const [profiles, season, seasonShared] = await Promise.all([
    fetchProfiles(), fetchSeason(), fetchSeasonShared()
  ]);
  if(!profiles.length || !season){
    console.error("PROJECT ASCEND: no se pudo cargar desde Supabase — usando caché local si existe.");
    cloudOnline = false;
    return STATE;
  }
  const progressRows = await fetchAllProgress(season.season_number);
  STATE = assembleState(profiles, season, seasonShared, progressRows, operative);
  cloudOnline = true;
  writeCache(STATE);
  return STATE;
}

/* ============================================================
   PERSIST — the new saveState(). Pushes only what the current
   operative is allowed to touch (matches the RLS policies).
   ============================================================ */
async function cloudPersist(){
  writeCache(STATE); // always cache locally first — instant, never fails
  if(!cloudOnline) return;
  const op = STATE.operative;
  const ids = STATE._profileIds || {};

  try{
    if(op === "felipe" || op === "mari"){
      const prefs = STATE.config.participantPrefs[op] || {};
      await updateProfile(ids[op], {
        display_name: STATE.config.participantNames[op],
        photo_url: STATE.config.participantPhotos[op],
        theme: prefs.theme,
        music_volume: prefs.musicVolume,
        sfx_volume: prefs.sfxVolume,
        particle_intensity: prefs.particleIntensity,
        glass_intensity: prefs.glassIntensity,
        last_welcome_day: STATE.config.lastWelcomeShownDay[op],
        intro_seen_season: STATE.config.introSeenByOp[op] ? STATE._seasonNumber : 0,
        last_rank: STATE.lastRankByOp ? STATE.lastRankByOp[op] : "bronze"
      });

      const d = getCurrentDay();
      const dayEntry = STATE.days[d] && STATE.days[d][op];
      if(dayEntry){
        await upsertProgress(ids[op], STATE._seasonNumber, d, {
          orders: dayEntry.orders,
          nonneg: dayEntry.nonneg,
          reflection: dayEntry.reflection,
          note: dayEntry.note,
          closed: dayEntry.closed,
          closed_at: dayEntry.closed ? new Date().toISOString() : null
        });
      }

      // shared fields any participant can legitimately update
      await updateSeasonShared({
        seen_ceremonies: STATE.seenCeremonies,
        sealed_letter: STATE.letter
      });

    }else if(op === "admin"){
      const cfg = STATE.config;
      await updateSeason({
        season_length: cfg.seasonLength,
        start_date: cfg.seasonStartDate,
        paused_at: cfg.seasonPausedAt,
        dev_day_override: cfg.devDayOverride,
        ceremonies_locked: cfg.ceremoniesLocked,
        order_pool_customized: cfg.orderPoolCustomized,
        order_pool: cfg.orderPool,
        nonneg_customized: cfg.nonNegotiablesCustomized,
        nonneg: cfg.nonNegotiables,
        pillars: cfg.pillars
      });
      await updateSeasonShared({
        seen_ceremonies: STATE.seenCeremonies,
        sealed_letter: STATE.letter
      });
      // admin can also edit either participant's profile (names/photos)
      for(const p of ["felipe","mari"]){
        if(!ids[p]) continue;
        await updateProfile(ids[p], {
          display_name: cfg.participantNames[p],
          photo_url: cfg.participantPhotos[p]
        });
      }
    }
  }catch(e){
    console.error("PROJECT ASCEND: fallo al sincronizar con Supabase — los datos siguen a salvo en caché local.", e);
  }
}

/* ============================================================
   REALTIME — pull the specific change, patch STATE, re-render
   ============================================================ */
function cloudStartRealtime(onRemoteChange){
  subscribeRealtime(async (table, payload)=>{
    if(STATE.operative === "admin" ? false : true){ /* everyone listens */ }
    try{
      if(table === "daily_progress"){
        const row = payload.new;
        if(!row) return;
        const byRole = { felipe: STATE._profileIds.felipe, mari: STATE._profileIds.mari };
        const op = Object.keys(byRole).find(r => byRole[r] === row.user_id);
        if(!op) return;
        if(!STATE.days[row.day]) STATE.days[row.day] = { felipe: emptyDayEntry(), mari: emptyDayEntry() };
        STATE.days[row.day][op] = {
          orders: row.orders || {}, nonneg: row.nonneg || {},
          reflection: row.reflection || {q1:"",q2:"",q3:""}, note: row.note || "", closed: !!row.closed
        };
      }else if(table === "season"){
        const row = payload.new; if(!row) return;
        Object.assign(STATE.config, {
          seasonLength: row.season_length, seasonStartDate: row.start_date,
          seasonPausedAt: row.paused_at, devDayOverride: row.dev_day_override,
          ceremoniesLocked: row.ceremonies_locked, orderPoolCustomized: row.order_pool_customized,
          orderPool: row.order_pool, nonNegotiablesCustomized: row.nonneg_customized,
          nonNegotiables: row.nonneg, pillars: row.pillars || STATE.config.pillars
        });
        STATE._seasonNumber = row.season_number;
      }else if(table === "season_shared"){
        const row = payload.new; if(!row) return;
        STATE.seenCeremonies = row.seen_ceremonies || [];
        STATE.letter = row.sealed_letter || "";
      }else if(table === "profiles"){
        const row = payload.new; if(!row) return;
        const op = row.role;
        if(op === "felipe" || op === "mari"){
          STATE.config.participantNames[op] = row.display_name;
          STATE.config.participantPhotos[op] = row.photo_url;
          STATE.config.participantPrefs[op] = {
            theme: row.theme, musicVolume: row.music_volume, sfxVolume: row.sfx_volume,
            particleIntensity: row.particle_intensity, glassIntensity: row.glass_intensity
          };
        }
      }
      writeCache(STATE);
      onRemoteChange(table);
    }catch(e){ console.error("realtime handler error", e); }
  });
}

/* ============================================================
   BACKUPS
   ============================================================ */
async function cloudCreateBackup(label){
  const snapshot = JSON.parse(JSON.stringify(STATE));
  return createBackupRemote(label, snapshot);
}
async function cloudListBackups(){ return fetchBackups(); }
async function cloudDeleteBackup(id){ return deleteBackupRemote(id); }

async function cloudRestoreBackup(id){
  const list = await fetchBackups();
  const b = list.find(x=>x.id===id);
  if(!b) return { error: "not-found" };
  return applySnapshotToCloud(b.snapshot);
}
async function cloudImportSnapshot(snapshot){
  return applySnapshotToCloud(snapshot);
}
async function applySnapshotToCloud(snap){
  await updateSeason({
    season_length: snap.config.seasonLength, start_date: snap.config.seasonStartDate,
    paused_at: snap.config.seasonPausedAt, dev_day_override: snap.config.devDayOverride,
    ceremonies_locked: snap.config.ceremoniesLocked, order_pool_customized: snap.config.orderPoolCustomized,
    order_pool: snap.config.orderPool, nonneg_customized: snap.config.nonNegotiablesCustomized,
    nonneg: snap.config.nonNegotiables, pillars: snap.config.pillars
  });
  await updateSeasonShared({ seen_ceremonies: snap.seenCeremonies, sealed_letter: snap.letter });
  for(const op of ["felipe","mari"]){
    const id2 = snap._profileIds ? snap._profileIds[op] : null;
    if(!id2) continue;
    const prefs = snap.config.participantPrefs[op] || {};
    await updateProfile(id2, {
      display_name: snap.config.participantNames[op], photo_url: snap.config.participantPhotos[op],
      theme: prefs.theme, music_volume: prefs.musicVolume, sfx_volume: prefs.sfxVolume,
      particle_intensity: prefs.particleIntensity, glass_intensity: prefs.glassIntensity
    });
    const days = snap.days || {};
    for(const dayStr of Object.keys(days)){
      const entry = days[dayStr][op];
      if(!entry) continue;
      await upsertProgress(id2, snap._seasonNumber || 1, parseInt(dayStr,10), {
        orders: entry.orders, nonneg: entry.nonneg, reflection: entry.reflection,
        note: entry.note, closed: entry.closed
      });
    }
  }
  return { error: null };
}

/* ============================================================
   RESETS — season / single participant / everything
   ============================================================ */
async function cloudRestartSeason(){
  const ids = STATE._profileIds || {};
  await deleteProgressRows(STATE._seasonNumber);
  await updateSeasonShared({ seen_ceremonies: [], sealed_letter: "" });
  await updateSeason({ start_date: null, paused_at: null, dev_day_override: null });
  for(const op of ["felipe","mari"]){
    if(!ids[op]) continue;
    await updateProfile(ids[op], { last_rank: "bronze", last_welcome_day: 0 });
  }
}
async function cloudRestartParticipant(op){
  const ids = STATE._profileIds || {};
  if(!ids[op]) return;
  await deleteProgressRows(STATE._seasonNumber, ids[op]);
  await updateProfile(ids[op], { last_rank: "bronze", last_welcome_day: 0 });
}
async function cloudRestartIntro(){
  const ids = STATE._profileIds || {};
  for(const op of ["felipe","mari"]){
    if(!ids[op]) continue;
    await updateProfile(ids[op], { intro_seen_season: 0 });
  }
}
