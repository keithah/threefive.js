/**
 * upids.ts — port of threefive/upids.py (decode path only)
 *
 * UPID (Unique Program Identifier) decoding for SegmentationDescriptor.
 * Each entry in upidMap is [humanName, decoderFn].
 */

import { Bitn } from './bitn.js';

export interface UpidResult {
  upidType: number;
  upidTypeName: string;
  upidLength: number;
  upidValue: unknown;
}

type DecodeFn = (bitbin: Bitn, upidType: number, bitLength: number) => unknown;

// ── Decoder functions ─────────────────────────────────────────────────────────

/** Generic: read as ASCII string. */
function decodeString(bitbin: Bitn, _type: number, bitLength: number): string {
  if (bitLength === 0) return '';
  return bitbin.asCharset(bitLength, 'ascii') as string;
}

/** No UPID — nothing to read. */
function decodeNone(_bitbin: Bitn, _type: number, _bitLength: number): null {
  return null;
}

/** AiringID: read as hex. */
function decodeAirid(bitbin: Bitn, _type: number, bitLength: number): string {
  return bitbin.asHex(bitLength);
}

/** ATSC — structured 3-field decode. */
function decodeAtsc(bitbin: Bitn, _type: number, _bitLength: number): Record<string, unknown> {
  const tsid = bitbin.asInt(16);
  bitbin.forward(2);                       // reserved
  const endOfDay = bitbin.asInt(5);
  const uniqueFor = bitbin.asInt(9);
  // content_id: remaining bits as ASCII
  // ATSC UPID is variable length — read remaining bits as content_id
  const contentBits = bitbin.idx > 0 ? Math.min(bitbin.idx, 256) : 0;
  const contentId = contentBits > 0 ? decodeString(bitbin, 0, contentBits) : '';
  return { tsid, end_of_day: endOfDay, unique_for: uniqueFor, content_id: contentId };
}

/** EIDR — formatted as doi string. */
function decodeEidr(bitbin: Bitn, _type: number, _bitLength: number): string {
  const pre = bitbin.asHex(16);
  const postParts: string[] = [];
  for (let i = 0; i < 5; i++) {
    postParts.push(bitbin.asHex(16));
  }
  return `${pre}/${postParts.join('.')}`;
}

/** MPU — format_identifier + private_data. */
function decodeMpu(bitbin: Bitn, _type: number, bitLength: number): Record<string, unknown> {
  if (bitLength < 32) return {};
  const fmtId = bitbin.asCharset(32, 'ascii') as string;
  const remaining = bitLength - 32;
  const privateData = remaining > 0 ? bitbin.asHex(remaining) : null;
  return { format_identifier: fmtId, private_data: privateData };
}

/** MID — array of nested UPIDs. */
function decodeMid(bitbin: Bitn, _type: number, bitLength: number): UpidResult[] {
  const results: UpidResult[] = [];
  let remaining = bitLength;
  while (remaining >= 16) {
    const uType = bitbin.asInt(8);
    remaining -= 8;
    const uLen = bitbin.asInt(8);
    remaining -= 8;
    const uBitLen = uLen * 8;
    if (uBitLen > remaining) break;
    const decoded = decodeUpid(bitbin, uType, uLen);
    results.push(decoded);
    remaining -= uBitLen;
  }
  return results;
}

/** UUID — formatted as 8-4-4-4-12 hex groups. */
function decodeUuid(bitbin: Bitn, _type: number, _bitLength: number): string {
  const groups = [8, 4, 4, 4, 12]; // hex nibble counts
  return groups.map(n => bitbin.asHex(n * 4).slice(2)).join('-');
}

// ── upid_map — [humanName, decoderFn] ────────────────────────────────────────

type UpidEntry = [string, DecodeFn];

const upidMap: Record<number, UpidEntry> = {
  0x00: ['No UPID',                                        decodeNone],
  0x01: ['Type 0x01 deprecated, use MPU 0x0C',             decodeString],
  0x02: ['Type 0x02 deprecated, use AdID 0x03',            decodeString],
  0x03: ['AdID',                                           decodeString],
  0x04: ['UMID',                                           decodeString],
  0x05: ['Type 0x05 deprecated, use ISAN 0x06',            decodeString],
  0x06: ['ISAN',                                           decodeString],
  0x07: ['TID',                                            decodeString],
  0x08: ['AiringID',                                       decodeAirid],
  0x09: ['ADI',                                            decodeString],
  0x0A: ['EIDR',                                           decodeEidr],
  0x0B: ['ATSC',                                           decodeAtsc],
  0x0C: ['MPU',                                            decodeMpu],
  0x0D: ['MID',                                            decodeMid],
  0x0E: ['ADS Info',                                       decodeString],
  0x0F: ['URI',                                            decodeString],
  0x10: ['UUID',                                           decodeUuid],
  0x11: ['SCR',                                            decodeString],
  0xFD: ['Unknown',                                        decodeString],
};

/** Decode a single UPID from the bit reader. */
export function decodeUpid(bitbin: Bitn, upidType: number, upidLength: number): UpidResult {
  const bitLength = upidLength * 8;
  const entry = upidMap[upidType] ?? ['Unknown', decodeString];
  const [upidTypeName, decoderFn] = entry;

  let upidValue: unknown;
  if (bitLength > 0 && bitbin.idx >= bitLength) {
    upidValue = decoderFn(bitbin, upidType, bitLength);
  } else {
    upidValue = null;
  }

  return { upidType, upidTypeName, upidLength, upidValue };
}
