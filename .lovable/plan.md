# Disney 8 con salida HLS y tres fuentes

## Resultado
- Disney 8 usará siempre `http://216.152.154.29:3001/live/Disney8/playlist.m3u8`.
- Sus tres opciones serán: **Oficial (M3U pegado)**, **Telecable (dropdown)** y **TDMax (dropdown)**.
- TDMax permitirá elegir **FUTV**, **TDmas 1** o **Teletica**.
- Desaparecerán el campo y las validaciones de destino RTMP/YouTube para Disney 8; los demás canales no cambian.

## Funcionamiento
- Al cambiar de fuente se limpiará la URL anterior para no mezclar sesiones.
- El canal TDMax elegido se resolverá desde el VPS con la cuenta ya autorizada y se podrá actualizar antes de emitir.
- El modo y el canal TDMax quedarán guardados para que otros dispositivos muestren la selección real y la recuperación automática use la misma fuente.
- Al detener se limpiarán las URLs temporales de Telecable y TDMax, conservando la elección para volver a emitir.
- Disney 8 aparecerá con su propia URL y estadísticas HLS en el panel y en las pantallas de uptime/visores.

## Detalles técnicos
- Añadir el proceso 10 a los mapas HLS con slug `Disney8`.
- Incorporar un catálogo TDMax validado y persistencia específica para su canal seleccionado.
- Integrar el modo TDMax en emisión, extracción local y recuperación, sin aplicar los ajustes exclusivos del antiguo RTMP.
- Actualizar textos, controles, URL copiable y sincronización del panel.

## Verificación
- Pruebas automáticas para URL fija, catálogo TDMax, persistencia y ausencia de salida RTMP en Disney 8.
- Ejecutar toda la suite y revisar el panel en el navegador: tres fuentes, dropdowns, URL copiable y bloqueo de cambios durante emisión.
- La recepción real de TDMax/Telecable y la reproducción en XUI requerirán actualizar el VPS y hacer una emisión autorizada; no se iniciará ni detendrá ninguna emisión real durante la verificación local.
