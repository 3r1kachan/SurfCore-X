# 配置/状态没有版本号：迁移靠"读取时补全"，谁也不知道磁盘上是哪一版（阶段 7）

> 日期：2026-12-12 10:30 · 作者：lead（refactor 阶段 7）
> 关联：`docs/REFACTOR.md` 阶段 7

## 现象

不是某个 bug，是长期结构问题，三个症状：

1. `config.json` 里没有 `schemaVersion`，`state/sessions.json` 里没有 `version` —— 拿到一个用户的文件，无法判断"这是加模块之前还是之后"。
2. 新增结构（`modules` 段、`socialV2.sessions.shared`）全靠 `normalizeQqConfig()` 在读取时补默认。默认值只在内存里，**磁盘上永远是旧的**；用户把开关关掉后，`readQqConfig()` 又把默认值合并进来，于是"界面怎么点都关不掉"（这就是 #98 的成因）。
3. 「全部参数」把 config 直接 flatten，靠**值**猜控件：`socialV2.voice.maxChars` 显示成 `Max Chars`，`minWakeGapMs` 不写单位，改错了没提示。

## 链路

```
config.json（用户手工改过 N 轮）
  → store.readUnified()  → deepMerge(DEFAULT_UNIFIED, user)   ← 默认值只在内存
  → 前端拿到合并后的对象 → 用户改一项 → saveUnified() 写回磁盘（此时才可能带上新键）

state/sessions.json
  → helpers.loadState() → JSON.parse → 手工补 sessionPolicies 形状
  → 各域直接 .push()/.filter() 假设字段是数组
```

两处都缺"版本 → 迁移步骤"这一层，所以每加一个字段就多一段"读取时补全"的 if。

## 机制

`deepMerge` 是**单向**的：默认值总能盖住"用户没写"，但也会把"用户显式写了 false"与"用户没写"混为一谈。`hasOwnProperty` 能区分，可每个字段都要单独判一遍，越加越乱。

显式 `schemaVersion` 把这件事变成一次性的：**迁移只跑一次、只做加法、跑完写盘**。之后所有读取都可以假设"磁盘上已经是 v2"。

## 修法

### 7.1 config

新文件 `plugins/SurfCore-X/lib/config/migrate.js`：

```js
export const CONFIG_SCHEMA_VERSION = 2;
export function migrateConfig(raw) → { config, from, to, applied[], warnings[] }
```

v1→v2 只做三件事：补 `modules: { enabled:{}, config:{} }`（缺或形状不对才重置）、把 `socialV2.sessions.shared` 规范成布尔（`"true"/1` → `true`，其余 `false`，并记 warning）、写 `schemaVersion: 2`。

`store.readUnified()` 在**合并之前**先迁移用户原文，`applied.length > 0` 时：`backupFile(UNIFIED_FILE, 'pre-migrate')` → `writeJsonAtomic`。写盘失败只记 `plugin.log` 一行，读取照常返回迁移后的内存结果。

### 7.2 state

`migrateState(raw)` 同构，v1→v2 是形状守卫：`sessions`/`sessionPolicies`/`socialV2` 必须是对象；每条 `socialV2[key]` 的 `wakeTimes`/`unread`/`recent` 必须是数组；非对象条目丢弃并告警。`helpers.loadState()` 里迁过才 `copyFileSync(<file>.bak-migrate-<ts>)` + `saveState()`。

### 7.3 「全部参数」schema 表单

新分片 `lib/client/parts/02c-config-schema.js`：`CONFIG_FIELD_SCHEMA[path] = { label, hint, kind, unit, options, advanced }`，登记 40 条常用路径。`flattenFields()` 先查 schema，查不到才回退"按值猜"；渲染时优先显示 `hint` / `unit`，`advanced` 字段归到高级组。

**给后来人**：加新配置项时先往 `CONFIG_FIELD_SCHEMA` 加一行，再写代码。不加也能用（会退回按值猜），但界面上就没有人话名字。

## 取舍

| 方案 | 收益 | 成本/风险 | 结论 |
| --- | --- | --- | --- |
| A. 继续读时补全（现状） | 零改动 | 每加字段多一段 if；`false` 与"未设置"分不清 | 否 |
| B. 显式版本 + 一次性迁移（采用） | 磁盘上有真相；迁移可测可回滚 | 需要在 store/loadState 各插一个 hook；迁移写盘失败要降级 | 是 |
| C. 换 JSON Schema 全套校验（ajv） | 字段级约束 | 新依赖 + 用户文件大量既有"非法"值会直接报错 | 否（阶段 8 的静态检查再补） |

7.3 选"客户端 schema 常量"而不是"后端下发 schema"：下发要新增一条 API、还要考虑鉴权与缓存；常量就在 bundle 里，改代码即生效。

## 生效与重启

- `readUnified()` 在每次读配置时执行 —— 插件**下一次读配置**就迁移（不需要重启 DSH，但改完代码要重启才加载新代码）。
- `loadState()` 只在 QQ 桥接启动时执行 —— 需要重启桥接。
- 前端 schema 属于 `lib/client.js` 的构建产物 —— 重启 DSH 后生效。

## 验证

```powershell
node plugins/SurfCore-X/scripts/test-config-migrate.mjs   # ✅ 迁移 + 幂等 + 备份 + 回写不丢值 + 表单 schema
node scripts/verify-refactor.mjs                          # 测试：21 通过 / 0 失败
node plugins/SurfCore-X/scripts/build-client.mjs --check   # client.js 与 parts 一致（22 段）
```

集成验证的细节：测试把 `DSH_HOME` 指到临时目录，写入**没有 schemaVersion 的旧 config**，动态 `import` 真 `store.js`，断言磁盘文件被补成 v2 且 `admin.qq` 没变、`backups/` 里多出一份 `pre-migrate-*.json`，再读一次备份数不变（幂等）。

## 回滚

删 `lib/config/migrate.js`、还原 `store.js`/`helpers.js` 的两处 hook、删除 `02c-config-schema.js` 与 `flattenFields` 的 schema 分支，再 `build-client`。已迁移过的磁盘文件保留 `schemaVersion`，对旧代码无害（旧代码忽略未知键）。

## 残余

- 迁移只覆盖 config 与 `sessions.json`；`bili.config.json`、`state/socialV2.json` 等仍是"读时补全"（它们的形状由各自的 normalize 管，暂不动）。
- 「全部参数」里 schema 未登记的字段仍按值猜——这是有意的兜底，不是遗漏。
- G7 的"旧数据无损"目前靠单元 + 集成覆盖（构造的旧文件），**没有**拿用户真实 `config.json` 副本跑过；那条留到发布前的 e2e（阶段 8）。
