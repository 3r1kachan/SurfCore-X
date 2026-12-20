export {
  WIRE,
  CodecError,
  ProtoReader,
  ProtoWriter,
  normalizeCodecOptions,
  zigzag32Encode,
  zigzag32Decode,
  zigzag64Encode,
  zigzag64Decode,
} from './wire.js';
export {
  createSchema,
  createRegistry,
  encodeMessage,
  decodeMessage,
  encodeMessageHex,
  decodeMessageHex,
} from './schema.js';
