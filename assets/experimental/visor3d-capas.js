/* Visor WebGL de productos por capas: una geometría, una foto auténtica, una máscara y una tabla luz→color por región.
   Cambiar de color o de acabado solo cambia la tabla. Misma interfaz que visor3d.js (src, variantName, girar, acercar, angulo…). */
const VS = `attribute vec3 p;attribute vec4 c,w,n;attribute vec2 a,b;uniform mat4 m;varying vec2 A,B;varying vec3 C,W,N,P;
void main(){A=a;B=b;C=c.rgb;W=vec3(w.x/255.,w.y/255.,w.z);N=n.xyz;P=p;gl_Position=m*vec4(p,1.);}`;
const FS = `precision highp float;varying vec2 A,B;varying vec3 C,W,N,P;uniform sampler2D s,k,t;uniform float piso,tinte;uniform vec3 ojo;uniform float op,fina;uniform vec4 ac[4];
vec3 pintar(vec3 c,float r){float l=clamp(dot(c,vec3(.2126,.7152,.0722)),0.,1.);return texture2D(t,vec2(l*(63./64.)+.5/64.,(r-.5)/4.)).rgb;}
vec3 capa(vec2 u){vec3 c=texture2D(s,u).rgb;if(tinte>.5){vec3 q=texture2D(k,u).rgb;c=mix(c,pintar(c,1.),q.r);c=mix(c,pintar(c,2.),q.g);c=mix(c,pintar(c,3.),q.b);}return c;}
float azar(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ruido(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(azar(i),azar(i+vec3(1,0,0)),f.x),mix(azar(i+vec3(0,1,0)),azar(i+vec3(1,1,0)),f.x),f.y),mix(mix(azar(i+vec3(0,0,1)),azar(i+vec3(1,0,1)),f.x),mix(azar(i+vec3(0,1,1)),azar(i+vec3(1,1,1)),f.x),f.y),f.z);}
/* Entorno de estudio sin cortes: cielo, piso y una luz de caja, todos degradados; la aspereza los abre. */
float entorno(vec3 h,float a){float s=.35+a;return .14+.52*smoothstep(-s,s,h.y+.1)+.55*exp(-pow((h.y-.62)/(.2+.6*a),2.)-pow((h.x-.35*h.z)/(.45+.6*a),2.))*(1.-.6*a)+.12*smoothstep(.1,1.,-h.y);}
/* Grano del material en coordenadas del objeto (1 cepillado, 2 piel, 3 tela, 4 madera). Se desvanece de lejos para no parpadear. */
vec3 grano(float t,vec3 c,inout vec3 n,inout float b){float l=1./fina,q=clamp(1.6-length(ojo-P)*l*.42,.25,1.);vec3 p=P*l;
if(t<1.5){float r=ruido(vec3(p.x*6.,p.y*420.,p.z*6.))-.5;n=normalize(n+vec3(0.,r*.16*q,0.));return c*(1.+r*.22*q);}
if(t<2.5){float r=ruido(p*170.),k=ruido(p*70.);float g=smoothstep(.25,.6,abs(r-.5)*2.+.35*k);n=normalize(n+(vec3(ruido(p*170.+3.),r,ruido(p*170.+7.))-.5)*.35*q);return c*(1.-.2*q*(1.-g));}
if(t<3.5){vec3 w=abs(n);vec2 u=(w.y>max(w.x,w.z)?p.xz:w.x>w.z?p.zy:p.xy)*520.;float g=.5+.5*sin(u.x)*sin(u.y),k=ruido(p*60.);return c*(1.+q*(.24*g-.17+.1*(k-.5)));}
float a=length(p.yz*vec2(1.,.9)+.13*vec2(ruido(p*vec3(2.,6.,6.)),ruido(p*vec3(2.,6.,6.)+5.)))*46.,v=.5+.5*sin(a*2.+3.*ruido(p*vec3(3.,14.,14.))),f=ruido(p*vec3(9.,260.,260.));return c*(.74+.34*v+.16*(f-.5)*q);}
float mascara(vec2 u,float r){vec3 q=texture2D(k,u).rgb;return r>2.5?q.b:r>1.5?q.g:q.r;}
void main(){if(piso>.5){vec2 q=A*2.-1.;float a=.42*pow(max(0.,1.-dot(q,q)),1.6);gl_FragColor=vec4(vec3(.04,.06,.1)*a,a);return;}
float r=floor(W.z+.5);vec3 c=C;if(tinte>.5&&r>.5)c=pintar(c,r);
c=mix(c,capa(B),W.y);c=mix(c,capa(A),W.x);
vec4 f=r>2.5?ac[3]:r>1.5?ac[2]:r>.5?ac[1]:vec4(0.);float es=mix(mix(1.,mascara(B,r),W.y),mascara(A,r),W.x);
if(r>.5&&(f.x>0.||f.w>.5)){vec3 n=normalize(N),v=normalize(ojo-P),b=c;if(dot(n,v)<0.)n=-n;float brillo=f.x;
if(f.w>.5)b=grano(f.w,c,n,brillo);
vec3 h=reflect(-v,n);float fr=pow(1.-max(dot(n,v),0.),5.);b=mix(b,b*(1.-.6*f.z)+mix(vec3(1.),c*1.35+.12,f.z)*entorno(h,f.y),brillo*(.45+.55*fr+.5*f.z));c=mix(c,b,es);}
gl_FragColor=vec4(c*op,op);}`;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
export async function leerGLB(url, signal, traer) {
  const b = await (traer ? traer(url, signal) : fetch(url, { signal }).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); })), d = new DataView(b); if (d.getUint32(0, true) !== 0x46546C67) throw Error('no es GLB');
  const n = d.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n))), o = 28 + n, pr = g.meshes[0].primitives[0];
  const vista = i => { const w = g.bufferViews[i]; return new Uint8Array(b, o + (w.byteOffset || 0), w.byteLength); }, at = {};
  for (const [k, i] of Object.entries(pr.attributes)) at[k] = { d: vista(g.accessors[i].bufferView), n: g.accessors[i].count };
  const imagenes = await Promise.all(g.images.map(i => createImageBitmap(new Blob([vista(i.bufferView)], { type: i.mimeType }))));
  return { at, I: vista(g.accessors[pr.indices].bufferView), cuenta: g.accessors[pr.indices].count, imagenes, extras: g.asset.extras };
}
class VisorCapas extends HTMLElement {
  constructor() {
    super(); this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host{display:block;touch-action:none;cursor:grab}canvas{width:100%;height:100%;display:block}</style><canvas></canvas>';
    this.lienzo = this.shadowRoot.lastElementChild; this.az = 43.64; this.el = 3; this.dist = this.lejos = 3.6; this.fov = 25; this.centro = [0, .5, 0]; this.giradoPor = () => false;
    const dedos = new Map(); let sep = 0;
    this.addEventListener('pointerdown', e => { if (e.button) return; this.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); sep = 0; });
    this.addEventListener('pointermove', e => {
      const a = dedos.get(e.pointerId); if (!a) return; this.enCuadro = true; dedos.set(e.pointerId, [e.clientX, e.clientY]);
      if (dedos.size === 2) { const [x, y] = [...dedos.values()], d = Math.hypot(x[0] - y[0], x[1] - y[1]); if (sep) this.acercar(d / sep); sep = d; return; }
      let dx = e.clientX - a[0], dy = e.clientY - a[1]; if (this.giradoPor()) [dx, dy] = [dy, -dx]; this.girar(-dx * .4, dy * .25);
    });
    for (const t of ['pointerup', 'pointercancel']) this.addEventListener(t, e => { dedos.delete(e.pointerId); sep = 0; });
    this.resize = new ResizeObserver(() => this.pintar()); this.resize.observe(this);
  }
  set src(u) { this.cargar(u).then(() => this.dispatchEvent(new Event('load')), e => { if (!this.request.signal.aborted) console.warn(e); this.dispatchEvent(new Event('error')); }); }
  set cameraOrbit(_) { this.az = this.origen; this.el = 3; this.dist = this.lejos; this.pintar(); }
  get origen() { return this.malla?.extras?.camara?.acimut ?? 43.64; }
  get variantes() { return Object.keys(this.malla?.extras.capas.variantes ?? {}); }
  /* Solo sube una tabla de 64×4 colores: ni geometría ni foto. */
  set variantName(n) {
    const c = this.malla?.extras.capas, gl = this.gl; if (!gl || !(n in c.variantes)) return; const v = c.variantes[n].regiones, T = new Uint8Array(64 * 4 * 3), f = new Float32Array(16);
    for (const [r, q] of Object.entries(v)) { T.set(q.tabla, (r - 1) * 192); if (q.acabado) { const a = c.acabados[q.acabado]; f.set([a[0], a[1], a[2], a[4] ?? 0], r * 4); } }
    gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 64, 4, 0, gl.RGB, gl.UNSIGNED_BYTE, T); gl.uniform1f(this.uT, Object.keys(v).length ? 1 : 0); gl.uniform4fv(this.uA, f); this.variante = n; this.pintar();
  }
  get variantName() { return this.variante; }
  girar(x, y = 0) { this.az = ((this.az + x) % 360 + 360) % 360; this.el = lim(this.el + y, -4, 40); this.pronto(); }
  get angulo() { return this.az - this.origen; }
  set angulo(g) { this.az = this.origen + g; this.pintar(); }
  acercar(f) { this.dist = lim(this.dist / f, this.lejos * .39, this.lejos * 1.17); this.pronto(); }
  /* Un gesto con varios avisos por cuadro (dos dedos) dibuja una sola vez; las órdenes sueltas dibujan al momento. */
  pronto() { if (!this.enCuadro) return this.pintar(); this.enCuadro = false; this.cuadro ??= requestAnimationFrame(() => { this.cuadro = null; this.pintar(); }); }
  /* El sistema puede quitar la memoria de video (teléfono en segundo plano): al volver a verse se rehace en un lienzo nuevo, con la misma vista y color. */
  vigilar() {
    this.lienzo.addEventListener('webglcontextlost', () => {
      if (!this.gl || !this.isConnected) return;
      const antes = { az: this.az, el: this.el, dist: this.dist }, color = this.variante; this.gl = this.uM = null;
      const rehacer = async () => {
        if (document.hidden) return; document.removeEventListener('visibilitychange', rehacer); if (!this.isConnected) return;
        try {
          if (performance.now() - this.rehecho < 5000) throw Error('Memoria de video insuficiente'); this.rehecho = performance.now();
          const nuevo = this.lienzo.cloneNode(); this.lienzo.replaceWith(nuevo); this.lienzo = nuevo; await this.cargar(this.url);
          Object.assign(this, antes); this.variantName = color; this.pintar(); this.dispatchEvent(new Event('context-restored'));
        } catch (e) { if (this.isConnected) this.dispatchEvent(new Event('context-failed')); }
      };
      document.addEventListener('visibilitychange', rehacer); rehacer();
    }, { once: true });
  }
  async cargar(u) {
    this.url = u; this.request = new AbortController();
    /* La máscara baja a la vez que el modelo. */
    const mascara = this.materiales?.mascara && fetch(this.materiales.mascara, { signal: this.request.signal }).then(r => { if (!r.ok) throw Error(r.status); return r.blob(); }); mascara?.catch(() => {});
    const m = await leerGLB(u, this.request.signal, this.leer);
    if (!this.isConnected) { m.imagenes.forEach(im => im.close()); throw Error('Vista cerrada'); }
    // Texturas opcionales registradas con las mismas coordenadas de la foto.
    const ext = this.materiales;
    if (ext) {
      try {
        if (ext.producto !== m.extras.producto) throw Error('Material incompatible');
        if (ext.mascara) {
          const mask = await createImageBitmap(await mascara);
          const old = m.imagenes[1];
          if (!this.isConnected || old.width !== mask.width || old.height !== mask.height) {
            mask.close();
            throw Error('Máscara incompatible');
          }
          old.close();
          m.imagenes[1] = mask;
        }
        Object.assign(m.extras.capas.variantes, ext.variantes);
        // Pintura por componente: tramos de vértices [desde, hasta, saturación mínima, máxima] de cada región.
        if (ext.componentes) {
          const w = m.at._PESO.d = m.at._PESO.d.slice(), c = m.at.COLOR_0.d;
          for (const [r, tramos] of Object.entries(ext.componentes)) for (const [a, b, s0, s1] of tramos) for (let i = a * 4; i < b * 4; i += 4) {
            const x = Math.max(c[i], c[i + 1], c[i + 2]), s = x ? 1 - Math.min(c[i], c[i + 1], c[i + 2]) / x : 0;
            if (s >= s0 && s <= s1) w[i + 2] = +r;
          }
        }
      } catch (e) { m.imagenes.forEach(im => im.close()); throw e; }
    }
    this.malla = m;
    const esc = m.extras?.escena, gl = this.gl = this.lienzo.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl || !gl.getExtension('OES_element_index_uint')) throw Error('sin WebGL');
    this.vigilar();
    if (esc) { this.centro = esc.centro; this.dist = this.lejos = esc.distancia; }
    const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(pr, h); }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr);
    /* Los últimos cuatro vértices son la sombra de contacto. */
    const N = this.primero = m.at.POSITION.n, [sa, sb, sz] = esc?.sombra ?? [-.92, .8, .3], S = [[sa, sz, 0, 0], [sb, sz, 1, 0], [sb, -sz, 1, 1], [sa, -sz, 0, 1]], P4 = new Float32Array(12), U4 = new Uint16Array(8); S.forEach(([x, z, u, v], i) => { P4.set([x, .001, z], i * 3); U4.set([u * 65535, v * 65535], i * 2); });
    for (const [n, k, c, t, norm, cola] of [['p', 'POSITION', 3, gl.FLOAT, false, P4], ['c', 'COLOR_0', 4, gl.UNSIGNED_BYTE, true], ['a', '_FOTO', 2, gl.UNSIGNED_SHORT, true, U4], ['b', '_REFLEJO', 2, gl.UNSIGNED_SHORT, true], ['w', '_PESO', 4, gl.UNSIGNED_BYTE, false], ['n', '_NORMAL', 4, gl.BYTE, true]]) {
      const d = m.at[k].d, paso = d.byteLength / N, l = gl.getAttribLocation(pr, n); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d.byteLength + 4 * paso, gl.STATIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); if (cola) gl.bufferSubData(gl.ARRAY_BUFFER, d.byteLength, cola); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, t, norm, 0, 0); }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.I, gl.STATIC_DRAW);
    const an = gl.getExtension('EXT_texture_filter_anisotropic'), uni = n => gl.getUniformLocation(pr, n);
    [m.imagenes[0], m.imagenes[1], null].forEach((im, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const e of ['S', 'T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_WRAP_' + e], gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, im ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); if (im) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); im.close(); } });
    ['s', 'k', 't'].forEach((n, i) => gl.uniform1i(uni(n), i)); this.uM = uni('m'); this.uP = uni('piso'); this.uT = uni('tinte'); this.uA = uni('ac[0]'); this.uO = uni('ojo'); this.uQ = uni('op'); gl.uniform1f(uni('fina'), (esc?.distancia ?? 3.6) / 3.6); gl.enable(gl.DEPTH_TEST); m.at = m.I = m.imagenes = null; this.variantName = m.extras.capas.referencia;
  }
  disconnectedCallback() { this.request?.abort(); cancelAnimationFrame(this.cuadro); this.resize.disconnect(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.gl = null; this.malla = this.tex = null; }
  pintar(w = Math.round(this.clientWidth * Math.min(devicePixelRatio, 2)), h = Math.round(this.clientHeight * Math.min(devicePixelRatio, 2))) {
    const gl = this.gl; if (!gl || !this.uM || !w || !h) return; if (this.lienzo.width !== w || this.lienzo.height !== h) { this.lienzo.width = w; this.lienzo.height = h; }
    this.dispatchEvent(new Event('camera-change'));
    // Project into the same centered frame as the corresponding 360 sequence.
    const fit = this.frame;
    const [x0,y0,cw,ch] = fit?.caja || [0,0,1,1];
    const [fw,fh] = fit?.tam || [1,1];
    const scale = fit ? Math.min(this.clientWidth*.86/cw, this.clientHeight*.86/ch, 1.35) : 1;
    const a = this.az * Math.PI / 180, e = this.el * Math.PI / 180, D = this.dist, d = [-Math.cos(e) * Math.cos(a), -Math.sin(e), Math.cos(e) * Math.sin(a)], r = [-Math.sin(a), 0, -Math.cos(a)];
    const u = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]], o = this.centro.map((c, i) => c - d[i] * D);
    const s = 1 / Math.tan(this.fov * Math.PI / 360), asp = w / h, k = fit ? scale*fh/this.clientHeight : Math.min(1, asp / 1.25), n = .1, f = 20, dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], fila = (v, q) => [...v.map(x => x * q), -dot(v, o) * q];
    const X = fila(r, s * k / asp), Y = fila(u, s * k), Z = fila(d, 1), c = (f + n) / (f - n), g = -2 * f * n / (f - n), m = []; if (fit) for (let i=0;i<4;i++) {
      X[i] += (fw-2*x0-cw)*scale/this.clientWidth*Z[i];
      Y[i] -= (fh-2*y0-ch)*scale/this.clientHeight*Z[i];
    }
    for (let i = 0; i < 4; i++) m.push(X[i], Y[i], Z[i] * c + (i === 3 ? g : 0), Z[i]);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(this.uM, false, m); gl.uniform3fv(this.uO, o);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1f(this.uP, 1); gl.drawArrays(gl.TRIANGLE_FAN, this.primero, 4); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(this.uP, 0); const tr = this.malla.extras.translucido, tope = tr?.desde ?? this.malla.cuenta; gl.uniform1f(this.uQ, 1); gl.drawElements(gl.TRIANGLES, tope, gl.UNSIGNED_INT, 0);
    if (tr) { gl.enable(gl.BLEND); gl.depthMask(false); gl.uniform1f(this.uQ, tr.alfa); gl.drawElements(gl.TRIANGLES, this.malla.cuenta - tope, gl.UNSIGNED_INT, tope * 4); gl.depthMask(true); gl.disable(gl.BLEND); }
  }
}
customElements.get('muvitt-visor3d-capas') || customElements.define('muvitt-visor3d-capas', VisorCapas);
