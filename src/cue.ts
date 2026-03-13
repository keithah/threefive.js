/**
 * cue.ts — port of threefive/cue.py (decode path only)
 *
 * The Cue class is the main entry point. Mirrors Python threefive.Cue:
 *
 *   const cue = new Cue(hexOrBytesOrBase64);
 *   cue.decode();
 *   console.log(cue.command.ptsTime);
 *
 * Input formats: hex string ('0xfc...' or 'fc...'), base64 string, Uint8Array.
 */

import { SpliceInfoSection } from './section.js';
import { commandMap, type SpliceCommand } from './commands.js';
import { spliceDescriptor, type SpliceDescriptor } from './descriptors.js';

const INFO_SECTION_SIZE = 14;  // bytes consumed by decode_info_section

export class Cue {
  infoSection = new SpliceInfoSection();
  command: SpliceCommand | null = null;
  descriptors: SpliceDescriptor[] = [];
  /** Raw bytes of the entire cue. */
  bites: Uint8Array | null = null;

  constructor(data?: string | Uint8Array) {
    if (data != null) {
      this.bites = this._inputToBytes(data);
      this.decode();
    }
  }

  // ── input normalisation ───────────────────────────────────────────────────

  private _inputToBytes(data: string | Uint8Array): Uint8Array | null {
    if (data instanceof Uint8Array) {
      return this._findStartMarker(data);
    }
    if (typeof data === 'string') {
      const trimmed = data.trim();
      // hex string: '0xfc301...' or 'fc301...'
      if (/^(0x)?[0-9a-fA-F]+$/.test(trimmed)) {
        const hex = trimmed.startsWith('0x') ? trimmed.slice(2) : trimmed;
        const padded = hex.length % 2 ? '0' + hex : hex;
        return this._findStartMarker(hexToBytes(padded));
      }
      // base64
      return this._findStartMarker(base64ToBytes(trimmed));
    }
    return null;
  }

  /**
   * Locate the 0xfc table_id byte that marks the SCTE-35 splice_info_section.
   * Handles raw MPEG-TS framing (0x00 0x00 0x01 0xfc preamble).
   */
  private _findStartMarker(data: Uint8Array): Uint8Array {
    const idx = data.indexOf(0xfc);
    return idx >= 0 ? data.slice(idx) : data;
  }

  // ── decode ────────────────────────────────────────────────────────────────

  decode(): boolean {
    if (!this.bites || this.bites.length < INFO_SECTION_SIZE) return false;

    this.descriptors = [];

    let cursor = 0;

    // 1. Splice info section (14 bytes)
    this.infoSection.decode(this.bites.slice(cursor, cursor + INFO_SECTION_SIZE));
    cursor += INFO_SECTION_SIZE;

    // 2. Splice command
    const cmdType = this.infoSection.spliceCommandType;
    const cmdLength = this.infoSection.spliceCommandLength ?? 0;
    if (cmdType == null) return false;

    const cmdCtor = commandMap[cmdType];
    if (cmdCtor) {
      this.command = new cmdCtor();
      const cmdBites = this.bites.slice(cursor, cursor + cmdLength);
      this.command.decode(cmdBites);
      this.command.commandLength = cmdLength;
    } else {
      this.command = null;
    }
    cursor += cmdLength;

    // 3. Descriptor loop
    if (cursor + 2 > this.bites.length) return true;
    const dll = (this.bites[cursor] << 8) | this.bites[cursor + 1];
    this.infoSection.descriptorLoopLength = dll;
    cursor += 2;

    this._descriptorLoop(this.bites.slice(cursor, cursor + dll));

    // 4. CRC (last 4 bytes) — stored but not verified
    const crcStart = cursor + dll;
    if (crcStart + 4 <= this.bites.length) {
      const crcBytes = this.bites.slice(crcStart, crcStart + 4);
      this.infoSection.crc = '0x' + Array.from(crcBytes)
        .map(b => b.toString(16).padStart(2, '0')).join('');
    }

    return true;
  }

  private _descriptorLoop(loopBites: Uint8Array): void {
    const TAG_AND_LEN = 2;
    let pos = 0;
    while (pos + TAG_AND_LEN <= loopBites.length) {
      const dlen = loopBites[pos + 1];
      const sdSize = TAG_AND_LEN + dlen;
      if (pos + sdSize > loopBites.length) break;
      const raw = loopBites.slice(pos, pos + sdSize);
      // Need 6 bytes minimum: tag(1) + len(1) + identifier(4)
      if (raw.length >= 6) {
        const d = spliceDescriptor(raw);
        this.descriptors.push(d);
      }
      pos += sdSize;
    }
  }

  // ── data access ──────────────────────────────────────────────────────────

  get(): Record<string, unknown> | null {
    if (!this.command || !this.infoSection) return null;
    return {
      info_section: this.infoSection.get(),
      command: this.command.get(),
      descriptors: this.descriptors.map(d => d.get()),
    };
  }
}

// ── helpers ───────────────────────────────────────────────────────────────────

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  // Fix padding
  let padded = b64;
  while (padded.length % 4 !== 0) padded += '=';
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
