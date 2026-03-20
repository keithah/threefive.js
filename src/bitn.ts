/**
 * bitn.ts — port of threefive/bitn.py (Bitn class, decode path only)
 *
 * Stores the entire byte array as one BigInt so bit-slicing works across byte
 * boundaries without alignment constraints — the same strategy Python uses with
 * its arbitrary-precision integers.
 */

export class Bitn {
  /** Remaining readable bits (counts down as bits are consumed). */
  idx: number;
  /** All input bytes packed into a single BigInt, MSB first. */
  private bits: bigint;

  constructor(data: Uint8Array) {
    this.idx = data.length * 8;
    let n = 0n;
    for (const byte of data) {
      n = (n << 8n) | BigInt(byte);
    }
    this.bits = n;
  }

  /** Read numBits from the current position and return as a JS number. */
  asInt(numBits: number): number {
    this.idx -= numBits;
    const mask = (1n << BigInt(numBits)) - 1n;
    return Number((this.bits >> BigInt(this.idx)) & mask);
  }

  /** Read numBits and return as 90kHz clock seconds (PTS). */
  as90k(numBits: number): number {
    return round6(this.asInt(numBits) / 90000);
  }

  /** Read numBits and return the hex string (with 0x prefix, even-length). */
  asHex(numBits: number): string {
    const n = this.asInt(numBits);
    const h = n.toString(16);
    return '0x' + (h.length % 2 === 0 ? h : '0' + h);
  }

  /** Read numBits and return as a UTF-8/ASCII string. */
  asCharset(numBits: number, charset: 'ascii' | 'utf-8' | null = 'ascii'): string | Uint8Array {
    const n = this.asInt(numBits);
    const byteCount = numBits >> 3;
    const bytes = new Uint8Array(byteCount);
    let tmp = n;
    for (let i = byteCount - 1; i >= 0; i--) {
      bytes[i] = Number(BigInt(tmp) & 0xffn);
      tmp = Math.floor(tmp / 256);
    }
    if (charset === null) return bytes;
    return new TextDecoder(charset).decode(bytes);
  }

  /** Read numBits as raw bytes. */
  asBytes(numBits: number): Uint8Array {
    return this.asCharset(numBits, null) as Uint8Array;
  }

  /** Read 1 bit and return as boolean. */
  asFlag(numBits = 1): boolean {
    return (this.asInt(numBits) & 1) === 1;
  }

  /** Skip numBits without reading them (equivalent to forwarding the cursor). */
  forward(numBits: number): void {
    this.idx -= numBits;
  }
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

// ── NBin — bit-packing encoder (write-side complement to Bitn) ───────────────

/**
 * NBin — port of threefive/bitn.py NBin class.
 *
 * Packs values into a bit stream, MSB first.  Uses a `bigint` accumulator so
 * that 33-bit PTS values don't overflow JS 32-bit integer arithmetic.
 */
export class NBin {
  /** Current bit accumulator (BigInt to handle 33-bit PTS without overflow). */
  private _nbits = 0n;
  /** Number of bits currently buffered in `_nbits`. */
  private _idx = 0;
  /** Completed bytes, appended by `_flush()`. */
  bites: number[] = [];

  /**
   * Append `bits` bits of `value` to the bit stream (big-endian / MSB first).
   * Calls `_flush()` whenever a complete byte is ready.
   */
  addInt(value: number, bits: number): void {
    this._nbits = (this._nbits << BigInt(bits)) | BigInt(value);
    this._idx += bits;
    if (this._idx % 8 === 0) {
      this._flush();
    }
  }

  /** Append a single boolean flag as 1 bit. */
  addFlag(flag: boolean): void {
    this.addInt(flag ? 1 : 0, 1);
  }

  /**
   * Append `n` bits of 1s (reserved / set-to-1 fields).
   * For n > 30 (e.g. 33) loops in safe chunks.
   */
  reserve(n: number): void {
    let remaining = n;
    while (remaining > 0) {
      const chunk = Math.min(remaining, 30);
      this.addInt((1 << chunk) - 1, chunk);
      remaining -= chunk;
    }
  }

  /**
   * Append `n` bits of 1s (forward/reserved padding).
   * Alias for `reserve()` — both write 1s.
   */
  forward(n: number): void {
    this.reserve(n);
  }

  /** Append `n` bits of 0s. */
  zeroed(n: number): void {
    let remaining = n;
    while (remaining > 0) {
      const chunk = Math.min(remaining, 30);
      this.addInt(0, chunk);
      remaining -= chunk;
    }
  }

  /**
   * Append `seconds` as a `bits`-wide 90kHz PTS tick count (default 33 bits).
   * Rounds to the nearest tick.
   */
  add90k(seconds: number, bits = 33): void {
    this.addInt(Math.round(seconds * 90000), bits);
  }

  /**
   * Flush any remaining buffered bits (right-padded with zeros) and return
   * the accumulated bytes as a `Uint8Array`.
   */
  toBytes(): Uint8Array {
    if (this._idx > 0) {
      // Pad remaining bits to a full byte boundary (right-pad with zeros).
      const pad = 8 - (this._idx % 8);
      this._nbits = this._nbits << BigInt(pad);
      this._idx += pad;
      this._flush();
    }
    return new Uint8Array(this.bites);
  }

  // ── private ────────────────────────────────────────────────────────────────

  /**
   * Convert `_nbits` (exactly `_idx` bits wide) to big-endian bytes and
   * append to `bites`, then reset the accumulator.
   */
  private _flush(): void {
    const byteCount = this._idx >> 3;
    let tmp = this._nbits;
    const bytes: number[] = new Array(byteCount);
    for (let i = byteCount - 1; i >= 0; i--) {
      bytes[i] = Number(tmp & 0xFFn);
      tmp >>= 8n;
    }
    for (const b of bytes) this.bites.push(b);
    this._nbits = 0n;
    this._idx = 0;
  }
}
