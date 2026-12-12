/**
 * handlePersona 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 依赖由内核注入：json, readBody, readTextFile, safeBackupName, mtimeIso, resolvePersonaFile, backupFile, listBackups, BACKUP_DIR, activePersonaLayers, readCurrentCharacter, touchCharacter, scanText, writeTextAtomic, fs, path
 */
export function createPersonaService(deps) {
  const { json, readBody, readTextFile, safeBackupName, mtimeIso, resolvePersonaFile, backupFile, listBackups, BACKUP_DIR, activePersonaLayers, readCurrentCharacter, touchCharacter, scanText, writeTextAtomic, fs, path } = deps;
  const missing = ["json","readBody","readTextFile","safeBackupName","mtimeIso","resolvePersonaFile","backupFile","listBackups","BACKUP_DIR","activePersonaLayers","readCurrentCharacter","touchCharacter","scanText","writeTextAtomic","fs","path"].filter((k) => deps[k] === undefined || deps[k] === null);
  if (missing.length) throw new Error('handlePersona 缺少依赖：' + missing.join(', '));

async function handlePersona(req, res) {
  const layerPaths = () => {
    const layers = activePersonaLayers();
    return layers ? {
      core: resolvePersonaFile(),
      daily: layers.daily,
      scenes: layers.scenes,
      scenesDir: layers.scenesDir,
    } : { core: resolvePersonaFile(), daily: '', scenes: {}, scenesDir: '' };
  };
  const sceneLabels = { 'qq-group': 'QQ 群聊', 'qq-private': 'QQ 私聊', bili: 'B站', pet: '桌宠' };
  if (req.method === 'GET') {
    const paths = layerPaths();
    const core = readTextFile(paths.core);
    const daily = paths.daily ? readTextFile(paths.daily) : '';
    const scenes = {};
    for (const [id, file] of Object.entries(paths.scenes || {})) {
      scenes[id] = { path: file, text: readTextFile(file), chars: readTextFile(file).length };
    }
    const backups = listBackups(120).filter((item) => /^persona(?:-|$)/.test(item.name));
    json(res, 200, {
      ok: true,
      path: paths.core,
      text: core,
      chars: core.length,
      mtime: mtimeIso(paths.core),
      layers: {
        core: { path: paths.core, text: core, chars: core.length },
        daily: { path: paths.daily, text: daily, chars: daily.length },
        scenes,
      },
      sceneLabels,
      backups,
      note: '人格卡分层：persona.md 是核心；persona.daily.md 是日常；persona.scenes/* 是场景。所有层都手动编辑，不会自动改写。',
    });
    return;
  }
  const body = JSON.parse(await readBody(req) || '{}');
  if (body.action === 'restore') {
    const name = safeBackupName(body.name);
    if (!name) { json(res, 400, { ok: false, error: '备份名非法' }); return; }
    const source = path.join(BACKUP_DIR, name);
    if (!fs.existsSync(source)) { json(res, 404, { ok: false, code: 'PERSONA_BACKUP_MISSING', error: '备份不存在', hint: '刷新备份列表后重试' }); return; }
    const paths = layerPaths();
    let target = paths.core;
    let label = 'persona';
    if (name.startsWith('persona-daily-')) { target = paths.daily; label = 'persona-daily'; }
    else if (name.startsWith('persona-scene-')) {
      const scene = Object.keys(sceneLabels).find((id) => name.startsWith(`persona-scene-${id}-`));
      if (!scene) { json(res, 400, { ok: false, code: 'PERSONA_SCENE_UNKNOWN', error: '备份对应的场景未知', hint: '检查备份文件名' }); return; }
      target = paths.scenes?.[scene] || '';
      label = `persona-scene-${scene}`;
    }
    if (!target) { json(res, 400, { ok: false, code: 'PERSONA_LAYER_UNAVAILABLE', error: '这个层在当前角色里没有路径（可能未启用角色系统）', hint: '先创建/加载角色' }); return; }
    backupFile(target, label);
    fs.copyFileSync(source, target);
    const cur = readCurrentCharacter();
    if (cur) touchCharacter(cur.id);
    json(res, 200, { ok: true, restored: name, target, text: readTextFile(target), layers: layerPaths() });
    return;
  }
  const layer = String(body.layer || 'core');
  const scene = String(body.scene || '');
  const paths = layerPaths();
  let target = paths.core;
  let label = 'persona';
  if (layer === 'daily') {
    target = paths.daily;
    label = 'persona-daily';
  } else if (layer === 'scene') {
    if (!sceneLabels[scene]) { json(res, 400, { ok: false, code: 'PERSONA_SCENE_UNKNOWN', error: `未知场景：${scene}`, hint: '只支持 qq-group / qq-private / bili / pet' }); return; }
    target = paths.scenes?.[scene] || '';
    label = `persona-scene-${scene}`;
  }
  if (!target) {
    json(res, 400, { ok: false, code: 'PERSONA_LAYER_UNAVAILABLE', error: '这个层在当前角色里没有路径（可能未启用角色系统）', hint: '先创建/加载角色' });
    return;
  }
  const text = String(body.text ?? '');
  if (layer === 'core' && text.length < 50) { json(res, 400, { ok: false, code: 'PERSONA_CORE_TOO_SHORT', error: '人格核心太短（至少 50 字）', hint: '核心卡是每次注入的底座，不能留空' }); return; }
  if (text.length > 64 * 1024) { json(res, 400, { ok: false, code: 'PERSONA_TOO_LARGE', error: '人格内容超过 64KB', hint: '拆成核心/场景/日常层，或精简内容' }); return; }
  const scan = scanText(text);
  const severe = scan.secrets.length > 0 || scan.pii.some((hit) => hit.severe);
  if (severe) {
    json(res, 400, {
      ok: false,
      code: 'PERSONA_SENSITIVE',
      error: '人格内容里命中密钥/密码/身份证/住址规则，拒绝保存',
      hint: '删掉这些内容后再保存；人格卡不应包含凭据',
      labels: [...new Set([...scan.secrets, ...scan.pii.filter((h) => h.severe)].map((h) => h.label))],
    });
    return;
  }
  const backup = backupFile(target, label);
      writeTextAtomic(target, text.endsWith('\n') ? text : `${text}\n`);
  const cur = readCurrentCharacter();
  if (cur) touchCharacter(cur.id);
  json(res, 200, { ok: true, layer, scene: layer === 'scene' ? scene : '', chars: text.length, backup, path: target, layers: layerPaths() });
}

  return { handlePersona };
}
