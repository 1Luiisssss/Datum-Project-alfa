# Cierre final de Datum

Este plan completa los últimos detalles de pulido para dar por terminado **Datum** como aplicación 100 % local: extiende los íconos de Minecraft 26.2 a todas las vistas restantes, unifica el respaldo JSON para cubrir Plan, Canary y Atlas en un solo archivo, actualiza los textos de alcance a Fases 0–6 y elimina los archivos de referencia innecesarios.

## Revisión del usuario y decisiones confirmadas

> [!IMPORTANT]
> Estas decisiones quedaron confirmadas en tus respuestas y guían todo el plan de cierre.

- **Mejoras incluidas:** Íconos visuales en *FarmCards*, *Pronóstico*, *ROI* y *Atlas*; respaldo JSON unificado de los tres módulos; textos actualizados de *Fases 0–6* en *Archivo*.
- **Persistencia:** 100 % local en el navegador (`localStorage`), con respaldo y restauración manual en un único archivo JSON (sin Firestore ni cuentas obligatorias).
- **Limpieza de recursos:** Se eliminarán los 7 archivos extra de referencia (PDF, manifiesto JSON, HTML/JS/CSS antiguos y las 2 capturas fuera del manifiesto) para conservar únicamente los **1.537 íconos PNG** de Minecraft 26.2.
- **Compatibilidad hacia atrás:** Restaurar un respaldo JSON antiguo (creado cuando solo se exportaba *Plan*) seguirá funcionando sin errores, conservando los datos locales actuales de *Canary* y *Atlas* si el archivo no los incluye.

---

## 1. Visión general y concepto central

- **Qué resuelve:** Elimina las últimas inconsistencias entre módulos de Datum para que toda la suite se sienta terminada, coherente visualmente y fácil de respaldar o compartir entre jugadores del servidor.
- **Público objetivo:** Administradores, constructores y planificadores de servidores técnicos de Minecraft que usan *Plan*, *Canary* y *Atlas* desde el navegador.
- **Valor principal:**
  - Reconocimiento visual inmediato de bloques e ítems en **todas** las pestañas de la app.
  - Un solo archivo `.json` portable para guardar o transferir el estado completo del servidor (proyectos, granjas medidas, compatibilidad de mods y directorio de máquinas).
  - Compilación más liviana y limpia sin artefactos de referencia residuales.

---

## 2. Experiencia de usuario y diseño visual

### Flujos principales

1. **FarmCards:**
   - Cada tarjeta en la lista lateral muestra el ícono del ítem principal producido (y hasta una vista compacta de resultados si produce varios) alineado junto al nombre de la máquina y las tasas en tipografía tabular.
   - En el editor de formulario, cada fila de resultado muestra una vista previa en vivo del ícono conforme se edita el identificador del ítem.
2. **Pronóstico:**
   - La línea del cuello de botella en el resumen superior incorpora el ícono del ítem crítico.
   - Cada barra de rango de tiempo por material incluye su ícono pixelado a la izquierda para escanear rápidamente qué material domina la ruta crítica.
3. **ROI (Retorno de inversión):**
   - El selector de ítem principal producido muestra una vista previa del ícono junto al campo de ID.
   - La tabla de principales costos en tiempo de recolección incluye el ícono junto al nombre de cada material.
4. **Atlas (Directorio de máquinas):**
   - Cuando una máquina está vinculada a una *FarmCard*, la cabecera de su ficha muestra el ícono del recurso principal producido (con alineación limpia y sin sobrecargar la tarjeta).
5. **Archivo (Respaldo unificado y documentación):**
   - Muestra contadores en vivo de todo lo incluido en el respaldo local: proyectos, fichas *FarmCard*, recetas personalizadas, mods de *Canary* y máquinas de *Atlas*.
   - Un botón **Descargar JSON** exporta el paquete unificado con marca de versión y fecha.
   - El botón **Restaurar** valida el archivo, restaura *Plan* y (cuando estén presentes) actualiza *Canary* y *Atlas*, mostrando un mensaje claro con el resumen de elementos restaurados.
   - La guía de criterios se actualiza a **Fases 0–6** incluyendo *Paleta* (Fase 5), *Shulkers* (Fase 6), *Canary*, *Atlas* e íconos integrados de Minecraft 26.2.

### Identidad visual y consistencia

- **Estética:** Se mantiene la dirección oscura arquitectónica ya establecida en Datum (fondo `#08080a`, superficies planas `#111116` con bordes sutiles de 1px y acento naranja `#ff5a1f` reservado a acciones primarias y puntos clave).
- **Jerarquía y tipografía:** Se conservan las fuentes actuales del proyecto con alineación `tabular-nums` en todas las cifras, tasas, fechas y contadores.
- **Integración de íconos:** Todos los nuevos espacios usan el mismo componente pixelado existente (`image-rendering: pixelated`, `select-none`, `draggable={false}` y respaldo isométrico SVG automático si un ID personalizado no existe en el catálogo de 1.537 íconos).
- **Sin ruido visual:** Se evita añadir insignias o píldoras decorativas innecesarias; las métricas secundarias se muestran como texto limpio separado por `·` con feedback inmediato en los botones y notificaciones existentes.

---

## 3. Decisiones clave y compromisos

- **Respaldo unificado desde almacenamiento local (en lugar de nube):**
  - *Enfoque elegido:* Un esquema JSON único de versión 2 que empaqueta `plan`, `canary` y `atlas`, con lectura retrocompatible del formato v1.
  - *Por qué:* Respeta la preferencia de privacidad y funcionamiento sin cuentas externas, evita duplicar lógica de sincronización y garantiza portabilidad instantánea para compartir con el equipo del servidor.
  - *Alternativa descartada:* Sincronización en la nube con Firestore (no solicitada para este proyecto local).
- **Actualización de datos de Canary y Atlas tras restaurar un respaldo:**
  - *Enfoque elegido:* Persistir las claves locales de *Canary* y *Atlas* desde el flujo de restauración y notificar mediante una clave de refresco controlada para que ambos módulos reflejen el nuevo estado sin recargar toda la página.
  - *Por qué:* Evita desincronización entre memoria y `localStorage` si el usuario restaura un respaldo y luego cambia de pestaña a *Canary* o *Atlas*.
- **Eliminación de archivos residuales de referencia:**
  - *Enfoque elegido:* Borrar únicamente los 7 archivos no usados por la app en la carpeta pública de assets (`PDF`, `manifest`, `.html`, `.js`, `.css` y 2 capturas PNG externas al catálogo), verificando primero que ninguna ruta del código los referencie.
  - *Por qué:* El catálogo de íconos ya está compilado de forma síncrona dentro de la app y no requiere cargar el `manifest` JSON en tiempo de ejecución.

---

## 4. Arquitectura técnica y estrategia de datos

### Diagrama de componentes y flujo unificado

```text
┌──────────────────────────────────────────────────────────────────────┐
│                       Almacenamiento local                           │
│  ┌────────────────┐   ┌──────────────────┐   ┌────────────────────┐ │
│  │  Plan (v1)     │   │  Canary (mods)   │   │  Atlas (máquinas)  │ │
│  │  proyectos,    │   │  versión MC,     │   │  coordenadas,      │ │
│  │  FarmCards,    │   │  loader, lista   │   │  estado, notas,    │ │
│  │  recetas       │   │  de mods         │   │  vínculos          │ │
│  └───────┬────────┘   └────────┬─────────┘   └─────────┬──────────┘ │
└──────────┼─────────────────────┼───────────────────────┼────────────┘
           │                     │                       │
           └──────────────┬──────┴───────┬───────────────┘
                          ▼              ▼
             ┌────────────────────────────────────┐
             │  Módulo de respaldo JSON unificado │
             │  exportar v2  ·  restaurar v1 / v2 │
             └─────────────────┬──────────────────┘
                               ▼
┌──────────────────────────────────────────────────────────────────────┐
│                        Vistas con íconos locales                     │
│  Catálogo integrado (1.537 PNG Minecraft 26.2 + respaldo SVG)        │
│   ├─ FarmCards  (lista de granjas + vista previa en cada resultado)  │
│   ├─ Pronóstico (ítem crítico + barras de rango por material)        │
│   ├─ ROI        (selector de producción + tabla de mayores costos)   │
│   └─ Atlas      (ícono del recurso principal en fichas vinculadas)   │
└──────────────────────────────────────────────────────────────────────┘
```

### Modelo de datos del respaldo unificado (v2)

- **Identificación:** `format: 'datum-backup'`, `version: 2`, `exportedAt` (ISO), `serverName`.
- **Bloques incluidos:**
  - `plan`: Estado completo de proyectos, proyecto activo, *FarmCards* y recetas personalizadas.
  - `canary`: Versión objetivo de Minecraft, loader y lista de mods verificados.
  - `atlas`: Arreglo completo de máquinas registradas, coordenadas, estados, vínculos e historial de mantenimiento.
- **Retrocompatibilidad:** Si el archivo importado carece de `version: 2` pero contiene `projects` y `farmCards`, se restaura únicamente `plan` y se conservan los datos locales existentes de `canary` y `atlas`.
- **Reinicio:** El botón **Reiniciar ejemplos** en *Archivo* sigue restableciendo *Plan* a los ejemplos iniciales sin borrar por accidente los mods de *Canary* ni las máquinas de *Atlas* del usuario (salvo que importe otro respaldo).

### Mapeo de interacciones y estados

- **Archivo → Descargar JSON:** Lee el estado actual en vivo de *Plan*, *Canary* y *Atlas*, genera el paquete v2 y dispara la descarga con fecha en el nombre.
- **Archivo → Restaurar:** Valida estructura y tipos antes de sobrescribir; muestra error inline legible si el JSON es inválido; al completar, actualiza los estados en memoria y en `localStorage`, fuerza la relectura limpia de *Canary* y *Atlas*, y muestra notificación de confirmación con el conteo restaurado.
- **FarmCards / Pronóstico / ROI / Atlas:** Renderizan íconos de forma síncrona mediante el registro existente; si un ID no existe o falla al cargar, se degrada con elegancia al cubo isométrico SVG.
- **Limpieza y verificación final:** Tras eliminar los 7 archivos residuales y confirmar que los 1.537 íconos PNG siguen intactos, se ejecutará compilación y verificación de tipos (`tsc`) para asegurar cero errores antes de cerrar.
