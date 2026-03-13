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
