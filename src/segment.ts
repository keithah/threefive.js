/**
 * segment.ts
 *
 * Segment extends Stream for HLS/fixed-size MPEGTS segments.
 * decode() returns a SegmentResult with cues and PTS timing info.
 * Port of threefive/segment.py (decode path only; no AES).
 */

import { Stream } from './stream.js';
import type { Cue } from './cue.js';

export interface SegmentResult {
  cues: Cue[];
  ptsStart: number | null;
  ptsEnd: number | null;
  duration: number | null;
}

export class Segment extends Stream {
  /**
   * decode parses a MPEGTS segment buffer and returns cues + PTS window.
   */
  decode(data: Uint8Array): SegmentResult {
    const cues = this.demux(data);

    // ptsStart from the first PTS seen for any program
    let ptsStart: number | null = null;
    const startEntries = Object.values(this.maps.prgmStart);
    if (startEntries.length > 0) {
      ptsStart = this.as90k(startEntries[0]);
    }

    // ptsEnd from the most recent PTS seen for any program
    let ptsEnd: number | null = null;
    const endEntries = Object.values(this.maps.prgmPts);
    if (endEntries.length > 0) {
      ptsEnd = this.as90k(endEntries[0]);
    }

    const duration =
      ptsStart !== null && ptsEnd !== null
        ? Math.round((ptsEnd - ptsStart) * 1e6) / 1e6
        : null;

    return { cues, ptsStart, ptsEnd, duration };
  }
}
