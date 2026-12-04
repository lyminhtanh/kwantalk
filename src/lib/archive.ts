// A small zip reader and writer with no dependencies. It is kept behind the `ArchiveFormat` interface so that
// a library such as fflate can replace it. Entries are written uncompressed (the audio is already compressed)
// and data stays in Blobs, so a 300 MB archive never has to sit in the JavaScript heap.
// Not supported: zip64, encryption, split archives. Reading accepts stored and deflate entries.

export type ArchiveEntry = { name: string; data: Blob };

export interface ArchiveReader {
  names(): string[];
  has(name: string): boolean;
  /** Checks the CRC-32 of every entry. Throws on the first mismatch. */
  verifyAll(): Promise<void>;
  /** The entry's bytes, checked against its CRC-32. */
  blob(name: string): Promise<Blob>;
  text(name: string): Promise<string>;
}

export interface ArchiveFormat {
  write(entries: ArchiveEntry[]): Promise<Blob>;
  read(file: Blob): Promise<ArchiveReader>;
}

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const END_SIG = 0x06054b50;
const UTF8_FLAG = 0x0800;
const ENCRYPTED_FLAG = 0x0001;
const MAX_32 = 0xffffffff;

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

async function crc32(blob: Blob): Promise<number> {
  let crc = 0xffffffff;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (let index = 0; index < value.length; index += 1) crc = crcTable[(crc ^ value[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; day: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

async function writeZip(entries: ArchiveEntry[]): Promise<Blob> {
  if (entries.length >= 0xffff) throw new Error("too many entries for a zip file");
  const encoder = new TextEncoder();
  const stamp = dosDateTime(new Date());
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const entry of entries) {
    if (entry.data.size > MAX_32 || offset > MAX_32) throw new Error("archive is too large for a zip file");
    const name = encoder.encode(entry.name);
    const crc = await crc32(entry.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, LOCAL_SIG, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, UTF8_FLAG, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, stamp.time, true);
    local.setUint16(12, stamp.day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, entry.data.size, true);
    local.setUint32(22, entry.data.size, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(local.buffer, name, entry.data);

    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, CENTRAL_SIG, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 20, true);
    head.setUint16(8, UTF8_FLAG, true);
    head.setUint16(10, 0, true);
    head.setUint16(12, stamp.time, true);
    head.setUint16(14, stamp.day, true);
    head.setUint32(16, crc, true);
    head.setUint32(20, entry.data.size, true);
    head.setUint32(24, entry.data.size, true);
    head.setUint16(28, name.length, true);
    head.setUint32(42, offset, true);
    const record = new Uint8Array(46 + name.length);
    record.set(new Uint8Array(head.buffer), 0);
    record.set(name, 46);
    central.push(record);
    offset += 30 + name.length + entry.data.size;
  }
  const centralSize = central.reduce((sum, record) => sum + record.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, END_SIG, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: "application/zip" });
}

type IndexEntry = { name: string; method: number; crc: number; compressedSize: number; size: number; offset: number };

async function readIndex(file: Blob): Promise<IndexEntry[]> {
  const tailSize = Math.min(file.size, 22 + 0xffff);
  const tail = new DataView(await file.slice(file.size - tailSize).arrayBuffer());
  let end = -1;
  for (let position = tail.byteLength - 22; position >= 0; position -= 1) {
    if (tail.getUint32(position, true) === END_SIG) {
      end = position;
      break;
    }
  }
  if (end < 0) throw new Error("not a zip file");
  const count = tail.getUint16(end + 10, true);
  const centralSize = tail.getUint32(end + 12, true);
  const centralOffset = tail.getUint32(end + 16, true);
  if (count === 0xffff || centralSize === MAX_32 || centralOffset === MAX_32) throw new Error("zip64 files are not supported");
  if (centralOffset + centralSize > file.size) throw new Error("zip directory is damaged");
  const view = new DataView(await file.slice(centralOffset, centralOffset + centralSize).arrayBuffer());
  const decoder = new TextDecoder();
  const entries: IndexEntry[] = [];
  let position = 0;
  for (let index = 0; index < count; index += 1) {
    if (position + 46 > view.byteLength || view.getUint32(position, true) !== CENTRAL_SIG) throw new Error("zip directory is damaged");
    const flags = view.getUint16(position + 8, true);
    if (flags & ENCRYPTED_FLAG) throw new Error("encrypted zip files are not supported");
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    const name = decoder.decode(new Uint8Array(view.buffer, position + 46, nameLength));
    if (name.startsWith("/") || name.split("/").includes("..")) throw new Error("zip contains an unsafe path");
    entries.push({
      name,
      method: view.getUint16(position + 10, true),
      crc: view.getUint32(position + 16, true),
      compressedSize: view.getUint32(position + 20, true),
      size: view.getUint32(position + 24, true),
      offset: view.getUint32(position + 42, true),
    });
    position += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function entryData(file: Blob, entry: IndexEntry): Promise<Blob> {
  const header = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer());
  if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL_SIG) throw new Error(`zip entry ${entry.name} is damaged`);
  const start = entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const raw = file.slice(start, start + entry.compressedSize);
  if (raw.size !== entry.compressedSize) throw new Error(`zip entry ${entry.name} is cut short`);
  if (entry.method === 0) return raw;
  if (entry.method === 8) return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
  throw new Error(`zip entry ${entry.name} uses an unsupported method (${entry.method})`);
}

async function readZip(file: Blob): Promise<ArchiveReader> {
  const entries = await readIndex(file);
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  const reader: ArchiveReader = {
    names: () => entries.map((entry) => entry.name),
    has: (name) => byName.has(name),
    async blob(name) {
      const entry = byName.get(name);
      if (!entry) throw new Error(`zip has no entry ${name}`);
      const data = await entryData(file, entry);
      if (data.size !== entry.size || (await crc32(data)) !== entry.crc) throw new Error(`zip entry ${name} is damaged`);
      return data;
    },
    async text(name) {
      return (await reader.blob(name)).text();
    },
    async verifyAll() {
      for (const entry of entries) await reader.blob(entry.name);
    },
  };
  return reader;
}

export const zipFormat: ArchiveFormat = { write: writeZip, read: readZip };

/** True when the file starts with a zip signature, so a backup can be told from JSON by content, not by name. */
export async function looksLikeZip(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return head[0] === 0x50 && head[1] === 0x4b && (head[2] === 3 || head[2] === 5);
}
