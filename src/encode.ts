/**
 * encode.ts — factory helpers for constructing and encoding SCTE-35 cues.
 *
 * These are convenience wrappers that mirror the Python threefive `encode.py`
 * factory functions:  mk_splice_null, mk_time_signal, mk_splice_insert.
 *
 * Each function returns a `Cue` with its `encode()` already called, so
 * `cue.bites` is populated and `cue.encode()` will return the base64 string.
 */

import { Cue } from './cue.js';
import { SpliceNull, TimeSignal, SpliceInsert } from './commands.js';

/**
 * Build and encode a splice_null cue.
 * Returned cue's `encode()` produces a valid SCTE-35 base64 string.
 */
export function mkSpliceNull(): Cue {
  const cue = new Cue();
  cue.command = new SpliceNull();
  cue.encode();
  return cue;
}

/**
 * Build and encode a time_signal cue.
 *
 * @param pts - PTS time in seconds (90kHz). Omit for time_specified_flag=false.
 */
export function mkTimeSignal(pts?: number): Cue {
  const cue = new Cue();
  const cmd = new TimeSignal();
  cmd.timeSpecifiedFlag = pts != null;
  if (pts != null) {
    cmd.ptsTime = pts;
  }
  cue.command = cmd;
  cue.encode();
  return cue;
}

/**
 * Build and encode a splice_insert cue.
 *
 * @param eventId   - splice_event_id (32-bit unsigned).
 * @param pts       - Optional PTS time in seconds. If provided, splice_immediate_flag=false.
 * @param duration  - Optional break duration in seconds. If provided, duration_flag=true.
 * @param out       - out_of_network_indicator (default false = CUE-IN).
 */
export function mkSpliceInsert(
  eventId: number,
  pts?: number,
  duration?: number,
  out = false,
): Cue {
  const cue = new Cue();
  const cmd = new SpliceInsert();
  cmd.spliceEventId = eventId;
  cmd.spliceEventCancelIndicator = false;
  cmd.outOfNetworkIndicator = out;
  cmd.programSpliceFlag = true;
  cmd.durationFlag = duration != null;
  cmd.spliceImmediateFlag = pts == null;
  cmd.eventIdComplianceFlag = true;
  cmd.uniqueProgramId = 0;
  cmd.availNum = 0;
  cmd.availsExpected = 0;
  if (pts != null) {
    cmd.timeSpecifiedFlag = true;
    cmd.ptsTime = pts;
  }
  if (duration != null) {
    cmd.breakAutoReturn = true;
    cmd.breakDuration = duration;
  }
  cue.command = cmd;
  cue.encode();
  return cue;
}
