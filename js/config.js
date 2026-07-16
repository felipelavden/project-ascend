/* ============================================================
   PROJECT ASCEND — CONFIGURACIÓN DE SUPABASE
   Este es el ÚNICO archivo que necesitas editar para conectar
   la app a tu propio proyecto de Supabase.

   Dónde encontrar estos valores:
   Supabase Dashboard → tu proyecto → Project Settings → API
     - "Project URL"      → pégalo en `url`
     - "anon public" key  → pégalo en `anonKey`

   La "anon key" es pública por diseño (viaja al navegador de
   quien use la app) — la seguridad real la dan las políticas
   RLS definidas en sql/schema.sql, no el secreto de esta clave.
   ============================================================ */
window.SUPABASE_CONFIG = {
  url: "https://umruewondwrxsfwgwozo.supabase.co/rest/v1/",
  anonKey: "sb_publishable_Qw0RfF1jkXPyAdH2YPzwFQ_xA2MMyCw"
};
