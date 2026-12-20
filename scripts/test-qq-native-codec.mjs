// W1-06: Native QQ protobuf wire codec (synthetic vectors, no real QQ protocol IDs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CodecError,
  WIRE,
  ProtoReader,
  ProtoWriter,
  createRegistry,
  createSchema,
  decodeMessage,
  decodeMessageHex,
  encodeMessage,
  encodeMessageHex,
  zigzag32Decode,
  zigzag32Encode,
  zigzag64Decode,
  zigzag64Encode,
} from '../src/qq-native/codec/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const vectors = JSON.parse(
  readFileSync(join(here, 'fixtures', 'qq-native', 'codec', 'vectors.json'), 'utf8'),
);

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS ${name}`);
}

function expectCode(fn, code, label) {
  let err = null;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  assert.ok(err, `${label}: 应抛出错误`);
  assert.ok(err instanceof CodecError, `${label}: 应为 CodecError，实际 ${err && err.name}`);
  assert.equal(err.code, code, `${label}: code 不符（${err.message}）`);
}

const Nested = createSchema({
  name: 'SyntheticNested',
  fields: [{ no: 1, name: 'v', type: 'uint32' }],
});
const Golden = createSchema({
  name: 'SyntheticGolden',
  fields: [
    { no: 1, name: 'a', type: 'uint32' },
    { no: 2, name: 'b', type: 'string' },
    { no: 3, name: 'c', type: 'message', message: Nested },
    { no: 4, name: 'vals', type: 'uint32', repeated: true, packed: true },
    { no: 5, name: 'fx', type: 'fixed32' },
    { no: 6, name: 'z', type: 'sint32' },
    { no: 7, name: 'ok', type: 'bool' },
    { no: 8, name: 'big', type: 'uint64' },
  ],
});

console.log('QQ Native codec（黄金向量 + 畸形输入边界）');

check('黄金向量编码与向量表一致', () => {
  const value = { ...vectors.golden.value, big: BigInt(vectors.golden.value.big) };
  assert.equal(encodeMessageHex(Golden, value), vectors.golden.hex);
  const decoded = decodeMessageHex(Golden, vectors.golden.hex);
  assert.equal(decoded.a, 150);
  assert.equal(decoded.b, 'testing');
  assert.deepEqual(decoded.c, { v: 150 });
  assert.deepEqual(decoded.vals, [3, 270, 86942]);
  assert.equal(decoded.fx, 0x12345678);
  assert.equal(decoded.z, -1);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.big, 18446744073709551615n);
});

check('空消息与未设置字段省略', () => {
  assert.equal(encodeMessageHex(Golden, {}), '');
  assert.deepEqual(decodeMessageHex(Golden, ''), {});
  const encoded = encodeMessageHex(Golden, { a: 0, ok: false, b: '' });
  assert.equal(encoded, '080012003800');
  assert.deepEqual(decodeMessageHex(Golden, encoded), { a: 0, b: '', ok: false });
});

check('未知字段被安全跳过，不污染已知字段', () => {
  const hex = vectors.golden.hex + vectors.unknown_field_prefix;
  const decoded = decodeMessageHex(Golden, hex);
  assert.equal(decoded.a, 150);
  assert.equal(decoded.b, 'testing');
  assert.equal(Object.keys(decoded).includes('99'), false);
});

check('未知字段数量受限（maxFields）', () => {
  let hex = '';
  for (let i = 0; i < 12; i++) hex += vectors.unknown_field_prefix;
  expectCode(
    () => decodeMessageHex(Golden, hex, { maxFields: 5 }),
    'CODEC_FIELD_LIMIT',
    'maxFields',
  );
});

check('zigzag32/64 往返与表一致', () => {
  for (const row of vectors.zigzag) {
    const v = BigInt(row.value);
    if (row.sint32 !== undefined) {
      assert.equal(String(zigzag32Encode(v)), row.sint32, `sint32 encode ${row.value}`);
      assert.equal(BigInt(zigzag32Decode(BigInt(row.sint32))), v, `sint32 decode ${row.value}`);
    }
    assert.equal(String(zigzag64Encode(v)), row.sint64, `sint64 encode ${row.value}`);
    assert.equal(zigzag64Decode(BigInt(row.sint64)), v, `sint64 decode ${row.value}`);
  }
});

check('64 位 ID 与有符号字段往返', () => {
  const Schema = createSchema({
    name: 'SyntheticIds',
    fields: [
      { no: 1, name: 'id', type: 'uint64' },
      { no: 2, name: 'sid', type: 'int64' },
      { no: 3, name: 'z64', type: 'sint64' },
      { no: 4, name: 'f64', type: 'fixed64' },
      { no: 5, name: 'sf64', type: 'sfixed64' },
      { no: 6, name: 'neg', type: 'int32' },
    ],
  });
  const value = {
    id: 0xfffffffffffffffen,
    sid: -9223372036854775808n,
    z64: -1234567890123456789n,
    f64: 0x0102030405060708n,
    sf64: -5n,
    neg: -7,
  };
  const round = decodeMessage(Schema, encodeMessage(Schema, value));
  assert.deepEqual(round, value);
});

check('repeated 非 packed 与 packed 解码兼容', () => {
  const values = [7, 8, 300];
  const packed = encodeMessage(Golden, { vals: values });
  assert.deepEqual(decodeMessage(Golden, packed).vals, values);
  const writer = new ProtoWriter();
  for (const v of values) {
    writer.writeTag(4, WIRE.VARINT);
    writer.writeVarint(BigInt(v));
  }
  assert.deepEqual(decodeMessage(Golden, writer.toBuffer()).vals, values);
});

check('畸形输入：截断/超长/错类型/超长长度均给出结构化错误', () => {
  const m = vectors.malformed;
  expectCode(() => decodeMessageHex(Golden, m.truncated_varint), 'CODEC_TRUNCATED', 'truncated_varint');
  expectCode(
    () => decodeMessageHex(Golden, m.truncated_length_delimited),
    'CODEC_TRUNCATED',
    'truncated_length_delimited',
  );
  expectCode(() => decodeMessageHex(Golden, m.varint_overflow), 'CODEC_VARINT_OVERFLOW', 'varint_overflow');
  expectCode(
    () => decodeMessageHex(Golden, m.length_exceeds_buffer),
    'CODEC_TRUNCATED',
    'length_exceeds_buffer',
  );
  expectCode(
    () => decodeMessageHex(Golden, m.wire_type_mismatch),
    'CODEC_WIRE_TYPE_MISMATCH',
    'wire_type_mismatch',
  );
  expectCode(() => decodeMessageHex(Golden, m.packed_truncated), 'CODEC_TRUNCATED', 'packed_truncated');
  expectCode(
    () => decodeMessageHex(Golden, m.packed_wire_mismatch),
    'CODEC_WIRE_TYPE_MISMATCH',
    'packed_wire_mismatch',
  );
});

check('长度与字符串上限（maxBytes / maxStringLength）', () => {
  const big = Buffer.alloc(64, 0x61).toString('utf8');
  const encoded = encodeMessage(Golden, { b: big });
  expectCode(
    () => decodeMessage(Golden, encoded, { maxStringLength: 8 }),
    'CODEC_LENGTH_EXCEEDED',
    'maxStringLength',
  );
  expectCode(
    () => decodeMessage(Golden, encoded, { maxBytes: 4 }),
    'CODEC_LENGTH_EXCEEDED',
    'maxBytes',
  );
});

check('嵌套深度受限（maxDepth）', () => {
  const L3 = createSchema({ name: 'L3', fields: [{ no: 1, name: 'v', type: 'uint32' }] });
  const L2 = createSchema({ name: 'L2', fields: [{ no: 1, name: 'l3', type: 'message', message: L3 }] });
  const L1 = createSchema({ name: 'L1', fields: [{ no: 1, name: 'l2', type: 'message', message: L2 }] });
  const value = { l2: { l3: { v: 9 } } };
  const encoded = encodeMessage(L1, value, { maxDepth: 4 });
  assert.deepEqual(decodeMessage(L1, encoded, { maxDepth: 4 }), value);
  expectCode(
    () => encodeMessage(L1, value, { maxDepth: 1 }),
    'CODEC_DEPTH_EXCEEDED',
    'encode maxDepth',
  );
  expectCode(
    () => decodeMessage(L1, encoded, { maxDepth: 1 }),
    'CODEC_DEPTH_EXCEEDED',
    'decode maxDepth',
  );
});

check('schema 注册表与编号/名称重复校验', () => {
  const registry = createRegistry();
  registry.register(Golden);
  registry.register(Nested);
  assert.equal(registry.get('SyntheticGolden'), Golden);
  assert.deepEqual(registry.names().sort(), ['SyntheticGolden', 'SyntheticNested']);
  expectCode(
    () =>
      createSchema({
        name: 'Dup',
        fields: [
          { no: 1, name: 'a', type: 'uint32' },
          { no: 1, name: 'b', type: 'uint32' },
        ],
      }),
    'CODEC_SCHEMA_INVALID',
    'duplicate field no',
  );
  expectCode(
    () => createSchema({ name: 'Bad', fields: [{ no: 1, name: 'x', type: 'wat' }] }),
    'CODEC_SCHEMA_INVALID',
    'unknown type',
  );
});

check('随机畸形字节流有界失败（300 例，不挂起）', () => {
  let state = 0x12345678;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
  const started = Date.now();
  for (let i = 0; i < 300; i++) {
    const len = (next() % 40) + 1;
    const buf = Buffer.alloc(len);
    for (let j = 0; j < len; j++) buf[j] = next() & 0xff;
    try {
      decodeMessage(Golden, buf, { maxFields: 20, maxDepth: 3 });
    } catch (e) {
      assert.ok(e instanceof CodecError, `fuzz #${i} 非 CodecError: ${e && e.name}: ${e && e.message}`);
    }
  }
  assert.ok(Date.now() - started < 5000, 'fuzz 耗时过长');
});

console.log(`\n✓ test-qq-native-codec 全部通过（${passed} 组）`);
