import { describe, expect, it } from 'vitest';
import { parseApkMetadata } from '../shared/apk-metadata';

function textManifest(): Buffer {
  return Buffer.from('<manifest package="com.example.demo" versionName="2.3.4" versionCode="42"></manifest>');
}

function binaryManifest(): Buffer {
  const strings = ['manifest', 'package', 'versionName', 'versionCode', 'com.example.demo', '2.3.4', '42'];
  const encoded = strings.map((value) => {
    const body = Buffer.from(value, 'utf8');
    return Buffer.concat([Buffer.from([value.length, body.length]), body, Buffer.from([0])]);
  });
  const offsets = Buffer.alloc(strings.length * 4);
  let cursor = 0;
  encoded.forEach((value, index) => {
    offsets.writeUInt32LE(cursor, index * 4);
    cursor += value.length;
  });
  const stringsStart = 28 + offsets.length;
  const poolSize = stringsStart + cursor;
  const pool = Buffer.alloc(poolSize);
  pool.writeUInt16LE(0x0001, 0);
  pool.writeUInt16LE(28, 2);
  pool.writeUInt32LE(poolSize, 4);
  pool.writeUInt32LE(strings.length, 8);
  pool.writeUInt32LE(0, 12);
  pool.writeUInt32LE(0x00000100, 16);
  pool.writeUInt32LE(stringsStart, 20);
  pool.writeUInt32LE(0, 24);
  offsets.copy(pool, 28);
  let poolCursor = stringsStart;
  for (const value of encoded) {
    value.copy(pool, poolCursor);
    poolCursor += value.length;
  }

  const attributes = [
    { name: 1, value: 4 },
    { name: 2, value: 5 },
    { name: 3, value: 6 }
  ];
  const elementSize = 36 + attributes.length * 20;
  const element = Buffer.alloc(elementSize);
  element.writeUInt16LE(0x0102, 0);
  element.writeUInt16LE(16, 2);
  element.writeUInt32LE(elementSize, 4);
  element.writeUInt32LE(0xffffffff, 16);
  element.writeUInt32LE(0, 20);
  element.writeUInt16LE(20, 24);
  element.writeUInt16LE(20, 26);
  element.writeUInt16LE(attributes.length, 28);
  attributes.forEach((attribute, index) => {
    const offset = 36 + index * 20;
    element.writeUInt32LE(0xffffffff, offset);
    element.writeUInt32LE(attribute.name, offset + 4);
    element.writeUInt32LE(attribute.value, offset + 8);
    element.writeUInt16LE(8, offset + 12);
    element.writeUInt8(0x03, offset + 15);
    element.writeUInt32LE(attribute.value, offset + 16);
  });

  const root = Buffer.alloc(8 + pool.length + element.length);
  root.writeUInt16LE(0x0003, 0);
  root.writeUInt16LE(8, 2);
  root.writeUInt32LE(root.length, 4);
  pool.copy(root, 8);
  element.copy(root, 8 + pool.length);
  return root;
}

describe('parseApkMetadata', () => {
  it('reads a text manifest', () => {
    expect(parseApkMetadata(textManifest())).toEqual({
      packageName: 'com.example.demo',
      versionName: '2.3.4',
      versionCode: '42'
    });
  });

  it('reads a binary Android manifest', () => {
    expect(parseApkMetadata(binaryManifest())).toEqual({
      packageName: 'com.example.demo',
      versionName: '2.3.4',
      versionCode: '42'
    });
  });

  it('returns an empty result for malformed input', () => {
    expect(parseApkMetadata(Buffer.from([3, 0, 8, 0, 20]))).toEqual({});
  });
});
