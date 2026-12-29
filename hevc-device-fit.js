// ============= hevc-device-fit.js =============
// Clasifica si el reproductor que está consumiendo el m3u8 probablemente
// decodifica HEVC (H.265), a partir del user-agent que server.js ya registra
// en /api/viewers/details. Es solo lectura: no toca emisiones ni perfiles.
//
// Las cuatro categorías son deliberadamente honestas:
//   probable    -> el reproductor decodifica HEVC de forma estándar
//   verificar   -> puede funcionar o no; depende del modelo, año o de la app
//   no          -> ese reproductor casi seguro no reproduce HEVC
//   desconocido -> el dato del user-agent no alcanza para decidir

export const HEVC_FIT_VALUES = ['probable', 'verificar', 'no', 'desconocido'];

const rule = (family, fit, note) => ({ family, fit, note });

export function classifyHevcFit(userAgent) {
  const ua = String(userAgent || '');
  const u = ua.toLowerCase();

  if (!u.trim()) {
    return rule('Sin identificador', 'desconocido', 'El cliente no envió identificador; no se puede saber qué decodificador tiene.');
  }

  // Bots y scripts: no es un aparato de un cliente.
  if (/bot|crawler|spider|headlesschrome|python-requests|go-http-client|java\/|powershell|libwww/.test(u)) {
    return rule('Bot o script', 'desconocido', 'No parece un aparato de un cliente, sino una consulta automatizada.');
  }

  // Re-muestreo: el decodificador está en el otro servidor, no aquí.
  if (/lavf|ffmpeg/.test(u)) {
    return rule('FFmpeg / re-stream', 'desconocido', 'Otro servidor re-muestra la señal; su decodificador puede tener HEVC o no.');
  }
  if (/curl|wget|aria2|httpie/.test(u)) {
    return rule('Descarga (curl/wget)', 'desconocido', 'Es una descarga, no un reproductor; no dice nada del aparato final.');
  }

  // Apple TV: los 4K decodifican HEVC; el Apple TV HD (2015) no.
  if (/appletv|apple tv/.test(u)) {
    return rule('Apple TV', 'probable', 'Los Apple TV 4K decodifican HEVC; el Apple TV HD de 2015 no.');
  }

  // Safari y AVPlayer en Apple: HEVC es el códec nativo de HLS en Apple.
  if (/cfnetwork|applehlshelper/.test(u)) {
    return rule('Reproductor de Apple (AVPlayer)', 'probable', 'AVPlayer en Apple decodifica HEVC desde iOS 11 / macOS 10.13.');
  }
  if (/(iphone|ipad|ipod)/.test(u) && /safari/.test(u) && !/(crios|fxios|edg|opt|chrome)/.test(u)) {
    return rule('iPhone o iPad con Safari', 'probable', 'Safari en Apple decodifica HEVC, pero necesita fragmentos fMP4 con la marca hvc1.');
  }
  if (/macintosh/.test(u) && /safari/.test(u) && !/(chrome|chromium|edg|firefox|opt|electron)/.test(u)) {
    return rule('Mac con Safari', 'probable', 'Safari en macOS decodifica HEVC; necesita fMP4 con hvc1 en el m3u8.');
  }

  // Smart TVs y decos van antes que la regla de navegadores, porque sus
  // user-agents suelen incluir "Chrome" o "Linux".
  if (/smarttv|smarthub|tizen|webos|netcast|viera|bravia|hisense|tcl|philips|loewe|beocloud/.test(u)) {
    return rule('Smart TV', 'verificar', 'Los modelos de 2017 en adelante suelen decodificar HEVC; los anteriores no. Hay que probarlo en el televisor real.');
  }
  if (/roku|dvp-|fire tv|afts|aftt|aftm|afta|aftp|nvidia shield|shield tv/.test(u)) {
    return rule('Deco de marca (Roku / Fire TV / Shield)', 'verificar', 'Los modelos 4K decodifican HEVC; los modelos viejos o 1080p normalmente no.');
  }

  // Reproductores sueltos: el decodificador lo pone el equipo donde están.
  if (/vlc|mpv|kodi|mx player|nplayer|otx/.test(u)) {
    return rule('Reproductor suelto (VLC / MPV / Kodi)', 'verificar', 'VLC y Kodi decodifican HEVC por software si el equipo aguanta; en un deco viejo se atrasa.');
  }

  // Paneles IPTV: el user-agent los agrupa, pero quien decodifica es el deco.
  if (/xui|xtream|smarters|iptv/.test(u)) {
    return rule('Panel IPTV (XUI / Xtream)', 'verificar', 'El panel manda la lista, pero quien decodifica es el deco donde se abre; hay que probarlo ahí.');
  }

  // Android va antes que los navegadores de escritorio: sus user-agents
  // también dicen "Linux", y ahí el resultado depende del chip, no del navegador.
  if (/android/.test(u)) {
    return rule('Android (app o navegador)', 'verificar', 'Depende del chip y de si la app usa el decodificador de hardware. Hay que probarlo en la caja real.');
  }

  // Navegadores de escritorio: casi ninguno decodifica HEVC en la web.
  if (/(windows|macintosh|linux|x11)/.test(u) && /(chrome|chromium|edg|firefox|opera|opt|electron)/.test(u)) {
    return rule('Navegador de escritorio', 'no', 'Chrome, Edge y Firefox no decodifican HEVC en la web; solo Safari sí. Un m3u8 de solo HEVC se vería sin imagen.');
  }

  if (/okhttp/.test(u)) {
    return rule('App móvil (okhttp)', 'verificar', 'Es una app; si usa ExoPlayer con decodificador de hardware, probablemente sí reproduce HEVC.');
  }

  return rule('Otro cliente', 'desconocido', 'El identificador no coincide con ningún reproductor conocido.');
}

export function hevcVerdict(counts, total) {
  if (!total) return 'Nadie está consultando esta URL ahora mismo, no hay dispositivos que analizar.';
  const parts = [];
  if (counts.probable) parts.push(`${counts.probable} con HEVC casi seguro`);
  if (counts.verificar) parts.push(`${counts.verificar} por verificar`);
  if (counts.no) parts.push(`${counts.no} que casi seguro no lo reproducen`);
  if (counts.desconocido) parts.push(`${counts.desconocido} sin dato`);
  const base = `HEVC: ${parts.join(' · ')}.`;
  if (counts.no > 0) {
    return `${base} Un m3u8 de solo HEVC dejaría sin imagen a ${counts.no} de ${total}.`;
  }
  if (counts.verificar > 0 && counts.probable === 0) {
    return `${base} Ningún visor se puede confirmar con HEVC; hay que probarlo en el deco real.`;
  }
  return `${base} El resto habría que confirmarlo en el aparato real.`;
}

export function summarizeHevcFit(viewers) {
  const counts = { probable: 0, verificar: 0, no: 0, desconocido: 0 };
  const families = {};
  const list = Array.isArray(viewers) ? viewers : [];
  for (const v of list) {
    const c = classifyHevcFit(v && v.user_agent);
    counts[c.fit] += 1;
    families[c.family] = (families[c.family] || 0) + 1;
  }
  const total = list.length;
  return { total, counts, families, verdict: hevcVerdict(counts, total) };
}
