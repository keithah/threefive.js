import { describe, it, expect } from 'vitest';
import { Cue } from '../src/cue.js';
import { SpliceInsert, TimeSignal, SpliceNull } from '../src/commands.js';
import { SegmentationDescriptor, AvailDescriptor } from '../src/descriptors.js';

// ── Fixtures ─────────────────────────────────────────────────────────────────
// All vectors validated against the Python threefive library.

// time_signal with segmentation descriptor (Provider Placement Opportunity End 0x35)
// pts_time = 21695.740089 per Python threefive show()
const TIME_SIGNAL_B64 =
  '/DAvAAAAAAAA///wBQb+dGKQoAAZAhdDVUVJSAAAjn+fCAgAAAAALKChijUCAKnMZ1g=';

// splice_insert with break_duration — from threefive's own spliceinsert.py example
// Expected: pts_time=21514.559089, break_duration=60.293567, out_of_network=true
// (Python threefive encode.md documents these values for this exact HEX)
const SPLICE_INSERT_HEX =
  '0xFC302F000000000000FFFFF014054800008F7FEFFE7369C02EFE0052CCF500000000000A0008435545490000013562DBA30A';

// splice_null from known hex
const SPLICE_NULL_HEX =
  '0xfc301100000000000000fff00000000000000000000041f2c2d4';

// splice_insert with cancel indicator — hand-crafted, verified by parser debug output
// section_length=22, splice_event_id=1, cancel_indicator=1
const SPLICE_INSERT_CANCEL_HEX =
  '0xFC301600000000000000FFF00505000000018000000000000000';

// ── time_signal ───────────────────────────────────────────────────────────────

describe('Cue — time_signal with segmentation descriptor', () => {
  const cue = new Cue(TIME_SIGNAL_B64);

  it('parses info section', () => {
    expect(cue.infoSection.tableId).toBe('0xfc');
    expect(cue.infoSection.spliceCommandType).toBe(6);  // time_signal
    expect(cue.infoSection.encryptedPacket).toBe(false);
    expect(cue.infoSection.ptsAdjustment).toBe(0);
  });

  it('command is TimeSignal', () => {
    expect(cue.command).toBeInstanceOf(TimeSignal);
  });

  it('has correct pts_time (matches Python threefive)', () => {
    const ts = cue.command as TimeSignal;
    expect(ts.timeSpecifiedFlag).toBe(true);
    expect(ts.ptsTime).toBeCloseTo(21695.740089, 3);
  });

  it('has one segmentation descriptor', () => {
    expect(cue.descriptors).toHaveLength(1);
    expect(cue.descriptors[0]).toBeInstanceOf(SegmentationDescriptor);
  });

  it('descriptor has segmentation type 0x35 (Provider Placement Opportunity End)', () => {
    const d = cue.descriptors[0] as SegmentationDescriptor;
    expect(d.segmentationTypeId).toBe(0x35);
    expect(d.segmentationMessage).toBe('Provider Placement Opportunity End');
  });

  it('descriptor has CUEI identifier', () => {
    const d = cue.descriptors[0] as SegmentationDescriptor;
    expect(d.identifier).toBe('CUEI');
  });

  it('descriptor has segment numbers', () => {
    const d = cue.descriptors[0] as SegmentationDescriptor;
    expect(d.segmentNum).toBeDefined();
    expect(d.segmentsExpected).toBeDefined();
  });

  it('get() returns a complete object', () => {
    const data = cue.get();
    expect(data).not.toBeNull();
    expect(data!.info_section).toBeDefined();
    expect(data!.command).toBeDefined();
    expect(data!.descriptors).toHaveLength(1);
  });
});

// ── splice_insert ─────────────────────────────────────────────────────────────

describe('Cue — splice_insert with break duration (spliceinsert.py example)', () => {
  const cue = new Cue(SPLICE_INSERT_HEX);

  it('command is SpliceInsert', () => {
    expect(cue.command).toBeInstanceOf(SpliceInsert);
  });

  it('is out-of-network (matches Python threefive)', () => {
    const si = cue.command as SpliceInsert;
    expect(si.outOfNetworkIndicator).toBe(true);
    expect(si.spliceEventCancelIndicator).toBe(false);
  });

  it('has correct pts_time (matches Python threefive encode.md)', () => {
    const si = cue.command as SpliceInsert;
    expect(si.ptsTime).toBeCloseTo(21514.559089, 3);
  });

  it('has correct break_duration (matches Python threefive encode.md)', () => {
    const si = cue.command as SpliceInsert;
    expect(si.breakDuration).not.toBeNull();
    expect(si.breakDuration!).toBeCloseTo(60.293567, 3);
  });

  it('has correct splice_event_id', () => {
    const si = cue.command as SpliceInsert;
    expect(si.spliceEventId).toBe(1207959695);  // 0x4800008F
  });

  it('has avail info (all zeros for this example)', () => {
    const si = cue.command as SpliceInsert;
    expect(si.uniqueProgramId).toBe(0);
    expect(si.availNum).toBe(0);
    expect(si.availsExpected).toBe(0);
  });

  it('has avail descriptor', () => {
    expect(cue.descriptors.length).toBeGreaterThan(0);
    expect(cue.descriptors[0]).toBeInstanceOf(AvailDescriptor);
  });
});

// ── splice_null ───────────────────────────────────────────────────────────────

describe('Cue — splice_null from hex', () => {
  const cue = new Cue(SPLICE_NULL_HEX);

  it('command is SpliceNull', () => {
    expect(cue.command).toBeInstanceOf(SpliceNull);
  });

  it('splice command type is 0', () => {
    expect(cue.infoSection.spliceCommandType).toBe(0);
  });

  it('no descriptors', () => {
    expect(cue.descriptors).toHaveLength(0);
  });
});

// ── splice_insert cancel ──────────────────────────────────────────────────────

describe('Cue — splice_insert cancel indicator', () => {
  const cue = new Cue(SPLICE_INSERT_CANCEL_HEX);
  const si = cue.command as SpliceInsert;

  it('command is SpliceInsert', () => {
    expect(cue.command).toBeInstanceOf(SpliceInsert);
  });

  it('cancel indicator is set', () => {
    expect(si.spliceEventCancelIndicator).toBe(true);
  });

  it('has no break duration when cancelled', () => {
    expect(si.breakDuration).toBeNull();
  });

  it('has no pts_time when cancelled', () => {
    expect(si.ptsTime).toBeNull();
  });

  it('has correct splice_event_id', () => {
    expect(si.spliceEventId).toBe(1);
  });
});

// ── input format variants ─────────────────────────────────────────────────────

describe('Cue — input formats', () => {
  it('accepts uppercase hex without 0x prefix', () => {
    const hex = 'FC301100000000000000FFF00000000000000000000041F2C2D4';
    const cue = new Cue(hex);
    expect(cue.infoSection.tableId).toBe('0xfc');
    expect(cue.command).toBeInstanceOf(SpliceNull);
  });

  it('accepts Uint8Array bytes', () => {
    const b64 = TIME_SIGNAL_B64;
    let padded = b64;
    while (padded.length % 4 !== 0) padded += '=';
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const cue = new Cue(bytes);
    expect(cue.command).toBeInstanceOf(TimeSignal);
  });

  it('handles base64 without padding', () => {
    const stripped = TIME_SIGNAL_B64.replace(/=+$/, '');
    const cue = new Cue(stripped);
    expect(cue.command).toBeInstanceOf(TimeSignal);
  });

  it('Cue with no args does not throw', () => {
    const cue = new Cue();
    expect(cue.command).toBeNull();
    expect(cue.get()).toBeNull();
  });
});

// ── get() shape ───────────────────────────────────────────────────────────────

describe('Cue.get() shape', () => {
  it('time_signal get() has expected keys', () => {
    const cue = new Cue(TIME_SIGNAL_B64);
    const data = cue.get()!;
    const info = data.info_section as Record<string, unknown>;
    expect(info.table_id).toBe('0xfc');
    expect(info.splice_command_type).toBe(6);
    const cmd = data.command as Record<string, unknown>;
    expect(cmd.name).toBe('Time Signal');
    expect(cmd.pts_time).toBeCloseTo(21695.740089, 3);
  });

  it('splice_insert get() has break_duration', () => {
    const cue = new Cue(SPLICE_INSERT_HEX);
    const cmd = cue.get()!.command as Record<string, unknown>;
    expect(cmd.name).toBe('Splice Insert');
    expect(cmd.break_duration).toBeCloseTo(60.293567, 3);
  });

  it('descriptors get() includes segmentation fields', () => {
    const cue = new Cue(TIME_SIGNAL_B64);
    const descs = cue.get()!.descriptors as Record<string, unknown>[];
    expect(descs[0].segmentation_type_id).toBe(0x35);
    expect(descs[0].segmentation_message).toBe('Provider Placement Opportunity End');
  });
});
