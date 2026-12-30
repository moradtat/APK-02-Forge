export interface ApkMetadata {
  packageName?: string;
  versionName?: string;
  versionCode?: string;
}

const NO_INDEX = 0xffffffff;
const STRING_POOL = 0x0001;
const START_ELEMENT = 0x0102;
const UTF8_FLAG = 0x00000100;
const TYPE_STRING = 0x03;
const TYPE_INT_DEC = 0x10;
const TYPE_INT_HEX = 0x11;
const TYPE_INT_BOOLEAN = 0x12;

function uint16(data: Buffer, offset: number): number {
  if (offset + 2 > data.length) throw new Error('Invalid binary XML');
  return data.readUInt16LE(offset);
}

function uint32(data: Buffer, offset: number): number {
  if (offset + 4 > data.length) throw new Error('Invalid binary XML');
  return data.readUInt32LE(offset);
}

function decodeXml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function attributeValue(tag: string, name: string): string | undefined {
  const expression = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = expression.exec(tag);
  return match ? decodeXml(match[1] ?? match[2] ?? '') : undefined;
}

function parseTextManifest(data: Buffer): ApkMetadata {
  const xml = data.toString('utf8');
  const manifest = /<manifest\b[^>]*>/i.exec(xml)?.[0];
  if (!manifest) return {};
  const metadata: ApkMetadata = {};
  const packageName = attributeValue(manifest, 'package');
  const versionName = attributeValue(manifest, 'versionName');
  const versionCode = attributeValue(manifest, 'versionCode');
  if (packageName) metadata.packageName = packageName;
  if (versionName) metadata.versionName = versionName;
  if (versionCode) metadata.versionCode = versionCode;
  return metadata;
}

interface StringPool {
  strings: string[];
}

function readUtf8Length(data: Buffer, offset: number): { value: number; next: number } {
  const first = data[offset];
  if (first === undefined) throw new Error('Invalid string pool');
  if ((first & 0x80) !== 0) {
    return { value: ((first & 0x7f) << 8) | data[offset + 1], next: offset + 2 };
  }
  return { value: first, next: offset + 1 };
}

function readUtf16Length(data: Buffer, offset: number): { value: number; next: number } {
  const first = uint16(data, offset);
  if ((first & 0x8000) !== 0) {
    return { value: ((first & 0x7fff) << 16) | uint16(data, offset + 2), next: offset + 4 };
  }
  return { value: first, next: offset + 2 };
}

function parseStringPool(data: Buffer, offset: number): StringPool {
  const headerSize = uint16(data, offset + 2);
  const stringCount = uint32(data, offset + 8);
  const flags = uint32(data, offset + 16);
  const stringsStart = uint32(data, offset + 20);
  const offsetsStart = offset + headerSize;
  const strings: string[] = [];
  const utf8 = (flags & UTF8_FLAG) !== 0;

  for (let index = 0; index < stringCount; index += 1) {
    const relativeOffset = uint32(data, offsetsStart + index * 4);
    let cursor = offset + stringsStart + relativeOffset;
    if (utf8) {
      const utf16Length = readUtf8Length(data, cursor);
      cursor = utf16Length.next;
      const byteLength = readUtf8Length(data, cursor);
      cursor = byteLength.next;
      const end = cursor + byteLength.value;
      if (end > data.length) throw new Error('Invalid UTF-8 string');
      strings.push(data.toString('utf8', cursor, end));
    } else {
      const length = readUtf16Length(data, cursor);
      cursor = length.next;
      const end = cursor + length.value * 2;
      if (end > data.length) throw new Error('Invalid UTF-16 string');
      strings.push(data.toString('utf16le', cursor, end));
    }
  }
  return { strings };
}

function stringAt(strings: string[], index: number): string | undefined {
  return index === NO_INDEX ? undefined : strings[index];
}

function typedValue(data: Buffer, offset: number, strings: string[]): string | undefined {
  const rawValue = uint32(data, offset + 8);
  if (rawValue !== NO_INDEX) return stringAt(strings, rawValue);
  const dataType = data[offset + 15];
  const value = uint32(data, offset + 16);
  if (dataType === TYPE_STRING) return stringAt(strings, value);
  if (dataType === TYPE_INT_DEC || dataType === TYPE_INT_HEX) return String(value);
  if (dataType === TYPE_INT_BOOLEAN) return value === 0 ? 'false' : 'true';
  return undefined;
}

function parseStartElement(data: Buffer, offset: number, strings: string[]): ApkMetadata {
  const nameIndex = uint32(data, offset + 20);
  if (stringAt(strings, nameIndex) !== 'manifest') return {};
  const attributeStart = uint16(data, offset + 24);
  const attributeSize = uint16(data, offset + 26);
  const attributeCount = uint16(data, offset + 28);
  const attributesOffset = offset + 16 + attributeStart;
  const metadata: ApkMetadata = {};

  for (let index = 0; index < attributeCount; index += 1) {
    const attributeOffset = attributesOffset + index * attributeSize;
    const name = stringAt(strings, uint32(data, attributeOffset + 4));
    const value = typedValue(data, attributeOffset, strings);
    if (value === undefined) continue;
    if (name === 'package') metadata.packageName = value;
    if (name === 'versionName') metadata.versionName = value;
    if (name === 'versionCode') metadata.versionCode = value;
  }
  return metadata;
}

function parseBinaryManifest(data: Buffer): ApkMetadata {
  let strings: string[] = [];
  let metadata: ApkMetadata = {};
  const rootHeaderSize = uint16(data, 2);
  let offset = rootHeaderSize;

  while (offset + 8 <= data.length) {
    const type = uint16(data, offset);
    const headerSize = uint16(data, offset + 2);
    const chunkSize = uint32(data, offset + 4);
    if (chunkSize < 8 || offset + chunkSize > data.length || headerSize < 8) break;
    if (type === STRING_POOL) {
      strings = parseStringPool(data, offset).strings;
    } else if (type === START_ELEMENT && headerSize >= 16) {
      metadata = { ...metadata, ...parseStartElement(data, offset, strings) };
    }
    offset += chunkSize;
  }
  return metadata;
}

export function parseApkMetadata(data: Buffer): ApkMetadata {
  if (data.length >= 4 && data[0] === 0x03 && data[1] === 0x00) {
    try {
      return parseBinaryManifest(data);
    } catch {
      return {};
    }
  }
  return parseTextManifest(data);
}
