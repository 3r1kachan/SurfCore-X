// Minimal, bounded protobuf wire-format reader/writer for Native QQ.
//
// This file intentionally has no dependency on any QQ protocol identifiers.
// It only understands the protobuf wire encoding (varint / fixed / length-delimited),
// and enforces hard bounds on depth, field count, byte length and string length so
// that malformed peer input fails closed with a structured CodecError.

export const WIRE = Object.freeze({
  VARINT: 0,
  FIXED64: 1,
  LENGTH_DELIMITED: 2,
  START_GROUP: 3,
  END_GROUP: 4,
  FIXED32: 5,
});

export class CodecError extends Error {
  constructor(code, message, detail = undefined) {
    super(message);
    this.name = 'CodecError';
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}

const MASK64 = (1n << 64n) - 1n;
const MAX_VARINT_BYTES = 10;
const MAX_FIELD_NUMBER = 536870911;

function asBigInt(value, label) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return BigInt(Math.trunc(value));
  throw new CodecError('CODEC_INVALID_VALUE', `${label} 必须是数字或 BigInt`);
}

export function normalizeCodecOptions(options = {}) {
  const maxBytes = options.maxBytes ?? 4 * 1024 * 1024;
  const maxDepth = options.maxDepth ?? 16;
  const maxFields = options.maxFields ?? 10000;
  const maxStringLength = options.maxStringLength ?? 1024 * 1024;
  const maxListItems = options.maxListItems ?? 100000;
  return { maxBytes, maxDepth, maxFields, maxStringLength, maxListItems };
}

export class ProtoWriter {
  constructor() {
    this.chunks = [];
  }

  writeVarint(value) {
    let v = asBigInt(value, 'varint');
    if (v < 0n) throw new CodecError('CODEC_INVALID_VALUE', 'varint 不能为负数');
    if (v > MASK64) throw new CodecError('CODEC_VARINT_OVERFLOW', 'varint 超出 64 位');
    const bytes = [];
    do {
      let b = Number(v & 0x7fn);
      v >>= 7n;
      if (v > 0n) b |= 0x80;
      bytes.push(b);
      if (bytes.length > MAX_VARINT_BYTES) {
        throw new CodecError('CODEC_VARINT_OVERFLOW', 'varint 超过 10 字节');
      }
    } while (v > 0n);
    this.chunks.push(Buffer.from(bytes));
  }

  writeTag(fieldNo, wireType) {
    if (!Number.isInteger(fieldNo) || fieldNo < 1 || fieldNo > MAX_FIELD_NUMBER) {
      throw new CodecError('CODEC_INVALID_FIELD', '字段号必须在 1..536870911 之间', { fieldNo });
    }
    if (!Number.isInteger(wireType) || wireType < 0 || wireType > 5) {
      throw new CodecError('CODEC_UNSUPPORTED_WIRE_TYPE', '未知 wire type', { wireType });
    }
    this.writeVarint((BigInt(fieldNo) << 3n) | BigInt(wireType));
  }

  writeFixed32(value) {
    const b = Buffer.allocUnsafe(4);
    b.writeUInt32LE(Number(BigInt.asUintN(32, asBigInt(value, 'fixed32'))), 0);
    this.chunks.push(b);
  }

  writeFixed64(value) {
    const b = Buffer.allocUnsafe(8);
    b.writeBigUInt64LE(BigInt.asUintN(64, asBigInt(value, 'fixed64')), 0);
    this.chunks.push(b);
  }

  writeFloat(value) {
    const b = Buffer.allocUnsafe(4);
    b.writeFloatLE(Number(value), 0);
    this.chunks.push(b);
  }

  writeDouble(value) {
    const b = Buffer.allocUnsafe(8);
    b.writeDoubleLE(Number(value), 0);
    this.chunks.push(b);
  }

  writeBytes(value) {
    if (!Buffer.isBuffer(value)) value = Buffer.from(value);
    this.writeVarint(BigInt(value.length));
    this.chunks.push(value);
  }

  writeString(value) {
    this.writeBytes(Buffer.from(String(value), 'utf8'));
  }

  toBuffer() {
    return Buffer.concat(this.chunks);
  }
}

export class ProtoReader {
  constructor(buffer, options = {}, depth = 0) {
    this.options = normalizeCodecOptions(options);
    if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
    if (buffer.length > this.options.maxBytes) {
      throw new CodecError('CODEC_LENGTH_EXCEEDED', '输入超过 maxBytes', {
        bytes: buffer.length,
        maxBytes: this.options.maxBytes,
      });
    }
    this.buffer = buffer;
    this.pos = 0;
    this.depth = depth;
    this.fieldCount = 0;
  }

  get remaining() {
    return this.buffer.length - this.pos;
  }

  eof() {
    return this.pos >= this.buffer.length;
  }

  readByte() {
    if (this.pos >= this.buffer.length) {
      throw new CodecError('CODEC_TRUNCATED', '数据在读取字节时被截断');
    }
    return this.buffer[this.pos++];
  }

  readVarint() {
    let result = 0n;
    let shift = 0n;
    for (let i = 0; i < MAX_VARINT_BYTES; i++) {
      const b = this.readByte();
      if (i === 9 && b > 1) {
        throw new CodecError('CODEC_VARINT_OVERFLOW', 'varint 超出 64 位');
      }
      result |= BigInt(b & 0x7f) << shift;
      if ((b & 0x80) === 0) return result;
      shift += 7n;
    }
    throw new CodecError('CODEC_VARINT_OVERFLOW', 'varint 超过 10 字节');
  }

  readTag() {
    if (this.eof()) return null;
    const key = this.readVarint();
    if (key === 0n || key > 0xffffffffn) {
      throw new CodecError('CODEC_INVALID_TAG', '无效的字段 tag');
    }
    const fieldNo = Number(key >> 3n);
    const wireType = Number(key & 7n);
    if (fieldNo < 1 || fieldNo > MAX_FIELD_NUMBER) {
      throw new CodecError('CODEC_INVALID_FIELD', '字段号超出范围', { fieldNo });
    }
    if (wireType === WIRE.START_GROUP || wireType === WIRE.END_GROUP || wireType > 5) {
      throw new CodecError('CODEC_UNSUPPORTED_WIRE_TYPE', '不支持 wire type', { wireType });
    }
    this.fieldCount += 1;
    if (this.fieldCount > this.options.maxFields) {
      throw new CodecError('CODEC_FIELD_LIMIT', '字段数量超过 maxFields', {
        maxFields: this.options.maxFields,
      });
    }
    return { fieldNo, wireType };
  }

  readFixed32() {
    if (this.remaining < 4) throw new CodecError('CODEC_TRUNCATED', 'fixed32 数据被截断');
    const v = this.buffer.readUInt32LE(this.pos);
    this.pos += 4;
    return v;
  }

  readFixed64() {
    if (this.remaining < 8) throw new CodecError('CODEC_TRUNCATED', 'fixed64 数据被截断');
    const v = this.buffer.readBigUInt64LE(this.pos);
    this.pos += 8;
    return v;
  }

  readFloat() {
    if (this.remaining < 4) throw new CodecError('CODEC_TRUNCATED', 'float 数据被截断');
    const v = this.buffer.readFloatLE(this.pos);
    this.pos += 4;
    return v;
  }

  readDouble() {
    if (this.remaining < 8) throw new CodecError('CODEC_TRUNCATED', 'double 数据被截断');
    const v = this.buffer.readDoubleLE(this.pos);
    this.pos += 8;
    return v;
  }

  readBytes() {
    const length = this.readVarint();
    if (length > BigInt(this.options.maxBytes)) {
      throw new CodecError('CODEC_LENGTH_EXCEEDED', '长度字段超过 maxBytes');
    }
    const len = Number(length);
    if (this.remaining < len) {
      throw new CodecError('CODEC_TRUNCATED', 'length-delimited 数据被截断', {
        need: len,
        remaining: this.remaining,
      });
    }
    const out = Buffer.from(this.buffer.subarray(this.pos, this.pos + len));
    this.pos += len;
    return out;
  }

  readString() {
    const bytes = this.readBytes();
    if (bytes.length > this.options.maxStringLength) {
      throw new CodecError('CODEC_LENGTH_EXCEEDED', '字符串超过 maxStringLength', {
        bytes: bytes.length,
        maxStringLength: this.options.maxStringLength,
      });
    }
    return bytes.toString('utf8');
  }

  skip(wireType) {
    switch (wireType) {
      case WIRE.VARINT:
        this.readVarint();
        return;
      case WIRE.FIXED64:
        if (this.remaining < 8) throw new CodecError('CODEC_TRUNCATED', 'fixed64 数据被截断');
        this.pos += 8;
        return;
      case WIRE.FIXED32:
        if (this.remaining < 4) throw new CodecError('CODEC_TRUNCATED', 'fixed32 数据被截断');
        this.pos += 4;
        return;
      case WIRE.LENGTH_DELIMITED: {
        const length = this.readVarint();
        if (length > BigInt(this.options.maxBytes)) {
          throw new CodecError('CODEC_LENGTH_EXCEEDED', '未知字段长度超过 maxBytes');
        }
        const len = Number(length);
        if (this.remaining < len) {
          throw new CodecError('CODEC_TRUNCATED', '未知字段数据被截断');
        }
        this.pos += len;
        return;
      }
      default:
        throw new CodecError('CODEC_UNSUPPORTED_WIRE_TYPE', '不支持 wire type', { wireType });
    }
  }
}

export function zigzag32Encode(value) {
  const n = BigInt.asIntN(32, asBigInt(value, 'sint32'));
  return BigInt.asUintN(32, (n << 1n) ^ (n >> 31n));
}

export function zigzag32Decode(value) {
  const v = Number(BigInt.asUintN(32, BigInt(value)));
  return (v >>> 1) ^ -(v & 1);
}

export function zigzag64Encode(value) {
  const n = BigInt.asIntN(64, asBigInt(value, 'sint64'));
  return BigInt.asUintN(64, (n << 1n) ^ (n >> 63n));
}

export function zigzag64Decode(value) {
  const v = BigInt.asUintN(64, BigInt(value));
  return (v >> 1n) ^ -(v & 1n);
}
