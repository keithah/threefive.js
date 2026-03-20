/**
 * Extract an AAC/HLS PTS from an Apple PRIV ID3 frame.
 *
 * Apple embeds a 90 kHz clock-tick timestamp in HLS ADTS/MP3 segments via a
 * PRIV ID3 frame with owner "com.apple.streaming.transportStreamTimestamp".
 * Two encoding variants exist in the wild:
 *   1. Float-string: ASCII digit string, e.g. "8100000000" (most common)
 *   2. 8-byte big-endian integer (used by some Apple toolchains)
 *
 * NOTE: Despite the Python reference naming this `_syncsafe5`, the encoding
 * is plain big-endian — NOT ID3 syncsafe. Do not apply syncsafe decoding.
 *
 * @param data Raw PRIV frame value bytes (the bytes after the null-terminated
 *   owner string in the PRIV frame body).
 * @returns Timestamp in seconds, or `null` if the data cannot be decoded.
 */
export function extractAacPts(data: Uint8Array): number | null {
  // 33-bit MPEG clock rolls over at 2^33 / 90000 ≈ 95443.717678 seconds.
  const ROLLOVER = 95443.717678;

  // ── Float-string path ──────────────────────────────────────────────────────
  // Strip leading null bytes, then attempt to decode as ASCII digits.
  let start = 0;
  while (start < data.length && data[start] === 0) start++;
  const stripped = data.subarray(start);

  if (stripped.length > 0) {
    const str = new TextDecoder('ascii').decode(stripped);
    const parsed = parseFloat(str);
    if (isFinite(parsed)) {
      return (parsed / 90000) % ROLLOVER;
    }
  }

  // ── 8-byte big-endian path ─────────────────────────────────────────────────
  // Use original `data` (not stripped) — the 8-byte form has no leading nulls.
  if (data.length === 8) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const high = view.getUint32(0, false); // big-endian
    const low = view.getUint32(4, false);
    return ((high * 2 ** 32 + low) / 90000) % ROLLOVER;
  }

  return null;
}
