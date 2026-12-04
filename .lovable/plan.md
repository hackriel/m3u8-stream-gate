# Prioridad FUTV al reiniciar y ocultar Alterno

## Cambios
- Ocultar el tab **FUTV ALTERNO** (ID 17), conservando su configuración y código por compatibilidad.
- Antes del autoarranque de **FUTV SRT** (ID 18), revisar si **FUTV URL** o **FUTV ALTERNO** tienen “Encendido siempre” activo.
- Si alguno lo tiene, no arrancar FUTV SRT automáticamente: la recuperación existente levantará esa fuente y evitará que SRT tome primero la salida `/live/futv/playlist.m3u8`.
- Si ninguno está reservado, FUTV SRT conservará su autoarranque actual y su funcionamiento manual no cambiará.

## Verificación
- Añadir pruebas para el caso actual: FUTV URL activo con “Encendido siempre”, FUTV SRT apagado.
- Comprobar que FUTV Alterno desaparece de los tabs y que FUTV URL/SRT siguen disponibles.
- Ejecutar toda la suite y revisar compilación/pantalla; no reiniciar el VPS ni emisiones reales.
