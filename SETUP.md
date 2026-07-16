# PROJECT ASCEND — Puesta en marcha (v2, con Supabase)

Sigue estos pasos en orden. Ninguno es opcional — sin el paso 1-5, la app no puede arrancar.

## 1. Crea tu proyecto de Supabase

1. Ve a [supabase.com](https://supabase.com) → crea una cuenta gratuita si no tienes una.
2. "New project" → ponle un nombre (por ejemplo `project-ascend`) → elige una región cercana → crea una contraseña de base de datos (guárdala, no es la que usaréis para entrar en la app, es la de administración de la base de datos).
3. Espera 1-2 minutos a que el proyecto termine de aprovisionarse.

## 2. Ejecuta el esquema

1. En el panel de Supabase, ve a **SQL Editor** (icono de la izquierda) → **New query**.
2. Abre el archivo `sql/schema.sql` de este proyecto, copia todo su contenido, pégalo en el editor.
3. Pulsa **Run**. Deberías ver "Success. No rows returned".

Esto crea todas las tablas, la seguridad (RLS) y la sincronización en tiempo real.

## 3. Desactiva la confirmación por email

Las 3 cuentas usan direcciones internas (`felipe@project-ascend.local`, etc.) que no pueden recibir correos reales, así que hay que desactivar esa verificación:

1. **Authentication → Providers → Email**.
2. Desactiva **"Confirm email"**.
3. Guarda.

## 4. Crea las 3 cuentas

1. **Authentication → Users → Add user → Create new user**.
2. Crea exactamente estas tres, una a una:
   - Email: `felipe@project-ascend.local` — contraseña: (la que quieras, mínimo 6 caracteres)
   - Email: `mari@project-ascend.local` — contraseña: la suya
   - Email: `admin@project-ascend.local` — contraseña: la del Administrador
3. En cuanto creas cada una, el sistema ya le crea automáticamente su fila de perfil (hay un disparador SQL que lo hace solo — no necesitas hacer nada más aquí).

Verifícalo: ve a **Table Editor → profiles** y confirma que aparecen las 3 filas con `role` = `felipe`, `mari`, `admin`.

## 5. Conecta la app a tu proyecto

1. En Supabase: **Project Settings → API**.
2. Copia el **Project URL** y la clave **anon public**.
3. Abre `js/config.js` en este proyecto y pégalos:

```js
window.SUPABASE_CONFIG = {
  url: "https://tu-proyecto-real.supabase.co",
  anonKey: "tu-clave-anon-real"
};
```

4. Guarda el archivo.

## 6. Pruébalo en local primero

Abre `index.html` en tu navegador (o, mejor, sírvelo con un servidor local — algunos navegadores bloquean cosas en `file://`). Deberías ver el portal pidiendo primero el nombre (felipe/mari/admin) y luego la contraseña que le pusiste en el paso 4.

**Si algo falla:** abre las herramientas de desarrollador (F12) → pestaña Console. Cualquier error de conexión con Supabase aparecerá ahí en rojo — cópiamelo y lo resolvemos juntos.

## 7. Publica en GitHub Pages

1. Sube todo este proyecto a un repositorio de GitHub (puede ser privado).
2. En el repositorio: **Settings → Pages → Source** → selecciona la rama (`main`) y la carpeta raíz (`/`).
3. Guarda. GitHub te dará una URL tipo `https://tu-usuario.github.io/tu-repo/`.
4. Espera 1-2 minutos y ábrela.

**Importante:** `js/config.js` contiene tu clave "anon" de Supabase, que es pública por diseño (está pensada para ir al navegador). La seguridad real la dan las políticas RLS del paso 2, no el secreto de esa clave — así que subirla a un repo, incluso privado, es seguro y correcto.

## Después de esto

- El **Administrador** entra primero y pulsa "Iniciar temporada hoy" en la Sala de Control.
- Felipe y Mari pueden entrar desde cualquier dispositivo con su propia cuenta.
- Todo se sincroniza solo — sin recargar la página.
- Las copias de seguridad se crean automáticamente cada vez que alguien cierra un día, y las últimas 30 quedan disponibles para restaurar desde la Sala de Control.

## Si algo no sincroniza en tiempo real

Ve a **Database → Replication** en Supabase y confirma que `daily_progress`, `season`, `season_shared` y `profiles` aparecen listadas ahí con la réplica activada — el script del paso 2 ya las añade, pero si algo se ejecutó a medias, este es el sitio donde comprobarlo a mano.
