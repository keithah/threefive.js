/**
 * descriptors.ts — port of threefive/descriptors.py (decode path only)
 *
 * Splice descriptor classes. Each class mirrors the Python counterpart:
 * - tag / identifier / descriptorLength match Python field names
 * - decode() consumes self.bites via Bitn
 */

import { Bitn } from './bitn.js';
import { decodeUpid, type UpidResult } from './upids.js';
import { table20, table22, SUB_SEG_TYPES } from './segmentation.js';

// ── SpliceDescriptor (base) ───────────────────────────────────────────────────

export abstract class SpliceDescriptor {
  tag: number;
  descriptorLength: number;
  identifier: string;
  name: string;
  /** Raw bytes after the tag, length, and identifier have been stripped. */
  protected bites: Uint8Array;

  constructor(raw: Uint8Array) {
    // raw[0] = tag, raw[1] = descriptor_length, raw[2..5] = identifier "CUEI"
    this.tag = raw[0];
    this.descriptorLength = raw[1];
    // identifier is 4 ASCII bytes at raw[2..5]
    this.identifier = String.fromCharCode(raw[2], raw[3], raw[4], raw[5]);
    this.bites = raw.slice(6);  // remaining bytes after tag(1) + len(1) + id(4)
    this.name = 'Splice Descriptor';
  }

  abstract decode(): void;

  get(): Record<string, unknown> {
    return {
      tag: this.tag,
      descriptor_length: this.descriptorLength,
      identifier: this.identifier,
      name: this.name,
    };
  }
}

// ── AvailDescriptor (tag 0x00) ────────────────────────────────────────────────

export class AvailDescriptor extends SpliceDescriptor {
  providerAvailId: number | null = null;

  constructor(raw: Uint8Array) {
    super(raw);
    this.name = 'Avail Descriptor';
  }

  override decode(): void {
    if (this.bites.length < 4) return;
    const bitbin = new Bitn(this.bites);
    this.providerAvailId = bitbin.asInt(32);
  }

  override get(): Record<string, unknown> {
    return {
      ...super.get(),
      provider_avail_id: this.providerAvailId,
    };
  }
}

// ── DtmfDescriptor (tag 0x01) ─────────────────────────────────────────────────

export class DtmfDescriptor extends SpliceDescriptor {
  preroll: number | null = null;
  dtmfCount: number | null = null;
  dtmfChars: string | null = null;

  constructor(raw: Uint8Array) {
    super(raw);
    this.name = 'DTMF Descriptor';
  }

  override decode(): void {
    if (this.bites.length < 2) return;
    const bitbin = new Bitn(this.bites);
    this.preroll = bitbin.asInt(8);
    this.dtmfCount = bitbin.asInt(3);
    bitbin.forward(5);  // reserved
    if (this.dtmfCount != null && this.dtmfCount > 0) {
      this.dtmfChars = bitbin.asCharset(this.dtmfCount * 8, 'ascii') as string;
    }
  }

  override get(): Record<string, unknown> {
    return {
      ...super.get(),
      preroll: this.preroll,
      dtmf_count: this.dtmfCount,
      dtmf_chars: this.dtmfChars,
    };
  }
}

// ── SegmentationDescriptor (tag 0x02) ─────────────────────────────────────────

export class SegmentationDescriptor extends SpliceDescriptor {
  segmentationEventId: string | null = null;
  segmentationEventCancelIndicator: boolean | null = null;
  segmentationEventIdComplianceIndicator: boolean | null = null;
  programSegmentationFlag: boolean | null = null;
  segmentationDurationFlag: boolean | null = null;
  deliveryNotRestrictedFlag: boolean | null = null;
  webDeliveryAllowedFlag: boolean | null = null;
  noRegionalBlackoutFlag: boolean | null = null;
  archiveAllowedFlag: boolean | null = null;
  deviceRestrictions: string | null = null;
  /** Segmentation duration in seconds (90kHz). */
  segmentationDuration: number | null = null;
  segmentationUpidType: number | null = null;
  segmentationUpidLength: number | null = null;
  segmentationUpidTypeName: string | null = null;
  segmentationUpid: UpidResult | null = null;
  segmentationTypeId: number | null = null;
  /** Human-readable segmentation type name from table 22. */
  segmentationMessage: string | null = null;
  segmentNum: number | null = null;
  segmentsExpected: number | null = null;
  subSegmentNum: number | null = null;
  subSegmentsExpected: number | null = null;

  constructor(raw: Uint8Array) {
    super(raw);
    this.name = 'Segmentation Descriptor';
  }

  override decode(): void {
    if (this.bites.length < 5) return;
    const bitbin = new Bitn(this.bites);

    this.segmentationEventId = bitbin.asHex(32);
    this.segmentationEventCancelIndicator = bitbin.asFlag(1);
    this.segmentationEventIdComplianceIndicator = bitbin.asFlag(1);
    bitbin.forward(6);  // reserved

    if (!this.segmentationEventCancelIndicator) {
      this._decodeFlags(bitbin);
      this._decodeSegmentation(bitbin);
    }
  }

  private _decodeFlags(bitbin: Bitn): void {
    this.programSegmentationFlag = bitbin.asFlag(1);
    this.segmentationDurationFlag = bitbin.asFlag(1);
    this.deliveryNotRestrictedFlag = bitbin.asFlag(1);
    if (!this.deliveryNotRestrictedFlag) {
      this.webDeliveryAllowedFlag = bitbin.asFlag(1);
      this.noRegionalBlackoutFlag = bitbin.asFlag(1);
      this.archiveAllowedFlag = bitbin.asFlag(1);
      this.deviceRestrictions = table20[bitbin.asInt(2)] ?? 'Unknown';
    } else {
      bitbin.forward(5);  // reserved
    }
  }

  private _decodeSegmentation(bitbin: Bitn): void {
    if (this.segmentationDurationFlag) {
      this.segmentationDuration = bitbin.as90k(40);
    }
    this.segmentationUpidType = bitbin.asInt(8);
    this.segmentationUpidLength = bitbin.asInt(8);
    this.segmentationUpid = decodeUpid(
      bitbin,
      this.segmentationUpidType,
      this.segmentationUpidLength,
    );
    this.segmentationUpidTypeName = this.segmentationUpid.upidTypeName;
    this.segmentationTypeId = bitbin.asInt(8);
    this.segmentationMessage = table22[this.segmentationTypeId] ?? null;
    this.segmentNum = bitbin.asInt(8);
    this.segmentsExpected = bitbin.asInt(8);

    if (
      this.segmentationTypeId !== null &&
      SUB_SEG_TYPES.has(this.segmentationTypeId) &&
      bitbin.idx > 15
    ) {
      this.subSegmentNum = bitbin.asInt(8);
      this.subSegmentsExpected = bitbin.asInt(8);
    }
  }

  override get(): Record<string, unknown> {
    const out: Record<string, unknown> = {
      ...super.get(),
      segmentation_event_id: this.segmentationEventId,
      segmentation_event_cancel_indicator: this.segmentationEventCancelIndicator,
      segmentation_event_id_compliance_indicator:
        this.segmentationEventIdComplianceIndicator,
    };
    if (!this.segmentationEventCancelIndicator) {
      Object.assign(out, {
        program_segmentation_flag: this.programSegmentationFlag,
        segmentation_duration_flag: this.segmentationDurationFlag,
        delivery_not_restricted_flag: this.deliveryNotRestrictedFlag,
        web_delivery_allowed_flag: this.webDeliveryAllowedFlag,
        no_regional_blackout_flag: this.noRegionalBlackoutFlag,
        archive_allowed_flag: this.archiveAllowedFlag,
        device_restrictions: this.deviceRestrictions,
        segmentation_duration: this.segmentationDuration,
        segmentation_upid_type: this.segmentationUpidType,
        segmentation_upid_type_name: this.segmentationUpidTypeName,
        segmentation_upid_length: this.segmentationUpidLength,
        segmentation_upid: this.segmentationUpid,
        segmentation_type_id: this.segmentationTypeId,
        segmentation_message: this.segmentationMessage,
        segment_num: this.segmentNum,
        segments_expected: this.segmentsExpected,
        sub_segment_num: this.subSegmentNum,
        sub_segments_expected: this.subSegmentsExpected,
      });
    }
    return out;
  }
}

// ── TimeDescriptor (tag 0x03) ─────────────────────────────────────────────────

export class TimeDescriptor extends SpliceDescriptor {
  taiSeconds: number | null = null;
  taiNs: number | null = null;
  utcOffset: number | null = null;

  constructor(raw: Uint8Array) {
    super(raw);
    this.name = 'Time Descriptor';
  }

  override decode(): void {
    if (this.bites.length < 12) return;
    const bitbin = new Bitn(this.bites);
    this.taiSeconds = bitbin.asInt(48);
    this.taiNs = bitbin.asInt(32);
    this.utcOffset = bitbin.asInt(16);
  }

  override get(): Record<string, unknown> {
    return {
      ...super.get(),
      tai_seconds: this.taiSeconds,
      tai_ns: this.taiNs,
      utc_offset: this.utcOffset,
    };
  }
}

// ── Private / fallback descriptor ─────────────────────────────────────────────

export class PrivateDescriptor extends SpliceDescriptor {
  privateData: string | null = null;

  constructor(raw: Uint8Array) {
    super(raw);
    this.name = 'Private Descriptor';
  }

  override decode(): void {
    if (this.bites.length > 0) {
      this.privateData = '0x' + Array.from(this.bites)
        .map(b => b.toString(16).padStart(2, '0')).join('');
    }
  }

  override get(): Record<string, unknown> {
    return { ...super.get(), private_data: this.privateData };
  }
}

// ── descriptor_map (Table 17+) ────────────────────────────────────────────────

type DescriptorConstructor = new (raw: Uint8Array) => SpliceDescriptor;

export const descriptorMap: Record<number, DescriptorConstructor> = {
  0: AvailDescriptor,
  1: DtmfDescriptor,
  2: SegmentationDescriptor,
  3: TimeDescriptor,
};

/**
 * Build and decode the correct descriptor from raw bytes.
 * raw[0] = tag, raw[1] = descriptor_length, raw[2..5] = identifier.
 */
export function spliceDescriptor(raw: Uint8Array): SpliceDescriptor {
  const tag = raw[0];
  const Ctor = descriptorMap[tag] ?? PrivateDescriptor;
  const d = new Ctor(raw);
  d.decode();
  return d;
}
