/**
 * stream.ts
 *
 * MPEGTS demux engine — port of threefive/stream.py (demux path only).
 * Parses PAT → PMT → SCTE-35 section(s), assembles multi-packet spans,
 * tracks PTS/PCR, and returns decoded Cue instances.
 */

import { Cue } from './cue.js';
import { PacketData } from './packet-data.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const PACKET_SIZE = 188;
const SYNC_BYTE   = 0x47;
const PAT_PID     = 0;
const SCTE35_TID  = 0xfc;
const SCTE35_PES_START = new Uint8Array([0x00, 0x00, 0x01, 0xfc]);

// ── Internal state interfaces ─────────────────────────────────────────────────

interface Pids {
  scte35:      Set<number>;
  maybeScte35: Set<number>;
  pmt:         Set<number>;
  pcr:         Set<number>;
}

interface Maps {
  pidPrgm:  Record<number, number>;
  prgmPts:  Record<number, number>;
  prgmPcr:  Record<number, number>;
  prgmStart: Record<number, number>;
  partial:  Record<number, Uint8Array>;
}

// ── Stream ────────────────────────────────────────────────────────────────────

export class Stream {
  protected pids: Pids;
  protected maps: Maps;

  constructor() {
    this.pids = {
      scte35:      new Set(),
      maybeScte35: new Set(),
      pmt:         new Set(),
      pcr:         new Set(),
    };
    this.maps = {
      pidPrgm:   {},
      prgmPts:   {},
      prgmPcr:   {},
      prgmStart: {},
      partial:   {},
    };
  }

  /**
   * demux parses raw MPEGTS bytes and returns all decoded SCTE-35 Cue instances.
   * Returns [] on empty / unsynced input.
   */
  demux(data: Uint8Array): Cue[] {
    if (data.length < PACKET_SIZE) return [];

    // Find sync: look for two consecutive sync bytes PACKET_SIZE apart
    let syncOffset = -1;
    for (let i = 0; i <= data.length - PACKET_SIZE * 2; i++) {
      if (data[i] === SYNC_BYTE && data[i + PACKET_SIZE] === SYNC_BYTE) {
        syncOffset = i;
        break;
      }
    }
    // Fallback: single packet check
    if (syncOffset === -1) {
      if (data[0] === SYNC_BYTE && data.length >= PACKET_SIZE) {
        syncOffset = 0;
      } else {
        return [];
      }
    }

    const cues: Cue[] = [];
    for (let offset = syncOffset; offset + PACKET_SIZE <= data.length; offset += PACKET_SIZE) {
      const pkt = data.subarray(offset, offset + PACKET_SIZE);
      if (pkt[0] !== SYNC_BYTE) continue;
      const cue = this._parsePacket(pkt);
      if (cue !== null) cues.push(cue);
    }
    return cues;
  }

  // ── Packet dispatch ─────────────────────────────────────────────────────────

  _parsePacket(pkt: Uint8Array): Cue | null {
    const pid  = ((pkt[1] & 0x1F) << 8) | pkt[2];
    const pusi = (pkt[1] & 0x40) !== 0;

    const payload = this._getPayload(pkt);

    if (pid === PAT_PID) {
      this._parsePAT(payload);
      return null;
    }

    if (this.pids.pmt.has(pid)) {
      this._parsePMT(payload, pid);
      return null;
    }

    // PCR is tracked on packets with the adaptation field PCR flag
    if (this.pids.pcr.has(pid)) {
      if (pusi) {
        this._parsePcr(pkt, pid);
      }
    }

    // PTS extracted when PUSI is set
    if (pusi) {
      this._parsePts(pkt, pid);
    }

    if (this.pids.scte35.has(pid) || this.pids.maybeScte35.has(pid)) {
      return this._parseScte35(pkt, pid);
    }

    return null;
  }

  // ── Payload extraction ──────────────────────────────────────────────────────

  _getPayload(pkt: Uint8Array): Uint8Array {
    const afc = (pkt[3] >> 4) & 3;
    if (afc === 0x01) {
      // Payload only
      return pkt.slice(4);
    }
    if (afc === 0x03) {
      // Adaptation field + payload
      const afl = pkt[4];
      return pkt.slice(5 + afl);
    }
    return new Uint8Array(0);
  }

  // ── PAT parsing ─────────────────────────────────────────────────────────────

  _parsePAT(payload: Uint8Array): void {
    if (payload.length < 9) return;
    // pointer field at payload[0] — skip to table start
    const pointer = payload[0];
    const pay = payload.slice(1 + pointer);
    if (pay.length < 9) return;
    // pay[0] = table_id, pay[1-2] = section syntax + section_length
    const seclen = ((pay[1] & 0x0F) << 8) | pay[2];
    if (pay.length < seclen + 3) return;

    // Program entries start at pay[8] (after 8-byte header), 4 bytes each
    // seclen counts from pay[3] onward; subtract 5 for header remainder (pay[3..7])
    let remaining = seclen - 5;
    let idx = 8;
    while (remaining > 4) {
      const programNumber = (pay[idx] << 8) | pay[idx + 1];
      if (programNumber > 0) {
        const pmtPid = ((pay[idx + 2] & 0x1F) << 8) | pay[idx + 3];
        this.pids.pmt.add(pmtPid);
      }
      remaining -= 4;
      idx += 4;
    }
  }

  // ── PMT parsing ─────────────────────────────────────────────────────────────

  _parsePMT(payload: Uint8Array, _pid: number): void {
    if (payload.length < 12) return;
    // pointer field
    const pointer = payload[0];
    const pay = payload.slice(1 + pointer);
    if (pay.length < 12) return;
    // pay[0]=table_id, pay[1-2]=section_length
    if (pay[0] !== 0x02) return;  // must be PMT TID
    const seclen = ((pay[1] & 0x0F) << 8) | pay[2];
    if (pay.length < seclen + 3) return;

    const programNumber = (pay[3] << 8) | pay[4];
    if (programNumber === 0) return;

    const pcrPid = ((pay[8] & 0x1F) << 8) | pay[9];
    this.pids.pcr.add(pcrPid);
    this.maps.pidPrgm[pcrPid] = programNumber;

    const proginfolen = ((pay[10] & 0x0F) << 8) | pay[11];
    let idx = 12 + proginfolen;
    // si_len = seclen - (9 + proginfolen), end_idx excludes 4-byte CRC
    const siLen = seclen - (9 + proginfolen);
    const endIdx = idx + siLen - 4;

    while (idx + 5 <= endIdx) {
      const streamType = pay[idx];
      const elPid = ((pay[idx + 1] & 0x1F) << 8) | pay[idx + 2];
      const eiLen = ((pay[idx + 3] & 0x0F) << 8) | pay[idx + 4];
      this._setScte35Pids(elPid, streamType);
      this.maps.pidPrgm[elPid] = programNumber;
      idx += 5 + eiLen;
    }
  }

  _setScte35Pids(pid: number, streamType: number): void {
    if (streamType === 0x86) {
      this.pids.scte35.add(pid);
    } else if (streamType === 0x06) {
      this.pids.maybeScte35.add(pid);
    }
  }

  // ── PTS / PCR tracking ──────────────────────────────────────────────────────

  _parsePts(pkt: Uint8Array, pid: number): void {
    const payload = this._getPayload(pkt);
    if (payload.length <= 13) return;
    // PTS flag at payload[7] bit 7
    if (!(payload[7] & 0x80)) return;
    // 33-bit PTS from 5 bytes starting at payload[9]
    const pts = ((payload[9] & 0x0E) << 29) |
                (payload[10] << 22) |
                ((payload[11] >> 1) << 15) |
                (payload[12] << 7) |
                (payload[13] >> 1);
    const program = this.maps.pidPrgm[pid];
    if (program === undefined) return;
    this.maps.prgmPts[program] = pts;
    if (!(program in this.maps.prgmStart)) {
      this.maps.prgmStart[program] = pts;
    }
  }

  _parsePcr(pkt: Uint8Array, pid: number): void {
    // Adaptation field flag: pkt[3] & 0x20
    if (!(pkt[3] & 0x20)) return;
    if (pkt.length < 11) return;
    const pcr = (pkt[6] << 25) |
                (pkt[7] << 17) |
                (pkt[8] << 9)  |
                (pkt[9] << 1)  |
                (pkt[10] >> 7);
    const program = this.maps.pidPrgm[pid];
    if (program === undefined) return;
    this.maps.prgmPcr[program] = pcr;
  }

  // ── SCTE-35 assembly ────────────────────────────────────────────────────────

  _parseScte35(pkt: Uint8Array, pid: number): Cue | null {
    let pay = this._getPayload(pkt);
    if (pay.length === 0) return null;

    // Strip PES header if present (0x00 0x00 0x01 0xfc prefix)
    const pesIdx = _indexOf(pay, SCTE35_PES_START);
    if (pesIdx !== -1) {
      // advance past the 4-byte start code
      const afterStart = pay.slice(pesIdx + 4);
      // skip PES header: 4 bytes of flags/lengths + pesHeaderLen
      if (afterStart.length >= 5) {
        const pesHeaderLen = afterStart[4];
        pay = afterStart.slice(5 + pesHeaderLen);
      } else {
        pay = afterStart;
      }
    }

    // Find 0xfc start byte (SCTE35_TID)
    const fcIdx = pay.indexOf(SCTE35_TID);
    if (fcIdx === -1) {
      // For maybeScte35 PIDs, drop if no 0xfc marker
      if (this.pids.maybeScte35.has(pid)) {
        this.pids.maybeScte35.delete(pid);
      }
      return null;
    }
    pay = pay.slice(fcIdx);

    // Accumulate partial from previous packet
    if (pid in this.maps.partial) {
      const prev = this.maps.partial[pid];
      delete this.maps.partial[pid];
      const merged = new Uint8Array(prev.length + pay.length);
      merged.set(prev);
      merged.set(pay, prev.length);
      pay = merged;
    }

    if (pay.length < 3) {
      this.maps.partial[pid] = pay;
      return null;
    }

    const seclen = ((pay[1] & 0x0F) << 8) | pay[2];
    const needed = seclen + 3;

    if (pay.length < needed) {
      this.maps.partial[pid] = pay;
      return null;
    }

    const sectionBytes = pay.slice(0, needed);
    try {
      const cue = new Cue(sectionBytes);
      cue.packetData = this._mkPacketData(pid);
      return cue;
    } catch {
      return null;
    }
  }

  _mkPacketData(pid: number): PacketData {
    const program = this.maps.pidPrgm[pid] ?? 0;
    const pd = new PacketData(pid, program);
    pd.mkPcr(this.maps.prgmPcr);
    pd.mkPts(this.maps.prgmPts);
    return pd;
  }

  // ── Utility ─────────────────────────────────────────────────────────────────

  /** Convert 90 kHz ticks to seconds, rounded to 6 decimal places. */
  as90k(ticks: number): number {
    return Math.round((ticks / 90000) * 1e6) / 1e6;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Find the first occurrence of needle in haystack. Returns -1 if not found. */
function _indexOf(haystack: Uint8Array, needle: Uint8Array): number {
  outer: for (let i = 0; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}
