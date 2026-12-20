// 本地 agent preset 层的离线测试：node scripts/test-agent-presets.mjs
// 覆盖：列表/排序/默认项、提示词拼装与 {{model}} 替换、工具白名单过滤、
// 主人专属工具的放行语义、与权威 qq-tool-restrict.mjs 常量逐项对账、失败路径与容错。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  SAFE_PREFIXES,
  SAFE_EXACT,
  GATE_SENTINEL_PREFIX,
  OWNER_ONLY_PREFIXES,
  OWNER_ONLY_EXACT,
  listLocalPresets,
  buildSystemPrompt,
  allowedToolNamesForPreset,
  filterToolsForPreset,
  isAllowedTool,
  isOwnerOnlyTool,
} from '../src/agent/presets.js';

const root = path.resolve(fileURLToPath(import.meta.url), '../..');
let passed = 0;
function ok(cond, label) {
  assert.ok(cond, label);
  passed += 1;
  console.log(`✅ ${label}`);
}
function captureThrow(fn, label) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  assert.fail(`${label}：预期抛错，但没有抛`);
}

function personaYaml(prefix, suffix) {
  const lines = ['- id: persona', '  name: test-persona', '  config:', `    prefix: ${JSON.stringify(prefix)}`];
  if (suffix !== undefined) lines.push(`    suffix: ${JSON.stringify(suffix)}`);
  return `${lines.join('\n')}\n`;
}
function writePreset(base, id, { agent, meta } = {}) {
  const dir = path.join(base, 'dsh', 'agent-presets', id);
  fs.mkdirSync(dir, { recursive: true });
  if (agent !== undefined) fs.writeFileSync(path.join(dir, 'agent.cordis.yml'), agent, 'utf8');
  if (meta !== undefined) fs.writeFileSync(path.join(dir, 'preset.yml'), meta, 'utf8');
  return dir;
}

// 从权威源码的常量声明里提取字符串字面量（先剥注释，避免注释里的词/引号干扰）。
function extractArrayConst(source, name) {
  const pattern = new RegExp(`const\\s+${name}\\s*=\\s*(?:new\\s+Set\\s*\\(\\s*)?\\[([\\s\\S]*?)\\]`);
  const match = source.match(pattern);
  assert.ok(match, `权威文件里找不到常量 ${name}`);
  const body = match[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  return [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

console.log('## 1. listLocalPresets');
{
  const presets = listLocalPresets({ root });
  ok(Array.isArray(presets), '返回数组');
  ok(presets.length === 4, `本地 preset 共 4 个（实际 ${presets.length}：${presets.map((p) => p.id).join(', ')}）`);
  for (const wanted of ['qq-chat', 'qq-chat-v2', 'qq-gate', 'mc-chat']) {
    ok(presets.some((p) => p.id === wanted), `含 ${wanted}`);
  }
  // qq-gate 与 mc-chat 的 order 都是 12：同 order 按 id 字典序稳定排列。
  assert.deepEqual(presets.map((p) => p.id), ['qq-chat', 'qq-chat-v2', 'mc-chat', 'qq-gate']);
  ok(true, '顺序按 order 升序（同 order 按 id：qq-chat 10 → qq-chat-v2 11 → mc-chat 12 → qq-gate 12）');
  ok(presets.every((p, i) => i === 0 || presets[i - 1].order <= p.order), 'order 单调不降');
  ok(presets.filter((p) => p.isDefault).length === 1 && presets.find((p) => p.id === 'qq-chat').isDefault === true,
    'isDefault 只有 qq-chat');
  for (const p of presets) {
    assert.deepEqual(Object.keys(p).sort(), ['description', 'id', 'isDefault', 'name', 'order']);
    ok(typeof p.name === 'string' && p.name.length > 0 && typeof p.description === 'string' && typeof p.order === 'number',
      `${p.id} 元数据形状完整（name / description / order=${p.order}）`);
  }
}

console.log('## 2. buildSystemPrompt');
{
  const promptV2 = buildSystemPrompt({ root, presetId: 'qq-chat-v2', model: 'deepseek-flash' });
  ok(typeof promptV2 === 'string' && promptV2.trim().length > 0, 'qq-chat-v2 提示词非空');
  ok(!promptV2.includes('{{model}}'), '不含未替换的 {{model}}');
  ok(promptV2.includes('deepseek-flash'), '包含模型名 deepseek-flash');

  // 与 YAML 原始 prefix/suffix 按契约直接拼装的结果逐字一致。
  const rawDoc = yaml.load(fs.readFileSync(path.join(root, 'dsh', 'agent-presets', 'qq-chat-v2', 'agent.cordis.yml'), 'utf8'));
  const rawPersona = rawDoc.find((e) => e.id === 'persona');
  const expected = [
    rawPersona.config.prefix.replaceAll('{{model}}', 'deepseek-flash'),
    rawPersona.config.suffix ?? '',
  ].filter(Boolean).join('\n\n');
  assert.equal(promptV2, expected);
  ok(true, '等于 [prefix, suffix].filter(Boolean).join("\\n\\n")（已替换全部 {{model}}）');

  for (const id of ['qq-chat', 'qq-gate', 'mc-chat']) {
    const prompt = buildSystemPrompt({ root, presetId: id, model: 'm-test' });
    ok(prompt.trim().length > 0 && prompt.includes('m-test') && !prompt.includes('{{model}}'),
      `${id} 提示词非空且已替换 {{model}}`);
  }
  const promptNoModel = buildSystemPrompt({ root, presetId: 'qq-chat-v2' });
  ok(!promptNoModel.includes('{{model}}'), 'model 缺省时 {{model}} 替换为空串');
}

console.log('## 3. 工具白名单与过滤');
{
  const sampleTools = [
    { name: 'mcp__snowluma__qq_send_message', marker: 'send' },
    { name: 'mcp__snowluma-host__qq_unread' },
    { name: 'mcp__web-search-safe__web_search' },
    { name: 'mcp__minecraft__status' },
    { name: 'mcp__social__qq_groups' },
    { name: 'mcp__fs__fs_read' },
    { name: 'computer_screenshot' },
    { name: 'mcp__windows__Screenshot' },
    { name: 'mcp__modules__surfcore_modules' },
    { name: 'ask_user_question' },
    { name: 'todo_write' },
    { name: 'see_now' },
    { name: 'compress' },
    { name: 'decompress' },
    { name: 'search_context' },
    { name: 'acp_status' },
    { name: 'acp_cache' },
    { name: 'generate_image' },
    { name: 'generate_images' },
    { name: 'edit_image' },
    { name: 'find_inspiration' },
    { name: 'canvas_state' },
    { name: 'view_canvas' },
    { name: 'windows_desktop' },
    { name: 'windows_mcp_doctor' },
    { name: 'search_meme_wiki' },
    { name: 'feedback_meme_wiki' },
    { name: 'pwsh' },
    { name: 'read' },
    { name: 'edit' },
    { name: 'write' },
    { name: 'bash' },
    { name: 'subagent' },
    { name: 'workflow' },
    { name: 'mcp__gate-disabled__anything' },
    { name: 'mcp__snowluma' },
    { name: 'mcp__snowlumaX__foo' },
    { name: 'computer' },
    {},
    null,
  ];

  // qq-gate：无论给什么工具都必须为空。
  assert.deepEqual(filterToolsForPreset('qq-gate', [
    { name: 'mcp__snowluma__qq_send_message' },
    { name: 'ask_user_question' },
    { name: 'mcp__fs__fs_read' },
  ]), []);
  ok(true, 'qq-gate 过滤后为空数组');
  ok(allowedToolNamesForPreset('qq-gate').length === 0 && isAllowedTool('qq-gate', 'ask_user_question') === false,
    'qq-gate 的允许规则为空，精确白名单名也被拒');

  // qq-chat-v2：放行 snowluma，拒绝本地危险工具。
  const allowed = filterToolsForPreset('qq-chat-v2', sampleTools);
  const allowedNames = new Set(allowed.map((t) => t.name));
  ok(allowedNames.has('mcp__snowluma__qq_send_message'), 'qq-chat-v2 放行 mcp__snowluma__qq_send_message');
  ok(allowed.find((t) => t.name === 'mcp__snowluma__qq_send_message')?.marker === 'send', '过滤保留原工具对象');
  for (const denied of ['pwsh', 'read', 'edit', 'write', 'bash', 'subagent', 'workflow',
    'mcp__gate-disabled__anything', 'mcp__snowluma', 'mcp__snowlumaX__foo', 'computer']) {
    ok(!allowedNames.has(denied), `qq-chat-v2 拒绝 ${denied}`);
  }
  ok(!allowed.some((t) => t == null || typeof t.name !== 'string'), '无 name 的坏工具项被丢弃');
  // 默认 ownerOnly=true：调用方已决定放行，主人专属工具照常保留。
  ok(allowedNames.has('mcp__fs__fs_read') && allowedNames.has('see_now'), '默认 ownerOnly=true 保留主人专属工具');
  // ownerOnly:false：剔除 mcp__fs__* 与 see_now，其它放行项不变。
  const noOwner = filterToolsForPreset('qq-chat-v2', sampleTools, { ownerOnly: false });
  ok(noOwner.every((t) => !t.name.startsWith('mcp__fs__') && t.name !== 'see_now'),
    'ownerOnly:false 剔除全部 mcp__fs__* 与 see_now');
  ok(noOwner.length === allowed.length - 2, 'ownerOnly:false 只少了 2 个主人专属工具');
  ok(noOwner.some((t) => t.name === 'mcp__snowluma__qq_send_message') && noOwner.some((t) => t.name === 'ask_user_question'),
    'ownerOnly:false 仍保留普通白名单工具');
  assert.deepEqual(filterToolsForPreset('qq-gate', sampleTools, { ownerOnly: false }), []);
  ok(true, 'qq-gate + ownerOnly:false 仍为空');
  assert.deepEqual(filterToolsForPreset('qq-chat-v2', null), []);
  ok(true, 'tools 非数组时返回空数组');

  // 规则数组：前缀规则 + 精确名；调用方改返回值不影响内部白名单。
  assert.deepEqual(allowedToolNamesForPreset('qq-chat-v2'), [...SAFE_PREFIXES, ...SAFE_EXACT]);
  ok(true, 'allowedToolNamesForPreset 返回 [...SAFE_PREFIXES, ...SAFE_EXACT]');
  const rules = allowedToolNamesForPreset('qq-chat-v2');
  rules.push('evil_tool');
  ok(!isAllowedTool('qq-chat-v2', 'evil_tool') && !allowedToolNamesForPreset('qq-chat-v2').includes('evil_tool'),
    '规则数组是副本，外部修改不影响白名单');
  ok(isAllowedTool('qq-chat-v2', 'computer_click') && isAllowedTool('qq-chat-v2', 'generate_images')
    && !isAllowedTool('qq-chat-v2', '') && !isAllowedTool('qq-chat-v2', 'read'), 'isAllowedTool 前缀/精确/拒绝行为正确');
  ok(GATE_SENTINEL_PREFIX === 'mcp__gate-disabled__' && !SAFE_PREFIXES.includes(GATE_SENTINEL_PREFIX)
    && !isAllowedTool('qq-chat-v2', `${GATE_SENTINEL_PREFIX}probe`), 'GATE_SENTINEL_PREFIX 哨兵值不会匹配真实工具名');

  // 主人专属判断。
  ok(isOwnerOnlyTool('mcp__fs__fs_read') === true, "isOwnerOnlyTool('mcp__fs__fs_read') === true");
  ok(isOwnerOnlyTool('see_now') === true, "isOwnerOnlyTool('see_now') === true");
  ok(isOwnerOnlyTool('mcp__snowluma__qq_send_message') === false, "isOwnerOnlyTool('mcp__snowluma__qq_send_message') === false");
  ok(isOwnerOnlyTool('mcp__windows__Screenshot') === false && isOwnerOnlyTool('') === false && isOwnerOnlyTool(null) === false,
    'isOwnerOnlyTool 对其余名字/空值返回 false');
}

console.log('## 4. 与权威 qq-tool-restrict.mjs 白名单对账（只读源码，不 import）');
{
  const restrictPath = path.join(root, 'plugins', 'surfcore', 'qq-tool-restrict.mjs');
  const source = fs.readFileSync(restrictPath, 'utf8');
  const authorityPrefixes = extractArrayConst(source, 'SAFE_PREFIXES');
  const authorityExact = extractArrayConst(source, 'SAFE_EXACT');
  ok(authorityPrefixes.length > 0 && authorityExact.length > 0,
    `从权威源码提取到 SAFE_PREFIXES(${authorityPrefixes.length}) / SAFE_EXACT(${authorityExact.length})`);
  assert.deepEqual([...SAFE_PREFIXES].sort(), [...authorityPrefixes].sort());
  ok(true, `SAFE_PREFIXES 与权威一致（${SAFE_PREFIXES.length} 项）`);
  assert.deepEqual([...SAFE_EXACT].sort(), [...authorityExact].sort());
  ok(true, `SAFE_EXACT 与权威一致（${SAFE_EXACT.size} 项）`);
  ok(new Set(SAFE_PREFIXES).size === SAFE_PREFIXES.length && new Set(authorityPrefixes).size === authorityPrefixes.length,
    '前缀表无重复项');
  const authOwnerPrefixes = extractArrayConst(source, 'OWNER_ONLY_PREFIXES');
  const authOwnerExact = extractArrayConst(source, 'OWNER_ONLY_EXACT');
  assert.deepEqual(OWNER_ONLY_PREFIXES, authOwnerPrefixes);
  assert.deepEqual([...OWNER_ONLY_EXACT], authOwnerExact);
  ok(true, 'OWNER_ONLY_PREFIXES / OWNER_ONLY_EXACT 与权威一致');
  ok(authorityPrefixes.every((p) => isAllowedTool('qq-chat-v2', `${p}probe`)) && authorityExact.every((n) => isAllowedTool('qq-chat-v2', n)),
    '权威的每个前缀/精确名都能通过 isAllowedTool（qq-chat-v2）');
  ok(authorityPrefixes.every((p) => isAllowedTool('qq-chat', `${p}probe`)) && authorityExact.every((n) => isAllowedTool('qq-chat', n)),
    '权威的每个前缀/精确名都能通过 isAllowedTool（qq-chat）');
}

console.log('## 5. 失败路径与 preset.yml 容错（临时目录）');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-agent-presets-'));
  try {
    // 5.1 目录不存在：message 必须带目录。
    const missingRoot = path.join(tmp, 'no-such-repo');
    const missingDir = path.resolve(missingRoot, 'dsh', 'agent-presets');
    const errDir = captureThrow(() => listLocalPresets({ root: missingRoot }), 'listLocalPresets 缺失目录');
    ok(errDir.message.includes(missingDir), 'listLocalPresets：目录不存在抛错且 message 带目录');

    // 5.2 preset 文件不存在：message 带路径与提示。
    const missingFile = path.join(tmp, 'dsh', 'agent-presets', 'ghost', 'agent.cordis.yml');
    const errFile = captureThrow(
      () => buildSystemPrompt({ root: tmp, presetId: 'ghost', model: 'm' }),
      'buildSystemPrompt 缺失文件',
    );
    ok(errFile.code === 'PRESET_FILE_NOT_FOUND' && errFile.message.includes(missingFile)
      && errFile.message.includes('找不到') && errFile.message.includes('presetId'),
    'buildSystemPrompt：文件不存在抛错，message 带路径与排查提示');

    // 5.3 preset.yml 缺失/损坏容错、无 order 排最后、无 agent.cordis.yml 的目录被忽略。
    const metaRoot = path.join(tmp, 'meta-repo');
    writePreset(metaRoot, 'alpha', { agent: personaYaml('alpha {{model}}'), meta: 'name: Alpha\ndescription: 甲\norder: 20\n' });
    writePreset(metaRoot, 'omega', { agent: personaYaml('omega {{model}}'), meta: 'name: Omega\norder: 5\n' });
    writePreset(metaRoot, 'zeta', { agent: personaYaml('zeta {{model}}') });
    writePreset(metaRoot, 'beta', { agent: personaYaml('beta {{model}}'), meta: 'name: [unclosed\n' });
    writePreset(metaRoot, 'ghost', { meta: 'name: Ghost\norder: 1\n' });
    const metaList = listLocalPresets({ root: metaRoot });
    assert.deepEqual(metaList.map((p) => p.id), ['omega', 'alpha', 'beta', 'zeta']);
    ok(true, '临时 preset 列表：有 order 的升序，无 order 的排最后且按 id 稳定排序');
    ok(!metaList.some((p) => p.id === 'ghost'), '没有 agent.cordis.yml 的目录不算 preset');
    const zeta = metaList.find((p) => p.id === 'zeta');
    const beta = metaList.find((p) => p.id === 'beta');
    const omega = metaList.find((p) => p.id === 'omega');
    ok(zeta.name === 'zeta' && zeta.description === '' && zeta.order === null,
      'preset.yml 缺失：name 退回目录名、description 为空、order=null');
    ok(beta.name === 'beta' && beta.description === '' && beta.order === null,
      'preset.yml YAML 损坏：容错退回兜底值');
    ok(omega.name === 'Omega' && omega.description === '' && omega.order === 5, 'preset.yml 缺 description 时为空串');
    ok(metaList.every((p) => p.isDefault === false), '临时 preset 的 isDefault 均为 false');

    // 5.4 {{model}} 全量替换（prefix + suffix），以及 prefix 缺失的错误契约。
    const promptRoot = path.join(tmp, 'prompt-repo');
    writePreset(promptRoot, 'demo', {
      agent: personaYaml('A {{model}} B {{model}}', 'S {{model}}'),
      meta: 'name: Demo\norder: 1\n',
    });
    writePreset(promptRoot, 'broken-missing', { agent: '- id: persona\n  config:\n    suffix: only\n', meta: 'order: 2\n' });
    writePreset(promptRoot, 'broken-blank', { agent: personaYaml('   '), meta: 'order: 3\n' });
    writePreset(promptRoot, 'broken-nopersona', {
      agent: '- id: other\n  config:\n    prefix: hi\n',
      meta: 'order: 4\n',
    });
    assert.equal(buildSystemPrompt({ root: promptRoot, presetId: 'demo', model: 'm1' }), 'A m1 B m1\n\nS m1');
    ok(true, '{{model}} 在 prefix 与 suffix 中全部替换，并按空行拼接');
    for (const broken of ['broken-missing', 'broken-blank', 'broken-nopersona']) {
      const err = captureThrow(
        () => buildSystemPrompt({ root: promptRoot, presetId: broken, model: 'm1' }),
        `buildSystemPrompt(${broken})`,
      );
      ok(err.code === 'PRESET_PROMPT_MISSING' && err.message.includes(broken) && err.presetId === broken,
        `${broken}：抛 PRESET_PROMPT_MISSING，message 带 presetId`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

console.log(`\n全部通过：${passed} 项断言`);
