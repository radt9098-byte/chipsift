/**
 * A very small ZIP reader and writer.
 *
 * A backup has to be one file the visitor can keep, move between computers and
 * hand back later, and a .zip is the format every operating system already opens
 * without help. The alternative was another dependency, which for this job would
 * be more code to trust than the format itself.
 *
 * Writing uses stored (uncompressed) entries: the contents are PNGs and JSON,
 * and PNGs are already compressed, so deflating them again would cost time to
 * save nothing. Reading also handles deflated entries, because a backup may have
 * been zipped by Windows or macOS before it came back.
 *
 * Everything here is byte-oriented and works the same in a browser and in Node.
 */

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;

/** CRC-32, in the polynomial the ZIP format uses. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesOf(value) {
  if (typeof value === "string") return encoder.encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new Error("ZIP entries must be text or bytes.");
}

function dosTime(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * Build a ZIP from `{ name, data }` entries.
 *
 * @param {Array<{name: string, data: string|Uint8Array}>} files
 * @returns {Blob}
 */
export function makeZip(files, now = new Date()) {
  const { time, date } = dosTime(now);
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = bytesOf(file.data);
    const checksum = crc32(data);

    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, LOCAL_HEADER, true);
    header.setUint16(4, 20, true); // version needed
    header.setUint16(6, 0x0800, true); // UTF-8 names
    header.setUint16(8, 0, true); // stored
    header.setUint16(10, time, true);
    header.setUint16(12, date, true);
    header.setUint32(14, checksum, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, name.length, true);
    header.setUint16(28, 0, true); // no extra field

    chunks.push(new Uint8Array(header.buffer), name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, CENTRAL_HEADER, true);
    entry.setUint16(4, 20, true); // version made by
    entry.setUint16(6, 20, true); // version needed
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, time, true);
    entry.setUint16(14, date, true);
    entry.setUint32(16, checksum, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint16(30, 0, true);
    entry.setUint16(32, 0, true);
    entry.setUint16(34, 0, true);
    entry.setUint16(36, 0, true);
    entry.setUint32(38, 0, true);
    entry.setUint32(42, offset, true);

    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + data.length;
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, END_OF_CENTRAL, true);
  end.setUint16(4, 0, true);
  end.setUint16(6, 0, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  end.setUint16(20, 0, true);

  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}

function u16(view, at) {
  return view.getUint16(at, true);
}

function u32(view, at) {
  return view.getUint32(at, true);
}

async function inflate(bytes) {
  // `deflate-raw` is the byte stream ZIP stores, without the zlib wrapper.
  if (typeof DecompressionStream !== "function") {
    throw new Error("This browser cannot open compressed backups. Use one made here.");
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Read a ZIP into a map of filename -> bytes.
 *
 * The central directory is the authority on sizes and offsets; the local header
 * is only trusted for its variable-length name field. That is the order every
 * real unzip tool works in, and it keeps a streamed entry (with a data
 * descriptor) readable.
 *
 * @param {ArrayBuffer|Uint8Array} input
 * @returns {Promise<Map<string, Uint8Array>>}
 */
export async function readZip(input) {
  const bytes = bytesOf(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // The end record is the last thing in the file, but a trailing comment can be
  // up to 64KB, so it is searched for backwards.
  let endAt = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i -= 1) {
    if (u32(view, i) === END_OF_CENTRAL) {
      endAt = i;
      break;
    }
  }
  if (endAt < 0) throw new Error("That file is not a ZIP archive.");

  const count = u16(view, endAt + 10);
  let cursor = u32(view, endAt + 16);
  const out = new Map();

  for (let index = 0; index < count; index += 1) {
    if (u32(view, cursor) !== CENTRAL_HEADER) throw new Error("The archive's index is damaged.");
    const method = u16(view, cursor + 10);
    const compressedSize = u32(view, cursor + 20);
    const nameLength = u16(view, cursor + 28);
    const extraLength = u16(view, cursor + 30);
    const commentLength = u16(view, cursor + 32);
    const localAt = u32(view, cursor + 42);

    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (u32(view, localAt) !== LOCAL_HEADER) throw new Error(`Entry "${name}" is damaged.`);

    const dataAt = localAt + 30 + u16(view, localAt + 26) + u16(view, localAt + 28);
    const raw = bytes.subarray(dataAt, dataAt + compressedSize);

    if (method === 0) out.set(name, raw.slice());
    else if (method === 8) out.set(name, await inflate(raw));
    else throw new Error(`Entry "${name}" uses an unsupported compression method.`);

    cursor += 46 + nameLength + extraLength + commentLength;
  }

  return out;
}

/** Start a download for a Blob without leaving the page. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately can cancel the download in some browsers; a minute is
  // long enough for it to start and short enough not to hold the bytes.
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export const zipText = { encode: (value) => encoder.encode(value), decode: (bytes) => decoder.decode(bytes) };
