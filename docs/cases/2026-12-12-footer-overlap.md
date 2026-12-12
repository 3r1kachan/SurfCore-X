# 2026-12-12 设置页底栏压住最后一行 + 卡片被拉长

## 现象

用户连发两张截图：① 「全部确认 / 刷新」那行被底栏压住一半，点不到；② 「合体层」卡片下面一大片空白，
卡片被拉成很高。第一轮修法（`.qbw-body` 加 `padding-bottom:64px`）上线后①②都没解决。

## 链路

- 样式定义在 `lib/client.js:52-139`（`CSS` 模板串），由 `CSS_TAG = "surfcore/console.css"` 注入页面。
- 结构：`.qbw-app` → `.qbw-head` / `.qbw-tabs` / `.qbw-body`（`max-height:min(68vh,760px);overflow:auto`）/ `.qbw-foot`。
- `.qbw-foot` 与 `.qbw-body` 是**兄弟节点**，不是 body 的子元素。

## 机制（为什么 64px 没用）

`position:sticky` 相对**最近的可滚动祖先**定位。foot 的祖先里没有滚动容器（body 是兄弟，不是祖先），
所以它实际是相对外层 DSH 设置面板的滚动区吸底 → 浮在 `.qbw-body` 之上，压住内容。
给 body 加 `padding-bottom` 只是把内容往上推，滚动到底时依旧被盖，反而多出一段空白。

卡片被拉长：`.qbw-grid{display:grid}` 默认 `align-items:stretch`，同一行里最高的卡片决定行高，
短卡片被拉伸；`.qbw-cols` 同理。

## 修法

1. `.qbw-foot{position:static;flex:none}` —— 底栏回到正常文档流，落在 body 之后，body 自己滚动。
2. `.qbw-body{padding:16px 20px 18px;overscroll-behavior:contain}` —— 去掉 64px 兜底与 `scroll-padding-bottom`。
3. `.qbw-grid` / `.qbw-cols` 加 `align-items:start` —— 卡片按自身高度排，不再等高拉伸。
4. 契约测试改成新语义：断言 foot 必须 `static`、不许 `sticky`、不许再靠 64px 兜底、两个网格必须 `align-items:start`。

## 爆炸半径

只影响设置页外壳 CSS；无接口、无数据、无密钥。前端分片需重生成（`split-client-parts.mjs`），
否则发布树里的 parts 与 client.js 不一致。

## 生效与验证

- 分片：`node plugins/SurfCore-X/scripts/split-client-parts.mjs` → 21 片，client.js 6730 行，sha=059bac6e9a78。
- `node plugins/surfcore/scripts/test-client-parts.mjs` → ✓ 21 片一致。
- `node plugins/SurfCore-X/scripts/test-client-contract.mjs` → client contract tests OK。
- `node scripts/test-audit.mjs` → 93/94（唯一红项 `test-release-manifest` 需要 `.git`，运行时目录没有，属既有）。
- 样式是注入式，需**重启 DSH** 才能生效。

## 回滚

`git checkout -- plugins/SurfCore-X/lib/client.js plugins/SurfCore-X/lib/parts` 后重跑 split/契约；
或把上面 4 条 CSS 改回旧值（不推荐，会复发遮挡）。

## 第二轮（用户重启后反馈：底栏整条消失、左边一大片空）

**新现象**：① 底栏（保存/保存并重启/撤销改动/重新读取）完全不见；② 概览页「合体层」下方一大片空白。

**根因**：
- ① `.qbw-app` 只是块级容器，没有高度约束；`.qbw-foot` 回到正常流后排在内容最后，
  内容一长就把底栏顶出可视区，外层再滚也只会看到内容。
- ② `.qbw-grid` 是 `repeat(auto-fit,minmax(260px,1fr))`：「启动」卡片比同排三张高很多，
  grid 按行取最高，同一行剩下的格子就空着 → 看起来像"卡片被拉长/留白"。

**修法**：
1. `.qbw-app{display:flex;flex-direction:column;max-height:min(82vh,900px)}` + `.qbw-body{flex:1 1 auto;min-height:0;overflow:auto}`
   + `.qbw-foot{flex:none;position:static}`：整卡固定高度，内容区内部滚动，底栏永远留在卡片底部。
2. 「启动」卡片加 `style:{gridColumn:"1 / -1"}` 独占一整行，消灭空网格。
3. 契约测试新增两条：外壳必须是 flex 纵向列、内容区必须 `flex:1 1 auto + min-height:0`。

**验证**：`split-client-parts` 21 片；`test-client-parts` ✓；`test-client-contract` ✓；`test-audit` 93/94（唯一红项仍是需要 `.git` 的发布清单）。

**残余**：`.qbw-app{overflow:hidden}` 仍然保留（配合圆角），弹窗是 `position:fixed`，不受影响。
## 第三轮（用户重启后：标签栏塌成细带、标题被切）

**现象**：页签行高度只剩几像素，文字上下被切，还出现横向滚动条；顶部标题也被切掉一截。

**根因**：`.qbw-app` 变成 flex 纵向列后，子项默认 `flex-shrink:1`。
- `.qbw-head` 没有 `overflow`，`min-height:auto` 还能撑住，但也被挤；
- `.qbw-tabs` 带 `overflow-x:auto`，按规范 `min-height:auto` 解析为 **0**，于是被压成一条细带，内容溢出成滚动条。

**修法**：
1. `.qbw-head{flex:none}`、`.qbw-tabs{flex:none}` —— 只有 `.qbw-body` 参与伸缩。
2. `.qbw-tabs{flex-wrap:wrap}` —— 13 个页签两行排开，不再横向滚动、不再挤压重叠。
3. 契约测试补三条：head/tabs 必须 `flex:none`、tabs 必须 `flex-wrap:wrap`。

**验证**：`test-client-parts` ✓ 21 片；`test-client-contract` ✓；`test-audit` 93/94（release-manifest 需 `.git`，既有红）。

**教训**：把容器改成 flex/grid 后，**所有不参与滚动的子项都要显式 `flex:none`**；`overflow-x:auto` 的元素在 flex 列里最小高度会变 0，是最容易被压扁的那一类。