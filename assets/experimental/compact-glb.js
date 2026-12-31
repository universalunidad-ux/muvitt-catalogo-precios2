/* Reads a GLB with progress, preferring its compact copy (compact.py). Returns an ArrayBuffer with the GLB layout.
   Browsers without DecompressionStream, or a missing or damaged copy, get the original GLB. */
export async function readGLB(url, { compact, signal, progress } = {}) {
  if (compact && typeof DecompressionStream === 'function') try {
    const r = await fetch(compact.src, { signal }); if (!r.ok) throw Error(r.status);
    let n = 0; const count = new TransformStream({ transform(c, k) { n += c.byteLength; progress?.(Math.min(1, n / compact.bytes)); k.enqueue(c); } });
    return unpack(await new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (e) { if (signal?.aborted) throw e; }
  const r = await fetch(url, { signal }); if (!r.ok) throw Error(r.status);
  if (!progress || !r.body) return r.arrayBuffer();
  /* The size on the wire may be compressed; the GLB header carries the real one. */
  const parts = [], lector = r.body.getReader(); let n = 0, total = 0;
  for (let x; !(x = await lector.read()).done;) { parts.push(x.value); n += x.value.length; if (!total && x.value.length > 11) total = new DataView(x.value.buffer, x.value.byteOffset).getUint32(8, true); if (total) progress(Math.min(1, n / total)); }
  return new Blob(parts).arrayBuffer();
}
export function unpack(b) {
  const d = new DataView(b), n = d.getUint32(4, true); if (d.getUint32(0, true) !== 0x424C4743) throw Error('not a compact GLB');
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), z = new Uint8Array(b), out = new ArrayBuffer(h.length); let i = 8 + n;
  for (const [kind, at, c, x, y, w, step] of h.parts) {
    if (!kind) { new Uint8Array(out, at, c).set(z.subarray(i, i + c)); i += c; continue; }
    if (kind === 1) { const o = new Uint32Array(out, at, c); for (let k = 0, v = 0; k < c; k++) { const q = z[i + k] | z[i + c + k] << 8 | z[i + 2 * c + k] << 16; o[k] = v += q >>> 1 ^ -(q & 1); } i += 3 * c; continue; }
    const o = new Float32Array(out, at, c * 3), low = [x, y, w];
    for (let e = 0; e < 3; e++, i += 2 * c) for (let k = 0, v = 0; k < c; k++) { const q = z[i + k] | z[i + c + k] << 8; v = v + (q >>> 1 ^ -(q & 1)) & 65535; o[k * 3 + e] = low[e] + v * step; }
  }
  return out;
}
