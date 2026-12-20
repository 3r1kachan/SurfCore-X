// Schema-driven protobuf encoding used by the Native QQ wire codec.
// No QQ command numbers or field numbers live here; those belong to a separate
// declarative protocol profile (see docs/plans/qq-native-protocol-design.md).

import {
  CodecError,
  WIRE,
  ProtoReader,
  ProtoWriter,
  normalizeCodecOptions,
  zigzag32Encode,
  zigzag32Decode,
  zigzag64Encode,
  zigzag64Decode,
} from './wire.js';

const NUMERIC_WIRE_TYPES = Object.freeze({
  uint32: WIRE.VARINT,
  uint64: WIRE.VARINT,
  int32: WIRE.VARINT,
  int64: WIRE.VARINT,
  sint32: WIRE.VARINT,
  sint64: WIRE.VARINT,
  bool: WIRE.VARINT,
  enum: WIRE.VARINT,
  fixed32: WIRE.FIXED32,
  sfixed32: WIRE.FIXED32,
  float: WIRE.FIXED32,
  fixed64: WIRE.FIXED64,
  sfixed64: WIRE.FIXED64,
  double: WIRE.FIXED64,
  string: WIRE.LENGTH_DELIMITED,
  bytes: WIRE.LENGTH_DELIMITED,
  message: WIRE.LENGTH_DELIMITED,
});

const PACKABLE_TYPES = new Set([
  'uint32',
  'uint64',
  'int32',
  'int64',
  'sint32',
  'sint64',
  'bool',
  'enum',
  'fixed32',
  'sfixed32',
  'float',
  'fixed64',
  'sfixed64',
  'double',
]);

export function createSchema(definition) {
  if (!definition || typeof definition !== 'object') {
    throw new CodecError('CODEC_SCHEMA_INVALID', 'schema 必须是对象');
  }
  const name = String(definition.name || 'Anonymous');
  const fields = [];
  const byNo = new Map();
  const byName = new Map();
  for (const raw of definition.fields || []) {
    if (!raw || !Number.isInteger(raw.no) || !raw.name) {
      throw new CodecError('CODEC_SCHEMA_INVALID', `${name}: 字段需要整数 no 与 name`);
    }
    if (byNo.has(raw.no)) {
      throw new CodecError('CODEC_SCHEMA_INVALID', `${name}: 字段号重复`, { no: raw.no });
    }
    if (byName.has(raw.name)) {
      throw new CodecError('CODEC_SCHEMA_INVALID', `${name}: 字段名重复`, { name: raw.name });
    }
    const type = String(raw.type || 'bytes');
    if (!Object.prototype.hasOwnProperty.call(NUMERIC_WIRE_TYPES, type)) {
      throw new CodecError('CODEC_SCHEMA_INVALID', `${name}.${raw.name}: 未知字段类型 ${type}`);
    }
    if (type === 'message' && !raw.message) {
      throw new CodecError('CODEC_SCHEMA_INVALID', `${name}.${raw.name}: message 字段缺少 message schema`);
    }
    const field = Object.freeze({
      no: raw.no,
      name: String(raw.name),
      type,
      repeated: Boolean(raw.repeated),
      packed: Boolean(raw.packed),
      message: raw.message || null,
    });
    fields.push(field);
    byNo.set(field.no, field);
    byName.set(field.name, field);
  }
  return Object.freeze({ name, fields: Object.freeze(fields), byNo, byName });
}

export function createRegistry() {
  const messages = new Map();
  return {
    register(schema) {
      if (!schema || !schema.name) throw new CodecError('CODEC_SCHEMA_INVALID', 'register 需要 schema');
      messages.set(schema.name, schema);
      return schema;
    },
    get(name) {
      return messages.get(name) || null;
    },
    names() {
      return [...messages.keys()];
    },
  };
}

function valueOf(obj, field) {
  if (obj == null) return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, field.name)) return obj[field.name];
  if (Object.prototype.hasOwnProperty.call(obj, field.no)) return obj[field.no];
  return undefined;
}

function encodeScalarPayload(writer, field, value) {
  switch (field.type) {
    case 'uint32': {
      const v = BigInt.asUintN(32, BigInt(value ?? 0));
      writer.writeVarint(v);
      return;
    }
    case 'uint64': {
      const v = BigInt.asUintN(64, BigInt(value ?? 0));
      writer.writeVarint(v);
      return;
    }
    case 'int32': {
      const v = BigInt.asIntN(32, BigInt(value ?? 0));
      writer.writeVarint(BigInt.asUintN(64, v));
      return;
    }
    case 'int64': {
      const v = BigInt.asIntN(64, BigInt(value ?? 0));
      writer.writeVarint(BigInt.asUintN(64, v));
      return;
    }
    case 'sint32':
      writer.writeVarint(zigzag32Encode(value ?? 0));
      return;
    case 'sint64':
      writer.writeVarint(zigzag64Encode(value ?? 0));
      return;
    case 'bool':
      writer.writeVarint(value ? 1n : 0n);
      return;
    case 'enum':
      writer.writeVarint(BigInt(value ?? 0));
      return;
    case 'fixed32':
      writer.writeFixed32(value ?? 0);
      return;
    case 'sfixed32': {
      const n = Number(BigInt.asIntN(32, BigInt(value ?? 0)));
      writer.writeFixed32(BigInt.asUintN(32, BigInt(n)));
      return;
    }
    case 'fixed64':
      writer.writeFixed64(value ?? 0);
      return;
    case 'sfixed64': {
      const n = BigInt.asIntN(64, BigInt(value ?? 0));
      writer.writeFixed64(BigInt.asUintN(64, n));
      return;
    }
    case 'float':
      writer.writeFloat(value ?? 0);
      return;
    case 'double':
      writer.writeDouble(value ?? 0);
      return;
    case 'string':
      writer.writeString(value ?? '');
      return;
    case 'bytes':
      writer.writeBytes(value ?? Buffer.alloc(0));
      return;
    default:
      throw new CodecError('CODEC_SCHEMA_INVALID', `不支持的字段类型 ${field.type}`);
  }
}

function encodeField(writer, field, value, options, depth) {
  if (value === undefined || value === null) return;
  if (field.type === 'message') {
    if (depth + 1 > options.maxDepth) {
      throw new CodecError('CODEC_DEPTH_EXCEEDED', '嵌套消息超过 maxDepth', {
        maxDepth: options.maxDepth,
      });
    }
    const nested = encodeMessageInternal(field.message, value, options, depth + 1);
    writer.writeTag(field.no, WIRE.LENGTH_DELIMITED);
    writer.writeBytes(nested);
    return;
  }
  writer.writeTag(field.no, NUMERIC_WIRE_TYPES[field.type]);
  encodeScalarPayload(writer, field, value);
}

function encodeMessageInternal(schema, value, options, depth) {
  if (depth > options.maxDepth) {
    throw new CodecError('CODEC_DEPTH_EXCEEDED', '嵌套消息超过 maxDepth', {
      maxDepth: options.maxDepth,
    });
  }
  if (!schema || !schema.fields) throw new CodecError('CODEC_SCHEMA_INVALID', '缺少 schema');
  const writer = new ProtoWriter();
  const source = value || {};
  for (const field of schema.fields) {
    const v = valueOf(source, field);
    if (v === undefined || v === null) continue;
    if (field.repeated) {
      if (!Array.isArray(v)) {
        throw new CodecError('CODEC_INVALID_VALUE', `${schema.name}.${field.name} 应为数组`);
      }
      if (v.length > options.maxListItems) {
        throw new CodecError('CODEC_LENGTH_EXCEEDED', 'repeated 字段元素数量超过 maxListItems', {
          maxListItems: options.maxListItems,
        });
      }
      if (field.packed && PACKABLE_TYPES.has(field.type) && v.length > 0) {
        const packed = new ProtoWriter();
        for (const item of v) encodeScalarPayload(packed, field, item);
        writer.writeTag(field.no, WIRE.LENGTH_DELIMITED);
        writer.writeBytes(packed.toBuffer());
      } else {
        for (const item of v) encodeField(writer, field, item, options, depth);
      }
    } else {
      encodeField(writer, field, v, options, depth);
    }
  }
  return writer.toBuffer();
}

export function encodeMessage(schema, value, options = {}) {
  const opts = normalizeCodecOptions(options);
  const buffer = encodeMessageInternal(schema, value, opts, 0);
  if (buffer.length > opts.maxBytes) {
    throw new CodecError('CODEC_LENGTH_EXCEEDED', '编码结果超过 maxBytes', {
      bytes: buffer.length,
      maxBytes: opts.maxBytes,
    });
  }
  return buffer;
}

function decodeScalarPayload(reader, field) {
  switch (field.type) {
    case 'uint32':
      return Number(BigInt.asUintN(32, reader.readVarint()));
    case 'uint64':
      return BigInt.asUintN(64, reader.readVarint());
    case 'int32':
      return Number(BigInt.asIntN(32, reader.readVarint()));
    case 'int64':
      return BigInt.asIntN(64, reader.readVarint());
    case 'sint32':
      return zigzag32Decode(reader.readVarint());
    case 'sint64':
      return zigzag64Decode(reader.readVarint());
    case 'bool':
      return reader.readVarint() !== 0n;
    case 'enum':
      return Number(BigInt.asIntN(32, reader.readVarint()));
    case 'fixed32':
      return reader.readFixed32();
    case 'sfixed32':
      return reader.readFixed32() | 0;
    case 'fixed64':
      return reader.readFixed64();
    case 'sfixed64':
      return BigInt.asIntN(64, reader.readFixed64());
    case 'float':
      return reader.readFloat();
    case 'double':
      return reader.readDouble();
    case 'string': {
      return reader.readString();
    }
    case 'bytes':
      return reader.readBytes();
    default:
      throw new CodecError('CODEC_SCHEMA_INVALID', `不支持的字段类型 ${field.type}`);
  }
}

function decodeMessageInternal(reader, schema, options, depth) {
  if (depth > options.maxDepth) {
    throw new CodecError('CODEC_DEPTH_EXCEEDED', '嵌套消息超过 maxDepth', {
      maxDepth: options.maxDepth,
    });
  }
  if (!schema || !schema.fields) throw new CodecError('CODEC_SCHEMA_INVALID', '缺少 schema');
  const out = {};
  const seen = new Set();
  while (!reader.eof()) {
    const tag = reader.readTag();
    if (!tag) break;
    const field = schema.byNo.get(tag.fieldNo);
    if (!field) {
      reader.skip(tag.wireType);
      continue;
    }
    if (field.type === 'message') {
      if (tag.wireType !== WIRE.LENGTH_DELIMITED) {
        throw new CodecError('CODEC_WIRE_TYPE_MISMATCH', `${schema.name}.${field.name} wire type 不匹配`, {
          expected: WIRE.LENGTH_DELIMITED,
          got: tag.wireType,
        });
      }
      const bytes = reader.readBytes();
      const nested = decodeMessageInternal(
        new ProtoReader(bytes, options, depth + 1),
        field.message,
        options,
        depth + 1,
      );
      if (field.repeated) {
        if (!out[field.name]) out[field.name] = [];
        out[field.name].push(nested);
        if (out[field.name].length > options.maxListItems) {
          throw new CodecError('CODEC_LENGTH_EXCEEDED', 'repeated 字段元素数量超过 maxListItems', {
            maxListItems: options.maxListItems,
          });
        }
      } else {
        out[field.name] = nested;
      }
      seen.add(field.no);
      continue;
    }
    const expectedWire = NUMERIC_WIRE_TYPES[field.type];
    if (field.repeated && PACKABLE_TYPES.has(field.type) && tag.wireType === WIRE.LENGTH_DELIMITED) {
      const packed = new ProtoReader(reader.readBytes(), options, depth + 1);
      if (!out[field.name]) out[field.name] = [];
      while (!packed.eof()) {
        out[field.name].push(decodeScalarPayload(packed, field));
        if (out[field.name].length > options.maxListItems) {
          throw new CodecError('CODEC_LENGTH_EXCEEDED', 'repeated 字段元素数量超过 maxListItems', {
            maxListItems: options.maxListItems,
          });
        }
      }
      seen.add(field.no);
      continue;
    }
    if (tag.wireType !== expectedWire) {
      throw new CodecError('CODEC_WIRE_TYPE_MISMATCH', `${schema.name}.${field.name} wire type 不匹配`, {
        expected: expectedWire,
        got: tag.wireType,
      });
    }
    const decoded = decodeScalarPayload(reader, field);
    if (field.repeated) {
      if (!out[field.name]) out[field.name] = [];
      out[field.name].push(decoded);
      if (out[field.name].length > options.maxListItems) {
        throw new CodecError('CODEC_LENGTH_EXCEEDED', 'repeated 字段元素数量超过 maxListItems', {
          maxListItems: options.maxListItems,
        });
      }
    } else {
      out[field.name] = decoded;
    }
    seen.add(field.no);
  }
  return out;
}

export function decodeMessage(schema, input, options = {}) {
  const opts = normalizeCodecOptions(options);
  const reader = new ProtoReader(input, opts, 0);
  return decodeMessageInternal(reader, schema, opts, 0);
}

export function encodeMessageHex(schema, value, options = {}) {
  return encodeMessage(schema, value, options).toString('hex');
}

export function decodeMessageHex(schema, hex, options = {}) {
  return decodeMessage(schema, Buffer.from(String(hex).replace(/\s+/g, ''), 'hex'), options);
}

export { CodecError };
