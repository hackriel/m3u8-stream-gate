---
name: Disney 8 (ID 10) — tres fuentes con salida HLS Disney8
description: pid 10 usa Oficial M3U, Telecable dropdown o TDMax FUTV/TDmas 1/Teletica; ya no tiene destino RTMP manual.
type: feature
---
- Todas las fuentes publican en `http://216.152.154.29:3001/live/Disney8/playlist.m3u8`; pid 10 está en HLS_OUTPUT_PROCESSES y HLS_SLUG_MAP.
- Oficial conserva el M3U pegado con headers. Telecable acepta `telecable_content_id` dinámico en `/api/emit` y `/api/telecable/10/refresh`.
- TDMax tiene dropdown propio limitado a FUTV (`641cba02e4b068d89b2344e3`), TDmas 1 (`66608d188f0839b8a740cfe9`) y Teletica (`617c2f66e4b045a692106126`). FUTV es el default.
- `source_mode='tdmax'` y `tdmax_channel_id` se persisten en emission_processes. `/api/telecable/10/source-mode` reporta y actualiza official/telecable/tdmax para sincronizar dispositivos.
- Emitir en TDMax resuelve una URL fresca en el VPS aunque el campo esté vacío. Recovery y always-on re-scrapean el canal persistido; quick retry con URL vieja está desactivado para pid 10.
- Al detener o cambiar de fuente/canal se limpia la URL temporal; la selección TDMax se conserva.
- No reintroducir el campo RTMP/YouTube ni los overrides RTMP/jitter-buffer antiguos en Disney 8.
