/**
 * threefive — JavaScript port of the Python threefive SCTE-35 library.
 *
 * Primary entry point:
 *   import { Cue } from 'threefive';
 *   const cue = new Cue('/DAvAAAAAAAA///wBQb+dGKQoAAZAhdDVUVJSAAAjn+fCAgAAAAALKChijUCAKnMZ1g=');
 *   console.log(cue.command);   // SpliceInsert or TimeSignal instance
 *   console.log(cue.descriptors); // SegmentationDescriptor[], etc.
 */

export { Cue } from './cue.js';
export { SpliceInfoSection } from './section.js';
export {
  SpliceCommand,
  SpliceNull,
  SpliceInsert,
  TimeSignal,
  BandwidthReservation,
  PrivateCommand,
  commandMap,
} from './commands.js';
export {
  SpliceDescriptor,
  AvailDescriptor,
  DtmfDescriptor,
  SegmentationDescriptor,
  TimeDescriptor,
  PrivateDescriptor,
  spliceDescriptor,
  descriptorMap,
} from './descriptors.js';
export { Bitn } from './bitn.js';
export { table20, table22, SUB_SEG_TYPES } from './segmentation.js';
export { decodeUpid, type UpidResult } from './upids.js';
