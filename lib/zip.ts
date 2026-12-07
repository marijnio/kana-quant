import { deflateRawSync, inflateRawSync } from "node:zlib";

export interface ZipEntryInput {
  name: string;
  data: Buffer;
  compress?: boolean;
  mtime?: Date;
}

export interface ZipEntry {
  name: string;
  data: Buffer;
}

export interface ReadZipLimits {
  maxEntries?: number;
  maxEntryBytes?: number;
  maxTotalBytes?: number;
}

const DEFAULT_MAX_ENTRIES = 10_000;
const DEFAULT_MAX_ENTRY_BYTES = 250 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 500 * 1024 * 1024;

const LFH_SIGNATURE = 0x04034b50;
const CDH_SIGNATURE = 0x02014b50;
const EOCD_SIGNATURE = 0x06054b50;
const FLAG_ENCRYPTED = 0x0001;
const FLAG_UTF8 = 0x0800;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);

  return { dosTime, dosDate };
}

/**
 * Packages in-memory buffers into a standard PKZIP 2.0 archive.
 */
export function createZipBuffer(entries: ZipEntryInput[]): Buffer {
  if (entries.length > 0xffff) {
    throw new Error("Too many entries for standard ZIP archive.");
  }

  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const rawData = entry.data;
    const shouldTryDeflate = entry.compress !== false && rawData.length > 0;
    let payload = rawData;
    let method = 0;

    if (shouldTryDeflate) {
      const deflated = deflateRawSync(rawData);
      if (deflated.length < rawData.length) {
        payload = deflated;
        method = 8;
      }
    }

    const crc = crc32(rawData);
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime ?? new Date());

    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(LFH_SIGNATURE, 0);
    lfh.writeUInt16LE(20, 4); // version needed to extract (2.0)
    lfh.writeUInt16LE(FLAG_UTF8, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // extra field length
    nameBuf.copy(lfh, 30);

    localChunks.push(lfh, payload);

    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(CDH_SIGNATURE, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed to extract
    cdh.writeUInt16LE(FLAG_UTF8, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(rawData.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30); // extra field length
    cdh.writeUInt16LE(0, 32); // file comment length
    cdh.writeUInt16LE(0, 34); // disk number start
    cdh.writeUInt16LE(0, 36); // internal file attributes
    cdh.writeUInt32LE(0, 38); // external file attributes
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);

    centralChunks.push(cdh);
    offset += lfh.length + payload.length;
  }

  const centralDirBuffer = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIGNATURE, 0);
  eocd.writeUInt16LE(0, 4); // number of this disk
  eocd.writeUInt16LE(0, 6); // disk where central directory starts
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localChunks, centralDirBuffer, eocd]);
}

function findEocdOffset(buffer: Buffer): number {
  if (buffer.length < 22) {
    throw new Error("File is too small to be a valid ZIP archive.");
  }
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      const commentLen = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buffer.length) {
        return i;
      }
    }
  }
  throw new Error("Could not find ZIP End of Central Directory record.");
}

/**
 * Parses and validates entries from a ZIP buffer using Central Directory metadata.
 */
export function readZipBuffer(buffer: Buffer, limits?: ReadZipLimits): ZipEntry[] {
  const maxEntries = limits?.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxEntryBytes = limits?.maxEntryBytes ?? DEFAULT_MAX_ENTRY_BYTES;
  const maxTotalBytes = limits?.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;

  const eocdOffset = findEocdOffset(buffer);

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const cdStartDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (
    diskNumber === 0xffff ||
    cdStartDisk === 0xffff ||
    entriesOnDisk === 0xffff ||
    totalEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    throw new Error("ZIP64 archives are not supported.");
  }

  if (diskNumber !== 0 || cdStartDisk !== 0 || entriesOnDisk !== totalEntries) {
    throw new Error("Multi-disk ZIP archives are not supported.");
  }

  if (totalEntries > maxEntries) {
    throw new Error(`ZIP archive contains too many entries (${totalEntries}).`);
  }

  if (cdOffset + cdSize > eocdOffset) {
    throw new Error("ZIP central directory extends past end of archive.");
  }

  const entries: ZipEntry[] = [];
  let cursor = cdOffset;
  let declaredTotalBytes = 0;
  let actualTotalBytes = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > cdOffset + cdSize) {
      throw new Error("Truncated ZIP central directory header.");
    }
    if (buffer.readUInt32LE(cursor) !== CDH_SIGNATURE) {
      throw new Error("Corrupted ZIP central directory header signature.");
    }

    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const expectedCrc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const nextCursor = cursor + 46 + nameLen + extraLen + commentLen;
    if (nextCursor > cdOffset + cdSize) {
      throw new Error("Truncated ZIP central directory entry.");
    }

    if ((flags & FLAG_ENCRYPTED) !== 0) {
      throw new Error("Encrypted ZIP archives are not supported.");
    }

    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8");
    cursor = nextCursor;

    if (uncompressedSize > maxEntryBytes) {
      throw new Error(`ZIP entry "${name}" exceeds maximum allowed size.`);
    }
    declaredTotalBytes += uncompressedSize;
    if (declaredTotalBytes > maxTotalBytes) {
      throw new Error("ZIP archive uncompressed size exceeds safety limit.");
    }

    if (localHeaderOffset + 30 > cdOffset) {
      throw new Error(`Invalid local header offset for ZIP entry "${name}".`);
    }
    if (buffer.readUInt32LE(localHeaderOffset) !== LFH_SIGNATURE) {
      throw new Error(`Corrupted local header signature for ZIP entry "${name}".`);
    }

    const lfhNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lfhExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > cdOffset) {
      throw new Error(`ZIP entry "${name}" payload extends past central directory.`);
    }

    if (name.endsWith("/")) {
      continue;
    }

    const compressedSlice = buffer.subarray(dataStart, dataEnd);
    let data: Buffer;

    if (method === 0) {
      data = Buffer.from(compressedSlice);
    } else if (method === 8) {
      data = inflateRawSync(compressedSlice, {
        maxOutputLength: maxEntryBytes + 1,
      });
      if (data.length > maxEntryBytes) {
        throw new Error(`Decompressed entry "${name}" exceeds maximum allowed size.`);
      }
    } else {
      throw new Error(`Unsupported compression method (${method}) for ZIP entry "${name}".`);
    }

    if (data.length !== uncompressedSize) {
      throw new Error(`Size mismatch while reading ZIP entry "${name}".`);
    }

    if (crc32(data) !== expectedCrc) {
      throw new Error(`CRC checksum mismatch for ZIP entry "${name}".`);
    }

    actualTotalBytes += data.length;
    if (actualTotalBytes > maxTotalBytes) {
      throw new Error("ZIP archive total decompressed size exceeds safety limit.");
    }

    entries.push({ name, data });
  }

  return entries;
}
