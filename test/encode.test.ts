import { describe, it, expect } from 'vitest';
import { Cue } from '../src/cue.js';
import { Bitn, NBin } from '../src/bitn.js';
import { crc32, crc32hex } from '../src/crc.js';
import { mkSpliceNull, mkTimeSignal, mkSpliceInsert } from '../src/encode.js';
import { SpliceNull, TimeSignal, SpliceInsert } from '../src/commands.js';

// ── Fixtures (from cue.test.ts) ───────────────────────────────────────────────

const TIME_SIGNAL_B64 =
  '/DAvAAAAAAAA///wBQb+dGKQoAAZAhdDVUVJSAAAjn+fCAgAAAAALKChijUCAKnMZ1g=';

// Decode base64 to Uint8Array
function b64ToBytes(b64: string): Uint8Array {
  let padded = b64;
  while (padded.length % 4 !== 0) padded += '=';
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ── CRC-32 ────────────────────────────────────────────────────────────────────

describe('crc32', () => {
  it('computes correct CRC for TIME_SIGNAL_B64 fixture', () => {
    const data = b64ToBytes(TIME_SIGNAL_B64);
    // Last 4 bytes are the stored CRC: 0xa9cc6758
    const payload = data.slice(0, -4);
    const lastFour = data.slice(-4);
    const expected = (lastFour[0] << 24 | lastFour[1] << 16 | lastFour[2] << 8 | lastFour[3]) >>> 0;
    expect(crc32(payload)).toBe(expected);
    expect(crc32(payload)).toBe(0xa9cc6758);
  });

  it('crc32hex formats as 0x + 8 lowercase hex chars', () => {
    const result = crc32hex(0xa9cc6758);
    expect(result).toBe('0xa9cc6758');
    expect(result).toMatch(/^0x[0-9a-f]{8}$/);
  });

  it('crc32hex pads short values with leading zeros', () => {
    // e.g. 0x00000001 should pad to 8 digits
    expect(crc32hex(1)).toBe('0x00000001');
  });
});

// ── NBin ──────────────────────────────────────────────────────────────────────

describe('NBin', () => {
  it('addInt + toBytes round-trips 8-bit value with Bitn', () => {
    // Encode 0b10110010 as two nibbles: 0b1011 (4 bits) then 0b0010 (4 bits)
    const nb = new NBin();
    nb.addInt(0b1011, 4);
    nb.addInt(0b0010, 4);
    const bytes = nb.toBytes();
    expect(bytes).toHaveLength(1);
    expect(bytes[0]).toBe(0b10110010);
    // Round-trip with Bitn
    const bitn = new Bitn(bytes);
    expect(bitn.asInt(4)).toBe(0b1011);
    expect(bitn.asInt(4)).toBe(0b0010);
  });

  it('addFlag works correctly', () => {
    const nb = new NBin();
    nb.addFlag(true);
    nb.addFlag(false);
    nb.addFlag(true);
    nb.addFlag(true);
    nb.addFlag(false);
    nb.addFlag(true);
    nb.addFlag(false);
    nb.addFlag(false);
    const bytes = nb.toBytes();
    expect(bytes[0]).toBe(0b10110100);
  });

  it('add90k round-trips 33-bit PTS value', () => {
    const pts = 21695.740089;
    const nb = new NBin();
    nb.add90k(pts, 33);
    const bytes = nb.toBytes();
    // 33 bits = 5 bytes (with 7 bits padding in last byte)
    expect(bytes).toHaveLength(5);
    // Decode with Bitn — 33-bit value should give back ~pts * 90000
    const bitn = new Bitn(bytes);
    const ticks = bitn.asInt(33);
    expect(ticks / 90000).toBeCloseTo(pts, 3);
  });

  it('reserve fills with 1-bits', () => {
    const nb = new NBin();
    nb.reserve(8);
    const bytes = nb.toBytes();
    expect(bytes[0]).toBe(0xFF);
  });

  it('zeroed fills with 0-bits', () => {
    const nb = new NBin();
    nb.zeroed(8);
    const bytes = nb.toBytes();
    expect(bytes[0]).toBe(0x00);
  });

  it('forward fills with 1-bits (same as reserve)', () => {
    const nb = new NBin();
    nb.forward(4);
    nb.zeroed(4);
    const bytes = nb.toBytes();
    expect(bytes[0]).toBe(0xF0);
  });

  it('handles multi-byte output for non-octet-aligned writes', () => {
    const nb = new NBin();
    nb.addInt(0xFF, 7);   // 7 bits of 1s
    nb.addInt(0x00, 9);   // 9 bits of 0s  → total 16 bits = 2 bytes
    const bytes = nb.toBytes();
    expect(bytes).toHaveLength(2);
    // 1111111_0 00000000 → 0xFE 0x00
    expect(bytes[0]).toBe(0xFE);
    expect(bytes[1]).toBe(0x00);
  });
});

// ── mkSpliceNull ──────────────────────────────────────────────────────────────

describe('mkSpliceNull', () => {
  it('round-trips: decode of encode produces SpliceNull command', () => {
    const cue = mkSpliceNull();
    expect(cue.bites).toBeTruthy();
    const b64 = cue.encode();
    expect(typeof b64).toBe('string');
    expect(b64.length).toBeGreaterThan(0);
    const decoded = new Cue(b64);
    expect(decoded.command).toBeInstanceOf(SpliceNull);
    expect(decoded.infoSection.spliceCommandType).toBe(0);
  });

  it('encodes to a valid SCTE-35 section (tableId = 0xfc)', () => {
    const cue = mkSpliceNull();
    const decoded = new Cue(cue.encode());
    expect(decoded.infoSection.tableId).toBe('0xfc');
  });
});

// ── mkTimeSignal ──────────────────────────────────────────────────────────────

describe('mkTimeSignal', () => {
  it('round-trips pts_time close to input', () => {
    const pts = 21695.740089;
    const cue = mkTimeSignal(pts);
    const decoded = new Cue(cue.encode());
    expect(decoded.command).toBeInstanceOf(TimeSignal);
    const ts = decoded.command as TimeSignal;
    expect(ts.timeSpecifiedFlag).toBe(true);
    expect(ts.ptsTime).toBeCloseTo(pts, 3);
  });

  it('without pts: timeSpecifiedFlag is false', () => {
    const cue = mkTimeSignal();
    const decoded = new Cue(cue.encode());
    expect(decoded.command).toBeInstanceOf(TimeSignal);
    const ts = decoded.command as TimeSignal;
    expect(ts.timeSpecifiedFlag).toBe(false);
    expect(ts.ptsTime).toBeNull();
  });
});

// ── mkSpliceInsert ────────────────────────────────────────────────────────────

describe('mkSpliceInsert', () => {
  it('round-trips out_of_network_indicator and splice_event_id', () => {
    const cue = mkSpliceInsert(0x1234, undefined, undefined, true);
    const decoded = new Cue(cue.encode());
    expect(decoded.command).toBeInstanceOf(SpliceInsert);
    const si = decoded.command as SpliceInsert;
    expect(si.outOfNetworkIndicator).toBe(true);
    expect(si.spliceEventId).toBe(0x1234);
    expect(si.spliceImmediateFlag).toBe(true);  // no pts → immediate
  });

  it('round-trips pts_time when provided', () => {
    const pts = 12345.678;
    const cue = mkSpliceInsert(0x5678, pts, undefined, false);
    const decoded = new Cue(cue.encode());
    const si = decoded.command as SpliceInsert;
    expect(si.timeSpecifiedFlag).toBe(true);
    expect(si.ptsTime).toBeCloseTo(pts, 3);
    expect(si.spliceImmediateFlag).toBe(false);
  });

  it('round-trips break_duration when provided', () => {
    const duration = 30.5;
    const cue = mkSpliceInsert(0xABCD, 10000, duration, true);
    const decoded = new Cue(cue.encode());
    const si = decoded.command as SpliceInsert;
    expect(si.durationFlag).toBe(true);
    expect(si.breakDuration).toBeCloseTo(duration, 3);
    expect(si.breakAutoReturn).toBe(true);
  });

  it('out=false gives CUE-IN (out_of_network=false)', () => {
    const cue = mkSpliceInsert(1, undefined, undefined, false);
    const decoded = new Cue(cue.encode());
    const si = decoded.command as SpliceInsert;
    expect(si.outOfNetworkIndicator).toBe(false);
  });
});
