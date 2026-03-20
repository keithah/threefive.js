/**
 * stream.test.ts
 *
 * Tests for stream-types, packet-data, Stream, Segment, and id3-pts.
 */

import { describe, it, expect } from 'vitest';
import { streamTypeMap } from '../src/stream-types.js';
import { PacketData } from '../src/packet-data.js';
import { Stream } from '../src/stream.js';
import { Segment } from '../src/segment.js';

// ---------------------------------------------------------------------------
// streamTypeMap
// ---------------------------------------------------------------------------
describe('streamTypeMap — static entries', () => {
  it('0x86 → SCTE-35', () => {
    expect(streamTypeMap[0x86]).toBe('SCTE-35');
  });

  it('0x0F → contains AAC', () => {
    expect(streamTypeMap[0x0f]).toContain('AAC');
  });

  it('0x15 → ID3', () => {
    expect(streamTypeMap[0x15]).toBe('ID3');
  });

  it('0x06 → MPEG-2 binary data (static entry, not range-expanded)', () => {
    expect(streamTypeMap[0x06]).toBe('MPEG-2 binary data');
  });
});

describe('streamTypeMap — range-expanded Reserved entries', () => {
  it('0x22 → Reserved', () => {
    expect(streamTypeMap[0x22]).toBe('Reserved');
  });

  it('0x30 → Reserved (mid-range)', () => {
    expect(streamTypeMap[0x30]).toBe('Reserved');
  });

  it('0x7D → Reserved (near top of range)', () => {
    expect(streamTypeMap[0x7d]).toBe('Reserved');
  });
});

describe('streamTypeMap — range-expanded Private entries', () => {
  it('0x88 → Private', () => {
    expect(streamTypeMap[0x88]).toBe('Private');
  });

  it('0x92 → Private', () => {
    expect(streamTypeMap[0x92]).toBe('Private');
  });

  it('0xA0 → Private (mid-range)', () => {
    expect(streamTypeMap[0xa0]).toBe('Private');
  });
});

// ---------------------------------------------------------------------------
// PacketData
// ---------------------------------------------------------------------------
describe('PacketData — construction', () => {
  it('stores pid and program from constructor', () => {
    const pd = new PacketData(256, 1);
    expect(pd.pid).toBe(256);
    expect(pd.program).toBe(1);
  });

  it('initialises pcr and pts to null', () => {
    const pd = new PacketData(256, 1);
    expect(pd.pcr).toBeNull();
    expect(pd.pts).toBeNull();
  });
});

describe('PacketData.mkPts', () => {
  it('sets pts to 1.0 when table has 90000 ticks for the program', () => {
    const pd = new PacketData(256, 1);
    pd.mkPts({ 1: 90000 });
    expect(pd.pts).toBe(1.0);
  });

  it('leaves pts as null when program key is missing', () => {
    const pd = new PacketData(256, 1);
    pd.mkPts({ 2: 90000 });
    expect(pd.pts).toBeNull();
  });

  it('rounds to 6 decimal places', () => {
    const pd = new PacketData(256, 1);
    pd.mkPts({ 1: 123456789 });
    // 123456789 / 90000 = 1371.742100
    expect(pd.pts).toBe(1371.7421);
  });
});

describe('PacketData.mkPcr', () => {
  it('sets pcr to 3.0 when table has 270000 ticks for the program', () => {
    const pd = new PacketData(256, 1);
    pd.mkPcr({ 1: 270000 });
    expect(pd.pcr).toBe(3.0);
  });

  it('leaves pcr as null when program key is missing', () => {
    const pd = new PacketData(256, 1);
    pd.mkPcr({ 2: 270000 });
    expect(pd.pcr).toBeNull();
  });
});

// ===========================================================================
// Fixture builders for Stream / Segment tests
// ===========================================================================

const SYNC_BYTE   = 0x47;
const PACKET_SIZE = 188;

/**
 * Build a 188-byte TS packet.
 * @param pid   13-bit PID
 * @param payload  up to 184 bytes of section/PES data
 * @param opts  pusi: set payload_unit_start_indicator
 */
function buildTsPacket(
  pid: number,
  payload: Uint8Array,
  opts: { pusi?: boolean } = {}
): Uint8Array {
  const pkt = new Uint8Array(PACKET_SIZE);
  pkt[0] = SYNC_BYTE;
  pkt[1] = (opts.pusi ? 0x40 : 0x00) | ((pid >> 8) & 0x1F);
  pkt[2] = pid & 0xFF;
  pkt[3] = 0x10; // payload-only adaptation_field_control
  const maxPayload = PACKET_SIZE - 4;
  pkt.set(payload.subarray(0, maxPayload), 4);
  return pkt;
}

/**
 * Build a minimal PAT section pointing to one PMT PID.
 * Returns only the section bytes (no pointer field) — caller wraps into packet payload.
 * Layout after pointer(0x00):
 *   [0] table_id=0x00
 *   [1-2] section_syntax(1) + 0 + reserved(11) + section_length(12)
 *   section_length = 5 header + 4 program entry + 4 CRC = 13
 *   [3-4] transport_stream_id = 0x0001
 *   [5]   reserved(2) + version(5) + current(1) = 0xC1
 *   [6]   section_number = 0
 *   [7]   last_section_number = 0
 *   [8-9] program_number = 0x0001
 *   [10-11] reserved(3) + pmt_pid(13)
 *   [12-15] CRC32 placeholder
 */
function buildPATSection(pmtPid: number): Uint8Array {
  const data = new Uint8Array(17); // pointer(1) + 16 bytes
  let i = 0;
  data[i++] = 0x00;       // pointer field
  data[i++] = 0x00;       // table_id = PAT
  data[i++] = 0xB0;       // section_syntax_indicator | reserved | section_length hi
  data[i++] = 0x0D;       // section_length lo = 13
  data[i++] = 0x00;       // transport_stream_id hi
  data[i++] = 0x01;       // transport_stream_id lo
  data[i++] = 0xC1;       // reserved | version | current
  data[i++] = 0x00;       // section_number
  data[i++] = 0x00;       // last_section_number
  data[i++] = 0x00;       // program_number hi
  data[i++] = 0x01;       // program_number lo = 1
  data[i++] = 0xE0 | ((pmtPid >> 8) & 0x1F); // reserved | pmt_pid hi
  data[i++] = pmtPid & 0xFF;                  // pmt_pid lo
  // CRC32 placeholder (4 bytes, not validated)
  data[i++] = 0x00;
  data[i++] = 0x00;
  data[i++] = 0x00;
  data[i++] = 0x00;
  return data;
}

/**
 * Build a minimal PMT section with one elementary stream entry.
 * @param pcrPid    PCR PID (can equal scte35Pid for simplicity)
 * @param streams   array of { pid, type } elementary stream entries
 * program_number fixed at 1.
 */
function buildPMTSection(
  pcrPid: number,
  streams: Array<{ pid: number; type: number }>
): Uint8Array {
  // Fixed header size: 12 bytes (pointer+1, table_id+1, seclen+2, prgm+2, flags+1, secnum+1, lastnum+1, pcrpid+2, proginfolen+2)
  // Each stream entry: 5 bytes
  // CRC: 4 bytes
  const headerSize = 13; // 5 for seclen coverage (prgm..proginfolen) + 4 CRC
  const streamBytes = streams.length * 5;
  // section_length = 9 (from prgm to end) + streamBytes + 4 CRC
  const seclen = 9 + streamBytes + 4;

  const data = new Uint8Array(1 + 3 + seclen); // pointer + table_id + seclen_bytes + rest
  let i = 0;
  data[i++] = 0x00;                       // pointer field
  data[i++] = 0x02;                       // table_id = PMT
  data[i++] = 0xB0 | ((seclen >> 8) & 0x0F); // section_syntax + reserved + seclen hi
  data[i++] = seclen & 0xFF;              // seclen lo
  data[i++] = 0x00;                       // program_number hi
  data[i++] = 0x01;                       // program_number lo = 1
  data[i++] = 0xC1;                       // reserved | version | current
  data[i++] = 0x00;                       // section_number
  data[i++] = 0x00;                       // last_section_number
  data[i++] = 0xE0 | ((pcrPid >> 8) & 0x1F); // reserved | pcr_pid hi
  data[i++] = pcrPid & 0xFF;              // pcr_pid lo
  data[i++] = 0xF0;                       // reserved | program_info_length hi = 0
  data[i++] = 0x00;                       // program_info_length lo = 0
  for (const s of streams) {
    data[i++] = s.type;                        // stream_type
    data[i++] = 0xE0 | ((s.pid >> 8) & 0x1F); // reserved | el_pid hi
    data[i++] = s.pid & 0xFF;                  // el_pid lo
    data[i++] = 0xF0;                          // reserved | es_info_length hi = 0
    data[i++] = 0x00;                          // es_info_length lo = 0
  }
  // CRC32 placeholder
  data[i++] = 0x00;
  data[i++] = 0x00;
  data[i++] = 0x00;
  data[i++] = 0x00;

  // Silence unused variable warning — headerSize is only here for documentation
  void headerSize;

  return data;
}

/**
 * Known SCTE-35 splice_null section bytes (from cue.test.ts).
 * table_id=0xfc, section_length=0x11 (17), total=20 bytes
 */
const SPLICE_NULL_BYTES = new Uint8Array([
  0xfc, 0x30, 0x11,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0xff, 0xf0, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00,
  0x41, 0xf2, 0xc2, 0xd4,
]);

/**
 * Build a minimal 3-packet MPEGTS stream: PAT + PMT + one SCTE-35 packet.
 * Returns a 564-byte Uint8Array (3 × 188).
 */
function buildMinimalTs(pmtPid: number, scte35Pid: number, scte35Bytes: Uint8Array): Uint8Array {
  const pat = buildTsPacket(0,        buildPATSection(pmtPid),   { pusi: true });
  const pmt = buildTsPacket(pmtPid,   buildPMTSection(scte35Pid, [{ pid: scte35Pid, type: 0x86 }]), { pusi: true });
  const s35 = buildTsPacket(scte35Pid, scte35Bytes,              { pusi: true });

  const out = new Uint8Array(PACKET_SIZE * 3);
  out.set(pat, 0);
  out.set(pmt, PACKET_SIZE);
  out.set(s35, PACKET_SIZE * 2);
  return out;
}

// ===========================================================================
// Stream tests
// ===========================================================================

const PMT_PID   = 0x100;
const SCTE35_PID = 0x200;

describe('Stream.demux — edge cases', () => {
  it('returns [] for empty buffer', () => {
    expect(new Stream().demux(new Uint8Array(0))).toEqual([]);
  });

  it('returns [] for buffer shorter than one packet', () => {
    expect(new Stream().demux(new Uint8Array(100))).toEqual([]);
  });

  it('returns [] when no sync byte present', () => {
    const noSync = new Uint8Array(PACKET_SIZE * 2);
    // all zeros — no 0x47 sync byte
    expect(new Stream().demux(noSync)).toEqual([]);
  });

  it('returns [] for 3-byte buffer (no sync)', () => {
    expect(new Stream().demux(new Uint8Array([0x00, 0x01, 0x02]))).toEqual([]);
  });
});

describe('Stream.demux — minimal PAT+PMT+SCTE-35 fixture', () => {
  const fixture = buildMinimalTs(PMT_PID, SCTE35_PID, SPLICE_NULL_BYTES);

  it('returns 1 cue from PAT+PMT+SCTE35 fixture', () => {
    const cues = new Stream().demux(fixture);
    expect(cues.length).toBeGreaterThanOrEqual(1);
  });

  it('returned cue has spliceCommandType === 0 (SpliceNull)', () => {
    const cues = new Stream().demux(fixture);
    expect(cues[0].infoSection.spliceCommandType).toBe(0);
  });

  it('cue.packetData.pid matches the SCTE-35 PID in the fixture', () => {
    const cues = new Stream().demux(fixture);
    expect(cues[0].packetData).not.toBeNull();
    expect(cues[0].packetData?.pid).toBe(SCTE35_PID);
  });

  it('cue.packetData.program matches program number 1 from PMT', () => {
    const cues = new Stream().demux(fixture);
    expect(cues[0].packetData?.program).toBe(1);
  });
});

describe('Stream.demux — multi-packet SCTE-35 spanning', () => {
  it('assembles a SCTE-35 section split across two TS packets', () => {
    // Split SPLICE_NULL_BYTES into two halves
    const mid = Math.floor(SPLICE_NULL_BYTES.length / 2);
    const part1 = SPLICE_NULL_BYTES.slice(0, mid);
    const part2 = SPLICE_NULL_BYTES.slice(mid);

    const pat  = buildTsPacket(0,         buildPATSection(PMT_PID),   { pusi: true });
    const pmt  = buildTsPacket(PMT_PID,   buildPMTSection(SCTE35_PID, [{ pid: SCTE35_PID, type: 0x86 }]), { pusi: true });
    // First SCTE-35 packet: PUSI set, contains first half
    const s1   = buildTsPacket(SCTE35_PID, part1, { pusi: true });
    // Second SCTE-35 packet: PUSI clear, contains remainder
    const s2   = buildTsPacket(SCTE35_PID, part2, { pusi: false });

    const buf = new Uint8Array(PACKET_SIZE * 4);
    buf.set(pat, 0);
    buf.set(pmt, PACKET_SIZE);
    buf.set(s1,  PACKET_SIZE * 2);
    buf.set(s2,  PACKET_SIZE * 3);

    const cues = new Stream().demux(buf);
    expect(cues.length).toBeGreaterThanOrEqual(1);
    expect(cues[0].infoSection.spliceCommandType).toBe(0);
  });
});

// ===========================================================================
// Segment tests
// ===========================================================================

describe('Segment.decode — shape', () => {
  it('returns { cues, ptsStart, ptsEnd, duration } from minimal fixture', () => {
    const fixture = buildMinimalTs(PMT_PID, SCTE35_PID, SPLICE_NULL_BYTES);
    const result = new Segment().decode(fixture);
    expect(result).toHaveProperty('cues');
    expect(result).toHaveProperty('ptsStart');
    expect(result).toHaveProperty('ptsEnd');
    expect(result).toHaveProperty('duration');
    expect(Array.isArray(result.cues)).toBe(true);
  });

  it('cues.length >= 1 from PAT+PMT+SCTE35 fixture', () => {
    const fixture = buildMinimalTs(PMT_PID, SCTE35_PID, SPLICE_NULL_BYTES);
    const { cues } = new Segment().decode(fixture);
    expect(cues.length).toBeGreaterThanOrEqual(1);
  });

  it('ptsStart is null when no PES PTS is present in the segment', () => {
    const fixture = buildMinimalTs(PMT_PID, SCTE35_PID, SPLICE_NULL_BYTES);
    const { ptsStart } = new Segment().decode(fixture);
    // Our minimal fixture has no PES packets, so PTS cannot be extracted
    expect(ptsStart).toBeNull();
  });
});

describe('Segment.decode — PTS extraction', () => {
  /**
   * Build a fake PES packet with a known PTS value embedded.
   * PTS = 90000 ticks = 1.0 seconds.
   * PES header layout (ISO 13818-1):
   *   [0-2]  start code prefix 0x000001
   *   [3]    stream_id = 0xE0 (video)
   *   [4-5]  PES_packet_length = 0 (unbounded)
   *   [6]    0x80 (marker) | flags = 0x80
   *   [7]    PTS_DTS_flags = 0x80 (PTS present)
   *   [8]    PES_header_data_length = 5
   *   [9-13] PTS (5 bytes, 33-bit value encoded)
   */
  function buildPESWithPts(pts: number): Uint8Array {
    const pes = new Uint8Array(184);
    pes[0] = 0x00; pes[1] = 0x00; pes[2] = 0x01; // start code prefix
    pes[3] = 0xE0;  // stream_id (video)
    pes[4] = 0x00; pes[5] = 0x00; // PES packet length = 0
    pes[6] = 0x80;  // marker bits
    pes[7] = 0x80;  // PTS_DTS_flags = PTS present
    pes[8] = 0x05;  // PES header data length = 5

    // PTS encoding: 0010 PTS[32..30] 1 PTS[29..15] 1 PTS[14..0] 1
    // For pts = 90000 = 0x15F90
    const p32_30 = (pts >> 30) & 0x07;
    const p29_15 = (pts >> 15) & 0x7FFF;
    const p14_0  = pts & 0x7FFF;
    pes[9]  = 0x21 | (p32_30 << 1);        // 0010 | PTS[32..30] | marker
    pes[10] = (p29_15 >> 7) & 0xFF;
    pes[11] = ((p29_15 & 0x7F) << 1) | 0x01;
    pes[12] = (p14_0 >> 7) & 0xFF;
    pes[13] = ((p14_0 & 0x7F) << 1) | 0x01;

    return pes;
  }

  it('ptsStart is a number when a PES packet with PTS is present', () => {
    const pesPts = 90000; // 1.0 seconds in 90k ticks
    const videoPid = 0x101;

    // Build a TS stream: PAT → PMT (video 0x1B + SCTE-35 0x86) → video PES → SCTE-35
    const pmt = buildTsPacket(
      PMT_PID,
      buildPMTSection(videoPid, [
        { pid: videoPid, type: 0x1B },
        { pid: SCTE35_PID, type: 0x86 },
      ]),
      { pusi: true }
    );
    const pat    = buildTsPacket(0,         buildPATSection(PMT_PID), { pusi: true });
    const video  = buildTsPacket(videoPid,  buildPESWithPts(pesPts),  { pusi: true });
    const scte35 = buildTsPacket(SCTE35_PID, SPLICE_NULL_BYTES,        { pusi: true });

    const buf = new Uint8Array(PACKET_SIZE * 4);
    buf.set(pat,    0);
    buf.set(pmt,    PACKET_SIZE);
    buf.set(video,  PACKET_SIZE * 2);
    buf.set(scte35, PACKET_SIZE * 3);

    const { ptsStart } = new Segment().decode(buf);
    expect(typeof ptsStart).toBe('number');
    expect(ptsStart).toBeCloseTo(1.0, 3);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// extractAacPts
// ─────────────────────────────────────────────────────────────────────────────

import { extractAacPts } from '../src/id3-pts.js';

const ROLLOVER = 95443.717678;

describe('extractAacPts', () => {
  it('float-string path: ASCII "8100000" → 90.0 seconds', () => {
    // 8100000 / 90000 = 90.0
    const bytes = new TextEncoder().encode('8100000');
    const result = extractAacPts(bytes);
    expect(result).toBeCloseTo(90.0, 6);
  });

  it('big-endian path: 8-byte encoding of 90000 ticks → 1.0 second', () => {
    // 90000 = 0x00000000_00015F90
    const buf = new ArrayBuffer(8);
    const view = new DataView(buf);
    view.setUint32(0, 0x00000000, false); // high word
    view.setUint32(4, 0x00015F90, false); // low word = 90000
    const result = extractAacPts(new Uint8Array(buf));
    expect(result).toBeCloseTo(1.0, 6);
  });

  it('rollover path: 2^33 ticks as ASCII → result < ROLLOVER and ≈ 0', () => {
    const ticks = String(2 ** 33);
    const bytes = new TextEncoder().encode(ticks);
    const result = extractAacPts(bytes);
    expect(result).not.toBeNull();
    expect(result!).toBeGreaterThanOrEqual(0);
    expect(result!).toBeLessThan(ROLLOVER);
    // 2^33 / 90000 mod ROLLOVER ≈ 0 (exactly one rollover period)
    expect(result!).toBeCloseTo(0, 3);
  });

  it('returns null for empty input', () => {
    expect(extractAacPts(new Uint8Array(0))).toBeNull();
  });

  it('returns null for 2-byte non-ASCII input (not 8 bytes)', () => {
    // 0x00 0x01 — stripped becomes [0x01], not valid float-string; not 8 bytes
    expect(extractAacPts(new Uint8Array([0x00, 0x01]))).toBeNull();
  });
});
