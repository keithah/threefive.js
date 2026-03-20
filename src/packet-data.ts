/**
 * packet-data.ts
 *
 * Ported from threefive/packetdata.py.
 * PacketData holds pid, program, pcr, and pts for SCTE-35 packets.
 * mkPcr/mkPts convert 90 kHz ticks to floating-point seconds (6 decimal places).
 */

export class PacketData {
  pid: number;
  program: number;
  pcr: number | null = null;
  pts: number | null = null;

  constructor(pid: number, program: number) {
    this.pid = pid;
    this.program = program;
  }

  /**
   * mkPcr looks up this.program in the supplied tick table,
   * divides by 90000, rounds to 6 decimal places, and stores the result in this.pcr.
   * If the program key is missing the field remains null.
   */
  mkPcr(table: Record<number, number>): void {
    const ticks = table[this.program];
    if (ticks !== undefined) {
      this.pcr = Math.round((ticks / 90000) * 1e6) / 1e6;
    }
  }

  /**
   * mkPts looks up this.program in the supplied tick table,
   * divides by 90000, rounds to 6 decimal places, and stores the result in this.pts.
   * If the program key is missing the field remains null.
   */
  mkPts(table: Record<number, number>): void {
    const ticks = table[this.program];
    if (ticks !== undefined) {
      this.pts = Math.round((ticks / 90000) * 1e6) / 1e6;
    }
  }
}
