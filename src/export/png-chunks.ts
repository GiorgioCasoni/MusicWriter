/**
 * PNG chunks (architecture § 3.7): the density goes in a `pHYs` chunk, so that word processors place
 * the image at its real size. Pure: bytes in, bytes out.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

let table: Uint32Array | undefined;
function crcTable(): Uint32Array {
  if (table) return table;
  table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

export function crc32(bytes: Uint8Array): number {
  const t = crcTable();
  let c = 0xffffffff;
  for (const byte of bytes) c = (t[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface Chunk {
  type: string;
  data: Uint8Array;
}

export function isPng(bytes: Uint8Array): boolean {
  return SIGNATURE.every((value, i) => bytes[i] === value);
}

export function readChunks(bytes: Uint8Array): Chunk[] {
  if (!isPng(bytes)) throw new Error('Not a PNG file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Chunk[] = [];
  let offset = SIGNATURE.length;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    chunks.push({ type, data: bytes.subarray(offset + 8, offset + 8 + length) });
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  return chunks;
}

export function writeChunks(chunks: readonly Chunk[]): Uint8Array<ArrayBuffer> {
  const size = SIGNATURE.length + chunks.reduce((total, c) => total + 12 + c.data.length, 0);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out.set(SIGNATURE, 0);
  let offset = SIGNATURE.length;
  for (const chunk of chunks) {
    view.setUint32(offset, chunk.data.length);
    const typeAndData = new Uint8Array(4 + chunk.data.length);
    for (let i = 0; i < 4; i++) typeAndData[i] = chunk.type.charCodeAt(i);
    typeAndData.set(chunk.data, 4);
    out.set(typeAndData, offset + 4);
    view.setUint32(offset + 8 + chunk.data.length, crc32(typeAndData));
    offset += 12 + chunk.data.length;
  }
  return out;
}

/** Pixels per metre for a resolution in dots per inch. */
export const pixelsPerMetre = (dpi: number): number => Math.round(dpi / 0.0254);

/** Sets the density of a PNG, replacing any `pHYs` chunk already there. */
export function withDensity(bytes: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const chunks = readChunks(bytes).filter((c) => c.type !== 'pHYs');
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  const ppm = pixelsPerMetre(dpi);
  view.setUint32(0, ppm);
  view.setUint32(4, ppm);
  data[8] = 1; // unit: metre
  // pHYs must come before the image data; right after the header is always valid.
  const header = chunks.findIndex((c) => c.type === 'IHDR');
  chunks.splice(header + 1, 0, { type: 'pHYs', data });
  return writeChunks(chunks);
}

export interface PngInfo {
  width: number;
  height: number;
  /** Pixels per metre, if a pHYs chunk in metres is present. */
  pixelsPerMetre?: number;
}

export function pngInfo(bytes: Uint8Array): PngInfo {
  const chunks = readChunks(bytes);
  const header = chunks.find((c) => c.type === 'IHDR');
  if (!header) throw new Error('PNG without header');
  const view = new DataView(header.data.buffer, header.data.byteOffset, header.data.byteLength);
  const info: PngInfo = { width: view.getUint32(0), height: view.getUint32(4) };
  const phys = chunks.find((c) => c.type === 'pHYs');
  if (phys && phys.data[8] === 1) {
    info.pixelsPerMetre = new DataView(phys.data.buffer, phys.data.byteOffset, phys.data.byteLength).getUint32(0);
  }
  return info;
}
