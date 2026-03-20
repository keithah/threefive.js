/**
 * stream-types.ts
 *
 * Ported from threefive/streamtypes.py.
 * Exports streamTypeMap: Record<number, string> with all static entries
 * plus range-expansion loops for Reserved and Private stream types.
 */

export const streamTypeMap: Record<number, string> = {
  0x00: 'Reserved',
  0x01: 'MPEG-1 video',
  0x02: 'H.262  video',
  0x03: 'MPEG-2 audio',
  0x04: 'MPEG-2 halved sample rate audio',
  0x05: 'MPEG-2 tabled data',
  0x06: 'MPEG-2 binary data',
  0x07: 'ISO/IEC 13522 (MHEG)',
  0x08: 'H.222 and  DSM CC',
  0x09: 'H.222 and auxiliary data',
  0x0a: 'DSM CC multiprotocol encapsulation',
  0x0b: 'DSM CC U-N messages',
  0x0c: 'DSM CC stream descriptors',
  0x0d: 'DSM CC tabled data',
  0x0e: 'auxiliary data',
  0x0f: 'ADTS AAC ',
  0x10: 'MPEG-4 H.263 based video',
  0x11: 'MPEG-4 LOAS multi-format framed audio',
  0x12: 'MPEG-4 FlexMux',
  0x13: 'MPEG-4 FlexMux',
  0x14: 'DSM CC ',
  0x15: 'ID3',
  0x16: 'Sectioned metadata',
  0x17: 'DSM CC Data Carousel metadata',
  0x18: 'DSM CC Object Carousel metadata',
  0x19: 'Synchronized Download Protocol metadata',
  0x1a: 'IPMP',
  0x1b: 'H.264',
  0x1c: 'MPEG-4 raw audio)',
  0x1d: 'MPEG-4 text',
  0x1e: 'MPEG-4 auxiliary video',
  0x1f: 'SVC (MPEG-4 AVC sub-bitstream)',
  0x20: 'MVC (MPEG-4 AVC sub-bitstream)',
  0x21: 'JPEG 2000 video',
  // 0x22 - 0x23: Reserved (range-expanded below)
  0x24: ' H.265',
  // 0x25 - 0x41: Reserved (range-expanded below)
  0x42: 'Chinese Video Standard',
  // 0x43 - 0x7e: Reserved (range-expanded below)
  0x7f: ' DRM Trash',
  0x80: 'H.262 with DES-64-CBC ',
  0x81: 'AC-3',
  0x82: 'SCTE subtitle',
  0x83: 'Dolby TrueHD audio ',
  0x84: 'AC-3',
  0x85: 'DTS 8 channel audio for Blu-ray',
  0x86: 'SCTE-35',
  0x87: 'AC-3 up to 16 channel audio for ATSC',
  // 0x88 - 0x89: Privately defined (range-expanded below)
  0x90: 'Blu-ray Presentation Graphic Stream (subtitling)',
  0x91: 'ATSC DSM CC Network Resources table',
  // 0x92 - 0xBF: Privately defined (range-expanded below)
  0xc0: 'DigiCipher II text',
  0xc1: 'AC-3  with AES-128-CBC ',
  0xc2: 'ATSC DSM CC synchronous data',
  // 0xC3 - 0xCE: Privately defined (range-expanded below)
  0xcf: 'ADTS AAC with AES-128-CBC frame encryption',
  0xd0: 'Privately defined.',
  0xd1: 'BBC Dirac ',
  0xd2: 'AVS2 ',
  0xd3: 'AVS3 Audio',
  0xd4: 'AVS3 Video ',
  // 0xD5 - 0xDA: Privately defined (range-expanded below)
  0xdb: ' H.264 with AES-128-CBC slice encryption',
  // 0xDC - 0xE9: Privately defined (range-expanded below)
  0xea: 'Windows janky media v9',
  // 0xEB - 0xFB: Privately defined (range-expanded below)
  0xfc: 'KLV',
};

// Range-expand Reserved entries — mirrors Python others["Reserved"] ranges:
//   range(0x22, 0x23) + range(0x25, 0x41) + range(0x43, 0x7E)
const reservedRanges: Array<[number, number]> = [
  [0x22, 0x23],
  [0x25, 0x41],
  [0x43, 0x7e],
];
for (const [start, end] of reservedRanges) {
  for (let i = start; i < end; i++) {
    streamTypeMap[i] = 'Reserved';
  }
}

// Range-expand Private entries — mirrors Python others["Private"] ranges:
//   range(0x88, 0x89) + range(0x92, 0xBF) + range(0xC3, 0xCE)
//   + range(0xD5, 0xDA) + range(0xDC, 0xE9) + range(0xEB, 0xFB) + range(0xFD, 0xFF)
const privateRanges: Array<[number, number]> = [
  [0x88, 0x89],
  [0x92, 0xbf],
  [0xc3, 0xce],
  [0xd5, 0xda],
  [0xdc, 0xe9],
  [0xeb, 0xfb],
  [0xfd, 0xff],
];
for (const [start, end] of privateRanges) {
  for (let i = start; i < end; i++) {
    streamTypeMap[i] = 'Private';
  }
}
