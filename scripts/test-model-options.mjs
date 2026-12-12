// DSH 模型目录 → 前端选项：不硬编码模型名，保留 reasoning/图片能力/价格。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { catalogChoices, findCatalogModel, pickCatalogFallback } from '../src/model-options.js';
import { bridgeSource } from './_bridge-source.mjs';

const priceTable = {
  models: {
    'deepseek-flash': { label: 'Flash', off: { cacheMiss: 1, output: 4 } },
    'deepseek-v4-pro': { label: 'Pro', off: { cacheMiss: 4.5, output: 13.5 } },
  },
};
const catalog = {
  routableProviders: ['deepseek-official'],
  groups: [
    {
      id: 'deepseek-official',
      models: [
        {
          id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash',
          inputModalities: ['text', 'image'],
          reasoning: { defaultEffort: 'high', efforts: [{ id: 'low' }, { id: 'high' }, { id: 'max' }] },
        },
        {
          id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro',
          inputModalities: ['text'],
          reasoning: { defaultEffort: 'high', efforts: [{ id: 'low' }, { id: 'high' }] },
        },
      ],
    },
    { id: 'not-routable', models: [{ id: 'ghost', name: 'Ghost' }] },
  ],
};

const { models, providers } = catalogChoices(catalog, { priceTable });
assert.deepEqual(providers, ['deepseek-official']);
assert.equal(models.length, 2, '不可路由 provider 必须过滤');
const flash = findCatalogModel(models, 'deepseek-official', 'deepseek-flash');
assert.ok(flash);
assert.equal(flash.imageInput, true, 'flash 支持图片');
assert.deepEqual(flash.efforts, ['low', 'high', 'max']);
assert.equal(flash.defaultEffort, 'high');
assert.equal(flash.price.tier, 'cheap');
const pro = findCatalogModel(models, 'deepseek-official', 'deepseek-v4-pro');
assert.equal(pro.imageInput, false, 'pro 仅文本');
assert.equal(pro.price.tier, 'expensive');
assert.deepEqual(pro.efforts, ['low', 'high']);
assert.equal(findCatalogModel(models, 'deepseek-official', 'nope'), null);
assert.equal(pickCatalogFallback(models, 'deepseek-official', 'deepseek-flash'), null, '当前模型可用时不回退');
const sameModel = pickCatalogFallback(models, 'deepseek-account', 'deepseek-flash');
assert.equal(sameModel.provider, 'deepseek-official', '优先同名模型换 provider');
const first = pickCatalogFallback(models, 'missing-provider', 'missing-model');
assert.equal(first.model, 'deepseek-flash', '没有同名模型才取目录第一项');
assert.equal(pickCatalogFallback([], 'x', 'y'), null);
const bridge = bridgeSource();
assert.ok(bridge.includes('pickCatalogFallback(choices.models, provider, model)'),
  'selectModel 不可用时必须从真实目录挑 fallback');
assert.ok(bridge.includes('model-unavailable|select an available model'),
  '只对模型不可用错误做 fallback，不吞别的错误');

// 2026-12-12：设置页 QQ 标签页要能「选模型 / 选思考程度」——目录接口 + 下拉必须都接上，
// 否则又退回手填 provider/model 字符串（用户原话：在 QQ 里增加个选项）。
const plugin = new URL('../plugins/SurfCore-X/', import.meta.url);
const server = fs.readFileSync(new URL('lib/index.js', plugin), 'utf8');
const client = fs.readFileSync(new URL('lib/client.js', plugin), 'utf8');
assert.ok(server.includes("`${API_PREFIX}/model-options`"), '后端必须有 /model-options 只读接口');
assert.ok(server.includes('controller.modelCatalog()'), '模型目录必须来自 sessionController.modelCatalog，不能硬编码');
assert.ok(server.includes('catalogChoices(catalog)'), '目录必须经 catalogChoices 整理（过滤不可路由 provider）');
assert.ok(/code: 'MODEL_CATALOG_UNSUPPORTED'/.test(server), '不支持时必须有机器可读 code');
assert.ok(/hint: '升级 DSH/.test(server), '不支持时必须给下一步 hint（不许静默空下拉）');
assert.ok(client.includes('"模型与思考"'), 'QQ 标签页要有「模型与思考」分组');
assert.ok(client.includes('dsh.followDefaultModel'), '要能开关「跟随 DSH 默认模型」');
assert.ok(client.includes('dsh.reasoningEffort') && client.includes('跟随模型默认'), '思考强度要能选「跟随模型默认」');
assert.ok(client.includes('dsh.provider') && /kind: "select"/.test(client), 'provider/model 要渲染成下拉');

console.log('✅ DSH 模型目录选项测试通过');
