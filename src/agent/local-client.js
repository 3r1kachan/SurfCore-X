/**
 * 独立模式（config.agent.enabled === true）的本地运行时客户端。
 *
 * 取代 DSH 的 NodeApiClient：在本地自己跑一轮「提示词 → 模型 → MCP 工具 → 再模型」，
 * 把结果转成桥接认识的 session 事件流（turn/start、assistant/message、assistant/chunk、
 * tool/call、tool/result、turn/end），其余方法把桥接用到的 DSH RPC 翻译成本地操作。
 *
 * 会话历史、设置、工作区都落在 dataDir/state/local-agent.json。历史里不存图片 base64。
 * 只提供与 DSH 契约等价的那一小块：sessions / workspace / agentPresets / settings /
 * events / respond / stopSessionWork / cancelTurn / callUnary。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { McpToolManager } from './mcp-client.js';
import {
  buildSystemPrompt, isAllowedTool, isOwnerOnlyTool, listLocalPresets,
} from './presets.js';
import { resolveAgentEndpointConfig, streamChatCompletion } from './provider.js';

const MAX_STEPS = 12;
const MAX_HISTORY_MESSAGES = 80;
const MAX_TOOL_OUTPUT = 24000;
const OWNER_FRESH_MS = 10 * 60 * 1000;
const BACKLOG_LIMIT = 500;
const AGENT_TIMEOUT_MS = 180000;

function localError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function errText(error, fallback = '未知错误') {
  if (!error) return fallback;
  return String(error?.message || error || fallback);
}

function emptyUsage() {
  return { cacheMiss: 0, cacheHit: 0, cacheWrite: 0, output: 0, reasoning: 0 };
}

function addUsage(total, usage) {
  if (!usage || typeof usage !== 'object') return;
  for (const key of ['cacheMiss', 'cacheHit', 'cacheWrite', 'output', 'reasoning']) {
    const n = Number(usage[key]);
    if (Number.isFinite(n) && n > 0) total[key] += n;
  }
}

function extractTextContent(raw) {
  if (typeof raw === 'string') return raw;
  if (!Array.isArray(raw)) return '';
  let text = '';
  for (const part of raw) {
    if (part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string') {
      text += part.text;
    }
  }
  return text;
}

function extractImages(raw) {
  const images = [];
  if (!Array.isArray(raw)) return images;
  for (const part of raw) {
    if (!part || typeof part !== 'object' || part.type !== 'image') continue;
    const data = typeof part.data === 'string' ? part.data
      : typeof part.base64 === 'string' ? part.base64
        : typeof part.source?.data === 'string' ? part.source.data : '';
    if (!data) continue;
    images.push({
      mediaType: part.mediaType || part.mimeType || part.source?.mediaType || 'image/png',
      data,
    });
  }
  return images;
}

function stripImagesFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return content;
  return content.map((part) => {
    if (part && part.type === 'image_url') return { type: 'text', text: '[图片]' };
    return part;
  });
}

function stripImagesFromHistory(history) {
  return (Array.isArray(history) ? history : []).map((m) => {
    if (!m || typeof m !== 'object') return m;
    if (m.role === 'user' && m.content !== undefined) {
      return { ...m, content: stripImagesFromContent(m.content) };
    }
    return m;
  });
}

function defaultPresetId(root) {
  try {
    const list = listLocalPresets({ root });
    const marked = list.find((p) => p.isDefault === true);
    if (marked) return String(marked.id);
    if (list[0]) return String(list[0].id);
  } catch { /* 目录缺失时退回默认预设名 */ }
  return 'qq-chat-v2';
}

export class LocalAgentClient {
  constructor({ root, dataDir, config = {}, log = () => {}, fetchImpl } = {}) {
    this.root = path.resolve(root || process.cwd());
    this.dataDir = path.resolve(dataDir || this.root);
    this.config = config && typeof config === 'object' ? config : {};
    this.log = typeof log === 'function' ? log : () => {};
    this.fetchImpl = fetchImpl || fetch;
    this.stateFile = path.join(this.dataDir, 'state', 'local-agent.json');
    this.state = this._loadState();
    this.mcp = new McpToolManager({ root: this.root, log: (msg) => this.log(msg) });
    this._mcpReady = null;
    this._rpcSeq = 0;
    this._subscribers = new Set();
    this._backlog = [];
    this._runtime = new Map(); // sessionId -> { queue, running, controller }
    this._closed = false;

    const self = this;
    const unary = (method) => (...args) => self.callUnary(method, args[0], args[1]);

    this.sessions = {
      create: unary('session.create'),
      list: unary('session.list'),
      rename: unary('session.rename'),
      modelCatalog: unary('session.modelCatalog'),
      models: unary('session.models'),
      selectModel: unary('session.selectModel'),
      prompt: unary('session.prompt'),
    };
    this.workspace = {
      create: unary('workspace.create'),
      rename: unary('workspace.rename'),
      archiveSession: unary('workspace.archiveSession'),
    };
    this.agentPresets = { list: unary('agentPresets.list') };
    this.settings = { describe: unary('settings.describe'), update: unary('settings.update') };
    this.events = {
      mux: (payload, signal) => self._mux(signal),
      follow: () => {},
      forget: () => {},
    };
    this.respond = async () => ({ accepted: true });
    this.stopSessionWork = async (sessionId) => self._abort(sessionId);
    this.cancelTurn = async (sessionId) => self._abort(sessionId);
  }

  // ── 状态 ────────────────────────────────────────────────────────────────

  _loadState() {
    const base = { version: 1, workspaces: {}, sessions: {}, settings: {} };
    try {
      const doc = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      if (!doc || typeof doc !== 'object') return base;
      return {
        ...base,
        ...doc,
        workspaces: doc.workspaces && typeof doc.workspaces === 'object' ? doc.workspaces : {},
        sessions: doc.sessions && typeof doc.sessions === 'object' ? doc.sessions : {},
        settings: doc.settings && typeof doc.settings === 'object' ? doc.settings : {},
      };
    } catch {
      return base;
    }
  }

  _save() {
    try {
      const sessions = {};
      for (const [id, session] of Object.entries(this.state.sessions)) {
        sessions[id] = { ...session, history: stripImagesFromHistory(session.history) };
      }
      const snapshot = { ...this.state, sessions };
      fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
      const tmp = `${this.stateFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmp, this.stateFile);
    } catch (error) {
      this.log(`本地 agent：状态落盘失败（继续运行）：${errText(error)}`);
    }
  }

  setConfig(config) {
    if (config && typeof config === 'object') this.config = config;
  }

  _rt(sessionId) {
    let rt = this._runtime.get(sessionId);
    if (!rt) {
      rt = { queue: [], running: false, controller: null };
      this._runtime.set(sessionId, rt);
    }
    return rt;
  }

  // ── RPC ────────────────────────────────────────────────────────────────

  async callUnary(method, payload = {}, signal) {
    const rpcId = `local-${++this._rpcSeq}`;
    const name = String(method || '').replace(/\//g, '.');
    try {
      const value = await this._dispatch(name, payload && typeof payload === 'object' ? payload : {}, signal);
      return { rpcId, result: { ok: true, value: value === undefined ? {} : value } };
    } catch (error) {
      return {
        rpcId,
        result: {
          ok: false,
          error: { code: error?.code || `${name}.failed`, message: errText(error, `${name} 失败`) },
        },
      };
    }
  }

  async _dispatch(name, payload) {
    switch (name) {
      case 'session.create': return this._sessionCreate(payload);
      case 'session.list': return { items: Object.values(this.state.sessions).map((s) => ({
        sessionId: s.sessionId,
        title: s.title,
        agentPreset: s.agentPreset,
        workspaceId: s.workspaceId,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })) };
      case 'session.rename': {
        const session = this._requireSession(payload.sessionId);
        if (typeof payload.title === 'string' && payload.title.trim()) session.title = payload.title.trim();
        session.updatedAt = Date.now();
        this._save();
        return { sessionId: session.sessionId, title: session.title };
      }
      case 'session.modelCatalog':
      case 'session.models':
        return this._modelCatalog();
      case 'session.selectModel': {
        const session = this._requireSession(payload.sessionId);
        const catalog = this._modelCatalog();
        const selected = this._resolveSelection(payload, catalog);
        session.provider = selected.provider;
        session.model = selected.model;
        session.reasoningEffort = selected.reasoningEffort || '';
        session.updatedAt = Date.now();
        this._save();
        this._emitEvent(session, 'model/selection', selected);
        return { selected };
      }
      case 'session.prompt': {
        const session = this._requireSession(payload.sessionId);
        const text = extractTextContent(payload.content);
        const images = extractImages(payload.content);
        if (!text.trim() && images.length === 0) throw localError('session.prompt.empty', '消息内容为空');
        this._enqueue(session, { text, images });
        return { command: null };
      }
      case 'workspace.create': return this._workspaceCreate(payload);
      case 'workspace.rename': {
        const ws = this._findWorkspace(payload.workspaceId);
        if (!ws) throw localError('workspace.not-found', `工作区不存在：${String(payload.workspaceId ?? '')}`);
        if (typeof payload.title === 'string' && payload.title.trim()) ws.title = payload.title.trim();
        this._save();
        return { workspace: { ...ws } };
      }
      case 'workspace.archiveSession': {
        const sessionId = String(payload.sessionId ?? '');
        if (sessionId && this.state.sessions[sessionId]) {
          delete this.state.sessions[sessionId];
          this._abort(sessionId);
          this._runtime.delete(sessionId);
          this._save();
        }
        return { archived: true };
      }
      case 'agentPresets.list': {
        const list = listLocalPresets({ root: this.root });
        return {
          presets: list.map((p) => ({
            id: String(p.id),
            name: String(p.name ?? p.id),
            description: String(p.description ?? ''),
            isDefault: p.isDefault === true,
          })),
        };
      }
      case 'settings.describe': return { namespaces: this._settingsNamespaces() };
      case 'settings.update': {
        const ns = String(payload.ns ?? '').trim();
        if (!ns) throw localError('settings.invalid', '缺少设置命名空间 ns');
        const patch = payload.patch && typeof payload.patch === 'object' ? payload.patch : {};
        this.state.settings[ns] = { ...(this.state.settings[ns] || {}), ...patch };
        this._save();
        return { namespaces: this._settingsNamespaces() };
      }
      default:
        throw localError('local.unknown-method', `本地 agent 不支持 RPC：${name}`);
    }
  }

  _requireSession(sessionId) {
    const id = String(sessionId ?? '');
    const session = this.state.sessions[id];
    if (!session) throw localError('session.not-found', `会话不存在：${id || '（空 id）'}`);
    if (!Array.isArray(session.history)) session.history = [];
    return session;
  }

  _sessionCreate(payload) {
    const id = typeof payload.sessionId === 'string' && payload.sessionId
      ? payload.sessionId
      : `local-${randomUUID()}`;
    if (this.state.sessions[id]) throw localError('session.exists', `会话已存在：${id}`);
    const now = Date.now();
    const workspaceId = typeof payload.workspaceId === 'string' && payload.workspaceId
      ? payload.workspaceId
      : this._workspaceCreate({ path: path.join(this.dataDir, 'state', 'agents') }).workspace.workspaceId;
    const agentPreset = typeof payload.agentPreset === 'string' && payload.agentPreset
      ? payload.agentPreset
      : defaultPresetId(this.root);
    const session = {
      sessionId: id,
      title: typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : '独立会话',
      agentPreset,
      workspaceId,
      createdAt: now,
      updatedAt: now,
      turnCounter: 0,
      seq: 0,
      provider: '',
      model: '',
      reasoningEffort: '',
      history: [],
    };
    this.state.sessions[id] = session;
    this._save();
    return { sessionId: id, agentPreset, workspaceId };
  }

  _workspaceCreate(payload) {
    const wsPath = path.resolve(String(payload.path || path.join(this.dataDir, 'state', 'agents')));
    for (const ws of Object.values(this.state.workspaces)) {
      if (ws.path === wsPath) return { workspace: { ...ws }, created: false };
    }
    const workspaceId = `ws-${randomUUID()}`;
    const ws = { workspaceId, path: wsPath, title: path.basename(wsPath) || 'workspace' };
    this.state.workspaces[workspaceId] = ws;
    this._save();
    return { workspace: { ...ws }, created: true };
  }

  _findWorkspace(workspaceId) {
    const ws = this.state.workspaces[String(workspaceId ?? '')];
    return ws && typeof ws === 'object' ? ws : null;
  }

  _modelCatalog() {
    const endpoint = resolveAgentEndpointConfig(this.config);
    const efforts = Array.isArray(this.config.agent?.reasoningEfforts)
      ? this.config.agent.reasoningEfforts
      : ['low', 'high', 'max'];
    const selection = { provider: endpoint.provider, model: endpoint.model };
    if (endpoint.reasoningEffort) selection.reasoningEffort = String(endpoint.reasoningEffort);
    return {
      default: selection,
      routableProviders: [endpoint.provider],
      groups: [{
        id: endpoint.provider,
        models: [{
          id: endpoint.model,
          name: endpoint.model,
          reasoning: { efforts: efforts.map((id) => ({ id: String(id), name: String(id) })) },
        }],
      }],
    };
  }

  _resolveSelection(payload, catalog) {
    const endpoint = resolveAgentEndpointConfig(this.config);
    const provider = String(payload.provider || catalog.default?.provider || endpoint.provider || 'deepseek');
    const model = String(payload.model || catalog.default?.model || endpoint.model || '');
    if (!model) throw localError('session.model.invalid', '没有可用的模型：请在 config.agent.model 里配置');
    const effort = String(payload.reasoningEffort || '').trim();
    return effort ? { provider, model, reasoningEffort: effort } : { provider, model };
  }

  _settingsNamespaces() {
    const out = [];
    const qqMode = this.state.settings['qq-mode'];
    if (qqMode && typeof qqMode === 'object' && Object.keys(qqMode).length) {
      const clean = {};
      for (const key of ['mode', 'ownerQQ']) {
        if (qqMode[key] !== undefined) clean[key] = qqMode[key];
      }
      out.push({ ns: 'qq-mode', user: clean, value: clean });
    }
    const fallback = defaultPresetId(this.root);
    const layers = { default: fallback };
    out.push({ ns: 'agent-presets', user: layers, value: layers });
    return out;
  }

  // ── 回合：提示词 → 模型 → MCP 工具 ──────────────────────────────────────

  _enqueue(session, job) {
    const rt = this._rt(session.sessionId);
    rt.queue.push(job);
    if (!rt.running) this._pumpSession(session);
  }

  async _pumpSession(session) {
    const rt = this._rt(session.sessionId);
    if (rt.running) return;
    rt.running = true;
    try {
      while (rt.queue.length) {
        const job = rt.queue.shift();
        await this._runTurn(session, job);
      }
    } catch (error) {
      this.log(`本地 agent：会话 ${session.sessionId} 队列异常：${errText(error)}`);
    } finally {
      rt.running = false;
      rt.controller = null;
      if (rt.queue.length && !this._closed) this._pumpSession(session);
    }
  }

  _abort(sessionId) {
    const rt = this._runtime.get(String(sessionId ?? ''));
    if (!rt) return { stopped: false };
    rt.queue.length = 0;
    try { rt.controller?.abort(new Error('用户取消')); } catch { /* 已结束 */ }
    return { stopped: true };
  }

  _isOwnerSession(sessionId) {
    try {
      const doc = JSON.parse(fs.readFileSync(path.join(this.dataDir, 'state', 'wake-requester.json'), 'utf8'));
      const entry = doc?.bySession?.[String(sessionId)];
      if (!entry || !entry.at) return false;
      if (Date.now() - Number(entry.at) > OWNER_FRESH_MS) return false;
      const owner = String(this.config?.ownerQQ ?? '').replace(/\D/g, '');
      const who = String(entry.qq ?? '').replace(/\D/g, '');
      return Boolean(owner) && who === owner;
    } catch {
      return false;
    }
  }

  _mcpDefs() {
    const node = process.execPath;
    const env = {
      ELECTRON_RUN_AS_NODE: '1',
      SURFCORE_ROOT: this.root,
      SURFCORE_DATA_DIR: this.dataDir,
      DSH_HOME: process.env.DSH_HOME || path.join(os.homedir(), '.dsh'),
      SURFCORE_AGENT_LOCAL: '1',
      // mcp-modules 调插件 HTTP（/dsh-surfcore/api/modules/_tool）：独立桌面宿主就是 DSH_WEB_URL 那个地址。
      SURFCORE_DSH_URL: process.env.SURFCORE_DSH_URL || process.env.DSH_WEB_URL || '',
    };
    const dir = path.join(this.root, 'src');
    const def = (name, file) => ({ name, command: node, args: [path.join(dir, file)], env });
    return [
      // serverName 必须是 'snowluma'：工具名会是 mcp__snowluma__*，才命中 preset / qq-tool-restrict
      // 白名单里的 SAFE_PREFIXES（名单里没有 snowluma-safe；写成 snowluma-safe 时全部被过滤掉）。
      def('snowluma', 'mcp-snowluma-safe.js'),
      def('social', 'mcp-social.js'),
      def('fs', 'mcp-fs.js'),
      def('web-search-safe', 'mcp-web-search-safe.js'),
      def('modules', 'mcp-modules.js'),
    ];
  }

  _ensureMcp() {
    if (this._mcpReady) return this._mcpReady;
    this._mcpReady = this.mcp.start(this._mcpDefs()).then((status) => {
      const errors = Array.isArray(status?.errors) ? status.errors : [];
      for (const e of errors) {
        this.log(`本地 agent：MCP「${e.server || '?'}」启动失败（${e.code || 'MCP_SERVER_START_FAILED'}）：${e.error || ''}`);
      }
      this.log(`本地 agent：MCP 就绪，${this.mcp.listTools().length} 个工具${errors.length ? `（${errors.length} 个服务失败）` : ''}`);
      return true;
    }).catch((error) => {
      this.log(`本地 agent：MCP 启动失败，无工具可用：${errText(error)}`);
      return false;
    });
    return this._mcpReady;
  }

  async _toolsForSession(session) {
    const ok = await this._ensureMcp();
    if (!ok) return { openai: [], nameOf: new Map() };
    const owner = this._isOwnerSession(session.sessionId);
    const filter = (tool) => isAllowedTool(session.agentPreset, tool.name)
      && (owner || !isOwnerOnlyTool(tool.name));
    const list = this.mcp.listTools(filter);
    const openai = this.mcp.toOpenAITools(filter);
    const nameOf = new Map();
    openai.forEach((tool, index) => {
      const name = tool?.function?.name;
      if (name) nameOf.set(name, list[index]?.name || name);
    });
    return { openai, nameOf };
  }

  _buildMessages(session, job, endpoint) {
    const messages = [];
    let system = '';
    try {
      system = buildSystemPrompt({ root: this.root, presetId: session.agentPreset, model: endpoint.model });
    } catch (error) {
      this.log(`本地 agent：构建系统提示失败：${errText(error)}`);
    }
    if (system) messages.push({ role: 'system', content: system });
    for (const m of session.history) {
      if (m && typeof m === 'object' && m.role) messages.push(m);
    }
    if (job.images.length) {
      messages.push({
        role: 'user',
        content: [
          { type: 'text', text: job.text || '请看图' },
          ...job.images.map((img) => ({
            type: 'image_url',
            image_url: { url: `data:${img.mediaType};base64,${img.data}` },
          })),
        ],
      });
    } else {
      messages.push({ role: 'user', content: job.text });
    }
    return messages;
  }

  _trimHistory(session) {
    if (session.history.length <= MAX_HISTORY_MESSAGES) return;
    const cut = session.history.slice(session.history.length - MAX_HISTORY_MESSAGES);
    while (cut.length && cut[0]?.role !== 'user') cut.shift();
    session.history = cut;
  }

  _appendHistory(session, message) {
    session.history.push(message);
    this._trimHistory(session);
  }

  async _runTurn(session, job) {
    const rt = this._rt(session.sessionId);
    const turn = (Number(session.turnCounter) || 0) + 1;
    session.turnCounter = turn;
    const controller = new AbortController();
    rt.controller = controller;
    const signal = controller.signal;
    let step = 0;
    let finalText = '';
    let finished = false;

    this._emitEvent(session, 'turn/start', { turn });

    try {
      const endpoint = resolveAgentEndpointConfig(this.config);
      if (!endpoint.apiKey) {
        throw localError('LLM_API_KEY_MISSING', `未配置模型 API Key：请设置环境变量 ${endpoint.apiKeyEnv} 或在 config.agent.apiKey 里填写`);
      }
      const tools = await this._toolsForSession(session);
      const messages = this._buildMessages(session, job, endpoint);
      const openai = [];

      while (step < MAX_STEPS) {
        step += 1;
        const result = await streamChatCompletion({
          url: endpoint.chatUrl,
          apiKey: endpoint.apiKey,
          model: endpoint.model,
          messages,
          tools: tools.openai.length ? tools.openai : undefined,
          reasoningEffort: endpoint.reasoningEffort || undefined,
          signal,
          fetchImpl: this.fetchImpl,
          timeoutMs: Number(this.config.agent?.timeoutMs) || AGENT_TIMEOUT_MS,
        });
        const stepText = typeof result?.text === 'string' ? result.text : '';
        const stepCalls = Array.isArray(result?.toolCalls) ? result.toolCalls : [];
        const stepUsage = result?.usage && typeof result.usage === 'object' ? result.usage : emptyUsage();

        if (stepText || stepCalls.length || Object.values(stepUsage).some((n) => Number(n) > 0)) {
          this._emitEvent(session, 'assistant/message', {
            turn,
            step,
            model: endpoint.model,
            provider: endpoint.provider,
            usage: { ...stepUsage, model: endpoint.model },
            message: {
              role: 'assistant',
              content: stepText ? [{ type: 'text', text: stepText }] : [],
            },
          });
        }

        if (!stepCalls.length) {
          finalText = stepText;
          if (stepText) {
            const message = { role: 'assistant', content: stepText };
            this._appendHistory(session, message);
            messages.push(message);
          }
          finished = true;
          break;
        }

        const assistantMessage = {
          role: 'assistant',
          content: stepText || null,
          tool_calls: stepCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: {
              name: tc.name,
              arguments: typeof tc.rawArguments === 'string' ? tc.rawArguments
                : JSON.stringify(tc.arguments ?? {}),
            },
          })),
        };
        this._appendHistory(session, assistantMessage);
        messages.push(assistantMessage);

        for (const tc of stepCalls) {
          let args = tc.arguments;
          if (typeof args === 'string') {
            try { args = JSON.parse(args); } catch { args = {}; }
          }
          if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
          const originalName = tools.nameOf.get(tc.name) || tc.name;
          this._emitEvent(session, 'tool/call', {
            turn,
            step,
            callId: tc.id,
            name: tc.name,
            input: args,
          });
          let outputText = '';
          let failed = false;
          try {
            const out = await this.mcp.callTool(originalName, args);
            if (out?.ok) {
              outputText = typeof out.text === 'string' ? out.text : '';
            } else {
              failed = true;
              outputText = `${out?.code || 'MCP_TOOL_ERROR'}: ${out?.error || '工具调用失败'}`;
            }
          } catch (error) {
            failed = true;
            outputText = `MCP_CALL_FAILED: ${errText(error)}`;
          }
          if (outputText.length > MAX_TOOL_OUTPUT) {
            outputText = `${outputText.slice(0, MAX_TOOL_OUTPUT)}\n…（已截断）`;
          }
          const toolMessage = { role: 'tool', tool_call_id: tc.id, content: outputText };
          this._appendHistory(session, toolMessage);
          messages.push(toolMessage);
          this._emitEvent(session, 'tool/result', {
            turn,
            step,
            message: {
              role: 'tool',
              source: { callId: tc.id },
              content: [{ type: 'tool-result', text: outputText, isError: failed }],
              isError: failed,
            },
          });
        }
        openai.push(...stepCalls);
      }

      if (!finished) {
        finalText = '（已达到本轮最大工具步数，先回报到这里）';
        this._appendHistory(session, { role: 'assistant', content: finalText });
      }

      session.updatedAt = Date.now();
      this._save();
      this._emitEvent(session, 'turn/end', { turn, reason: { kind: 'completed' }, text: finalText });
    } catch (error) {
      const aborted = signal.aborted || error?.code === 'LLM_ABORTED' || error?.name === 'AbortError';
      const message = errText(error);
      this.log(`本地 agent：回合失败（${session.sessionId}）${aborted ? '已取消' : ''}：${message}`);
      session.updatedAt = Date.now();
      this._save();
      this._emitEvent(session, 'turn/end', {
        turn,
        reason: aborted ? { kind: 'aborted' } : { kind: 'error', message },
      });
    } finally {
      if (rt.controller === controller) rt.controller = null;
    }
  }

  // ── 事件流 ─────────────────────────────────────────────────────────────

  _emitEvent(session, type, data) {
    session.seq = (Number(session.seq) || 0) + 1;
    const event = { seq: session.seq, time: Date.now(), type, data };
    this._emit('session/event', { sessionId: session.sessionId, event });
    return event;
  }

  _emit(type, fields = {}) {
    const envelope = { rpcId: `local-event-${++this._rpcSeq}`, payload: { type, ...fields } };
    if (this._subscribers.size === 0) {
      this._backlog.push(envelope);
      if (this._backlog.length > BACKLOG_LIMIT) this._backlog.shift();
      return;
    }
    for (const sub of this._subscribers) sub.push(envelope);
  }

  async *_mux(signal) {
    const sub = {
      items: [],
      wake: null,
      closed: false,
      push(env) {
        sub.items.push(env);
        const wake = sub.wake;
        sub.wake = null;
        if (wake) wake();
      },
    };
    this._subscribers.add(sub);
    for (const env of this._backlog.splice(0)) sub.items.push(env);
    const onAbort = () => {
      sub.closed = true;
      const wake = sub.wake;
      sub.wake = null;
      if (wake) wake();
    };
    if (signal) {
      if (signal.aborted) sub.closed = true;
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      for (;;) {
        while (sub.items.length) yield sub.items.shift();
        if (sub.closed || this._closed) return;
        await new Promise((resolve) => { sub.wake = resolve; });
        if (this._closed) return;
      }
    } finally {
      this._subscribers.delete(sub);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  }

  mcpStatus() {
    return this.mcp.status();
  }

  async close() {
    this._closed = true;
    for (const [sessionId, rt] of this._runtime) {
      try { rt.controller?.abort(new Error('关闭本地 agent')); } catch { /* 忽略 */ }
      rt.queue.length = 0;
      rt.running = false;
      this._runtime.delete(sessionId);
    }
    for (const sub of this._subscribers) {
      sub.closed = true;
      const wake = sub.wake;
      sub.wake = null;
      if (wake) wake();
    }
    try { await this.mcp.close(); } catch { /* 关闭失败不阻塞 */ }
  }
}
