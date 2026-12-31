/* Visor WebGL mínimo para los GLB experimentales de MUVITT (una malla, texturas sin iluminación, variantes de color).
   Misma interfaz que <model-viewer> en lo que usa el configurador: src, load/error, variantName, cameraOrbit. Solo laboratorio;
   los GLB de proveedor usan assets/vendor/model-viewer.min.js. */
const VS = `attribute vec3 p;attribute vec2 t,component;uniform mat4 m;
varying vec2 v,part;varying float side;
void main(){v=t;part=component;side=p.z;gl_Position=m*vec4(p,1.);}`;
const FS = `precision highp float;varying vec2 v,part;varying float side;
uniform sampler2D s,mask,lut;uniform float piso,tint,size,slope,signSide;
uniform vec4 label;
void main(){
 if(piso>.5){vec2 q=v*2.-1.;float a=.42*pow(max(0.,1.-dot(q,q)),1.6);gl_FragColor=vec4(vec3(.04,.06,.1)*a,a);return;}
 vec2 uv=v;
 // Keep lettering upright on the symmetric copy only.
 if(abs(part.x-2.)<.1 && side*signSide>0. && all(greaterThan(v,label.xy)) && all(lessThan(v,label.zw))){
  uv.x=label.x+label.z-uv.x;uv.y+=slope*(uv.x-v.x);
 }
 vec3 c=texture2D(s,uv).rgb;
 float y=dot(c,vec3(.2126,.7152,.0722));
 if(abs(part.x-3.)<.1){
  // Upholstery must not inherit the highlights of an overlapping support tube.
  float spill=1.-smoothstep(.06,.22,c.r-c.g);
  vec3 leather=texture2D(s,vec2(1.-26./size,part.y)).rgb;
  c=mix(c,leather*clamp(.65+y*.65,.7,1.14),spill);
 }
 if(abs(part.x-4.)<.1 && c.g>c.r+.055)c=vec3(y);
 // Unnamed parts take paint only where the photo shows it; seats and basket never do.
 if(tint>.5 && part.x<2.1){
  float paint=uv.x >= 1.-64./size ? step(.5,part.x) : texture2D(mask,uv).r;
  c=mix(c,texture2D(lut,vec2((.5+63.*y)/64.,.5)).rgb,paint);
 }
 gl_FragColor=vec4(c,1.);
}`;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
export async function leerGLB(url, signal, traer) {
  const b = await (traer ? traer(url, signal) : fetch(url, { signal }).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); })), d = new DataView(b); if (d.getUint32(0, true) !== 0x46546C67) throw Error('no es GLB');
  const n = d.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n))), o = 28 + n;
  const vista = i => { const w = g.bufferViews[i]; return [o + (w.byteOffset || 0), w.byteLength]; };
  const pr = g.meshes[0].primitives[0], leer = (i, T, k) => new T(b, vista(g.accessors[i].bufferView)[0], g.accessors[i].count * k);
  const imagenes = await Promise.all(g.images.map(i => { const [s, l] = vista(i.bufferView); return createImageBitmap(new Blob([new Uint8Array(b, s, l)], { type: i.mimeType })); }));
  return { P: leer(pr.attributes.POSITION, Float32Array, 3), UV: leer(pr.attributes.TEXCOORD_0, Float32Array, 2), I: leer(pr.indices, Uint32Array, 1), imagenes, nombres: g.images.map(i => i.name), extras: g.asset.extras };
}
class Visor extends HTMLElement {
  constructor() {
    super(); this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host{display:block;touch-action:none;cursor:grab}canvas{width:100%;height:100%;display:block}</style><canvas></canvas>';
    this.lienzo = this.shadowRoot.firstElementChild.nextElementSibling; this.az = 43.64; this.el = 3; this.dist = this.lejos = 3.6; this.fov = 25; this.centro = [0, .5, 0]; this.giradoPor = () => false;
    const dedos = new Map(); let sep = 0;
    this.addEventListener('pointerdown', e => { if (e.button) return; this.setPointerCapture(e.pointerId); dedos.set(e.pointerId, [e.clientX, e.clientY]); sep = 0; });
    this.addEventListener('pointermove', e => {
      const a = dedos.get(e.pointerId); if (!a) return; this.enCuadro = true; dedos.set(e.pointerId, [e.clientX, e.clientY]);
      if (dedos.size === 2) { const [x, y] = [...dedos.values()], d = Math.hypot(x[0] - y[0], x[1] - y[1]); if (sep) this.acercar(d / sep); sep = d; return; }
      let dx = e.clientX - a[0], dy = e.clientY - a[1]; if (this.giradoPor()) [dx, dy] = [dy, -dx];
      this.girar(-dx * .4, dy * .25);
    });
    for (const t of ['pointerup', 'pointercancel']) this.addEventListener(t, e => { dedos.delete(e.pointerId); sep = 0; });
    this.resize = new ResizeObserver(() => this.pintar()); this.resize.observe(this);
  }
  set src(u) { this.cargar(u).then(() => this.dispatchEvent(new Event('load')), () => this.dispatchEvent(new Event('error'))); }
  set cameraOrbit(_) { const c = this.malla.extras?.camara; this.az = c?.acimut ?? 43.64; this.el = 3; this.dist = this.lejos; this.pintar(); }
  set variantName(n) {
    const gl=this.gl, curve=this.atlasGuiado?.variantes[n];
    if (!gl || !this.tex) return;
    const i=curve ? 0 : this.malla.nombres.indexOf(n);
    if (i<0) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.tex[i]);
    if (curve) {
      gl.activeTexture(gl.TEXTURE2);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,64,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array(curve));
      gl.activeTexture(gl.TEXTURE0);
    }
    gl.uniform1f(this.uTint,curve ? 1 : 0);
    this.variante=n;
    this.pintar();
  }
  get variantName() { return this.variante; }
  girar(x, y = 0) { this.az = ((this.az + x) % 360 + 360) % 360; this.el = lim(this.el + y, -4, 40); this.pronto(); }
  /* Ángulo relativo a la foto de origen, para conservarlo al cambiar de modo. */
  get angulo() { return this.az - (this.malla?.extras?.camara?.acimut ?? 43.64); }
  set angulo(g) { this.az = (this.malla?.extras?.camara?.acimut ?? 43.64) + g; this.pintar(); }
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
    const m = await leerGLB(u, this.request.signal, this.leer);
    if (!this.isConnected) { m.imagenes.forEach(im => im.close()); throw Error('Vista cerrada'); }
    const ext=this.atlasGuiado;
    let mask;
    if (ext) {
      try {
        if (ext.producto!==m.extras.producto || ext.vertices*3!==m.P.length) throw Error('Atlas incompatible');
        const r=await fetch(ext.mascara,{signal:this.request.signal});
        if (!r.ok) throw Error(r.status);
        mask=await createImageBitmap(await r.blob());
        if (!this.isConnected || mask.width!==ext.tam || mask.height!==ext.tam) throw Error('Máscara incompatible');
      } catch(e){ mask?.close(); m.imagenes.forEach(im=>im.close()); throw e; }
    }
    this.malla = m;
    const esc = m.extras?.escena, gl = this.gl = this.lienzo.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl || !gl.getExtension('OES_element_index_uint')) throw Error('sin WebGL');
    this.vigilar();
    if (esc) { this.centro = esc.centro; this.dist = this.lejos = esc.distancia; } /* productos que no miden como una moto */
    const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(pr, h); }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr);
    /* Los últimos cuatro vértices son la sombra de contacto sobre el piso. */
    const N = m.P.length / 3, [sa, sb, sz] = esc?.sombra ?? [-.92, .8, .3], S = [[sa, sz, 0, 0], [sb, sz, 1, 0], [sb, -sz, 1, 1], [sa, -sz, 0, 1]], P = new Float32Array(N * 3 + 12), UV = new Float32Array(N * 2 + 8); P.set(m.P); UV.set(m.UV);
    S.forEach(([x, z, u, v], i) => { P.set([x, .001, z], N * 3 + i * 3); UV.set([u, v], N * 2 + i * 2); });
    for (const [n, d, k] of [['p', P, 3], ['t', UV, 2]]) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); const l = gl.getAttribLocation(pr, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 0, 0); }
    this.primero = N; this.uP = gl.getUniformLocation(pr, 'piso');
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.I, gl.STATIC_DRAW);
    this.tex = m.imagenes.map(im => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); for (const [a, b] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + a], gl[b]); im.close(); return t; });
    const uni=name=>gl.getUniformLocation(pr,name);
    this.uTint=uni('tint');
    if(ext){
      const attr=new Float32Array((N+4)*2);
      for(const [key,ranges] of Object.entries(ext.componentes)){
        const role=({rear_box:2,seat:3,backrest:3,basket:4})[key]??1;
        for(const [first,end,row] of ranges) for(let i=first;i<end;i++){
          attr[i*2]=role;attr[i*2+1]=row/ext.tam;
        }
      }
      const loc=gl.getAttribLocation(pr,'component');
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,attr,gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
      gl.uniform1f(uni('size'),ext.tam);
      gl.uniform1f(uni('signSide'),ext.lado);
      gl.uniform4fv(uni('label'),ext.rotulo.slice(0,4).map(x=>x/ext.tam));
      gl.uniform1f(uni('slope'),ext.rotulo[4]);
      for (const [unit,name] of [[1,'mask'],[2,'lut']]){
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
        gl.uniform1i(uni(name),unit);
        for(const k of ['MIN_FILTER','MAG_FILTER'])gl.texParameteri(gl.TEXTURE_2D,gl['TEXTURE_'+k],gl.LINEAR);
        for(const k of ['WRAP_S','WRAP_T'])gl.texParameteri(gl.TEXTURE_2D,gl['TEXTURE_'+k],gl.CLAMP_TO_EDGE);
        if(unit===1)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,mask);
        else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,64,1,0,gl.RGB,gl.UNSIGNED_BYTE,null);
      }
      mask.close();
    }
    m.P=m.UV=m.imagenes=null;
    this.uM = gl.getUniformLocation(pr, 'm'); gl.enable(gl.DEPTH_TEST); this.variantName = m.nombres[0];
  }
  disconnectedCallback() { this.request?.abort(); cancelAnimationFrame(this.cuadro); this.resize.disconnect(); this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.gl = null; this.malla = this.tex = null; }
  pintar(w = Math.round(this.clientWidth * Math.min(devicePixelRatio, 2)), h = Math.round(this.clientHeight * Math.min(devicePixelRatio, 2))) {
    const gl = this.gl; if (!gl || !this.uM || !w || !h) return; if (this.lienzo.width !== w || this.lienzo.height !== h) { this.lienzo.width = w; this.lienzo.height = h; }
    /* acimut 0 = de frente; 90 = lado izquierdo del vehículo (el que muestra la foto) */
    this.dispatchEvent(new Event('camera-change'));
    // Project into the same centered frame as the corresponding 360 sequence.
    const fit = this.frame;
    const [x0,y0,cw,ch] = fit?.caja || [0,0,1,1];
    const [fw,fh] = fit?.tam || [1,1];
    const scale = fit ? Math.min(this.clientWidth*.86/cw, this.clientHeight*.86/ch, 1.35) : 1;
    const a = this.az * Math.PI / 180, e = this.el * Math.PI / 180, D = this.dist, d = [-Math.cos(e) * Math.cos(a), -Math.sin(e), Math.cos(e) * Math.sin(a)], r = [-Math.sin(a), 0, -Math.cos(a)];
    const u = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]], o = this.centro.map((c, i) => c - d[i] * D);
    const s = 1 / Math.tan(this.fov * Math.PI / 360), asp = w / h, k = fit ? scale*fh/this.clientHeight : Math.min(1, asp / 1.25), n = .1, f = 20, dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2], fila = (v, q) => [...v.map(x => x * q), -dot(v, o) * q];
    const X = fila(r, s * k / asp), Y = fila(u, s * k), Z = fila(d, 1), c = (f + n) / (f - n), g = -2 * f * n / (f - n), m = [];
    if (fit) for (let i=0;i<4;i++) {
      X[i] += (fw-2*x0-cw)*scale/this.clientWidth*Z[i];
      Y[i] -= (fh-2*y0-ch)*scale/this.clientHeight*Z[i];
    }
    for (let i = 0; i < 4; i++) m.push(X[i], Y[i], Z[i] * c + (i === 3 ? g : 0), Z[i]);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(this.uM, false, m); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1f(this.uP, 1); gl.drawArrays(gl.TRIANGLE_FAN, this.primero, 4); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(this.uP, 0); const vi = this.malla.extras?.vidrio, total = vi ? vi.desde : this.malla.I.length; gl.drawElements(gl.TRIANGLES, total, gl.UNSIGNED_INT, 0);
    if (vi) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, vi.alfa); gl.blendFuncSeparate(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA, gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); gl.depthMask(false); gl.drawElements(gl.TRIANGLES, vi.cuenta, gl.UNSIGNED_INT, vi.desde * 4); gl.depthMask(true); gl.disable(gl.BLEND); } /* parabrisas translúcidos */
  }
}
customElements.get('muvitt-visor3d') || customElements.define('muvitt-visor3d', Visor);
