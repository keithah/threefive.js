/**
 * section.ts — port of threefive/section.py (decode path only)
 *
 * Parses the 14-byte SCTE-35 Splice Info Section header that precedes every
 * splice command.
 */

import { Bitn, NBin } from './bitn.js';

export class SpliceInfoSection {
  tableId: string | null = null;
  sectionSyntaxIndicator: boolean | null = null;
  private_: boolean | null = null;
  sapType: string | null = null;
  sectionLength: number | null = null;
  protocolVersion: number | null = null;
  encryptedPacket: boolean | null = null;
  encryptionAlgorithm: number | null = null;
  /** PTS adjustment in 90kHz seconds. */
  ptsAdjustment = 0;
  cwIndex: string | null = null;
  tier: string | null = null;
  spliceCommandLength: number | null = null;
  spliceCommandType: number | null = null;
  descriptorLoopLength = 0;
  crc: string | null = null;

  /** Parse the 14-byte splice info section from bites. */
  decode(bites: Uint8Array): void {
    const bitbin = new Bitn(bites);
    this.tableId = bitbin.asHex(8);
    this.sectionSyntaxIndicator = bitbin.asFlag(1);
    this.private_ = bitbin.asFlag(1);
    this.sapType = bitbin.asHex(2);
    this.sectionLength = bitbin.asInt(12);
    this.protocolVersion = bitbin.asInt(8);
    this.encryptedPacket = bitbin.asFlag(1);
    this.encryptionAlgorithm = bitbin.asInt(6);
    this.ptsAdjustment = bitbin.as90k(33);
    this.cwIndex = bitbin.asHex(8);
    this.tier = bitbin.asHex(12);
    this.spliceCommandLength = bitbin.asInt(12);
    this.spliceCommandType = bitbin.asInt(8);
  }

  get(): Record<string, unknown> {
    return {
      table_id: this.tableId,
      section_syntax_indicator: this.sectionSyntaxIndicator,
      private: this.private_,
      sap_type: this.sapType,
      section_length: this.sectionLength,
      protocol_version: this.protocolVersion,
      encrypted_packet: this.encryptedPacket,
      encryption_algorithm: this.encryptionAlgorithm,
      pts_adjustment: this.ptsAdjustment,
      cw_index: this.cwIndex,
      tier: this.tier,
      splice_command_length: this.spliceCommandLength,
      splice_command_type: this.spliceCommandType,
      descriptor_loop_length: this.descriptorLoopLength,
      crc: this.crc,
    };
  }

  /**
   * Encode the splice_info_section header (14 bytes) into packed bits.
   * Caller must set `sectionLength`, `spliceCommandLength`, and
   * `spliceCommandType` before calling this.
   */
  encode(): Uint8Array {
    const nb = new NBin();
    nb.addInt(0xfc, 8);                               // table_id
    nb.addFlag(false);                                // section_syntax_indicator = 0
    nb.addFlag(false);                                // private = 0
    nb.addInt(0x03, 2);                               // sap_type = 0b11
    nb.addInt(this.sectionLength!, 12);               // section_length
    nb.addInt(0, 8);                                  // protocol_version = 0
    nb.addFlag(false);                                // encrypted_packet = 0
    nb.addInt(0, 6);                                  // encryption_algorithm = 0
    nb.zeroed(33);                                    // pts_adjustment = 0 ticks
    nb.addInt(0x00, 8);                               // cw_index
    nb.addInt(0xfff, 12);                             // tier
    nb.addInt(this.spliceCommandLength!, 12);         // splice_command_length
    nb.addInt(this.spliceCommandType!, 8);            // splice_command_type
    return nb.toBytes();
  }
}
