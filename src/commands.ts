/**
 * commands.ts — port of threefive/commands.py (decode path only)
 *
 * Splice command classes matching Python threefive structure.
 * commandType and name mirror Python's command_type / name.
 */

import { Bitn, NBin } from './bitn.js';

// ── Base ──────────────────────────────────────────────────────────────────────

export abstract class SpliceCommand {
  commandLength = 0;
  abstract commandType: number;
  abstract name: string;

  decode(_bites: Uint8Array): void { /* no-op for Null / BandwidthReservation */ }

  encode(): Uint8Array { return new Uint8Array(0); }

  get(): Record<string, unknown> {
    const out: Record<string, unknown> = {
      command_type: this.commandType,
      command_length: this.commandLength,
      name: this.name,
    };
    for (const [k, v] of Object.entries(this)) {
      if (k === 'commandType' || k === 'commandLength' || k === 'name') continue;
      if (v !== null && v !== undefined) out[k] = v;
    }
    return out;
  }
}

// ── splice_null (0x00) ────────────────────────────────────────────────────────

export class SpliceNull extends SpliceCommand {
  readonly commandType = 0;
  readonly name = 'Splice Null';
}

// ── bandwidth_reservation (0x07) ──────────────────────────────────────────────

export class BandwidthReservation extends SpliceCommand {
  readonly commandType = 7;
  readonly name = 'Bandwidth Reservation';
}

// ── splice_time helper (shared by TimeSignal and SpliceInsert) ────────────────

function parseSpliceTime(bitbin: Bitn): { timeSpecifiedFlag: boolean; ptsTime: number | null } {
  const timeSpecifiedFlag = bitbin.asFlag(1);
  if (timeSpecifiedFlag) {
    bitbin.forward(6);
    return { timeSpecifiedFlag, ptsTime: bitbin.as90k(33) };
  }
  bitbin.forward(7);
  return { timeSpecifiedFlag, ptsTime: null };
}

// ── time_signal (0x06) ────────────────────────────────────────────────────────

export class TimeSignal extends SpliceCommand {
  readonly commandType = 6;
  readonly name = 'Time Signal';
  timeSpecifiedFlag: boolean | null = null;
  /** PTS time in seconds (90kHz), null when timeSpecifiedFlag is false. */
  ptsTime: number | null = null;

  override decode(bites: Uint8Array): void {
    const bitbin = new Bitn(bites);
    const start = bitbin.idx;
    const st = parseSpliceTime(bitbin);
    this.timeSpecifiedFlag = st.timeSpecifiedFlag;
    this.ptsTime = st.ptsTime;
    this.commandLength = (start - bitbin.idx) >> 3;
  }

  override get(): Record<string, unknown> {
    return {
      command_type: this.commandType,
      command_length: this.commandLength,
      name: this.name,
      time_specified_flag: this.timeSpecifiedFlag,
      pts_time: this.ptsTime,
    };
  }

  override encode(): Uint8Array {
    const nb = new NBin();
    if (this.timeSpecifiedFlag) {
      nb.addFlag(true);
      nb.reserve(6);
      nb.add90k(this.ptsTime!, 33);
    } else {
      nb.addFlag(false);
      nb.reserve(7);
    }
    return nb.toBytes();
  }
}

// ── splice_insert (0x05) ─────────────────────────────────────────────────────

export class SpliceInsert extends SpliceCommand {
  readonly commandType = 5;
  readonly name = 'Splice Insert';

  timeSpecifiedFlag: boolean | null = null;
  /** PTS time in seconds (90kHz), null when not specified. */
  ptsTime: number | null = null;
  breakAutoReturn: boolean | null = null;
  /** Break duration in seconds (90kHz). */
  breakDuration: number | null = null;
  spliceEventId: number | null = null;
  spliceEventCancelIndicator: boolean | null = null;
  outOfNetworkIndicator: boolean | null = null;
  programSpliceFlag: boolean | null = null;
  durationFlag: boolean | null = null;
  spliceImmediateFlag: boolean | null = null;
  eventIdComplianceFlag: boolean | null = null;
  uniqueProgramId: number | null = null;
  availNum: number | null = null;
  availsExpected: number | null = null;

  override decode(bites: Uint8Array): void {
    const bitbin = new Bitn(bites);
    const start = bitbin.idx;

    this.spliceEventId = bitbin.asInt(32);
    this.spliceEventCancelIndicator = bitbin.asFlag(1);
    bitbin.forward(7);

    if (!this.spliceEventCancelIndicator) {
      this.outOfNetworkIndicator = bitbin.asFlag(1);
      this.programSpliceFlag = bitbin.asFlag(1);
      this.durationFlag = bitbin.asFlag(1);
      this.spliceImmediateFlag = bitbin.asFlag(1);
      this.eventIdComplianceFlag = bitbin.asFlag(1);
      bitbin.forward(3);

      if (this.programSpliceFlag && !this.spliceImmediateFlag) {
        const st = parseSpliceTime(bitbin);
        this.timeSpecifiedFlag = st.timeSpecifiedFlag;
        this.ptsTime = st.ptsTime;
      }
      if (this.durationFlag) {
        this.breakAutoReturn = bitbin.asFlag(1);
        bitbin.forward(6);
        this.breakDuration = bitbin.as90k(33);
      }
      this.uniqueProgramId = bitbin.asInt(16);
      this.availNum = bitbin.asInt(8);
      this.availsExpected = bitbin.asInt(8);
    }

    this.commandLength = (start - bitbin.idx) >> 3;
  }

  override get(): Record<string, unknown> {
    const out: Record<string, unknown> = {
      command_type: this.commandType,
      command_length: this.commandLength,
      name: this.name,
      splice_event_id: this.spliceEventId,
      splice_event_cancel_indicator: this.spliceEventCancelIndicator,
    };
    if (!this.spliceEventCancelIndicator) {
      out.out_of_network_indicator = this.outOfNetworkIndicator;
      out.program_splice_flag = this.programSpliceFlag;
      out.duration_flag = this.durationFlag;
      out.splice_immediate_flag = this.spliceImmediateFlag;
      out.event_id_compliance_flag = this.eventIdComplianceFlag;
      if (this.ptsTime !== null) out.pts_time = this.ptsTime;
      if (this.breakDuration !== null) {
        out.break_auto_return = this.breakAutoReturn;
        out.break_duration = this.breakDuration;
      }
      out.unique_program_id = this.uniqueProgramId;
      out.avail_num = this.availNum;
      out.avails_expected = this.availsExpected;
    }
    return out;
  }

  override encode(): Uint8Array {
    const nb = new NBin();
    nb.addInt(this.spliceEventId!, 32);
    nb.addFlag(this.spliceEventCancelIndicator!);
    nb.reserve(7);
    if (!this.spliceEventCancelIndicator) {
      nb.addFlag(this.outOfNetworkIndicator!);
      nb.addFlag(true);   // programSpliceFlag (always true for these helpers)
      nb.addFlag(this.durationFlag!);
      nb.addFlag(this.spliceImmediateFlag!);
      nb.addFlag(this.eventIdComplianceFlag ?? true);
      nb.reserve(3);
      // splice_time (only when programSpliceFlag && !spliceImmediateFlag)
      if (!this.spliceImmediateFlag) {
        if (this.timeSpecifiedFlag) {
          nb.addFlag(true);
          nb.reserve(6);
          nb.add90k(this.ptsTime!, 33);
        } else {
          nb.addFlag(false);
          nb.reserve(7);
        }
      }
      if (this.durationFlag) {
        nb.addFlag(this.breakAutoReturn!);
        nb.reserve(6);
        nb.add90k(this.breakDuration!, 33);
      }
      nb.addInt(this.uniqueProgramId!, 16);
      nb.addInt(this.availNum!, 8);
      nb.addInt(this.availsExpected!, 8);
    }
    return nb.toBytes();
  }
}

// ── private_command (0xFF) ────────────────────────────────────────────────────

export class PrivateCommand extends SpliceCommand {
  readonly commandType = 255;
  readonly name = 'Private Command';
  identifier: number | null = null;
  privateBytes: Uint8Array | null = null;

  override decode(bites: Uint8Array): void {
    if (bites.length < 4) return;
    this.identifier =
      (bites[0] << 24) | (bites[1] << 16) | (bites[2] << 8) | bites[3];
    this.privateBytes = bites.slice(4);
  }

  override get(): Record<string, unknown> {
    return {
      command_type: this.commandType,
      command_length: this.commandLength,
      name: this.name,
      identifier: this.identifier,
      private_bytes: this.privateBytes ? Array.from(this.privateBytes) : null,
    };
  }
}

// ── command_map (Table 7) ─────────────────────────────────────────────────────

export type CommandConstructor = new () => SpliceCommand;

export const commandMap: Record<number, CommandConstructor> = {
  0x00: SpliceNull,
  0x05: SpliceInsert,
  0x06: TimeSignal,
  0x07: BandwidthReservation,
  0xFF: PrivateCommand,
};
