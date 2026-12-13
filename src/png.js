// Draws the dosis app icon (black tile, white ring, chartreuse dot) as a PNG, so no image files are needed.
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export async function makeIcon(size) {
  const INK = [11, 11, 15], WHITE = [255, 255, 255], LIME = [200, 240, 49];
  const u = size / 100, cx = 50 * u, r = 25 * u, w = 2.4 * u;
  const dx = 67.7 * u, dy = 32.3 * u, halo = 8.2 * u, dot = 5.6 * u;
  const SS = 4;
  const rows = new Uint8Array(size * (size * 3 + 1));
  let o = 0;
  for (let y = 0; y < size; y++) {
    rows[o++] = 0;
    for (let x = 0; x < size; x++) {
      let R = 0, G = 0, B = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
        let col = INK;
        const d = Math.hypot(px - cx, py - cx);
        if (Math.abs(d - r) <= w) col = WHITE;
        const e = Math.hypot(px - dx, py - dy);
        if (e <= halo) col = INK;
        if (e <= dot) col = LIME;
        R += col[0]; G += col[1]; B += col[2];
      }
      const n = SS * SS;
      rows[o++] = Math.round(R / n); rows[o++] = Math.round(G / n); rows[o++] = Math.round(B / n);
    }
  }
  const zipped = new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, size); dv.setUint32(4, size);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zipped), chunk('IEND', new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let p = 0;
  for (const part of parts) { png.set(part, p); p += part.length; }
  return png;
}
