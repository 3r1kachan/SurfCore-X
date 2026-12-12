# 阶段 3.5：把 main() 从 bridge.js 切出去（10401 → 22 行，闸门 G3 达成）

日期：2026-12-12 09:35
范围：`src/bridge.js` 整文件

## 1. 现象

阶段 3-9 之后 `src/bridge.js` 还有 10401 行：8-47 是 import，48-1934 是工具层（常量 + 纯函数），1935-10393 是 `main()`（8459 行），10395 起是启动段。闸门 G3 要求入口 ≤200 行，否则「下一次改动」还得在一万行里找位置。

## 2. 链路

- 上游：DSH 插件 `plugins/SurfCore-X/lib/index.js` 用 `spawn(process.execPath, ['src/bridge.js'])` 拉起桥接进程；也有 `start-*.bat` 直接跑。
- 下游：`main()` 建 HTTP（`console.js`）、连 SnowLuma（`mcp-snowluma` 之外自带 WS）、跑 scheduler/updates/voice/memory 等 18 个域。
- 读者：`scripts/*.mjs` 里 40+ 个测试用 `fs.readFileSync('src/bridge.js')` 做**源码断言**（「bridge 必须调用 X」这类契约钉）。

## 3. 机制

### 3.1 为什么按「工具层 / 主流程」两刀切，而不是再切十个域

`main()` 内 40+ 个可变绑定（`cfg` / `state` / `socialV2` / `bot` / `pendingWake` …）被多域共享，硬切要引入 40 个参数的上下文对象；而工具层（48-1934）是**纯函数 + 常量**，只有 `state` / `modelCatalogInFlight` 两个可变绑定，切它不需要设计。

所以：`src/runtime/helpers.js`（工具层，1906 行）+ `src/runtime/main.js`（主流程，8604 行），`src/bridge.js` 只剩 22 行入口。

### 3.2 可变绑定不能走 ESM import

`modelCatalogInFlight` 在 main 里被重新赋值（3 处），ESM 的 import 绑定只读 → `SyntaxError: Assignment to constant variable`。做法：helpers.js 里删掉声明，main.js 顶层声明 `let`，helper 的具名导入里去掉这一项。

`state` 只在 helpers 内部 `loadState()` 里赋值，`export let state` 合法。

### 3.3 import 要按块重算，不能整段照抄

原 40 条 import 里，helpers 用 16 条、main 用 32 条。脚本按「块内是否出现该标识符」筛选，多行 import 展开后再逐名过滤。照抄会带来大量未使用导入，也会让 ESM 循环依赖更容易炸。

## 4. 爆炸半径

- 进程数：1（桥接）。
- 读者：40+ 个测试脚本的源码断言、`verify-refactor` 的体积门禁、DSH 插件的 spawn 路径。
- 数据：不动。**风险集中在「路径」**：任何硬编码 `src/bridge.js` 的读者都可能失效。

## 5. 取舍

| 路线 | 收益 | 成本 | 风险 |
| --- | --- | --- | --- |
| A. 切两层（采用） | 入口 22 行，G3 达成；工具层可单测 | 测试断言要改扫描口径 | 断言误伤（当场红） |
| B. 只做「行数豁免」 | 零风险 | G3 永远过不了 | 债 |
| C. 拆成 20 个域文件 | 结构最好 | 需先设计上下文对象（阶段 6 才做） | 高，无测试覆盖 |

选 A，把「域级上下文对象」留给阶段 6（单会话适配本来就要重构会话所有权）。

## 6. 生效与重启

- 桥接进程需重启；DSH 无需重启。
- `node --check src/bridge.js` 只查入口，**必须分别 check `runtime/main.js` 与 `runtime/helpers.js`**（`verify-refactor` 已含）。

## 7. 验证

```
node --check src/bridge.js            # 0
node --check src/runtime/main.js      # 0
node --check src/runtime/helpers.js   # 0
node scripts/verify-refactor.mjs      # 17 通过 / 0 失败
node _dev\_feature-probe.mjs          # 五个模块路由全 200
```

行数：`src/bridge.js` **10401 → 22**（闸门 G3：≤200 ✓）。

修的两个测试基础设施问题：
1. `scripts/audit-bridge-harness.mjs` 原来把三份文件拼给 vm：①没剥 `^export `（helpers.js 的 `export const __dirname` 直接语法错）；②拼了 `src/bridge.js`，导致入口的 `main().catch()` 在 vm 里**真的启动一个桥接**。改为只拼 `runtime/helpers.js` + `runtime/main.js`，并加 `source = source.replace(/^export /gm, '')`。
2. 12 个测试脚本的 `fs.readFileSync('src/bridge.js')` 换成 `scripts/_bridge-source.mjs` 的 `bridgeSource()`（拼 `bridge.js` + `runtime/*.js` + `bridge/*.js`），断言口径从此与拆分解耦。

## 8. 回滚与残余

- 回滚：`git revert`；文件级 `_backups/refactor-<时间戳>/`。
- 残余：`runtime/main.js` 仍 8604 行（40+ 可变绑定 + 18 域装配），这正是阶段 6 的输入。`_bridge-source.mjs` 是测试专用，不进发布包（`files` 白名单不含 `scripts`）。
- 未验证：重启后设置页保存、语音发送、B站发布这三条写路径没有逐条真调。
