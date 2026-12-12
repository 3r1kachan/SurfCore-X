# 阶段 8：测试门禁（三层 + 一条命令 + 禁止项）

- **日期**：2026-12-12
- **对应阶段**：`docs/REFACTOR.md` 阶段 8
- **结论**：`npm run verify` 一条命令跑完「门禁 + 禁止项」，`npm test` 按 `unit / contract / e2e` 三层跑 23 个测试文件，全绿。

## 1. 现象

改造到阶段 7，测试已经 21 个，但存在三个问题：

1. **散**：全在 `scripts/test-*.mjs` 平铺，看不出某个失败是「纯函数算错」还是「两边契约断了」。
2. **没有一条命令**：新人（或下一次的我）要读完 `docs/REFACTOR.md` 才知道该跑哪几个。
3. **契约靠记性**：`AGENTS.md §1.7` 要求失败可见且可行动（`code/error/hint`），但没人检查；绝对路径只要没人盯着就会漏进来——本轮就真抓到了 `src/mcp-fs.js` 里三处写死的工作区描述。

## 2. 链路

```
npm run verify
  ├─ node scripts/verify-refactor.mjs        ← 结构门禁：语法/JSON/体积/前端构建一致性 + 21 个测试
  └─ node plugins/surfcore/scripts/check-forbidden.mjs   ← 禁止项：私有路径 / TODO

npm test
  └─ node plugins/surfcore/scripts/run-tests.mjs
       └─ 读 plugins/surfcore/tests/layers.mjs（unit / contract / e2e 三张清单）
            └─ 逐个 execFileSync(node, 文件)，按层汇总
```

## 3. 机制

### 3.1 分层判据（写在 `tests/layers.mjs` 顶部注释里，谁加测试谁看）

| 层 | 判据 | 例子 |
| --- | --- | --- |
| `unit` | 只调纯函数，不读别的源文件、不碰磁盘 | `scripts/test-safe-text.mjs`、`tests/unit/migrate-and-schema.test.mjs` |
| `contract` | 断言「甲和乙的约定」，会读源码或起 `ModuleHost` | `scripts/test-group-policy.mjs`（bridge 必须接群画像）、`plugins/.../test-client-parts.mjs` |
| `e2e` | 在临时 `DSH_HOME` 里把真模块跑起来走一次完整来回 | `tests/e2e/plugin-e2e.test.mjs` |

### 3.2 `hint` 为什么不在静态扫描里逐条查

第一版按 `ok: false` 逐条扫，实测 **848 处**报红——大部分是内部结果对象（`src/bili-api.js` 的小结果），它们由上层包成 HTTP 响应，而 HTTP 出口**只有一个**：`lib/http-guard.js` 的 `json()`。

所以改成「契约钉在唯一出口」：

```js
const body = code >= 400 && value?.ok === false && !value.hint
  ? { ...value, hint: '看设置页「诊断」里的插件日志最近一行，或重跑一次自检；改完配置要重启 QQ 桥接才生效。' }
  : value;
```

配套 `e2e-7` 钉住：4xx 的 `ok:false` 必须带非空 `hint`；200 的成功响应不许被塞 `hint`。

### 3.3 私有路径判定为什么要白名单

正则一开始把所有形如 `X:\…` 的都算违规，扫出 68 处，其中大半是文档示例（`D:\dshwork\pet`）与测试夹具（`C:\Users\somebody\…`）。收紧成「只认 `D:\才不是…`、`E:\项目…`、`C:\Users\<真人>`、`/home/<name>`」，占位符名单见脚本里的 `PLACEHOLDER_NAMES`。

剩下最后一条真问题：`src/mcp-fs.js` 的三个工具描述写死 `D:\SurfCore-X\大肥鱼工作区`（`WORKDIR` 本身早就可移植了，只是文案没跟上）→ 已改成 `MCP_FS_WORKDIR（默认 ~/SurfCore-X-工作区）`。

## 4. 爆炸半径

- 只新增测试/脚本与 `package.json` 的 5 条 script，不碰运行时逻辑——除了 `json()` 那一处兜底。
- `json()` 兜底影响所有 4xx/5xx 响应体：只在原本**缺** `hint` 时追加一句，已有 `hint` 的响应原样输出（`e2e-7` 覆盖）。
- `npm test` / `npm run verify` 是本机开发用；发布版不含 `node_modules`，所以发布树里跑测试要临时 `mklink /J node_modules`（发布流程已这样做）。

## 5. 验证

```bash
# 1) 结构门禁 + 禁止项
npm run verify
#   → 语法/JSON 问题：0；内核体积门禁：通过；前端构建一致性：client.js 与 parts 一致
#   → 测试：21 通过 / 0 失败
#   → Windows 绝对路径：0 处；✓ 禁止项检查通过

# 2) 三层测试
npm test
#   → 分层结果：unit 3/3   contract 19/19   e2e 1/1
#   → ✓ 全部通过：23 个测试文件
```

单层跑法：`npm run test:unit` / `npm run test:contract` / `npm run test:e2e`。

## 6. 回滚

- 删 `plugins/SurfCore-X/{tests,scripts/run-tests.mjs,scripts/check-forbidden.mjs}`、`scripts/forbidden-allow.json`、`docs/guides/FORBIDDEN.md`，并把 `package.json` 的 `test*` / `verify` 恢复原值即可；`json()` 兜底可单独回退（不影响其它逻辑）。

## 7. 未做

- e2e 只有「插件内核 + 模块系统」一条链路；真起桥接进程、真连 SnowLuma 的 e2e 没做（需要第三方运行时，不能进 CI）。
- `TODO/FIXME` 目前只提示不失败：仓库里还有 1 处（`check-forbidden.mjs` 自己源码里的字面量），登记与否影响不大，等阶段 9 一并清。
