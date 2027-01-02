/* Configurador MUVITT dentro de la tarjeta: un solo visor, que vive en la tarjeta visible y se libera al salir de ella.
   Mientras nadie elige color ni modo se ve la foto original de la tarjeta; no se descarga nada más.
   Las imágenes salen de configurador.json, que mantiene fuente/ingesta.py. Sin manifiesto se usa la foto de la tarjeta. */
(() => {
'use strict';
const base = new URL('.', document.currentScript.src);
const sitio = new URL('..', base);

/* PRECIOS2 ofrece simulaciones solo al elegir una vista o un color. */
const lab = true;
const GIROS = [12, 24, 36], ZOOM_MAX = 4;
/* Público: fotografía y 3D. El giro sigue disponible para herramientas internas (<html data-giro-interno>). */
const interno = document.documentElement.hasAttribute('data-giro-interno');
const MODOS = { foto: 'Fotografía', giro: 'Giro de 360 grados', '3D': 'Modelo 3D interactivo' };
const SIMULACION = 'Simulación ilustrativa';
const girado = matchMedia('(orientation:portrait) and (any-pointer:coarse) and (max-width:820px)');
const quieto = matchMedia('(prefers-reduced-motion:reduce)');
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const el = (tag, props = {}, ...hijos) => { const n = Object.assign(document.createElement(tag), props); n.append(...hijos); return n; };
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));

let manifiesto;
const cargarManifiesto = () => manifiesto ??= (async () => {
  const leer = async url => { const r = await fetch(url); if (!r.ok) throw Error(r.status); return r.json(); };
  let m;
  try { m = await leer(new URL('configurador.json', base)); }
  catch { manifiesto = undefined; return {}; }
  if (lab) try {
    const extra = await leer(new URL('assets/experimental/simulaciones.json?v=m5402', sitio));
    for (const [id, v] of Object.entries(extra.vehiculos)) {
      /* M1860 SAFE COLOR MERGE */const destino=m.vehiculos[id]??={};destino.colores??={};
      /* Lo auténtico siempre gana a lo experimental. */
      for (const [c, d] of Object.entries(v.colores)) destino.colores[c] = { ...d, ...destino.colores[c] };
      destino.modelo3d ??= v.modelo3d;
      if (!destino.referencia && v.colores[v.referencia]?.foto) destino.referencia=v.referencia;
      if(v.referencia&&v.colores?.[v.referencia])destino.sinColor=v.colores[v.referencia]; /* qué giro mostrar antes de elegir color */
    }
  } catch (error) { console.warn('MUVITT experimental manifest:', error); }
  return m.vehiculos;
})();

/* ---------- Interfaz ---------- */
const raiz = el('div', { id: 'cfg' });
raiz.innerHTML = `<div class="cfg-marca" aria-hidden="true"></div><div class="cfg-escena" tabindex="0" role="group"><div class="cfg-vista"></div><span class="cfg-aviso" hidden></span></div>`;
const $ = c => raiz.querySelector(c);
const escena = $('.cfg-escena'), vista = $('.cfg-vista'), aviso = $('.cfg-aviso');
const catalogo = document.getElementById('catalog'), rollo = document.getElementById('horizontal-scroll');
/* Los controles viven en el HTML de cada tarjeta, en su lugar definitivo; aquí solo se apunta a los de la activa. */
let barra, modos, reset;
const anotarColor = texto => {
  aviso.hidden = !texto;
  aviso.textContent = texto;
};
aviso.setAttribute('role','status');
let camara;
let card, datos, color, turno = 0, visor = null, cine = true;
let zoom = 1, px = 0, py = 0, angulo = 0;
let modoPedido = null; /* modo elegido por la persona; null = el mejor modo aprobado */

function actualizarReinicio() {
  const v = visor?.tresD && visor.nodo;
  const cambio = g => Math.abs(g - Math.round(g / 360) * 360) > .01;
  const visible = v ? cambio(v.angulo) || v.el !== 3 || v.dist !== v.lejos || !!(v.px || v.py) :
    zoom !== 1 || (visor?.girar && cambio(angulo));
  if (!reset) return;
  if (!visible && document.activeElement === reset) escena.focus({preventScroll:true});
  reset.hidden = !visible;
}
function pintarTransformacion() {
  actualizarReinicio();
  const limX = escena.clientWidth * (zoom - 1) / 2, limY = escena.clientHeight * (zoom - 1) / 2;
  px = limitar(px, -limX, limX); py = limitar(py, -limY, limY);
  vista.style.transform = `translate(${px}px,${py}px) scale(${zoom})`;
  if (cine && zoom > 1) window.mvNitida?.(card);
  const foto = card?.querySelector('.vehicle-stage, .photo'); if (foto) foto.style.transform = cine && zoom > 1 ? vista.style.transform : ''; /* en la foto de la tarjeta se acerca ella misma */
  escena.classList.toggle('cfg-cerca', zoom > 1);
  const lienzo = card?.querySelector('.mv-lienzo');
  if (lienzo && foto) { lienzo.style.transformOrigin = `${foto.offsetLeft + foto.offsetWidth / 2 - lienzo.offsetLeft}px ${foto.offsetTop + foto.offsetHeight / 2}px`; lienzo.style.transform = foto.style.transform; }
}
function acercar(f, p) { if (visor?.tresD) return f ? visor.acercar(f) : visor.reiniciar(); const antes = zoom; zoom = f ? limitar(zoom * f, 1, ZOOM_MAX) : 1; if (p) { const x = (p[0] - .5) * escena.clientWidth, y = (p[1] - .5) * escena.clientHeight, g = zoom / antes; px = x - g * (x - px); py = y - g * (y - py); } else if (f) { px *= zoom / antes; py *= zoom / antes; } if (zoom < 1.02) zoom = 1; if (zoom === 1) px = py = 0; pintarTransformacion(); visor?.nitidez?.(); }
function reiniciar() { camara = null; angulo = 0; if (!visor?.tresD) acercar(0); visor?.reiniciar?.(); }

const ruta = src => new URL(src, sitio).href;

/* ---------- Encuadre ----------
   `caja` es el rectángulo del vehículo dentro del archivo: iguala el tamaño aparente entre fotos con distinto margen. */
function encuadrar(nodo, [w, h], caja = [0, 0, w, h]) {
  const [x, y, cw, ch] = caja, W = vista.clientWidth, H = vista.clientHeight; // the visible frame above the controls
  const k = Math.min(W * .86 / cw, H * .86 / ch, 1.35);
  Object.assign(nodo.style, { width: w * k + 'px', height: h * k + 'px', left: W / 2 - (x + cw / 2) * k + 'px', top: H / 2 - (y + ch / 2) * k + 'px' });
  return w * k;
}
/* ---------- Modo A: fotografía ---------- */
async function verFoto(foto, vivo) {
  const img = el('img', { className: 'cfg-capa', alt: '', draggable: false, decoding: 'async' });
  const escalar = () => { img.sizes = Math.ceil(vista.clientWidth * zoom) + 'px'; };
  img.classList.add('cfg-completa');
  escalar();
  if (foto.anchos) img.srcset = foto.anchos.map(([s, w]) => `${ruta(s)} ${w}w`).join(',');
  // El WebP ilustrativo anterior se aplanó sobre negro. Reusar el alfa original, sin otro archivo.
  const original = datos.foto || datos.colores[datos.referencia]?.foto;
  if (foto.ilustrativa && foto.experimental && original?.tam?.join() === foto.tam?.join()) {
    img.style.mask = 'url("' + ruta(original.src) + '") center / contain no-repeat';
  }
  img.src = ruta(foto.src);
  await img.decode();
  if (!vivo()) return null;
  return { nodo: img, escalar, nitidez: escalar };
}

/* ---------- Modo B: secuencia angular ---------- */
async function verGiro(g, vivo) {
  /* `angulos` (grados, en orden) describe una serie parcial: se recorre de extremo a extremo sin dar la vuelta. */
  const n = g.cuadros, A = g.angulos, ancho = escena.clientWidth * devicePixelRatio > 700 ? g.anchos.at(-1) : g.anchos[0];
  const lienzo = el('canvas', { className: 'cfg-capa' }), ctx = lienzo.getContext('2d');
  const cuadros = Array(n);
  const ligero = navigator.connection?.saveData || matchMedia('(any-pointer:coarse)').matches;
  const pendientes = new Set(), fallidos = new Set();
  [lienzo.width, lienzo.height] = g.tam;
  const pedir = async i => {
    const im = new Image(); im.src = ruta(g.patron.replace('{n}', String(i + 1).padStart(2, '0')).replace('{ancho}', ancho));
    await im.decode();
    if (!vivo()) return;
    cuadros[i] = im;
    if (ligero) for (let j=0; j<n; j++) {
      const d = Math.abs(j-indice());
      if ((A ? d : Math.min(d,n-d)) > 3) cuadros[j] = undefined;
    }
  };
  const indice = () => A ? A.reduce((m, a, i) => Math.abs(a - angulo) < Math.abs(A[m] - angulo) ? i : m, 0) : ((Math.round(angulo / 360 * n) % n) + n) % n;
  if (A) angulo = limitar(angulo, A[0], A[n - 1]);
  const pintar = () => {
    const i = indice(); let c;
    if (ligero && vivo()) for (const paso of [0,1,-1]) {
      const j = A ? i+paso : (i+paso+n)%n;
      if (j<0 || j>=n || cuadros[j] || pendientes.has(j) || fallidos.has(j) || pendientes.size>=3) continue;
      pendientes.add(j);
      pedir(j).then(() => { pendientes.delete(j); if (vivo()) pintar(); },
        () => { pendientes.delete(j); fallidos.add(j); if (vivo()) pintar(); });
    }
    for (let d = 0; d < n && !c; d++) c = A ? cuadros[i + d] || cuadros[i - d] : cuadros[(i + d) % n] || cuadros[(i - d + n) % n];
    if (c) { ctx.clearRect(0, 0, lienzo.width, lienzo.height); ctx.drawImage(c, 0, 0, lienzo.width, lienzo.height); }
    escena.dataset.cuadro = i + 1; actualizarReinicio();
  };
  await pedir(indice());
  if (!vivo()) return null;
  pintar();
  /* Carga progresiva: primero vistas repartidas, después las intermedias. */
  if (!ligero) (async () => {
    const orden = [...Array(n).keys()].sort((a, b) => (a % 4 ? a % 2 ? 2 : 1 : 0) - (b % 4 ? b % 2 ? 2 : 1 : 0) || a - b);
    for (let i = 0; i < n && vivo(); i += 3) { await Promise.allSettled(orden.slice(i, i + 3).filter(k => !cuadros[k]).map(pedir)); if (vivo()) pintar(); }
  })();
  return { nodo: lienzo, esGiro: true, escalar: () => encuadrar(lienzo, g.tam, g.caja), girar: grados => { angulo += grados; if (A) angulo = limitar(angulo, A[0], A[n - 1]); pintar(); }, paso: A ? (A[n - 1] - A[0]) / (n - 1) : 360 / n, reiniciar: pintar };
}

/* Punto de la pantalla en fracciones de la escena (que en vertical está girada 90°). */
const enEscena = (x, y, r = escena.getBoundingClientRect()) => girado.matches ? [(y - r.top) / r.height, (r.right - x) / r.width] : [(x - r.left) / r.width, (y - r.top) / r.height];
/* Rectángulo del vehículo dentro de una foto, si se puede saber: por transparencia o por un fondo liso. */
const siluetas = new Map();
function siluetaFoto(img) {
  const src = img.currentSrc || img.src; if (siluetas.has(src)) return siluetas.get(src);
  let caja = null;
  try {
    const W = img.naturalWidth, H = img.naturalHeight, k = 200 / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k), c = el('canvas', { width: w, height: h }).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0, w, h); const d = c.getImageData(0, 0, w, h).data, esquinas = [0, w - 1, (h - 1) * w, h * w - 1].map(i => d.slice(i * 4, i * 4 + 4));
    const hueco = esquinas.every(q => q[3] < 16), f = esquinas[0], liso = esquinas.every(q => Math.abs(q[0] - f[0]) + Math.abs(q[1] - f[1]) + Math.abs(q[2] - f[2]) < 24);
    if (hueco || liso) {
      let a = w, b = -1, s = h, t = -1;
      for (let i = 0; i < w * h; i++) if (hueco ? d[i * 4 + 3] > 128 : Math.abs(d[i * 4] - f[0]) + Math.abs(d[i * 4 + 1] - f[1]) + Math.abs(d[i * 4 + 2] - f[2]) > 36) { const x = i % w, y = i / w | 0; if (x < a) a = x; if (x > b) b = x; if (y < s) s = y; if (y > t) t = y; }
      if (b > a && t > s) caja = [a / w, s / h, (b - a + 1) / w, (t - s + 1) / h];
    }
  } catch {}
  siluetas.set(src, caja); return caja;
}
/* La foto que se está viendo: puntos de pantalla de la esquina superior izquierda e inferior derecha del vehículo. */
function cajaDeFoto() {
  const img = cine ? card.querySelector('img.photo') : vista.querySelector('img');
  if (!img?.complete || !img.naturalWidth) return null;
  const s = siluetaFoto(img); if (!s) return null;
  const r = img.getBoundingClientRect(), css = getComputedStyle(img), W = img.offsetWidth, H = img.offsetHeight, pl = parseFloat(css.paddingLeft), pt = parseFloat(css.paddingTop), cw = W - pl - parseFloat(css.paddingRight), ch = H - pt - parseFloat(css.paddingBottom);
  const k = (css.objectFit === 'cover' ? Math.max : Math.min)(cw / img.naturalWidth, ch / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
  const punto = (u, v) => { const x = (pl + (cw - iw) / 2 + u * iw) / W, y = (pt + (ch - ih) / 2 + v * ih) / H; return girado.matches ? [r.right - y * r.width, r.top + x * r.height] : [r.left + x * r.width, r.top + y * r.height]; };
  return [punto(s[0], s[1]), punto(s[0] + s[2], s[1] + s[3])];
}
/* La misma caja en fracciones del visor, ya con su tamaño definitivo. */
function enVisor([a, b], nodo) {
  const r = nodo.getBoundingClientRect(), [x0, y0] = enEscena(...a, r), [x1, y1] = enEscena(...b, r);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/* ---------- Modo C: GLB interactivo ---------- */
let descarga = null; /* la del 3D en curso: se corta al cambiar de vista o de tarjeta */
async function ver3d(m, vivo) {
  const corte = descarga = new AbortController(), avance = p => { if (vivo() && aviso.dataset.avance !== undefined) aviso.dataset.avance = Math.floor(p * 100) + ' %'; };
  const espera = setTimeout(() => { if (vivo()) { anotarColor('Cargando 3D'); aviso.dataset.avance = ''; } }, 250);
  try { return await abrir3d(m, vivo, corte.signal, avance); } finally { clearTimeout(espera); if (vivo()) delete aviso.dataset.avance; }
}
async function abrir3d(m, vivo, signal, avance) {
  /* El modelo empieza a bajar a la vez que su visor. */
  const lector = m.ligero && import(new URL(m.ligero.lector, sitio)), compact = m.ligero && { ...m.ligero, src: ruta(m.ligero.src) };
  let primero = lector?.then(l => l.readGLB(ruta(m.src), { compact, signal, progress: avance })); primero?.catch(() => {});
  const propio = lab && m.visor, etiqueta = propio ? m.elemento ?? 'muvitt-visor3d' : 'model-viewer';
  if (!customElements.get(etiqueta)) await import(propio ? new URL(m.visor + '&c=m5360', sitio) : new URL('vendor/model-viewer.min.js', base));
  if (!vivo()) return null;
  const v = document.createElement(etiqueta);
  v.className = 'cfg-capa cfg-completa';
  if (propio) {
    if (m.atlasGuiado) v.atlasGuiado = {...m.atlasGuiado, mascara:ruta(m.atlasGuiado.mascara)};
    if (m.materiales) v.materiales = {...m.materiales, mascara:m.materiales.mascara && ruta(m.materiales.mascara)};
    v.giradoPor = () => girado.matches;
    v.fov = m.fov ?? 25;
    if (lector) v.leer = (u, s) => { const p = primero; primero = null; return p || lector.then(l => l.readGLB(u, { compact, signal: s })); };
    v.addEventListener('context-failed', () => { if (visor?.nodo !== v) return; visor = null; modoPedido = null; vista.replaceChildren(); mostrar().then(() => { if (!visor?.tresD) anotarColor('3D no disponible'); }); });
    v.frame = datos.colores[color ?? datos.referencia]?.giro ?? datos.sinColor?.giro ?? Object.values(datos.colores).find(x => x.giro)?.giro;
    v.addEventListener('camera-change', () => { if (visor?.nodo === v) actualizarReinicio(); });
  }
  else for (const [k, x] of Object.entries({ 'camera-controls': '', 'touch-action': 'none', 'interaction-prompt': 'none', 'environment-image': 'neutral', 'shadow-intensity': '1' })) v.setAttribute(k, x);
  await new Promise((ok, mal) => {
    v.addEventListener('load', ok, { once: true }); v.addEventListener('error', mal, { once: true });
    v.dataset.loading = ""; v.src = ruta(m.src); v.style.opacity = 0; vista.append(v);
  }).catch(e => { v.remove(); throw e; });
  if (!vivo()) { v.remove(); return null; }
  delete v.dataset.loading;
  const variante = () => {
    const nombre = m.variantes[color ?? datos.referencia ?? 'referencia'];
    if (!nombre) throw Error('Material no disponible');
    v.variantName = nombre;
    if (v.variantName !== nombre) throw Error('Material incompatible');
  };
  try { variante(); } catch (err) { v.remove(); throw err; }
  if (camara) Object.assign(v, camara);
  if (propio) v.angulo = angulo;
  /* Desde la foto, la primera vista 3D ocupa lo mismo y en el mismo sitio. */
  const foto = propio && !camara && v.encajar && !visor?.tresD ? cajaDeFoto() : null;
  return { nodo: v, tresD: true, variante, paso: 15, foto,
    acercar: f => propio ? v.acercar(f) : v.zoom?.(f > 1 ? 2 : -2),
    girar: propio ? g => v.girar(g) : null,
    alSalir: () => { if (propio && v.gl) { angulo = v.angulo; camara = {el:v.el, dist:v.dist, px:v.px, py:v.py, enc:v.enc}; } },
    reiniciar: () => { v.cameraOrbit = 'auto auto auto'; v.fieldOfView = 'auto'; } };
}

/* ---------- Elección del modo ---------- */
const valida = x => x && (x.aprobada || lab);
const nombreColor = c => datos.nombres[c] || c;
const botones = a => [...a.querySelectorAll('.cfg-colores:not([hidden]) button')];
const conFoto = c => Object.hasOwn(datos.nombres,c) && valida(datos.colores[c]?.foto);
const conModelo = () => valida(datos.modelo3d) && !!datos.modelo3d.variantes?.[color ?? datos.referencia ?? 'referencia'];
/* Vuelta completa de 12, 24 o 36 cuadros, o serie parcial con sus ángulos. Sin color elegido vale el giro de referencia. */
const girable = g => valida(g) && (g.angulos ? g.angulos.length === g.cuadros && g.cuadros > 1 : GIROS.includes(g.cuadros));
const giroActual = () => { const q = color ?? datos.referencia, g = q ? datos.colores[q]?.giro : datos.sinColor?.giro; return girable(g) ? g : null; };
const puede = m => m === '3D' ? conModelo() : m === 'giro' ? interno && !!giroActual() : true;
function pintarModos(actual) {
  modos.hidden = !valida(datos.modelo3d);
  for (const b of modos.children) {
    const m = b.dataset.modo, activo = actual === m;
    b.disabled = !puede(m);
    b.title = b.disabled ? '3D no disponible en este color' : MODOS[m];
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-checked', String(activo));
    b.tabIndex = activo ? 0 : -1;
  }
}
function elegirModo(m) {
  if (!datos || !puede(m)) return;
  if (m!=='foto' && !color && datos.modelo3d?.aviso && conFoto(datos.referencia)) {
    color=datos.referencia;
    marcarColor(card,color);
  }
  modoPedido = m === 'foto' ? null : m;
  mostrar();
}
function informar(fuente) {
  vista.style.visibility = '';
  if (visor) visor.color = color;
  const titulo = color ? nombreColor(color) : 'Referencia';
  const nota = visor?.tresD || visor?.esGiro || fuente?.simulacion || fuente?.experimental || fuente?.ilustrativa ? SIMULACION : '';
  anotarColor(nota);
  escena.setAttribute('aria-label', [card.dataset.model, titulo, nota,
    visor?.tresD || visor?.esGiro ? 'Flechas para girar.' : 'Fotografía.', 'Teclas más y menos para acercar.'].filter(Boolean).join(', '));
  escena.removeAttribute('aria-busy');
  pintarModos(visor?.tresD ? '3D' : visor?.esGiro ? 'giro' : 'foto');
  anotar();
}
async function mostrar() {
  const t = ++turno, vivo = () => t === turno;
  descarga?.abort(); descarga = null; delete aviso.dataset.avance;
  vista.querySelectorAll('[data-loading]').forEach(n => n.remove());
  if (modoPedido && !puede(modoPedido)) modoPedido = null;
  vista.style.visibility = visor && visor.color !== color && !visor.tresD ? 'hidden' : '';
  const tres = modoPedido === '3D', gira = modoPedido === 'giro';
  const fuente = tres ? datos.modelo3d : gira ? giroActual() : datos.colores[color]?.foto;
  if (!fuente) return verTarjeta();
  if (visor?.fuente === fuente) {
    visor.variante?.();
    informar(fuente);
    return;
  }
  escena.setAttribute('aria-busy','true');
  let nuevo;
  try {
    nuevo = await (tres ? ver3d : gira ? verGiro : verFoto)(fuente, vivo);
  } catch {
    if (!vivo()) return;
    modoPedido = null;
    if (tres || gira) await mostrar();
    else { color = null; marcarColor(card,null); verTarjeta(); }
    if (t + (tres || gira ? 1 : 0) === turno) anotarColor(tres || gira ? '3D no disponible' : 'Color no disponible');
    return;
  }
  if (!vivo()) return;
  visor?.alSalir?.();
  if (tres || gira || cine || visor?.tresD || visor?.esGiro) { zoom=1; px=py=0; }
  cine=false;
  card.classList.add('cfg-activa');
  escena.dataset.modo=tres?'3D':gira?'giro':'foto'; if (!gira) delete escena.dataset.cuadro;
  nuevo.fuente=fuente;
  visor=nuevo;
  // Moving a connected custom element would destroy its WebGL context.
  for (const n of [...vista.children]) if (n !== nuevo.nodo) n.remove();
  if (!nuevo.nodo.isConnected) vista.append(nuevo.nodo);
  nuevo.nodo.style.opacity='';
  if (!quieto.matches) nuevo.nodo.animate([{opacity:.65},{opacity:1}],{duration:150});
  visor.escalar?.();
  pintarTransformacion();
  if (nuevo.foto) nuevo.nodo.encajar(enVisor(nuevo.foto, nuevo.nodo));
  informar(fuente);
}
function verTarjeta() {
  visor?.alSalir?.();
  visor=null;
  vista.replaceChildren();
  cine=true; delete escena.dataset.cuadro;
  card.classList.remove('cfg-activa');
  escena.dataset.modo='foto';
  zoom=1; px=py=0;
  pintarTransformacion();
  informar(null);
}

/* ---------- Tarjeta activa ---------- */
function marcarColor(a, c, enfocar) {
  if (c) a.dataset.color = c; else delete a.dataset.color;
  botones(a).forEach((b, i) => {
    const si = b.dataset.color === c;
    b.setAttribute('aria-checked', String(si)); b.tabIndex = si || (!c && b === a.querySelector(".cfg-colores button:not(:disabled)")) ? 0 : -1;
    if (si && enfocar) b.focus();
  });
}
/* Tocar otra vez el color elegido devuelve la foto original. */
function elegir(c, enfocar) { if (!datos || (c && !conFoto(c))) return; color = c; if (!c) modoPedido = null; marcarColor(card, c, enfocar); mostrar(); }
/* Suelta memoria de video, cuadros y descargas en curso antes de cambiar de tarjeta. */
function soltarTarjeta() {
  if (!card) return;
  datos=null; camara=null;
  turno++; descarga?.abort(); descarga = null; delete aviso.dataset.avance; vista.style.visibility = ''; dedos.clear(); zoom = 1; px = py = angulo = 0; pintarTransformacion(); visor = null; vista.replaceChildren(); card.classList.remove('cfg-activa'); raiz.remove(); card = barra = modos = reset = null;
}
async function activar(tarjeta, pedido, modo = null) {
  if (tarjeta === card && pedido === undefined) return;
  soltarTarjeta();
  card = tarjeta; color = null; modoPedido = null; cine = true; aviso.hidden = true;
  barra = card.querySelector('.cfg-grid'); modos = barra.querySelector('.cfg-modos'); reset = barra.querySelector('.cfg-reiniciar'); escena.dataset.modo = '';
  escena.setAttribute('aria-label', `${card.dataset.model}, fotografía`);
  const marca = card.dataset.model.replace(/\s*-\s*/, '-'), corte = Math.ceil(marca.length / 2);
  $('.cfg-marca').replaceChildren(el('b', { textContent: marca.slice(0, corte) }), marca.slice(corte));
  $('.cfg-marca').style.setProperty('--letras', marca.length);
  if (raiz.parentNode !== card) barra.before(raiz);
  const t = ++turno, v = (await cargarManifiesto())[tarjeta.id];
  if (t !== turno) return;
  datos = {
    colores: {}, ...v,
    nombres: Object.fromEntries(botones(card).map(b => [b.dataset.color, b.getAttribute('aria-label')])),
  };
  if (datos.referencia && !datos.colores[datos.referencia]) datos.referencia = null;
  for (const b of botones(card)) {
    b.disabled = !conFoto(b.dataset.color);
    b.title = b.getAttribute('aria-label') + (b.disabled ? ' · no disponible' : '');
  }
  const c = pedido ?? card.dataset.color;
  color = conFoto(c) ? c : null;
  modoPedido = modo && (!c || color) && puede(modo) ? modo : null;
  marcarColor(card, color);
  pintarModos(modoPedido || 'foto');
  mostrar();

}
/* Mientras el catálogo se mueve no se carga nada; al detenerse, la tarjeta visible toma el visor. */
let reposo = 0, tocado = false, pendiente = false; /* pendiente: una dirección con color o modo aún por abrir */
const seguir = (ms = 140) => { clearTimeout(reposo); reposo = setTimeout(() => {
  if (!tocado && performance.now() < 5000) colocar(); /* recién abierta, manda la dirección */
  if (pendiente) return;
  const a = window.mvNav.cards()[window.mvNav.current()]; if (a) activar(a); else soltarTarjeta(); }, ms); };

/* ---------- Gestos ----------
   En teléfonos en vertical el lienzo está girado 90°, igual que el catálogo: el eje horizontal del lienzo es el vertical de la pantalla. */
const escala = () => document.documentElement.classList.contains('mv-escala') ? +document.documentElement.style.getPropertyValue('--mv-k') || 1 : 1;
const ejes = (dx, dy) => girado.matches ? [dy, -dx] : [dx / escala(), dy / escala()];
const dedos = new Map(); let separacion = 0, medio = null;
escena.addEventListener('pointerdown', e => {
  if (e.button || visor?.tresD || (cine && zoom === 1)) return;
  escena.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); separacion = 0;
});
escena.addEventListener('pointermove', e => {
  const antes = dedos.get(e.pointerId); if (!antes) return;
  dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 2) {
    const [a, b] = [...dedos.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (separacion) { const [mx, my] = ejes(m[0] - medio[0], m[1] - medio[1]); px += mx; py += my; acercar(d / separacion, enEscena(...m)); }
    separacion = d; medio = m; return;
  }
  const [dx, dy] = ejes(e.clientX - antes[0], e.clientY - antes[1]);
  if (zoom > 1) { px += dx; py += dy; pintarTransformacion(); }
  else visor?.girar?.(-dx / escena.clientWidth * 360);
});
const soltar = e => { if (dedos.delete(e.pointerId)) { separacion = 0; if (zoom > 1) visor?.nitidez?.(); } };
escena.addEventListener('pointerup', soltar);
escena.addEventListener('pointercancel', soltar);
escena.addEventListener('dblclick', e => { if (!visor?.tresD) acercar(zoom > 1 ? 0 : 2, enEscena(e.clientX, e.clientY)); });
/* La rueda pasa de modelo, como en todo el catálogo; pellizcar en el panel táctil (Ctrl + rueda) acerca. */
escena.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); acercar(Math.exp(-e.deltaY / 120), enEscena(e.clientX, e.clientY)); }, { passive: false });
/* En 360°, 3D o con acercamiento, el dedo es del visor y no cambia de modelo. En la foto sí cambia de modelo. */
const mio = () => !cine && escena.dataset.modo !== 'foto' || zoom > 1;
for (const tipo of ['touchstart', 'touchmove', 'touchend']) escena.addEventListener(tipo, e => { if (mio()) e.stopPropagation(); }, { passive: true });

/* Un solo oyente para los controles de todas las tarjetas. Si se tocan antes de cargar, se aplican al abrir. */
catalogo.addEventListener('click', e => {
  const b = e.target.closest('.cfg-grid button'), a = b?.closest('article'); if (!b) return;
  const { color: c, modo: m, z } = b.dataset;
  if (a !== card || !datos) return void (c ? activar(a, c) : m && activar(a, null, m));
  if (c) elegir(color === c && !modoPedido ? null : c);
  else if (m) elegirModo(m);
  else if (+z) acercar(+z); else reiniciar();
});

/* ---------- Dirección ----------
   Mantiene color y modo en la dirección: recargar o compartirla abre la misma vista en la misma tarjeta. */
function anotar() {
  const extra = [color, cine ? null : modoPedido].filter(Boolean), h = '#' + (extra.length ? [card.id, 'detalle', ...extra].join('/') : card.id);
  if (extra.length ? location.hash !== h : location.hash.includes('/')) history.replaceState(history.state, '', h);
}
function desdeDireccion() {
  const [id, detalle, ...resto] = decodeURIComponent(location.hash.slice(1)).split('/'), a = detalle === 'detalle' && document.getElementById(id);
  if (!a?.matches?.('#catalog > article')) return false;
  const modo = resto.find(x => x === '3D' || interno && x === 'giro') || null, c = resto.find(x => !(x in MODOS)) ?? null;
  pendiente = true; window.mvShowProduct(a);
  /* mvShowProduct mueve el catálogo y escribe la dirección en el siguiente cuadro; se activa después. */
  requestAnimationFrame(() => requestAnimationFrame(() => { pendiente = false; colocar(); clearTimeout(reposo); activar(a, c, modo); }));
  return true;
}
addEventListener('popstate', () => { if (!desdeDireccion()) seguir(0); });

/* El contorno de foco es solo para quien usa teclado. */
addEventListener('pointerdown', () => raiz.classList.remove('cfg-teclado'), true);
addEventListener('keydown', () => raiz.classList.add('cfg-teclado'), true);
const PASO = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
catalogo.addEventListener('keydown', e => {
  const paso = PASO[e.key], enColor = e.target.closest('.cfg-colores button'), enModo = e.target.closest('.cfg-modos button');
  const usar = () => { e.preventDefault(); e.stopPropagation(); }; /* esa tecla no debe mover también el catálogo */
  if (enModo && paso) {
    usar(); const l = [...modos.querySelectorAll('button:enabled')], b = l[(l.indexOf(enModo)+paso+l.length)%l.length]; b.focus(); elegirModo(b.dataset.modo);
  } else if (enColor && paso) {
    usar(); const l = [...enColor.parentNode.querySelectorAll('button:enabled')]; elegir(l[(l.indexOf(enColor) + paso + l.length) % l.length].dataset.color, true);
  } else if (e.target === escena && datos) {
    if (paso && zoom > 1) { usar(); if (/Left|Right/.test(e.key)) px -= paso * 60; else py -= paso * 60; pintarTransformacion(); }
    else if (paso && visor?.girar && /Left|Right/.test(e.key)) { usar(); visor.girar(paso * visor.paso); }
    else if ('+=-0'.includes(e.key)) { usar(); if (e.key === '0') reiniciar(); else acercar(e.key === '-' ? 1 / 1.5 : 1.5); }
  }
});
new ResizeObserver(() => { if (card) { visor?.escalar?.(); pintarTransformacion(); } }).observe(escena);

rollo.addEventListener('scroll', () => seguir(), { passive: true });
/* Filtrar u ordenar vuelve a colocar las tarjetas: el visor 3D pierde su contexto y se rehace. */
new MutationObserver(() => { if (visor?.tresD && !visor.nodo.gl && 'gl' in visor.nodo) { visor = null; vista.replaceChildren(); mostrar(); } seguir(60); }).observe(catalogo, { childList: true });
/* Dirección directa (#gt12): se coloca la tarjeta aquí, sin depender de que el navegador salte a tiempo. */
const colocar = () => { const a = document.getElementById(decodeURIComponent(location.hash.slice(1)).split('/')[0]), l = window.mvNav.cards(), i = l.indexOf(a); if (i >= 0 && window.mvNav.current() !== i) window.mvNav.goTo(i, false); };
for (const t of ['pointerdown', 'wheel', 'keydown', 'touchstart']) addEventListener(t, () => { tocado = true; }, { once: true, passive: true, capture: true });
cargarManifiesto().catch(() => {});
if (!desdeDireccion()) { colocar(); seguir(0); }
if (document.readyState !== 'complete') addEventListener('load', () => seguir(0), { once: true });
})();
