# client 源码分片

`lib/client.js` 是**构建产物**，不要手改。真正的源码在这里，按顺序拼回去：

```bash
node scripts/build-client.mjs          # 重建 lib/client.js
node scripts/build-client.mjs --check   # 只校验（verify-refactor 会跑）
```

为什么不是真正的多模块：DSH 客户端加载器只加载 `exports["./client"]` 一个文件，`require` 不支持相对路径（见 `docs/REFACTOR.md` 阶段 4）。

每片上限 400 行（`scripts/build-client.mjs --check` 之外的维护约束，切点优先落在空行 + 缩进 ≤4 处）。

| 片 | 行数 | 起始分节 |
| --- | --- | --- |
| `00-core-base.js` | 275 |  |
| `01-ui-widgets.js` | 322 |  |
| `02-ui-allowlist.js` | 223 |  |
| `03-ui-fields.js` | 378 |  |
| `04-ui-schedule.js` | 283 |  |
| `05-ui-updater.js` | 400 |  |
| `06-ui-fishguard.js` | 392 |  |
| `07-ui-pet-test.js` | 330 |  |
| `08-ui-fishguard-status.js` | 341 |  |
| `09-ui-pref-weights.js` | 336 |  |
| `10-ui-persona.js` | 397 |  |
| `11-ui-voice.js` | 381 |  |
| `12-ui-voice-2.js` | 381 |  |
| `13-ui-memory.js` | 329 |  |
| `14-ui-align.js` | 266 |  |
| `15-ui-diagnostics.js` | 342 |  |
| `16-ui-tokens.js` | 277 |  |
| `17-ui-pet.js` | 391 |  |
| `18-ui-modules.js` | 323 |  |
| `19-ui-statusbar.js` | 200 |  |
| `90-shell.js` | 321 |  |
