// Prompt 串行投递队列（阶段 3-7）：从 src/bridge.js 的 main() 搬出 deliverPrompt / processPromptQueue /
// promptQueueKey / drainAllPromptQueues，以及它们持有的 promptQueues。
//
// 为什么必须串行：每个 QQ 会话（共享会话模式下是「同一个 DSH 会话」）的 prompt 要按提交顺序完成，
// 否则 `[SILENT]`、摘要静默、退场标记这些「按 turn 匹配」的标记会错配到别人的回合上。
//
// 三条硬边界：
//   1. 同一个 qk 同时只有一条在跑（entry.running 闸）；
//   2. 队尾跑完必须自己续跑（否则第二条永远排着）；
//   3. 丢弃队列时必须逐个 reject（否则调用方 await 永远挂着，桥接看起来「卡住」）。

export function createPromptQueue(deps = {}) {
  const { sharedMode, getSharedKey, deliverPromptNow } = deps;
  for (const [name, value] of Object.entries({ sharedMode, getSharedKey, deliverPromptNow })) {
    if (typeof value === 'undefined') throw new Error(`投递队列缺少依赖：${name}`);
  }

  const promptQueues = new Map(); // key -> { queue: [], running: false }

  function promptQueueKey(key) {
    return sharedMode() ? getSharedKey() : key;
  }

  function drainAllPromptQueues(errorMsg) {
    for (const [, entry] of promptQueues) {
      for (const item of entry.queue) item.reject(new Error(errorMsg));
    }
    promptQueues.clear();
  }

  function deliverPrompt(key, promptText, opts = {}) {
    const qk = promptQueueKey(key);
    return new Promise((resolve, reject) => {
      let entry = promptQueues.get(qk);
      if (!entry) {
        entry = { queue: [], running: false };
        promptQueues.set(qk, entry);
      }
      entry.queue.push({ key, promptText, opts, resolve, reject });
      processPromptQueue(qk);
    });
  }

  async function processPromptQueue(qk) {
    const entry = promptQueues.get(qk);
    if (!entry || entry.running) return;
    const item = entry.queue.shift();
    if (!item) {
      if (entry.queue.length === 0) promptQueues.delete(qk);
      return;
    }
    entry.running = true;
    try {
      const result = await deliverPromptNow(item.key, item.promptText, item.opts);
      item.resolve(result);
    } catch (error) {
      item.reject(error);
    } finally {
      entry.running = false;
      if (promptQueues.get(qk) === entry) {
        if (entry.queue.length) processPromptQueue(qk);
        else promptQueues.delete(qk);
      }
    }
  }

  // 按会话丢弃：逐个 reject（避免调用方 await 挂死）后删条目。
  function drainQueue(key, errorMsg) {
    const entry = promptQueues.get(key);
    if (!entry) return;
    for (const item of entry.queue) item.reject(new Error(errorMsg));
    entry.queue = [];
    promptQueues.delete(key);
  }
  // 只读访问：给「诊断/状态」类调用方看队列积压，不允许拿它改结构。
  function getQueueEntry(key) {
    return promptQueues.get(promptQueueKey(key));
  }

  return { promptQueueKey, deliverPrompt, processPromptQueue, drainAllPromptQueues, getQueueEntry, drainQueue };
}
