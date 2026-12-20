import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { API, getJson, postJson } from './api.js';
import { GRID_MIN, GRID_MAX, INSET_MIN, INSET_MAX, insetPixels, insetRect } from './layout-grid.js';
import {
  applyAppearance, appearanceIssue, DEFAULT_APPEARANCE, MODES, MOTION_MAX, MOTION_MIN,
  motionProfile, previewThemeTransition, readAppearance, readAppearanceCache, resolveMode,
  themeTokens, writeAppearanceCache,
} from './appearance.js';

const STATE_URL = `${API}/desktop/ui-state`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function useAppearancePrefs(presets) {
  const [cache] = useState(readAppearanceCache);
  const [draft, setDraft] = useState(cache.value);
  const [applied, setApplied] = useState(cache.value);
  const [pending, setPending] = useState(cache.pending);
  const [cacheIssue, setCacheIssue] = useState(cache.issue);
  const [serverIssue, setServerIssue] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [media] = useState(() => globalThis.matchMedia?.('(prefers-color-scheme: dark)'));
  const [prefersDark, setPrefersDark] = useState(() => Boolean(media?.matches));
  const dirty = !same(draft, applied);
  const mode = resolveMode(draft.mode, prefersDark);
  const selectedPreset = presets.find((p) => p.id === draft.preset);
  const preset = selectedPreset || presets[0];

  useEffect(() => {
    setPrefersDark(Boolean(media?.matches));
    const change = (event) => setPrefersDark(event.matches);
    media?.addEventListener('change', change);
    return () => media?.removeEventListener('change', change);
  }, [media]);

  useLayoutEffect(() => {
    applyAppearance(document.documentElement, mode, preset, draft);
  }, [mode, preset, draft.themeColor, draft.accentColor, draft.motion]);

  const mirror = useCallback((value, unsynced) => {
    try {
      writeAppearanceCache(value, unsynced);
      setCacheIssue(null);
      return true;
    } catch (issue) {
      setCacheIssue(appearanceIssue('appearance.cache-write', `保存本机个性化缓存失败：${issue.message}`,
        '请检查存储权限并重试；宿主保存成功时不影响跨启动读取。'));
      return false;
    }
  }, []);

  const load = useCallback(async (signal, preserveDraft) => {
    setLoading(true);
    try {
      const response = await getJson(STATE_URL, { signal });
      if (signal?.aborted) return;
      if (response.ok !== true || !Object.hasOwn(response, 'state')) {
        throw appearanceIssue('appearance.host-response', '桌面宿主没有返回有效的 UI 状态', '重新读取；如果仍失败，请检查宿主版本。');
      }
      if (Object.hasOwn(response.state ?? {}, 'appearance')) {
        let value;
        try { value = readAppearance(response.state.appearance); }
        catch (issue) {
          throw appearanceIssue('appearance.host-shape', `宿主个性化数据无效：${issue.message}`,
            '布局不受影响。确认当前预览后点击「保存个性化」，仅重写个性化字段。');
        }
        if (!preserveDraft) {
          setApplied(value);
          setDraft(value);
          mirror(value, false);
        }
      }
      setServerIssue(null);
    } catch (issue) {
      if (!signal?.aborted) setServerIssue(issue);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [mirror]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal, cache.pending);
    return () => controller.abort();
  }, [cache.pending, load]);

  const writing = useRef(false);
  const save = async () => {
    if (writing.current || loading) return;
    writing.current = true;
    setSaving(true);
    setFeedback('');
    const value = draft; // All draft entry points validate or use the frozen defaults.
    const localSaved = mirror(value, true);
    try {
      const response = await postJson(STATE_URL, { appearance: value, appearanceSavedAt: new Date().toISOString() });
      if (response?.ok !== true) throw appearanceIssue('appearance.host-save', '桌面宿主未确认保存', '请重试保存；旧布局不会被修改。');
      setApplied(value);
      setDraft(value);
      setPending(false);
      mirror(value, false);
      setServerIssue(null);
      setFeedback('个性化已保存到桌面宿主，重启后仍会应用。');
    } catch (issue) {
      if (localSaved) { setApplied(value); setPending(true); }
      setServerIssue(issue);
      setFeedback(localSaved ? '已保存到本机缓存，尚未同步到桌面宿主。请重试，以免重启换端口后丢失。' : '未能保存，当前设置仅在此窗口预览。');
    } finally {
      setSaving(false);
      writing.current = false;
    }
  };

  const update = (patch) => {
    setDraft((current) => readAppearance({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) }));
    setFeedback('');
  };

  return {
    draft, update, preset, selectedPreset, mode, dirty, pending, loading, saving, feedback, cacheIssue, serverIssue,
    retry: () => load(undefined, dirty || pending), save,
    reset() { setDraft(DEFAULT_APPEARANCE); setFeedback('已预览默认值；保存后下次仍会应用，不会重置分区布局。'); },
    discard() { setDraft(applied); setFeedback('已撤回未保存的预览。'); },
  };
}

function SurfacePreview({ preset, mode, colors = null, compact = false }) {
  return <div className={`sc-look-preview${compact ? ' is-compact' : ''}`} data-sc-mode={mode} data-sc-style={preset.base} style={themeTokens(preset, mode, colors)} aria-hidden="true">
    <div className="sc-look-window">
      <div className="sc-look-window-head"><i /><b>SurfCore-X</b><span>主页面　 QQ 桥接</span></div>
      <div className="sc-look-window-body">
        <div className="sc-look-tile"><i /><b>仪表盘</b><span /><span /></div>
        <div className="sc-look-tile"><i /><b>服务状态</b><span /><em>就绪</em></div>
      </div>
    </div>
  </div>;
}

function RangeField({ label, min, max, value, unit, onChange, disabled }) {
  const id = React.useId();
  const [editing, setEditing] = useState(null);
  const number = editing !== null && /^\d+$/.test(editing) ? Number(editing) : NaN;
  const invalid = editing !== null && (!Number.isInteger(number) || number < min || number > max);
  return <div className="sc-prefs-range">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="range" min={min} max={max} value={value} onChange={(e) => {
      setEditing(null);
      onChange(e.currentTarget.valueAsNumber);
    }} disabled={disabled} />
    <input className="sc-input" type="text" inputMode="numeric" aria-label={`${label}（${unit}）`} aria-invalid={invalid || undefined}
      aria-describedby={`${id}-bounds`} value={editing ?? String(value)} maxLength={4} onChange={(e) => {
        const raw = e.currentTarget.value;
        setEditing(raw);
        const next = /^\d+$/.test(raw) ? Number(raw) : NaN;
        if (Number.isInteger(next) && next >= min && next <= max) onChange(next);
      }} onBlur={() => setEditing(null)} disabled={disabled} />
    <span>{unit}</span>
    <span id={`${id}-bounds`} className="sc-prefs-range-hint" hidden={!invalid}>请输入 {min}–{max} {unit} 的整数。</span>
  </div>;
}

function GridPreview({ grid, percent, section }) {
  // Schematic: use exactly the same geometry but scale pixels into a static example canvas.
  const outer = { x: 0, y: 0, w: 360, h: 220 };
  const r = insetRect(outer, grid, percent);
  return <div className="sc-prefs-grid-demo" style={{ '--sc-grid-step': `${Math.max(4, grid / 4)}px`, '--sc-demo-x': `${r.x / outer.w * 50}%`, '--sc-demo-y': `${r.y / outer.h * 100}%` }}>
    <div className="sc-prefs-grid-cells" aria-hidden="true"><div /><div /></div>
    <p>{section ? '当前分区' : '全局默认'}每侧目标 <strong>{Number(insetPixels(grid, percent).toFixed(2))} px</strong> · 示意图，卡片太小会自动限制缩进</p>
  </div>;
}

function Issue({ title, issue, children }) {
  if (!issue) return null;
  return <div className="sc-error-panel" role="alert">
    <div className="sc-error-panel-title">{title}</div>
    {issue.code ? <div className="sc-error-code">{issue.code}</div> : null}
    <div className="sc-error-msg">{issue.detail ?? issue.error ?? issue.message}</div>
    {issue.hint ? <div className="sc-error-hint">{issue.hint}</div> : null}
    {children}
  </div>;
}

export function Personalization({ prefs, presets, issues = [], sections = [], sectionId = '', onSectionChange, sourceIssue, retrySource }) {
  const { draft, mode, preset, dirty, pending, loading, saving, selectedPreset, update } = prefs;
  const locked = loading || saving;
  const styleColors = { themeColor: draft.themeColor ?? null, accentColor: draft.accentColor ?? null };
  const fallbackThemeColor = preset?.tokens?.[mode === 'dark' ? 'accentDark' : 'accentLight'] || (mode === 'dark' ? '#83b7ff' : '#225cb1');
  const fallbackAccentColor = preset?.tokens?.tint || fallbackThemeColor;
  const themeColorValue = draft.themeColor || fallbackThemeColor;
  const accentColorValue = draft.accentColor || fallbackAccentColor;
  const options = new Map(sections.map((d) => [d.id, d.optionLabel || d.title]));
  for (const id of Object.keys(draft.sectionInsets)) if (!options.has(id)) options.set(id, `${id}（暂未加载）`);
  const currentId = options.has(sectionId) ? sectionId : '';
  const hasOverride = Boolean(currentId) && Object.hasOwn(draft.sectionInsets, currentId);
  const override = hasOverride ? draft.sectionInsets[currentId] : draft.insetPercent;
  const setOverride = (value) => update((previous) => {
    const next = { ...previous.sectionInsets };
    if (value === null) delete next[currentId];
    else next[currentId] = value;
    return { sectionInsets: next };
  });
  const setGrid = (gridSize) => update({ gridSize });
  const setInset = (insetPercent) => update({ insetPercent });
  const motionInfo = motionProfile(draft.motion);

  return <div className="sc-prefs" data-personalization-page="1">
    <header className="sc-prefs-hero">
      <div><p className="sc-prefs-eyebrow">工作空间 / 外观与布局</p><h1>个性化</h1><p>切换色彩、材质与分区间距。更改会即时预览，保存后下次启动仍会应用。</p></div>
      <SurfacePreview preset={preset} mode={mode} colors={styleColors} />
    </header>
    <Issue title="桌面宿主个性化状态异常" issue={prefs.serverIssue}>
      <button type="button" className="sc-btn" onClick={prefs.retry} disabled={locked}>重新读取</button>
    </Issue>
    <Issue title="本机缓存异常" issue={prefs.cacheIssue} />
    <Issue title="分区或模块风格读取失败" issue={sourceIssue}>
      <button type="button" className="sc-btn" onClick={retrySource}>重新读取分区</button>
    </Issue>
    {issues.length || !selectedPreset ? <div className="sc-warn-line" role="status">
      {!selectedPreset ? <p>风格「{draft.preset}」暂不可用，现预览默认简约风格。重新启用模块或另选风格后保存。</p> : null}
      {issues.length ? <><strong>部分模块风格未加载</strong><ul>{issues.map((issue, i) => <li key={`${i}:${issue}`}>{issue}</li>)}</ul><p>请检查模块的 appearance 声明，再刷新分区。</p></> : null}
    </div> : null}
    <section className="sc-prefs-panel" aria-labelledby="sc-prefs-appearance">
      <div className="sc-prefs-section-head"><h2 id="sc-prefs-appearance">界面外观</h2><span>应用于主页面、QQ 桥接、设置和弹层</span></div>
      <fieldset disabled={locked} className="sc-prefs-fieldset">
        <legend>颜色模式</legend>
        <div className="sc-prefs-modes">
          {MODES.map(({ value, label }) => <label key={value}><input type="radio" name="sc-mode" checked={draft.mode === value} onChange={() => update({ mode: value })} />{label}</label>)}
          {draft.mode === 'system' ? <span>当前系统：{mode === 'dark' ? '暗色' : '亮色'}</span> : null}
        </div>
      </fieldset>
      <fieldset disabled={locked} className="sc-prefs-fieldset">
        <legend>主题配色</legend>
        <div className="sc-prefs-colors">
          <div className="sc-prefs-color-row">
            <div className="sc-prefs-color-label"><strong>主题色</strong><span>按钮、链接、选中状态等主要交互色</span></div>
            <div className="sc-prefs-color-control">
              <input type="color" aria-label="主题色" value={themeColorValue} onChange={(e) => update({ themeColor: e.currentTarget.value.toLowerCase() })} />
              <code>{themeColorValue}</code>
              <button type="button" className="sc-btn" onClick={() => update({ themeColor: null })} disabled={locked || !draft.themeColor}>{draft.themeColor ? '跟随风格' : '继承风格'}</button>
            </div>
          </div>
          <div className="sc-prefs-color-row">
            <div className="sc-prefs-color-label"><strong>增强色</strong><span>光晕、材质、边框与强调效果</span></div>
            <div className="sc-prefs-color-control">
              <input type="color" aria-label="增强色" value={accentColorValue} onChange={(e) => update({ accentColor: e.currentTarget.value.toLowerCase() })} />
              <code>{accentColorValue}</code>
              <button type="button" className="sc-btn" onClick={() => update({ accentColor: null })} disabled={locked || !draft.accentColor}>{draft.accentColor ? '跟随风格' : '继承风格'}</button>
            </div>
          </div>
        </div>
        <p className="sc-prefs-color-tip">点击色块打开色盘自定义主题色和增强色；切换模式、材质或颜色，或点击下方「预览主题过渡」时会播放主题过渡光效，「跟随风格」可恢复当前风格自带配色。</p>
      </fieldset>
      <fieldset disabled={locked} className="sc-prefs-fieldset" data-motion-field="1">
        <legend>动画效果</legend>
        <RangeField label="动画程度" min={MOTION_MIN} max={MOTION_MAX} value={draft.motion} unit="%" onChange={(motion) => update({ motion })} disabled={locked} />
        <div className="sc-prefs-motion">
          <div className="sc-prefs-motion-meta">
            <span className="sc-prefs-motion-level" data-motion-level={motionInfo.id}>{motionInfo.label}</span>
            <span className="sc-prefs-motion-note">{draft.motion === 0 ? '已关闭动画与主题过渡；颜色和状态仍即时生效。' : '数值越高，入场、悬停与主题切换动效越强；当前按「关闭 / 低 / 中 / 高 / 极高」分段标注。系统开启「减少动态效果」时始终停用动画。'}</span>
          </div>
          <button type="button" className="sc-btn" onClick={() => previewThemeTransition(document.documentElement, mode, preset, draft)} disabled={locked || draft.motion === 0}>预览主题过渡</button>
        </div>
      </fieldset>
      <fieldset disabled={locked} className="sc-prefs-fieldset">
        <legend>界面材质</legend>
        <div className="sc-prefs-presets">
          {presets.map((entry) => <label className="sc-prefs-preset" key={entry.id}>
            <SurfacePreview preset={entry} mode={mode} colors={styleColors} compact />
            <span className="sc-prefs-preset-name"><input type="radio" name="sc-preset" checked={draft.preset === entry.id} onChange={() => update({ preset: entry.id })} />{entry.label}</span>
            <span className="sc-prefs-preset-description">{entry.description}{entry.moduleId ? ` · ${entry.moduleId}` : ''}</span>
          </label>)}
        </div>
      </fieldset>
    </section>
    <section className="sc-prefs-panel" aria-labelledby="sc-prefs-layout">
      <div className="sc-prefs-section-head"><h2 id="sc-prefs-layout">主页面布局</h2><span>网格大小改变吸附步长，不会改写已保存的坐标</span></div>
      <div className="sc-prefs-layout">
        <div className="sc-prefs-layout-controls">
          <RangeField label="网格大小" min={GRID_MIN} max={GRID_MAX} value={draft.gridSize} unit="px" onChange={setGrid} disabled={locked} />
          <RangeField label="全局缩进" min={INSET_MIN} max={INSET_MAX} value={draft.insetPercent} unit="%" onChange={setInset} disabled={locked} />
          <label className="sc-prefs-section-picker">单个分区
            <select className="sc-select" value={currentId} onChange={(e) => onSectionChange?.(e.currentTarget.value)} disabled={locked}>
              <option value="">选择分区…</option>
              {[...options].map(([id, label]) => <option value={id} key={id}>{label}</option>)}
            </select>
          </label>
          {currentId ? <>
            <RangeField key={currentId} label="此分区缩进" min={INSET_MIN} max={INSET_MAX} value={override} unit="%" onChange={setOverride} disabled={locked} />
            <div className="sc-prefs-override"><span>{hasOverride ? '此分区使用自定义缩进' : '此分区继承全局缩进'}</span><button type="button" className="sc-btn" onClick={() => setOverride(null)} disabled={locked || !hasOverride}>恢复继承</button></div>
          </> : null}
        </div>
        <GridPreview grid={draft.gridSize} percent={override} section={currentId} />
      </div>
    </section>
    <footer className="sc-prefs-footer">
      <div role="status" aria-live="polite">{saving ? '正在保存…' : loading ? '正在读取已保存的个性化…' : prefs.feedback || (dirty ? '正在预览未保存的个性化' : pending ? '本机缓存尚未同步到桌面宿主' : '没有待保存的修改')}</div>
      <div>
        <button type="button" className="sc-btn" onClick={prefs.reset} disabled={locked}>恢复默认预览</button>
        <button type="button" className="sc-btn" onClick={prefs.discard} disabled={locked || !dirty}>取消更改</button>
        <button type="button" className="sc-btn primary" onClick={prefs.save} disabled={locked || !(dirty || pending || prefs.serverIssue || prefs.cacheIssue)}>{pending ? '重试保存' : '保存个性化'}</button>
      </div>
    </footer>
  </div>;
}
