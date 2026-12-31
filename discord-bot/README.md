# Datum Discord Bot

Bot oficial liviano para el servidor de Discord de **Datum** (`Plan · Canary · Atlas`).

## Qué incluye
- **`/portal`** — Convierte coordenadas `Overworld ↔ Nether` (ideal para Atlas).
- **`/shulkers`** — Calcula stacks, cajas de shulker (`27 × stack`) y sobrantes (ideal para Plan).
- **`/datum`** — Tarjeta de presentación de Datum con botón para abrir la app.
- **`/post`** *(solo Admins)* — Publica tarjetas listas y formateadas en `#welcome`, `rules`, `#datum-guide` y `#beta-testers`.
- **`/ping`** — Estado, latencia y tiempo activo del bot.
- **Bienvenida y auto-rol** — Da el rol `Member` automáticamente y publica una tarjeta de bienvenida en `#welcome` *(opcional, vía `.env`)*.
- **Ayuda con schematics** — Cuando alguien sube un `.litematic`, `.schem` o `.schematic`, responde con un botón para abrirlo en Datum.

---

## Cómo activarlo (5 minutos)

### 1. Crear la aplicación en Discord
1. Entra a [Discord Developer Portal](https://discord.com/developers/applications) y pulsa **New Application** (`Datum`).
2. Ve a la pestaña **Bot**:
   - Activa **Server Members Intent** *(para la bienvenida y el auto-rol automático)*.
   - Pulsa **Reset Token** y copia el token *(guárdalo en privado, nunca lo subas a GitHub)*.
3. Ve a **OAuth2 → URL Generator**:
   - Scopes: marca **`bot`** y **`applications.commands`**.
   - Permisos del bot: `View Channels`, `Send Messages`, `Embed Links`, `Read Message History`, `Manage Roles` *(solo si quieres auto-rol)*, `Use Application Commands`.
   - Abre la URL generada e invita el bot a tu servidor.
4. En **OAuth2**, copia tu **Client ID** (Application ID).

### 2. Conseguir los IDs opcionales
En Discord activa **Ajustes de usuario → Avanzado → Modo desarrollador**. Luego haz clic derecho y **Copiar ID** en:
- Tu **servidor** → `DISCORD_GUILD_ID` *(registra los comandos `/` al instante)*
- Canal **`#welcome`** → `WELCOME_CHANNEL_ID`
- Rol **`Member`** → `MEMBER_ROLE_ID` *(asegúrate de subir el rol del bot por encima de `Member` en Ajustes del servidor → Roles)*

### 3. Ejecutar el bot
Abre una terminal dentro de la carpeta `discord-bot/`:

```bash
cp .env.example .env
# Rellena DISCORD_TOKEN y DISCORD_CLIENT_ID (y los IDs opcionales) en .env
npm install
npm start
```

> **Tip para dejarlo encendido 24/7 gratis:** puedes subir la carpeta `discord-bot/` a un servicio como **Railway**, **Render**, **Wispbyte** o un servidor VPS con Node.js 18+, definiendo las mismas variables de `.env` en su panel.
