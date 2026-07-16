/* ============================================================
   PROJECT ASCEND — SUPABASE CLIENT
   Thin, typed wrapper around the Supabase JS SDK. Nothing in this
   file knows about the UI — it only knows about the database.
   See CONFIG in js/config.js for the URL/key you need to fill in.
   ============================================================ */

let sb = null;

function initSupabase(){
  if(sb) return sb;
  if(!window.supabase || !window.SUPABASE_CONFIG){
    console.error("PROJECT ASCEND: Supabase SDK or config not loaded.");
    return null;
  }
  const { url, anonKey } = window.SUPABASE_CONFIG;
  if(!url || url.includes("TU-PROYECTO") || !anonKey || anonKey.includes("TU-CLAVE")){
    console.error("PROJECT ASCEND: rellena js/config.js con tu URL y clave anon de Supabase.");
    return null;
  }
  sb = window.supabase.createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  return sb;
}

function client(){ return sb || initSupabase(); }

/* ============================================================
   AUTH
   Three fixed accounts. The person types "felipe" / "mari" /
   "admin" in the UI; we map that to a real email under the hood
   so the login ceremony can stay exactly as designed.
   ============================================================ */
const ROLE_EMAILS = {
  felipe: "felipe@project-ascend.local",
  mari: "mari@project-ascend.local",
  admin: "admin@project-ascend.local"
};

async function signIn(role, password){
  const c = client(); if(!c) return { error: "no-client" };
  const email = ROLE_EMAILS[role];
  if(!email) return { error: "unknown-role" };
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if(error) return { error: error.message };
  return { data };
}

async function signOut(){
  const c = client(); if(!c) return;
  await c.auth.signOut();
}

async function getSession(){
  const c = client(); if(!c) return null;
  const { data } = await c.auth.getSession();
  return data.session || null;
}

function roleFromEmail(email){
  return Object.keys(ROLE_EMAILS).find(r => ROLE_EMAILS[r] === email) || null;
}

/* ============================================================
   PROFILES
   ============================================================ */
async function fetchProfiles(){
  const c = client(); if(!c) return [];
  const { data, error } = await c.from("profiles").select("*");
  if(error){ console.error("fetchProfiles", error); return []; }
  return data || [];
}

async function updateProfile(id, patch){
  const c = client(); if(!c) return { error: "no-client" };
  const { error } = await c.from("profiles").update(patch).eq("id", id);
  if(error) console.error("updateProfile", error);
  return { error: error ? error.message : null };
}

/* ============================================================
   SEASON (single shared row)
   ============================================================ */
async function fetchSeason(){
  const c = client(); if(!c) return null;
  const { data, error } = await c.from("season").select("*").eq("id", 1).single();
  if(error){ console.error("fetchSeason", error); return null; }
  return data;
}

async function updateSeason(patch){
  const c = client(); if(!c) return { error: "no-client" };
  const { error } = await c.from("season").update(patch).eq("id", 1);
  if(error) console.error("updateSeason", error);
  return { error: error ? error.message : null };
}

async function fetchSeasonShared(){
  const c = client(); if(!c) return null;
  const { data, error } = await c.from("season_shared").select("*").eq("id", 1).single();
  if(error){ console.error("fetchSeasonShared", error); return null; }
  return data;
}

async function updateSeasonShared(patch){
  const c = client(); if(!c) return { error: "no-client" };
  const { error } = await c.from("season_shared").update(patch).eq("id", 1);
  if(error) console.error("updateSeasonShared", error);
  return { error: error ? error.message : null };
}

/* ============================================================
   DAILY PROGRESS
   ============================================================ */
async function fetchAllProgress(seasonNumber){
  const c = client(); if(!c) return [];
  const { data, error } = await c.from("daily_progress").select("*").eq("season_number", seasonNumber);
  if(error){ console.error("fetchAllProgress", error); return []; }
  return data || [];
}

async function upsertProgress(userId, seasonNumber, day, patch){
  const c = client(); if(!c) return { error: "no-client" };
  const { error } = await c.from("daily_progress").upsert(
    { user_id: userId, season_number: seasonNumber, day, ...patch, updated_at: new Date().toISOString() },
    { onConflict: "user_id,season_number,day" }
  );
  if(error) console.error("upsertProgress", error);
  return { error: error ? error.message : null };
}

/* ============================================================
   BACKUPS (admin only — enforced by RLS too)
   ============================================================ */
async function fetchBackups(){
  const c = client(); if(!c) return [];
  const { data, error } = await c.from("backups").select("*").order("created_at", { ascending: false }).limit(30);
  if(error){ console.error("fetchBackups", error); return []; }
  return data || [];
}

async function createBackupRemote(label, snapshot){
  const c = client(); if(!c) return { error: "no-client" };
  const { error } = await c.from("backups").insert({ label, snapshot });
  if(error) console.error("createBackupRemote", error);
  // keep only the latest 30
  const all = await fetchBackups();
  if(all.length > 30){
    const toDelete = all.slice(30).map(b=>b.id);
    if(toDelete.length) await c.from("backups").delete().in("id", toDelete);
  }
  return { error: error ? error.message : null };
}

async function deleteBackupRemote(id){
  const c = client(); if(!c) return { error: "no-client" };
  const { error } = await c.from("backups").delete().eq("id", id);
  return { error: error ? error.message : null };
}

async function deleteProgressRows(seasonNumber, userId){
  const c = client(); if(!c) return { error: "no-client" };
  let q = c.from("daily_progress").delete().eq("season_number", seasonNumber);
  if(userId) q = q.eq("user_id", userId);
  const { error } = await q;
  if(error) console.error("deleteProgressRows", error);
  return { error: error ? error.message : null };
}

/* ============================================================
   REALTIME
   One channel, three tables. Calls back with (table, payload).
   ============================================================ */
let realtimeChannel = null;
function subscribeRealtime(onChange){
  const c = client(); if(!c) return null;
  if(realtimeChannel) c.removeChannel(realtimeChannel);
  realtimeChannel = c.channel("ascend-sync")
    .on("postgres_changes", { event: "*", schema: "public", table: "daily_progress" }, (payload)=> onChange("daily_progress", payload))
    .on("postgres_changes", { event: "*", schema: "public", table: "season" }, (payload)=> onChange("season", payload))
    .on("postgres_changes", { event: "*", schema: "public", table: "season_shared" }, (payload)=> onChange("season_shared", payload))
    .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (payload)=> onChange("profiles", payload))
    .subscribe((status)=>{
      if(window.onSyncStatusChange) window.onSyncStatusChange(status);
    });
  return realtimeChannel;
}
