# Roadmap

- [x] Canal 8: cambiar el valor predeterminado del panel/VPS y el archivo restaurado por update.sh a Normal; ocho pruebas aprobadas y panel con datos controlados verificado al abrir/recargar, sin modificar Canal 2/SRT ni emisiones reales. Usuario confirmó «Solo Canal 8».
- [x] Confirmar Canal 8 en Normal después de actualizar VPS: la base lo muestra emitiendo con `output_profile = normal` tras el `update.sh` del 29/12; Canal 2 y los SRT siguen en Passthrough.

- [x] Reducir a 40s sin nuevos cuadros solo las emisiones de origen TDMax; conservar Telecable, SRT y arranque; 18 pruebas de watchdog, recuperación y transporte aprobadas sin tocar emisiones reales.
- [ ] Verificar reconexión TDMax en VPS: requiere `update.sh` del usuario y un incidente real; la espera de detección no incluye el tiempo de volver a obtener/conectar la señal.

- [x] Canal 6/FOX Telecable: omitir retry rápido legacy y scraping Pi5 para evitar doble recuperación; la fuente firmada se renueva directo desde el VPS.

- [x] Evitar repetición del último HLS tras apagar Disney 7/Disney 8 y demás salidas: limpieza de cierres/paradas sin proceso/huérfanos, HTTP 404 sin caché, guard SRT de 8s y respeto de escritor compartido; nueve pruebas nuevas aprobadas, incluida salida FFmpeg real → cierre → HTTP 404 → limpieza final.
- [ ] Validar corte Pearl/OBS → VPS → XUI tras desplegar la limpieza: requiere actualización del VPS y envío/corte real; la prueba SRT previa no logró conectar caller/listener en este entorno (79/80 pruebas totales aprobadas).

- [x] Disney 8 SRT: ID 30, UDP 9007, salida Disney8 compartida con ID 10; panel y ambos uptime verificados, registro persistido detenido/Passthrough, recuperación con prioridad segura, 71 pruebas aprobadas incluyendo SRT real local → HLS H264/AAC; instrucciones SSH entregadas.
- [ ] Verificar Disney 8 SRT casa→VPS y reproducción XUI: requiere actualización nocturna del VPS, apertura UDP 9007 y envío desde Pearl/OBS; no se alteraron emisiones reales.

- [x] FUTV: evitar autoarranque de FUTV SRT cuando FUTV URL/Alterno tenga always-on; ocultar tab FUTV Alterno (17), añadir pruebas y verificar pantalla.

- [x] Disney 8 (ID 10): HLS fijo `/live/Disney8/playlist.m3u8`; Oficial/Telecable/TDMax FUTV/TDmas 1/Teletica con persistencia y recuperación. 59 pruebas y flujo visual simulado aprobados; emisión real pendiente de actualizar VPS.

- [x] Analizar incidente TDMax TDMAS 1 del 11 de noviembre (05:01:16 CR, nuevo fallo 05:01:42): corregir supervisión tras SIGTERM, exigir frame positivo, conservar probing 3s/2MB y evitar bloqueo por flags optimistas en always-on; 17 pruebas aprobadas, incluido cierre de proceso real. Estabilidad VPS pendiente de despliegue; el registro termina en el segundo fallo.

- [x] Aplicar compatibilidad específica Disney 8 RTMP tras cierres de escritura a los 4s: CFR nativo, GOP entero, sin B-frames y tiempos normalizados; 18 pruebas y envío RTMP local de 8s con audio/video decodificables, DTS monotónicos y GOP 2.002s aprobados. Recepción remota pendiente de despliegue y prueba del usuario; no se publicó sobre el destino activo.

- [x] Revisar bitrate visible: mide salida; corregir sesgo del muestreo usando duración de fragmentos completos. 15 pruebas y HLS real 2182 kbps aprobados; aplicar requiere actualizar VPS. RTMP Disney 8 conserva destino manual y protecciones; recepción sostenida sigue sin verificar.

- [x] Mostrar la URL extraída en Disney 8 TDMax y distinguir obtener de actualizar; comprobado con respuesta controlada, sin alterar emisiones.
- [x] Cambiar Disney 8 TDMax a extracción directa de FUTV, sin URL de player; pantalla verificada y tres pruebas aprobadas conservando destino RTMP.
- [x] Agregar TDMax a Disney 8; comprobar pantalla, selección persistente y 10 pruebas sin alterar emisiones activas.
- [x] Asignar explícitamente Disney 8 a la cuenta TDMax info en VPS y en la extracción alternativa; probar ambas asignaciones.
- [x] Confirmar extracción FUTV en Disney 8 con info: registro del usuario del 2 de noviembre confirma cuenta info, URL obtenida y entrada HLS abierta con video/audio.

- [x] Contrastar Disney 8 con los requisitos oficiales de YouTube y corregir incompatibilidades de envío RTMP/RTMPS.
- [x] Validar argumentos y salida audiovisual de YouTube: 10 pruebas, tres muestras FLV decodificables y acceso al campo Disney 8.

- [x] Actualizar Vida del canal: perfiles vigentes, conclusiones prudentes y recomendaciones de Laboratorio.
- [x] Ocultar FOX+ Alterno sin alterar emisiones existentes.
- [x] Diagnosticar logs Disney 8, corregir reconexión EOF Telecable y comprobar DNS/TCP del destino RTMP.
- [ ] Verificar Disney 8 HLS sostenido con las 3 fuentes reales: requiere actualizar VPS y una emisión autorizada; no se probó sobre el destino del cliente.
- [x] Validar 18 pruebas y pantalla con recomendaciones de ejemplo; autonomía desactivada por defecto.

- [x] Corregir consulta de métricas de Canal 13, Canal 8 y Canal 2; verificación real tras despliegue pendiente.
- [x] Ampliar captura compartida del Laboratorio a 120 segundos acumulando segmentos nuevos.
- [x] Añadir diagnóstico de frames/errores y descargas protegidas de cada salida con almacenamiento limitado.
- [x] Verificar 13 pruebas, pantalla y descarga MP4 con muestra sintética; sin evaluación visual de fútbol real.

- [x] Añadir actualización integral del VPS con configuración segura y validaciones.
- [x] Añadir prueba backend de extracción real de un canal Telecable.
- [x] Verificar sintaxis y flujo completo.
- [x] Evitar que overrides antiguos reemplacen las credenciales Telecable nuevas.
- [x] Corregir la validación HTTP posterior al login.
- [x] Añadir tab Laboratorio con FUTV y FOX y comparaciones aisladas.
- [x] Guardar resultados y límites de seguridad sin cambiar emisiones.
- [x] Probar captura, comparación y estados de la pantalla con señal local de prueba.
- [ ] Ejecutar con FUTV/FOX reales: requiere actualizar el VPS con el nuevo módulo.
- [x] Incluir dos salidas deportivas experimentales y comparar las cuatro sobre la misma muestra local de prueba antes del despliegue.
- [x] Añadir y validar con muestra local prueba no HD de 1000 kbps sin reintroducir los perfiles SD/Intermedio retirados en producción.
- [x] Disney 8 RTMP: colchón de entrada HLS para que descargas lentas no pausen la salida (prueba local: pausa 4.5s → <2s).
- [ ] Telemetría panel: Q promedio/p95 15min, colores Q, resolución real en tarjeta, bitrate promedio 15min con aviso >1600k (pendiente confirmación)

- [ ] Telecable sin primer frame (FOX, FOX+, Teletica, Canal 6 intermitente): espera el resultado de `sudo node diag-telecable-compare.cjs` ejecutado en el VPS para decidir la corrección de lectura.

- [x] Indicador azul independiente en señales activas y Uptime: seis pruebas de paquetes, silencio, falta de audio, caducidad y cambios de sesión aprobadas; ambas pantallas y teléfono verificados con datos simulados.
- [ ] Confirmar indicador con canales reales después de actualizar VPS y publicar el panel: requiere despliegue del usuario.
- [x] Analizar qué aparatos de los clientes reproducen HEVC usando el user-agent que ya registra el panel (hevc-device-fit.js + ventana de visores); 8 pruebas y pantalla verificada con la mezcla real de aparatos. Verlo con clientes reales requiere update.sh en el VPS.
- [x] Formato de prueba «Evento Deportivo» (540p, VBR 1800k, tope 2300k + audio 128k) en panel, servidor y Laboratorio; codificación real verificada a 30 y 60 fps.
- [ ] Comparar Evento Deportivo contra Normal Pro con FUTV real: requiere update.sh en el VPS y publicar el panel. El Laboratorio ahora mide pico máximo, segundos sobre 2000 kbps y racha continua más larga.
- [x] Formato «Evento Deportivo HD» (720p, 2600k/tope 3000k, cuadros a ritmo uniforme) y retiro de HD 720p, Normal Mejorado Pro y Evento Deportivo 540p; probado con 2 minutos reales de FUTV: 58 intervalos irregulares → 0.
- [ ] Ver Evento Deportivo HD en FUTV en vivo: requiere `update.sh` en el VPS, publicar el panel y la opinión del usuario en su pantalla.
- [x] Normal reparte los cuadros a ritmo uniforme en todos los canales por URL (decisión del usuario) y nuevo formato «Evento Deportivo SD» (480p, 1500k/tope 1800k); ambos probados con 2 minutos reales de FUTV: 58 intervalos irregulares → 0.
- [ ] Ver Normal corregido y Evento Deportivo SD en vivo: requiere `update.sh` en el VPS, publicar el panel y reiniciar cada señal para que tome el cambio.
- [x] Ritmo de salida según origen: Telecable vuelve a cadencia natural (sin DUP) y TDMax conserva ritmo uniforme, con Normal y Evento Deportivo HD/SD; función probada con 23 pruebas.
- [x] Confirmar DUP≈0 en Telecable: confirmado en captura en vivo tras `update.sh` del 29/12 (Teletica, Canal 6, FOX+, FOX y Canal 8 en DUP 0; FUTV en DUP 1 y TDmas 1 en DUP 2, 30.0 fps, 1.00x).
