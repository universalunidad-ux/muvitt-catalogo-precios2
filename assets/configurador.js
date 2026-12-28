/* Configurador MUVITT: un solo visor para todos los modelos.
   Nombre, precio, especificaciones, colores y existencia se leen de la tarjeta del catálogo.
   Las imágenes salen de configurador.json, que mantiene fuente/ingesta.py. Sin manifiesto se usa la foto de la tarjeta. */
(() => {
'use strict';
const base = new URL('.', document.currentScript.src);
const sitio = new URL('..', base);
const params = new URLSearchParams(location.search);
/* Las simulaciones viven fuera del sitio y solo se ven en local con ?lab=1. */
const lab =
  (location.hostname === 'universalunidad-ux.github.io' &&
   location.pathname.startsWith('/muvitt-catalogo-precios2/')) ||
  (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) &&
   params.has('lab'));
const GIROS = [12, 24, 36], ZOOM_MAX = 4;
const MODOS = { foto: ['Foto', 'Fotografía'], giro: ['360°', 'Giro de 360 grados'], '3D': ['3D', 'Modelo 3D interactivo'] };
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
    const extra = await leer(new URL('assets/experimental/simulaciones.json', sitio));
    for (const [id, v] of Object.entries(extra.vehiculos)) {
      const destino = m.vehiculos[id];
      /* Lo auténtico siempre gana a lo experimental. */
      for (const [c, d] of Object.entries(v.colores)) destino.colores[c] = { ...d, ...destino.colores[c] };
      destino.modelo3d ??= v.modelo3d;
    }
  } catch { /* sin simulaciones */ }
  return m.vehiculos;
})();

/* ---------- Interfaz ---------- */
const dlg = el('dialog', { id: 'cfg' });
dlg.setAttribute('aria-labelledby', 'cfg-nombre');
dlg.innerHTML = `<div class="cfg-lienzo">
<div class="cfg-info"><h2 id="cfg-nombre"></h2><p class="cfg-precio" aria-live="polite"></p><div class="cfg-versiones" role="group" aria-label="Versión"></div><dl class="cfg-specs"></dl></div>
<div class="cfg-escena" tabindex="0" role="group"><div class="cfg-marca" aria-hidden="true"></div><div class="cfg-vista"></div><span class="cfg-aviso" hidden></span></div>
<div class="cfg-pie"><div class="cfg-colores" role="radiogroup" aria-label="Color"></div><p class="cfg-nota" aria-live="polite"></p></div>
<div class="cfg-zoom" role="group" aria-label="Acercamiento"><button type="button" data-z="1.5" aria-label="Acercar">+</button><button type="button" data-z="0.6667" aria-label="Alejar">−</button><button type="button" data-z="0" class="cfg-reiniciar">Reiniciar</button></div>
<div class="cfg-modos" role="radiogroup" aria-label="Tipo de vista" hidden></div>
<button type="button" class="cfg-volver"><span aria-hidden="true">‹</span> Volver al catálogo</button>
<button type="button" class="cfg-cerrar" aria-label="Cerrar">×</button></div>`;
document.body.append(dlg);
const $ = c => dlg.querySelector(c);
const escena = $('.cfg-escena'), vista = $('.cfg-vista'), nota = $('.cfg-nota'), aviso = $('.cfg-aviso');

let card, datos, color, turno = 0, visor = null, abridor = null;
let zoom = 1, px = 0, py = 0, angulo = 0;
let modoPedido = null; /* modo elegido por la persona; null = el mejor modo aprobado */

function pintarTransformacion() {
  const limX = escena.clientWidth * (zoom - 1) / 2, limY = escena.clientHeight * (zoom - 1) / 2;
  px = limitar(px, -limX, limX); py = limitar(py, -limY, limY);
  vista.style.transform = `translate(${px}px,${py}px) scale(${zoom})`;
  escena.classList.toggle('cfg-cerca', zoom > 1);
}
function acercar(f) { if (visor?.tresD) return f ? visor.acercar(f) : visor.reiniciar(); zoom = f ? limitar(zoom * f, 1, ZOOM_MAX) : 1; if (zoom < 1.02) zoom = 1; if (zoom === 1) px = py = 0; pintarTransformacion(); visor?.nitidez?.(); }
function reiniciar() { angulo = 0; if (!visor?.tresD) acercar(0); visor?.reiniciar?.(); }

/* ---------- Encuadre ----------
   `caja` es el rectángulo del vehículo dentro del archivo: iguala el tamaño aparente entre fotos con distinto margen. */
function encuadrar(nodo, [w, h], caja = [0, 0, w, h]) {
  const [x, y, cw, ch] = caja, W = escena.clientWidth, H = escena.clientHeight;
  const k = Math.min(W * .86 / cw, H * .86 / ch, 1.35);
  Object.assign(nodo.style, { width: w * k + 'px', height: h * k + 'px', left: W / 2 - (x + cw / 2) * k + 'px', top: H / 2 - (y + ch / 2) * k + 'px' });
  return w * k;
}
const ruta = src => new URL(src, sitio).href;

/* ---------- Modo A: fotografía ---------- */
async function verFoto(foto, vivo) {
  const img = el('img', { className: 'cfg-capa', alt: '', draggable: false, decoding: 'async' });
  const escalar = () => { if (foto.ilustrativa) return; const ancho = encuadrar(img, foto.tam, foto.caja); img.sizes = Math.ceil(ancho * zoom) + 'px'; };
  if (foto.ilustrativa) img.classList.add('cfg-completa'); else escalar();
  if (foto.anchos) img.srcset = foto.anchos.map(([s, w]) => `${ruta(s)} ${w}w`).join(',');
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
  [lienzo.width, lienzo.height] = g.tam;
  const pedir = async i => {
    const im = new Image(); im.src = ruta(g.patron.replace('{n}', String(i + 1).padStart(2, '0')).replace('{ancho}', ancho));
    await im.decode(); cuadros[i] = im;
  };
  const indice = () => A ? A.reduce((m, a, i) => Math.abs(a - angulo) < Math.abs(A[m] - angulo) ? i : m, 0) : ((Math.round(angulo / 360 * n) % n) + n) % n;
  if (A) angulo = limitar(angulo, A[0], A[n - 1]);
  const pintar = () => {
    const i = indice(); let c;
    for (let d = 0; d < n && !c; d++) c = A ? cuadros[i + d] || cuadros[i - d] : cuadros[(i + d) % n] || cuadros[(i - d + n) % n];
    if (c) { ctx.clearRect(0, 0, lienzo.width, lienzo.height); ctx.drawImage(c, 0, 0, lienzo.width, lienzo.height); }
    escena.dataset.cuadro = i + 1;
  };
  await pedir(indice());
  if (!vivo()) return null;
  pintar();
  /* Carga progresiva: primero vistas repartidas, después las intermedias. */
  (async () => {
    const orden = [...Array(n).keys()].sort((a, b) => (a % 4 ? a % 2 ? 2 : 1 : 0) - (b % 4 ? b % 2 ? 2 : 1 : 0) || a - b);
    for (let i = 0; i < n && vivo(); i += 3) { await Promise.allSettled(orden.slice(i, i + 3).filter(k => !cuadros[k]).map(pedir)); if (vivo()) pintar(); }
  })();
  return { nodo: lienzo, escalar: () => encuadrar(lienzo, g.tam, g.caja), girar: grados => { angulo += grados; if (A) angulo = limitar(angulo, A[0], A[n - 1]); pintar(); }, paso: A ? (A[n - 1] - A[0]) / (n - 1) : 360 / n, reiniciar: pintar };
}

/* ---------- Modo C: GLB con <model-viewer> ----------
   Requiere assets/vendor/model-viewer.min.js. Solo se descarga si un modelo 3D está aprobado. */
async function ver3d(m, vivo) {
  const propio = lab && m.visor, etiqueta = propio ? 'muvitt-visor3d' : 'model-viewer';
  if (!customElements.get(etiqueta)) await import(propio ? new URL(m.visor, sitio) : new URL('vendor/model-viewer.min.js', base));
  if (!vivo()) return null;
  const v = document.createElement(etiqueta);
  v.className = 'cfg-capa cfg-completa';
  if (propio) v.giradoPor = () => girado.matches;
  else for (const [k, x] of Object.entries({ 'camera-controls': '', 'touch-action': 'none', 'interaction-prompt': 'none', 'environment-image': 'neutral', 'shadow-intensity': '1' })) v.setAttribute(k, x);
  await new Promise((ok, mal) => {
    v.addEventListener('load', ok, { once: true }); v.addEventListener('error', mal, { once: true });
    v.src = ruta(m.src); v.style.opacity = 0; vista.append(v);
  }).catch(e => { v.remove(); throw e; });
  if (!vivo()) { v.remove(); return null; }
  const variante = () => { if (m.variantes?.[color]) v.variantName = m.variantes[color]; };
  variante();
  if (propio) v.angulo = angulo;
  return { nodo: v, tresD: true, variante, paso: 15,
    acercar: f => propio ? v.acercar(f) : v.zoom?.(f > 1 ? 2 : -2),
    girar: propio ? g => v.girar(g) : null,
    alSalir: () => { if (propio) angulo = v.angulo; },
    reiniciar: () => { v.cameraOrbit = 'auto auto auto'; v.fieldOfView = 'auto'; } };
}

/* ---------- Elección del modo ---------- */
const valida = x => x && (x.aprobada || lab);
/* Vuelta completa de 12, 24 o 36 cuadros, o serie parcial con sus ángulos. */
const girable = g => valida(g) && (g.angulos ? g.angulos.length === g.cuadros && g.cuadros > 1 : GIROS.includes(g.cuadros));
function disponibles() {
  const c = datos.colores[color], m = datos.modelo3d, lista = [];
  /* Una misma geometría sirve para todos los colores que declara en `variantes`. */
  if (valida(m) && (!color || (m.variantes && color in m.variantes))) lista.push([ver3d, m, '3D']);
  if (girable(c?.giro)) lista.push([verGiro, c.giro, 'giro']);
  if (valida(c?.foto)) lista.push([verFoto, c.foto, 'foto']);
  const r = datos.colores[datos.referencia]?.foto || datos.foto;
  if (valida(r)) lista.push([verFoto, r, 'foto']);
  lista.push([verFoto, datos.respaldo, 'foto']);
  return lista;
}
/* Automático: el mejor modo auténtico. Lo experimental solo aparece si la persona lo elige. */
const opciones = () => {
  const l = disponibles(), auto = l.filter(x => !x[1].experimental);
  return modoPedido ? [...l.filter(x => x[2] === modoPedido), ...auto.filter(x => x[2] !== modoPedido)] : auto;
};
function pintarModos(actual) {
  const l = disponibles(), hay = ['foto', 'giro', '3D'].filter(m => l.some(x => x[2] === m)), caja = $('.cfg-modos'), enfocado = caja.contains(document.activeElement);
  caja.hidden = hay.length < 2; $('.cfg-lienzo').classList.toggle('cfg-con-modos', hay.length > 1);
  caja.replaceChildren(...hay.map(m => {
    const f = l.find(x => x[2] === m)[1], b = el('button', { type: 'button', textContent: m === 'giro' && f.angulos ? 'Giro' : MODOS[m][0] });
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(m === actual)); b.tabIndex = m === actual ? 0 : -1; b.dataset.modo = m;
    b.setAttribute('aria-label', (m === 'giro' && f.angulos ? 'Varios ángulos' : MODOS[m][1]) + (f.experimental ? ', experimental' : '')); b.title = b.getAttribute('aria-label');
    if (f.experimental) b.classList.add('cfg-exp');
    b.onclick = () => elegirModo(m);
    return b;
  }));
  if (enfocado) caja.querySelector('[aria-checked=true]')?.focus();
}
function elegirModo(m) { if (escena.dataset.modo === m) return; visor?.alSalir?.(); modoPedido = m; mostrar(); }
const nombreColor = c => datos.nombres[c];
function textoNota(fuente) {
  if (fuente.ilustrativa) return 'Imagen ilustrativa';
  if (fuente.experimental) return `${color ? nombreColor(color) + ': v' : 'V'}ista generada desde una sola foto; el lado oculto es inferido`;
  if (fuente.simulacion) return `${nombreColor(color)}: simulación de color, no es fotografía`;
  if (fuente === datos.modelo3d) return color ? nombreColor(color) : 'Modelo 3D';
  const propia = Object.keys(datos.colores).find(c => datos.colores[c].foto === fuente || datos.colores[c].giro === fuente);
  if (!color) return 'Fotografía de referencia';
  if (!propia) return `${nombreColor(color)}. La fotografía es de referencia`;
  return propia === color ? nombreColor(color) : `Aún no hay fotografía en ${nombreColor(color).toLowerCase()}. Se muestra en ${nombreColor(propia).toLowerCase()}`;
}
async function mostrar() {
  const t = ++turno, vivo = () => t === turno && dlg.open;
  if (visor?.tresD && opciones()[0][1] === visor.fuente) { visor.variante(); nota.textContent = textoNota(visor.fuente); return; }
  visor?.alSalir?.();
  escena.setAttribute('aria-busy', 'true');
  let nuevo, fuente, modo;
  for (const [ver, f, m] of opciones()) {
    if (visor?.fuente === f) { nuevo = visor; fuente = f; modo = m; break; }
    try { nuevo = await ver(f, vivo); fuente = f; modo = m; break; } catch { if (!vivo()) return; }
  }
  if (!vivo()) return;
  escena.removeAttribute('aria-busy');
  escena.dataset.modo = modo || '';
  nota.textContent = fuente ? textoNota(fuente) : 'Imagen no disponible';
  nota.classList.toggle('cfg-simulada', !!(fuente?.simulacion || fuente?.experimental));
  aviso.hidden = modo === 'foto' || !modo;
  aviso.textContent = (fuente?.experimental ? 'Experimental · ' : modo === '3D' ? '3D · ' : '') + 'Arrastra para girar';
  pintarModos(modo); anotar();
  escena.setAttribute('aria-label', `${card.dataset.model}, ${nota.textContent}.${modo !== 'foto' ? ' Flechas izquierda y derecha para girar.' : ''} Teclas más y menos para acercar.`);
  $('.cfg-zoom').hidden = !modo;
  if (!nuevo || nuevo === visor) return;
  nuevo.fuente = fuente;
  if (nuevo.tresD) { zoom = 1; px = py = 0; pintarTransformacion(); }
  const viejos = [...vista.children].filter(x => x !== nuevo.nodo);
  visor = nuevo; visor.escalar?.();
  if (!nuevo.nodo.isConnected) vista.append(nuevo.nodo);
  const ms = quieto.matches ? 0 : 320;
  nuevo.nodo.style.opacity = '';
  nuevo.nodo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: 'ease-out' });
  viejos.forEach(v => { v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'forwards' }).finished.then(() => v.remove(), () => v.remove()); });
}

/* ---------- Datos de la tarjeta ---------- */
function leerTarjeta() {
  $('#cfg-nombre').textContent = card.dataset.model;
  const agotada = 'agotada' in card.dataset, precio = card.querySelector('.mv-public-price');
  $('.cfg-precio').textContent = agotada ? 'Agotada' : precio?.textContent.trim().replace(/\s*MXN$/, ' MXN') || '';
  $('.cfg-precio').classList.toggle('cfg-agotada', agotada);
  $('.cfg-specs').replaceChildren(...[...card.querySelectorAll('.spec')].map(s => s.cloneNode(true)));
  /* Versiones de la tarjeta (GT70: grafeno o litio): el control original sigue siendo la autoridad. */
  $('.cfg-versiones').replaceChildren(...[...card.querySelectorAll('[role=radiogroup] [role=radio]')].map(r => {
    const b = el('button', { type: 'button', textContent: r.textContent });
    b.setAttribute('aria-pressed', r.getAttribute('aria-checked'));
    b.onclick = () => { const i = [...b.parentNode.children].indexOf(b); r.click(); leerTarjeta(); $('.cfg-versiones').children[i].focus(); };
    return b;
  }));
}
function elegir(c, enfocar) {
  color = c;
  dlg.querySelectorAll('.cfg-colores button').forEach((b, i) => {
    const si = b.dataset.color === c;
    b.setAttribute('aria-checked', String(si)); b.tabIndex = si || (!c && !i) ? 0 : -1;
    if (si && enfocar) b.focus();
  });
  mostrar();
}
async function abrir(tarjeta, pedido, modo = null) {
  abridor = document.activeElement;
  card = tarjeta; color = null; modoPedido = modo;
  entrar();
  leerTarjeta();
  const marca = card.dataset.model.replace(/\s*-\s*/, '-'), corte = Math.ceil(marca.length / 2);
  $('.cfg-marca').replaceChildren(el('b', { textContent: marca.slice(0, corte) }), marca.slice(corte));
  $('.cfg-marca').style.setProperty('--letras', marca.length);
  const muestras = [...card.querySelectorAll('.color-option')];
  $('.cfg-colores').replaceChildren(...muestras.map(m => {
    const nombre = m.getAttribute('aria-label'), b = el('button', { type: 'button', title: nombre });
    b.dataset.color = slug(nombre); b.setAttribute('role', 'radio'); b.setAttribute('aria-label', nombre);
    b.style.setProperty('--muestra', m.style.getPropertyValue('--swatch'));
    b.onclick = () => elegir(b.dataset.color);
    return b;
  }));
  vista.replaceChildren(); visor = null; $('.cfg-modos').hidden = true; nota.textContent = ''; aviso.hidden = true; zoom = 1; px = py = angulo = 0; pintarTransformacion();
  const t = ++turno;
  dlg.showModal();
  escena.focus({ preventScroll: true });
  const v = (await cargarManifiesto())[card.id];
  if (t !== turno || !dlg.open) return;
  const foto = card.querySelector('img.photo');
  datos = {
    colores: {}, ...v,
    nombres: Object.fromEntries(muestras.map(m => [slug(m.getAttribute('aria-label')), m.getAttribute('aria-label')])),
    respaldo: { src: foto.getAttribute('src'), ilustrativa: true, aprobada: true, anchos: (foto.getAttribute('srcset') || '').split(',').map(x => x.trim().split(' ')).filter(x => x[1]).map(([s, w]) => [s, parseInt(w)]) }
  };
  if (!datos.respaldo.anchos.length) datos.respaldo.anchos = null;
  elegir(pedido in datos.nombres ? pedido : datos.referencia || null);
}

/* ---------- Gestos ----------
   En teléfonos en vertical el lienzo está girado 90°, igual que el catálogo: el eje horizontal del lienzo es el vertical de la pantalla. */
const ejes = (dx, dy) => girado.matches ? [dy, -dx] : [dx, dy];
const dedos = new Map(); let separacion = 0;
escena.addEventListener('pointerdown', e => {
  if (e.button || visor?.tresD) return;
  escena.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); separacion = 0;
});
escena.addEventListener('pointermove', e => {
  const antes = dedos.get(e.pointerId); if (!antes) return;
  dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 2) {
    const [a, b] = [...dedos.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (separacion) { zoom = limitar(zoom * d / separacion, 1, ZOOM_MAX); pintarTransformacion(); }
    separacion = d; return;
  }
  const [dx, dy] = ejes(e.clientX - antes[0], e.clientY - antes[1]);
  if (zoom > 1) { px += dx; py += dy; pintarTransformacion(); }
  else visor?.girar?.(-dx / escena.clientWidth * 360);
});
const soltar = e => { if (dedos.delete(e.pointerId)) { separacion = 0; if (zoom > 1) visor?.nitidez?.(); } };
escena.addEventListener('pointerup', soltar);
escena.addEventListener('pointercancel', soltar);
escena.addEventListener('dblclick', () => { if (!visor?.tresD) acercar(zoom > 1 ? 0 : 2); });
escena.addEventListener('wheel', e => { if (visor?.tresD) return; e.preventDefault(); acercar(Math.exp(-e.deltaY / 400)); }, { passive: false });

$('.cfg-zoom').addEventListener('click', e => { const z = e.target.dataset.z; if (z === undefined) return; if (+z) acercar(+z); else reiniciar(); });
$('.cfg-cerrar').addEventListener('click', salir);
$('.cfg-volver').addEventListener('click', salir);
/* Escape, igual que los botones; nunca a mitad de un arrastre o pellizco. */
dlg.addEventListener('cancel', e => { e.preventDefault(); if (!dedos.size) salir(); });
dlg.addEventListener('close', () => {
  if (dlg.open) return; /* ya se abrió otro modelo */
  turno++; visor = null; vista.replaceChildren(); dedos.clear();
  regresarATarjeta();
  enfocarOrigen();
});
function enfocarOrigen() { if (!dlg.open) abridor?.focus?.({ preventScroll: true }); }

/* ---------- Historial ----------
   Abrir agrega una entrada: «Atrás» del navegador cierra el visor y deja el catálogo donde estaba. */
const hash = () => '#' + [card.id, 'detalle', color, modoPedido].filter(Boolean).join('/');
let volviendo = false, porEntrar = false;
function entrar() {
  if (volviendo) { porEntrar = true; return; } /* el «atrás» anterior aún no termina */
  if (history.state?.cfg) history.replaceState({ cfg: card.id }, '', hash());
  else { history.replaceState(history.state, '', '#' + card.id); history.pushState({ cfg: card.id }, '', hash()); }
}
/* Mantiene color y modo en la dirección: recargar o compartirla abre la misma vista. */
function anotar() { if (history.state?.cfg && !volviendo) history.replaceState({ cfg: card.id }, '', hash()); }
function salir() {
  if (!dlg.open) return;
  dlg.close();
  if (history.state?.cfg && !volviendo) { volviendo = true; history.back(); }
}
addEventListener('popstate', e => {
  setTimeout(enfocarOrigen, 60); /* el navegador suelta el foco al cambiar de dirección */
  if (volviendo) { volviendo = false; if (porEntrar) { porEntrar = false; if (dlg.open) entrar(); } return; }
  if (e.state?.cfg) desdeDireccion(); else if (dlg.open) dlg.close();
});
function desdeDireccion() {
  const [id, detalle, ...resto] = decodeURIComponent(location.hash.slice(1)).split('/'), a = detalle === 'detalle' && document.getElementById(id);
  if (!a?.matches?.('#catalog > article')) return;
  const modo = resto.find(x => x in MODOS) || null, c = resto.find(x => !(x in MODOS));
  const lista = window.mvNav.cards();
  if (history.state?.cfg && lista.includes(a)) { window.mvNav.goTo(lista.indexOf(a), false); return void abrir(a, c, modo); } /* recarga o «Adelante» */
  history.replaceState(null, '', '#' + id);
  window.mvShowProduct(a);
  /* mvShowProduct escribe la dirección en el siguiente cuadro; se abre después. */
  requestAnimationFrame(() => requestAnimationFrame(() => abrir(a, c, modo)));
}
/* El catálogo vuelve al mismo vehículo, con el color que se dejó elegido. */
function regresarATarjeta() {
  const lista = window.mvNav?.cards() || [], i = lista.indexOf(card);
  if (i >= 0 && window.mvNav.current() !== i) window.mvNav.goTo(i, false);
  if (color && (color !== datos?.referencia || card.dataset.color)) colorear(card, color);
}

dlg.addEventListener('pointerdown', () => dlg.classList.remove('cfg-teclado'), true);
dlg.addEventListener('keydown', e => {
  dlg.classList.add('cfg-teclado');
  e.stopPropagation(); /* las flechas del catálogo no deben moverlo por detrás */
  const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const enColor = e.target.closest('.cfg-colores button');
  const enModo = e.target.closest('.cfg-modos button');
  if (enModo && paso) {
    e.preventDefault();
    const l = [...enModo.parentNode.children]; elegirModo(l[(l.indexOf(enModo) + paso + l.length) % l.length].dataset.modo);
  } else if (enColor && paso) {
    e.preventDefault();
    const lista = [...enColor.parentNode.children];
    elegir(lista[(lista.indexOf(enColor) + paso + lista.length) % lista.length].dataset.color, true);
  } else if (e.target === escena) {
    if (paso && zoom > 1) { e.preventDefault(); if (/Left|Right/.test(e.key)) px -= paso * 60; else py -= paso * 60; pintarTransformacion(); }
    else if (paso && visor?.girar && /Left|Right/.test(e.key)) { e.preventDefault(); visor.girar(paso * visor.paso); }
    else if ('+=-0'.includes(e.key)) { e.preventDefault(); if (e.key === '0') reiniciar(); else acercar(e.key === '-' ? 1 / 1.5 : 1.5); }
  }
});
new ResizeObserver(() => { if (dlg.open) { visor?.escalar?.(); pintarTransformacion(); } }).observe(escena);

/* ---------- Color en la tarjeta ----------
   Cambia la imagen en su sitio si ese color tiene fotografía; si no, lo dice y deja la imagen como estaba. */
async function colorear(a, c) {
  const muestras = [...a.querySelectorAll('.color-option')], m = muestras.find(x => slug(x.getAttribute('aria-label')) === c), nombre = m?.getAttribute('aria-label'), aviso = a.querySelector('.cfg-tono');
  if (!m) return;
  a.dataset.color = c;
  muestras.forEach(x => x.setAttribute('aria-pressed', String(x === m)));
  const vigente = () => a.dataset.color === c, f = (await cargarManifiesto())[a.id]?.colores[c]?.foto;
  if (!vigente()) return;
  const vieja = [...a.querySelectorAll('.cfg-variante')].at(-1), quitar = v => v?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: quieto.matches ? 0 : 260, fill: 'forwards' }).finished.then(() => v.remove(), () => v.remove());
  const faltante = () => { a.querySelectorAll('.cfg-variante').forEach(quitar); aviso.textContent = `${nombre}: aún sin fotografía`; };
  if (!valida(f)) return faltante();
  if (vieja?.dataset.src !== f.src) {
    const img = el('img', { alt: `${a.dataset.model} en ${nombre.toLowerCase()}`, decoding: 'async', draggable: false }), capa = el('div', { className: 'cfg-variante' }, img);
    capa.dataset.src = f.src; img.src = ruta(f.src);
    try { await img.decode(); } catch { if (vigente()) faltante(); return; }
    if (!vigente()) return;
    (vieja?.isConnected ? vieja : a.querySelector('.photo')).after(capa); acomodar(a);
    capa.animate([{ opacity: 0 }, { opacity: 1 }], { duration: quieto.matches ? 0 : 260, easing: 'ease-out' }).finished.catch(() => {}).then(() => { if (vigente()) a.querySelectorAll('.cfg-variante').forEach(v => v !== capa && v.remove()); });
  }
  aviso.textContent = f.simulacion ? `${nombre}: simulación` : nombre;
}
/* La imagen de color ocupa solo la zona de la foto: nombre, precio y especificaciones quedan a la vista. */
function acomodar(a) {
  const t = a.querySelector('.content'), x = (t.offsetLeft < a.clientWidth / 4 && t.offsetWidth < a.clientWidth * .6 ? t.offsetLeft + t.offsetWidth : 0) + 'px';
  a.querySelectorAll('.cfg-variante').forEach(v => { v.style.left = x; });
}
const alCambiar = new ResizeObserver(es => es.forEach(e => acomodar(e.target)));
function descolorear(a) {
  delete a.dataset.color; a.querySelectorAll('.cfg-variante').forEach(v => v.remove()); a.querySelector('.cfg-tono').textContent = '';
  a.querySelectorAll('.color-option').forEach(x => x.setAttribute('aria-pressed', 'false'));
}

/* ---------- Entrada desde el catálogo ---------- */
document.querySelectorAll('#catalog > article').forEach(a => {
  const b = el('button', { type: 'button', className: 'cfg-abrir', textContent: 'Ver a detalle' });
  b.setAttribute('aria-label', `Ver ${a.dataset.model} a detalle`);
  b.onclick = () => abrir(a, a.dataset.color);
  a.append(b); alCambiar.observe(a);
  const grupo = a.querySelector('.color-select'); if (!grupo) return;
  grupo.setAttribute('role', 'group'); grupo.setAttribute('aria-label', `Colores de ${a.dataset.model}`);
  const tono = el('small', { className: 'cfg-tono' }); tono.setAttribute('role', 'status'); grupo.append(tono);
  grupo.querySelectorAll('.color-option').forEach(m => {
    m.removeAttribute('aria-hidden'); m.setAttribute('aria-pressed', 'false'); m.tabIndex = 0;
    /* Tocar otra vez el color elegido devuelve la imagen original. */
    m.onclick = () => { const c = slug(m.getAttribute('aria-label')); a.dataset.color === c ? descolorear(a) : colorear(a, c); };
  });
});
desdeDireccion();
})();
