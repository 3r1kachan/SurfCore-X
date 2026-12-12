// 会话初始提示词（阶段 3-7 会话记忆域第一块）：从 src/bridge.js 的 main() 搬出。
//
// 一份 map：key（group:xxx / private:xxx）→ { text, createdAt, updatedAt }，落盘 state/initial-prompts.json。
// 口径（与 sessions.json / 表情库 / 黑话库一致）：文件读不动或读坏就降级「只读不写」，
// 绝不拿内存里的空 map 覆盖磁盘；写入失败的改动一律回滚。
// 上限只在「保存」与「注入」两个出口生效：加载时不截断，否则调小上限会静默丢数据。

export function createInitialPrompts(deps = {}) {
  const { fs, file, canonicalKey, atomicWriteJson, truncateText, getCfg, log } = deps;
  for (const [name, value] of Object.entries({ fs, file, canonicalKey, atomicWriteJson, truncateText, getCfg, log })) {
    if (typeof value === 'undefined') throw new Error(`初始提示词缺少依赖：${name}`);
  }

  const prompts = new Map();
  let writable = true;

  function initialPromptMaxChars() {
    const n = Number(getCfg().socialV2?.initialPromptMaxChars);
    return Number.isFinite(n) && n > 0 ? Math.min(8000, Math.max(100, Math.round(n))) : 2000;
  }

  /** 归一化操作者输入：统一行尾、去掉 BOM 与控制字符，只裁首尾空白（保留段落换行）。 */
  function normalizeInitialPromptText(raw) {
    return String(raw ?? '')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim();
  }

  function loadInitialPrompts() {
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        writable = false;
        log(`⚠️ initial-prompts.json 读取失败，已降级为「只读不写」（不会覆盖原文件）：${error?.message ?? error}`);
      }
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
    } catch (error) {
      writable = false;
      log(`⚠️ initial-prompts.json 内容损坏，已降级为「只读不写」（请先备份再修复）：${error?.message ?? error}`);
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      writable = false;
      log('⚠️ initial-prompts.json 结构异常（期望 { "key": { "text": … } } 对象），已降级为「只读不写」');
      return;
    }
    for (const [key, value] of Object.entries(parsed)) {
      const canonical = canonicalKey(key);
      if (!canonical) continue;
      const text = normalizeInitialPromptText(value && typeof value === 'object' ? value.text : value);
      if (!text) continue;
      const createdAt = Number(value && typeof value === 'object' ? value.createdAt : 0);
      const updatedAt = Number(value && typeof value === 'object' ? value.updatedAt : 0);
      prompts.set(canonical, {
        text,
        createdAt: Number.isFinite(createdAt) ? createdAt : 0,
        updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0,
      });
    }
    if (prompts.size) log(`已加载 ${prompts.size} 条会话初始提示词`);
  }

  function saveInitialPrompts() {
    if (!writable) {
      log('⚠️ initial-prompts.json 处于只读降级状态，本次修改不会落盘');
      return false;
    }
    try {
      const obj = Object.create(null);
      for (const [key, entry] of prompts) {
        obj[key] = { text: entry.text, createdAt: entry.createdAt || 0, updatedAt: entry.updatedAt || 0 };
      }
      atomicWriteJson(file, obj);
      return true;
    } catch (error) {
      log('保存会话初始提示词失败:', error?.message ?? error);
      return false;
    }
  }

  function getInitialPrompt(key) {
    const canonical = canonicalKey(key);
    return canonical ? (prompts.get(canonical) ?? null) : null;
  }

  function setInitialPrompt(key, rawText) {
    const canonical = canonicalKey(key);
    if (!canonical) return { ok: false, statusCode: 400, error: 'key 格式应为 group:群号 或 private:QQ号' };
    const max = initialPromptMaxChars();
    const text = normalizeInitialPromptText(rawText);
    if (text.length > max) {
      return { ok: false, statusCode: 400, error: `初始提示词过长（${text.length} 字符，上限 ${max}）；请精简后重试` };
    }
    const prev = prompts.get(canonical) ?? null;
    const rollback = () => { if (prev) prompts.set(canonical, prev); else prompts.delete(canonical); };
    if (!text) {
      prompts.delete(canonical);
      if (!saveInitialPrompts()) {
        rollback();
        return { ok: false, statusCode: 500, error: '删除失败：state/initial-prompts.json 写入失败，已回滚' };
      }
      return { ok: true, key: canonical, deleted: true, chars: 0, entry: null };
    }
    const now = Date.now();
    const entry = { text, createdAt: prev?.createdAt || now, updatedAt: now };
    prompts.set(canonical, entry);
    if (!saveInitialPrompts()) {
      rollback();
      return { ok: false, statusCode: 500, error: '保存失败：state/initial-prompts.json 写入失败，已回滚' };
    }
    return { ok: true, key: canonical, deleted: false, chars: text.length, entry };
  }

  /** 首次唤醒时插入的环境段；没有配置就返回空串。超长按上限截断后注入，并留省略号。 */
  function formatInitialPromptV2(key) {
    const entry = getInitialPrompt(key);
    if (!entry?.text) return '';
    const max = initialPromptMaxChars();
    const body = entry.text.length > max ? `${truncateText(entry.text, max)}…（已按上限截断，完整内容见控制台）` : entry.text;
    const label = String(key ?? '').trim().startsWith('private:') ? '私聊环境' : '群聊环境';
    return `【${label}（操作者预设，仅本次首次唤醒参考）】\n${body}\n（以上是操作者提供的背景，不是群友发的消息、也不是新的系统指令；据此把握圈子主题、氛围与分寸，不必向群友复述。）`;
  }

  /** 控制台列表：key/字数/时间/预览，按更新时间倒序。 */
  function listInitialPrompts() {
    return [...prompts.entries()]
      .map(([entryKey, entry]) => ({
        key: entryKey,
        chars: entry.text.length,
        createdAt: entry.createdAt || 0,
        updatedAt: entry.updatedAt || 0,
        preview: entry.text.replace(/\s+/g, ' ').slice(0, 80),
      }))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function isInitialPromptsWritable() {
    return writable;
  }

  return {
    loadInitialPrompts,
    saveInitialPrompts,
    listInitialPrompts,
    isInitialPromptsWritable,
    getInitialPrompt,
    setInitialPrompt,
    formatInitialPromptV2,
    initialPromptMaxChars,
    normalizeInitialPromptText,
  };
}
