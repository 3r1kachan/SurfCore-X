import { $ as GATEWAY_SECRET_HEADER, $t as LOG_DIR, A as removeScannedPackage, At as acceptsScope, B as isExactVersion, Bt as configPaths_exports, C as parsePluginDependencies, Ct as DEPRECATED_KEYS, D as sdkIncompatibility, Dt as PluginStore, E as scanPluginRoots, Et as upgradeConfig, F as isGitHubMirror, Ft as deepMerge, G as lockInstance, H as matches, Ht as instance_exports, I as IntegrityError, It as mergeNewProperties, J as installHostLifecycle, Jt as getPluginDirs, L as Registries, Lt as JsonFile, M as require_semver, Mt as normalizePlatform, N as DEFAULT_GITHUB_MIRRORS, Nt as normalizePlatformId, O as sdkRangeOf, Ot as newEntryId, P as githubAssetUrl, Pt as platform_exports, Q as GATEWAY_SECRET_ENV, Qt as DATA_DIR, R as Registry, Rt as require_dist, S as normalizeService, St as ADAPTER_KEYS, T as resolveMain, Tt as templateSection, U as parseSpec, V as isPackageName, Vt as currentInstance, W as pickVersion, Xt as isDockerEnvironment, Yt as isDevMode, Zt as isPluginHmr, _ as SDK_PACKAGE, _t as RENAMED_PACKAGES, an as __exportAll, at as version$10, b as manifest_exports, bt as withCurrentNames, ct as HtmlEscapedCallbackPhase, d as marketSettings, dt as migrateExtractedPlugins, f as registriesOf, ft as migrateNTQQMessaging, g as PLUGIN_CATEGORIES, gt as renameNativeQQSettings, h as readTarStream, ht as migrateWebuiToken, in as __commonJSMin, it as protocol_exports, j as scannedPackagePath, jt as normalizeScope, k as cleanupRemovedPackages, kt as normalizeUi, lt as resolveCallback, m as extractPackage, mt as migrateToInstances, n as proxySettings, nn as globalVars_exports, nt as isManaged, o as coreUpdate_exports, on as __require, ot as version_exports, p as Catalog, pt as migrateRenamedPackages, qt as environment_exports, r as proxyUrlProblem, rn as writableTmpDir, rt as isManagerMessage, sn as __toESM, st as Hono, t as ProxySchema, tn as TEMP_DIR, u as MarketSchema, ut as liftBuiltinSettings, v as isImagePath, vt as currentPackageName, w as readPluginPackage, wt as templateConfig, x as matchesPluginVersion, xt as ADAPTER_ENTRIES, y as isInside, yt as renamed_exports, z as RegistryError, zt as configPaths } from "./chunks/settings-C4LRYeod.js";
import { m as compareVersions } from "./chunks/restart-Eq1NDyo6.js";
import { t as __vitePreload } from "./chunks/preload-helper-DxWiKyOd.js";
import * as nodeModule from "node:module";
import { createRequire } from "node:module";
import fs, { appendFile, appendFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, realpathSync, stat, statSync, watch } from "node:fs";
import path, { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFile } from "node:child_process";
import os, { hostname, tmpdir } from "node:os";
import crypto, { createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { Binary, Time, camelize, clone, deduplicate, deepEqual, defineProperty, difference, filterKeys, isNullable, makeArray, mapValues, noop, omit, pick, remove } from "cosmokit";
import fsPromise, { cp, lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rename, rm, stat as stat$1, unlink, writeFile } from "node:fs/promises";
import { inspect, isDeepStrictEqual, promisify } from "node:util";
import { crc32, createGunzip, gunzip } from "node:zlib";
import net from "node:net";
import Schema from "schemastery";
import { STATUS_CODES, createServer } from "node:http";
import { ProxyAgent } from "undici";
import { pipeline } from "node:stream/promises";
import { setTimeout as setTimeout$1 } from "node:timers/promises";
import { Readable } from "node:stream";
import { Context, FiberState, Inject, Logger, Service, defaultFormatters, resolveConfig, symbols } from "cordis";
import h from "@satorijs/element";
import * as Universal from "@satorijs/protocol";
import { Channel, Methods, Status } from "@satorijs/protocol";
import path$1 from "path";
import { networkInterfaces as networkInterfaces$1 } from "os";
import { versions } from "node:process";
import { Http2ServerRequest, constants as constants$1 } from "node:http2";
import { WebSocket, WebSocketServer } from "ws";
import { constants as constants$2 } from "node:buffer";
//#region src/common/schema/model.ts
var ANY = {
	type: "any",
	meta: {}
};
/** Resolves schemastery's toJSON() output, `{ uid, refs }`, into linked nodes. */
function hydrate(json) {
	const refs = json.refs;
	const cache = /* @__PURE__ */ new Map();
	const resolve = (ref) => {
		if (typeof ref !== "number") return build(ref);
		const hit = cache.get(ref);
		if (hit) return hit;
		const wire = refs[ref];
		if (!wire) return ANY;
		if (wire.type === "lazy" && wire.inner !== void 0) {
			const target = resolve(wire.inner);
			cache.set(ref, target);
			return target;
		}
		const node = {
			type: wire.type,
			meta: wire.meta ?? {}
		};
		cache.set(ref, node);
		fill(node, wire);
		return node;
	};
	const build = (wire) => {
		const node = {
			type: wire.type,
			meta: wire.meta ?? {}
		};
		fill(node, wire);
		return node;
	};
	const fill = (node, wire) => {
		if ("value" in wire) node.value = wire.value;
		if (wire.inner !== void 0) node.inner = resolve(wire.inner);
		if (wire.sKey !== void 0) node.sKey = resolve(wire.sKey);
		if (wire.list) node.list = wire.list.map(resolve);
		if (wire.dict) node.dict = Object.fromEntries(Object.entries(wire.dict).map(([key, ref]) => [key, resolve(ref)]));
		if (wire.bits) node.bits = wire.bits;
	};
	return resolve(json.uid);
}
/** schemastery stores a plain description under '' and i18n() ones under their locale. */
function localize(text) {
	if (!text || typeof text === "string") return text || void 0;
	return text["zh-CN"] ?? text.zh ?? text[""] ?? Object.values(text)[0];
}
/** `is` / `function` values (Date, RegExp instances...) have no JSON form to edit. */
function editable(node) {
	return ![
		"is",
		"function",
		"never"
	].includes(node.type);
}
function classifyUnion(node) {
	const members = (node.list ?? []).filter(editable);
	if (members.length === 1) return {
		kind: "single",
		inner: members[0]
	};
	if (members.length && members.every((member) => member.type === "const")) return {
		kind: "select",
		options: members.map((member) => ({
			value: member.value,
			label: localize(member.meta.description) ?? String(member.value)
		}))
	};
	const empty = members.filter((member) => member.type === "const" && member.value == null);
	if (empty.length && members.length - empty.length === 1) return {
		kind: "optional",
		inner: members.find((member) => !empty.includes(member))
	};
	if (members.length === 2) {
		const off = members.find((member) => member.type === "const" && member.value === false);
		if (off) return {
			kind: "toggle",
			on: members.find((member) => member !== off)
		};
	}
	if (members.length > 1 && members.every((member) => member.type === "object" && member.dict)) {
		const key = Object.keys(members[0].dict).find((key) => members.every((member) => member.dict[key]?.type === "const"));
		if (key) {
			const values = members.map((member) => member.dict[key].value);
			if (new Set(values).size === values.length) return {
				kind: "tagged",
				key,
				branches: members.map((member, index) => ({
					value: values[index],
					label: localize(member.meta.description) ?? localize(member.dict[key].meta.description) ?? String(values[index]),
					node: member
				}))
			};
		}
	}
	return { kind: "json" };
}
/** An intersection of objects edits as one object; undefined when the members are not all objects. */
function mergeIntersect(node) {
	const members = (node.list ?? []).map((member) => member.type === "intersect" ? mergeIntersect(member) : member);
	if (!members.every((member) => member?.type === "object" && member.dict)) return;
	return {
		type: "object",
		meta: node.meta,
		dict: Object.assign({}, ...members.map((member) => member.dict))
	};
}
//#endregion
//#region src/common/schema/diff.ts
function isPlainObject(value) {
	return !!value && typeof value === "object" && !Array.isArray(value);
}
function isEqual(a, b) {
	if (Object.is(a, b)) return true;
	if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, index) => isEqual(item, b[index]));
	if (isPlainObject(a) && isPlainObject(b)) return [.../* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => isEqual(a[key], b[key]));
	return false;
}
/**
* Only an `object` node (or an intersection of objects) recurses per key. `dict` / `array` / `union` /
* scalars are replaced whole: recursing a dict would drop entries that happen to equal a default. A null
* node (no schema, the JSON editor) recurses any plain object.
*/
function recurses(node, value, defaults) {
	if (!isPlainObject(value) || !isPlainObject(defaults)) return false;
	if (node === null) return true;
	if (node.type === "object") return true;
	if (node.type === "intersect") return !!mergeIntersect(node);
	return false;
}
function childOf(node, key) {
	if (!node) return null;
	if (node.type === "object") return node.dict?.[key] ?? null;
	if (node.type === "intersect") return mergeIntersect(node)?.dict?.[key] ?? null;
	return null;
}
function withDefaults(node, value, defaults) {
	if (value === void 0 || value === null) return structuredClone(defaults);
	if (recurses(node, value, defaults)) {
		const result = { ...value };
		for (const [key, fallback] of Object.entries(defaults)) result[key] = withDefaults(childOf(node, key), value[key], fallback);
		return result;
	}
	return value;
}
/** Undefined when nothing differs. Storing only changes lets a default moved by a plugin update reach the user. */
function stripDefaults(node, value, defaults) {
	if (isEqual(value, defaults)) return void 0;
	if (recurses(node, value, defaults)) {
		const result = {};
		for (const [key, item] of Object.entries(value)) {
			const kept = stripDefaults(childOf(node, key), item, defaults[key]);
			if (kept !== void 0) result[key] = kept;
		}
		return Object.keys(result).length ? result : void 0;
	}
	return value;
}
//#endregion
//#region src/common/schema/patch.ts
var import_dist = /* @__PURE__ */ __toESM(require_dist(), 1);
var FORBIDDEN_KEYS = /* @__PURE__ */ new Set([
	"__proto__",
	"constructor",
	"prototype"
]);
/** `name[key=value]`: the first item of the list `name` whose `key` is `value` (added when there is none) */
var SELECTOR = /^([^[\]=]+)\[([^[\]=]+)=([^[\]]*)\]$/;
var ConfigPatchError = class extends Error {};
function parseJsonLike(raw, context) {
	try {
		return JSON.parse(raw);
	} catch {
		try {
			return import_dist.default.parse(raw);
		} catch (error) {
			throw new ConfigPatchError(`${context} 不是有效的 JSON：${error instanceof Error ? error.message : String(error)}`);
		}
	}
}
function assertSafeObject(value, context) {
	if (Array.isArray(value)) {
		for (const item of value) assertSafeObject(item, context);
		return;
	}
	if (!isPlainObject(value)) return;
	for (const key of Object.keys(value)) {
		if (FORBIDDEN_KEYS.has(key)) throw new ConfigPatchError(`${context} 包含非法键名「${key}」`);
		assertSafeObject(value[key], context);
	}
}
function unwrap(node) {
	let current = node;
	const seen = /* @__PURE__ */ new Set();
	while (current && !seen.has(current)) {
		seen.add(current);
		if (current.type === "transform" && current.inner) {
			current = current.inner;
			continue;
		}
		if (current.type === "union") {
			const view = classifyUnion(current);
			if (view.kind === "single" || view.kind === "optional") {
				current = view.inner;
				continue;
			}
		}
		break;
	}
	return current;
}
function objectDictOf(node, current) {
	const resolved = unwrap(node);
	if (!resolved) return void 0;
	if (resolved.type === "object") return resolved.dict;
	if (resolved.type === "intersect") return mergeIntersect(resolved)?.dict;
	if (resolved.type === "union") {
		const view = classifyUnion(resolved);
		if (view.kind === "toggle") return objectDictOf(view.on, current);
		if (view.kind === "tagged") {
			const tagNode = {
				type: "union",
				meta: {},
				list: view.branches.map((branch) => ({
					type: "const",
					value: branch.value,
					meta: { description: branch.label }
				}))
			};
			if (isPlainObject(current) && view.key in current) {
				const match = view.branches.find((branch) => Object.is(branch.value, current[view.key]));
				if (match) {
					const matchedDict = objectDictOf(match.node, current);
					if (matchedDict) return {
						...matchedDict,
						[view.key]: tagNode
					};
				}
			}
			const combined = {};
			for (const branch of view.branches) Object.assign(combined, objectDictOf(branch.node) ?? {});
			if (Object.keys(combined).length) {
				combined[view.key] = tagNode;
				return combined;
			}
			return;
		}
	}
}
function isMergeableObjectNode(node, value) {
	const resolved = unwrap(node);
	if (!resolved) return true;
	if (resolved.type === "dict") return true;
	return objectDictOf(resolved, value) !== void 0;
}
function formatAvailableFields(dict) {
	const entries = Object.entries(dict);
	const visible = entries.filter(([, child]) => !child.meta.hidden);
	const list = visible.length ? visible : entries;
	return list.slice(0, 12).map(([key, child]) => {
		const desc = localize(child.meta.description)?.split(/[。；;\n]/, 1)[0]?.trim();
		return desc ? `${key}（${desc.length > 24 ? `${desc.slice(0, 24)}…` : desc}）` : key;
	}).join("、") + (list.length > 12 ? ` 等 ${list.length} 项` : "");
}
function unknownFieldError(label, pathText, dict) {
	const prefix = label ? `${label} ` : "";
	const available = formatAvailableFields(dict);
	return new ConfigPatchError(`${prefix}没有配置项「${pathText}」${available ? `，可用字段：${available}` : ""}`);
}
function parseBool(raw) {
	const lowered = raw.trim().toLowerCase();
	if ([
		"true",
		"1",
		"yes",
		"on"
	].includes(lowered)) return true;
	if ([
		"false",
		"0",
		"no",
		"off"
	].includes(lowered)) return false;
}
function parseNumber(raw) {
	const trimmed = raw.trim();
	if (!trimmed) return void 0;
	const parsed = Number(trimmed);
	return Number.isFinite(parsed) ? parsed : void 0;
}
function coerceFallback(raw) {
	const trimmed = raw.trim();
	if (!trimmed) return "";
	if (trimmed === "true") return true;
	if (trimmed === "false") return false;
	if (trimmed === "null") return null;
	if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
		const n = Number(trimmed);
		if (Number.isFinite(n)) return n;
	}
	if (trimmed.startsWith("{") || trimmed.startsWith("[")) try {
		const parsed = parseJsonLike(trimmed, "");
		assertSafeObject(parsed, "配置值");
		return parsed;
	} catch {
		return raw;
	}
	return raw;
}
function coerceValue(raw, node, pathText) {
	if (!node) return coerceFallback(raw);
	if (node.type === "transform" && node.inner) return coerceValue(raw, node.inner, pathText);
	if (node.type === "string") return raw;
	if (node.type === "boolean") {
		const value = parseBool(raw);
		if (value === void 0) throw new ConfigPatchError(`配置项「${pathText}」需要布尔值（true / false），收到「${raw}」`);
		return value;
	}
	if (node.type === "number" || node.type === "natural" || node.type === "percent") {
		const value = parseNumber(raw);
		if (value === void 0) throw new ConfigPatchError(`配置项「${pathText}」需要数字，收到「${raw}」`);
		return value;
	}
	if (node.type === "const") {
		if (typeof node.value === "string" && raw === node.value) return node.value;
		if (typeof node.value === "boolean" && parseBool(raw) === node.value) return node.value;
		if (typeof node.value === "number" && parseNumber(raw) === node.value) return node.value;
		if (node.value === null && raw.trim() === "null") return null;
		throw new ConfigPatchError(`配置项「${pathText}」只能为「${String(node.value)}」，收到「${raw}」`);
	}
	if (node.type === "array" || node.type === "tuple") {
		const trimmed = raw.trim();
		if (!trimmed) return [];
		if (trimmed.startsWith("[")) {
			const parsed = parseJsonLike(trimmed, `配置项「${pathText}」`);
			if (!Array.isArray(parsed)) throw new ConfigPatchError(`配置项「${pathText}」需要数组`);
			assertSafeObject(parsed, `配置项「${pathText}」`);
			return parsed;
		}
		return trimmed.split(",").map((part, index) => {
			const itemNode = node.type === "tuple" ? node.list?.[index] ?? null : node.inner ?? null;
			return coerceValue(part.trim(), itemNode, `${pathText}[${index}]`);
		});
	}
	if (node.type === "object" || node.type === "dict" || node.type === "intersect") {
		const parsed = parseJsonLike(raw.trim(), `配置项「${pathText}」`);
		if (!isPlainObject(parsed)) throw new ConfigPatchError(`配置项「${pathText}」需要 JSON 对象`);
		assertSafeObject(parsed, `配置项「${pathText}」`);
		return parsed;
	}
	if (node.type === "union") {
		const view = classifyUnion(node);
		if (view.kind === "select") {
			for (const option of view.options) {
				if (typeof option.value === "string" && raw === option.value) return option.value;
				if (typeof option.value === "boolean" && parseBool(raw) === option.value) return option.value;
				if (typeof option.value === "number" && parseNumber(raw) === option.value) return option.value;
			}
			throw new ConfigPatchError(`配置项「${pathText}」可选值为 ${view.options.map((option) => String(option.value)).join(" / ")}，收到「${raw}」`);
		}
		if (view.kind === "optional") {
			if (raw.trim() === "null") return null;
			return coerceValue(raw, view.inner, pathText);
		}
		if (view.kind === "single") return coerceValue(raw, view.inner, pathText);
		if (view.kind === "toggle") {
			const flag = parseBool(raw);
			if (flag === false) return false;
			if (flag === true && unwrap(view.on)?.type === "object") return {};
			return coerceValue(raw, view.on, pathText);
		}
		const members = node.list ?? [];
		const trimmed = raw.trim();
		if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
			const parsed = parseJsonLike(trimmed, `配置项「${pathText}」`);
			assertSafeObject(parsed, `配置项「${pathText}」`);
			return parsed;
		}
		for (const member of members) if (member.type === "const" || member.type === "boolean" || member.type === "number" || member.type === "natural" || member.type === "percent") try {
			return coerceValue(raw, member, pathText);
		} catch {}
		if (members.some((member) => member.type === "string")) return raw;
		return coerceFallback(raw);
	}
	return coerceFallback(raw);
}
function mergeObject(target, patch, node, at, label) {
	assertSafeObject(patch, label ? `${label} 配置` : "配置");
	const dict = objectDictOf(node, {
		...target,
		...patch
	});
	const next = { ...target };
	for (const [key, value] of Object.entries(patch)) {
		const childPath = [...at, key];
		const childNode = dict ? dict[key] : unwrap(node)?.type === "dict" ? unwrap(node)?.inner ?? null : null;
		if (dict && !Object.hasOwn(dict, key)) throw unknownFieldError(label, childPath.join("."), dict);
		if (isPlainObject(value) && isMergeableObjectNode(childNode ?? null, isPlainObject(next[key]) ? {
			...next[key],
			...value
		} : value)) next[key] = mergeObject(isPlainObject(next[key]) ? next[key] : {}, value, childNode ?? null, childPath, label);
		else if (Array.isArray(value)) {
			const resolvedChild = unwrap(childNode ?? null);
			if (resolvedChild?.type === "array" || resolvedChild?.type === "tuple") next[key] = value.map((item, index) => {
				const itemNode = resolvedChild.type === "tuple" ? resolvedChild.list?.[index] ?? null : resolvedChild.inner ?? null;
				if (isPlainObject(item) && isMergeableObjectNode(itemNode, item)) return mergeObject({}, item, itemNode, [...childPath, String(index)], label);
				return structuredClone(item);
			});
			else next[key] = structuredClone(value);
		} else next[key] = structuredClone(value);
	}
	return next;
}
function setAtPath(root, path, raw, rootNode, label) {
	if (!path.length) throw new ConfigPatchError("配置项路径不能为空");
	for (const segment of path) {
		const selector = SELECTOR.exec(segment);
		const keys = selector ? [selector[1], selector[2]] : [segment];
		if (!segment || keys.some((key) => FORBIDDEN_KEYS.has(key))) throw new ConfigPatchError(`配置项路径「${path.join(".")}」包含非法段「${segment}」`);
	}
	let container = root;
	let schema = rootNode;
	for (let i = 0; i < path.length; i++) {
		const segment = path[i];
		const isLast = i === path.length - 1;
		const prefix = path.slice(0, i + 1).join(".");
		const resolved = unwrap(schema);
		if (resolved?.type === "array" || resolved?.type === "tuple" || Array.isArray(container)) {
			if (!Array.isArray(container)) throw new ConfigPatchError(`配置项「${prefix}」所在的父级不是数组`);
			if (!/^(?:0|[1-9]\d*)$/.test(segment)) throw new ConfigPatchError(`配置项「${prefix}」需要非负整数数组下标，收到「${segment}」`);
			const index = Number(segment);
			const itemNode = resolved?.type === "tuple" ? resolved.list?.[index] ?? null : resolved?.inner ?? null;
			if (index > container.length) throw new ConfigPatchError(`配置项「${prefix}」数组下标越界（当前长度 ${container.length}，最大可用下标 ${container.length}）`);
			if (isLast) {
				const value = coerceValue(raw, itemNode, prefix);
				const existing = container[index];
				if (isPlainObject(value) && isMergeableObjectNode(itemNode, isPlainObject(existing) ? {
					...existing,
					...value
				} : value)) container[index] = mergeObject(isPlainObject(existing) ? existing : {}, value, itemNode, path, label);
				else container[index] = value;
				return;
			}
			if (index === container.length || !container[index] || typeof container[index] !== "object") {
				const nextSeg = path[i + 1];
				const nextResolved = unwrap(itemNode);
				container[index] = (nextResolved?.type === "array" || nextResolved?.type === "tuple") && /^(?:0|[1-9]\d*)$/.test(nextSeg) ? [] : {};
			}
			container = container[index];
			schema = itemNode;
			continue;
		}
		if (!isPlainObject(container)) throw new ConfigPatchError(`配置项「${prefix}」的父级「${path.slice(0, i).join(".")}」不是对象`);
		const selector = SELECTOR.exec(segment);
		if (selector) {
			if (isLast) throw new ConfigPatchError(`配置项「${prefix}」选中的是列表中的一项，要再写出它的字段`);
			const [, key, field, wanted] = selector;
			const dict = objectDictOf(schema, container);
			if (dict && !Object.hasOwn(dict, key)) throw unknownFieldError(label, path.slice(0, i).concat(key).join("."), dict);
			const listNode = unwrap(dict ? dict[key] : null);
			if (listNode && listNode.type !== "array") throw new ConfigPatchError(`配置项「${prefix}」：「${key}」不是列表`);
			if (container[key] === void 0) container[key] = [];
			const list = container[key];
			if (!Array.isArray(list)) throw new ConfigPatchError(`配置项「${prefix}」：「${key}」不是列表`);
			const itemNode = listNode?.inner ?? null;
			let item = list.find((candidate) => isPlainObject(candidate) && String(candidate[field]) === wanted);
			if (!item) {
				const fieldNode = objectDictOf(itemNode, { [field]: wanted })?.[field] ?? null;
				item = { [field]: coerceValue(wanted, fieldNode, `${prefix}.${field}`) };
				list.push(item);
			}
			container = item;
			schema = itemNode;
			continue;
		}
		const dict = objectDictOf(schema, container);
		if (dict && !Object.hasOwn(dict, segment)) throw unknownFieldError(label, prefix, dict);
		const childNode = dict ? dict[segment] : resolved?.type === "dict" ? resolved.inner ?? null : null;
		if (isLast) {
			const value = coerceValue(raw, childNode, prefix);
			const existing = container[segment];
			if (isPlainObject(value) && isMergeableObjectNode(childNode, isPlainObject(existing) ? {
				...existing,
				...value
			} : value)) container[segment] = mergeObject(isPlainObject(existing) ? existing : {}, value, childNode, path, label);
			else container[segment] = value;
			return;
		}
		const nextResolved = unwrap(childNode);
		const currentChild = container[segment];
		if (nextResolved?.type === "array" || nextResolved?.type === "tuple") {
			if (!Array.isArray(currentChild)) container[segment] = [];
		} else if (!isPlainObject(currentChild)) container[segment] = {};
		container = container[segment];
		schema = childNode;
	}
}
function applyConfigPatches(current, node, patches, label) {
	let result = isPlainObject(current) ? structuredClone(current) : {};
	for (const patch of patches) if (patch.kind === "merge") result = mergeObject(result, patch.value, node, [], label);
	else setAtPath(result, patch.path, patch.raw, node, label);
	return result;
}
//#endregion
//#region node_modules/hono/dist/utils/stream.js
var StreamingApi = class {
	writer;
	encoder;
	writable;
	abortSubscribers = [];
	responseReadable;
	/**
	* Whether the stream has been aborted.
	*/
	aborted = false;
	/**
	* Whether the stream has been closed normally.
	*/
	closed = false;
	constructor(writable, _readable) {
		this.writable = writable;
		this.writer = writable.getWriter();
		this.encoder = new TextEncoder();
		const reader = _readable.getReader();
		this.abortSubscribers.push(async () => {
			await reader.cancel();
		});
		this.responseReadable = new ReadableStream({
			async pull(controller) {
				const { done, value } = await reader.read();
				done ? controller.close() : controller.enqueue(value);
			},
			cancel: () => {
				if (!this.closed) this.abort();
			}
		});
	}
	async write(input) {
		try {
			if (typeof input === "string") input = this.encoder.encode(input);
			await this.writer.write(input);
		} catch {}
		return this;
	}
	async writeln(input) {
		await this.write(input + "\n");
		return this;
	}
	sleep(ms) {
		return new Promise((res) => setTimeout(res, ms));
	}
	async close() {
		this.closed = true;
		try {
			await this.writer.close();
		} catch {}
	}
	async pipe(body) {
		this.writer.releaseLock();
		try {
			await body.pipeTo(this.writable, {
				preventClose: true,
				preventAbort: true
			});
		} finally {
			this.writer = this.writable.getWriter();
		}
	}
	onAbort(listener) {
		this.abortSubscribers.push(listener);
	}
	/**
	* Abort the stream.
	* You can call this method when stream is aborted by external event.
	*/
	abort() {
		if (!this.aborted) {
			this.aborted = true;
			this.abortSubscribers.forEach((subscriber) => {
				try {
					Promise.resolve(subscriber()).catch(() => {});
				} catch {}
			});
		}
	}
};
//#endregion
//#region node_modules/hono/dist/helper/streaming/utils.js
var isOldBunVersion = () => {
	const version = typeof Bun !== "undefined" ? Bun.version : void 0;
	if (version === void 0) return false;
	const result = version.startsWith("1.1") || version.startsWith("1.0") || version.startsWith("0.");
	isOldBunVersion = () => result;
	return result;
};
//#endregion
//#region node_modules/hono/dist/helper/streaming/sse.js
var SSEStreamingApi = class extends StreamingApi {
	constructor(writable, readable) {
		super(writable, readable);
	}
	async writeSSE(message) {
		const dataLines = (await resolveCallback(message.data, HtmlEscapedCallbackPhase.Stringify, false, {})).split(/\r\n|\r|\n/).map((line) => {
			return `data: ${line}`;
		}).join("\n");
		for (const key of ["event", "id"]) {
			const value = message[key];
			if (value && /[\r\n]/.test(value)) throw new Error(`${key} must not contain "\\r" or "\\n"`);
		}
		const sseData = [
			message.event && `event: ${message.event}`,
			dataLines,
			message.id !== void 0 && `id: ${message.id}`,
			message.retry !== void 0 && `retry: ${message.retry}`
		].filter(Boolean).join("\n") + "\n\n";
		await this.write(sseData);
	}
};
var run$1 = async (stream, cb, onError) => {
	try {
		await cb(stream);
	} catch (e) {
		if (e instanceof Error && onError) {
			await onError(e, stream);
			await stream.writeSSE({
				event: "error",
				data: e.message
			});
		} else console.error(e);
	} finally {
		stream.close();
	}
};
var contextStash = /* @__PURE__ */ new WeakMap();
var streamSSE = (c, cb, onError) => {
	const { readable, writable } = new TransformStream();
	const stream = new SSEStreamingApi(writable, readable);
	if (isOldBunVersion()) c.req.raw.signal.addEventListener("abort", () => {
		if (!stream.closed) stream.abort();
	});
	contextStash.set(stream.responseReadable, c);
	c.header("Transfer-Encoding", "chunked");
	c.header("Content-Type", "text/event-stream");
	c.header("Cache-Control", "no-cache");
	c.header("Connection", "keep-alive");
	run$1(stream, cb, onError);
	return c.newResponse(stream.responseReadable);
};
//#endregion
//#region src/plugin/host/builtin-runtime.ts
/** Private runtime imports for official packages. Shared values keep native state and service classes singular. */
var KEY = Symbol.for("luckylillia.builtin-runtime.v1");
var PREFIX$1 = "@luckylillia-dev/bot-runtime/";
function registerBuiltinRuntime(modules) {
	Object.defineProperty(globalThis, KEY, {
		value: modules,
		configurable: true
	});
}
function builtinRuntimeModule(specifier) {
	if (!specifier.startsWith(PREFIX$1)) return;
	const name = specifier.slice(29);
	const namespace = globalThis[KEY]?.[name];
	if (!namespace) throw new Error("Built-in plugin requires an unavailable Bot runtime module: " + name);
	const source = ["const m = globalThis[Symbol.for(\"luckylillia.builtin-runtime.v1\")][" + JSON.stringify(name) + "]", ...Object.keys(namespace).map((key) => key === "default" ? "export default m.default" : "export const " + key + " = m[" + JSON.stringify(key) + "]")].join("\n");
	return "data:text/javascript," + encodeURIComponent(source);
}
//#endregion
//#region src/plugin/host/resolve-hook.ts
var resolve_hook_exports = /* @__PURE__ */ __exportAll({
	LEGACY_SPECIFIERS: () => LEGACY_SPECIFIERS,
	SHARED_SPECIFIERS: () => SHARED_SPECIFIERS,
	installPluginResolver: () => installPluginResolver,
	isCommonJS: () => isCommonJS,
	isModulePackage: () => isModulePackage,
	resolvePluginSpecifier: () => resolvePluginSpecifier,
	sharedSpecifierMap: () => sharedSpecifierMap
});
/** Packages a plugin must share with the host: a second copy of cordis breaks services and events. */
var SHARED_SPECIFIERS = [
	"@luckylillia-dev/plugin-sdk",
	"cordis",
	"cosmokit",
	"schemastery",
	"@standard-schema/spec",
	"@satorijs/element",
	"@satorijs/protocol"
];
/** What plugins published before the move to @luckylillia-dev import, and the shared package it is now. */
var LEGACY_SPECIFIERS = { "@luckylillia/plugin-sdk": "@luckylillia-dev/plugin-sdk" };
function sharedSpecifierMap() {
	const map = /* @__PURE__ */ new Map();
	for (const specifier of SHARED_SPECIFIERS) try {
		map.set(specifier, import.meta.resolve(specifier));
	} catch {}
	for (const [legacy, current] of Object.entries(LEGACY_SPECIFIERS)) {
		const url = map.get(current);
		if (url) map.set(legacy, url);
	}
	return map;
}
/**
* Two jobs: pin shared packages to the host copy, and copy the `?v=` reload epoch from a plugin module
* to the ES modules it imports inside the same package. Without the latter only the entry would be
* re-evaluated on reload and every relative import would come back from the ESM cache. CommonJS files keep
* their plain URL: imported with a query, Node evaluates them apart from require() and their exports come out
* wrong (a reload of the NTQQ plugin failed on `debug`, imported by an ES module in its node_modules). The host
* clears them from require.cache for a reload instead.
*/
function resolvePluginSpecifier(state, specifier, context, nextResolve, moduleType = isModulePackage) {
	const internal = builtinRuntimeModule(specifier);
	if (internal) return {
		url: internal,
		shortCircuit: true
	};
	const pinned = state.shared.get(specifier);
	if (pinned) return {
		url: pinned,
		shortCircuit: true
	};
	const parent = context.parentURL;
	const ownerRoot = parent?.startsWith("file:") ? packageRootOf(state.roots, parent) : void 0;
	const owner = ownerRoot && [...state.plugins?.entries() ?? []].find(([, pkg]) => pkg.root === ownerRoot);
	const name = specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0];
	const provider = owner && Object.hasOwn(owner[1].dependencies, name) && state.plugins?.get(name);
	if (provider) {
		const metadataUrl = new URL("package.json", provider.root);
		const metadata = JSON.parse(readFileSync(metadataUrl, "utf8"));
		const subpath = specifier.slice(name.length);
		const result = nextResolve(metadata.exports !== void 0 ? metadata.name + subpath : new URL(subpath ? "." + subpath : metadata.main ?? "index.js", provider.root).href, {
			...context,
			parentURL: metadataUrl.href
		});
		if (state.imports) {
			const imports = state.imports.get(owner[0]) ?? /* @__PURE__ */ new Set();
			imports.add(name);
			state.imports.set(owner[0], imports);
		}
		if (result.url.startsWith(provider.root) && !isCommonJS(result.url, moduleType)) {
			const url = new URL(result.url);
			url.searchParams.set("v", String(state.epoch?.(name) ?? 1));
			return {
				...result,
				url: url.href
			};
		}
		return result;
	}
	const result = nextResolve(specifier, context);
	if (!parent?.startsWith("file:") || !result.url.startsWith("file:")) return result;
	const epoch = new URL(parent).searchParams.get("v");
	if (!epoch) return result;
	const root = packageRootOf(state.roots, parent);
	if (!root || !stripQuery(result.url).startsWith(root) || isCommonJS(result.url, moduleType)) return result;
	const url = new URL(result.url);
	url.searchParams.set("v", epoch);
	return {
		...result,
		url: url.href
	};
}
/** Returns undefined when this Node has no module.registerHooks (added in 22.15). */
function installPluginResolver(state) {
	const registerHooks = nodeModule.registerHooks;
	if (!registerHooks) return;
	const hooks = registerHooks({ resolve: (specifier, context, nextResolve) => resolvePluginSpecifier(state, specifier, context, nextResolve) });
	return () => hooks.deregister();
}
function packageRootOf(roots, url) {
	const bare = stripQuery(url);
	let best;
	for (const root of roots) if (bare.startsWith(root) && (!best || root.length > best.length)) best = root;
	return best;
}
var packageTypes = /* @__PURE__ */ new Map();
/**
* Whether the nearest package.json of a directory (a file URL) says "type": "module". Read once per directory:
* a reload does not change it.
*/
function isModulePackage(dirUrl) {
	let dir;
	try {
		dir = fileURLToPath(dirUrl);
	} catch {
		return false;
	}
	return moduleIn(path.resolve(dir));
}
function moduleIn(dir) {
	const known = packageTypes.get(dir);
	if (known !== void 0) return known;
	let module;
	try {
		module = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).type === "module";
	} catch {
		const parent = path.dirname(dir);
		module = parent !== dir && moduleIn(parent);
	}
	packageTypes.set(dir, module);
	return module;
}
/** How Node decides it: .cjs, or .js without "type": "module" in the nearest package.json. */
function isCommonJS(url, moduleType) {
	const bare = stripQuery(url);
	if (bare.endsWith(".cjs")) return true;
	if (!bare.endsWith(".js")) return false;
	return !moduleType(new URL(".", bare).href);
}
function stripQuery(url) {
	const index = url.search(/[?#]/);
	return index < 0 ? url : url.slice(0, index);
}
//#endregion
//#region node_modules/pend/index.js
var require_pend = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = Pend;
	function Pend() {
		this.pending = 0;
		this.max = Infinity;
		this.listeners = [];
		this.waiting = [];
		this.error = null;
	}
	Pend.prototype.go = function(fn) {
		if (this.pending < this.max) pendGo(this, fn);
		else this.waiting.push(fn);
	};
	Pend.prototype.wait = function(cb) {
		if (this.pending === 0) cb(this.error);
		else this.listeners.push(cb);
	};
	Pend.prototype.hold = function() {
		return pendHold(this);
	};
	function pendHold(self) {
		self.pending += 1;
		var called = false;
		return onCb;
		function onCb(err) {
			if (called) throw new Error("callback called twice");
			called = true;
			self.error = self.error || err;
			self.pending -= 1;
			if (self.waiting.length > 0 && self.pending < self.max) pendGo(self, self.waiting.shift());
			else if (self.pending === 0) {
				var listeners = self.listeners;
				self.listeners = [];
				listeners.forEach(cbListener);
			}
		}
		function cbListener(listener) {
			listener(self.error);
		}
	}
	function pendGo(self, fn) {
		fn(pendHold(self));
	}
}));
//#endregion
//#region node_modules/yauzl/fd-slicer.js
var require_fd_slicer = /* @__PURE__ */ __commonJSMin(((exports) => {
	var fs$3 = __require("fs");
	var util$7 = __require("util");
	var stream = __require("stream");
	var Readable = stream.Readable;
	var PassThrough = stream.PassThrough;
	var Pend = require_pend();
	var EventEmitter$1 = __require("events").EventEmitter;
	exports.BufferSlicer = BufferSlicer;
	exports.FdSlicer = FdSlicer;
	util$7.inherits(FdSlicer, EventEmitter$1);
	function FdSlicer(fd) {
		EventEmitter$1.call(this);
		this.fd = fd;
		this.pend = new Pend();
		this.pend.max = 1;
		this.refCount = 0;
	}
	FdSlicer.prototype.read = function(buffer, offset, length, position, callback) {
		var self = this;
		self.pend.go(function(cb) {
			fs$3.read(self.fd, buffer, offset, length, position, function(err, bytesRead, buffer) {
				cb();
				callback(err, bytesRead, buffer);
			});
		});
	};
	FdSlicer.prototype.createReadStream = function(options) {
		return new ReadStream(this, options);
	};
	FdSlicer.prototype.ref = function() {
		this.refCount += 1;
	};
	FdSlicer.prototype.unref = function() {
		var self = this;
		self.refCount -= 1;
		if (self.refCount < 0) throw new Error("invalid unref");
		if (self.refCount > 0) return;
		fs$3.close(self.fd, onCloseDone);
		function onCloseDone(err) {
			if (err) self.emit("error", err);
			else self.emit("close");
		}
	};
	util$7.inherits(ReadStream, Readable);
	function ReadStream(context, options) {
		options = options || {};
		Readable.call(this, options);
		this.context = context;
		this.context.ref();
		this.start = options.start || 0;
		this.endOffset = options.end;
		this.pos = this.start;
	}
	ReadStream.prototype._read = function(n) {
		var self = this;
		var toRead = Math.min(self._readableState.highWaterMark, n);
		if (self.endOffset != null) toRead = Math.min(toRead, self.endOffset - self.pos);
		if (toRead <= 0) {
			self.push(null);
			this._cleanup();
			return;
		}
		self.context.pend.go(function(cb) {
			var buffer = Buffer.allocUnsafe(toRead);
			fs$3.read(self.context.fd, buffer, 0, toRead, self.pos, function(err, bytesRead) {
				if (err) self.destroy(err);
				else if (bytesRead === 0) {
					self.push(null);
					self._cleanup();
				} else {
					self.pos += bytesRead;
					self.push(buffer.slice(0, bytesRead));
				}
				cb();
			});
		});
	};
	ReadStream.prototype._destroy = function(err, cb) {
		this._cleanup();
		cb(err);
	};
	ReadStream.prototype._cleanup = function() {
		if (this.context != null) {
			this.context.unref();
			this.context = null;
		}
	};
	util$7.inherits(BufferSlicer, EventEmitter$1);
	function BufferSlicer(buffer) {
		EventEmitter$1.call(this);
		this.refCount = 0;
		this.buffer = buffer;
	}
	BufferSlicer.prototype.read = function(buffer, offset, length, position, callback) {
		if (!(0 <= offset && offset <= buffer.length)) throw new RangeError("offset outside buffer: 0 <= " + offset + " <= " + buffer.length);
		if (position < 0) throw new RangeError("position is negative: " + position);
		if (offset + length > buffer.length) length = buffer.length - offset;
		if (position + length > this.buffer.length) length = this.buffer.length - position;
		if (length <= 0) {
			setImmediate(function() {
				callback(null, 0);
			});
			return;
		}
		this.buffer.copy(buffer, offset, position, position + length);
		setImmediate(function() {
			callback(null, length);
		});
	};
	BufferSlicer.prototype.createReadStream = function(options) {
		options = options || {};
		var readStream = new PassThrough(options);
		readStream.start = options.start || 0;
		readStream.endOffset = options.end;
		readStream.pos = readStream.endOffset || this.buffer.length;
		var entireSlice = this.buffer.slice(readStream.start, readStream.pos);
		var maxChunkSize = 65536;
		var offset = 0;
		while (true) {
			var nextOffset = offset + maxChunkSize;
			if (nextOffset >= entireSlice.length) {
				if (offset < entireSlice.length) readStream.write(entireSlice.slice(offset, entireSlice.length));
				break;
			}
			readStream.write(entireSlice.slice(offset, nextOffset));
			offset = nextOffset;
		}
		readStream.end();
		return readStream;
	};
	BufferSlicer.prototype.ref = function() {
		this.refCount += 1;
	};
	BufferSlicer.prototype.unref = function() {
		this.refCount -= 1;
		if (this.refCount < 0) throw new Error("invalid unref");
	};
}));
//#endregion
//#region node_modules/yauzl/crc32.js
var require_crc32 = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var CRC_TABLE = new Int32Array([
		0,
		1996959894,
		3993919788,
		2567524794,
		124634137,
		1886057615,
		3915621685,
		2657392035,
		249268274,
		2044508324,
		3772115230,
		2547177864,
		162941995,
		2125561021,
		3887607047,
		2428444049,
		498536548,
		1789927666,
		4089016648,
		2227061214,
		450548861,
		1843258603,
		4107580753,
		2211677639,
		325883990,
		1684777152,
		4251122042,
		2321926636,
		335633487,
		1661365465,
		4195302755,
		2366115317,
		997073096,
		1281953886,
		3579855332,
		2724688242,
		1006888145,
		1258607687,
		3524101629,
		2768942443,
		901097722,
		1119000684,
		3686517206,
		2898065728,
		853044451,
		1172266101,
		3705015759,
		2882616665,
		651767980,
		1373503546,
		3369554304,
		3218104598,
		565507253,
		1454621731,
		3485111705,
		3099436303,
		671266974,
		1594198024,
		3322730930,
		2970347812,
		795835527,
		1483230225,
		3244367275,
		3060149565,
		1994146192,
		31158534,
		2563907772,
		4023717930,
		1907459465,
		112637215,
		2680153253,
		3904427059,
		2013776290,
		251722036,
		2517215374,
		3775830040,
		2137656763,
		141376813,
		2439277719,
		3865271297,
		1802195444,
		476864866,
		2238001368,
		4066508878,
		1812370925,
		453092731,
		2181625025,
		4111451223,
		1706088902,
		314042704,
		2344532202,
		4240017532,
		1658658271,
		366619977,
		2362670323,
		4224994405,
		1303535960,
		984961486,
		2747007092,
		3569037538,
		1256170817,
		1037604311,
		2765210733,
		3554079995,
		1131014506,
		879679996,
		2909243462,
		3663771856,
		1141124467,
		855842277,
		2852801631,
		3708648649,
		1342533948,
		654459306,
		3188396048,
		3373015174,
		1466479909,
		544179635,
		3110523913,
		3462522015,
		1591671054,
		702138776,
		2966460450,
		3352799412,
		1504918807,
		783551873,
		3082640443,
		3233442989,
		3988292384,
		2596254646,
		62317068,
		1957810842,
		3939845945,
		2647816111,
		81470997,
		1943803523,
		3814918930,
		2489596804,
		225274430,
		2053790376,
		3826175755,
		2466906013,
		167816743,
		2097651377,
		4027552580,
		2265490386,
		503444072,
		1762050814,
		4150417245,
		2154129355,
		426522225,
		1852507879,
		4275313526,
		2312317920,
		282753626,
		1742555852,
		4189708143,
		2394877945,
		397917763,
		1622183637,
		3604390888,
		2714866558,
		953729732,
		1340076626,
		3518719985,
		2797360999,
		1068828381,
		1219638859,
		3624741850,
		2936675148,
		906185462,
		1090812512,
		3747672003,
		2825379669,
		829329135,
		1181335161,
		3412177804,
		3160834842,
		628085408,
		1382605366,
		3423369109,
		3138078467,
		570562233,
		1426400815,
		3317316542,
		2998733608,
		733239954,
		1555261956,
		3268935591,
		3050360625,
		752459403,
		1541320221,
		2607071920,
		3965973030,
		1969922972,
		40735498,
		2617837225,
		3943577151,
		1913087877,
		83908371,
		2512341634,
		3803740692,
		2075208622,
		213261112,
		2463272603,
		3855990285,
		2094854071,
		198958881,
		2262029012,
		4057260610,
		1759359992,
		534414190,
		2176718541,
		4139329115,
		1873836001,
		414664567,
		2282248934,
		4279200368,
		1711684554,
		285281116,
		2405801727,
		4167216745,
		1634467795,
		376229701,
		2685067896,
		3608007406,
		1308918612,
		956543938,
		2808555105,
		3495958263,
		1231636301,
		1047427035,
		2932959818,
		3654703836,
		1088359270,
		936918e3,
		2847714899,
		3736837829,
		1202900863,
		817233897,
		3183342108,
		3401237130,
		1404277552,
		615818150,
		3134207493,
		3453421203,
		1423857449,
		601450431,
		3009837614,
		3294710456,
		1567103746,
		711928724,
		3020668471,
		3272380065,
		1510334235,
		755167117
	]);
	function crc32(buf) {
		let crc = -1;
		for (let x of buf) crc = CRC_TABLE[(crc ^ x) & 255] ^ crc >>> 8;
		return (crc ^ -1) >>> 0;
	}
	module.exports = crc32;
}));
//#endregion
//#region src/plugin/internal/tool/market/archive.ts
var import_yauzl = (/* @__PURE__ */ __commonJSMin(((exports) => {
	var fs$2 = __require("fs");
	var zlib$5 = __require("zlib");
	var fd_slicer = require_fd_slicer();
	var util$6 = __require("util");
	var EventEmitter = __require("events").EventEmitter;
	var Transform = __require("stream").Transform;
	var PassThrough = __require("stream").PassThrough;
	var Writable$2 = __require("stream").Writable;
	var crc32 = typeof zlib$5.crc32 === "function" ? zlib$5.crc32 : require_crc32();
	exports.openPromise = openPromise;
	function openPromise(path, options) {
		return new Promise((resolve, reject) => {
			open(path, {
				...options,
				lazyEntries: true
			}, function(err, zipfile) {
				if (err) return reject(err);
				resolve(zipfile);
			});
		});
	}
	function open(path, options, callback) {
		if (typeof options === "function") {
			callback = options;
			options = null;
		}
		if (options == null) options = {};
		if (options.autoClose == null) options.autoClose = true;
		if (options.lazyEntries == null) options.lazyEntries = false;
		if (options.decodeStrings == null) options.decodeStrings = true;
		if (options.validateEntrySizes == null) options.validateEntrySizes = true;
		if (options.strictFileNames == null) options.strictFileNames = false;
		if (callback == null) callback = defaultCallback;
		fs$2.open(path, "r", function(err, fd) {
			if (err) return callback(err);
			fromFd(fd, options, function(err, zipfile) {
				if (err) fs$2.close(fd, defaultCallback);
				callback(err, zipfile);
			});
		});
	}
	function fromFd(fd, options, callback) {
		if (typeof options === "function") {
			callback = options;
			options = null;
		}
		if (options == null) options = {};
		if (options.autoClose == null) options.autoClose = false;
		if (options.lazyEntries == null) options.lazyEntries = false;
		if (options.decodeStrings == null) options.decodeStrings = true;
		if (options.validateEntrySizes == null) options.validateEntrySizes = true;
		if (options.strictFileNames == null) options.strictFileNames = false;
		if (callback == null) callback = defaultCallback;
		fs$2.fstat(fd, function(err, stats) {
			if (err) return callback(err);
			fromRandomAccessReader(new fd_slicer.FdSlicer(fd), stats.size, options, callback);
		});
	}
	function fromRandomAccessReader(reader, totalSize, options, callback) {
		if (typeof options === "function") {
			callback = options;
			options = null;
		}
		if (options == null) options = {};
		if (options.autoClose == null) options.autoClose = true;
		if (options.lazyEntries == null) options.lazyEntries = false;
		if (options.decodeStrings == null) options.decodeStrings = true;
		var decodeStrings = !!options.decodeStrings;
		if (options.validateEntrySizes == null) options.validateEntrySizes = true;
		if (options.strictFileNames == null) options.strictFileNames = false;
		if (callback == null) callback = defaultCallback;
		if (typeof totalSize !== "number") throw new Error("expected totalSize parameter to be a number");
		if (totalSize > Number.MAX_SAFE_INTEGER) throw new Error("zip file too large. only file sizes up to 2^52 are supported due to JavaScript's Number type being an IEEE 754 double.");
		reader.ref();
		var eocdrWithoutCommentSize = 22;
		var zip64EocdlSize = 20;
		var bufferSize = Math.min(zip64EocdlSize + eocdrWithoutCommentSize + 65535, totalSize);
		var buffer = newBuffer(bufferSize);
		readAndAssertNoEof(reader, buffer, 0, bufferSize, totalSize - buffer.length, function(err) {
			if (err) return callback(err);
			for (var i = bufferSize - eocdrWithoutCommentSize; i >= 0; i -= 1) {
				if (buffer.readUInt32LE(i) !== 101010256) continue;
				var eocdrBuffer = buffer.subarray(i);
				var diskNumber = eocdrBuffer.readUInt16LE(4);
				var entryCount = eocdrBuffer.readUInt16LE(10);
				var centralDirectoryOffset = eocdrBuffer.readUInt32LE(16);
				var commentLength = eocdrBuffer.readUInt16LE(20);
				var expectedCommentLength = eocdrBuffer.length - eocdrWithoutCommentSize;
				if (commentLength !== expectedCommentLength) return callback(/* @__PURE__ */ new Error("Invalid comment length. Expected: " + expectedCommentLength + ". Found: " + commentLength + ". Are there extra bytes at the end of the file? Or is the end of central dir signature `PK☺☻` in the comment?"));
				var comment = decodeStrings ? decodeBuffer(eocdrBuffer.subarray(22), false) : eocdrBuffer.subarray(22);
				if (i - zip64EocdlSize >= 0 && buffer.readUInt32LE(i - zip64EocdlSize) === 117853008) {
					var zip64EocdrOffset = readUInt64LE(buffer.subarray(i - zip64EocdlSize, i - zip64EocdlSize + zip64EocdlSize), 8);
					var zip64EocdrBuffer = newBuffer(56);
					return readAndAssertNoEof(reader, zip64EocdrBuffer, 0, zip64EocdrBuffer.length, zip64EocdrOffset, function(err) {
						if (err) return callback(err);
						if (zip64EocdrBuffer.readUInt32LE(0) !== 101075792) return callback(/* @__PURE__ */ new Error("invalid zip64 end of central directory record signature"));
						diskNumber = zip64EocdrBuffer.readUInt32LE(16);
						if (diskNumber !== 0) return callback(/* @__PURE__ */ new Error("multi-disk zip files are not supported: found disk number: " + diskNumber));
						entryCount = readUInt64LE(zip64EocdrBuffer, 32);
						centralDirectoryOffset = readUInt64LE(zip64EocdrBuffer, 48);
						return callback(null, new ZipFile(reader, centralDirectoryOffset, totalSize, entryCount, comment, options.autoClose, options.lazyEntries, decodeStrings, options.validateEntrySizes, options.strictFileNames));
					});
				}
				if (diskNumber !== 0) return callback(/* @__PURE__ */ new Error("multi-disk zip files are not supported: found disk number: " + diskNumber));
				return callback(null, new ZipFile(reader, centralDirectoryOffset, totalSize, entryCount, comment, options.autoClose, options.lazyEntries, decodeStrings, options.validateEntrySizes, options.strictFileNames));
			}
			callback(/* @__PURE__ */ new Error("End of central directory record signature not found. Either not a zip file, or file is truncated."));
		});
	}
	util$6.inherits(ZipFile, EventEmitter);
	function ZipFile(reader, centralDirectoryOffset, fileSize, entryCount, comment, autoClose, lazyEntries, decodeStrings, validateEntrySizes, strictFileNames) {
		var self = this;
		EventEmitter.call(self);
		self.reader = reader;
		self.reader.on("error", function(err) {
			emitError(self, err);
		});
		self.reader.once("close", function() {
			self.emit("close");
		});
		self.readEntryCursor = centralDirectoryOffset;
		self.fileSize = fileSize;
		self.entryCount = entryCount;
		self.comment = comment;
		self.entriesRead = 0;
		self.autoClose = !!autoClose;
		self.lazyEntries = !!lazyEntries;
		self.decodeStrings = !!decodeStrings;
		self.validateEntrySizes = !!validateEntrySizes;
		self.strictFileNames = !!strictFileNames;
		self.isOpen = true;
		self.emittedError = false;
		self.hasEachEntryBeenCalled = false;
		if (!self.lazyEntries) self._readEntry();
	}
	ZipFile.prototype.close = function() {
		if (!this.isOpen) return;
		this.isOpen = false;
		this.reader.unref();
	};
	function emitErrorAndAutoClose(self, err) {
		if (self.autoClose) self.close();
		emitError(self, err);
	}
	function emitError(self, err) {
		if (self.emittedError) return;
		self.emittedError = true;
		self.emit("error", err);
	}
	ZipFile.prototype.readEntry = function() {
		if (!this.lazyEntries) throw new Error("readEntry() called without lazyEntries:true");
		this._readEntry();
	};
	ZipFile.prototype._readEntry = function() {
		var self = this;
		if (self.entryCount === self.entriesRead) {
			setImmediate(function() {
				if (self.autoClose) self.close();
				if (self.emittedError) return;
				self.emit("end");
			});
			return;
		}
		if (self.emittedError) return;
		var buffer = newBuffer(46);
		readAndAssertNoEof(self.reader, buffer, 0, buffer.length, self.readEntryCursor, function(err) {
			if (err) return emitErrorAndAutoClose(self, err);
			if (self.emittedError) return;
			var entry = new Entry();
			var signature = buffer.readUInt32LE(0);
			if (signature !== 33639248) return emitErrorAndAutoClose(self, /* @__PURE__ */ new Error("invalid central directory file header signature: 0x" + signature.toString(16)));
			entry.versionMadeBy = buffer.readUInt16LE(4);
			entry.versionNeededToExtract = buffer.readUInt16LE(6);
			entry.generalPurposeBitFlag = buffer.readUInt16LE(8);
			entry.compressionMethod = buffer.readUInt16LE(10);
			entry.lastModFileTime = buffer.readUInt16LE(12);
			entry.lastModFileDate = buffer.readUInt16LE(14);
			entry.crc32 = buffer.readUInt32LE(16);
			entry.compressedSize = buffer.readUInt32LE(20);
			entry.uncompressedSize = buffer.readUInt32LE(24);
			entry.fileNameLength = buffer.readUInt16LE(28);
			entry.extraFieldLength = buffer.readUInt16LE(30);
			entry.fileCommentLength = buffer.readUInt16LE(32);
			entry.internalFileAttributes = buffer.readUInt16LE(36);
			entry.externalFileAttributes = buffer.readUInt32LE(38);
			entry.relativeOffsetOfLocalHeader = buffer.readUInt32LE(42);
			if (entry.generalPurposeBitFlag & 64) return emitErrorAndAutoClose(self, /* @__PURE__ */ new Error("strong encryption is not supported"));
			self.readEntryCursor += 46;
			buffer = newBuffer(entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength);
			readAndAssertNoEof(self.reader, buffer, 0, buffer.length, self.readEntryCursor, function(err) {
				if (err) return emitErrorAndAutoClose(self, err);
				if (self.emittedError) return;
				entry.fileNameRaw = buffer.subarray(0, entry.fileNameLength);
				var fileCommentStart = entry.fileNameLength + entry.extraFieldLength;
				entry.extraFieldRaw = buffer.subarray(entry.fileNameLength, fileCommentStart);
				entry.fileCommentRaw = buffer.subarray(fileCommentStart, fileCommentStart + entry.fileCommentLength);
				try {
					entry.extraFields = parseExtraFields(entry.extraFieldRaw);
				} catch (err) {
					return emitErrorAndAutoClose(self, err);
				}
				if (self.decodeStrings) {
					var isUtf8 = (entry.generalPurposeBitFlag & 2048) !== 0;
					entry.fileComment = decodeBuffer(entry.fileCommentRaw, isUtf8);
					entry.fileName = getFileNameLowLevel(entry.generalPurposeBitFlag, entry.fileNameRaw, entry.extraFields, self.strictFileNames);
					var errorMessage = validateFileName(entry.fileName);
					if (errorMessage != null) return emitErrorAndAutoClose(self, new Error(errorMessage));
				} else {
					entry.fileComment = entry.fileCommentRaw;
					entry.fileName = entry.fileNameRaw;
				}
				entry.comment = entry.fileComment;
				self.readEntryCursor += buffer.length;
				self.entriesRead += 1;
				for (var i = 0; i < entry.extraFields.length; i++) {
					var extraField = entry.extraFields[i];
					if (extraField.id !== 1) continue;
					var zip64EiefBuffer = extraField.data;
					var index = 0;
					if (entry.uncompressedSize === 4294967295) {
						if (index + 8 > zip64EiefBuffer.length) return emitErrorAndAutoClose(self, /* @__PURE__ */ new Error("zip64 extended information extra field does not include uncompressed size"));
						entry.uncompressedSize = readUInt64LE(zip64EiefBuffer, index);
						index += 8;
					}
					if (entry.compressedSize === 4294967295) {
						if (index + 8 > zip64EiefBuffer.length) return emitErrorAndAutoClose(self, /* @__PURE__ */ new Error("zip64 extended information extra field does not include compressed size"));
						entry.compressedSize = readUInt64LE(zip64EiefBuffer, index);
						index += 8;
					}
					if (entry.relativeOffsetOfLocalHeader === 4294967295) {
						if (index + 8 > zip64EiefBuffer.length) return emitErrorAndAutoClose(self, /* @__PURE__ */ new Error("zip64 extended information extra field does not include relative header offset"));
						entry.relativeOffsetOfLocalHeader = readUInt64LE(zip64EiefBuffer, index);
						index += 8;
					}
					break;
				}
				if (self.validateEntrySizes && entry.compressionMethod === 0) {
					var expectedCompressedSize = entry.uncompressedSize;
					if (entry.isEncrypted()) expectedCompressedSize += 12;
					if (entry.compressedSize !== expectedCompressedSize) {
						var msg = "compressed/uncompressed size mismatch for stored file: " + entry.compressedSize + " != " + entry.uncompressedSize;
						return emitErrorAndAutoClose(self, new Error(msg));
					}
				}
				self.emit("entry", entry);
				if (!self.lazyEntries) self._readEntry();
			});
		});
	};
	ZipFile.prototype.eachEntry = function() {
		const self = this;
		if (!self.lazyEntries) throw new Error("eachEntry() requires lazyEntries: true");
		if (self.hasEachEntryBeenCalled) throw new Error("eachEntry() must only be called once per ZipFile");
		self.hasEachEntryBeenCalled = true;
		let pendingResolveReject = null;
		self.on("entry", onEntry);
		self.on("end", onEnd);
		self.on("error", onError);
		function cleanup() {
			self.removeListener("entry", onEntry);
			self.removeListener("end", onEnd);
			self.removeListener("error", onError);
			if (self.autoClose) self.close();
		}
		function onEntry(entry) {
			let { resolve } = pendingResolveReject;
			pendingResolveReject = null;
			resolve({ value: entry });
		}
		function onEnd() {
			let { resolve } = pendingResolveReject;
			pendingResolveReject = null;
			cleanup();
			resolve({ done: true });
		}
		function onError(err) {
			let { reject } = pendingResolveReject;
			pendingResolveReject = null;
			cleanup();
			reject(err);
		}
		return {
			[Symbol.asyncIterator]() {
				return this;
			},
			next() {
				const promise = new Promise((resolve, reject) => {
					if (pendingResolveReject != null) throw new Error("next() called before previous Promise was resolved.");
					pendingResolveReject = {
						resolve,
						reject
					};
				});
				self.readEntry();
				return promise;
			},
			return(value) {
				cleanup();
				return Promise.resolve({
					done: true,
					value
				});
			},
			throw(value) {
				cleanup();
				return Promise.reject(value);
			}
		};
	};
	ZipFile.prototype.openReadStream = function(entry, options, callback) {
		var self = this;
		var relativeStart = 0;
		var relativeEnd = entry.compressedSize;
		if (callback == null) {
			callback = options;
			options = null;
		}
		if (options == null) options = {};
		else {
			if (options.decodeFileData === false) {
				if (options.decrypt != null) throw new Error("cannot use options.decrypt when options.decodeFileData === false");
				if (options.decompress != null) throw new Error("cannot use options.decompress when options.decodeFileData === false");
			} else {
				if (options.decrypt != null) {
					if (!entry.isEncrypted()) throw new Error("options.decrypt can only be specified for encrypted entries. See also option decodeFileData.");
					if (options.decrypt !== false) throw new Error("invalid options.decrypt value: " + options.decrypt);
					if (entry.isCompressed()) {
						if (options.decompress !== false) throw new Error("entry is encrypted and compressed, and options.decompress !== false. See also option decodeFileData.");
					}
				}
				if (options.decompress != null) {
					if (!entry.isCompressed()) throw new Error("options.decompress can only be specified for compressed entries. See also option decodeFileData.");
					if (!(options.decompress === false || options.decompress === true)) throw new Error("invalid options.decompress value: " + options.decompress);
					decompress = options.decompress;
				}
			}
			if (options.start != null) {
				relativeStart = options.start;
				if (relativeStart < 0) throw new Error("options.start < 0");
				if (relativeStart > entry.compressedSize) throw new Error("options.start > entry.compressedSize");
			}
			if (options.end != null) {
				relativeEnd = options.end;
				if (relativeEnd < 0) throw new Error("options.end < 0");
				if (relativeEnd > entry.compressedSize) throw new Error("options.end > entry.compressedSize");
				if (relativeEnd < relativeStart) throw new Error("options.end < options.start");
			}
		}
		var rawMode = options.decodeFileData === false || (entry.compressionMethod === 0 || entry.compressionMethod === 8 && options.decompress === false) && (!entry.isEncrypted() || options.decrypt === false);
		if (options.start != null || options.end != null) {
			if (!rawMode) throw new Error("start/end range require options.decodeFileData === false for non-trivial encoded entries.");
		}
		if (!self.isOpen) return callback(/* @__PURE__ */ new Error("closed"));
		if (entry.isEncrypted() && !rawMode) {
			if (options.decrypt !== false) return callback(/* @__PURE__ */ new Error("entry is encrypted, and options.decodeFileData !== false"));
		}
		var decompress;
		if (rawMode) decompress = false;
		else if (entry.compressionMethod === 8) decompress = options.decodeFileData !== true;
		else return callback(/* @__PURE__ */ new Error("unsupported compression method: " + entry.compressionMethod));
		self.readLocalFileHeader(entry, { minimal: true }, function(err, localFileHeader) {
			if (err) return callback(err);
			self.openReadStreamLowLevel(localFileHeader.fileDataStart, entry.compressedSize, relativeStart, relativeEnd, decompress, entry.uncompressedSize, callback);
		});
	};
	ZipFile.prototype.openReadStreamLowLevel = function(fileDataStart, compressedSize, relativeStart, relativeEnd, decompress, uncompressedSize, callback) {
		var self = this;
		fileDataStart + compressedSize;
		var readStream = self.reader.createReadStream({
			start: fileDataStart + relativeStart,
			end: fileDataStart + relativeEnd
		});
		var endpointStream = readStream;
		if (decompress) {
			var destroyed = false;
			var inflateFilter = zlib$5.createInflateRaw();
			readStream.on("error", function(err) {
				setImmediate(function() {
					if (!destroyed) inflateFilter.emit("error", err);
				});
			});
			readStream.pipe(inflateFilter);
			if (self.validateEntrySizes) {
				endpointStream = new AssertByteCountStream(uncompressedSize);
				inflateFilter.on("error", function(err) {
					setImmediate(function() {
						if (!destroyed) endpointStream.emit("error", err);
					});
				});
				inflateFilter.pipe(endpointStream);
			} else endpointStream = inflateFilter;
			installDestroyFn(endpointStream, function() {
				destroyed = true;
				if (inflateFilter !== endpointStream) inflateFilter.unpipe(endpointStream);
				readStream.unpipe(inflateFilter);
				readStream.destroy();
			});
		}
		callback(null, endpointStream);
	};
	ZipFile.prototype.readLocalFileHeader = function(entry, options, callback) {
		var self = this;
		if (callback == null) {
			callback = options;
			options = null;
		}
		if (options == null) options = {};
		self.reader.ref();
		var buffer = newBuffer(30);
		readAndAssertNoEof(self.reader, buffer, 0, buffer.length, entry.relativeOffsetOfLocalHeader, function(err) {
			try {
				if (err) return callback(err);
				var signature = buffer.readUInt32LE(0);
				if (signature !== 67324752) return callback(/* @__PURE__ */ new Error("invalid local file header signature: 0x" + signature.toString(16)));
				var fileNameLength = buffer.readUInt16LE(26);
				var extraFieldLength = buffer.readUInt16LE(28);
				var fileDataStart = entry.relativeOffsetOfLocalHeader + 30 + fileNameLength + extraFieldLength;
				if (fileDataStart + entry.compressedSize > self.fileSize) return callback(/* @__PURE__ */ new Error("file data overflows file bounds: " + fileDataStart + " + " + entry.compressedSize + " > " + self.fileSize));
				if (options.minimal) return callback(null, { fileDataStart });
				var localFileHeader = new LocalFileHeader();
				localFileHeader.fileDataStart = fileDataStart;
				localFileHeader.versionNeededToExtract = buffer.readUInt16LE(4);
				localFileHeader.generalPurposeBitFlag = buffer.readUInt16LE(6);
				localFileHeader.compressionMethod = buffer.readUInt16LE(8);
				localFileHeader.lastModFileTime = buffer.readUInt16LE(10);
				localFileHeader.lastModFileDate = buffer.readUInt16LE(12);
				localFileHeader.crc32 = buffer.readUInt32LE(14);
				localFileHeader.compressedSize = buffer.readUInt32LE(18);
				localFileHeader.uncompressedSize = buffer.readUInt32LE(22);
				localFileHeader.fileNameLength = fileNameLength;
				localFileHeader.extraFieldLength = extraFieldLength;
				buffer = newBuffer(fileNameLength + extraFieldLength);
				self.reader.ref();
				readAndAssertNoEof(self.reader, buffer, 0, buffer.length, entry.relativeOffsetOfLocalHeader + 30, function(err) {
					try {
						if (err) return callback(err);
						localFileHeader.fileName = buffer.subarray(0, fileNameLength);
						localFileHeader.extraField = buffer.subarray(fileNameLength);
						return callback(null, localFileHeader);
					} finally {
						self.reader.unref();
					}
				});
			} finally {
				self.reader.unref();
			}
		});
	};
	ZipFile.prototype.openReadStreamPromise = function(entry, options) {
		return new Promise((resolve, reject) => {
			this.openReadStream(entry, options, function(err, readStream) {
				if (err) return reject(err);
				resolve(readStream);
			});
		});
	};
	ZipFile.prototype.openReadStreamLowLevelPromise = function(fileDataStart, compressedSize, relativeStart, relativeEnd, decompress, uncompressedSize) {
		return new Promise((resolve, reject) => {
			this.openReadStream(fileDataStart, compressedSize, relativeStart, relativeEnd, decompress, uncompressedSize, function(err, readStream) {
				if (err) return reject(err);
				resolve(readStream);
			});
		});
	};
	ZipFile.prototype.readLocalFileHeaderPromise = function(entry, options) {
		return new Promise((resolve, reject) => {
			this.readLocalFileHeader(entry, options, function(err, localFileHeader) {
				if (err) return reject(err);
				resolve(localFileHeader);
			});
		});
	};
	function Entry() {}
	Entry.prototype.getLastModDate = function(options) {
		if (options == null) options = {};
		if (!options.forceDosFormat) for (var i = 0; i < this.extraFields.length; i++) {
			var extraField = this.extraFields[i];
			if (extraField.id === 21589) {
				var data = extraField.data;
				if (data.length < 5) continue;
				if (!(data[0] & 1)) continue;
				var posixTimestamp = data.readInt32LE(1);
				return /* @__PURE__ */ new Date(posixTimestamp * 1e3);
			} else if (extraField.id === 10) {
				var data = extraField.data;
				if (data.length !== 32) continue;
				if (data.readUInt16LE(4) !== 1) continue;
				if (data.readUInt16LE(6) !== 24) continue;
				var millisecondsSince1970 = (data.readUInt32LE(8) + 4294967296 * data.readInt32LE(12)) / 1e4 - 0xa9730b66800;
				return new Date(millisecondsSince1970);
			}
		}
		return dosDateTimeToDate(this.lastModFileDate, this.lastModFileTime, options.timezone);
	};
	Entry.prototype.canDecodeFileData = function() {
		return !this.isEncrypted() && (this.compressionMethod === 0 || this.compressionMethod === 8);
	};
	Entry.prototype.isEncrypted = function() {
		return (this.generalPurposeBitFlag & 1) !== 0;
	};
	Entry.prototype.isCompressed = function() {
		return this.compressionMethod === 8;
	};
	function LocalFileHeader() {}
	function dosDateTimeToDate(date, time, timezone) {
		var day = date & 31;
		var month = (date >> 5 & 15) - 1;
		var year = (date >> 9 & 127) + 1980;
		var millisecond = 0;
		var second = (time & 31) * 2;
		var minute = time >> 5 & 63;
		var hour = time >> 11 & 31;
		if (timezone == null || timezone === "local") return new Date(year, month, day, hour, minute, second, millisecond);
		else if (timezone === "UTC") return new Date(Date.UTC(year, month, day, hour, minute, second, millisecond));
		else throw new Error("unrecognized options.timezone: " + options.timezone);
	}
	function getFileNameLowLevel(generalPurposeBitFlag, fileNameBuffer, extraFields, strictFileNames) {
		var fileName = null;
		for (var i = 0; i < extraFields.length; i++) {
			var extraField = extraFields[i];
			if (extraField.id === 28789) {
				if (extraField.data.length < 6) continue;
				if (extraField.data.readUInt8(0) !== 1) continue;
				var oldNameCrc32 = extraField.data.readUInt32LE(1);
				if (crc32(fileNameBuffer) !== oldNameCrc32) continue;
				fileName = decodeBuffer(extraField.data.subarray(5), true);
				break;
			}
		}
		if (fileName == null) fileName = decodeBuffer(fileNameBuffer, (generalPurposeBitFlag & 2048) !== 0);
		if (!strictFileNames) fileName = fileName.replace(/\\/g, "/");
		return fileName;
	}
	function validateFileName(fileName) {
		if (fileName.indexOf("\\") !== -1) return "invalid characters in fileName: " + fileName;
		if (/^[a-zA-Z]:/.test(fileName) || /^\//.test(fileName)) return "absolute path: " + fileName;
		if (fileName.split("/").indexOf("..") !== -1) return "invalid relative path: " + fileName;
		return null;
	}
	function parseExtraFields(extraFieldBuffer) {
		var extraFields = [];
		var i = 0;
		while (i < extraFieldBuffer.length - 3) {
			var headerId = extraFieldBuffer.readUInt16LE(i + 0);
			var dataSize = extraFieldBuffer.readUInt16LE(i + 2);
			var dataStart = i + 4;
			var dataEnd = dataStart + dataSize;
			if (dataEnd > extraFieldBuffer.length) throw new Error("extra field length exceeds extra field buffer size");
			var dataBuffer = extraFieldBuffer.subarray(dataStart, dataEnd);
			extraFields.push({
				id: headerId,
				data: dataBuffer
			});
			i = dataEnd;
		}
		return extraFields;
	}
	function readAndAssertNoEof(reader, buffer, offset, length, position, callback) {
		if (length === 0) return setImmediate(function() {
			callback(null, newBuffer(0));
		});
		reader.read(buffer, offset, length, position, function(err, bytesRead) {
			if (err) return callback(err);
			if (bytesRead < length) return callback(/* @__PURE__ */ new Error("unexpected EOF"));
			callback();
		});
	}
	util$6.inherits(AssertByteCountStream, Transform);
	function AssertByteCountStream(byteCount) {
		Transform.call(this);
		this.actualByteCount = 0;
		this.expectedByteCount = byteCount;
	}
	AssertByteCountStream.prototype._transform = function(chunk, encoding, cb) {
		this.actualByteCount += chunk.length;
		if (this.actualByteCount > this.expectedByteCount) {
			var msg = "too many bytes in the stream. expected " + this.expectedByteCount + ". got at least " + this.actualByteCount;
			return cb(new Error(msg));
		}
		cb(null, chunk);
	};
	AssertByteCountStream.prototype._flush = function(cb) {
		if (this.actualByteCount < this.expectedByteCount) {
			var msg = "not enough bytes in the stream. expected " + this.expectedByteCount + ". got only " + this.actualByteCount;
			return cb(new Error(msg));
		}
		cb();
	};
	util$6.inherits(RandomAccessReader, EventEmitter);
	function RandomAccessReader() {
		EventEmitter.call(this);
		this.refCount = 0;
	}
	RandomAccessReader.prototype.ref = function() {
		this.refCount += 1;
	};
	RandomAccessReader.prototype.unref = function() {
		var self = this;
		self.refCount -= 1;
		if (self.refCount > 0) return;
		if (self.refCount < 0) throw new Error("invalid unref");
		self.close(onCloseDone);
		function onCloseDone(err) {
			if (err) return self.emit("error", err);
			self.emit("close");
		}
	};
	RandomAccessReader.prototype.createReadStream = function(options) {
		if (options == null) options = {};
		var start = options.start;
		var end = options.end;
		if (start === end) {
			var emptyStream = new PassThrough();
			setImmediate(function() {
				emptyStream.end();
			});
			return emptyStream;
		}
		var stream = this._readStreamForRange(start, end);
		var destroyed = false;
		var refUnrefFilter = new RefUnrefFilter(this);
		stream.on("error", function(err) {
			setImmediate(function() {
				if (!destroyed) refUnrefFilter.emit("error", err);
			});
		});
		installDestroyFn(refUnrefFilter, function() {
			stream.unpipe(refUnrefFilter);
			refUnrefFilter.unref();
			stream.destroy();
		});
		var byteCounter = new AssertByteCountStream(end - start);
		refUnrefFilter.on("error", function(err) {
			setImmediate(function() {
				if (!destroyed) byteCounter.emit("error", err);
			});
		});
		installDestroyFn(byteCounter, function() {
			destroyed = true;
			refUnrefFilter.unpipe(byteCounter);
			refUnrefFilter.destroy();
		});
		return stream.pipe(refUnrefFilter).pipe(byteCounter);
	};
	RandomAccessReader.prototype._readStreamForRange = function(start, end) {
		throw new Error("not implemented");
	};
	RandomAccessReader.prototype.read = function(buffer, offset, length, position, callback) {
		var readStream = this.createReadStream({
			start: position,
			end: position + length
		});
		var writeStream = new Writable$2();
		var written = 0;
		writeStream._write = function(chunk, encoding, cb) {
			chunk.copy(buffer, offset + written, 0, chunk.length);
			written += chunk.length;
			cb();
		};
		writeStream.on("finish", callback);
		readStream.on("error", function(error) {
			callback(error);
		});
		readStream.pipe(writeStream);
	};
	RandomAccessReader.prototype.close = function(callback) {
		setImmediate(callback);
	};
	util$6.inherits(RefUnrefFilter, PassThrough);
	function RefUnrefFilter(context) {
		PassThrough.call(this);
		this.context = context;
		this.context.ref();
		this.unreffedYet = false;
	}
	RefUnrefFilter.prototype._flush = function(cb) {
		this.unref();
		cb();
	};
	RefUnrefFilter.prototype.unref = function(cb) {
		if (this.unreffedYet) return;
		this.unreffedYet = true;
		this.context.unref();
	};
	var cp437 = "\0☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼ !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~⌂ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\xA0";
	function decodeBuffer(buffer, isUtf8) {
		if (isUtf8) return buffer.toString("utf8");
		else {
			var result = "";
			for (var i = 0; i < buffer.length; i++) result += cp437[buffer[i]];
			return result;
		}
	}
	function readUInt64LE(buffer, offset) {
		var lower32 = buffer.readUInt32LE(offset);
		return buffer.readUInt32LE(offset + 4) * 4294967296 + lower32;
	}
	var newBuffer;
	if (typeof Buffer.allocUnsafe === "function") newBuffer = function(len) {
		return Buffer.allocUnsafe(len);
	};
	else newBuffer = function(len) {
		return new Buffer(len);
	};
	function installDestroyFn(stream, fn) {
		if (typeof stream.destroy === "function") stream._destroy = function(err, cb) {
			fn();
			if (cb != null) cb(err);
		};
		else stream.destroy = fn;
	}
	function defaultCallback(err) {
		if (err) throw err;
	}
})))();
var ArchiveError = class extends Error {
	status;
	constructor(message, status = 400) {
		super(message);
		this.status = status;
	}
};
/** Stream into an isolated temporary directory; the caller removes it on failure or after installation. */
async function readLocalPackage(archive, filename, directory, limits) {
	if (!(await stat$1(archive)).size) throw new ArchiveError("插件压缩包不能为空");
	const zip = /\.zip$/i.test(filename);
	if (!zip && !/\.(tgz|tar\.gz)$/i.test(filename)) throw new ArchiveError("请选择 ZIP 或 npm 格式的 .tgz / .tar.gz 插件包");
	try {
		await mkdir(directory, { recursive: true });
		const paths = /* @__PURE__ */ new Map();
		const entries = zip ? readZip(archive) : readNpmTar(archive);
		let expanded = 0;
		let count = 0;
		for await (const entry of entries) {
			if (limits && ++count > limits.maxEntries) throw new ArchiveError("插件压缩包文件数超过限制");
			const relative = packagePath(entry.path, entry.type, !zip);
			if (!relative) continue;
			const key = relative.toLowerCase();
			const previous = paths.get(key);
			if (previous?.type === "directory" && entry.type === "file") throw new ArchiveError(`插件压缩包的文件与目录冲突：${relative}`);
			if (previous && (previous.explicit || previous.path !== relative)) throw new ArchiveError(`插件压缩包包含重复路径：${relative}`);
			const parts = relative.split("/");
			while (parts.pop() && parts.length) {
				const parent = parts.join("/");
				const existing = paths.get(parent.toLowerCase());
				if (existing?.type === "file") throw new ArchiveError(`插件压缩包的文件与目录冲突：${relative}`);
				if (existing && existing.path !== parent) throw new ArchiveError(`插件压缩包包含重复路径：${parent}`);
				if (!existing) paths.set(parent.toLowerCase(), {
					path: parent,
					type: "directory",
					explicit: false
				});
			}
			paths.set(key, {
				path: relative,
				type: entry.type,
				explicit: true
			});
			const target = path.join(directory, relative);
			if (entry.type === "directory") await mkdir(target, { recursive: true });
			else {
				await mkdir(path.dirname(target), { recursive: true });
				async function* bounded() {
					for await (const chunk of entry.data) {
						expanded += chunk.length;
						if (limits && expanded > limits.maxBytes) throw new ArchiveError("插件解压大小超过限制");
						yield chunk;
					}
				}
				await pipeline(bounded(), createWriteStream(target, { flags: "wx" }));
			}
		}
		const json = paths.get("package.json");
		if (json?.path !== "package.json" || json.type !== "file") throw new ArchiveError(zip ? "ZIP 顶层必须包含 package.json，不能再套一层文件夹" : "npm 压缩包必须包含 package/package.json");
		const manifest = parseManifest(await readFile(path.join(directory, "package.json")));
		const main = packagePath(resolveMain(manifest, void 0, false), "file");
		const entry = paths.get(main.toLowerCase());
		if (entry?.type !== "file" || entry.path !== main) throw new ArchiveError(`插件压缩包缺少入口文件：${main}，请先构建插件再打包`);
		return {
			manifest,
			directory
		};
	} catch (error) {
		if (error instanceof ArchiveError) throw error;
		if ([
			"ENOSPC",
			"EDQUOT",
			"EACCES",
			"EPERM",
			"EIO"
		].includes(error.code ?? "")) throw error;
		throw new ArchiveError(`插件压缩包无效或已损坏：${error instanceof Error ? error.message : String(error)}`);
	}
}
async function* readZip(archive) {
	const zip = await (0, import_yauzl.openPromise)(archive, {
		strictFileNames: true,
		validateEntrySizes: true
	});
	const closed = new Promise((resolve) => zip.once("close", resolve));
	try {
		for await (const entry of zip.eachEntry()) {
			if (entry.isEncrypted()) throw new ArchiveError("不支持加密的 ZIP 插件包，请先解密后重新打包");
			const mode = entry.externalFileAttributes >>> 16 & 61440;
			if (mode && mode !== 32768 && mode !== 16384) continue;
			if (entry.fileName.endsWith("/") || mode === 16384 || entry.externalFileAttributes & 16) {
				yield {
					path: entry.fileName,
					type: "directory",
					data: empty()
				};
				continue;
			}
			async function* data() {
				const stream = await zip.openReadStreamPromise(entry);
				let size = 0;
				let checksum = 0;
				for await (const chunk of stream) {
					size += chunk.length;
					if (size > entry.uncompressedSize) throw new ArchiveError(`ZIP 文件大小不符：${entry.fileName}`);
					checksum = crc32(chunk, checksum);
					yield chunk;
				}
				if (size !== entry.uncompressedSize || checksum !== entry.crc32) throw new ArchiveError(`ZIP 文件校验失败：${entry.fileName}`);
			}
			yield {
				path: entry.fileName,
				type: "file",
				data: data()
			};
		}
	} finally {
		zip.close();
		await closed;
	}
}
async function* empty() {}
async function* readNpmTar(archive) {
	const input = createReadStream(archive);
	const unzip = createGunzip();
	const decompressing = pipeline(input, unzip);
	decompressing.catch(() => {});
	try {
		yield* readTarStream(unzip);
		await decompressing;
	} finally {
		input.destroy();
		unzip.destroy();
		await decompressing.catch(() => {});
	}
}
/** Keep path handling identical on Windows and Unix, including drive names and alternate data streams. */
function packagePath(name, type, npm = false) {
	let relative = name.replace(/^(\.\/)+/, "");
	if (type === "directory") relative = relative.replace(/\/$/, "");
	if (type === "directory" && (!relative || relative === ".")) return "";
	if (npm) {
		if (relative === "package" && type === "directory") return "";
		if (!relative.startsWith("package/")) throw new ArchiveError(`npm 压缩包中的文件必须位于 package/ 下：${name}`);
		relative = relative.slice(8);
	}
	if (!relative || /[\\:\u0000-\u001f\u007f<>"|?*]/.test(relative) || relative.split("/").some((part) => !part || part === "." || part === ".." || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new ArchiveError(`插件压缩包包含不安全的路径：${name}`);
	return relative;
}
var object = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function parseManifest(data) {
	let manifest;
	try {
		manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
	} catch {
		throw new ArchiveError("package.json 必须是有效的 UTF-8 JSON");
	}
	if (!object(manifest) || !isPackageName(manifest.name) || !isExactVersion(manifest.version)) throw new ArchiveError("package.json 必须包含有效的 npm 包名 name 和完整版本号 version");
	if (!object(manifest.llbot)) throw new ArchiveError("这不是 LuckyLillia 插件：package.json 缺少有效的 llbot 清单");
	for (const field of [
		"dependencies",
		"optionalDependencies",
		"peerDependencies",
		"scripts"
	]) {
		const value = manifest[field];
		if (value === void 0) continue;
		if (!object(value) || Object.entries(value).some(([name, spec]) => typeof spec !== "string" || field !== "scripts" && !isPackageName(name))) throw new ArchiveError(`package.json 的 ${field} 必须是名称到字符串的对象`);
	}
	const peers = manifest.peerDependenciesMeta;
	if (peers !== void 0 && (!object(peers) || Object.entries(peers).some(([name, meta]) => !isPackageName(name) || !object(meta) || meta.optional !== void 0 && typeof meta.optional !== "boolean"))) throw new ArchiveError("package.json 的 peerDependenciesMeta 必须是包名到元数据的对象，optional 必须是布尔值");
	for (const field of ["bundleDependencies", "bundledDependencies"]) {
		const value = manifest[field];
		if (value !== void 0 && typeof value !== "boolean" && (!Array.isArray(value) || !value.every(isPackageName))) throw new ArchiveError(`package.json 的 ${field} 必须是布尔值或包名数组`);
	}
	packagePath(resolveMain(manifest, void 0, true), "file");
	return manifest;
}
//#endregion
//#region src/plugin/host/shared-packages.ts
var shared_packages_exports = /* @__PURE__ */ __exportAll({
	SharedPackages: () => SharedPackages,
	createProcessIpc: () => createProcessIpc,
	packageRoot: () => packageRoot,
	recordPackageSwap: () => recordPackageSwap,
	recoverPackageSwap: () => recoverPackageSwap,
	withPackageRootLock: () => withPackageRootLock
});
var STATE = ".llbot-packages";
var WAIT = 12e4;
var RPC_TIMEOUT = 3e4;
/** Node IPC transport used when this instance runs under llbot-manager.js */
function createProcessIpc() {
	if (!isManaged() || typeof process.send !== "function") return void 0;
	let rpcHandler;
	const pending = /* @__PURE__ */ new Map();
	const send = (message) => {
		if (!process.connected || typeof process.send !== "function") return false;
		process.send(message);
		return true;
	};
	const onMessage = (message) => {
		if (!isManagerMessage(message)) return;
		if (message.type === "pkg:broadcast-result") {
			const waiter = pending.get(message.reqId);
			if (!waiter) return;
			pending.delete(message.reqId);
			clearTimeout(waiter.timer);
			if (message.error !== void 0) waiter.reject(new Error(message.error));
			else waiter.resolve(message.results ?? []);
			return;
		}
		if (message.type === "pkg:rpc") {
			const handler = rpcHandler;
			if (!handler) {
				send({
					type: "pkg:rpc-result",
					reqId: message.reqId,
					error: "实例尚未就绪或已停止"
				});
				return;
			}
			handler(message.action, message.change, message.applied).then((value) => send({
				type: "pkg:rpc-result",
				reqId: message.reqId,
				value
			}), (error) => send({
				type: "pkg:rpc-result",
				reqId: message.reqId,
				error: error instanceof Error ? error.message : String(error)
			}));
		}
	};
	const onDisconnect = () => {
		for (const [reqId, waiter] of pending) {
			pending.delete(reqId);
			clearTimeout(waiter.timer);
			waiter.reject(/* @__PURE__ */ new Error("与实例管理器的 IPC 连接已断开"));
		}
	};
	process.on("message", onMessage);
	process.on("disconnect", onDisconnect);
	return {
		register(id, roots) {
			send({
				type: "pkg:register",
				id,
				roots
			});
		},
		unregister(id) {
			send({
				type: "pkg:unregister",
				id
			});
			onDisconnect();
			process.off("message", onMessage);
			process.off("disconnect", onDisconnect);
		},
		broadcast(senderId, root, action, change, applied) {
			const reqId = randomUUID();
			return new Promise((resolve, reject) => {
				const timer = setTimeout(() => {
					pending.delete(reqId);
					reject(/* @__PURE__ */ new Error("实例管理器未响应插件协调请求"));
				}, 35e3);
				timer.unref?.();
				pending.set(reqId, {
					resolve,
					reject,
					timer
				});
				if (!send({
					type: "pkg:broadcast",
					reqId,
					senderId,
					root,
					action,
					change,
					applied
				})) {
					pending.delete(reqId);
					clearTimeout(timer);
					reject(/* @__PURE__ */ new Error("与实例管理器的 IPC 连接已断开"));
				}
			});
		},
		onRpc(handler) {
			rpcHandler = handler;
			return () => {
				if (rpcHandler === handler) rpcHandler = void 0;
			};
		}
	};
}
function semaphore(root) {
	const digest = createHash("sha256").update(root).digest();
	return process.platform === "win32" ? `\\\\.\\pipe\\llbot-packages-${digest.toString("hex")}` : 2e4 + digest.readUInt32BE(0) % 2e4;
}
async function environmentIdentity() {
	if (process.platform !== "linux") return `${process.platform}:${hostname()}`;
	const [boot, pid, network] = await Promise.all([
		readFile("/proc/sys/kernel/random/boot_id", "utf8"),
		readlink("/proc/self/ns/pid"),
		readlink("/proc/self/ns/net")
	]);
	return `${boot.trim()}:${pid}:${network}`;
}
/** The same user's readonly readers must be discoverable by writable peers without writing the package root. */
function localPeerDirectory(root) {
	return path.join(writableTmpDir(), "llbot-plugin-peers", createHash("sha256").update(root).digest("hex"));
}
/** Resolve aliases before grouping. Packages in the same physical directory have one writer. */
async function packageRoot(root) {
	await mkdir(root, { recursive: true });
	const canonical = await realpath(root);
	return process.platform === "win32" ? canonical.toLowerCase() : canonical;
}
/**
* A kernel-held local semaphore, released even on SIGKILL. Port collisions only serialize unrelated roots;
* they never allow two writers. No stale PID/heartbeat is used to evict a live owner. Loopback only.
* Unlike Unix socket files this has no stale-unlink race after an unclean process exit.
*/
async function withPackageRootLock(root, task, timeout = WAIT) {
	const endpoint = semaphore(await packageRoot(root));
	const deadline = Date.now() + timeout;
	for (;;) {
		const server = net.createServer((socket) => socket.destroy());
		const error = await new Promise((resolve) => {
			server.once("error", resolve);
			if (typeof endpoint === "string") server.listen(endpoint, () => resolve(void 0));
			else server.listen({
				host: "127.0.0.1",
				port: endpoint,
				exclusive: true
			}, () => resolve(void 0));
		});
		if (!error) {
			server.unref();
			try {
				return await task();
			} finally {
				await new Promise((resolve) => server.close(() => resolve()));
			}
		}
		server.close();
		if (error.code !== "EADDRINUSE") throw error;
		if (Date.now() >= deadline) throw new Error(`插件目录正在被另一个实例操作，或本机协调端点被占用：${root}`);
		await setTimeout$1(50);
	}
}
async function json(file) {
	try {
		return JSON.parse(await readFile(file, "utf8"));
	} catch (error) {
		if (error.code === "ENOENT") return;
		throw error;
	}
}
async function save(file, value) {
	await mkdir(path.dirname(file), { recursive: true });
	const temporary = `${file}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, JSON.stringify(value), { mode: 384 });
		await rename(temporary, file);
	} finally {
		await rm(temporary, { force: true }).catch(() => {});
	}
}
function isProcessAlive(pid) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return error.code !== "ESRCH";
	}
}
function request(peer, call, timeout = RPC_TIMEOUT) {
	return new Promise((resolve, reject) => {
		const socket = net.connect({
			host: "127.0.0.1",
			port: peer.port
		});
		socket.setEncoding("utf8");
		let buffer = "";
		let done = false;
		const finish = (error, value) => {
			if (done) return;
			done = true;
			socket.destroy();
			error ? reject(error) : resolve(value);
		};
		socket.setTimeout(timeout, () => finish(/* @__PURE__ */ new Error(`${peer.instance} (pid ${peer.pid}) 未响应插件协调请求`)));
		socket.on("error", finish);
		socket.on("end", () => finish(/* @__PURE__ */ new Error(`${peer.instance} 在插件协调期间断开连接`)));
		socket.on("connect", () => socket.write(JSON.stringify({
			...call,
			secret: peer.secret
		}) + "\n"));
		socket.on("data", (chunk) => {
			buffer += chunk.toString();
			if (buffer.length > 1048576) return finish(/* @__PURE__ */ new Error("插件协调消息过大"));
			if (!buffer.includes("\n")) return;
			try {
				const reply = JSON.parse(buffer.slice(0, buffer.indexOf("\n")));
				finish(reply.error ? new Error(reply.error) : void 0, reply.value);
			} catch (error) {
				finish(error);
			}
		});
	});
}
/**
* Every PluginService participates, including instances with Market and development HMR disabled.
* The root lock covers registration, recovery, package changes and cleanup. The private RPC barrier
* stops existing consumers before the filesystem swap. Results belong to each instance's own config.
*/
var SharedPackages = class {
	options;
	id = randomUUID();
	secret = randomUUID();
	roots = [];
	environment = "";
	server;
	peer;
	ipc;
	disposeRpc;
	timer;
	closing = false;
	finished = /* @__PURE__ */ new Map();
	requests = /* @__PURE__ */ new Map();
	operations = /* @__PURE__ */ new Set();
	readonlyRoots = /* @__PURE__ */ new Set();
	constructor(options) {
		this.options = options;
		this.ipc = options.ipc === null ? void 0 : options.ipc ?? createProcessIpc();
	}
	async initialize(task) {
		this.roots = [...new Set(await Promise.all(this.options.roots.map(packageRoot)))].sort();
		this.environment = await environmentIdentity();
		if (this.ipc) this.disposeRpc = this.ipc.onRpc((action, change, applied) => this.receive({
			secret: this.secret,
			action,
			change,
			applied
		}));
		else {
			this.server = net.createServer((socket) => {
				socket.setEncoding("utf8");
				let buffer = "";
				socket.setTimeout(RPC_TIMEOUT, () => socket.destroy());
				socket.on("error", () => {});
				socket.on("data", (chunk) => {
					buffer += chunk.toString();
					if (buffer.length > 1048576) return socket.destroy();
					if (!buffer.includes("\n")) return;
					socket.removeAllListeners("data");
					let call;
					try {
						call = JSON.parse(buffer.slice(0, buffer.indexOf("\n")));
					} catch {
						return socket.destroy();
					}
					if (call.secret !== this.secret) return socket.destroy();
					this.receive(call).then((value) => socket.end(JSON.stringify({ value }) + "\n"), (error) => socket.end(JSON.stringify({ error: String(error instanceof Error ? error.message : error) }) + "\n"));
				});
			});
			await new Promise((resolve, reject) => {
				this.server.once("error", reject);
				this.server.listen({
					host: "127.0.0.1",
					port: 0
				}, resolve);
			});
			this.server.unref();
			this.peer = {
				id: this.id,
				secret: this.secret,
				instance: this.options.instance,
				pid: process.pid,
				host: hostname(),
				environment: this.environment,
				port: this.server.address().port
			};
		}
		const lockRoots = [...new Map(this.roots.map((root) => [semaphore(root), root])).entries()].sort(([a], [b]) => String(a).localeCompare(String(b))).map(([, root]) => root);
		const enter = async (index) => {
			if (index < lockRoots.length) return withPackageRootLock(lockRoots[index], () => enter(index + 1));
			for (const root of this.roots) {
				if (this.ipc) {
					const probe = path.join(root, STATE, `.probe-${this.id}`);
					try {
						await mkdir(path.join(root, STATE), { recursive: true });
						await writeFile(probe, "");
						await rm(probe, { force: true }).catch(() => {});
					} catch (error) {
						if (![
							"EROFS",
							"EACCES",
							"EPERM",
							"ENOTDIR"
						].includes(error.code ?? "")) throw error;
						this.readonlyRoots.add(root);
						this.options.warn(`插件目录进入只读模式，可加载但不能安装、更新或卸载：${root}`);
					}
				} else {
					const local = localPeerDirectory(root);
					await mkdir(local, {
						recursive: true,
						mode: 448
					});
					await save(path.join(local, `${this.id}.json`), this.peer);
					try {
						await save(path.join(root, STATE, "peers", `${this.id}.json`), this.peer);
					} catch (error) {
						if (![
							"EROFS",
							"EACCES",
							"EPERM",
							"ENOTDIR"
						].includes(error.code ?? "")) throw error;
						this.readonlyRoots.add(root);
						this.options.warn(`插件目录进入只读模式，可加载但不能安装、更新或卸载：${root}`);
					}
				}
				if (this.readonlyRoots.has(root)) {
					if (existsSync(path.join(root, STATE, "pending.json")) || existsSync(path.join(root, STATE, "swap.json"))) throw new Error(`只读插件目录有未完成的替换，请先由有写权限的实例恢复：${root}`);
				} else await this.recover(root);
			}
			this.ipc?.register(this.id, this.roots);
			await task();
		};
		try {
			await enter(0);
		} catch (error) {
			await this.close();
			throw error;
		}
		this.timer = setInterval(() => {
			if (this.closing) return;
			for (const root of this.roots) {
				if (this.readonlyRoots.has(root)) continue;
				if (!existsSync(path.join(root, STATE, "pending.json"))) continue;
				withPackageRootLock(root, () => this.recover(root), 0).catch(() => {});
			}
		}, 1e3);
		this.timer.unref();
	}
	async close() {
		this.closing = true;
		if (this.timer) clearInterval(this.timer);
		await Promise.allSettled([...this.operations, ...this.requests.values()]);
		if (this.ipc) {
			this.ipc.unregister(this.id);
			this.disposeRpc?.();
			this.disposeRpc = void 0;
		} else {
			for (const root of this.roots) {
				await rm(path.join(root, STATE, "peers", `${this.id}.json`), { force: true }).catch(() => {});
				await rm(path.join(localPeerDirectory(root), `${this.id}.json`), { force: true }).catch(() => {});
			}
			this.server?.close();
		}
	}
	writable(root) {
		const normalized = process.platform === "win32" ? path.resolve(root).toLowerCase() : path.resolve(root);
		return !this.readonlyRoots.has(normalized);
	}
	async exclusive(root, task) {
		if (this.closing) throw new Error("实例正在停止");
		const canonical = await packageRoot(root);
		if (!this.roots.includes(canonical)) throw new Error("插件目录未登记到跨实例协调服务");
		if (this.readonlyRoots.has(canonical)) throw new Error(`插件目录处于只读模式，无法安装、更新或卸载：${root}`);
		const operation = withPackageRootLock(canonical, async () => {
			if (this.closing) throw new Error("实例正在停止");
			await this.recover(canonical);
			return task();
		});
		this.operations.add(operation);
		try {
			return await operation;
		} finally {
			this.operations.delete(operation);
		}
	}
	/** Called inside exclusive(), after downloads are prepared and before any installed files move. */
	async change(input, apply) {
		const root = await packageRoot(input.root);
		const change = {
			...input,
			root,
			id: randomUUID(),
			initiator: this.id
		};
		const peers = await this.peers(root);
		const pending = {
			change,
			applied: false,
			peers
		};
		const file = path.join(root, STATE, "pending.json");
		await save(file, pending);
		let value;
		try {
			const tasks = peers.map((peer) => request(peer, {
				action: "prepare",
				change
			}));
			if (this.ipc) tasks.unshift(this.receive({
				secret: this.secret,
				action: "prepare",
				change
			}), this.ipc.broadcast(this.id, root, "prepare", change));
			const failed = (await Promise.allSettled(tasks)).find((result) => result.status === "rejected");
			if (failed) throw failed.reason;
			value = await apply();
			pending.applied = true;
			await save(file, pending);
		} catch (error) {
			await recoverPackageSwap(root);
			await this.finish(pending).catch(this.options.warn);
			throw error;
		}
		const instances = await this.finish(pending);
		return {
			value,
			instances
		};
	}
	receive(call) {
		if (call.action === "ping") return Promise.resolve(this.id);
		const change = call.change;
		if (!change || !this.roots.includes(change.root)) return Promise.reject(/* @__PURE__ */ new Error("未知插件协调目录"));
		const key = `${change.id}:${call.action}`;
		const previous = this.requests.get(key);
		if (previous) return previous;
		const pending = (async () => {
			if (call.action === "prepare") {
				if (this.closing) throw new Error("实例正在停止");
				if (this.readonlyRoots.has(change.root)) throw new Error(`实例 ${this.options.instance} 正以只读模式使用插件目录，请先停止此实例后再更新`);
				await this.options.prepare(change);
				return;
			}
			const cached = this.finished.get(change.id);
			if (cached) return cached;
			await this.requests.get(`${change.id}:prepare`)?.catch(() => {});
			const result = {
				instance: this.options.instance,
				pid: process.pid,
				...await this.options.finish(change, !!call.applied)
			};
			this.finished.set(change.id, result);
			if (this.finished.size > 100) this.finished.delete(this.finished.keys().next().value);
			return result;
		})();
		this.requests.set(key, pending);
		pending.finally(() => {
			if (call.action === "finish") {
				this.requests.delete(key);
				this.requests.delete(`${change.id}:prepare`);
			}
		}).catch(() => {});
		return pending;
	}
	async peerFiles(root) {
		const files = [];
		for (const dir of [path.join(root, STATE, "peers"), localPeerDirectory(root)]) for (const name of await readdir(dir).catch((error) => {
			if (["ENOENT", "ENOTDIR"].includes(error.code)) return [];
			throw error;
		})) if (name.endsWith(".json")) files.push(path.join(dir, name));
		return files;
	}
	async removePeerFiles(root, id, file) {
		if (file) await rm(file, { force: true }).catch(() => {});
		await rm(path.join(localPeerDirectory(root), `${id}.json`), { force: true }).catch(() => {});
		await rm(path.join(root, STATE, "peers", `${id}.json`), { force: true }).catch(() => {});
	}
	/** Fast local cleanup for peers whose OS process is already gone, avoiding stale file buildup across restarts. */
	async pruneExitedPeers(root) {
		const seen = /* @__PURE__ */ new Set();
		for (const file of await this.peerFiles(root)) {
			const peer = await json(file).catch(() => void 0);
			if (!peer || peer.id === this.id || seen.has(peer.id)) continue;
			seen.add(peer.id);
			if (peer.host !== hostname() || peer.environment !== this.environment) continue;
			if (!isProcessAlive(peer.pid)) await this.removePeerFiles(root, peer.id, file);
		}
	}
	async peers(root) {
		const peers = [];
		const seen = /* @__PURE__ */ new Set();
		for (const file of await this.peerFiles(root)) {
			const peer = await json(file);
			if (!peer) continue;
			if (seen.has(peer.id)) continue;
			seen.add(peer.id);
			if (peer.host !== hostname() || peer.environment !== this.environment) throw new Error("插件目录仍登记了其他主机的实例；请停止原环境并清理其登记后重试，跨容器请使用独立插件目录");
			if (!isProcessAlive(peer.pid)) {
				await this.removePeerFiles(root, peer.id, file);
				continue;
			}
			try {
				if (await request(peer, { action: "ping" }, 3e3) !== peer.id) throw new Error("插件协调端点身份不匹配");
				peers.push(peer);
			} catch (error) {
				if (!(error?.code === "ECONNREFUSED") && isProcessAlive(peer.pid)) throw error;
				await this.removePeerFiles(root, peer.id, file);
			}
		}
		return peers;
	}
	async finish(pending) {
		const unmanaged = await Promise.all(pending.peers.map(async (peer) => {
			try {
				return await request(peer, {
					action: "finish",
					change: pending.change,
					applied: pending.applied
				});
			} catch (error) {
				return {
					instance: peer.instance,
					pid: peer.pid,
					status: "failed",
					reason: String(error instanceof Error ? error.message : error)
				};
			}
		}));
		let instances = unmanaged;
		if (this.ipc) {
			const [selfResult, managedResults] = await Promise.all([(async () => {
				try {
					return await this.receive({
						secret: this.secret,
						action: "finish",
						change: pending.change,
						applied: pending.applied
					});
				} catch (error) {
					return {
						instance: this.options.instance,
						pid: process.pid,
						status: "failed",
						reason: String(error instanceof Error ? error.message : error)
					};
				}
			})(), this.ipc.broadcast(this.id, pending.change.root, "finish", pending.change, pending.applied).catch((error) => [{
				instance: "manager",
				pid: 0,
				status: "failed",
				reason: String(error instanceof Error ? error.message : error)
			}])]);
			instances = [
				selfResult,
				...managedResults,
				...unmanaged
			];
		}
		await save(path.join(pending.change.root, STATE, "last.json"), {
			...pending,
			instances,
			at: Date.now()
		});
		if (!instances.some((item) => item.status === "failed" && !item.entries)) await rm(path.join(pending.change.root, STATE, "pending.json"), { force: true });
		for (const item of instances) if (item.status === "failed") this.options.warn(`${item.instance}: ${item.reason}`);
		return instances;
	}
	async recover(root) {
		await recoverPackageSwap(root);
		await cleanupRemovedPackages(root);
		await this.pruneExitedPeers(root);
		const pending = await json(path.join(root, STATE, "pending.json"));
		if (!pending) return;
		const target = scannedPackagePath(root, pending.change.directory ?? pending.change.name);
		if (!pending.applied) {
			if (pending.change.kind === "uninstall") pending.applied = !await lstat(target).catch((error) => {
				if (error.code === "ENOENT") return void 0;
				throw error;
			});
			else pending.applied = (await json(path.join(target, "package.json")))?.version === pending.change.manifest?.version;
		}
		const live = await this.peers(root);
		pending.peers = pending.peers.filter((peer) => live.some((item) => item.id === peer.id));
		if ((await this.finish(pending)).some((item) => item.status === "failed" && !item.entries)) throw new Error("上次共享插件更新尚未完成实例同步，请检查实例日志");
	}
};
/** Installer's tiny rename journal; only read/written while holding the root semaphore. */
async function recordPackageSwap(root, target, scratch, old) {
	await save(path.join(root, STATE, "swap.json"), {
		target,
		scratch,
		old
	});
}
async function recoverPackageSwap(root) {
	const file = path.join(root, STATE, "swap.json");
	const journal = await json(file);
	if (!journal) return;
	for (const value of [
		journal.target,
		journal.scratch,
		journal.old
	].filter(Boolean)) {
		const relative = path.relative(root, value);
		if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("Invalid plugin replacement recovery path");
	}
	if (!existsSync(journal.target) && journal.old && existsSync(journal.old)) await rename(journal.old, journal.target);
	if (existsSync(journal.target)) {
		await rm(journal.scratch, {
			recursive: true,
			force: true
		}).catch(() => {});
		if (journal.old) await rm(journal.old, {
			recursive: true,
			force: true
		}).catch(() => {});
	}
	await rm(file, { force: true });
}
//#endregion
//#region src/plugin/internal/tool/market/installer.ts
var gunzipAsync = promisify(gunzip);
/** Prefix of the installer's own directories in the plugin root; the scanner and the watcher skip dot names */
var SCRATCH = ".market-";
var MAX_DEPTH = 64;
var DOWNLOADS = 8;
var PACKAGE_NAME = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;
/**
* Installs plugin packages from a registry into a plugin root, the way npm would lay them out, without npm: the
* bot ships a bare node. Lifecycle scripts never run. Packages the host shares with every plugin (`shared`: cordis,
* the SDK, ...) are left out, the module hook resolves them to the host's copy anyway.
*/
var Installer = class Installer {
	registry;
	root;
	shared;
	constructor(registry, root, shared) {
		this.registry = registry;
		this.root = root;
		this.shared = shared;
	}
	static validName(name) {
		return PACKAGE_NAME.test(name);
	}
	/** Where a package goes, or undefined for a name that is no package name */
	target(name) {
		if (!Installer.validName(name)) return;
		const target = path.resolve(this.root, name);
		return isInside(this.root, target) ? target : void 0;
	}
	/** Lays `main` and its dependencies out in a scratch directory, then swaps it in for what was there. */
	async install(source, replace = (apply) => apply(), onProgress) {
		const main = source.manifest;
		const target = this.target(main.name);
		if (!target) throw new Error(`invalid package name ${main.name}`);
		await this.assertReal(target);
		onProgress?.({
			phase: "planning",
			detail: "正在解析依赖…"
		});
		const { root, skipped } = await this.plan(source, (count) => {
			onProgress?.({
				phase: "planning",
				detail: `正在解析依赖（已发现 ${count} 个）…`
			});
		});
		await mkdir(this.root, { recursive: true });
		const scratch = this.scratch();
		try {
			const nodes = layout(root, scratch);
			const totalNodes = nodes.length;
			const fractions = new Float64Array(totalNodes);
			let completed = 0;
			const emitDownload = (detail, percent) => {
				if (!onProgress) return;
				if (percent !== void 0) {
					onProgress({
						phase: "downloading",
						percent,
						detail
					});
					return;
				}
				let sum = 0;
				for (let i = 0; i < totalNodes; i++) sum += fractions[i];
				onProgress({
					phase: "downloading",
					percent: Math.min(92, Math.max(5, Math.round(sum / totalNodes * 87) + 5)),
					detail
				});
			};
			if (totalNodes === 1 && nodes[0].node.source.directory === void 0) emitDownload("正在下载插件包…", 5);
			else if (totalNodes > 1) emitDownload(`下载并解压依赖 0/${totalNodes}`, 5);
			const extract = async ({ node, dir }, index) => {
				if (node.source.directory !== void 0) {
					await renamePackage(node.source.directory, dir);
					fractions[index] = 1;
					completed++;
					if (totalNodes > 1) emitDownload(`下载并解压依赖 ${completed}/${totalNodes}`);
					return;
				}
				const tarball = node.source.tarball ?? await this.registry.tarball(node.source.manifest, void 0, (loaded, total) => {
					if (totalNodes === 1) {
						if (total && total > 0) {
							const ratio = Math.min(1, loaded / total);
							emitDownload(`下载中 ${formatBytes(loaded)} / ${formatBytes(total)}`, Math.min(88, Math.max(5, Math.round(ratio * 85) + 3)));
						} else emitDownload(`下载中 ${formatBytes(loaded)}`);
					} else if (total && total > 0) {
						fractions[index] = Math.min(.85, loaded / total * .85);
						emitDownload(`下载并解压依赖 ${completed}/${totalNodes}`);
					}
				});
				if (totalNodes === 1) emitDownload("正在解压插件包…", 90);
				const tar = await gunzipAsync(tarball);
				await extractPackage(tar, dir);
				fractions[index] = 1;
				completed++;
				if (totalNodes > 1) emitDownload(`下载并解压依赖 ${completed}/${totalNodes}`);
			};
			await extract(nodes[0], 0);
			await mapLimit(nodes.slice(1).map((entry, idx) => ({
				entry,
				index: idx + 1
			})), DOWNLOADS, ({ entry, index }) => extract(entry, index));
			onProgress?.({
				phase: "installing",
				percent: 95,
				detail: "正在写入并加载…"
			});
			await replace(() => this.swap(scratch, target));
			return {
				name: main.name,
				version: main.version,
				scripts: [...new Set(nodes.filter(({ node }) => hasScripts(node.source.manifest)).map(({ node }) => node.source.manifest.name))],
				skipped,
				packages: nodes.length
			};
		} finally {
			await rm(scratch, {
				recursive: true,
				force: true
			}).catch(() => {});
		}
	}
	/** Moves the package away before deleting it, so a file held open fails the call before anything is lost. */
	async uninstall(name) {
		const target = this.target(name);
		if (!target) throw new Error(`invalid package name ${name}`);
		await this.assertReal(target);
		if (!existsSync(target)) return;
		const away = this.scratch();
		await renamePackage(target, away).catch((e) => {
			throw busy(e, name);
		});
		await rm(away, {
			recursive: true,
			force: true
		}).catch(() => {});
		const scope = path.dirname(target);
		if (scope !== this.root && !(await readdir(scope)).length) await rm(scope, {
			recursive: true,
			force: true
		}).catch(() => {});
	}
	/** What a crash in the middle of an install left behind */
	async cleanup() {
		if (!existsSync(this.root)) return;
		await recoverPackageSwap(this.root);
		for (const name of await readdir(this.root)) if (name.startsWith(SCRATCH)) await rm(path.join(this.root, name), {
			recursive: true,
			force: true
		}).catch(() => {});
	}
	/**
	* npm's tree, kept simple: a dependency goes to the plugin's own node_modules unless a different version is there
	* already, then under the package that needs it. That never shadows what an earlier package resolved: a node's
	* children are all placed before any of its descendants look them up.
	*/
	async plan(source, onDiscovered) {
		const root = {
			alias: source.manifest.name,
			source,
			children: /* @__PURE__ */ new Map()
		};
		const skipped = [];
		const queue = [root];
		let discovered = 0;
		const documents = /* @__PURE__ */ new Map();
		const packument = (name) => {
			let document = documents.get(name);
			if (!document) {
				document = this.registry.packument(name, false, void 0, "install");
				document.catch(() => {});
				documents.set(name, document);
			}
			return document;
		};
		const prefetch = (manifest) => {
			for (const dep of dependenciesOf(manifest)) {
				if (this.shared.has(dep.alias)) continue;
				try {
					packument(parseSpec(dep.alias, dep.spec).name);
				} catch {}
			}
		};
		prefetch(source.manifest);
		for (let node = queue.shift(); node; node = queue.shift()) {
			const manifest = node.source.manifest;
			if (depthOf(node) > MAX_DEPTH) throw new Error(`dependencies nest too deep at ${manifest.name}`);
			for (const dep of dependenciesOf(manifest)) {
				if (this.shared.has(dep.alias)) continue;
				let spec;
				try {
					spec = parseSpec(dep.alias, dep.spec);
				} catch (e) {
					if (dep.optional) {
						skipped.push(dep.alias);
						continue;
					}
					throw e;
				}
				const existing = lookup(node, dep.alias);
				if (existing && existing.source.manifest.name === spec.name && matches(existing.source.manifest.version, spec.range)) continue;
				const version = await packument(spec.name).then((document) => pickVersion(document, spec.range) ?? this.registry.packument(spec.name, false, (document) => !!pickVersion(document, spec.range), "install").then((document) => pickVersion(document, spec.range))).catch((e) => {
					if (dep.optional) return void 0;
					throw e;
				});
				if (!version || !fitsPlatform(version)) {
					if (dep.optional) {
						skipped.push(dep.alias);
						continue;
					}
					if (!version) throw new Error(`${manifest.name} needs ${spec.name}@${spec.range}, which has no matching version`);
					throw new Error(`${manifest.name} needs ${spec.name}@${version.version}, which is not made for ${process.platform}-${process.arch}`);
				}
				const child = {
					alias: dep.alias,
					source: { manifest: version },
					children: /* @__PURE__ */ new Map()
				};
				const parent = existing ? node : root;
				child.parent = parent;
				parent.children.set(dep.alias, child);
				queue.push(child);
				discovered++;
				if (onDiscovered && (discovered <= 5 || discovered % 5 === 0)) onDiscovered(discovered);
				prefetch(version);
			}
		}
		return {
			root,
			skipped
		};
	}
	async swap(scratch, target) {
		await mkdir(path.dirname(target), { recursive: true });
		const old = existsSync(target) ? this.scratch() : void 0;
		await recordPackageSwap(this.root, target, scratch, old);
		if (old) await renamePackage(target, old).catch((e) => {
			throw busy(e, path.basename(target));
		});
		try {
			await renamePackage(scratch, target);
		} catch (e) {
			if (old) await renamePackage(old, target).catch(() => {});
			throw busy(e, path.basename(target));
		}
		await recoverPackageSwap(this.root);
	}
	/** A link (a plugin under development, say) is the user's own: the market neither replaces nor deletes it */
	async assertReal(target) {
		if ((await lstat(target).catch(() => void 0))?.isSymbolicLink()) throw new Error(`${target} is a link; the market leaves linked packages alone`);
		const scope = path.dirname(target);
		if (scope !== this.root && (await lstat(scope).catch(() => void 0))?.isSymbolicLink()) throw new Error(`${scope} is a link; the market leaves linked packages alone`);
	}
	scratch() {
		return path.join(this.root, `${SCRATCH}${randomBytes(4).toString("hex")}`);
	}
};
/** Windows scanners can briefly hold newly extracted files. Persistent locks still fail without replacing the package. */
async function renamePackage(source, target) {
	for (let attempt = 0;; attempt++) try {
		await rename(source, target);
		return;
	} catch (error) {
		if (process.platform !== "win32" || attempt >= 5 || ![
			"EPERM",
			"EACCES",
			"EBUSY"
		].includes(error.code ?? "")) throw error;
		await setTimeout$1(50 * 2 ** attempt);
	}
}
function busy(error, name) {
	const code = error.code;
	if (code === "EPERM" || code === "EBUSY" || code === "EACCES") return /* @__PURE__ */ new Error(`${name} has files in use (a native module, most likely); restart the bot and try again`);
	return error;
}
function dependenciesOf(manifest) {
	const bundle = manifest.bundleDependencies ?? manifest.bundledDependencies;
	const bundled = new Set(bundle === true ? [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.optionalDependencies ?? {})] : Array.isArray(bundle) ? bundle : []);
	const deps = /* @__PURE__ */ new Map();
	const plugins = new Set(Object.keys(manifest.llbot?.dependencies ?? {}));
	for (const [alias, spec] of Object.entries(manifest.peerDependencies ?? {})) if (manifest.peerDependenciesMeta?.[alias]?.optional !== true) deps.set(alias, {
		alias,
		spec,
		optional: false
	});
	for (const [alias, spec] of Object.entries(manifest.dependencies ?? {})) deps.set(alias, {
		alias,
		spec,
		optional: false
	});
	for (const [alias, spec] of Object.entries(manifest.optionalDependencies ?? {})) deps.set(alias, {
		alias,
		spec,
		optional: true
	});
	return [...deps.values()].filter((dep) => !bundled.has(dep.alias) && !plugins.has(dep.alias));
}
function lookup(node, alias) {
	for (let current = node; current; current = current.parent) {
		const found = current.children.get(alias);
		if (found) return found;
		if (current.alias === alias) return current;
	}
}
function depthOf(node) {
	let depth = 0;
	for (let current = node.parent; current; current = current.parent) depth++;
	return depth;
}
function layout(root, dir) {
	const result = [{
		node: root,
		dir
	}];
	for (const child of root.children.values()) result.push(...layout(child, path.join(dir, "node_modules", child.alias)));
	return result;
}
function hasScripts(manifest) {
	if (manifest.hasInstallScript) return true;
	const scripts = manifest.scripts ?? {};
	return !!(scripts.preinstall || scripts.install || scripts.postinstall);
}
function fitsPlatform(manifest, platform = process.platform, arch = process.arch) {
	return fits(manifest.os, platform) && fits(manifest.cpu, arch) && (platform !== "linux" || fits(manifest.libc, libc()));
}
/** npm's `os` / `cpu` / `libc` lists: names, or `!name` to exclude one */
function fits(list, value) {
	if (!Array.isArray(list) || !list.length) return true;
	if (list.includes(`!${value}`)) return false;
	const allowed = list.filter((item) => !item.startsWith("!"));
	return !allowed.length || allowed.includes(value);
}
var libcName;
function libc() {
	libcName ??= (process.report?.getReport())?.header?.glibcVersionRuntime ? "glibc" : "musl";
	return libcName;
}
function formatBytes(bytes) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
/** Stops at the first failure, but only rejects once the tasks under way are done: the caller deletes their directory */
async function mapLimit(items, limit, task) {
	let next = 0;
	let failed = false;
	const rejected = (await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (!failed && next < items.length) try {
			await task(items[next++]);
		} catch (e) {
			failed = true;
			throw e;
		}
	}))).find((worker) => worker.status === "rejected");
	if (rejected) throw rejected.reason;
}
//#endregion
//#region node_modules/busboy/lib/utils.js
var require_utils$2 = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	function parseContentType(str) {
		if (str.length === 0) return;
		const params = Object.create(null);
		let i = 0;
		for (; i < str.length; ++i) {
			const code = str.charCodeAt(i);
			if (TOKEN[code] !== 1) {
				if (code !== 47 || i === 0) return;
				break;
			}
		}
		if (i === str.length) return;
		const type = str.slice(0, i).toLowerCase();
		const subtypeStart = ++i;
		for (; i < str.length; ++i) if (TOKEN[str.charCodeAt(i)] !== 1) {
			if (i === subtypeStart) return;
			if (parseContentTypeParams(str, i, params) === void 0) return;
			break;
		}
		if (i === subtypeStart) return;
		return {
			type,
			subtype: str.slice(subtypeStart, i).toLowerCase(),
			params
		};
	}
	function parseContentTypeParams(str, i, params) {
		while (i < str.length) {
			for (; i < str.length; ++i) {
				const code = str.charCodeAt(i);
				if (code !== 32 && code !== 9) break;
			}
			if (i === str.length) break;
			if (str.charCodeAt(i++) !== 59) return;
			for (; i < str.length; ++i) {
				const code = str.charCodeAt(i);
				if (code !== 32 && code !== 9) break;
			}
			if (i === str.length) return;
			let name;
			const nameStart = i;
			for (; i < str.length; ++i) {
				const code = str.charCodeAt(i);
				if (TOKEN[code] !== 1) {
					if (code !== 61) return;
					break;
				}
			}
			if (i === str.length) return;
			name = str.slice(nameStart, i);
			++i;
			if (i === str.length) return;
			let value = "";
			let valueStart;
			if (str.charCodeAt(i) === 34) {
				valueStart = ++i;
				let escaping = false;
				for (; i < str.length; ++i) {
					const code = str.charCodeAt(i);
					if (code === 92) {
						if (escaping) {
							valueStart = i;
							escaping = false;
						} else {
							value += str.slice(valueStart, i);
							escaping = true;
						}
						continue;
					}
					if (code === 34) {
						if (escaping) {
							valueStart = i;
							escaping = false;
							continue;
						}
						value += str.slice(valueStart, i);
						break;
					}
					if (escaping) {
						valueStart = i - 1;
						escaping = false;
					}
					if (QDTEXT[code] !== 1) return;
				}
				if (i === str.length) return;
				++i;
			} else {
				valueStart = i;
				for (; i < str.length; ++i) if (TOKEN[str.charCodeAt(i)] !== 1) {
					if (i === valueStart) return;
					break;
				}
				value = str.slice(valueStart, i);
			}
			name = name.toLowerCase();
			if (params[name] === void 0) params[name] = value;
		}
		return params;
	}
	function parseDisposition(str, defDecoder) {
		if (str.length === 0) return;
		const params = Object.create(null);
		let i = 0;
		for (; i < str.length; ++i) if (TOKEN[str.charCodeAt(i)] !== 1) {
			if (parseDispositionParams(str, i, params, defDecoder) === void 0) return;
			break;
		}
		return {
			type: str.slice(0, i).toLowerCase(),
			params
		};
	}
	function parseDispositionParams(str, i, params, defDecoder) {
		while (i < str.length) {
			for (; i < str.length; ++i) {
				const code = str.charCodeAt(i);
				if (code !== 32 && code !== 9) break;
			}
			if (i === str.length) break;
			if (str.charCodeAt(i++) !== 59) return;
			for (; i < str.length; ++i) {
				const code = str.charCodeAt(i);
				if (code !== 32 && code !== 9) break;
			}
			if (i === str.length) return;
			let name;
			const nameStart = i;
			for (; i < str.length; ++i) {
				const code = str.charCodeAt(i);
				if (TOKEN[code] !== 1) {
					if (code === 61) break;
					return;
				}
			}
			if (i === str.length) return;
			let value = "";
			let valueStart;
			let charset;
			name = str.slice(nameStart, i);
			if (name.charCodeAt(name.length - 1) === 42) {
				const charsetStart = ++i;
				for (; i < str.length; ++i) {
					const code = str.charCodeAt(i);
					if (CHARSET[code] !== 1) {
						if (code !== 39) return;
						break;
					}
				}
				if (i === str.length) return;
				charset = str.slice(charsetStart, i);
				++i;
				for (; i < str.length; ++i) if (str.charCodeAt(i) === 39) break;
				if (i === str.length) return;
				++i;
				if (i === str.length) return;
				valueStart = i;
				let encode = 0;
				for (; i < str.length; ++i) {
					const code = str.charCodeAt(i);
					if (EXTENDED_VALUE[code] !== 1) {
						if (code === 37) {
							let hexUpper;
							let hexLower;
							if (i + 2 < str.length && (hexUpper = HEX_VALUES[str.charCodeAt(i + 1)]) !== -1 && (hexLower = HEX_VALUES[str.charCodeAt(i + 2)]) !== -1) {
								const byteVal = (hexUpper << 4) + hexLower;
								value += str.slice(valueStart, i);
								value += String.fromCharCode(byteVal);
								i += 2;
								valueStart = i + 1;
								if (byteVal >= 128) encode = 2;
								else if (encode === 0) encode = 1;
								continue;
							}
							return;
						}
						break;
					}
				}
				value += str.slice(valueStart, i);
				value = convertToUTF8(value, charset, encode);
				if (value === void 0) return;
			} else {
				++i;
				if (i === str.length) return;
				if (str.charCodeAt(i) === 34) {
					valueStart = ++i;
					let escaping = false;
					for (; i < str.length; ++i) {
						const code = str.charCodeAt(i);
						if (code === 92) {
							if (escaping) {
								valueStart = i;
								escaping = false;
							} else {
								value += str.slice(valueStart, i);
								escaping = true;
							}
							continue;
						}
						if (code === 34) {
							if (escaping) {
								valueStart = i;
								escaping = false;
								continue;
							}
							value += str.slice(valueStart, i);
							break;
						}
						if (escaping) {
							valueStart = i - 1;
							escaping = false;
						}
						if (QDTEXT[code] !== 1) return;
					}
					if (i === str.length) return;
					++i;
				} else {
					valueStart = i;
					for (; i < str.length; ++i) if (TOKEN[str.charCodeAt(i)] !== 1) {
						if (i === valueStart) return;
						break;
					}
					value = str.slice(valueStart, i);
				}
				value = defDecoder(value, 2);
				if (value === void 0) return;
			}
			name = name.toLowerCase();
			if (params[name] === void 0) params[name] = value;
		}
		return params;
	}
	function getDecoder(charset) {
		let lc;
		while (true) switch (charset) {
			case "utf-8":
			case "utf8": return decoders.utf8;
			case "latin1":
			case "ascii":
			case "us-ascii":
			case "iso-8859-1":
			case "iso8859-1":
			case "iso88591":
			case "iso_8859-1":
			case "windows-1252":
			case "iso_8859-1:1987":
			case "cp1252":
			case "x-cp1252": return decoders.latin1;
			case "utf16le":
			case "utf-16le":
			case "ucs2":
			case "ucs-2": return decoders.utf16le;
			case "base64": return decoders.base64;
			default:
				if (lc === void 0) {
					lc = true;
					charset = charset.toLowerCase();
					continue;
				}
				return decoders.other.bind(charset);
		}
	}
	var decoders = {
		utf8: (data, hint) => {
			if (data.length === 0) return "";
			if (typeof data === "string") {
				if (hint < 2) return data;
				data = Buffer.from(data, "latin1");
			}
			return data.utf8Slice(0, data.length);
		},
		latin1: (data, hint) => {
			if (data.length === 0) return "";
			if (typeof data === "string") return data;
			return data.latin1Slice(0, data.length);
		},
		utf16le: (data, hint) => {
			if (data.length === 0) return "";
			if (typeof data === "string") data = Buffer.from(data, "latin1");
			return data.ucs2Slice(0, data.length);
		},
		base64: (data, hint) => {
			if (data.length === 0) return "";
			if (typeof data === "string") data = Buffer.from(data, "latin1");
			return data.base64Slice(0, data.length);
		},
		other: (data, hint) => {
			if (data.length === 0) return "";
			if (typeof data === "string") data = Buffer.from(data, "latin1");
			try {
				return new TextDecoder(exports).decode(data);
			} catch {}
		}
	};
	function convertToUTF8(data, charset, hint) {
		const decode = getDecoder(charset);
		if (decode) return decode(data, hint);
	}
	function basename(path) {
		if (typeof path !== "string") return "";
		for (let i = path.length - 1; i >= 0; --i) switch (path.charCodeAt(i)) {
			case 47:
			case 92:
				path = path.slice(i + 1);
				return path === ".." || path === "." ? "" : path;
		}
		return path === ".." || path === "." ? "" : path;
	}
	var TOKEN = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		1,
		1,
		0,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		0,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0
	];
	var QDTEXT = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1
	];
	var CHARSET = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0
	];
	var EXTENDED_VALUE = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		0,
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		0,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0
	];
	var HEX_VALUES = [
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		10,
		11,
		12,
		13,
		14,
		15,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		10,
		11,
		12,
		13,
		14,
		15,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1
	];
	module.exports = {
		basename,
		convertToUTF8,
		getDecoder,
		parseContentType,
		parseDisposition
	};
}));
//#endregion
//#region node_modules/streamsearch/lib/sbmh.js
var require_sbmh = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	function memcmp(buf1, pos1, buf2, pos2, num) {
		for (let i = 0; i < num; ++i) if (buf1[pos1 + i] !== buf2[pos2 + i]) return false;
		return true;
	}
	var SBMH = class {
		constructor(needle, cb) {
			if (typeof cb !== "function") throw new Error("Missing match callback");
			if (typeof needle === "string") needle = Buffer.from(needle);
			else if (!Buffer.isBuffer(needle)) throw new Error(`Expected Buffer for needle, got ${typeof needle}`);
			const needleLen = needle.length;
			this.maxMatches = Infinity;
			this.matches = 0;
			this._cb = cb;
			this._lookbehindSize = 0;
			this._needle = needle;
			this._bufPos = 0;
			this._lookbehind = Buffer.allocUnsafe(needleLen);
			this._occ = [
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen,
				needleLen
			];
			if (needleLen > 1) for (let i = 0; i < needleLen - 1; ++i) this._occ[needle[i]] = needleLen - 1 - i;
		}
		reset() {
			this.matches = 0;
			this._lookbehindSize = 0;
			this._bufPos = 0;
		}
		push(chunk, pos) {
			let result;
			if (!Buffer.isBuffer(chunk)) chunk = Buffer.from(chunk, "latin1");
			const chunkLen = chunk.length;
			this._bufPos = pos || 0;
			while (result !== chunkLen && this.matches < this.maxMatches) result = feed(this, chunk);
			return result;
		}
		destroy() {
			const lbSize = this._lookbehindSize;
			if (lbSize) this._cb(false, this._lookbehind, 0, lbSize, false);
			this.reset();
		}
	};
	function feed(self, data) {
		const len = data.length;
		const needle = self._needle;
		const needleLen = needle.length;
		let pos = -self._lookbehindSize;
		const lastNeedleCharPos = needleLen - 1;
		const lastNeedleChar = needle[lastNeedleCharPos];
		const end = len - needleLen;
		const occ = self._occ;
		const lookbehind = self._lookbehind;
		if (pos < 0) {
			while (pos < 0 && pos <= end) {
				const nextPos = pos + lastNeedleCharPos;
				const ch = nextPos < 0 ? lookbehind[self._lookbehindSize + nextPos] : data[nextPos];
				if (ch === lastNeedleChar && matchNeedle(self, data, pos, lastNeedleCharPos)) {
					self._lookbehindSize = 0;
					++self.matches;
					if (pos > -self._lookbehindSize) self._cb(true, lookbehind, 0, self._lookbehindSize + pos, false);
					else self._cb(true, void 0, 0, 0, true);
					return self._bufPos = pos + needleLen;
				}
				pos += occ[ch];
			}
			while (pos < 0 && !matchNeedle(self, data, pos, len - pos)) ++pos;
			if (pos < 0) {
				const bytesToCutOff = self._lookbehindSize + pos;
				if (bytesToCutOff > 0) self._cb(false, lookbehind, 0, bytesToCutOff, false);
				self._lookbehindSize -= bytesToCutOff;
				lookbehind.copy(lookbehind, 0, bytesToCutOff, self._lookbehindSize);
				lookbehind.set(data, self._lookbehindSize);
				self._lookbehindSize += len;
				self._bufPos = len;
				return len;
			}
			self._cb(false, lookbehind, 0, self._lookbehindSize, false);
			self._lookbehindSize = 0;
		}
		pos += self._bufPos;
		const firstNeedleChar = needle[0];
		while (pos <= end) {
			const ch = data[pos + lastNeedleCharPos];
			if (ch === lastNeedleChar && data[pos] === firstNeedleChar && memcmp(needle, 0, data, pos, lastNeedleCharPos)) {
				++self.matches;
				if (pos > 0) self._cb(true, data, self._bufPos, pos, true);
				else self._cb(true, void 0, 0, 0, true);
				return self._bufPos = pos + needleLen;
			}
			pos += occ[ch];
		}
		while (pos < len) {
			if (data[pos] !== firstNeedleChar || !memcmp(data, pos, needle, 0, len - pos)) {
				++pos;
				continue;
			}
			data.copy(lookbehind, 0, pos, len);
			self._lookbehindSize = len - pos;
			break;
		}
		if (pos > 0) self._cb(false, data, self._bufPos, pos < len ? pos : len, true);
		self._bufPos = len;
		return len;
	}
	function matchNeedle(self, data, pos, len) {
		const lb = self._lookbehind;
		const lbSize = self._lookbehindSize;
		const needle = self._needle;
		for (let i = 0; i < len; ++i, ++pos) if ((pos < 0 ? lb[lbSize + pos] : data[pos]) !== needle[i]) return false;
		return true;
	}
	module.exports = SBMH;
}));
//#endregion
//#region node_modules/busboy/lib/types/multipart.js
var require_multipart = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { Readable: Readable$1, Writable: Writable$1 } = __require("stream");
	var StreamSearch = require_sbmh();
	var { basename, convertToUTF8, getDecoder, parseContentType, parseDisposition } = require_utils$2();
	var BUF_CRLF = Buffer.from("\r\n");
	var BUF_CR = Buffer.from("\r");
	var BUF_DASH = Buffer.from("-");
	function noop() {}
	var MAX_HEADER_PAIRS = 2e3;
	var MAX_HEADER_SIZE = 16384;
	var HPARSER_NAME = 0;
	var HPARSER_PRE_OWS = 1;
	var HPARSER_VALUE = 2;
	var HeaderParser = class {
		constructor(cb) {
			this.header = Object.create(null);
			this.pairCount = 0;
			this.byteCount = 0;
			this.state = HPARSER_NAME;
			this.name = "";
			this.value = "";
			this.crlf = 0;
			this.cb = cb;
		}
		reset() {
			this.header = Object.create(null);
			this.pairCount = 0;
			this.byteCount = 0;
			this.state = HPARSER_NAME;
			this.name = "";
			this.value = "";
			this.crlf = 0;
		}
		push(chunk, pos, end) {
			let start = pos;
			while (pos < end) switch (this.state) {
				case HPARSER_NAME: {
					let done = false;
					for (; pos < end; ++pos) {
						if (this.byteCount === MAX_HEADER_SIZE) return -1;
						++this.byteCount;
						const code = chunk[pos];
						if (TOKEN[code] !== 1) {
							if (code !== 58) return -1;
							this.name += chunk.latin1Slice(start, pos);
							if (this.name.length === 0) return -1;
							++pos;
							done = true;
							this.state = HPARSER_PRE_OWS;
							break;
						}
					}
					if (!done) {
						this.name += chunk.latin1Slice(start, pos);
						break;
					}
				}
				case HPARSER_PRE_OWS: {
					let done = false;
					for (; pos < end; ++pos) {
						if (this.byteCount === MAX_HEADER_SIZE) return -1;
						++this.byteCount;
						const code = chunk[pos];
						if (code !== 32 && code !== 9) {
							start = pos;
							done = true;
							this.state = HPARSER_VALUE;
							break;
						}
					}
					if (!done) break;
				}
				case HPARSER_VALUE: switch (this.crlf) {
					case 0:
						for (; pos < end; ++pos) {
							if (this.byteCount === MAX_HEADER_SIZE) return -1;
							++this.byteCount;
							const code = chunk[pos];
							if (FIELD_VCHAR[code] !== 1) {
								if (code !== 13) return -1;
								++this.crlf;
								break;
							}
						}
						this.value += chunk.latin1Slice(start, pos++);
						break;
					case 1:
						if (this.byteCount === MAX_HEADER_SIZE) return -1;
						++this.byteCount;
						if (chunk[pos++] !== 10) return -1;
						++this.crlf;
						break;
					case 2: {
						if (this.byteCount === MAX_HEADER_SIZE) return -1;
						++this.byteCount;
						const code = chunk[pos];
						if (code === 32 || code === 9) {
							start = pos;
							this.crlf = 0;
						} else {
							if (++this.pairCount < MAX_HEADER_PAIRS) {
								this.name = this.name.toLowerCase();
								if (this.header[this.name] === void 0) this.header[this.name] = [this.value];
								else this.header[this.name].push(this.value);
							}
							if (code === 13) {
								++this.crlf;
								++pos;
							} else {
								start = pos;
								this.crlf = 0;
								this.state = HPARSER_NAME;
								this.name = "";
								this.value = "";
							}
						}
						break;
					}
					case 3: {
						if (this.byteCount === MAX_HEADER_SIZE) return -1;
						++this.byteCount;
						if (chunk[pos++] !== 10) return -1;
						const header = this.header;
						this.reset();
						this.cb(header);
						return pos;
					}
				}
			}
			return pos;
		}
	};
	var FileStream = class extends Readable$1 {
		constructor(opts, owner) {
			super(opts);
			this.truncated = false;
			this._readcb = null;
			this.once("end", () => {
				this._read();
				if (--owner._fileEndsLeft === 0 && owner._finalcb) {
					const cb = owner._finalcb;
					owner._finalcb = null;
					process.nextTick(cb);
				}
			});
		}
		_read(n) {
			const cb = this._readcb;
			if (cb) {
				this._readcb = null;
				cb();
			}
		}
	};
	var ignoreData = {
		push: (chunk, pos) => {},
		destroy: () => {}
	};
	function callAndUnsetCb(self, err) {
		const cb = self._writecb;
		self._writecb = null;
		if (err) self.destroy(err);
		else if (cb) cb();
	}
	function nullDecoder(val, hint) {
		return val;
	}
	var Multipart = class extends Writable$1 {
		constructor(cfg) {
			const streamOpts = {
				autoDestroy: true,
				emitClose: true,
				highWaterMark: typeof cfg.highWaterMark === "number" ? cfg.highWaterMark : void 0
			};
			super(streamOpts);
			if (!cfg.conType.params || typeof cfg.conType.params.boundary !== "string") throw new Error("Multipart: Boundary not found");
			const boundary = cfg.conType.params.boundary;
			const paramDecoder = typeof cfg.defParamCharset === "string" && cfg.defParamCharset ? getDecoder(cfg.defParamCharset) : nullDecoder;
			const defCharset = cfg.defCharset || "utf8";
			const preservePath = cfg.preservePath;
			const fileOpts = {
				autoDestroy: true,
				emitClose: true,
				highWaterMark: typeof cfg.fileHwm === "number" ? cfg.fileHwm : void 0
			};
			const limits = cfg.limits;
			const fieldSizeLimit = limits && typeof limits.fieldSize === "number" ? limits.fieldSize : 1048576;
			const fileSizeLimit = limits && typeof limits.fileSize === "number" ? limits.fileSize : Infinity;
			const filesLimit = limits && typeof limits.files === "number" ? limits.files : Infinity;
			const fieldsLimit = limits && typeof limits.fields === "number" ? limits.fields : Infinity;
			const partsLimit = limits && typeof limits.parts === "number" ? limits.parts : Infinity;
			let parts = -1;
			let fields = 0;
			let files = 0;
			let skipPart = false;
			this._fileEndsLeft = 0;
			this._fileStream = void 0;
			this._complete = false;
			let fileSize = 0;
			let field;
			let fieldSize = 0;
			let partCharset;
			let partEncoding;
			let partType;
			let partName;
			let partTruncated = false;
			let hitFilesLimit = false;
			let hitFieldsLimit = false;
			this._hparser = null;
			const hparser = new HeaderParser((header) => {
				this._hparser = null;
				skipPart = false;
				partType = "text/plain";
				partCharset = defCharset;
				partEncoding = "7bit";
				partName = void 0;
				partTruncated = false;
				let filename;
				if (!header["content-disposition"]) {
					skipPart = true;
					return;
				}
				const disp = parseDisposition(header["content-disposition"][0], paramDecoder);
				if (!disp || disp.type !== "form-data") {
					skipPart = true;
					return;
				}
				if (disp.params) {
					if (disp.params.name) partName = disp.params.name;
					if (disp.params["filename*"]) filename = disp.params["filename*"];
					else if (disp.params.filename) filename = disp.params.filename;
					if (filename !== void 0 && !preservePath) filename = basename(filename);
				}
				if (header["content-type"]) {
					const conType = parseContentType(header["content-type"][0]);
					if (conType) {
						partType = `${conType.type}/${conType.subtype}`;
						if (conType.params && typeof conType.params.charset === "string") partCharset = conType.params.charset.toLowerCase();
					}
				}
				if (header["content-transfer-encoding"]) partEncoding = header["content-transfer-encoding"][0].toLowerCase();
				if (partType === "application/octet-stream" || filename !== void 0) {
					if (files === filesLimit) {
						if (!hitFilesLimit) {
							hitFilesLimit = true;
							this.emit("filesLimit");
						}
						skipPart = true;
						return;
					}
					++files;
					if (this.listenerCount("file") === 0) {
						skipPart = true;
						return;
					}
					fileSize = 0;
					this._fileStream = new FileStream(fileOpts, this);
					++this._fileEndsLeft;
					this.emit("file", partName, this._fileStream, {
						filename,
						encoding: partEncoding,
						mimeType: partType
					});
				} else {
					if (fields === fieldsLimit) {
						if (!hitFieldsLimit) {
							hitFieldsLimit = true;
							this.emit("fieldsLimit");
						}
						skipPart = true;
						return;
					}
					++fields;
					if (this.listenerCount("field") === 0) {
						skipPart = true;
						return;
					}
					field = [];
					fieldSize = 0;
				}
			});
			let matchPostBoundary = 0;
			const ssCb = (isMatch, data, start, end, isDataSafe) => {
				retrydata: while (data) {
					if (this._hparser !== null) {
						const ret = this._hparser.push(data, start, end);
						if (ret === -1) {
							this._hparser = null;
							hparser.reset();
							this.emit("error", /* @__PURE__ */ new Error("Malformed part header"));
							break;
						}
						start = ret;
					}
					if (start === end) break;
					if (matchPostBoundary !== 0) {
						if (matchPostBoundary === 1) {
							switch (data[start]) {
								case 45:
									matchPostBoundary = 2;
									++start;
									break;
								case 13:
									matchPostBoundary = 3;
									++start;
									break;
								default: matchPostBoundary = 0;
							}
							if (start === end) return;
						}
						if (matchPostBoundary === 2) {
							matchPostBoundary = 0;
							if (data[start] === 45) {
								this._complete = true;
								this._bparser = ignoreData;
								return;
							}
							const writecb = this._writecb;
							this._writecb = noop;
							ssCb(false, BUF_DASH, 0, 1, false);
							this._writecb = writecb;
						} else if (matchPostBoundary === 3) {
							matchPostBoundary = 0;
							if (data[start] === 10) {
								++start;
								if (parts >= partsLimit) break;
								this._hparser = hparser;
								if (start === end) break;
								continue retrydata;
							} else {
								const writecb = this._writecb;
								this._writecb = noop;
								ssCb(false, BUF_CR, 0, 1, false);
								this._writecb = writecb;
							}
						}
					}
					if (!skipPart) {
						if (this._fileStream) {
							let chunk;
							const actualLen = Math.min(end - start, fileSizeLimit - fileSize);
							if (!isDataSafe) {
								chunk = Buffer.allocUnsafe(actualLen);
								data.copy(chunk, 0, start, start + actualLen);
							} else chunk = data.slice(start, start + actualLen);
							fileSize += chunk.length;
							if (fileSize === fileSizeLimit) {
								if (chunk.length > 0) this._fileStream.push(chunk);
								this._fileStream.emit("limit");
								this._fileStream.truncated = true;
								skipPart = true;
							} else if (!this._fileStream.push(chunk)) {
								if (this._writecb) this._fileStream._readcb = this._writecb;
								this._writecb = null;
							}
						} else if (field !== void 0) {
							let chunk;
							const actualLen = Math.min(end - start, fieldSizeLimit - fieldSize);
							if (!isDataSafe) {
								chunk = Buffer.allocUnsafe(actualLen);
								data.copy(chunk, 0, start, start + actualLen);
							} else chunk = data.slice(start, start + actualLen);
							fieldSize += actualLen;
							field.push(chunk);
							if (fieldSize === fieldSizeLimit) {
								skipPart = true;
								partTruncated = true;
							}
						}
					}
					break;
				}
				if (isMatch) {
					matchPostBoundary = 1;
					if (this._fileStream) {
						this._fileStream.push(null);
						this._fileStream = null;
					} else if (field !== void 0) {
						let data;
						switch (field.length) {
							case 0:
								data = "";
								break;
							case 1:
								data = convertToUTF8(field[0], partCharset, 0);
								break;
							default: data = convertToUTF8(Buffer.concat(field, fieldSize), partCharset, 0);
						}
						field = void 0;
						fieldSize = 0;
						this.emit("field", partName, data, {
							nameTruncated: false,
							valueTruncated: partTruncated,
							encoding: partEncoding,
							mimeType: partType
						});
					}
					if (++parts === partsLimit) this.emit("partsLimit");
				}
			};
			this._bparser = new StreamSearch(`\r\n--${boundary}`, ssCb);
			this._writecb = null;
			this._finalcb = null;
			this.write(BUF_CRLF);
		}
		static detect(conType) {
			return conType.type === "multipart" && conType.subtype === "form-data";
		}
		_write(chunk, enc, cb) {
			this._writecb = cb;
			this._bparser.push(chunk, 0);
			if (this._writecb) callAndUnsetCb(this);
		}
		_destroy(err, cb) {
			this._hparser = null;
			this._bparser = ignoreData;
			if (!err) err = checkEndState(this);
			const fileStream = this._fileStream;
			if (fileStream) {
				this._fileStream = null;
				fileStream.destroy(err);
			}
			cb(err);
		}
		_final(cb) {
			this._bparser.destroy();
			if (!this._complete) return cb(/* @__PURE__ */ new Error("Unexpected end of form"));
			if (this._fileEndsLeft) this._finalcb = finalcb.bind(null, this, cb);
			else finalcb(this, cb);
		}
	};
	function finalcb(self, cb, err) {
		if (err) return cb(err);
		err = checkEndState(self);
		cb(err);
	}
	function checkEndState(self) {
		if (self._hparser) return /* @__PURE__ */ new Error("Malformed part header");
		const fileStream = self._fileStream;
		if (fileStream) {
			self._fileStream = null;
			fileStream.destroy(/* @__PURE__ */ new Error("Unexpected end of file"));
		}
		if (!self._complete) return /* @__PURE__ */ new Error("Unexpected end of form");
	}
	var TOKEN = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		1,
		1,
		0,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		0,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0
	];
	var FIELD_VCHAR = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1
	];
	module.exports = Multipart;
}));
//#endregion
//#region node_modules/busboy/lib/types/urlencoded.js
var require_urlencoded = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { Writable } = __require("stream");
	var { getDecoder } = require_utils$2();
	var URLEncoded = class extends Writable {
		constructor(cfg) {
			const streamOpts = {
				autoDestroy: true,
				emitClose: true,
				highWaterMark: typeof cfg.highWaterMark === "number" ? cfg.highWaterMark : void 0
			};
			super(streamOpts);
			let charset = cfg.defCharset || "utf8";
			if (cfg.conType.params && typeof cfg.conType.params.charset === "string") charset = cfg.conType.params.charset;
			this.charset = charset;
			const limits = cfg.limits;
			this.fieldSizeLimit = limits && typeof limits.fieldSize === "number" ? limits.fieldSize : 1048576;
			this.fieldsLimit = limits && typeof limits.fields === "number" ? limits.fields : Infinity;
			this.fieldNameSizeLimit = limits && typeof limits.fieldNameSize === "number" ? limits.fieldNameSize : 100;
			this._inKey = true;
			this._keyTrunc = false;
			this._valTrunc = false;
			this._bytesKey = 0;
			this._bytesVal = 0;
			this._fields = 0;
			this._key = "";
			this._val = "";
			this._byte = -2;
			this._lastPos = 0;
			this._encode = 0;
			this._decoder = getDecoder(charset);
		}
		static detect(conType) {
			return conType.type === "application" && conType.subtype === "x-www-form-urlencoded";
		}
		_write(chunk, enc, cb) {
			if (this._fields >= this.fieldsLimit) return cb();
			let i = 0;
			const len = chunk.length;
			this._lastPos = 0;
			if (this._byte !== -2) {
				i = readPctEnc(this, chunk, i, len);
				if (i === -1) return cb(/* @__PURE__ */ new Error("Malformed urlencoded form"));
				if (i >= len) return cb();
				if (this._inKey) ++this._bytesKey;
				else ++this._bytesVal;
			}
			main: while (i < len) if (this._inKey) {
				i = skipKeyBytes(this, chunk, i, len);
				while (i < len) {
					switch (chunk[i]) {
						case 61:
							if (this._lastPos < i) this._key += chunk.latin1Slice(this._lastPos, i);
							this._lastPos = ++i;
							this._key = this._decoder(this._key, this._encode);
							this._encode = 0;
							this._inKey = false;
							continue main;
						case 38:
							if (this._lastPos < i) this._key += chunk.latin1Slice(this._lastPos, i);
							this._lastPos = ++i;
							this._key = this._decoder(this._key, this._encode);
							this._encode = 0;
							if (this._bytesKey > 0) this.emit("field", this._key, "", {
								nameTruncated: this._keyTrunc,
								valueTruncated: false,
								encoding: this.charset,
								mimeType: "text/plain"
							});
							this._key = "";
							this._val = "";
							this._keyTrunc = false;
							this._valTrunc = false;
							this._bytesKey = 0;
							this._bytesVal = 0;
							if (++this._fields >= this.fieldsLimit) {
								this.emit("fieldsLimit");
								return cb();
							}
							continue;
						case 43:
							if (this._lastPos < i) this._key += chunk.latin1Slice(this._lastPos, i);
							this._key += " ";
							this._lastPos = i + 1;
							break;
						case 37:
							if (this._encode === 0) this._encode = 1;
							if (this._lastPos < i) this._key += chunk.latin1Slice(this._lastPos, i);
							this._lastPos = i + 1;
							this._byte = -1;
							i = readPctEnc(this, chunk, i + 1, len);
							if (i === -1) return cb(/* @__PURE__ */ new Error("Malformed urlencoded form"));
							if (i >= len) return cb();
							++this._bytesKey;
							i = skipKeyBytes(this, chunk, i, len);
							continue;
					}
					++i;
					++this._bytesKey;
					i = skipKeyBytes(this, chunk, i, len);
				}
				if (this._lastPos < i) this._key += chunk.latin1Slice(this._lastPos, i);
			} else {
				i = skipValBytes(this, chunk, i, len);
				while (i < len) {
					switch (chunk[i]) {
						case 38:
							if (this._lastPos < i) this._val += chunk.latin1Slice(this._lastPos, i);
							this._lastPos = ++i;
							this._inKey = true;
							this._val = this._decoder(this._val, this._encode);
							this._encode = 0;
							if (this._bytesKey > 0 || this._bytesVal > 0) this.emit("field", this._key, this._val, {
								nameTruncated: this._keyTrunc,
								valueTruncated: this._valTrunc,
								encoding: this.charset,
								mimeType: "text/plain"
							});
							this._key = "";
							this._val = "";
							this._keyTrunc = false;
							this._valTrunc = false;
							this._bytesKey = 0;
							this._bytesVal = 0;
							if (++this._fields >= this.fieldsLimit) {
								this.emit("fieldsLimit");
								return cb();
							}
							continue main;
						case 43:
							if (this._lastPos < i) this._val += chunk.latin1Slice(this._lastPos, i);
							this._val += " ";
							this._lastPos = i + 1;
							break;
						case 37:
							if (this._encode === 0) this._encode = 1;
							if (this._lastPos < i) this._val += chunk.latin1Slice(this._lastPos, i);
							this._lastPos = i + 1;
							this._byte = -1;
							i = readPctEnc(this, chunk, i + 1, len);
							if (i === -1) return cb(/* @__PURE__ */ new Error("Malformed urlencoded form"));
							if (i >= len) return cb();
							++this._bytesVal;
							i = skipValBytes(this, chunk, i, len);
							continue;
					}
					++i;
					++this._bytesVal;
					i = skipValBytes(this, chunk, i, len);
				}
				if (this._lastPos < i) this._val += chunk.latin1Slice(this._lastPos, i);
			}
			cb();
		}
		_final(cb) {
			if (this._byte !== -2) return cb(/* @__PURE__ */ new Error("Malformed urlencoded form"));
			if (!this._inKey || this._bytesKey > 0 || this._bytesVal > 0) {
				if (this._inKey) this._key = this._decoder(this._key, this._encode);
				else this._val = this._decoder(this._val, this._encode);
				this.emit("field", this._key, this._val, {
					nameTruncated: this._keyTrunc,
					valueTruncated: this._valTrunc,
					encoding: this.charset,
					mimeType: "text/plain"
				});
			}
			cb();
		}
	};
	function readPctEnc(self, chunk, pos, len) {
		if (pos >= len) return len;
		if (self._byte === -1) {
			const hexUpper = HEX_VALUES[chunk[pos++]];
			if (hexUpper === -1) return -1;
			if (hexUpper >= 8) self._encode = 2;
			if (pos < len) {
				const hexLower = HEX_VALUES[chunk[pos++]];
				if (hexLower === -1) return -1;
				if (self._inKey) self._key += String.fromCharCode((hexUpper << 4) + hexLower);
				else self._val += String.fromCharCode((hexUpper << 4) + hexLower);
				self._byte = -2;
				self._lastPos = pos;
			} else self._byte = hexUpper;
		} else {
			const hexLower = HEX_VALUES[chunk[pos++]];
			if (hexLower === -1) return -1;
			if (self._inKey) self._key += String.fromCharCode((self._byte << 4) + hexLower);
			else self._val += String.fromCharCode((self._byte << 4) + hexLower);
			self._byte = -2;
			self._lastPos = pos;
		}
		return pos;
	}
	function skipKeyBytes(self, chunk, pos, len) {
		if (self._bytesKey > self.fieldNameSizeLimit) {
			if (!self._keyTrunc) {
				if (self._lastPos < pos) self._key += chunk.latin1Slice(self._lastPos, pos - 1);
			}
			self._keyTrunc = true;
			for (; pos < len; ++pos) {
				const code = chunk[pos];
				if (code === 61 || code === 38) break;
				++self._bytesKey;
			}
			self._lastPos = pos;
		}
		return pos;
	}
	function skipValBytes(self, chunk, pos, len) {
		if (self._bytesVal > self.fieldSizeLimit) {
			if (!self._valTrunc) {
				if (self._lastPos < pos) self._val += chunk.latin1Slice(self._lastPos, pos - 1);
			}
			self._valTrunc = true;
			for (; pos < len; ++pos) {
				if (chunk[pos] === 38) break;
				++self._bytesVal;
			}
			self._lastPos = pos;
		}
		return pos;
	}
	var HEX_VALUES = [
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		0,
		1,
		2,
		3,
		4,
		5,
		6,
		7,
		8,
		9,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		10,
		11,
		12,
		13,
		14,
		15,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		10,
		11,
		12,
		13,
		14,
		15,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1,
		-1
	];
	module.exports = URLEncoded;
}));
//#endregion
//#region src/plugin/internal/tool/market/upload.ts
var import_lib = /* @__PURE__ */ __toESM((/* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { parseContentType } = require_utils$2();
	function getInstance(cfg) {
		const headers = cfg.headers;
		const conType = parseContentType(headers["content-type"]);
		if (!conType) throw new Error("Malformed content type");
		for (const type of TYPES) {
			if (!type.detect(conType)) continue;
			const instanceCfg = {
				limits: cfg.limits,
				headers,
				conType,
				highWaterMark: void 0,
				fileHwm: void 0,
				defCharset: void 0,
				defParamCharset: void 0,
				preservePath: false
			};
			if (cfg.highWaterMark) instanceCfg.highWaterMark = cfg.highWaterMark;
			if (cfg.fileHwm) instanceCfg.fileHwm = cfg.fileHwm;
			instanceCfg.defCharset = cfg.defCharset;
			instanceCfg.defParamCharset = cfg.defParamCharset;
			instanceCfg.preservePath = cfg.preservePath;
			return new type(instanceCfg);
		}
		throw new Error(`Unsupported content type: ${headers["content-type"]}`);
	}
	var TYPES = [require_multipart(), require_urlencoded()].filter(function(typemod) {
		return typeof typemod.detect === "function";
	});
	module.exports = (cfg) => {
		if (typeof cfg !== "object" || cfg === null) cfg = {};
		if (typeof cfg.headers !== "object" || cfg.headers === null || typeof cfg.headers["content-type"] !== "string") throw new Error("Missing Content-Type");
		return getInstance(cfg);
	};
})))(), 1);
/** Keep queued uploads on disk, and remove them after installation or any upload/validation failure. */
async function withLocalUpload(request, root, install) {
	let parser;
	try {
		const contentType = request.headers.get("content-type") ?? "";
		if (!/^multipart\/form-data(?:;|$)/i.test(contentType) || !request.body) throw new Error("multipart body required");
		parser = (0, import_lib.default)({
			headers: { "content-type": contentType },
			defParamCharset: "utf8",
			limits: {
				files: 1,
				fields: 1,
				fieldSize: 16
			}
		});
	} catch {
		throw new ArchiveError("请使用表单上传插件压缩包");
	}
	await mkdir(root, { recursive: true });
	const temporary = await mkdtemp(path.join(root, ".llbot-upload-"));
	const archive = path.join(temporary, "archive");
	let filename;
	let confirmed = false;
	let invalid;
	let writing;
	let writeError;
	parser.on("field", (name, value, info) => {
		if (name !== "confirm" || info.nameTruncated || info.valueTruncated || value !== "true") invalid = new ArchiveError("请先确认本地安装插件的风险");
		else confirmed = true;
	});
	parser.on("fieldsLimit", () => {
		invalid = new ArchiveError("请只提交一次本地安装风险确认");
	});
	parser.on("filesLimit", () => {
		invalid = new ArchiveError("请选择一个插件压缩包");
	});
	parser.on("file", (name, stream, info) => {
		if (name !== "file" || !info.filename) {
			invalid = new ArchiveError("请选择一个插件压缩包");
			stream.resume();
			return;
		}
		filename = info.filename;
		writing = pipeline(stream, createWriteStream(archive, { flags: "wx" }));
		writing.catch((error) => {
			writeError = error;
			parser.destroy(error);
		});
	});
	try {
		try {
			await pipeline(Readable.fromWeb(request.body), parser, { signal: request.signal });
			await writing;
		} catch (error) {
			await writing?.catch(() => {});
			if ([
				"ENOSPC",
				"EDQUOT",
				"EACCES",
				"EPERM",
				"EIO"
			].includes(writeError?.code ?? "")) throw writeError;
			throw new ArchiveError(`插件压缩包上传失败：${error instanceof Error ? error.message : String(error)}`);
		}
		if (invalid) throw invalid;
		if (!confirmed) throw new ArchiveError("请先确认本地安装插件的风险");
		if (!filename) throw new ArchiveError("请选择一个插件压缩包");
		return await install(archive, filename);
	} finally {
		await rm(temporary, {
			recursive: true,
			force: true
		});
	}
}
//#endregion
//#region src/plugin/internal/tool/market/origin.ts
var matchesOrigin = (builtin, origin) => origin === "all" || (origin === "builtin" ? builtin : !builtin);
//#endregion
//#region src/plugin/internal/tool/market/github.ts
var MAX_DOWNLOAD = 268435456;
var canFallbackToGitHub = (error) => error instanceof RegistryError && !(error instanceof IntegrityError) && (error.status === void 0 || [
	404,
	408,
	429
].includes(error.status) || error.status >= 500);
/** Resolve the actual archive before dependency planning, even when npm metadata exists but its file is unavailable. */
var GitHubPackages = class {
	pending = /* @__PURE__ */ new Map();
	cache;
	downloader;
	mirrors;
	constructor(mirrors = DEFAULT_GITHUB_MIRRORS, fetch = (url, init) => globalThis.fetch(url, init)) {
		if (!mirrors.every(isGitHubMirror)) throw new Error("GitHub 镜像必须是无凭据、查询参数和片段的 HTTPS 前缀");
		this.mirrors = [...new Set(mirrors.map((url) => url.replace(/\/+$/, "") + "/"))];
		this.downloader = new Registry("https://github.com", async (url, init) => {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(/* @__PURE__ */ new Error("GitHub 下载连接超时")), 15e3);
			try {
				return await fetch(url, {
					...init,
					credentials: "omit",
					headers: { Accept: "application/octet-stream" },
					signal: init?.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal
				});
			} finally {
				clearTimeout(timer);
			}
		});
	}
	resolve(entry, registry, npm) {
		const key = JSON.stringify([
			entry.name,
			entry.version,
			entry.repository,
			entry.github,
			npm?.dist
		]);
		if (this.cache?.key === key && this.cache.expires > Date.now()) return Promise.resolve(this.cache.source);
		const pending = this.pending.get(key);
		if (pending) return pending;
		const result = this.read(entry, registry, npm).then((source) => {
			if (source.directory === void 0 && source.tarball && source.tarball.length <= 33554432) this.cache = {
				key,
				expires: Date.now() + 6e4,
				source
			};
			return source;
		}).finally(() => this.pending.delete(key));
		this.pending.set(key, result);
		return result;
	}
	async read(entry, registry, npm) {
		const errors = [];
		if (npm) try {
			const data = await registry.tarball(npm, MAX_DOWNLOAD);
			return await this.inspect(entry, npm, data);
		} catch (error) {
			if (!canFallbackToGitHub(error)) throw error;
			errors.push(error.message);
		}
		if (!entry.github) throw new RegistryError("缺少 GitHub 安装来源");
		const official = githubAssetUrl(entry.repository, entry.github);
		const version = {
			name: entry.name,
			version: entry.version,
			dist: {
				tarball: official,
				integrity: entry.github.integrity
			}
		};
		for (const url of [...this.mirrors.map((prefix) => prefix + official), official]) {
			let data;
			try {
				data = await this.downloader.tarball({
					...version,
					dist: {
						...version.dist,
						tarball: url
					}
				}, MAX_DOWNLOAD);
			} catch (error) {
				if (!canFallbackToGitHub(error)) throw error;
				errors.push(error.message);
				continue;
			}
			return this.inspect(entry, version, data);
		}
		throw new RegistryError(`${entry.name}@${entry.version}: npm 和 GitHub 下载均不可用：${errors.join("; ")}`);
	}
	async inspect(entry, version, data) {
		const base = tempRoot();
		await mkdir(base, { recursive: true });
		const directory = await mkdtemp(path.join(base, "luckylillia-github-"));
		try {
			const archive = path.join(directory, "plugin.tgz");
			await writeFile(archive, data);
			const source = await readLocalPackage(archive, "plugin.tgz", path.join(directory, "package"), {
				maxBytes: 1073741824,
				maxEntries: 1e5
			});
			if (source.manifest.name !== entry.name || source.manifest.version !== entry.version) throw new IntegrityError(`安装包内的包名或版本与市场目录不一致：${entry.name}@${entry.version}`);
			return {
				manifest: {
					...source.manifest,
					dist: version.dist
				},
				tarball: data
			};
		} finally {
			await rm(directory, {
				recursive: true,
				force: true
			});
		}
	}
};
function tempRoot() {
	if (process.platform === "android" && !process.env.TMPDIR && !process.env.TMP && !process.env.TEMP) {
		const temp = process.env.LLBOT_TEMP_DIR?.trim();
		if (temp) return path.resolve(temp);
		const data = process.env.LLBOT_DATA_DIR?.trim();
		return path.join(data ? path.resolve(data) : path.resolve("data"), "temp");
	}
	return tmpdir();
}
//#endregion
//#region src/plugin/internal/tool/market/index.ts
var market_exports = /* @__PURE__ */ __exportAll({
	Config: () => Config$4,
	Market: () => Market,
	MarketError: () => MarketError,
	apply: () => apply$5,
	createMarketRoutes: () => createMarketRoutes,
	inject: () => inject$2,
	name: () => name$16
});
/** A refusal the WebUI shows as it is */
var MarketError = class extends Error {
	status;
	constructor(message, status = 400) {
		super(message);
		this.status = status;
	}
};
/** An update hint must not download a GitHub archive just to inspect its dependency manifest. */
var DeferredGitHubUpdateCheck = class extends Error {};
var PAGE_SIZE = 20;
/** Use the same declared title and locale preference as the plugin card. */
function entryTitle(entry) {
	const title = entry?.title ?? entry?.manifest.title;
	return typeof title === "string" ? title.trim() || void 0 : title?.zh ?? title?.["zh-CN"] ?? title?.en;
}
var Market = class {
	ctx;
	registry;
	catalog;
	github;
	installer;
	queue = Promise.resolve();
	serialPending = 0;
	tasks = /* @__PURE__ */ new Map();
	progressListeners = /* @__PURE__ */ new Set();
	lastProgressEmit = 0;
	progressTimer;
	/** `root`: the plugin directory it installs into, as a real path */
	constructor(ctx, registry, root, catalog = new Catalog(registry), github = new GitHubPackages()) {
		this.ctx = ctx;
		this.registry = registry;
		this.catalog = catalog;
		this.github = github;
		this.installer = new Installer(registry, root, new Set(SHARED_SPECIFIERS));
	}
	progress() {
		return Object.fromEntries([...this.tasks.entries()].map(([name, item]) => [name, { ...item }]));
	}
	onProgress(listener) {
		this.progressListeners.add(listener);
		return () => {
			this.progressListeners.delete(listener);
		};
	}
	emitProgress(immediate = false) {
		if (!this.progressListeners.size) return;
		const flush = () => {
			if (this.progressTimer) {
				clearTimeout(this.progressTimer);
				this.progressTimer = void 0;
			}
			this.lastProgressEmit = Date.now();
			const snapshot = this.progress();
			for (const listener of this.progressListeners) listener(snapshot);
		};
		const elapsed = Date.now() - this.lastProgressEmit;
		if (immediate || elapsed >= 80) flush();
		else if (!this.progressTimer) this.progressTimer = setTimeout(flush, 80 - elapsed);
	}
	setTaskProgress(key, next, immediate = false) {
		const prev = this.tasks.get(key);
		const phaseChanged = !prev || prev.phase !== next.phase;
		if (!phaseChanged && prev.percent === next.percent && prev.detail === next.detail) return;
		this.tasks.set(key, next);
		this.emitProgress(immediate || phaseChanged);
	}
	clearTaskProgress(key) {
		if (!this.tasks.delete(key)) return;
		this.emitProgress(true);
	}
	trackTask(key, run, after) {
		const queued = this.serialPending > 0;
		const report = (progress) => this.setTaskProgress(key, progress);
		this.setTaskProgress(key, queued ? {
			phase: "queued",
			detail: "排队中…"
		} : {
			phase: "planning",
			detail: "正在准备…"
		}, true);
		return this.serial(async () => {
			this.setTaskProgress(key, {
				phase: "planning",
				detail: "正在解析插件信息…"
			}, true);
			return run(report);
		}).then((result) => after ? after(result, report) : result).finally(() => {
			this.clearTaskProgress(key);
		});
	}
	cleanup() {
		return this.serial(() => this.installer.cleanup());
	}
	installed() {
		const titles = new Map(this.ctx.plugins.list().map((entry) => [entry.name, entryTitle(entry)]));
		return [...this.ctx.plugins.packageList().map((pkg) => ({
			name: pkg.name,
			title: titles.get(pkg.name),
			version: pkg.version,
			description: pkg.description,
			managed: this.manages(pkg.name, pkg.root),
			root: pkg.root
		})), ...this.ctx.plugins.builtinPackageList().map((pkg) => ({
			name: pkg.name,
			title: titles.get(pkg.entryName),
			version: pkg.version,
			managed: this.ctx.plugins.packageRootWritable(this.installer.root) && (!pkg.root || this.manages(pkg.name, pkg.root)),
			root: pkg.root ?? this.installer.target(pkg.name),
			builtin: pkg.entryName,
			activeVersion: pkg.activeVersion,
			restartRequired: pkg.restartRequired,
			error: pkg.error
		}))].sort((a, b) => Number(b.managed) - Number(a.managed) || a.name.localeCompare(b.name));
	}
	builtin(name) {
		return this.ctx.plugins.builtinPackageList().find((pkg) => pkg.name === name);
	}
	installedPackages() {
		return [...this.ctx.plugins.packageList(), ...this.ctx.plugins.builtinPackageList()];
	}
	async updates() {
		const result = {};
		const installed = this.installed().filter((pkg) => pkg.managed);
		if (!installed.length) return result;
		const catalog = await this.catalog.load();
		const documents = /* @__PURE__ */ new Map();
		const packument = (name) => {
			let document = documents.get(name);
			if (!document) documents.set(name, document = this.registry.packument(name, true, void 0, "install"));
			return document;
		};
		await Promise.all(installed.map(async (pkg) => {
			const info = {};
			result[pkg.name] = info;
			try {
				const entry = catalog.get(pkg.name);
				if (!entry) {
					info.blocked = "该插件已不在当前市场目录中，无法从市场更新";
					return;
				}
				info.latest = entry.version;
				if (entry.github) {
					if (newer(entry.version, pkg.version)) info.update = entry.version;
					return;
				}
				const document = packument(pkg.name);
				const source = await this.catalogSource(entry, document);
				const deprecated = await document.then((value) => value.versions[pkg.version]?.deprecated, () => void 0);
				if (deprecated) info.deprecated = deprecated;
				const approved = source.manifest;
				const problem = this.builtin(pkg.name) && !newer(entry.version, pkg.version) ? void 0 : this.incompatibility(approved);
				if (problem) info.blocked = problem;
				else {
					const main = this.planned(source, pkg.name);
					if (newer(entry.version, pkg.version)) {
						await this.planPlugins(main, catalog, packument, void 0, true);
						info.update = entry.version;
					}
				}
			} catch (e) {
				if (e instanceof DeferredGitHubUpdateCheck && info.latest && newer(info.latest, pkg.version)) info.update = info.latest;
				else if (e instanceof MarketError || e instanceof RegistryError && e.status === 404) info.blocked = e.message;
				else info.error = e.message;
			}
		}));
		return result;
	}
	async search(text, page, origin = "all", category = "all") {
		const installed = new Map(this.installedPackages().map((pkg) => [pkg.name, pkg.version]));
		const builtins = new Map(this.ctx.plugins.builtinPackageList().map((pkg) => [pkg.name, pkg.entryName]));
		const terms = text.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
		const matching = [...(await this.catalog.load()).values()].filter((item) => {
			if (!matchesOrigin(builtins.has(item.name), origin)) return false;
			const searchable = [
				item.name,
				item.title,
				item.description,
				item.author.name,
				item.repository
			].join(" ").toLocaleLowerCase();
			return terms.every((term) => searchable.includes(term));
		});
		const categories = Object.fromEntries(PLUGIN_CATEGORIES.map((key) => [key, 0]));
		for (const item of matching) categories[item.category ?? "other"]++;
		const items = category === "all" ? matching : matching.filter((item) => (item.category ?? "other") === category);
		const start = (Math.max(1, page) - 1) * PAGE_SIZE;
		return {
			total: items.length,
			categories,
			items: items.slice(start, start + PAGE_SIZE).map((item) => ({
				...item,
				installed: installed.get(currentPackageName(item.name)),
				...builtins.has(item.name) ? { builtin: builtins.get(item.name) } : {}
			}))
		};
	}
	/** A single directory snapshot for client-side filtering alongside the host's installed entries. */
	async catalogItems() {
		const catalog = await this.catalog.load();
		const builtins = new Map(this.ctx.plugins.builtinPackageList().map((pkg) => [pkg.name, pkg.entryName]));
		return [...catalog.values()].map((item) => ({
			...item,
			...builtins.has(item.name) ? { builtin: builtins.get(item.name) } : {}
		}));
	}
	/** Only the catalog's exact version is installable. One install or removal at a time. */
	install(name, version) {
		return this.trackTask(name, (report) => this.installCatalog(name, version, report), (outcome, report) => this.enableOnlineInstalled(outcome, report, true));
	}
	/** A manual update must still refer to the installed and target versions the user saw. */
	update(name, version, currentVersion) {
		return this.trackTask(name, async (report) => {
			this.assertManageable(name);
			const installed = this.installedPackages().find((pkg) => pkg.name === currentPackageName(name));
			if (!installed) throw new MarketError(`${name} is no longer installed; refresh the plugin market`, 409);
			if (installed.version !== currentVersion) throw new MarketError(`${name} is now ${installed.version}, not ${currentVersion}; refresh the plugin market`, 409);
			if (!newer(version, installed.version)) throw new MarketError(`${name}@${version} is not newer than installed version ${installed.version}`, 409);
			return this.installCatalog(name, version, report);
		}, (outcome, report) => this.enableOnlineInstalled(outcome, report, false));
	}
	async installCatalog(name, version, onProgress) {
		this.assertManageable(name);
		return this.installPlan(await this.catalogPlan(name, version), onProgress);
	}
	/**
	* What installing a plugin from the market writes: the version the catalog lists, and the plugins it needs at
	* the versions the catalog lists for them. The WebUI and startup requests both install this.
	*/
	async catalogPlan(name, version) {
		const catalog = await this.catalog.load();
		const entry = this.assertListed(catalog, name);
		if (version !== void 0 && version !== entry.version) throw new MarketError(`${name}@${version} is not the catalog version ${entry.version}; refresh the plugin market`, 409);
		const source = await this.catalogSource(entry);
		const chosen = source.manifest;
		const builtin = this.builtin(name);
		if (builtin && !newer(chosen.version, builtin.version)) throw new MarketError(`${name}@${chosen.version} is not newer than installed version ${builtin.version}`, 409);
		const problem = this.incompatibility(chosen);
		if (problem) throw new MarketError(`${name}@${entry.version} cannot run on this bot: ${problem}`, 409);
		return this.planPlugins(this.planned(source, name), catalog);
	}
	/**
	* Explicit startup requests (`--plugin`) install what the market installs: the catalog version, never npm's
	* latest, so a package the catalog does not list is refused. Existing packages are never updated by this operation.
	*/
	ensureRequested(name) {
		if (!isPackageName(name)) return Promise.reject(new MarketError("启动插件参数必须是 npm 包名"));
		if (!this.ctx.plugins.packageRootWritable(this.installer.root)) {
			const existing = this.installedPackages().find((pkg) => pkg.name === currentPackageName(name));
			if (!existing) return Promise.reject(new MarketError(`${name} 未安装，插件目录为只读，无法自动安装`, 409));
			const main = {
				name,
				version: existing.version,
				dependencies: parsePluginDependencies(existing.manifest.dependencies)
			};
			return this.planPlugins(main, void 0, void 0, async (dependency) => {
				throw new MarketError(`缺少 ${dependency}，插件目录为只读，无法自动安装`, 409);
			}).then((plan) => ({
				names: plan.map((item) => item.name),
				installed: []
			}));
		}
		return this.serial(async () => {
			const existing = this.installedPackages().find((pkg) => pkg.name === currentPackageName(name));
			let plan;
			if (existing) plan = await this.planPlugins({
				name,
				version: existing.version,
				dependencies: parsePluginDependencies(existing.manifest.dependencies)
			});
			else {
				this.assertManageable(name);
				plan = await this.catalogPlan(name);
			}
			const installed = [];
			for (const item of plan) if (item.source) installed.push(await this.installPackage(item.source));
			return {
				names: plan.map((item) => item.name),
				installed
			};
		});
	}
	/** Local uploads need no catalog approval; missing plugin dependencies still come from its pinned versions. */
	installLocal(archive, filename) {
		return this.trackTask(":local", async (report) => {
			await mkdir(this.installer.root, { recursive: true });
			const directory = await mkdtemp(path.join(this.installer.root, ".market-local-"));
			try {
				report({
					phase: "planning",
					detail: "正在校验本地压缩包…"
				});
				const source = await readLocalPackage(archive, filename, directory);
				const { name, version } = source.manifest;
				if (this.builtin(name)) throw new MarketError("内置插件只能从插件市场更新，不能用本地包覆盖", 409);
				this.assertManageable(name);
				const problem = this.incompatibility(source.manifest);
				if (problem) throw new MarketError(`${name}@${version} cannot run on this bot: ${problem}`, 409);
				return await this.installPlan(await this.planPlugins(this.planned(source, name)), report);
			} finally {
				await rm(directory, {
					recursive: true,
					force: true
				});
			}
		}, (outcome, report) => this.enableOnlineInstalled(outcome, report, false));
	}
	async enableOnlineInstalled(outcome, report, includeMain) {
		for (const dep of outcome.dependencies ?? []) {
			if (this.builtin(dep.name) || dep.previous) continue;
			report({
				phase: "installing",
				detail: `正在启用依赖 ${dep.name}…`
			});
			await this.enableOnlinePackage(dep);
		}
		if (includeMain && !this.builtin(outcome.name) && !outcome.previous) {
			report({
				phase: "installing",
				detail: "正在启用插件…"
			});
			await this.enableOnlinePackage(outcome);
		}
		return outcome;
	}
	/** Online catalog installs trust and enable newly installed packages on this instance without prompting. */
	async enableOnlinePackage(target) {
		if (this.builtin(target.name) || target.previous) return;
		const canonical = currentPackageName(target.name);
		const entries = this.ctx.plugins.list().filter((entry) => entry.name === canonical);
		if (!entries.length) return;
		const enabled = entries.filter((entry) => !entry.disabled);
		if (enabled.length) {
			for (const entry of enabled) {
				if (entry.trusted !== false) continue;
				try {
					await this.ctx.plugins.enable(entry.id, { trust: true });
				} catch (error) {
					this.ctx.logger("market").warn(`failed to trust restored ${target.name}: ${error instanceof Error ? error.message : String(error)}`);
				}
			}
			return;
		}
		try {
			const status = await this.ctx.plugins.enable(entries[0].id, { trust: true });
			if (status.state === "failed" || status.state === "incompatible") target.enable = {
				status: "failed",
				state: status.state,
				error: status.error ?? "插件启动失败"
			};
			else target.enable = {
				status: "enabled",
				state: status.state
			};
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			this.ctx.logger("market").warn(`failed to enable installed ${target.name}: ${reason}`);
			target.enable = {
				status: "failed",
				error: reason
			};
		}
	}
	async installPlan(plan, onProgress) {
		const outcomes = [];
		const toInstall = plan.filter((item) => item.source);
		for (let index = 0; index < toInstall.length; index++) {
			const item = toInstall[index];
			const prefix = index < toInstall.length - 1 ? `依赖 ${item.name}：` : "";
			outcomes.push(await this.installPackage(item.source, onProgress ? (progress) => onProgress({
				...progress,
				detail: `${prefix}${progress.detail}`
			}) : void 0));
		}
		const outcome = outcomes.pop();
		if (outcomes.length) {
			outcome.dependencies = outcomes;
			outcome.scripts = [.../* @__PURE__ */ new Set([...outcome.scripts, ...outcomes.flatMap((item) => item.scripts)])];
			outcome.skipped = [.../* @__PURE__ */ new Set([...outcome.skipped, ...outcomes.flatMap((item) => item.skipped)])];
			outcome.packages += outcomes.reduce((total, item) => total + item.packages, 0);
		}
		return outcome;
	}
	assertListed(catalog, name) {
		const entry = catalog.get(name);
		if (!entry) throw new MarketError(`${name} is not found in the plugin market list; it cannot be installed`, 404);
		return entry;
	}
	async catalogSource(entry, initial) {
		const pinned = (document) => Object.hasOwn(document.versions ?? {}, entry.version);
		let document;
		try {
			document = await initial;
			if (!document || !pinned(document)) document = await this.registry.packument(entry.name, true, pinned, "install");
		} catch (error) {
			if (!entry.github || !canFallbackToGitHub(error)) throw error;
			return this.github.resolve(entry, this.registry);
		}
		const version = pinned(document) ? document.versions[entry.version] : void 0;
		if (!version) {
			if (entry.github) return this.github.resolve(entry, this.registry);
			throw new MarketError(`${entry.name}: catalog version ${entry.version} is unavailable from the npm registry`, 404);
		}
		if (document.name !== entry.name || version.name !== entry.name || version.version !== entry.version) throw new MarketError(`the registry returned a different package or version for ${entry.name}@${entry.version}`);
		return entry.github ? this.github.resolve(entry, this.registry, version) : { manifest: version };
	}
	planned(source, name) {
		const version = source.manifest;
		if (version.name !== name) throw new MarketError(`the registry returned ${version.name} when ${name} was requested`);
		if (!version.llbot || typeof version.llbot !== "object" || Array.isArray(version.llbot)) throw new MarketError(`${name}@${version.version} is no LuckyLillia plugin: its package.json has no llbot field`);
		try {
			return {
				name,
				version: version.version,
				source,
				dependencies: parsePluginDependencies(version.llbot.dependencies)
			};
		} catch (e) {
			throw new MarketError(`${name}@${version.version}: ${e.message}`);
		}
	}
	/** Resolve the complete plugin graph before writing anything. npm library dependencies stay with Installer. */
	async planPlugins(main, catalog, packument = (name) => this.registry.packument(name, true, void 0, "install"), requestedVersion, checkingUpdates = false) {
		const installed = new Map(this.installedPackages().map((pkg) => [pkg.name, pkg]));
		const installedRequirements = /* @__PURE__ */ new Map();
		for (const pkg of installed.values()) {
			if (pkg.name === main.name) continue;
			for (const [name, range] of Object.entries(parsePluginDependencies(pkg.manifest.dependencies))) installedRequirements.set(name, [...installedRequirements.get(name) ?? [], {
				name,
				range,
				parent: pkg.name
			}]);
		}
		const requirementsOf = (pkg) => Object.entries(pkg.dependencies).map(([name, range]) => ({
			name,
			range,
			parent: pkg.name
		}));
		let attempts = 0;
		let conflict = "plugin dependencies have incompatible version requirements";
		const resolve = async (pending, selected) => {
			if (++attempts > 2048 || selected.size > 128) throw new MarketError("plugin dependency graph is too large or complex", 409);
			if (!pending.length) return selected;
			const [requirement, ...rest] = pending;
			const { name, range, parent } = requirement;
			const selectedPackage = selected.get(name);
			if (selectedPackage) {
				if (matchesPluginVersion(selectedPackage.version, range)) return resolve(rest, selected);
				conflict = `${parent} needs ${name}@${range}, which conflicts with ${selectedPackage.version}`;
				return;
			}
			const ranges = [
				range,
				...rest.filter((dep) => dep.name === name).map((dep) => dep.range),
				...(installedRequirements.get(name) ?? []).map((dep) => dep.range)
			];
			const accepts = (version) => ranges.every((range) => matchesPluginVersion(version, range));
			const reuse = installed.get(currentPackageName(name));
			if (reuse) {
				if (!accepts(reuse.version)) {
					conflict = `${parent} needs ${name}@${ranges.join(" and ")}, but ${reuse.version} is already installed; update that plugin first`;
					return;
				}
				const item = {
					name,
					version: reuse.version,
					dependencies: parsePluginDependencies(reuse.manifest.dependencies)
				};
				const next = new Map(selected).set(name, item);
				return resolve([...rest, ...requirementsOf(item)], next);
			}
			this.assertManageable(name);
			if (requestedVersion) {
				const candidate = await requestedVersion(name, ranges);
				const item = this.planned({ manifest: candidate }, name);
				return resolve([...rest, ...requirementsOf(item)], new Map(selected).set(name, item));
			}
			catalog ??= await this.catalog.load();
			const entry = this.assertListed(catalog, name);
			if (!accepts(entry.version)) {
				conflict = `${parent} needs ${name}@${ranges.join(" and ")}, but the market catalog only lists ${entry.version}`;
				return;
			}
			if (checkingUpdates && entry.github) throw new DeferredGitHubUpdateCheck();
			const source = await this.catalogSource(entry, packument(name));
			const candidate = source.manifest;
			const problem = this.incompatibility(candidate);
			if (problem) {
				conflict = `${parent} needs ${name}, but its catalog version cannot run on this bot: ${problem}`;
				return;
			}
			const item = this.planned(source, name);
			return resolve([...rest, ...requirementsOf(item)], new Map(selected).set(name, item));
		};
		const selected = await resolve(requirementsOf(main), /* @__PURE__ */ new Map([[main.name, main]]));
		if (!selected) throw new MarketError(conflict, 409);
		for (const pkg of installed.values()) {
			if (selected.get(pkg.name)?.source) continue;
			for (const [name, range] of Object.entries(parsePluginDependencies(pkg.manifest.dependencies))) {
				const changed = selected.get(name);
				if (changed?.source && !matchesPluginVersion(changed.version, range)) throw new MarketError(`${pkg.name} needs ${name}@${range}; installing ${changed.version} would break that dependency`, 409);
			}
		}
		const ordered = [];
		const visited = /* @__PURE__ */ new Set();
		const visit = (name, ancestors) => {
			if (ancestors.includes(name)) throw new MarketError(`circular plugin dependencies: ${[...ancestors, name].join(" -> ")}`, 409);
			if (visited.has(name)) return;
			const item = selected.get(name);
			for (const dependency of Object.keys(item.dependencies)) visit(dependency, [...ancestors, name]);
			visited.add(name);
			ordered.push(item);
		};
		visit(main.name, []);
		return ordered;
	}
	async installPackage(source, onProgress) {
		const chosen = source.manifest;
		const { name } = chosen;
		const builtin = this.builtin(name);
		const previous = this.installedPackages().find((pkg) => pkg.name === currentPackageName(name))?.version;
		let instances = [];
		const result = await this.installer.install(source, async (replace) => {
			instances = (await this.ctx.plugins.changePackage({
				root: this.installer.root,
				name,
				kind: "install",
				manifest: chosen,
				builtin: !!builtin
			}, async () => {
				await replace();
				if (builtin) await this.ctx.plugins.approveBuiltinPackage(name, chosen.version);
			})).instances;
		}, onProgress);
		if (builtin) {
			this.ctx.logger("market").info(`updated builtin ${name}@${chosen.version}; restart required`);
			const entries = this.ctx.plugins.list().filter((entry) => entry.name === builtin.entryName);
			return {
				...result,
				previous,
				instances,
				title: entryTitle(entries[0]),
				entries: entries.map((entry) => entry.id),
				reload: {
					status: "restart-required",
					reason: "内置插件更新将在重启 Bot 后生效"
				}
			};
		}
		this.ctx.logger("market").info(`installed ${name}@${chosen.version}${previous ? ` (was ${previous})` : ""}`);
		const canonical = currentPackageName(name);
		const entries = this.ctx.plugins.list().filter((status) => status.name === canonical);
		const outcome = {
			...result,
			previous,
			instances,
			title: entryTitle(entries[0]),
			entries: entries.map((entry) => entry.id)
		};
		const failed = instances.filter((item) => item.status === "failed");
		if (failed.length) outcome.reload = {
			status: "failed",
			reason: failed.map((item) => `${item.instance}: ${item.reason}`).join("; ")
		};
		else if (instances.some((item) => item.status === "reloaded")) outcome.reload = { status: "reloaded" };
		return outcome;
	}
	/** Removes the package and trust; entry configurations can be retained for a later installation. */
	uninstall(name, options = {}) {
		return this.serial(async () => {
			if (this.builtin(name)) throw new MarketError("内置插件不能卸载", 409);
			this.assertManageable(name);
			if (!this.ctx.plugins.packageList().some((pkg) => pkg.name === currentPackageName(name))) throw new MarketError(`${name} is not installed`, 404);
			const removed = this.ctx.plugins.list().filter((entry) => entry.name === name).map((entry) => entry.id);
			const { instances } = await this.ctx.plugins.changePackage({
				root: this.installer.root,
				name,
				kind: "uninstall",
				keepConfig: options.keepConfig
			}, () => this.installer.uninstall(name));
			this.ctx.logger("market").info(`uninstalled ${name}`);
			return {
				removed,
				instances
			};
		});
	}
	serial(task) {
		this.serialPending++;
		const result = this.queue.then(() => this.ctx.plugins.withPackageMutation(this.installer.root, async () => {
			await this.ctx.plugins.scan();
			return task();
		})).finally(() => {
			this.serialPending = Math.max(0, this.serialPending - 1);
		});
		this.queue = result.catch(() => {});
		return result;
	}
	assertManageable(name) {
		if (!this.installer.target(name)) throw new MarketError(`invalid package name ${name}`);
		const builtin = this.builtin(name);
		if (builtin && !builtin.root) return;
		const pkg = builtin ?? this.ctx.plugins.packageList().find((pkg) => pkg.name === currentPackageName(name));
		if (pkg?.root && !this.manages(pkg.name, pkg.root)) throw new MarketError(`${name} is at ${pkg.root}, outside the market's directory ${this.installer.root}; it leaves that copy alone`, 409);
	}
	manages(name, root) {
		const target = this.installer.target(name);
		return this.ctx.plugins.packageRootWritable(this.installer.root) && !!target && path.relative(target, root) === "";
	}
	incompatibility(version) {
		const builtinProblem = this.ctx.plugins.checkBuiltinPackage(version.name, version);
		if (builtinProblem) return builtinProblem;
		const problem = sdkIncompatibility(sdkRangeOf(version.peerDependencies), this.ctx.plugins.hostSdk());
		return problem && `${version.version} ${problem}`;
	}
};
function newer(a, b) {
	try {
		return compareVersions(a, b) > 0;
	} catch {
		return false;
	}
}
var name$16 = "market";
var inject$2 = ["plugins", "http"];
var Config$4 = MarketSchema;
function apply$5(ctx, config) {
	const first = ctx.plugins.config.roots[0];
	if (!first) {
		ctx.logger("market").warn("the plugin service has no plugin directory to install into");
		return;
	}
	let root = path.resolve(first);
	try {
		root = realpathSync(root);
	} catch {}
	const registry = new Registries(registriesOf(config), (url, init) => ctx.http.fetch(url, init));
	const market = new Market(ctx, registry, root, new Catalog(registry, config.catalog), new GitHubPackages(config.githubMirrors, (url, init) => ctx.http.fetch(url, init)));
	market.cleanup().catch((e) => ctx.logger("market").warn(e));
	ctx.inject(["webuiServer"], (ctx) => {
		ctx.webuiServer.route("/api/market", new Hono().route("/api/market", createMarketRoutes(ctx, market)));
	});
}
function createMarketRoutes(ctx, market) {
	const router = new Hono();
	const respond = async (c, task) => {
		try {
			return c.json({
				success: true,
				data: await task() ?? null
			});
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			if (e instanceof MarketError) return c.json({
				success: false,
				message
			}, e.status);
			if (e instanceof ArchiveError) return c.json({
				success: false,
				message
			}, e.status);
			if (e instanceof RegistryError) return c.json({
				success: false,
				message
			}, e.status === 404 ? 404 : 502);
			ctx.logger("market").warn(e);
			return c.json({
				success: false,
				message
			}, 500);
		}
	};
	const body = async (c) => {
		const value = await c.req.json().catch(() => void 0);
		const name = value?.name;
		if (typeof name !== "string" || !name) throw new MarketError("name is required");
		const version = value?.version;
		if (version !== void 0 && (typeof version !== "string" || !version)) throw new MarketError("version should be a non-empty string");
		return {
			name,
			version,
			currentVersion: value?.currentVersion
		};
	};
	router.get("/search", (c) => respond(c, () => {
		const page = Math.max(1, Math.floor(Number(c.req.query("page") ?? 1)) || 1);
		const origin = c.req.query("origin") ?? "all";
		if (origin !== "all" && origin !== "builtin" && origin !== "third-party") throw new MarketError("origin must be all, builtin or third-party");
		const category = c.req.query("category") ?? "all";
		if (category !== "all" && !PLUGIN_CATEGORIES.includes(category)) throw new MarketError(`category must be all or one of ${PLUGIN_CATEGORIES.join(", ")}`);
		return market.search(c.req.query("q")?.trim() ?? "", page, origin, category);
	}));
	router.get("/catalog", (c) => respond(c, () => market.catalogItems()));
	router.get("/installed", (c) => respond(c, () => market.installed()));
	router.get("/updates", (c) => respond(c, () => market.updates()));
	router.get("/progress", (c) => streamSSE(c, async (stream) => {
		const send = (tasks) => {
			stream.writeSSE({
				event: "progress",
				data: JSON.stringify(tasks)
			}).catch(() => {});
		};
		const dispose = market.onProgress(send);
		stream.onAbort(dispose);
		await stream.writeSSE({
			event: "progress",
			data: JSON.stringify(market.progress())
		});
		await new Promise((resolve) => stream.onAbort(resolve));
	}));
	router.post("/install", (c) => respond(c, async () => {
		const { name, version } = await body(c);
		return market.install(name, version);
	}));
	router.post("/update", (c) => respond(c, async () => {
		const { name, version, currentVersion } = await body(c);
		if (!version) throw new MarketError("version is required");
		if (typeof currentVersion !== "string" || !currentVersion) throw new MarketError("currentVersion is required");
		return market.update(name, version, currentVersion);
	}));
	router.post("/install-local", (c) => respond(c, () => withLocalUpload(c.req.raw, market.installer.root, (archive, filename) => market.installLocal(archive, filename))));
	router.post("/uninstall", (c) => respond(c, async () => {
		const value = await c.req.json().catch(() => void 0);
		if (typeof value?.name !== "string" || !value.name) throw new MarketError("name is required");
		if (value.keepConfig !== void 0 && typeof value.keepConfig !== "boolean") throw new MarketError("keepConfig must be a boolean");
		return market.uninstall(value.name, { keepConfig: value.keepConfig });
	}));
	return router;
}
//#endregion
//#region src/main/startupPlugins.ts
var BUILTIN_NAME = /^builtin:[a-z0-9][a-z0-9-]*$/;
var FORBIDDEN_PATH_SEGMENTS = /* @__PURE__ */ new Set([
	"__proto__",
	"constructor",
	"prototype"
]);
var OFFICIAL_PLUGIN_PREFIX = "@luckylillia-dev/plugin-";
var OFFICIAL_PACKAGES = [...new Set(Object.values(RENAMED_PACKAGES).filter((name) => name.startsWith(OFFICIAL_PLUGIN_PREFIX) && name !== "@luckylillia-dev/plugin-sdk"))];
/** Builtins that affect network/registry access apply first so subsequent npm installs pick them up. */
var EARLY_BUILTINS = ["builtin:proxy", "builtin:market"];
/** Only npm names: repeat --plugin, or put several comma-separated names in one value. */
function startupPluginNames(argv = process.argv) {
	const names = /* @__PURE__ */ new Set();
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (arg === "--") break;
		let value;
		if (arg === "--plugin") value = argv[++index];
		else if (arg.startsWith("--plugin=")) value = arg.slice(9);
		else continue;
		if (!value) throw new Error("--plugin 需要 npm 包名，可重复指定多个包");
		for (const part of value.split(",")) {
			const name = part.trim();
			if (!isPackageName(name)) throw new Error("--plugin 只接受 npm 包名，不接受版本、路径或 URL");
			names.add(currentPackageName(name));
		}
		if (names.size > 128) throw new Error("--plugin 最多指定 128 个插件包");
	}
	return [...names];
}
function splitConfigTarget(lhs) {
	if (lhs.startsWith("builtin:")) {
		const rest = lhs.slice(8);
		const colon = rest.indexOf(":");
		if (colon < 0) return { plugin: lhs };
		return {
			plugin: lhs.slice(0, 8 + colon),
			fieldPath: rest.slice(colon + 1)
		};
	}
	const colon = lhs.indexOf(":");
	if (colon < 0) return { plugin: lhs };
	return {
		plugin: lhs.slice(0, colon),
		fieldPath: lhs.slice(colon + 1)
	};
}
/**
* Parses one `--plugin-config` value in either form:
* - Path assignment: `<plugin>:<path>=<value>` (e.g. `qq-official:appId=123456`, `onebot11:connect.0.url=ws://...`)
* - JSON/JSON5 object merge: `<plugin>={...}` (e.g. `satori={"port":5500}`)
*/
/** The `=` between target and value: one inside a list selector (`connect[type=ws]`) is part of the path. */
function assignmentAt(raw) {
	let depth = 0;
	for (let index = 0; index < raw.length; index++) {
		const char = raw[index];
		if (char === "[") depth++;
		else if (char === "]") depth = Math.max(0, depth - 1);
		else if (char === "=" && !depth) return index;
	}
	return -1;
}
function parsePluginConfigSpec(raw) {
	const eq = assignmentAt(raw);
	if (eq <= 0) throw new Error("--plugin-config 格式应为 <插件>:<字段>=<值> 或 <插件>={JSON}，例如 --plugin-config qq-official:appId=123456");
	const lhs = raw.slice(0, eq).trim();
	const rhs = raw.slice(eq + 1);
	const { plugin: rawPlugin, fieldPath } = splitConfigTarget(lhs);
	const plugin = rawPlugin.trim();
	if (plugin.startsWith("builtin:")) {
		if (!BUILTIN_NAME.test(plugin)) throw new Error(`--plugin-config 插件名「${plugin}」无效`);
	} else if (!isPackageName(plugin)) throw new Error(`--plugin-config 插件名「${plugin}」无效，请填写短名、builtin:<名称> 或 npm 包名`);
	const normalizedPlugin = plugin.startsWith("builtin:") ? plugin : currentPackageName(plugin);
	if (fieldPath !== void 0) {
		const trimmedPath = fieldPath.trim();
		if (!trimmedPath) throw new Error(`--plugin-config「${lhs}」缺少字段名`);
		const segments = trimmedPath.split(".");
		if (segments.some((segment) => !segment || FORBIDDEN_PATH_SEGMENTS.has(segment))) throw new Error(`--plugin-config 字段路径「${trimmedPath}」无效`);
		return {
			plugin: normalizedPlugin,
			patch: {
				kind: "set",
				path: segments,
				raw: rhs
			}
		};
	}
	const parsed = parseJsonLike(rhs.trim(), `--plugin-config ${normalizedPlugin}`);
	if (!isPlainObject(parsed)) throw new Error(`--plugin-config ${normalizedPlugin}=<JSON> 必须是 JSON 对象，例如 --plugin-config '${normalizedPlugin}={"key":"value"}'`);
	return {
		plugin: normalizedPlugin,
		patch: {
			kind: "merge",
			value: parsed
		}
	};
}
/** Collects `--plugin-config <spec>` / `--plugin-config=<spec>` arguments in order. */
function startupPluginConfigs(argv = process.argv) {
	const configs = [];
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (arg === "--") break;
		let value;
		if (arg === "--plugin-config") {
			const next = argv[index + 1];
			if (next === void 0 || next.startsWith("-") && !next.includes("=")) throw new Error("--plugin-config 需要配置参数，例如 --plugin-config qq-official:appId=123456");
			value = argv[++index];
		} else if (arg.startsWith("--plugin-config=")) value = arg.slice(16);
		else continue;
		if (!value) throw new Error("--plugin-config 需要配置参数，例如 --plugin-config qq-official:appId=123456");
		configs.push(parsePluginConfigSpec(value));
		if (configs.length > 256) throw new Error("--plugin-config 最多指定 256 项配置");
	}
	return configs;
}
/** LLBot's own flags, which no plugin may declare in `llbot.launch`; every `--plugin*` flag is LLBot's as well. */
var HOST_FLAGS = /* @__PURE__ */ new Set([
	"--instance",
	"--webui-port",
	"--parent-pid",
	"--dev",
	"--debug",
	"--no-supervisor",
	"--no-manager"
]);
var ARG_NAME = /^--[a-z0-9][a-z0-9-]*$/;
/** Variables no plugin may declare: LLBot's own (`LLBOT_*`), Node's and npm's, and the system's. */
var HOST_ENV_PREFIXES = [
	"LLBOT_",
	"NODE_",
	"NPM_",
	"npm_"
];
var SYSTEM_ENV = /* @__PURE__ */ new Set([
	"PATH",
	"HOME",
	"USER",
	"USERNAME",
	"SHELL",
	"LANG",
	"TZ",
	"TMP",
	"TEMP",
	"TMPDIR",
	"PWD",
	"HOSTNAME"
]);
var ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
var FLAGS = {
	key: "arg",
	noun: "参数",
	nameProblem: (flag) => !ARG_NAME.test(flag) ? "参数名只能是 --小写字母、数字和 -" : flag.startsWith("--plugin") || HOST_FLAGS.has(flag) ? "和 LLBot 自己的参数重名" : void 0
};
var VARIABLES = {
	key: "env",
	noun: "环境变量",
	nameProblem: (name) => !ENV_NAME.test(name) ? "变量名只能是大写字母、数字和 _" : HOST_ENV_PREFIXES.some((prefix) => name.startsWith(prefix)) || SYSTEM_ENV.has(name) ? "是 LLBot 或系统自己的变量" : void 0
};
/** What is wrong with a `llbot.launch` item, apart from its names. */
function settingProblem(setting) {
	if (typeof setting.field !== "string" || !setting.field.trim()) return "要用 field 写出对应的配置字段";
	if (setting.arg === void 0 && setting.env === void 0) return "要写出 arg 或 env";
	const { aliases, set } = setting;
	if (aliases !== void 0 && (!isPlainObject(aliases) || Object.values(aliases).some((v) => typeof v !== "string"))) return "aliases 要是 { 给出的值: 配置里的值 }";
	if (set !== void 0 && (!isPlainObject(set) || Object.values(set).some((v) => ![
		"string",
		"number",
		"boolean"
	].includes(typeof v)))) return "set 要是 { 字段: 值 }";
}
/**
* The flags or the variables the plugins declare. An item that is invalid, or a name two plugins declare, is only a
* warning until the name is used; a name a plugin may not have at all is dropped.
*/
function declarations(sources, kind, warn) {
	const declared = /* @__PURE__ */ new Map();
	for (const { target, launch } of sources) {
		if (!Array.isArray(launch)) continue;
		for (const item of launch) {
			if (!isPlainObject(item)) continue;
			const name = item[kind.key];
			if (name === void 0) continue;
			if (typeof name !== "string") {
				warn(`${target} 的 llbot.launch 里 ${kind.key} 要是字符串，已忽略`);
				continue;
			}
			const badName = kind.nameProblem(name);
			if (badName) {
				warn(`${target} 声明的${kind.noun} ${name} 无效（${badName}），已忽略`);
				continue;
			}
			const problem = settingProblem(item);
			const other = declared.get(name);
			if (problem) {
				warn(`${target} 声明的${kind.noun} ${name} 无效（${problem}），已忽略`);
				if (!other) declared.set(name, { problem: `${target} 声明的${kind.noun} ${name} 无效：${problem}` });
			} else if (other && "target" in other && other.target !== target) {
				const message = `${kind.noun} ${name} 同时由 ${other.target} 和 ${target} 声明，无法确定交给谁`;
				warn(message);
				declared.set(name, { problem: message });
			} else if (!other || "target" in other) declared.set(name, {
				target,
				setting: item
			});
		}
	}
	return declared;
}
function pathPatch(target, fieldPath, raw, name) {
	const segments = fieldPath.trim().split(".");
	if (segments.some((segment) => !segment || FORBIDDEN_PATH_SEGMENTS.has(segment))) throw new Error(`${target} 的 ${name} 对应的字段「${fieldPath}」无效`);
	return {
		plugin: target,
		patch: {
			kind: "set",
			path: segments,
			raw
		}
	};
}
/** The settings one given value writes: its field, then what the item sets along with it. */
function patchesOf({ target, setting }, raw, name) {
	return [pathPatch(target, setting.field, setting.aliases?.[raw] ?? raw, name), ...Object.entries(setting.set ?? {}).map(([field, value]) => pathPatch(target, field, String(value), name))];
}
/**
* The settings that the launch flags and environment variables installed plugins declare (`llbot.launch`) write, as
* `--plugin-config` would: the variables first, then the flags in command-line order, so a flag wins over a variable
* for the same field. A flag or variable nobody declares is left alone: LLBot or a plugin may read it itself. An empty
* variable counts as unset, as `NAME=` in a compose file whose value is not given.
*/
function startupLaunchSettings(sources, argv = process.argv, warn = () => {}, env = process.env) {
	const configs = [];
	for (const sourceProblem of sources.filter((source) => source.launch !== void 0 && !Array.isArray(source.launch))) warn(`${sourceProblem.target} 的 llbot.launch 要是列表，已忽略`);
	for (const [name, found] of declarations(sources, VARIABLES, warn)) {
		const raw = env[name];
		if (raw === void 0 || !raw.trim()) continue;
		if ("problem" in found) throw new Error(found.problem);
		configs.push(...patchesOf(found, raw.trim(), name));
	}
	const flags = declarations(sources, FLAGS, warn);
	if (flags.size) for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (arg === "--") break;
		const eq = arg.indexOf("=");
		const flag = eq < 0 ? arg : arg.slice(0, eq);
		const found = flags.get(flag);
		if (!found) continue;
		if ("problem" in found) throw new Error(found.problem);
		let raw;
		if (eq >= 0) raw = arg.slice(eq + 1);
		else if (index + 1 < argv.length && !argv[index + 1].startsWith("--")) raw = argv[++index];
		if (raw === void 0) throw new Error(`参数 ${flag} 需要一个值，例如 ${flag}=<值>`);
		configs.push(...patchesOf(found, raw, flag));
	}
	if (configs.length > 256) throw new Error("启动参数和环境变量最多写入 256 项配置");
	return configs;
}
/** The launch settings the plugins found declare, for startupLaunchSettings(). */
function pluginLaunchSources(ctx) {
	const sources = /* @__PURE__ */ new Map();
	for (const pkg of ctx.plugins.packageList()) {
		const entry = pkg.manifest.builtin?.entry;
		if (typeof entry === "string" && entry.startsWith("builtin:")) continue;
		if (pkg.manifest.launch !== void 0) sources.set(pkg.name, {
			target: pkg.name,
			launch: pkg.manifest.launch
		});
	}
	for (const status of ctx.plugins.list()) if (status.builtin && status.manifest.launch !== void 0) sources.set(status.name, {
		target: status.name,
		launch: status.manifest.launch
	});
	return [...sources.values()];
}
/** Flag names that look like they carry a secret, whoever reads the flag: the startup log shows *** instead. */
var SECRET_FLAG = /-(?:token|secret|password|key)$/;
function redactConfigValue(raw) {
	const eq = assignmentAt(raw);
	if (eq <= 0) return "***";
	const { plugin, fieldPath } = splitConfigTarget(raw.slice(0, eq).trim());
	return fieldPath !== void 0 ? `${plugin}:${fieldPath}=***` : `${plugin}={...}`;
}
/** Keeps `--plugin-config` targets visible in startup logs without leaking secrets or tokens. */
function redactStartupArgv(argv) {
	const redacted = [];
	let stop = false;
	for (let index = 0; index < argv.length; index++) {
		const arg = argv[index];
		if (!stop && arg === "--") {
			stop = true;
			redacted.push(arg);
			continue;
		}
		if (!stop && arg === "--plugin-config" && index + 1 < argv.length) {
			redacted.push(arg, redactConfigValue(argv[++index]));
			continue;
		}
		if (!stop && arg.startsWith("--plugin-config=")) {
			redacted.push(`--plugin-config=${redactConfigValue(arg.slice(16))}`);
			continue;
		}
		if (!stop && arg.startsWith("--")) {
			const eq = arg.indexOf("=");
			const flag = eq < 0 ? arg : arg.slice(0, eq);
			if (SECRET_FLAG.test(flag)) {
				if (eq >= 0) redacted.push(`${flag}=***`);
				else {
					redacted.push(arg);
					if (index + 1 < argv.length && !argv[index + 1].startsWith("--")) {
						index++;
						redacted.push("***");
					}
				}
				continue;
			}
		}
		redacted.push(arg);
	}
	return redacted;
}
function shortAliasOf(pkgName) {
	return (pkgName.includes("/") ? pkgName.slice(pkgName.indexOf("/") + 1) : pkgName).replace(/^(?:lucky-?lillia-plugin-|plugin-)/, "");
}
/**
* Resolves a user-friendly target (`qq-official`, `onebot11`, `builtin:proxy`, `@luckylillia-dev/plugin-milky`, ...)
* to the canonical builtin entry name or npm package name.
*/
function resolvePluginConfigTarget(rawTarget, builtins, knownPackages) {
	if (rawTarget.startsWith("builtin:")) {
		if (builtins.includes(rawTarget)) return rawTarget;
		const names = builtins.map((name) => name.slice(8)).join("、");
		throw new Error(`找不到内置插件「${rawTarget}」，可用内置插件：${names}`);
	}
	const canonical = currentPackageName(rawTarget);
	if (canonical.includes("/")) return canonical;
	const asBuiltin = `builtin:${canonical}`;
	if (builtins.includes(asBuiltin)) return asBuiltin;
	const uniqueKnown = [...new Set(knownPackages)];
	if (uniqueKnown.includes(canonical)) return canonical;
	const officialCandidates = [`${OFFICIAL_PLUGIN_PREFIX}${canonical}`, `@luckylillia-dev/${canonical}`];
	for (const candidate of officialCandidates) if (uniqueKnown.includes(candidate)) return candidate;
	const suffixMatches = uniqueKnown.filter((pkg) => {
		return (pkg.includes("/") ? pkg.slice(pkg.indexOf("/") + 1) : pkg) === canonical || shortAliasOf(pkg) === canonical;
	});
	if (suffixMatches.length === 1) return suffixMatches[0];
	if (suffixMatches.length > 1) throw new Error(`插件短名「${rawTarget}」匹配到多个插件（${suffixMatches.join("、")}），请填写完整包名`);
	for (const candidate of officialCandidates) if (OFFICIAL_PACKAGES.includes(candidate)) return candidate;
	return canonical;
}
function summarizePatches(patches) {
	const keys = /* @__PURE__ */ new Set();
	for (const patch of patches) if (patch.kind === "set") keys.add(patch.path.join("."));
	else for (const key of Object.keys(patch.value)) keys.add(key);
	return [...keys].join("、") || "配置";
}
/** Do not include registry credentials or signed tarball queries in startup errors. */
function startupPluginError(error) {
	return (error instanceof Error ? error.message : String(error)).replace(/https?:\/\/[^\s，。；、）)》」"']+/g, (raw) => {
		const trailing = raw.endsWith(":") ? ":" : "";
		const candidate = trailing ? raw.slice(0, -1) : raw;
		try {
			const url = new URL(candidate);
			return (url.pathname === "/" && !candidate.endsWith("/") ? url.origin : url.origin + url.pathname) + trailing;
		} catch {
			return "[registry URL]" + trailing;
		}
	});
}
function installer(ctx) {
	const first = ctx.plugins.config.roots[0];
	if (!first) throw new Error("没有可安装插件的目录");
	let root = path.resolve(first);
	try {
		root = realpathSync(root);
	} catch {}
	const config = new MarketSchema(ctx.plugins.entrySettings("builtin:market")?.config);
	return new Market(ctx, new Registries(registriesOf(config), (url, init) => ctx.http.fetch(url, init)), root);
}
/** CLI selection explicitly authorizes trust for requested packages and their required plugin dependencies. */
async function startRequestedPlugins(ctx, names, source, configs = [], installedLaunch) {
	if (!names.length && !configs.length) return;
	const logger = ctx.logger("startup-plugins");
	const listed = ctx.plugins.list();
	const builtins = listed.filter((entry) => entry.builtin).map((entry) => entry.name);
	const knownPackages = [...listed.filter((entry) => !entry.builtin).map((entry) => entry.packageName ?? entry.name), ...names];
	const builtinPatches = /* @__PURE__ */ new Map();
	const packagePatches = /* @__PURE__ */ new Map();
	const packageTargets = new Set(names);
	for (const item of configs) {
		const target = resolvePluginConfigTarget(item.plugin, builtins, knownPackages);
		const bucket = target.startsWith("builtin:") ? builtinPatches : packagePatches;
		const group = bucket.get(target) ?? [];
		group.push(item.patch);
		bucket.set(target, group);
		if (!target.startsWith("builtin:")) packageTargets.add(target);
	}
	const failures = [];
	const check = (status) => {
		if ([
			"failed",
			"missing",
			"incompatible"
		].includes(status.state) || status.disabled || !status.builtin && !status.trusted) throw new Error(status.error ?? `${status.name} 未能启用（${status.state}）`);
		logger.info(`${status.name} 已启用${status.state === "pending" ? "，等待所需服务就绪" : ""}`);
	};
	const orderedBuiltins = [...EARLY_BUILTINS.filter((name) => builtinPatches.has(name)), ...[...builtinPatches.keys()].filter((name) => !EARLY_BUILTINS.includes(name))];
	for (const name of orderedBuiltins) {
		const patches = builtinPatches.get(name);
		try {
			const entry = ctx.plugins.list().find((item) => item.name === name);
			if (!entry) throw new Error(`找不到内置插件 ${name}`);
			const updated = await ctx.plugins.patchConfig(entry.id, patches, { enabled: true });
			logger.info(`${name} 已应用命令行配置（${summarizePatches(patches)}）`);
			check(entry.disabled ? await ctx.plugins.enable(entry.id, { trust: true }) : updated);
		} catch (error) {
			const message = `${name}: ${startupPluginError(error)}`;
			logger.error(message);
			failures.push(message);
		}
	}
	if (packageTargets.size) {
		const market = source ?? installer(ctx);
		const completed = /* @__PURE__ */ new Set();
		for (const requested of packageTargets) try {
			const plan = await market.ensureRequested(requested);
			const fromLaunch = /* @__PURE__ */ new Map();
			for (const item of installedLaunch?.(plan.names.filter((name) => !completed.has(name))) ?? []) if (!item.plugin.startsWith("builtin:")) fromLaunch.set(item.plugin, [...fromLaunch.get(item.plugin) ?? [], item.patch]);
			for (const name of plan.names) {
				if (completed.has(name)) continue;
				const patches = [...fromLaunch.get(name) ?? [], ...packagePatches.get(name) ?? []];
				const entries = ctx.plugins.list().filter((entry) => entry.name === name || entry.packageName === name);
				if (!entries.length) {
					if (patches?.length) {
						const created = await ctx.plugins.add(name, void 0, {
							trust: true,
							disabled: true
						});
						await ctx.plugins.patchConfig(created.id, patches, { enabled: true });
						logger.info(`${name} 已应用命令行配置（${summarizePatches(patches)}）`);
						check(await ctx.plugins.enable(created.id, { trust: true }));
					} else check(await ctx.plugins.add(name, void 0, { trust: true }));
				} else {
					const enabled = entries.filter((entry) => !entry.disabled);
					const targets = enabled.length ? enabled : entries.slice(0, 1);
					for (const entry of targets) {
						if (patches?.length) {
							await ctx.plugins.patchConfig(entry.id, patches, { enabled: true });
							logger.info(`${name} 已应用命令行配置（${summarizePatches(patches)}）`);
						}
						check(await ctx.plugins.enable(entry.id, { trust: true }));
					}
				}
				completed.add(name);
			}
		} catch (error) {
			const message = `${requested}: ${startupPluginError(error)}`;
			logger.error(message);
			failures.push(message);
		}
	}
	if (failures.length) throw new Error(`启动插件未全部就绪：${failures.join("; ")}`);
}
//#endregion
//#region src/common/logger.ts
var logger_exports = /* @__PURE__ */ __exportAll({
	bindLoggerFactory: () => bindLoggerFactory,
	getLogLevel: () => getLogLevel,
	getLogger: () => getLogger,
	isDebugEnabled: () => isDebugEnabled,
	setConfigLogLevel: () => setConfigLogLevel
});
defaultFormatters.h = (value) => Buffer.isBuffer(value) ? value.toString("hex") : value == null ? "" : String(value);
var DEBUG_ARGV = process.argv.includes("--debug");
var LEVELS = {
	error: 0,
	warn: 1,
	info: 2,
	debug: 3
};
var configLevel = LEVELS.info;
var makeLogger;
var cache = /* @__PURE__ */ new Map();
function isDebugEnabled() {
	return getLogLevel() === LEVELS.debug;
}
function getLogLevel() {
	return DEBUG_ARGV ? LEVELS.debug : configLevel;
}
function setConfigLogLevel(level) {
	configLevel = level !== void 0 && Object.hasOwn(LEVELS, level) ? LEVELS[level] : LEVELS.info;
}
function bindLoggerFactory(factory) {
	makeLogger = factory;
}
/** 给拿不到 ctx 的模块用。每次调用才解析真 logger: 模块 import 时工厂多半还没注入 */
function getLogger(namespace) {
	const forward = (level) => (...args) => resolve$1(namespace)[level](...args);
	return {
		error: forward("error"),
		warn: forward("warn"),
		info: forward("info"),
		debug: forward("debug")
	};
}
function resolve$1(namespace) {
	const factory = makeLogger;
	if (!factory) return consoleShim(namespace);
	let lg = cache.get(namespace);
	if (!lg) {
		lg = factory(namespace);
		cache.set(namespace, lg);
	}
	return lg;
}
function consoleShim(namespace) {
	const p = `[${namespace}]`;
	return {
		error: (...a) => console.error(p, ...a),
		warn: (...a) => {
			if (getLogLevel() >= LEVELS.warn) console.warn(p, ...a);
		},
		info: (...a) => {
			if (getLogLevel() >= LEVELS.info) console.info(p, ...a);
		},
		debug: (...a) => {
			if (isDebugEnabled()) console.debug(p, ...a);
		}
	};
}
var LOG_FILE = /^llbot-.*\.log$/;
/**
* The pid keeps two processes sharing one data directory (or one restarting within the same second) from
* appending to the same file.
*/
function logFilename(now = /* @__PURE__ */ new Date(), pid = process.pid) {
	return `llbot-${now.toLocaleString("zh-CN")}-${pid}.log`.replace(/\//g, "-").replace(/:/g, "-");
}
/** Only `llbot-*.log`. Age alone decides, so a file another process is writing is never old. */
async function pruneOldLogs(dir, now = Date.now(), retentionDays = 14) {
	const cutoff = now - retentionDays * 24 * 60 * 60 * 1e3;
	const removed = [];
	for (const name of await readdir(dir).catch(() => [])) {
		if (!LOG_FILE.test(name)) continue;
		const file = path.join(dir, name);
		const info = await stat$1(file).catch(() => void 0);
		if (!info?.isFile() || info.mtimeMs >= cutoff) continue;
		await unlink(file).then(() => removed.push(name), () => {});
	}
	return removed;
}
//#endregion
//#region src/main/log.ts
var log_exports = /* @__PURE__ */ __exportAll({
	default: () => Log,
	getLogCache: () => getLogCache
});
var MAX_FILE_SIZE = 5242880;
var MAX_ENTRIES = 1e4;
var LOG_CACHE_SIZE = 800;
var logCache = [];
function getLogCache() {
	return logCache;
}
var inspectFormatter = (value, target) => {
	return inspect(value, {
		colors: !!target.colors,
		depth: Infinity,
		compact: true,
		breakLength: Infinity
	});
};
var Log = class {
	ctx;
	static name = "log";
	exportFile;
	currentFile;
	currentEntries;
	currentSize;
	colors;
	showTime;
	levels;
	maxLength;
	label;
	formatters;
	constructor(ctx) {
		this.ctx = ctx;
		this.exportFile = true;
		this.currentFile = path.join(LOG_DIR, logFilename());
		this.currentEntries = 0;
		this.currentSize = 0;
		pruneOldLogs(LOG_DIR).catch(noop);
		this.colors = false;
		this.showTime = "yyyy-MM-dd hh:mm:ss ";
		this.levels = { default: getLogLevel() };
		this.formatters = {
			o: inspectFormatter,
			O: inspectFormatter
		};
		stat(this.currentFile, (err, stats) => {
			if (!err && stats) this.currentSize = stats.size;
		});
		ctx.on("llob/config-updated", (input) => {
			this.exportFile = input.log;
		});
		ctx.logger.exporter(this);
	}
	export(message) {
		const dateTime = new Date(message.ts);
		const dateTimeStr = `${dateTime.getFullYear()}-${(dateTime.getMonth() + 1).toString().padStart(2, "0")}-${dateTime.getDate().toString().padStart(2, "0")} ${dateTime.getHours().toString().padStart(2, "0")}:${dateTime.getMinutes().toString().padStart(2, "0")}:${dateTime.getSeconds().toString().padStart(2, "0")}`;
		const fiber = message.fiber?.deref();
		const plugin = fiber && this.ctx.get("plugins")?.logSource(fiber);
		const logRecord = {
			timestamp: message.ts,
			type: message.type,
			source: message.name,
			plugin,
			content: Logger.format(this, message),
			dateTimeStr
		};
		logCache.push(logRecord);
		if (logCache.length > LOG_CACHE_SIZE) logCache.shift();
		this.ctx.parallel("llob/log", logRecord);
		if (!this.exportFile) return;
		if (this.currentSize >= MAX_FILE_SIZE || this.currentEntries >= MAX_ENTRIES) this.rotate();
		try {
			const content = this.render(message, plugin?.title) + "\n";
			appendFile(this.currentFile, content, noop);
			this.currentEntries++;
			this.currentSize += Buffer.byteLength(content);
		} catch {}
	}
	render(message, pluginTitle) {
		const name = pluginTitle ? `[${pluginTitle}] ${message.name}` : message.name;
		const prefix = `[${message.type[0].toUpperCase()}]`;
		const space = " ".repeat(this.label?.margin ?? 1);
		let indent = 3 + space.length, output = "";
		if (this.showTime) {
			indent += this.showTime.length;
			output += Logger.color(this, 8, Time.template(this.showTime));
		}
		const code = Logger.code(message.name, this.colors);
		const label = Logger.color(this, code, name, ";1");
		const padLength = (this.label?.width ?? 0) + label.length - name.length;
		if (this.label?.align === "right") {
			output += label.padStart(padLength) + space + prefix + space;
			indent += (this.label.width ?? 0) + space.length;
		} else output += prefix + space + label.padEnd(padLength) + space;
		output += Logger.format(this, message).replace(/\n/g, "\n" + " ".repeat(indent));
		return output;
	}
	rotate() {
		this.currentFile = path.join(LOG_DIR, logFilename());
		this.currentEntries = 0;
		this.currentSize = 0;
		pruneOldLogs(LOG_DIR).catch(noop);
	}
};
//#endregion
//#region node_modules/@cordisjs/plugin-logger-console/lib/browser.js
var ConsoleExporter = class {
	constructor(ctx, config = {}) {
		this.ctx = ctx;
		Object.assign(this, this.getDefaults(), config);
		this.timestamp = Date.now();
		ctx.logger.exporter(this);
	}
	static name = "logger-console";
	static Config = Schema.object({
		colors: Schema.union([Schema.const(false), Schema.number()]),
		maxLength: Schema.number(),
		levels: Schema.dict(Schema.number()),
		showDiff: Schema.boolean().default(false),
		showTime: Schema.string().default("yyyy-MM-dd hh:mm:ss "),
		label: Schema.object({
			width: Schema.number(),
			margin: Schema.number(),
			align: Schema.union(["left", "right"])
		})
	});
	colors;
	maxLength;
	levels;
	showDiff;
	showTime;
	label;
	timestamp;
	formatters = {};
	getDefaults() {
		return {
			colors: false,
			showTime: "yyyy-MM-dd hh:mm:ss ",
			showDiff: false
		};
	}
	export(message) {
		console.log(this.render(message));
	}
	render(message) {
		const prefix = `[${message.type[0].toUpperCase()}]`;
		const space = " ".repeat(this.label?.margin ?? 1);
		let indent = 3 + space.length, output = "";
		if (this.showTime) {
			indent += this.showTime.length;
			output += Logger.color(this, 8, Time.template(this.showTime));
		}
		const code = Logger.code(message.name, this.colors);
		const label = Logger.color(this, code, message.name, ";1");
		const padLength = (this.label?.width ?? 0) + label.length - message.name.length;
		if (this.label?.align === "right") {
			output += label.padStart(padLength) + space + prefix + space;
			indent += (this.label.width ?? 0) + space.length;
		} else output += prefix + space + label.padEnd(padLength) + space;
		output += Logger.format(this, message).replace(/\n/g, "\n" + " ".repeat(indent));
		if (this.showDiff && this.timestamp) {
			const diff = message.ts - this.timestamp;
			output += Logger.color(this, code, " +" + Time.format(diff));
		}
		this.timestamp = message.ts;
		return output;
	}
};
var ConsoleExporter2 = class extends ConsoleExporter {
	static name = "logger-console";
	export(message) {
		const prefix = `[${message.type[0].toUpperCase()}] ${message.name}`;
		const method = message.type === "error" ? "error" : message.type === "warn" ? "warn" : "log";
		console[method](prefix, ...message.args);
	}
};
var browser_default = ConsoleExporter2;
//#endregion
//#region node_modules/@cordisjs/plugin-timer/lib/index.js
var __defProp$3 = Object.defineProperty;
var __name$3 = (target, value) => __defProp$3(target, "name", {
	value,
	configurable: true
});
var TimerService = class extends Service {
	static {
		__name$3(this, "TimerService");
	}
	constructor(ctx) {
		super(ctx, "timer");
		ctx.mixin("timer", [
			"timeout",
			"interval",
			"throttle",
			"debounce",
			"setTimeout",
			"setInterval"
		]);
	}
	/** @deprecated use `ctx.timeout()` instead */
	setTimeout(callback, delay) {
		return this.timeout(callback, delay);
	}
	/** @deprecated use `ctx.interval()` instead */
	setInterval(callback, delay) {
		return this.interval(callback, delay);
	}
	timeout(...args) {
		const callback = typeof args[0] === "function" ? args.shift() : void 0;
		const delay = args[0];
		if (callback) {
			const dispose = this.ctx.effect(() => {
				const timer = setTimeout(() => {
					dispose();
					callback();
				}, delay);
				return () => clearTimeout(timer);
			}, "ctx.timeout()");
			return dispose;
		} else {
			const { promise, resolve, reject } = Promise.withResolvers();
			const dispose = this.ctx.effect(() => {
				const timer = setTimeout(resolve, delay);
				return () => {
					clearTimeout(timer);
					reject(/* @__PURE__ */ new Error("Context has been disposed"));
				};
			}, "ctx.timeout()");
			return promise.finally(dispose);
		}
	}
	interval(...args) {
		const callback = typeof args[0] === "function" ? args.shift() : void 0;
		const delay = args[0];
		if (callback) return this.ctx.effect(() => {
			const timer = setInterval(callback, delay);
			return () => clearInterval(timer);
		}, "ctx.interval()");
		else {
			let done;
			const nextTasks = [];
			const dispose = this.ctx.effect(() => {
				const timer = setInterval(() => {
					nextTasks.shift()?.resolve({
						done: false,
						value: void 0
					});
				}, delay);
				return () => {
					clearInterval(timer);
					if (done) return;
					done = {
						kind: "throw",
						reason: /* @__PURE__ */ new Error("Context has been disposed")
					};
					for (const task of nextTasks.splice(0)) task.reject(done.reason);
				};
			}, "ctx.interval()");
			return {
				next: /* @__PURE__ */ __name$3(() => {
					if (!done) {
						const task = Promise.withResolvers();
						nextTasks.push(task);
						return task.promise;
					}
					if (done.kind === "return") return Promise.resolve({
						done: true,
						value: done.value
					});
					return Promise.reject(done.reason);
				}, "next"),
				return: /* @__PURE__ */ __name$3((value) => {
					if (!done) done = {
						kind: "return",
						value
					};
					for (const task of nextTasks.splice(0)) task.resolve({
						done: true,
						value
					});
					dispose();
					return Promise.resolve({
						done: true,
						value
					});
				}, "return"),
				throw: /* @__PURE__ */ __name$3((reason) => {
					if (!done) done = {
						kind: "throw",
						reason
					};
					for (const task of nextTasks.splice(0)) task.reject(reason);
					dispose();
					return Promise.resolve({
						done: true,
						value: void 0
					});
				}, "throw"),
				[Symbol.asyncIterator]() {
					return this;
				}
			};
		}
	}
	_schedule(label, trigger) {
		let timer;
		let isDisposed = false;
		const dispose = this.ctx.effect(() => () => {
			isDisposed = true;
			clearTimeout(timer);
			timer = void 0;
		}, label);
		const wrapper = /* @__PURE__ */ __name$3((...args) => {
			if (isDisposed) return;
			clearTimeout(timer);
			timer = trigger(args);
		}, "wrapper");
		wrapper.dispose = dispose;
		return wrapper;
	}
	throttle(callback, delay, noTrailing) {
		let lastCall = -Infinity;
		const execute = /* @__PURE__ */ __name$3((...args) => {
			lastCall = Date.now();
			callback(...args);
		}, "execute");
		return this._schedule("ctx.throttle()", (args) => {
			const remaining = delay - Date.now() + lastCall;
			if (remaining <= 0) execute(...args);
			else if (!noTrailing) return setTimeout(execute, remaining, ...args);
		});
	}
	debounce(callback, delay) {
		return this._schedule("ctx.debounce()", (args) => {
			return setTimeout(callback, delay, ...args);
		});
	}
};
var index_default$2 = TimerService;
//#endregion
//#region src/common/utils/ffmpeg.ts
var FFMPEG_PLUGIN = "@luckylillia-dev/plugin-ffmpeg";
var FFmpegUnavailableError = class extends Error {
	code = "FFMPEG_PLUGIN_MISSING";
	constructor(message = `未安装或未启用 FFmpeg 插件（${FFMPEG_PLUGIN}），请安装并启用后重试`) {
		super(message);
		this.name = "FFmpegUnavailableError";
	}
};
var active;
/** Bridges the optional service to existing media helpers used by separately updated builtin packages. */
function installFFmpegBridge(ctx) {
	ctx.inject(["ffmpeg"], (scope) => {
		const binding = { api: scope.ffmpeg };
		scope.effect(() => {
			active = binding;
			return () => {
				if (active === binding) active = void 0;
			};
		});
	});
}
/** No native module is imported by the host. Availability follows the external plugin's lifecycle. */
function tryGetFFmpegAddon() {
	return active?.api;
}
function getFFmpegAddon() {
	const api = tryGetFFmpegAddon();
	if (!api) throw new FFmpegUnavailableError();
	return api;
}
//#endregion
//#region src/common/utils/audioFormat.ts
var audioFormat_exports = /* @__PURE__ */ __exportAll({
	isSilk: () => isSilk,
	isWav: () => isWav
});
var SILK_HEADER = Buffer.from("#!SILK_V3");
/** Only sniffs the container header; actual packet validation belongs to the codec plugin. */
function isSilk(data) {
	const offset = data[0] === 2 ? 1 : 0;
	return data.subarray(offset, offset + SILK_HEADER.length).equals(SILK_HEADER);
}
function isWav(data) {
	return data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WAVE";
}
//#endregion
//#region src/common/utils/audio.ts
var audio_exports = /* @__PURE__ */ __exportAll({
	decodeSilk: () => decodeSilk,
	encodeSilk: () => encodeSilk
});
function getSilkAddon() {
	const native = getFFmpegAddon();
	if (typeof native.silkVersion !== "function") throw new FFmpegUnavailableError(`当前 FFmpeg 插件不支持 SILK，请更新并启用 ${FFMPEG_PLUGIN}（1.1.0 或更新版本）后重试`);
	return native;
}
async function encodeSilk(ctx, filePath) {
	if (isSilk(await fsPromise.readFile(filePath))) {
		let duration = 1;
		const native = tryGetFFmpegAddon();
		if (typeof native?.silkVersion === "function") try {
			duration = (await native.probe(filePath)).duration;
		} catch (error) {
			ctx.logger.warn("获取语音文件时长失败，默认为 1 秒", filePath, error);
		}
		else ctx.logger.warn(`SILK 文件直接发送，时长默认为 1 秒；安装或更新并启用 ${FFMPEG_PLUGIN} 可读取准确时长`);
		return {
			converted: false,
			path: filePath,
			duration
		};
	}
	const native = getSilkAddon();
	const output = path.join(TEMP_DIR, randomUUID() + ".silk");
	ctx.logger.info(`语音文件 ${filePath} 需要转换成 SILK`);
	try {
		await native.transcodeAudio(filePath, output, { format: "silk" });
		const { duration } = await native.probe(output);
		return {
			converted: true,
			path: output,
			duration
		};
	} catch (error) {
		await fsPromise.unlink(output).catch(() => {});
		throw error;
	}
}
async function decodeSilk(ctx, inputFilePath, outFormat) {
	const native = getSilkAddon();
	const output = path.join(TEMP_DIR, randomUUID() + "." + outFormat);
	try {
		await native.transcodeAudio(inputFilePath, output, { format: outFormat });
		return output;
	} catch (error) {
		await fsPromise.unlink(output).catch(() => {});
		ctx.logger.error("SILK 原生转换失败：", error);
		throw error;
	}
}
//#endregion
//#region src/plugin/host/watcher.ts
/**
* Reports the top-level package directory each change under a root belongs to. Debouncing is up to
* the caller. fs.watch rides on inotify on Linux, which docker bind mounts often do not deliver;
* the WebUI reload button is the fallback there.
*/
function watchPluginRoots(roots, onChange, onError) {
	const watchers = [];
	for (const root of roots) {
		if (!existsSync(root)) continue;
		try {
			const watcher = watch(root, { recursive: true }, (_event, filename) => {
				if (!filename) return;
				const parts = filename.toString().split(/[\\/]/);
				if (parts.some((part) => part === "node_modules" || part.startsWith("."))) return;
				const depth = parts[0].startsWith("@") ? 2 : 1;
				if (parts.length < depth) return;
				onChange(path.join(root, ...parts.slice(0, depth)));
			});
			watcher.on("error", onError);
			watchers.push(watcher);
		} catch (e) {
			onError(e);
		}
	}
	return () => {
		for (const watcher of watchers) watcher.close();
	};
}
//#endregion
//#region src/plugin/host/storage.ts
var BUILTIN_PREFIX = "builtin:";
var WINDOWS_RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
/**
* The directory a package's data lives under. npm names hold at most one slash and never a `+`, so
* `@scope/name` -> `@scope+name` cannot collide; builtins get `_builtin+<name>` (a colon is not allowed in a
* Windows path, and no npm name starts with `_`). Anything else, e.g. a hand-edited entry, must not be able
* to step outside the data root.
*/
function dataKey(name) {
	const key = name.startsWith(BUILTIN_PREFIX) ? `_builtin+${name.slice(8)}` : name.replace("/", "+");
	if (!/^[\w@~+-][\w.~+-]*$/.test(key) || key.endsWith(".") || WINDOWS_RESERVED.test(key)) throw new Error(`cannot derive a data directory from plugin name ${JSON.stringify(name)}`);
	return key;
}
/** `platform:selfId` as one directory name, `platform+selfId`; what could leave the directory is refused. */
function botKey(sid) {
	const key = normalizePlatformId(sid).replace(":", "+");
	if (!/^[\w.~@-]+\+[\w.~@-]+$/.test(key) || key.endsWith(".") || WINDOWS_RESERVED.test(key)) throw new Error(`cannot derive a data directory from bot ${JSON.stringify(sid)}`);
	return key;
}
var PluginDataDirs = class {
	root;
	hostRoot;
	entries = /* @__PURE__ */ new WeakMap();
	storages = /* @__PURE__ */ new WeakMap();
	constructor(root, hostRoot) {
		this.root = root;
		this.hostRoot = hostRoot;
	}
	sharedDir(name) {
		return path.join(this.root, dataKey(name), "shared");
	}
	hostDir(name) {
		return path.join(this.hostRoot ?? this.root, dataKey(name));
	}
	/**
	* The entry's `ctx.baseUrl`: ecosystem plugins such as @cordisjs/plugin-database-sqlite resolve relative
	* paths with `new URL(path, ctx.baseUrl)`. The trailing separator matters, or the last segment is dropped.
	* Undefined for a name no directory can be derived from, so that does not stop the entry from mounting.
	*/
	baseUrl(name) {
		try {
			return pathToFileURL(this.sharedDir(name) + path.sep).href;
		} catch {
			return;
		}
	}
	/** Called once per mount, before the plugin's apply runs. */
	register(entry, name) {
		this.entries.set(entry, name);
	}
	/**
	* The storage for code running in `caller`'s fiber, or undefined outside any entry. Found by walking up
	* to the fiber the entry was mounted as. Storage does not depend on a protocol or login state.
	*/
	storageOf(caller) {
		const cached = this.storages.get(caller);
		if (cached) return cached;
		for (let fiber = caller;; fiber = fiber.parent.fiber) {
			const name = this.entries.get(fiber);
			if (name !== void 0) {
				const storage = { dir: (scope, bot) => this.dir(name, scope, bot) };
				this.storages.set(caller, storage);
				return storage;
			}
			if (fiber.parent.fiber === fiber) return;
		}
	}
	async dir(name, scope = "global", bot) {
		let dir;
		if (scope === "global") dir = this.sharedDir(name);
		else if (scope === "host") dir = this.hostDir(name);
		else if (scope === "bot") {
			const sid = typeof bot === "string" ? bot : bot?.sid;
			if (typeof sid !== "string") throw new TypeError(`ctx.storage.dir('bot', bot): expected a bot or its sid`);
			dir = path.join(this.root, dataKey(name), "bots", botKey(sid));
			const normalizedSid = normalizePlatformId(sid);
			if (normalizedSid.startsWith("ntqq:") && !await this.directoryExists(dir)) {
				const selfId = normalizedSid.slice(5);
				const legacyBot = path.join(this.root, dataKey(name), "bots", `luckylillia+${selfId}`);
				if (await this.directoryExists(legacyBot)) dir = legacyBot;
				else if (/^[0-9]+$/.test(selfId)) {
					const legacy = path.join(this.root, dataKey(name), selfId);
					if (await this.directoryExists(legacy)) dir = legacy;
				}
			}
		} else throw new TypeError(`ctx.storage.dir(): unknown scope ${JSON.stringify(scope)}, expected 'global', 'host' or 'bot'`);
		await mkdir(dir, { recursive: true });
		return dir;
	}
	async directoryExists(dir) {
		try {
			if (!(await stat$1(dir)).isDirectory()) throw new Error(`plugin data path is not a directory: ${dir}`);
			return true;
		} catch (error) {
			if (error.code === "ENOENT") return false;
			throw error;
		}
	}
};
//#endregion
//#region src/plugin/host/secrets.ts
/** What describe() shows for a stored secret; writing it back (or an empty string) keeps the stored one. */
var SECRET_MASK = "********";
/**
* Where a schema keeps its `role('secret')` fields, as dotted paths; `*` stands for every item of a list and every
* value of a dict.
*/
function secretPaths(root) {
	const found = /* @__PURE__ */ new Set();
	const walk = (node, at, visiting) => {
		if (!node || visiting.has(node)) return;
		if (node.meta.role === "secret") {
			if (at.length) found.add(at.join("."));
			return;
		}
		visiting.add(node);
		if (node.type === "object") for (const [key, inner] of Object.entries(node.dict ?? {})) walk(inner, [...at, key], visiting);
		else if (node.type === "array" || node.type === "dict") walk(node.inner, [...at, "*"], visiting);
		else if (node.type === "tuple") node.list?.forEach((inner, index) => walk(inner, [...at, String(index)], visiting));
		else if (node.list) for (const member of node.list) walk(member, at, visiting);
		else walk(node.inner, at, visiting);
		visiting.delete(node);
	};
	walk(root ?? void 0, [], /* @__PURE__ */ new Set());
	return [...found];
}
/** What a path points to in a value; `*` fans out over the items of a list or the values of a dict */
function* places(node, parts, at = []) {
	if (!node || typeof node !== "object") return;
	const [head, ...rest] = parts;
	const record = node;
	for (const key of head === "*" ? Object.keys(record) : [head]) if (rest.length) yield* places(record[key], rest, [...at, key]);
	else yield {
		parent: record,
		key,
		path: [...at, key]
	};
}
/** Names a stored secret in its mask, and cannot be turned back into it without the salt */
function tokenOf(secret, salt) {
	return createHmac("sha256", salt).update(secret).digest("hex").slice(0, 8);
}
var listed = (dotted) => dotted.split(".").includes("*");
/** A secret in a list masks as `********#<token>`: its item may move before the value comes back */
function maskSecrets(value, secrets, salt) {
	if (!secrets.length) return value;
	const copy = structuredClone(value);
	for (const dotted of secrets) for (const place of places(copy, dotted.split("."))) {
		const secret = place.parent[place.key];
		if (typeof secret !== "string" || !secret) continue;
		place.parent[place.key] = listed(dotted) ? `${SECRET_MASK}#${tokenOf(secret, salt)}` : SECRET_MASK;
	}
	return copy;
}
/**
* Puts the stored secrets back where a write sent masks. At a fixed place a mask, a blank or nothing keeps the
* stored value, unless `clear` asks to empty it; a new value always wins, so typing a password after pressing
* "clear" stores the typed one. In a list a mask finds its secret by token, wherever its item went, and a blank is
* a blank. A token matching nothing stored (the secret changed meanwhile) is an issue, not a guess.
*/
function restoreSecrets(next, current, secrets, clear, salt) {
	if (!secrets.length) return {
		value: next,
		issues: []
	};
	const copy = structuredClone(next);
	const issues = [];
	for (const dotted of secrets) {
		const parts = dotted.split(".");
		if (!listed(dotted)) {
			for (const place of places(copy, parts)) {
				const sent = place.parent[place.key];
				if (sent !== "********" && sent !== "" && sent !== void 0) continue;
				if (clear.includes(dotted)) {
					place.parent[place.key] = "";
					continue;
				}
				const [stored] = places(current, parts);
				if (stored && stored.parent[stored.key] !== void 0) place.parent[place.key] = stored.parent[stored.key];
			}
			continue;
		}
		const byToken = /* @__PURE__ */ new Map();
		const byPath = /* @__PURE__ */ new Map();
		for (const place of places(current, parts)) {
			const secret = place.parent[place.key];
			if (typeof secret !== "string" || !secret) continue;
			byToken.set(tokenOf(secret, salt), secret);
			byPath.set(place.path.join("."), secret);
		}
		for (const place of places(copy, parts)) {
			const sent = place.parent[place.key];
			if (typeof sent !== "string") continue;
			if (sent === "********") place.parent[place.key] = byPath.get(place.path.join(".")) ?? "";
			else if (sent.startsWith(`********#`)) {
				const secret = byToken.get(sent.slice(9));
				if (secret === void 0) issues.push({
					path: place.path,
					message: "保存过的这个值已经变了，请重新填写"
				});
				else place.parent[place.key] = secret;
			}
		}
	}
	return {
		value: copy,
		issues
	};
}
//#endregion
//#region src/plugin/host/builtin-packages.ts
var import_semver = require_semver();
/** Official overrides are selected once at boot; their immutable snapshots also keep WebUI code in sync. */
var BuiltinPackages = class {
	root;
	bundled;
	approved = /* @__PURE__ */ new Map();
	active = /* @__PURE__ */ new Map();
	failures = /* @__PURE__ */ new Map();
	store;
	constructor(builtins, root) {
		this.root = root;
		this.bundled = new Map([...builtins].filter((item) => item.npm).map((item) => [item.npm.name, item]));
		if (root) this.store = new JsonFile(path.join(root, ".builtin-updates.json"), { defaultValue: () => ({}) });
	}
	has(name) {
		return this.bundled.has(name);
	}
	list() {
		return [...this.bundled].map(([name, builtin]) => {
			const installed = this.approved.get(name)?.pkg;
			const activeVersion = this.active.get(builtin.name)?.version ?? builtin.npm.version;
			const version = installed?.version ?? builtin.npm.version;
			return {
				name,
				version,
				activeVersion,
				bundledVersion: builtin.npm.version,
				entryName: builtin.name,
				manifest: installed?.manifest ?? builtin.manifest,
				root: installed && path.resolve(this.root, name),
				restartRequired: version !== activeVersion,
				error: this.failures.get(name)
			};
		});
	}
	package(entryName) {
		return this.active.get(entryName);
	}
	fallback(entryName, error) {
		if (!this.active.has(entryName)) return;
		const builtin = [...this.bundled.values()].find((item) => item.name === entryName);
		if (!builtin) return;
		this.active.delete(entryName);
		this.failures.set(builtin.npm.name, error);
		return builtin;
	}
	check(name, manifest, sdkVersion) {
		const builtin = this.bundled.get(name);
		if (!builtin) return manifest.llbot?.builtin ? "This package is not an official built-in plugin" : void 0;
		if (manifest.name !== name) return "Built-in package name does not match its approved identity";
		const identity = manifest.llbot?.builtin;
		if (identity?.entry !== builtin.name || identity.abi !== builtin.npm.abi) return "This built-in package targets a different Bot runtime; update Bot first";
		if (!(0, import_semver.valid)(manifest.version) || !(0, import_semver.gt)(manifest.version, builtin.npm.version)) return `Built-in override must be newer than bundled version ${builtin.npm.version}`;
		return sdkIncompatibility(sdkRangeOf(manifest.peerDependencies), sdkVersion);
	}
	/** Called only after a catalog-approved archive has passed integrity checks and installation. */
	async approve(name, version, sdkVersion) {
		if (!this.has(name) || !this.root || !this.store) throw new Error(`${name} is not an updatable built-in package`);
		const target = path.resolve(this.root, name);
		if (!isInside(this.root, target)) throw new Error("Built-in package path is outside the plugin root");
		const manifest = JSON.parse(await readFile(path.join(target, "package.json"), "utf8"));
		if (manifest.version !== version) throw new Error("Installed built-in version changed before approval");
		const problem = this.check(name, manifest, sdkVersion);
		if (problem) throw new Error(problem);
		const digest = await packageDigest(target);
		const approval = {
			version,
			digest
		};
		const snapshot = this.snapshot(name, approval);
		await mkdir(path.dirname(snapshot), { recursive: true });
		await cp(target, snapshot, {
			recursive: true,
			force: false,
			errorOnExist: false
		});
		if (await packageDigest(snapshot) !== digest) throw new Error("Built-in package changed while its snapshot was being created");
		const pkg = await readPluginPackage(snapshot);
		if (!pkg) throw new Error("Built-in package has no plugin entry");
		await this.store.update((current) => ({
			...current,
			[name]: approval
		}));
		this.approved.set(name, {
			approval,
			pkg
		});
		this.failures.delete(name);
	}
	async restore(sdkVersion) {
		if (!this.store) return;
		const { data, error } = await this.store.read();
		if (error) throw new Error(`Cannot read built-in package approvals: ${error}`);
		this.approved.clear();
		for (const [name, builtin] of this.bundled) {
			const approval = data?.[name];
			if (!approval) continue;
			try {
				if (!(0, import_semver.valid)(approval.version) || !/^[a-f0-9]{64}$/.test(approval.digest)) throw new Error("Invalid built-in package approval");
				if (!(0, import_semver.gt)(approval.version, builtin.npm.version)) continue;
				const snapshot = this.snapshot(name, approval);
				if (await packageDigest(snapshot) !== approval.digest) throw new Error("Built-in package files no longer match the approved download");
				const manifest = JSON.parse(await readFile(path.join(snapshot, "package.json"), "utf8"));
				const problem = this.check(name, manifest, sdkVersion);
				if (problem || manifest.version !== approval.version) throw new Error(problem ?? "Approved built-in version does not match");
				const pkg = await readPluginPackage(snapshot);
				if (!pkg) throw new Error("Built-in package has no plugin entry");
				this.approved.set(name, {
					approval,
					pkg
				});
			} catch (error) {
				this.failures.set(name, String(error instanceof Error ? error.message : error));
			}
		}
	}
	async load(builtins, validate) {
		for (const [name, { pkg }] of this.approved) {
			const bundled = this.bundled.get(name);
			try {
				const entry = (await __vitePreload(() => import(pathToFileURL(pkg.main).href), [])).builtin;
				if (entry?.name !== bundled.name || !validate(entry.plugin) || entry.standby && !validate(entry.standby)) throw new Error("The package does not export the expected built-in entry");
				builtins.set(bundled.name, {
					...entry,
					name: bundled.name,
					core: bundled.core,
					npm: bundled.npm,
					manifest: {
						...pkg.manifest,
						hidden: bundled.manifest.hidden
					},
					config: entry.config && {
						...entry.config,
						initial: bundled.config?.initial ?? entry.config.initial,
						secrets: [.../* @__PURE__ */ new Set([...bundled.config?.secrets ?? [], ...entry.config.secrets ?? []])]
					}
				});
				this.active.set(bundled.name, pkg);
			} catch (error) {
				this.failures.set(name, String(error instanceof Error ? error.message : error));
			}
		}
	}
	snapshot(name, approval) {
		return path.join(this.root, ".builtin-packages", name.replace("/", "+"), `${approval.version}-${approval.digest}`);
	}
};
/** No links: a snapshot may never load mutable code outside its approved directory. */
async function packageDigest(root) {
	const hash = createHash("sha256");
	const absolute = path.resolve(root);
	if (await realpath(absolute) !== absolute) throw new Error("Built-in package directory must not be a symbolic link");
	const walk = async (dir) => {
		const info = await lstat(dir);
		if (info.isSymbolicLink()) throw new Error("Built-in package must not contain symbolic links");
		if (info.isDirectory()) for (const name of (await readdir(dir)).sort()) await walk(path.join(dir, name));
		else if (info.isFile()) {
			const bytes = await readFile(dir);
			const relative = path.relative(absolute, dir).split(path.sep).join("/");
			hash.update(JSON.stringify([relative, bytes.length])).update(bytes);
		} else throw new Error("Built-in package contains an unsupported file");
	};
	await walk(absolute);
	return hash.digest("hex");
}
//#endregion
//#region src/plugin/host/index.ts
var host_exports = /* @__PURE__ */ __exportAll({
	PluginConfigError: () => PluginConfigError,
	PluginForbiddenError: () => PluginForbiddenError,
	PluginNotFoundError: () => PluginNotFoundError,
	PluginRevConflictError: () => PluginRevConflictError,
	PluginTrustRequiredError: () => PluginTrustRequiredError,
	SECRET_MASK: () => SECRET_MASK,
	default: () => PluginService
});
var PluginNotFoundError = class extends Error {};
/** The action does not apply to this entry, e.g. disabling a core builtin. */
var PluginForbiddenError = class extends Error {};
/**
* A third-party package runs its code with the bot's rights: the user has to agree before its first start. Starting
* again with `trust: true` records that.
*/
var PluginTrustRequiredError = class extends Error {
	pkg;
	constructor(pkg) {
		super(`${pkg} has not been trusted to run yet`);
		this.pkg = pkg;
	}
};
/** The config changed since the client read it, so the write would clobber someone else's edit. */
var PluginRevConflictError = class extends Error {
	rev;
	constructor(rev) {
		super("the config changed since it was loaded");
		this.rev = rev;
	}
};
/** A config the plugin's schema rejected; unlike cordis' ValidationError it keeps the issues. */
var PluginConfigError = class extends TypeError {
	issues;
	constructor(issues) {
		super(issues.map((issue) => issue.path.length ? `${issue.message} (at ${issue.path.join(".")})` : issue.message).join("; "));
		this.issues = issues;
	}
};
var LISTENER_NOTICE_INTERVAL = 1e3;
var requireCache = createRequire(import.meta.url).cache;
var SCAN_LOCK = "#scan";
var FIBER_STATES = {
	[FiberState.PENDING]: "pending",
	[FiberState.LOADING]: "loading",
	[FiberState.ACTIVE]: "active",
	[FiberState.FAILED]: "failed",
	[FiberState.DISPOSED]: "disposed",
	[FiberState.UNLOADING]: "loading"
};
var PluginService = class extends Service {
	config;
	static inject = ["timer"];
	store;
	data = {
		version: 1,
		entries: []
	};
	packages = /* @__PURE__ */ new Map();
	modules = /* @__PURE__ */ new Map();
	epochs = /* @__PURE__ */ new Map();
	moduleEpochs = /* @__PURE__ */ new Map();
	runtimes = /* @__PURE__ */ new Map();
	fiberIds = /* @__PURE__ */ new WeakMap();
	locks = /* @__PURE__ */ new Map();
	webuiVersions = /* @__PURE__ */ new Map();
	resolver = {
		shared: /* @__PURE__ */ new Map(),
		roots: [],
		imports: /* @__PURE__ */ new Map(),
		epoch: (name) => this.moduleEpochs.get(name) ?? 1
	};
	resolverInstalled = false;
	sdkVersion;
	builtins;
	builtinPackages;
	builtinStandby = /* @__PURE__ */ new Map();
	builtinBranches = /* @__PURE__ */ new WeakMap();
	home;
	dataDirs;
	shared;
	sharedChanges = /* @__PURE__ */ new Map();
	sharedFinishing = /* @__PURE__ */ new Set();
	sharedWatchUntil = /* @__PURE__ */ new Map();
	/** Change id -> the copy of a renamed package under its old name, which installing the new name replaces */
	renamedCopies = /* @__PURE__ */ new Map();
	lifecycle = { closing: false };
	constructor(ctx, config) {
		super(ctx, "plugins");
		this.config = config;
		this.home = ctx;
		if (config.dataDir) this.dataDirs = new PluginDataDirs(config.dataDir, config.hostDataDir);
		this.store = new PluginStore(config.file);
		this.builtins = new Map((config.builtins ?? []).map((builtin) => [builtin.name, builtin]));
		this.builtinPackages = new BuiltinPackages(this.builtins.values(), config.roots[0]);
		this.shared = new SharedPackages({
			roots: config.roots,
			instance: path.basename(path.dirname(path.resolve(config.file))),
			prepare: (change) => this.prepareSharedChange(change),
			finish: (change, applied) => this.finishSharedChange(change, applied),
			warn: (error) => this.home.logger.warn(errorText(error))
		});
	}
	async [Service.init]() {
		let dispose;
		await this.shared.initialize(async () => {
			dispose = await this.initialize();
		});
		return async () => {
			this.lifecycle.closing = true;
			await Promise.allSettled([...this.locks.values()]);
			for (const rt of this.runtimes.values()) await this.stop(rt);
			await this.shared.close();
			dispose?.();
		};
	}
	async initialize() {
		const disposers = [];
		this.sdkVersion = hostSdkVersion();
		if (this.config.resolver !== false) {
			this.resolver.shared = sharedSpecifierMap();
			const uninstall = installPluginResolver(this.resolver);
			if (uninstall) {
				this.resolverInstalled = true;
				disposers.push(uninstall);
			} else this.ctx.logger.warn("module.registerHooks needs Node >= 22.15: plugins resolve shared packages by directory and cannot be hot reloaded");
		}
		const { data, error } = await this.store.load();
		if (error) this.ctx.logger.error(`invalid plugins.json, keeping the file and starting from defaults: ${error}`);
		this.data = data;
		for (const entry of data.entries) this.runtimes.set(entry.id, {
			entry,
			reloadCount: 0
		});
		const trustSet = !data.trusted;
		if (trustSet) data.trusted = [...new Set(data.entries.filter((entry) => !entry.disabled && !this.builtins.has(entry.name)).map((entry) => entry.name))];
		await this.builtinPackages.restore(this.sdkVersion).catch((error) => this.ctx.logger.warn(errorText(error)));
		await this.builtinPackages.load(this.builtins, (value) => {
			const plugin = value;
			return !!plugin && (typeof plugin === "function" || typeof plugin.apply === "function") && !bundlesOwnCordis(plugin);
		});
		for (const pkg of this.builtinPackages.list()) if (pkg.error) this.ctx.logger.warn(`${pkg.name}: using bundled version; ${pkg.error}`);
		if ((this.reconcileBuiltins() || trustSet) && !error) await this.save();
		this.ctx.on("internal/status", (fiber) => this.onFiberStatus(fiber));
		const policy = {
			owner: (ctx) => this.entryOfFiber(ctx.fiber),
			accepts: (id, place) => acceptsScope(this.runtimes.get(id)?.entry.scope, place),
			rank: (id) => {
				const index = this.data.messageOrder?.indexOf(id) ?? -1;
				return index < 0 ? void 0 : index;
			},
			failed: (id, error) => this.noteListenerError(id, error)
		};
		this.home.inject(["bots"], (ctx) => {
			ctx.effect(() => ctx.bots.usePolicy(policy));
		});
		for (const builtin of this.builtins.values()) this.mountBuiltinStandby(builtin);
		const dirs = this.dataDirs;
		if (dirs) this.home.accessor("storage", { get() {
			const defSite = this[symbols.shadow] ?? this;
			const storage = dirs.storageOf(defSite.fiber);
			if (!storage) throw new Error("ctx.storage is only available to plugins loaded as entries");
			return storage;
		} });
		await this.scan();
		for (const rt of this.runtimes.values()) {
			if (this.isDisabled(rt)) continue;
			this.lock(rt.entry.name, () => this.start(rt)).catch((e) => this.ctx.logger.error(e));
		}
		if (this.config.hmr || this.data.hmr) disposers.push(this.watch());
		return () => disposers.forEach((dispose) => dispose());
	}
	list() {
		return [...this.runtimes.values()].map((rt) => this.status(rt));
	}
	get(id) {
		return this.status(this.runtime(id));
	}
	/** The entry behind a logger's fiber, including nested services and logs during disposal. */
	logSource(fiber) {
		const id = this.entryOfFiber(fiber);
		if (id === void 0) return;
		const entry = this.runtimes.get(id)?.entry;
		if (!entry) return;
		const builtin = this.builtins.get(entry.name);
		const declared = this.packages.get(entry.name)?.manifest.title;
		const localized = typeof declared === "string" ? declared.trim() || void 0 : declared?.zh ?? declared?.["zh-CN"] ?? declared?.en;
		const title = builtin?.title ?? localized ?? entry.name.replace(/^(@[^/]+\/)?luckylillia-plugin-/, "");
		return {
			id,
			name: entry.name,
			title
		};
	}
	/** The plugin packages the last scan found */
	packageList() {
		return [...this.packages.values()];
	}
	/** Official npm identities, including the versions that ship with Bot before any update is installed. */
	builtinPackageList() {
		return this.builtinPackages.list();
	}
	checkBuiltinPackage(name, manifest) {
		return this.builtinPackages.check(name, manifest, this.sdkVersion);
	}
	/** Market calls this only for catalog-pinned downloads, never for uploaded or merely discovered packages. */
	async approveBuiltinPackage(name, version) {
		await this.builtinPackages.approve(name, version, this.sdkVersion);
		this.changed();
	}
	/** The @luckylillia-dev/plugin-sdk version plugins' peerDependencies are checked against */
	hostSdk() {
		return this.sdkVersion;
	}
	/** Market serializes every shared write, including startup cleanup, against other processes. */
	withPackageMutation(root, task) {
		return this.shared.exclusive(root, task);
	}
	packageRootWritable(root) {
		return this.shared.writable(root);
	}
	packageRemoval(name) {
		const location = this.packages.get(name)?.location;
		if (!location || !this.packageRootWritable(location.root) || this.builtins.has(name) || this.builtinPackages.has(name)) return;
		return {
			path: scannedPackagePath(location.root, location.directory),
			kind: location.kind
		};
	}
	/** Uninstall the scanned directory (or just its link), coordinating every consumer of this root. */
	async uninstallPackage(name, options = {}) {
		if (this.builtins.has(name) || this.builtinPackages.has(name)) throw new PluginForbiddenError("内置插件不能卸载");
		const expected = this.packages.get(name);
		if (!expected) throw new PluginNotFoundError(`${name} is not installed`);
		const location = expected.location;
		if (!location) throw new PluginForbiddenError("此插件位于链接作用域目录中，请先将插件单独链接到扫描根目录");
		return this.withPackageMutation(location.root, async () => {
			await this.scan();
			const pkg = this.packages.get(name);
			if (!pkg?.location || !samePath(pkg.root, expected.root) || !samePath(pkg.location.root, location.root) || pkg.location.directory !== location.directory || pkg.location.kind !== location.kind) throw new PluginForbiddenError("插件目录已变化，请重新扫描后再删除");
			const removed = this.entriesOf(name).map((rt) => rt.entry.id);
			const { instances } = await this.changePackage({
				root: location.root,
				name,
				directory: location.directory,
				kind: "uninstall",
				keepConfig: options.keepConfig
			}, () => removeScannedPackage(location, pkg.root, pkg.previousName ?? name));
			return {
				removed,
				instances
			};
		});
	}
	changePackage(change, apply) {
		return this.shared.change(change, apply);
	}
	async prepareSharedChange(change) {
		if (this.isClosing()) throw new PluginForbiddenError("实例正在停止");
		const current = this.sharedChanges.get(change.name);
		if (current && current.id !== change.id) throw new PluginForbiddenError("插件正在另一个实例中更新");
		if (this.sharedChanges.size && !current) throw new PluginForbiddenError("此实例的另一个插件目录正在更新，请稍后重试");
		if (this.sharedFinishing.size) throw new PluginForbiddenError("此实例正在完成另一个插件更新，请稍后重试");
		const pkg = this.packages.get(change.name);
		const target = scannedPackagePath(change.root, change.directory ?? change.name);
		const source = change.directory && pkg?.location ? scannedPackagePath(pkg.location.root, pkg.location.directory) : pkg?.root;
		const renamedCopy = pkg?.previousName && pkg.location && change.kind === "install" ? pkg : void 0;
		if (pkg && !renamedCopy && (!source || !samePath(source, target))) throw new PluginForbiddenError(`${change.name} 在此实例使用其他目录中的同名包`);
		if (renamedCopy) this.renamedCopies.set(change.id, renamedCopy);
		if (change.manifest) {
			const problem = this.checkBuiltinPackage(change.name, change.manifest) ?? sdkIncompatibility(sdkRangeOf(change.manifest.peerDependencies), this.sdkVersion);
			if (problem) throw new PluginForbiddenError(problem);
			for (const [name, range] of Object.entries(withCurrentNames(change.manifest.llbot?.dependencies) ?? {})) {
				const dependency = this.packages.get(name) ?? this.builtinPackages.list().find((item) => item.name === name);
				if (!dependency || !matchesPluginVersion(dependency.version, range)) throw new PluginForbiddenError(`${change.name} requires ${name}@${range}; this instance has ${dependency?.version ?? "no installed version"}`);
			}
			for (const consumer of this.packages.values()) {
				if (consumer.name === change.name) continue;
				const range = consumer.manifest.dependencies?.[change.name];
				if (range && !matchesPluginVersion(change.manifest.version, range)) throw new PluginForbiddenError(`${consumer.name} requires ${change.name}@${range}`);
			}
		}
		if (!change.builtin && this.entriesOf(change.name).some((rt) => !this.isDisabled(rt)) && !this.resolverInstalled) throw new PluginForbiddenError("此实例无法重新导入插件模块，请先停止插件或升级 Node 后重试");
		this.sharedChanges.set(change.name, change);
		this.sharedWatchUntil.set(target, Infinity);
		await this.locks.get(SCAN_LOCK)?.catch(() => {});
		if (!change.builtin) await this.lock(change.name, async () => {
			for (const rt of this.entriesOf(change.name)) await this.stop(rt);
		}, true);
	}
	async finishSharedChange(change, applied) {
		const prepared = this.sharedChanges.get(change.name)?.id === change.id;
		const renamedCopy = this.renamedCopies.get(change.id);
		this.renamedCopies.delete(change.id);
		if (!prepared) return {
			status: "unchanged",
			entries: []
		};
		if (applied && renamedCopy?.location && renamedCopy.previousName && change.initiator === this.shared.id) await removeScannedPackage(renamedCopy.location, renamedCopy.root, renamedCopy.previousName).catch((error) => this.home.logger.warn(`${change.name}: 未能删除旧包名 ${renamedCopy.previousName} 的安装目录：${errorText(error)}`));
		this.sharedFinishing.add(change.id);
		this.sharedChanges.delete(change.name);
		this.sharedWatchUntil.set(scannedPackagePath(change.root, change.directory ?? change.name), Date.now() + 1e3);
		const entries = () => this.entriesOf(change.name).map((rt) => rt.entry.id);
		try {
			if (this.isClosing()) return {
				status: "unchanged",
				entries: entries(),
				reason: "实例正在停止，下一次启动时使用已安装版本"
			};
			if (change.builtin) {
				await this.builtinPackages.restore(this.sdkVersion);
				this.changed();
				const installed = this.builtinPackages.list().find((item) => item.name === change.name);
				if (installed?.error) throw new Error(installed.error);
				const needsRestart = installed?.restartRequired;
				return {
					status: needsRestart ? "restart-required" : "unchanged",
					entries: this.list().filter((item) => item.packageName === change.name).map((item) => item.id),
					...needsRestart ? { reason: "内置插件更新将在重启 Bot 后生效" } : {}
				};
			}
			if (applied && change.kind === "uninstall") {
				const removed = await this.removePackage(change.name, { keepConfig: change.initiator === this.shared.id ? change.keepConfig : true });
				await this.scan();
				return {
					status: "removed",
					entries: removed
				};
			}
			await this.scan();
			if (!prepared || !this.entriesOf(change.name).some((rt) => !this.isDisabled(rt))) return {
				status: "unchanged",
				entries: entries()
			};
			await this.lock(change.name, () => this.reloadPackage(change.name));
			await this.reloadImportConsumers(change.name);
			const failure = this.list().find((item) => item.name === change.name && !item.disabled && (item.error || item.state === "failed" || item.state === "incompatible"));
			if (failure) throw new Error(failure.error ?? "插件启动失败");
			await this.reconcilePackageDependencies();
			return {
				status: "reloaded",
				entries: entries()
			};
		} catch (error) {
			const reason = errorText(error);
			for (const rt of this.entriesOf(change.name)) if (!this.isDisabled(rt)) {
				rt.error = `共享插件更新后未能加载：${reason}`;
				this.changed(rt.entry.id);
			}
			this.home.logger.warn(`${change.name}: ${reason}`);
			return {
				status: "failed",
				reason,
				entries: entries()
			};
		} finally {
			this.sharedFinishing.delete(change.id);
		}
	}
	scan() {
		return this.lock(SCAN_LOCK, () => this.rescan());
	}
	async add(name, config, options = {}) {
		if (this.builtins.has(name)) throw new PluginForbiddenError(`${name} is builtin and runs as a single instance`);
		return this.lock(name, async () => {
			if (!this.packages.has(name)) throw new PluginNotFoundError(`no plugin package named ${name}`);
			this.assertTrusted(name, options.trust);
			const disabled = !!options.disabled;
			const rt = this.createEntry(name, disabled, config);
			await this.save();
			this.changed();
			if (!disabled) await this.start(rt);
			return this.status(rt);
		});
	}
	async remove(id) {
		const rt = this.runtime(id);
		if (this.builtins.has(rt.entry.name)) throw new PluginForbiddenError(`${rt.entry.name} is builtin and cannot be removed, disable it instead`);
		await this.lock(rt.entry.name, () => this.stop(rt));
		this.runtimes.delete(id);
		this.data.entries = this.data.entries.filter((entry) => entry.id !== id);
		if (this.data.messageOrder?.includes(id)) this.data.messageOrder = this.data.messageOrder.filter((item) => item !== id);
		await this.save();
		this.changed();
	}
	/** Remove every runtime entry, optionally keeping its raw configuration for a later installation. */
	removePackage(name, options = {}) {
		if (this.builtins.has(name) || this.builtinPackages.has(name)) throw new PluginForbiddenError(`${name} is builtin and cannot be removed`);
		return this.lock(name, async () => {
			if (options.missingOnly && this.packages.has(name)) throw new PluginForbiddenError("插件文件已恢复，请刷新列表后卸载");
			const runtimes = this.entriesOf(name);
			for (const rt of runtimes) await this.stop(rt);
			const removed = runtimes.map((rt) => rt.entry.id);
			const ids = new Set(removed);
			const retained = (this.data.retained ?? []).filter((entry) => entry.name !== name);
			if (options.keepConfig) retained.push(...runtimes.map((rt) => ({
				...structuredClone(rt.entry),
				disabled: true
			})));
			if (retained.length) this.data.retained = retained;
			else delete this.data.retained;
			for (const id of removed) this.runtimes.delete(id);
			this.data.entries = this.data.entries.filter((entry) => !ids.has(entry.id));
			if (this.data.messageOrder) this.data.messageOrder = this.data.messageOrder.filter((id) => !ids.has(id));
			this.clearPackageApprovals(name);
			await this.save();
			this.ctx.emit("plugins/ui", this.uiPrefs());
			this.changed();
			return removed;
		});
	}
	/**
	* Drops a package's trust and the positions and visibility of its WebUI contributions. For
	* a package that is gone: installing it again asks again.
	*/
	async forget(name) {
		if (!this.clearPackageApprovals(name)) return;
		await this.save();
		this.ctx.emit("plugins/ui", this.uiPrefs());
		this.changed();
	}
	clearPackageApprovals(name) {
		const ui = this.data.ui;
		const prefix = `${name}|`;
		if (!(this.data.trusted?.includes(name) || ui?.hidden.some((key) => key.startsWith(prefix)) || Object.keys(ui?.order ?? {}).some((key) => key.startsWith(prefix)))) return false;
		if (this.data.trusted) this.data.trusted = this.data.trusted.filter((item) => item !== name);
		if (ui) {
			ui.hidden = ui.hidden.filter((key) => !key.startsWith(prefix));
			for (const key of Object.keys(ui.order)) if (key.startsWith(prefix)) delete ui.order[key];
		}
		return true;
	}
	/**
	* `rules: false` skips a builtin's own rules (see updateConfig). A third-party package the user has not trusted yet
	* throws PluginTrustRequiredError, unless `trust` says they just did.
	*/
	async enable(id, options = {}) {
		const rt = this.runtime(id);
		return this.lock(rt.entry.name, async () => {
			this.assertTrusted(rt.entry.name, options.trust);
			if (this.isDisabled(rt)) {
				const builtin = this.builtins.get(rt.entry.name);
				if (builtin?.config?.checkOnEnable && options.rules !== false) {
					const { node, defaults } = this.configModel(builtin.plugin.Config);
					this.checked(rt, builtin.plugin.Config, withDefaults(node, rt.entry.config ?? null, defaults), true);
				}
				await this.setDisabled(rt, false);
			}
			await this.start(rt);
			return this.status(rt);
		});
	}
	/** Where the entry takes events from; nothing (or a scope letting everything through) clears it. Applies at once. */
	async setScope(id, scope) {
		const rt = this.runtime(id);
		const normalized = normalizeScope(scope);
		if (normalized) rt.entry.scope = normalized;
		else delete rt.entry.scope;
		await this.save();
		this.changed(id);
		return this.status(rt);
	}
	/** The entries whose message listeners run first, in this order; unknown ids are dropped. Applies at once. */
	async setMessageOrder(order) {
		const ids = Array.isArray(order) ? order.filter((id) => typeof id === "string" && this.runtimes.has(id)) : [];
		this.data.messageOrder = [...new Set(ids)];
		await this.save();
		this.changed();
		return [...this.data.messageOrder];
	}
	clearListenerError(id) {
		const rt = this.runtime(id);
		rt.listenerError = void 0;
		this.changed(id);
		return this.status(rt);
	}
	noteListenerError(id, error) {
		const rt = this.runtimes.get(id);
		if (!rt) return;
		rt.listenerError = {
			at: Date.now(),
			message: errorText(error),
			count: (rt.listenerError?.count ?? 0) + 1
		};
		if (rt.listenerNoticed !== void 0 && Date.now() - rt.listenerNoticed < LISTENER_NOTICE_INTERVAL) return;
		rt.listenerNoticed = Date.now();
		this.changed(id);
	}
	isTrusted(name) {
		return !this.config.trust || this.builtins.has(name) || !!this.data.trusted?.includes(name);
	}
	/** Records the trust when `trust` says the user just gave it. */
	assertTrusted(name, trust) {
		if (this.isTrusted(name)) return;
		if (!trust) throw new PluginTrustRequiredError(name);
		this.data.trusted = [...this.data.trusted ?? [], name];
	}
	async disable(id) {
		const rt = this.runtime(id);
		if (this.builtins.get(rt.entry.name)?.core) throw new PluginForbiddenError(`${rt.entry.name} is part of the bot core and cannot be disabled`);
		if (this.sharedChanges.has(rt.entry.name)) await this.setDisabled(rt, true);
		return this.lock(rt.entry.name, async () => {
			await this.setDisabled(rt, true);
			await this.stop(rt);
			return this.status(rt);
		}, true);
	}
	/**
	* Throws PluginConfigError, without touching the running instance, when the config is rejected.
	* `clear` lists secret paths to empty: a write that sends a secret masked or blank keeps the stored one.
	* `rules: false` skips a builtin's own rules but not its schema, for OneBot set_config, which never had them.
	*/
	async updateConfig(id, config, ifRev, clear = [], options = {}) {
		const rt = this.runtime(id);
		this.assertConfigurable(rt);
		return this.lock(rt.entry.name, async () => {
			const rev = this.revOf(rt);
			if (ifRev !== void 0 && ifRev !== rev) throw new PluginRevConflictError(rev);
			const Config = await this.configSchemaOf(rt, true);
			const { node, defaults } = this.configModel(Config);
			const stored = withDefaults(node, rt.entry.config ?? null, defaults);
			const restored = restoreSecrets(withDefaults(node, config, defaults), stored, this.secretsOf(rt, node), clear, REV_SALT);
			if (restored.issues.length) throw new PluginConfigError(restored.issues);
			const effective = restored.value;
			const value = this.checked(rt, Config, effective, !this.isDisabled(rt), options.rules !== false);
			rt.entry.config = stripDefaults(node, value, defaults);
			await this.save();
			const fiber = rt.fiber;
			if (fiber) {
				rt.error = void 0;
				await Promise.resolve(fiber.update(rt.entry.config, true)).catch(() => {});
				await fiber.await().catch(() => {});
			}
			return this.status(rt);
		});
	}
	/**
	* Applies partial CLI/programmatic patches onto the stored effective config (preserving untouched secrets and
	* fields), validates with the plugin's schema and rules, persists to plugins.json and updates a running fiber.
	*/
	async patchConfig(id, patches, options = {}) {
		const rt = this.runtime(id);
		this.assertConfigurable(rt);
		return this.lock(rt.entry.name, async () => {
			const Config = await this.configSchemaOf(rt, true);
			const { node, defaults } = this.configModel(Config);
			const merged = applyConfigPatches(withDefaults(node, rt.entry.config ?? null, defaults), node, patches);
			const value = this.checked(rt, Config, merged, options.enabled ?? !this.isDisabled(rt), options.rules !== false);
			rt.entry.config = stripDefaults(node, value, defaults);
			await this.save();
			const fiber = rt.fiber;
			if (fiber) {
				rt.error = void 0;
				await Promise.resolve(fiber.update(rt.entry.config, true)).catch(() => {});
				await fiber.await().catch(() => {});
			}
			return this.status(rt);
		});
	}
	revOf(rt) {
		return createHash("sha1").update(REV_SALT).update(JSON.stringify(rt.entry.config ?? null)).digest("hex").slice(0, 12);
	}
	/** Validates a full value, plus a builtin's own rules; returns it as it should be stored. */
	checked(rt, Config, value, enabled, rules = true) {
		const extra = this.builtins.get(rt.entry.name)?.config;
		const normalized = extra?.normalize ? extra.normalize(value) : value;
		validateConfig(Config, normalized);
		const issues = rules && extra?.check?.(normalized, enabled) || [];
		if (issues.length) throw new PluginConfigError(issues);
		return normalized;
	}
	/** A builtin's settings as its plugin runs with them, for the routes that still speak the old config shape. */
	builtinSettings(name) {
		const builtin = this.builtins.get(name);
		const rt = this.entriesOf(name)[0];
		if (!builtin?.config || !rt) return;
		const { node, defaults } = this.configModel(builtin.plugin.Config);
		return {
			id: rt.entry.id,
			enabled: !this.isDisabled(rt),
			config: withDefaults(node, rt.entry.config ?? null, defaults)
		};
	}
	/**
	* Synchronous compatibility view of the first entry for a package. A read never imports a plugin:
	* use its already loaded schema, or only its stored config while it is disabled/missing/untrusted.
	* Legacy adapter sections are single-entry views; multiple entries are managed through the plugin API.
	*/
	entrySettings(name) {
		const rt = this.entriesOf(name)[0];
		if (!rt) return;
		const builtin = this.builtins.get(name);
		if (builtin && !builtin.config) return;
		const Config = builtin?.plugin.Config ?? this.modules.get(name)?.plugin?.Config;
		const { node, defaults } = this.configModel(Config);
		return {
			id: rt.entry.id,
			enabled: !this.isDisabled(rt),
			trusted: this.isTrusted(name),
			config: structuredClone(withDefaults(node, rt.entry.config ?? null, defaults))
		};
	}
	async reload(id) {
		const rt = this.runtime(id);
		const builtin = this.builtins.get(rt.entry.name);
		if (builtin?.core) throw new PluginForbiddenError(`${rt.entry.name} is part of the bot core and cannot be restarted`);
		if (builtin) return this.lock(rt.entry.name, () => this.restartBuiltin(rt, builtin));
		if (!this.resolverInstalled) return {
			status: "restart-required",
			reason: "module.registerHooks is unavailable (Node < 22.15), changed submodules would not be re-imported"
		};
		try {
			const result = await this.lock(rt.entry.name, () => this.reloadPackage(rt.entry.name));
			await this.reloadImportConsumers(rt.entry.name);
			return result;
		} finally {
			await this.reconcilePackageDependencies();
		}
	}
	/** Computed on request: whether each service is up depends on the whole app, not just this entry. */
	dependencies(id) {
		const rt = this.runtime(id);
		const own = this.serviceOf(rt);
		const implementers = /* @__PURE__ */ new Map();
		for (const other of this.runtimes.values()) {
			if (other === rt) continue;
			for (const name of this.serviceOf(other).implements) implementers.set(name, [...implementers.get(name) ?? [], other]);
		}
		const describe = (name, required) => {
			const impl = this.ctx.reflect._getImpl(name);
			return {
				name,
				required,
				available: this.isAvailable(name),
				provider: impl && this.entryOfFiber(impl.ctx.fiber),
				candidates: (implementers.get(name) ?? []).map((other) => other.entry.id)
			};
		};
		const packages = this.packageDependencies(rt);
		return {
			...packages.length ? { packages } : {},
			dependencies: [...own.required.map((name) => describe(name, true)), ...own.optional.filter((name) => !own.required.includes(name)).map((name) => describe(name, false))],
			conflicts: own.implements.flatMap((name) => {
				const others = (implementers.get(name) ?? []).filter((other) => !this.isDisabled(other));
				return others.length ? [{
					service: name,
					with: others.map((other) => other.entry.id)
				}] : [];
			})
		};
	}
	/**
	* A file of a package's WebUI build, for `/plugin-webui/<key>/<version>/<file>`. Everything next to the
	* `llbot.webui` module and below it is served; nothing outside that directory is.
	*/
	webuiAsset(key, file) {
		const name = packageOfKey(key);
		const builtin = this.builtinPackages.list().find((item) => item.name === name);
		const entry = (builtin ? this.builtinPackages.package(builtin.entryName) : this.packages.get(name))?.webui;
		if (!entry) return;
		const dir = path.dirname(entry);
		const target = path.resolve(dir, file);
		return isInside(dir, target) ? target : void 0;
	}
	/**
	* An image of an installed package, for `/plugin-assets/<key>/<version>/<file>`: its icon, its screenshots and what
	* its details show. Only image files inside the package are served.
	*/
	asset(key, file) {
		const name = packageOfKey(key);
		const builtin = this.builtinPackages.list().find((item) => item.name === name);
		const pkg = builtin ? this.builtinPackages.package(builtin.entryName) : this.packages.get(name);
		if (!pkg || !isImagePath(file)) return;
		const target = path.resolve(pkg.root, file);
		return isInside(pkg.root, target) ? target : void 0;
	}
	/** Read when asked, so an edited details file shows without a rescan. A builtin has none. */
	async details(id) {
		const name = this.runtime(id).entry.name;
		const pkg = this.builtinPackages.package(name) ?? this.packages.get(name);
		if (!pkg) return {
			base: "",
			screenshots: []
		};
		const dir = pkg.detailsFile ? path.posix.dirname(pkg.detailsFile) : ".";
		return {
			...pkg.detailsFile ? { markdown: await readFile(path.resolve(pkg.root, pkg.detailsFile), "utf8") } : {},
			base: assetUrl(pkg, dir === "." ? "" : `${dir}/`),
			screenshots: pkg.screenshots.map(({ file, caption }) => ({
				url: assetUrl(pkg, file),
				...caption ? { caption } : {}
			}))
		};
	}
	uiPrefs() {
		return structuredClone(this.data.ui ?? normalizeUi(void 0));
	}
	/** Updates visibility and positions by contribution key, including keys for packages no longer installed. */
	async updateUiPrefs(patch) {
		const strings = (value) => Array.isArray(value) ? value.filter((item) => typeof item === "string" && !!item) : [];
		const prefs = this.uiPrefs();
		const show = new Set(strings(patch.show));
		prefs.hidden = [.../* @__PURE__ */ new Set([...prefs.hidden, ...strings(patch.hide)])].filter((key) => !show.has(key));
		if (patch.order && typeof patch.order === "object") {
			for (const [key, position] of Object.entries(patch.order)) if (position === null) delete prefs.order[key];
			else if (typeof position === "number" && Number.isFinite(position)) prefs.order[key] = position;
		}
		this.data.ui = prefs;
		await this.save();
		this.ctx.emit("plugins/ui", this.uiPrefs());
		return this.uiPrefs();
	}
	/** Imports the module if it has not been loaded yet, so it also works for disabled entries. */
	async describe(id) {
		const rt = this.runtime(id);
		this.assertConfigurable(rt);
		return this.lock(rt.entry.name, async () => {
			const { schema, node, defaults } = this.configModel(await this.configSchemaOf(rt, false));
			const secrets = this.secretsOf(rt, node);
			const config = rt.entry.config ?? null;
			return {
				schema,
				defaults,
				config: maskSecrets(config, secrets, REV_SALT),
				effective: maskSecrets(withDefaults(node, config, defaults), secrets, REV_SALT),
				rev: this.revOf(rt),
				...secrets.length ? { secrets } : {}
			};
		});
	}
	/** A builtin names its secrets; a package's are its `role('secret')` fields */
	secretsOf(rt, node) {
		const builtin = this.builtins.get(rt.entry.name);
		return builtin ? builtin.config?.secrets ?? [] : secretPaths(node);
	}
	configModel(Config) {
		let defaults = {};
		try {
			defaults = resolveConfig({ Config }, void 0) ?? {};
		} catch {}
		const schema = typeof Config?.toJSON === "function" ? JSON.parse(JSON.stringify(Config)) : null;
		return {
			schema,
			node: schema ? hydrate(schema) : null,
			defaults
		};
	}
	/** Core builtins always run. */
	isDisabled(rt) {
		if (this.builtins.get(rt.entry.name)?.core) return false;
		return !!rt.entry.disabled;
	}
	async setDisabled(rt, disabled) {
		if (disabled) rt.entry.disabled = true;
		else delete rt.entry.disabled;
		await this.save();
	}
	runtime(id) {
		const rt = this.runtimes.get(id);
		if (!rt) throw new PluginNotFoundError(`no plugin entry ${id}`);
		return rt;
	}
	package(rt) {
		const pkg = this.packages.get(rt.entry.name);
		if (!pkg) throw new PluginNotFoundError(`plugin package ${rt.entry.name} is not installed`);
		return pkg;
	}
	assertConfigurable(rt) {
		const builtin = this.builtins.get(rt.entry.name);
		if (builtin && !builtin.config) throw new PluginForbiddenError(`${rt.entry.name} is builtin and has no settings`);
	}
	/** `strict`: a package whose module did not load is an error, not just a missing schema. */
	async configSchemaOf(rt, strict) {
		const builtin = this.builtins.get(rt.entry.name);
		if (builtin) return builtin.plugin.Config;
		const mod = await this.load(this.package(rt));
		if (strict && !mod.plugin) throw new Error(mod.error);
		return mod.plugin?.Config;
	}
	/** One entry per builtin, created from its initial settings; core builtins always run. Returns whether entries changed. */
	reconcileBuiltins() {
		let changed = false;
		for (const builtin of this.builtins.values()) {
			const [first, ...extra] = this.entriesOf(builtin.name);
			for (const rt of extra) {
				this.ctx.logger.warn(`dropped duplicate entry ${rt.entry.id} of ${builtin.name}`);
				this.runtimes.delete(rt.entry.id);
				this.data.entries = this.data.entries.filter((entry) => entry !== rt.entry);
				changed = true;
			}
			if (!first) {
				const initial = builtin.config?.initial?.();
				let config;
				if (initial?.config !== void 0) {
					const { node, defaults } = this.configModel(builtin.plugin.Config);
					config = stripDefaults(node, withDefaults(node, initial.config, defaults), defaults);
				}
				this.createEntry(builtin.name, initial ? !initial.enabled : false, config);
				changed = true;
				continue;
			}
			if (builtin.core && first.entry.disabled) {
				delete first.entry.disabled;
				changed = true;
			}
		}
		return changed;
	}
	async restartBuiltin(rt, builtin) {
		if (!this.isDisabled(rt)) {
			await this.stop(rt);
			await this.mount(rt, builtin.plugin)?.await().catch(() => {});
		}
		return { status: "reloaded" };
	}
	async rescan() {
		const { packages, errors } = await scanPluginRoots(this.config.roots);
		for (const { path: dir, error } of errors) this.ctx.logger.warn(`skipped ${dir}: ${error}`);
		const next = /* @__PURE__ */ new Map();
		for (const pkg of packages) {
			if (this.builtinPackages.has(pkg.name) || pkg.manifest.builtin) continue;
			const existing = next.get(pkg.name);
			if (existing) {
				if (existing.previousName && !pkg.previousName) this.ctx.logger.warn(`${pkg.name}: using ${pkg.root}; the copy under its old name ${existing.previousName} at ${existing.root} is no longer used`);
				else if (pkg.previousName && !existing.previousName) {
					this.ctx.logger.warn(`${pkg.name}: using ${existing.root}; the copy under its old name ${pkg.previousName} at ${pkg.root} is no longer used`);
					continue;
				} else {
					this.ctx.logger.warn(`duplicate plugin ${pkg.name} at ${pkg.root}, keeping ${existing.root}`);
					continue;
				}
			}
			for (const warning of pkg.warnings) this.ctx.logger.warn(`${pkg.name}: ${warning}`);
			next.set(pkg.name, pkg);
		}
		const added = [...next.keys()].filter((name) => !this.packages.has(name));
		const removed = [...this.packages.keys()].filter((name) => !next.has(name));
		const changed = [...next.values()].filter((pkg) => {
			const old = this.packages.get(pkg.name);
			return old && (old.root !== pkg.root || old.main !== pkg.main || old.version !== pkg.version);
		}).map((pkg) => pkg.name);
		const shown = (pkg) => JSON.stringify([
			pkg.manifest,
			pkg.description,
			pkg.author,
			pkg.repository,
			pkg.iconFile,
			pkg.detailsFile,
			pkg.screenshots,
			pkg.location
		]);
		const edited = [...next.values()].some((pkg) => {
			const old = this.packages.get(pkg.name);
			return old && shown(old) !== shown(pkg);
		});
		this.packages = next;
		this.resolver.plugins = new Map([...next.values()].map((pkg) => [pkg.name, {
			root: pathToFileURL(pkg.root + path.sep).href,
			dependencies: pkg.manifest.dependencies ?? {}
		}]));
		this.resolver.roots = [...next.values(), ...this.builtinPackages.list().flatMap((item) => {
			const pkg = this.builtinPackages.package(item.entryName);
			return pkg ? [pkg] : [];
		})].map((pkg) => pathToFileURL(pkg.root + path.sep).href);
		for (const name of [...changed, ...removed]) this.modules.delete(name);
		for (const name of changed) this.bumpWebui(name);
		for (const name of removed) for (const rt of this.entriesOf(name)) await this.lock(name, () => this.stop(rt));
		let created = false;
		for (const name of added) {
			if (this.entriesOf(name).length) continue;
			const retained = this.data.retained?.filter((entry) => entry.name === name) ?? [];
			if (retained.length) {
				for (const saved of retained) {
					const entry = {
						...saved,
						disabled: true
					};
					if (this.runtimes.has(entry.id)) entry.id = newEntryId(this.reservedEntryIds());
					this.data.entries.push(entry);
					this.runtimes.set(entry.id, {
						entry,
						reloadCount: 0
					});
				}
				const remaining = this.data.retained.filter((entry) => entry.name !== name);
				if (remaining.length) this.data.retained = remaining;
				else delete this.data.retained;
				this.clearPackageApprovals(name);
			} else this.createEntry(name, true);
			created = true;
		}
		if (created) await this.save();
		await this.reconcilePackageDependencies();
		if (added.length || removed.length || changed.length || edited) this.changed();
		return {
			added,
			changed,
			removed
		};
	}
	async load(pkg, fresh = false) {
		const cached = this.modules.get(pkg.name);
		if (cached && !fresh) return cached;
		const epoch = (this.epochs.get(pkg.name) ?? 0) + 1;
		this.epochs.set(pkg.name, epoch);
		const previousEpoch = this.moduleEpochs.get(pkg.name);
		this.moduleEpochs.set(pkg.name, epoch);
		const loaded = {};
		try {
			const plugin = unwrapPlugin(await __vitePreload(() => import(`${pathToFileURL(pkg.main).href}?v=${epoch}`), []));
			if (!plugin) throw new Error("the module exports no plugin: expected apply(), a function or a Service class");
			if (bundlesOwnCordis(plugin)) throw new Error(`the plugin carries its own copy of cordis; build it with cordis and ${SDK_PACKAGE} marked external`);
			loaded.plugin = plugin;
		} catch (e) {
			if (previousEpoch === void 0) this.moduleEpochs.delete(pkg.name);
			else this.moduleEpochs.set(pkg.name, previousEpoch);
			loaded.error = errorText(e);
		}
		if (loaded.plugin || !cached) this.modules.set(pkg.name, loaded);
		return loaded;
	}
	async start(rt) {
		if (this.isClosing()) return;
		if (this.sharedChanges.has(rt.entry.name)) return;
		if (this.isDisabled(rt) || rt.fiber || !this.runtimes.has(rt.entry.id)) return;
		const builtin = this.builtins.get(rt.entry.name);
		if (builtin) {
			const mounted = this.mount(rt, builtin.plugin);
			await mounted?.await().catch(() => {});
			const current = this.runtimes.get(rt.entry.id);
			if (!current || current.fiber !== mounted) return;
			if (mounted?.state === FiberState.FAILED || !mounted && rt.error) await this.restoreBuiltin(builtin, rt.error ?? "The updated built-in plugin failed to start");
			return;
		}
		const pkg = this.packages.get(rt.entry.name);
		if (!pkg || this.incompatibility(pkg) || this.packageBlock(rt)) {
			rt.packageBlocked = true;
			return this.changed(rt.entry.id);
		}
		const mod = await this.load(pkg);
		if (!mod.plugin) {
			rt.error = mod.error;
			return this.changed(rt.entry.id);
		}
		await this.mount(rt, mod.plugin)?.await().catch(() => {});
	}
	mount(rt, plugin) {
		if (this.isClosing() || this.sharedChanges.has(rt.entry.name)) return;
		if (this.packageBlock(rt)) {
			rt.packageBlocked = true;
			this.changed(rt.entry.id);
			return;
		}
		rt.packageBlocked = false;
		rt.error = void 0;
		try {
			const baseUrl = this.dataDirs?.baseUrl(rt.entry.name);
			const fiber = (baseUrl ? this.home.extend({ baseUrl }) : this.home).plugin(plugin, rt.entry.config).ctx.fiber;
			this.fiberIds.set(fiber, rt.entry.id);
			this.dataDirs?.register(fiber, rt.entry.name);
			rt.fiber = fiber;
			if (this.builtins.has(rt.entry.name)) {
				this.builtinBranches.set(fiber, {
					name: rt.entry.name,
					standby: false
				});
				this.observeBuiltinFailure(fiber);
			}
		} catch (e) {
			rt.error = errorText(e);
		}
		this.changed(rt.entry.id);
		return rt.fiber;
	}
	mountBuiltinStandby(builtin) {
		if (!builtin.standby) return;
		try {
			const fiber = this.home.plugin(builtin.standby).ctx.fiber;
			this.builtinStandby.set(builtin.name, fiber);
			this.builtinBranches.set(fiber, {
				name: builtin.name,
				standby: true
			});
			this.observeBuiltinFailure(fiber);
		} catch (error) {
			if (!this.builtinPackages.package(builtin.name)) throw error;
			this.lock(builtin.name, () => this.restoreBuiltin(builtin, errorText(error))).catch((error) => this.ctx.logger.warn(errorText(error)));
		}
	}
	/** Includes deferred injects and nested services: the entry fiber itself may remain ACTIVE. */
	observeBuiltinFailure(fiber) {
		if (fiber.state !== FiberState.FAILED) return;
		for (let current = fiber;; current = current.parent.fiber) {
			const branch = this.builtinBranches.get(current);
			if (branch) {
				const { name, standby } = branch;
				const isCurrent = () => standby ? this.builtinStandby.get(name) === current : this.entriesOf(name).some((rt) => rt.fiber === current);
				const builtin = this.builtins.get(name);
				if (!builtin || !isCurrent() || !this.builtinPackages.package(name)) return;
				fiber.await().catch((error) => this.lock(name, async () => {
					if (isCurrent()) await this.restoreBuiltin(builtin, errorText(error));
				})).catch((error) => this.ctx.logger.warn(errorText(error)));
				return;
			}
			if (current.parent.fiber === current) return;
		}
	}
	/** Caller holds the entry lock. Remove both updated branches before restoring either bundled branch. */
	async restoreBuiltin(expected, reason) {
		const name = expected.name;
		if (this.builtins.get(name) !== expected || !this.builtinPackages.package(name)) return;
		const shuttingDown = () => [FiberState.UNLOADING, FiberState.DISPOSED].includes(this.home.fiber.state);
		if (shuttingDown()) return;
		const rt = this.entriesOf(name)[0];
		const standby = this.builtinStandby.get(name);
		this.builtinStandby.delete(name);
		if (rt) await this.stop(rt);
		await standby?.dispose();
		const fallback = this.builtinPackages.fallback(name, reason);
		if (!fallback) return;
		this.builtins.set(name, fallback);
		if (!shuttingDown()) {
			this.mountBuiltinStandby(fallback);
			if (rt && !this.isDisabled(rt)) await this.mount(rt, fallback.plugin)?.await().catch(() => {});
		}
		this.changed();
		this.reconcilePackageDependencies().catch((error) => this.ctx.logger.warn(errorText(error)));
	}
	async stop(rt) {
		const fiber = rt.fiber;
		if (!fiber) return;
		rt.fiber = void 0;
		rt.error = void 0;
		await fiber.dispose();
		this.changed(rt.entry.id);
	}
	/** Re-imports first and only swaps the running fibers once the new module loaded. */
	async reloadPackage(name) {
		const known = this.packages.get(name);
		if (!known) throw new PluginNotFoundError(`plugin package ${name} is not installed`);
		const pkg = await readPluginPackage(known.root) ?? known;
		pkg.location = known.location;
		this.packages.set(name, pkg);
		this.resolver.plugins?.set(name, {
			root: pathToFileURL(pkg.root + path.sep).href,
			dependencies: pkg.manifest.dependencies ?? {}
		});
		this.bumpWebui(name);
		const targets = this.entriesOf(name).filter((rt) => !this.isDisabled(rt));
		if (this.incompatibility(pkg) || targets.some((rt) => this.packageBlock(rt))) {
			for (const rt of targets) {
				await this.stop(rt);
				rt.packageBlocked = true;
			}
			this.changed();
			return { status: "reloaded" };
		}
		for (const file of Object.keys(requireCache)) if (isInside(pkg.root, file)) delete requireCache[file];
		const mod = await this.load(pkg, true);
		if (!mod.plugin) {
			for (const rt of targets) {
				if (!rt.fiber) continue;
				rt.error = `reload failed, still running the previous version: ${mod.error}`;
				this.changed(rt.entry.id);
			}
			throw new Error(`reload failed: ${mod.error}`);
		}
		for (const rt of targets) {
			await this.stop(rt);
			this.mount(rt, mod.plugin);
			rt.reloadCount++;
		}
		await Promise.all(targets.map((rt) => rt.fiber?.await().catch(() => {})));
		return { status: "reloaded" };
	}
	/** Imports capture ES module instances. Refresh consumers after a provider reload, outside its lock. */
	async reloadImportConsumers(provider) {
		const graph = this.resolver.imports ?? /* @__PURE__ */ new Map();
		const affected = /* @__PURE__ */ new Set([provider]);
		for (const name of affected) for (const [consumer, imports] of graph) if (imports.has(name)) affected.add(consumer);
		const visited = /* @__PURE__ */ new Set([provider]);
		const order = [];
		const visit = (name) => {
			if (visited.has(name)) return;
			visited.add(name);
			for (const dependency of graph.get(name) ?? []) if (affected.has(dependency)) visit(dependency);
			order.push(name);
		};
		for (const name of affected) visit(name);
		for (const consumer of order) {
			if (!this.packages.has(consumer)) continue;
			if (this.entriesOf(consumer).some((rt) => !this.isDisabled(rt))) await this.lock(consumer, () => this.reloadPackage(consumer));
			else this.modules.delete(consumer);
		}
	}
	onFiberStatus(fiber) {
		this.observeBuiltinFailure(fiber);
		const id = this.fiberIds.get(fiber);
		const rt = id === void 0 ? void 0 : this.runtimes.get(id);
		if (!rt || rt.fiber !== fiber) return;
		if (fiber.state === FiberState.FAILED) {
			fiber.await().catch((e) => {
				if (rt.fiber !== fiber) return;
				rt.error = errorText(e);
				this.changed(rt.entry.id);
			});
			return;
		}
		if (fiber.state === FiberState.ACTIVE) {
			rt.error = void 0;
			rt.listenerError = void 0;
		}
		this.changed(rt.entry.id);
	}
	status(rt) {
		const { entry, fiber } = rt;
		const builtin = this.builtins.get(entry.name);
		const pkg = this.builtinPackages.package(entry.name) ?? this.packages.get(entry.name);
		const mod = this.modules.get(entry.name);
		const status = {
			id: entry.id,
			name: entry.name,
			version: pkg?.version ?? builtin?.npm?.version,
			packageName: builtin?.npm?.name ?? pkg?.name,
			removal: !builtin ? this.packageRemoval(entry.name) : void 0,
			description: pkg?.description,
			manifest: builtin?.manifest ?? pkg?.manifest ?? {},
			disabled: this.isDisabled(rt),
			state: "disposed",
			missingDeps: [],
			reloadCount: rt.reloadCount,
			hasConfig: builtin ? !!builtin.config : mod?.plugin ? !!mod.plugin.Config : void 0,
			service: this.serviceOf(rt),
			webui: pkg?.webui && webuiUrl(pkg, this.webuiVersions.get(pkg.name) ?? 0)
		};
		if (pkg?.author) status.author = pkg.author;
		if (pkg?.repository) status.repository = pkg.repository;
		if (pkg?.iconFile) status.iconUrl = assetUrl(pkg, pkg.iconFile);
		if (pkg?.detailsFile || pkg?.screenshots.length) status.hasDetails = true;
		if (entry.scope) status.scope = entry.scope;
		if (!builtin) status.trusted = this.isTrusted(entry.name);
		if (builtin) Object.assign(status, {
			builtin: true,
			core: !!builtin.core,
			title: builtin.title
		});
		else {
			if (!pkg) return {
				...status,
				state: "missing"
			};
			const incompatible = this.incompatibility(pkg);
			if (incompatible) return {
				...status,
				state: "incompatible",
				error: incompatible
			};
		}
		if (!status.disabled) {
			const blocked = this.packageBlock(rt);
			if (blocked) return {
				...status,
				...blocked
			};
		}
		if (rt.error) status.error = rt.error;
		if (builtin?.config?.notice && !status.disabled) status.notice = this.noticeOf(builtin, rt);
		const rank = this.data.messageOrder?.indexOf(entry.id) ?? -1;
		if (rank >= 0) status.rank = rank;
		if (this.messageOwners().has(entry.id)) status.messages = true;
		if (rt.listenerError) status.listenerError = rt.listenerError;
		if (!fiber) {
			if (status.error) status.state = "failed";
			else if (!this.isDisabled(rt)) status.state = "loading";
			return status;
		}
		status.state = FIBER_STATES[fiber.state];
		if (status.state === "pending") status.missingDeps = this.missingDeps(fiber);
		return status;
	}
	noticeOf(builtin, rt) {
		try {
			return builtin.config.notice(resolveConfig({ Config: builtin.plugin.Config }, rt.entry.config ?? {}));
		} catch {}
	}
	bumpWebui(name) {
		this.webuiVersions.set(name, (this.webuiVersions.get(name) ?? 0) + 1);
	}
	missingDeps(fiber) {
		return Object.keys(fiber.inject).filter((name) => !this.isAvailable(name));
	}
	/** ctx.get() ignores Service.check, so a service gated on login would look available before it */
	isAvailable(name) {
		const impl = this.ctx.reflect._getImpl(name);
		return !!impl && (impl.check === void 0 || !!impl.check.call(impl.value));
	}
	/** Entries with a bot/message listener of their own. */
	messageOwners() {
		const owners = /* @__PURE__ */ new Set();
		for (const hook of this.ctx.events._hooks["bot/message"] ?? []) {
			const id = this.entryOfFiber(hook.ctx.fiber);
			if (id !== void 0) owners.add(id);
		}
		return owners;
	}
	/** The entry owning a fiber, found by walking up to the fiber the entry was mounted as. */
	entryOfFiber(fiber) {
		for (let current = fiber;; current = current.parent.fiber) {
			const id = this.fiberIds.get(current);
			if (id !== void 0) return id;
			if (current.parent.fiber === current) return;
		}
	}
	serviceOf(rt) {
		const builtin = this.builtins.get(rt.entry.name);
		const service = normalizeService((builtin?.manifest ?? this.packages.get(rt.entry.name)?.manifest)?.service);
		const plugin = builtin ? void 0 : this.modules.get(rt.entry.name)?.plugin;
		if (plugin) {
			service.required = [.../* @__PURE__ */ new Set([...service.required, ...Object.keys(Inject.resolve(plugin.inject))])];
			const provide = plugin.provide === void 0 ? [] : [plugin.provide].flat();
			service.implements = [.../* @__PURE__ */ new Set([...service.implements, ...provide])];
		}
		return service;
	}
	incompatibility(pkg) {
		return sdkIncompatibility(pkg.sdkRange, this.sdkVersion);
	}
	packageRequirements(rt) {
		return (this.builtins.get(rt.entry.name)?.manifest ?? this.packages.get(rt.entry.name)?.manifest)?.dependencies ?? {};
	}
	dependencyPackage(name) {
		const pkg = this.packages.get(name);
		if (pkg) return pkg;
		const builtin = this.builtinPackages.list().find((item) => item.name === name);
		if (builtin) return {
			name: builtin.entryName,
			version: builtin.activeVersion
		};
	}
	packageBlock(rt) {
		for (const [name, range] of Object.entries(this.packageRequirements(rt))) {
			const pkg = this.dependencyPackage(name);
			if (!pkg) return {
				state: "pending",
				error: `requires plugin package ${name} ${range}, but it is not installed`
			};
			if (!matchesPluginVersion(pkg.version, range)) return {
				state: "incompatible",
				error: `requires plugin package ${name} ${range}, installed version is ${pkg.version}`
			};
		}
	}
	packageDependencies(rt) {
		return Object.entries(this.packageRequirements(rt)).map(([name, range]) => {
			const pkg = this.dependencyPackage(name);
			const entries = this.entriesOf(pkg?.name ?? name);
			const enabled = entries.filter((entry) => !this.isDisabled(entry));
			const base = {
				name,
				range,
				entries: entries.map((entry) => entry.entry.id)
			};
			if (!pkg) return {
				...base,
				state: "missing"
			};
			const installed = {
				...base,
				version: pkg.version
			};
			if (!matchesPluginVersion(pkg.version, range)) return {
				...installed,
				state: "incompatible"
			};
			if (!enabled.length) return {
				...installed,
				state: "disabled"
			};
			if (enabled.some((entry) => entry.fiber?.state === FiberState.ACTIVE && !this.packageBlock(entry))) return {
				...installed,
				state: "active"
			};
			if (this.incompatibility(pkg) || enabled.some((entry) => entry.error || entry.fiber?.state === FiberState.FAILED)) return {
				...installed,
				state: "failed"
			};
			return {
				...installed,
				state: "pending"
			};
		});
	}
	/** Package changes stop affected consumers, and restore entries that were waiting for compatible packages. */
	async reconcilePackageDependencies() {
		for (const rt of this.runtimes.values()) {
			const pkg = this.packages.get(rt.entry.name);
			const blocked = !this.builtins.has(rt.entry.name) && (!pkg || this.incompatibility(pkg)) || this.packageBlock(rt);
			if (this.isDisabled(rt) || !blocked && !rt.packageBlocked) continue;
			if (!blocked) {
				this.resumePackageConsumer(rt);
				continue;
			}
			await this.lock(rt.entry.name, async () => {
				if (this.isDisabled(rt) || !this.runtimes.has(rt.entry.id)) return;
				const pkg = this.packages.get(rt.entry.name);
				if (!this.builtins.has(rt.entry.name) && (!pkg || this.incompatibility(pkg)) || this.packageBlock(rt)) {
					await this.stop(rt);
					rt.packageBlocked = true;
				} else this.resumePackageConsumer(rt);
			});
		}
	}
	resumePackageConsumer(rt) {
		this.lock(rt.entry.name, async () => {
			if (!rt.packageBlocked) return;
			rt.packageBlocked = false;
			await this.start(rt);
		}).catch((error) => this.ctx.logger.error(error));
	}
	watch() {
		const pending = /* @__PURE__ */ new Map();
		const stop = watchPluginRoots(this.config.roots, (dir) => {
			pending.get(dir)?.();
			pending.set(dir, this.ctx.timeout(() => {
				pending.delete(dir);
				this.onPackageChanged(dir).catch((e) => this.ctx.logger.warn(errorText(e)));
			}, 300));
		}, (error) => this.ctx.logger.warn("plugin watcher:", error));
		return () => {
			stop();
			for (const cancel of pending.values()) cancel();
		};
	}
	async onPackageChanged(dir) {
		if ([...this.sharedWatchUntil].some(([root, until]) => samePath(root, dir) && until > Date.now())) return;
		await this.scan();
		const root = await realpath(dir).catch(() => path.resolve(dir));
		const pkg = [...this.packages.values()].find((pkg) => pkg.root === root);
		if (!pkg) return;
		if (this.sharedChanges.has(pkg.name) || [...this.sharedWatchUntil].some(([root, until]) => samePath(root, dir) && until > Date.now())) return;
		if (!this.entriesOf(pkg.name).some((rt) => !this.isDisabled(rt))) {
			this.modules.delete(pkg.name);
			return;
		}
		this.ctx.logger.info(`${pkg.name} changed, reloading`);
		try {
			await this.lock(pkg.name, () => this.reloadPackage(pkg.name));
			await this.reloadImportConsumers(pkg.name);
		} finally {
			await this.reconcilePackageDependencies();
		}
	}
	createEntry(name, disabled, config) {
		const entry = {
			id: newEntryId(this.reservedEntryIds()),
			name
		};
		if (disabled) entry.disabled = true;
		if (config !== void 0) entry.config = config;
		this.data.entries.push(entry);
		const rt = {
			entry,
			reloadCount: 0
		};
		this.runtimes.set(entry.id, rt);
		return rt;
	}
	reservedEntryIds() {
		return /* @__PURE__ */ new Set([...this.runtimes.keys(), ...this.data.retained?.map((entry) => entry.id) ?? []]);
	}
	entriesOf(name) {
		return [...this.runtimes.values()].filter((rt) => rt.entry.name === name);
	}
	save() {
		return this.store.save(this.data);
	}
	changed(id) {
		this.ctx.emit("plugins/changed", id);
	}
	isClosing() {
		return this.lifecycle.closing || this.home.fiber.state === FiberState.UNLOADING || this.home.fiber.state === FiberState.DISPOSED;
	}
	/** Serializes work per key so watcher reloads cannot interleave with WebUI actions. */
	lock(key, task, coordinated = false) {
		if (this.isClosing()) return Promise.reject(new PluginForbiddenError("实例正在停止"));
		const blocked = () => !coordinated && (this.sharedChanges.has(key) || key === SCAN_LOCK && this.sharedChanges.size);
		if (blocked()) return Promise.reject(new PluginForbiddenError("插件正在跨实例更新，请稍后重试"));
		const run = () => {
			if (blocked()) throw new PluginForbiddenError("插件正在跨实例更新，请稍后重试");
			return task();
		};
		const current = (this.locks.get(key) ?? Promise.resolve()).then(run, run);
		this.locks.set(key, current.catch(() => {}));
		return current;
	}
};
function validateConfig(Config, config) {
	const schema = Config?.["~standard"];
	if (!schema) return;
	const result = schema.validate(config);
	if ("then" in result) throw new TypeError("async config validation is not supported");
	if (!result.issues) return;
	throw new PluginConfigError(result.issues.map((issue) => ({
		message: issue.message,
		path: (issue.path ?? []).map((segment) => String(typeof segment === "object" ? segment.key : segment))
	})));
}
var REV_SALT = randomBytes(16);
function keyOfPackage(name) {
	return name.replace("/", "+");
}
function packageOfKey(key) {
	return key.replace("+", "/");
}
function webuiUrl(pkg, version) {
	return `/plugin-webui/${keyOfPackage(pkg.name)}/${version}/${encodeURIComponent(path.basename(pkg.webui))}`;
}
/** `file` from the package root with forward slashes; the version only busts caches across updates */
function assetUrl(pkg, file) {
	return `/plugin-assets/${keyOfPackage(pkg.name)}/${encodeURIComponent(pkg.version)}/${file.split("/").map(encodeURIComponent).join("/")}`;
}
function hostSdkVersion() {
	try {
		return createRequire(import.meta.url)(`${SDK_PACKAGE}/package.json`).version;
	} catch {
		return;
	}
}
function unwrapPlugin(exports) {
	if (typeof exports.apply === "function") return exports;
	let value = exports.default;
	if (value?.__esModule && "default" in value) value = value.default;
	if (typeof value === "function" || typeof value?.apply === "function") return value;
}
/** A Service subclass whose base is not our Service was built with cordis inlined. */
function bundlesOwnCordis(plugin) {
	if (typeof plugin !== "function") return false;
	for (let ctor = Object.getPrototypeOf(plugin); ctor && ctor !== Function.prototype; ctor = Object.getPrototypeOf(ctor)) {
		if (ctor === Service) return false;
		if (ctor.name === "Service") return true;
	}
	return false;
}
function errorText(error) {
	if (error instanceof AggregateError) return error.errors.map(errorText).join("; ");
	return error instanceof Error ? error.message : String(error);
}
function samePath(a, b) {
	return process.platform === "win32" ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
}
//#endregion
//#region src/main/config/legacyConfig.ts
var legacyConfig_exports = /* @__PURE__ */ __exportAll({
	applyLegacyConfig: () => applyLegacyConfig,
	legacyConfig: () => legacyConfig
});
/**
* The bot settings with the adapters' sections put back in, each `enable` being its entry switch: the shape
* OneBot get_config has always returned.
*/
function legacyConfig(ctx) {
	const config = { ...ctx.config.get() };
	config.musicSignUrl = config.musicCardSignUrl;
	const plugins = ctx.get("plugins");
	for (const key of ADAPTER_KEYS) {
		const settings = plugins?.entrySettings(ADAPTER_ENTRIES[key]);
		if (settings) config[key] = {
			...settings.config,
			enable: settings.enabled
		};
	}
	return config;
}
/**
* Applies a partial config in that shape. An adapter's section goes to its plugin entry, merged per key like
* ConfigService.patch, with `enable` switching the entry; the rest goes to the settings file. A section its
* plugin refuses throws PluginConfigError. `rules: false` leaves out the adapters' own rules (the token one).
*/
async function applyLegacyConfig(ctx, partial, options = {}) {
	const rest = { ...partial };
	if ("musicSignUrl" in rest) {
		rest.musicCardSignUrl ??= rest.musicSignUrl;
		delete rest.musicSignUrl;
	}
	for (const key of DEPRECATED_KEYS) delete rest[key];
	const plugins = ctx.get("plugins");
	for (const key of ADAPTER_KEYS) {
		const section = rest[key];
		delete rest[key];
		const settings = plugins?.entrySettings(ADAPTER_ENTRIES[key]);
		if (!section || typeof section !== "object" || !settings) continue;
		const { enable, ...changes } = section;
		if (!settings.trusted && (enable === true || Object.keys(changes).length)) throw new PluginTrustRequiredError(ADAPTER_ENTRIES[key]);
		if (enable === false && settings.enabled) await plugins.disable(settings.id);
		if (Object.keys(changes).length) await plugins.updateConfig(settings.id, deepMerge(settings.config, changes), void 0, [], options);
		if (enable === true && !settings.enabled) await plugins.enable(settings.id, options);
	}
	if (!Object.keys(rest).length) return;
	const next = ctx.config.patch(rest);
	await ctx.parallel("llob/config-updated", next).catch((e) => ctx.logger.warn("applying the settings", e));
}
//#endregion
//#region src/main/config/index.ts
var config_exports = /* @__PURE__ */ __exportAll({
	WebUITokenUtil: () => WebUITokenUtil,
	authTokenUtil: () => authTokenUtil,
	default: () => Config$3,
	webuiTokenUtil: () => webuiTokenUtil
});
var port = (raw) => /^\d+$/.test(raw.trim()) && +raw <= 65535 ? +raw : void 0;
/**
* 进程级覆盖: 启动参数 > 环境变量 > 文件, 容器/托管环境用它定端口和日志级别, 值只进内存不落盘。
* 启动参数两种写法都认: `--webui-port 3081` / `--webui-port=3081`
*/
var ENV_OVERRIDES = [
	{
		env: "LLBOT_WEBUI_HOST",
		path: ["webui", "host"],
		parse: (raw) => raw
	},
	{
		env: "LLBOT_WEBUI_PORT",
		arg: "--webui-port",
		path: ["webui", "port"],
		parse: port
	},
	{
		env: "LLBOT_LOG_LEVEL",
		path: ["logLevel"],
		parse: (raw) => [
			"debug",
			"info",
			"warn",
			"error"
		].includes(raw) ? raw : void 0
	}
];
/** A flag's value: `--name value` or `--name=value`; a missing value is not taken from the next flag */
function argValue(argv, name) {
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === name) return argv[i + 1] !== void 0 && !argv[i + 1].startsWith("-") ? argv[i + 1] : "";
		if (argv[i].startsWith(`${name}=`)) return argv[i].slice(name.length + 1);
	}
}
/** Said once per process: a reload runs the overlay again */
var warned = /* @__PURE__ */ new Set();
function parentOf(root, keys) {
	let node = root;
	for (const key of keys.slice(0, -1)) {
		if (!node || typeof node !== "object") return;
		node = node[key];
	}
	return node && typeof node === "object" ? node : void 0;
}
/**
* 把启动参数和当前进程的 LLBOT_* 原地叠到 config 上, 返回每个被覆盖字段的锁记录。值不合法的忽略 (启动参数的
* 报一次警告), 有效的启动参数盖过环境变量。
*/
function overlayEnv(config, warn) {
	const locks = /* @__PURE__ */ new Map();
	for (const { env, arg, path: keys, parse } of ENV_OVERRIDES) {
		const parent = parentOf(config, keys);
		if (!parent) continue;
		const flag = arg === void 0 ? void 0 : argValue(process.argv, arg);
		const raw = process.env[env];
		let source = {
			by: env,
			value: raw ? parse(raw) : void 0
		};
		if (arg && flag !== void 0) {
			const value = parse(flag);
			if (value !== void 0) source = {
				by: arg,
				value
			};
			else if (!warned.has(arg)) {
				warned.add(arg);
				warn(`启动参数 ${arg} 的值「${flag}」不能用，忽略`);
			}
		}
		if (source.value === void 0) continue;
		const leaf = keys[keys.length - 1];
		locks.set(keys.join("."), {
			by: source.by,
			disk: parent[leaf],
			value: source.value
		});
		parent[leaf] = source.value;
	}
	if (process.argv.includes("--debug")) {
		const previous = locks.get("logLevel");
		locks.set("logLevel", {
			by: "--debug",
			disk: previous ? previous.disk : config.logLevel,
			value: "debug"
		});
		config.logLevel = "debug";
	}
	return locks;
}
/**
* The bot's own settings: one file per instance, data/instances/<name>/settings.json (config-storage §7),
* bound when the service starts and kept across logins. get() hands out the file plus the launch's overrides
* (`--webui-port`, LLBOT_*).
*/
var Config$3 = class extends Service {
	version = version$10;
	config = null;
	watching = false;
	json;
	/** 被启动参数或 LLBOT_* 覆盖的字段, 按路径 ('webui.port') 索引 */
	envLocked = /* @__PURE__ */ new Map();
	logger;
	WATCH_DEBOUNCE_MS = 2e3;
	unwatch = [];
	constructor(ctx) {
		super(ctx, "config");
		this.logger = ctx.logger("config");
		this.json = new JsonFile(configPaths.settings(), { defaultValue: () => ({}) });
	}
	async [Service.init]() {
		return () => {
			this.unwatch.forEach((stop) => stop());
			this.unwatch = [];
		};
	}
	get file() {
		return this.json.file;
	}
	/** Compatibility API for independently distributed protocol adapters. */
	getLegacy() {
		return legacyConfig(this.ctx);
	}
	patchLegacy(partial, options = {}) {
		return applyLegacyConfig(this.ctx, partial, options);
	}
	listenChange(cb) {
		this.get();
		this.logger.info("配置文件位于", this.json.file);
		let lastReloadTime = 0;
		const listener = () => {
			if (!this.watching) return;
			if (this.json.isSelfWriteOnDisk()) return;
			const now = Date.now();
			if (now - lastReloadTime < this.WATCH_DEBOUNCE_MS) return;
			lastReloadTime = now;
			this.logger.info("配置重載");
			cb(this.reloadConfig());
		};
		fs.watchFile(this.json.file, {
			persistent: false,
			interval: 1e3
		}, listener);
		this.unwatch.push(() => fs.unwatchFile(this.json.file, listener));
		setTimeout(() => this.watching = true, 1500);
	}
	get(cache = true) {
		if (this.config && cache) return this.config;
		return this.reloadConfig();
	}
	reloadConfig() {
		let data;
		if (!fs.existsSync(this.json.file)) data = this.templateConfig();
		else {
			const { data: read, error } = this.json.readSync();
			if (error) {
				this.logger.error(`${this.json.file} json 内容不合格, 继续使用上一份有效配置`, error);
				if (this.config) return this.config;
				const config = this.templateConfig();
				this.envLocked = overlayEnv(config, (message) => this.logger.warn(message));
				return config;
			}
			this.logger.info("配置加载成功");
			data = read;
		}
		const config = upgradeConfig(data);
		mergeNewProperties(this.templateConfig(), config);
		config.webui = this.migrateWebUIToken(config.webui);
		for (const key of DEPRECATED_KEYS) delete config[key];
		this.writeIfChanged(config);
		this.envLocked = overlayEnv(config, (message) => this.logger.warn(message));
		this.config = config;
		return config;
	}
	templateConfig() {
		return templateConfig((e) => this.logger.error("解析 default_config.json 错误", e));
	}
	/** An untouched file keeps its mtime and fires no watcher. */
	writeIfChanged(config) {
		if (JSON.stringify(config, null, 2) + "\n" !== this.json.rawSync()) this.json.writeSync(config);
	}
	/** 被环境变量覆盖的字段还原成磁盘原值 */
	stripEnv(config) {
		if (!this.envLocked.size) return config;
		const clone = structuredClone(config);
		for (const [key, { disk }] of this.envLocked) {
			const keys = key.split(".");
			const parent = parentOf(clone, keys);
			if (!parent) continue;
			const leaf = keys[keys.length - 1];
			if (disk === void 0) delete parent[leaf];
			else parent[leaf] = disk;
		}
		return clone;
	}
	/** 内存里的锁定字段始终是环境变量的值, 不管调用方传进来什么。 */
	pinEnv(config) {
		for (const [key, { value }] of this.envLocked) {
			const keys = key.split(".");
			const parent = parentOf(config, keys);
			if (parent) parent[keys[keys.length - 1]] = value;
		}
	}
	envLocks() {
		return [...this.envLocked].map(([path, { by }]) => ({
			path,
			by
		}));
	}
	envLockedPaths() {
		return [...this.envLocked.keys()];
	}
	/** patch() 会得到的配置, 不落盘, 供校验用。锁定字段先从 partial 剔除, 否则会盖掉环境变量的值 */
	preview(partial) {
		const cleaned = structuredClone(partial);
		for (const key of this.envLocked.keys()) {
			const keys = key.split(".");
			const parent = parentOf(cleaned, keys);
			if (parent) delete parent[keys[keys.length - 1]];
		}
		return deepMerge(this.get(), cleaned);
	}
	/** 对象逐 key 合并, 数组和标量整体替换 */
	patch(partial) {
		const next = this.preview(partial);
		this.set(next);
		return next;
	}
	set(config) {
		this.config = config;
		this.writeIfChanged(this.stripEnv(config));
		this.pinEnv(config);
	}
	migrateWebUIToken(oldWebuiConfig) {
		if (oldWebuiConfig.token && !webuiTokenUtil.getToken()) {
			webuiTokenUtil.setToken(oldWebuiConfig.token);
			delete oldWebuiConfig["token"];
		}
		return oldWebuiConfig;
	}
};
var WebUITokenUtil = class {
	tokenPath;
	token = "";
	mtimeMs = -1;
	/** Looked up on use so test suites that redirect DATA_DIR take effect. */
	constructor(tokenPath) {
		this.tokenPath = tokenPath;
	}
	/**
	* Re-read whenever the file changed: the desktop app or a hand edit can reset the password while the bot
	* runs. A file that went missing keeps the last password rather than opening the WebUI to everyone.
	*/
	getToken() {
		let mtimeMs;
		try {
			mtimeMs = fs.statSync(this.tokenPath()).mtimeMs;
		} catch {
			return this.token;
		}
		if (mtimeMs !== this.mtimeMs) {
			this.token = fs.readFileSync(this.tokenPath(), "utf-8").trim();
			this.mtimeMs = mtimeMs;
		}
		return this.token;
	}
	setToken(token) {
		this.token = token.trim();
		const file = this.tokenPath();
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, token, "utf-8");
		this.mtimeMs = fs.statSync(file).mtimeMs;
	}
};
var webuiTokenUtil = new WebUITokenUtil(() => configPaths.webuiToken());
var AuthTokenUtil = class {
	tokenPath;
	token = "";
	loaded = false;
	constructor(tokenPath) {
		this.tokenPath = tokenPath;
		this.tokenPath = tokenPath;
	}
	getToken() {
		if (!this.loaded) {
			if (fs.existsSync(this.tokenPath)) this.token = fs.readFileSync(this.tokenPath, "utf-8").trim();
			this.loaded = true;
		}
		return this.token;
	}
	/** 绝对路径, 给报错提示直接告诉用户去哪贴 token. */
	getPath() {
		return path.resolve(this.tokenPath);
	}
	setToken(token) {
		this.token = token.trim();
		fs.writeFileSync(this.tokenPath, this.token, "utf-8");
		this.loaded = true;
	}
	reload() {
		this.loaded = false;
		return this.getToken();
	}
};
var authTokenUtil = new AuthTokenUtil(path.join(DATA_DIR, isDevMode() ? "auth_token.dev.txt" : "auth_token.txt"));
//#endregion
//#region src/universal/fallback.ts
var fallback_exports = /* @__PURE__ */ __exportAll({
	applyFallbacks: () => applyFallbacks,
	fallback: () => fallback,
	markdownToElements: () => markdownToElements
});
var FEATURES = {
	markdown: "message.markdown",
	button: "message.button",
	"button-group": "message.button",
	card: "message.card",
	face: "message.face"
};
var isRecord$1 = (value) => typeof value === "object" && value !== null;
var str = (value) => typeof value === "string" ? value : value === void 0 || value === null ? "" : String(value);
/** Run by ctx.bots.beforeSend once bot/before-send is through; `plugins: false` skips bot/fallback. */
async function applyFallbacks(ctx, bot, channelId, content, plugins = true) {
	const features = new Set(bot.features ?? []);
	const visit = async (elements) => {
		const out = [];
		for (const element of features.has("message.button") ? elements : groupButtons(elements)) {
			const feature = FEATURES[element.type];
			if (!feature || features.has(feature)) {
				out.push(element.children.length ? h(element.type, element.attrs, await visit(element.children)) : element);
				continue;
			}
			const custom = plugins ? await ctx.serial("bot/fallback", bot, channelId, element) : void 0;
			out.push(...custom === void 0 ? await visit(fallback(element)) : h.normalize(custom));
		}
		return out;
	};
	return await visit(content);
}
/** Loose buttons next to each other make a row, as a `<button-group>` does: the fallback gets the row whole. */
function groupButtons(elements) {
	const out = [];
	let row = [];
	let blanks = [];
	const close = () => {
		if (row.length) out.push(h("button-group", {}, row));
		out.push(...blanks);
		row = [];
		blanks = [];
	};
	for (const element of elements) if (element.type === "button") {
		row.push(element);
		blanks = [];
	} else if (row.length && element.type === "text" && !str(element.attrs.content).trim()) blanks.push(element);
	else {
		close();
		out.push(element);
	}
	close();
	return out;
}
/** The built-in fallback of an extension element; also for an adapter that cannot send one it declares. */
function fallback(element) {
	const { type, attrs, children } = element;
	if (type === "markdown") return markdownToElements(typeof attrs.content === "string" ? attrs.content : sourceOf(children));
	if (type === "button" || type === "button-group") {
		const items = (type === "button" ? [element] : children).map(buttonFallback).filter((item) => !!item);
		if (!items.length) return [];
		return [h("p", {}, items.flatMap((item, index) => index ? [h.text("  "), item] : [item]))];
	}
	if (type === "card") return cardFallback(attrs);
	if (type === "face") return [h.text(`[${str(attrs.name) || "表情"}]`)];
	return children;
}
/** The markdown source in an element's children: text as it is, `<br>` and `<p>` as line breaks. */
function sourceOf(children) {
	let source = "";
	for (const child of children) if (child.type === "text") source += str(child.attrs.content);
	else if (child.type === "br") source += "\n";
	else if (child.type === "p") source += (source && !source.endsWith("\n") ? "\n" : "") + sourceOf(child.children) + "\n";
	else source += sourceOf(child.children);
	return source;
}
function textOf(children) {
	return children.map((child) => child.type === "text" ? str(child.attrs.content) : textOf(child.children)).join("");
}
/** Read the way the QQ official bot reads a button (qq-official/elements.ts decodeButton). */
function buttonFallback(button) {
	if (button.type !== "button") return;
	const attrs = button.attrs;
	const action = isRecord$1(attrs.action) ? attrs.action : {};
	const render = isRecord$1(attrs.renderData) ? attrs.renderData : isRecord$1(attrs.render_data) ? attrs.render_data : {};
	const type = attrs.type ?? action.type;
	const label = textOf(button.children).trim() || str(render.label) || str(attrs.text);
	if (type === "link" || type === 0) {
		const href = str(attrs.href ?? action.data);
		if (!href) return;
		return label && label !== href ? h("a", { href }, label) : h.text(href);
	}
	if (type === "action" || type === 1) return;
	const data = str(attrs.data ?? action.data) || str(attrs.text) || label || str(attrs.id);
	if (!data) return;
	return h.text(label && label !== data ? `${label}（发送「${data}」）` : `「${data}」`);
}
function cardFallback(attrs) {
	const title = str(attrs.title);
	const url = str(attrs.url);
	const desc = str(attrs.desc);
	const image = str(attrs.image);
	const out = [];
	if (title) out.push(h("p", {}, url && url !== title ? h("a", { href: url }, title) : title));
	else if (url) out.push(h("p", {}, url));
	if (desc) out.push(h("p", {}, desc));
	if (image) out.push(h.image(image));
	return out;
}
var INLINE = /\\([\\`*_{}[\]()#+\-.!~|<>])|!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)|\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)|<(https?:\/\/[^>\s]+)>|`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*(?!\s)(.+?)\*|(?<![\w\\])_(?!\s)(.+?)_(?!\w)/g;
function inline(text) {
	const out = [];
	const append = (content) => {
		const last = out[out.length - 1];
		if (last?.type === "text") out[out.length - 1] = h.text(str(last.attrs.content) + content);
		else out.push(h.text(content));
	};
	let last = 0;
	for (const match of text.matchAll(INLINE)) {
		if (match.index > last) append(text.slice(last, match.index));
		last = match.index + match[0].length;
		const [, escaped, , image, label, href, autolink, code, bold, boldAlt, strike, italic, italicAlt] = match;
		if (escaped !== void 0) append(escaped);
		else if (image !== void 0) out.push(h.image(image));
		else if (href !== void 0) {
			if (label === href) append(href);
			else out.push(h("a", { href }, inline(label)));
		} else if (autolink !== void 0) append(autolink);
		else if (code !== void 0) out.push(h("code", {}, code));
		else if ((bold ?? boldAlt) !== void 0) out.push(h("b", {}, inline(bold ?? boldAlt)));
		else if (strike !== void 0) out.push(h("s", {}, inline(strike)));
		else out.push(h("i", {}, inline(italic ?? italicAlt)));
	}
	if (last < text.length) append(text.slice(last));
	return out;
}
/**
* Markdown as formatted text: emphasis, links, code and images as elements, every block a paragraph, list items and
* quotes marked with text. What a platform cannot show of those (bold, say) it shows as plain text.
*/
function markdownToElements(source) {
	const blocks = [];
	let paragraph = [];
	const endParagraph = () => {
		if (paragraph.length) blocks.push(h("p", {}, paragraph));
		paragraph = [];
	};
	const lines = source.replace(/\r\n?/g, "\n").split("\n");
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const fence = /^\s*(```|~~~)/.exec(line);
		if (fence) {
			endParagraph();
			const code = [];
			while (++i < lines.length && !lines[i].trimStart().startsWith(fence[1])) code.push(lines[i]);
			if (code.length) blocks.push(h("p", {}, h("code", {}, code.join("\n"))));
			continue;
		}
		if (!line.trim()) {
			endParagraph();
			continue;
		}
		const heading = /^\s{0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/.exec(line);
		const rule = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line);
		const quote = /^\s{0,3}>\s?(.*)$/.exec(line);
		const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
		if (heading || rule || quote || item) endParagraph();
		if (heading) blocks.push(h("p", {}, h("b", {}, inline(heading[1]))));
		else if (rule) blocks.push(h("p", {}, "——————"));
		else if (quote) blocks.push(h("p", {}, [h.text("｜"), ...inline(quote[1])]));
		else if (item) {
			const marker = /\d/.test(item[2]) ? item[2] : "•";
			blocks.push(h("p", {}, [h.text(`${"  ".repeat(Math.floor(item[1].length / 2))}${marker} `), ...inline(item[3])]));
		} else {
			if (paragraph.length) paragraph.push(h("br"));
			paragraph.push(...inline(line.trim()));
		}
	}
	endParagraph();
	return blocks;
}
//#endregion
//#region src/universal/session.ts
var Session = class {
	bot;
	event;
	bots;
	parsed;
	strippedCache;
	constructor(bot, event, bots) {
		this.bot = bot;
		this.event = event;
		this.bots = bots;
	}
	get type() {
		return this.event.type;
	}
	get platform() {
		return this.event.platform;
	}
	get selfId() {
		return this.event.self_id;
	}
	get timestamp() {
		return this.event.timestamp;
	}
	get userId() {
		return this.event.user?.id ?? this.event.member?.user?.id;
	}
	get channelId() {
		return this.event.channel?.id;
	}
	get guildId() {
		return this.event.guild?.id;
	}
	get messageId() {
		return this.event.message?.id;
	}
	get isDirect() {
		return this.event.channel?.type === Channel.Type.DIRECT;
	}
	get content() {
		return this.event.message?.content ?? "";
	}
	get elements() {
		return this.parsed ??= h.parse(this.content);
	}
	get stripped() {
		if (this.strippedCache) return this.strippedCache;
		const rest = this.elements.slice();
		const blank = (element) => element.type === "text" && !String(element.attrs.content ?? "").trim();
		while (rest.length && (rest[0].type === "quote" || blank(rest[0]))) rest.shift();
		const atSelf = rest[0]?.type === "at" && rest[0].attrs.id === this.selfId;
		if (atSelf) rest.shift();
		if (rest[0]?.type === "text") {
			const text = String(rest[0].attrs.content ?? "").trimStart();
			if (text) rest[0] = h.text(text);
			else rest.shift();
		}
		return this.strippedCache = {
			content: rest.join(""),
			atSelf
		};
	}
	send(content) {
		return this.bot.sendMessage(this.requireChannel(), content, { referrer: this.event.referrer });
	}
	reply(content) {
		return this.bot.sendMessage(this.requireChannel(), content, {
			quote: this.messageId,
			referrer: this.event.referrer
		});
	}
	sendQueued(content, delay) {
		if (!this.bots) return this.send(content);
		return this.bots.sendQueued(this.bot, this.requireChannel(), content, { referrer: this.event.referrer }, delay);
	}
	async prompt(timeout) {
		this.requireChannel();
		if (!this.bots || !this.userId) return;
		return (await this.bots.prompt(this, timeout))?.stripped.content;
	}
	requireChannel() {
		if (!this.channelId) throw new Error(`a ${this.type} event has no channel to send to`);
		return this.channelId;
	}
};
//#endregion
//#region src/universal/bots.ts
var PROMPT_TIMEOUT = 6e4;
var QUEUE_DELAY = 1e3;
var placeKey = (place) => [
	place.platform,
	place.selfId,
	place.channelId,
	place.userId
].join("\n");
/**
* `ctx.bots`. Accessed through ctx, cordis runs these methods with `this.ctx` set to the caller's
* context, so register() ties the bot to the calling plugin. Mutate fields, never reassign them:
* the call runs on a shadow of the instance.
*/
var BotsService = class extends Service {
	registry = /* @__PURE__ */ new Map();
	state = {};
	prompts = /* @__PURE__ */ new Map();
	queues = /* @__PURE__ */ new Map();
	constructor(ctx) {
		super(ctx, "bots");
		ctx.effect(() => () => {
			for (const resolve of this.prompts.values()) resolve(void 0);
			this.prompts.clear();
		});
	}
	get size() {
		return this.registry.size;
	}
	get(sid) {
		return this.registry.get(sid);
	}
	[Symbol.iterator]() {
		return this.registry.values();
	}
	register(bot) {
		const ctx = this.ctx;
		return ctx.effect(() => {
			if (this.registry.has(bot.sid)) throw new Error(`bot ${bot.sid} is already registered`);
			this.registry.set(bot.sid, bot);
			ctx.parallel("bot/status", bot).catch((e) => ctx.logger("bots").warn(e));
			return () => {
				if (this.registry.get(bot.sid) !== bot) return;
				this.registry.delete(bot.sid);
				return ctx.parallel("bot/status", bot).catch((e) => ctx.logger("bots").warn(e));
			};
		}, `bots.register(${bot.sid})`);
	}
	/** For the plugin host: until the returned function runs, `policy` places every listener. */
	usePolicy(policy) {
		this.state.policy = policy;
		return () => {
			if (this.state.policy === policy) this.state.policy = void 0;
		};
	}
	/** The entry a context belongs to, by the policy; undefined for the bot's own code. */
	ownerOf(ctx) {
		return this.state.policy?.owner(ctx);
	}
	/** Notes against the plugin `ctx` belongs to that its code for an event threw, e.g. a command's action. */
	reportFailure(ctx, error) {
		const owner = this.ownerOf(ctx);
		if (owner !== void 0) this.state.policy.failed(owner, error);
	}
	/** Whether the plugin `ctx` belongs to takes events from `place`. */
	allows(ctx, place) {
		const owner = this.ownerOf(ctx);
		return owner === void 0 || this.state.policy.accepts(owner, place);
	}
	async dispatch(bot, event) {
		const session = new Session(bot, event, this);
		const tap = this.fanOut("bot/session", session, [session]);
		if (event.type === "message-created" && session.userId !== session.selfId) {
			const waiting = this.prompts.get(placeKey(session));
			if (waiting) {
				this.prompts.delete(placeKey(session));
				waiting(session);
			} else await this.chain("bot/message", session, [session], async () => {});
		} else await this.fanOut("bot/event", session, [session]);
		await tap;
	}
	async beforeSend(bot, channelId, content, options = {}) {
		if (options.relay) return await applyFallbacks(this.ctx, bot, channelId, content, false);
		const place = {
			platform: bot.platform,
			selfId: bot.selfId,
			channelId,
			isDirect: channelId.startsWith("private:")
		};
		const outgoing = await this.chain("bot/before-send", place, [
			bot,
			channelId,
			content
		], async () => content, false);
		return await applyFallbacks(this.ctx, bot, channelId, outgoing);
	}
	/** The next message of the user in the session's channel, undefined after `timeout`; it skips the middleware. */
	prompt(session, timeout = PROMPT_TIMEOUT) {
		const key = placeKey(session);
		this.prompts.get(key)?.(void 0);
		return new Promise((resolve) => {
			const timer = setTimeout(() => settle(void 0), timeout);
			const settle = (answer) => {
				clearTimeout(timer);
				if (this.prompts.get(key) === settle) this.prompts.delete(key);
				resolve(answer);
			};
			this.prompts.set(key, settle);
		});
	}
	/** Sends after what was queued for the channel before, then holds the queue for `delay`. */
	sendQueued(bot, channelId, content, options, delay = QUEUE_DELAY) {
		const key = `${bot.sid}\n${channelId}`;
		const sent = (this.queues.get(key) ?? Promise.resolve()).then(() => bot.sendMessage(channelId, content, options));
		const queue = sent.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, delay)));
		this.queues.set(key, queue);
		queue.then(() => {
			if (this.queues.get(key) === queue) this.queues.delete(key);
		});
		return sent;
	}
	hooks(name, place) {
		const policy = this.state.policy;
		const hooks = this.ctx.events._hooks[name] ?? [];
		if (!policy) return [...hooks];
		return hooks.filter((hook) => {
			if (hook.global) return true;
			const owner = policy.owner(hook.ctx);
			return owner === void 0 || policy.accepts(owner, place);
		});
	}
	failed(hook, name, error) {
		const owner = this.ownerOf(hook.ctx);
		hook.ctx.logger("bots").warn(`${name} listener failed:`, error);
		if (owner !== void 0) this.state.policy.failed(owner, error);
	}
	/** cordis' parallel, but a listener that throws is noted against its plugin instead of failing the others. */
	async fanOut(name, place, args) {
		await Promise.all(this.hooks(name, place).map(async (hook) => {
			try {
				await hook.callback(...args);
			} catch (error) {
				this.failed(hook, name, error);
			}
		}));
	}
	/**
	* cordis' waterfall over the listeners in scope, message listeners in the host's order. A listener that throws is
	* noted and passed by: thrown before next(), the rest still get their turn; after, what they did stands.
	*/
	chain(name, place, args, inner, ranked = true) {
		let hooks = this.hooks(name, place);
		const policy = this.state.policy;
		if (ranked && policy) {
			const rankOf = (hook) => {
				const owner = policy.owner(hook.ctx);
				return (owner === void 0 ? void 0 : policy.rank(owner)) ?? Infinity;
			};
			hooks = hooks.map((hook) => ({
				hook,
				rank: rankOf(hook)
			})).sort((a, b) => a.rank - b.rank).map(({ hook }) => hook);
		}
		const dispatch = async (index) => {
			const hook = hooks[index];
			if (!hook) return inner();
			let rest;
			const next = () => {
				if (rest) throw new Error("next() called multiple times");
				return rest = dispatch(index + 1);
			};
			try {
				return await hook.callback(...args, next);
			} catch (error) {
				this.failed(hook, name, error);
				return await (rest ?? next());
			}
		};
		return dispatch(0);
	}
};
//#endregion
//#region src/universal/http.ts
var HttpError = class extends Error {
	code;
	response;
	name = "HttpError";
	/** Sanitized proxy address (`protocol//host`) when the failed request went through a proxy */
	proxy;
	constructor(message, code, response, options) {
		super(message, options);
		this.code = code;
		this.response = response;
		this.proxy = options?.proxy;
	}
};
/** Later settings win where they say something; headers add up */
function mergeConfig(base, more = {}) {
	const merged = { ...base };
	for (const [key, value] of Object.entries(more)) if (value !== void 0) merged[key] = value;
	if (base.headers || more.headers) merged.headers = {
		...base.headers,
		...more.headers
	};
	return merged;
}
function resolve(url, baseURL) {
	if (url instanceof URL) return url;
	return baseURL ? new URL(url, baseURL.endsWith("/") ? baseURL : `${baseURL}/`) : new URL(url);
}
/** Without the query, which may carry a key */
var where = (url) => `${url.origin}${url.pathname}`;
function encode(data, headers) {
	if (data === void 0 || data === null) return;
	if (typeof data === "string" || data instanceof ArrayBuffer || ArrayBuffer.isView(data) || data instanceof Blob || data instanceof FormData || data instanceof URLSearchParams || data instanceof ReadableStream) return data;
	headers.set("content-type", "application/json");
	return JSON.stringify(data);
}
async function decode(response, type) {
	if (type === "stream") return response.body;
	if (type === "arraybuffer") return response.arrayBuffer();
	if (type === "text") return response.text();
	if (type === "json") return response.json();
	const contentType = response.headers.get("content-type") ?? "";
	if (contentType.includes("json")) {
		const text = await response.text();
		try {
			return text ? JSON.parse(text) : void 0;
		} catch {
			return text;
		}
	}
	if (/^text\/|xml|javascript|urlencoded/.test(contentType)) return response.text();
	return response.arrayBuffer();
}
function sniff(bytes) {
	const starts = (...signature) => signature.every((byte, i) => bytes[i] === byte);
	if (starts(137, 80, 78, 71)) return "image/png";
	if (starts(255, 216, 255)) return "image/jpeg";
	if (starts(71, 73, 70, 56)) return "image/gif";
	if (starts(82, 73, 70, 70) && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) return "image/webp";
	if (starts(66, 77)) return "image/bmp";
}
/** Strips credentials and path so proxy errors never leak user:password */
function safeProxyOrigin(raw) {
	if (!raw) return "";
	try {
		const parsed = new URL(raw);
		return `${parsed.protocol}//${parsed.host}`;
	} catch {
		return "";
	}
}
/** undici answers every failure with "fetch failed": the code is down the cause chain */
function transportError(error, url, callerSignal, proxy = "") {
	if (callerSignal?.aborted) return callerSignal.reason;
	const hint = proxy ? `（经代理 ${proxy}，请检查代理设置）` : "";
	const options = proxy ? {
		cause: error,
		proxy
	} : { cause: error };
	if (error?.name === "TimeoutError") return new HttpError(`${url.origin} did not answer in time${hint}`, "ETIMEDOUT", void 0, options);
	let cause = error;
	while (cause?.cause) cause = cause.cause;
	const reason = cause?.code ?? cause?.message ?? String(error);
	return new HttpError(`cannot reach ${url.origin}: ${reason}${hint}`, cause?.code, void 0, options);
}
function filenameOf(headers, url) {
	const disposition = headers.get("content-disposition") ?? "";
	const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
	if (encoded) return decodeURIComponent(encoded);
	const plain = disposition.match(/filename="?([^";]+)"?/i)?.[1];
	if (plain) return plain;
	const last = url.pathname.split("/").pop();
	return last ? decodeURIComponent(last) : void 0;
}
var HttpClient = class HttpClient {
	ctx;
	config;
	constructor(ctx, config = {}) {
		this.ctx = ctx;
		this.config = config;
	}
	extend(config) {
		return new HttpClient(this.ctx, mergeConfig(this.config, config));
	}
	proxy(input, more) {
		const config = mergeConfig(this.config, more);
		const url = resolve(input, config.baseURL);
		const proxy = { url: "" };
		this.ctx.emit("http/proxy", url, proxy, config);
		return proxy.url;
	}
	usedProxy(url, request, config) {
		if (!request.dispatcher) return "";
		try {
			const proxy = { url: "" };
			this.ctx.emit("http/proxy", url, proxy, config);
			return safeProxyOrigin(proxy.url);
		} catch {
			return "";
		}
	}
	async fetch(input, init = {}, more) {
		const config = mergeConfig(this.config, more);
		const url = resolve(input, config.baseURL);
		const headers = new Headers(config.headers);
		new Headers(init.headers).forEach((value, key) => headers.set(key, value));
		const signals = [init.signal, config.timeout ? AbortSignal.timeout(config.timeout) : void 0].filter((signal) => !!signal);
		const request = {
			...init,
			headers,
			signal: signals.length > 1 ? AbortSignal.any(signals) : signals[0]
		};
		this.ctx.emit("http/fetch-init", url, request, config);
		try {
			return await fetch(url, request);
		} catch (error) {
			throw transportError(error, url, init.signal, this.usedProxy(url, request, config));
		}
	}
	async request(method, url, config = {}) {
		const { params, data, responseType, signal, redirect, ...rest } = config;
		const target = resolve(url, rest.baseURL ?? this.config.baseURL);
		for (const [key, value] of Object.entries(params ?? {})) if (value !== void 0) target.searchParams.append(key, String(value));
		const headers = new Headers();
		const body = encode(data, headers);
		const response = await this.fetch(target, {
			method,
			headers,
			body,
			signal,
			redirect
		}, rest);
		let decoded;
		try {
			decoded = method === "HEAD" ? void 0 : await decode(response, responseType);
		} catch (error) {
			if (error?.name !== "SyntaxError") throw transportError(error, target, signal);
			if (response.ok) throw new HttpError(`${method} ${where(target)} answered something that is not JSON`, void 0, void 0, { cause: error });
		}
		const result = {
			url: response.url,
			status: response.status,
			statusText: response.statusText,
			headers: response.headers,
			data: decoded
		};
		if (!response.ok) throw new HttpError(`${method} ${where(target)} answered ${response.status}`, void 0, result);
		return result;
	}
	async get(url, config) {
		return (await this.request("GET", url, config)).data;
	}
	async delete(url, config) {
		return (await this.request("DELETE", url, config)).data;
	}
	async head(url, config) {
		return (await this.request("HEAD", url, config)).headers;
	}
	async post(url, data, config) {
		return (await this.request("POST", url, {
			...config,
			data
		})).data;
	}
	async put(url, data, config) {
		return (await this.request("PUT", url, {
			...config,
			data
		})).data;
	}
	async patch(url, data, config) {
		return (await this.request("PATCH", url, {
			...config,
			data
		})).data;
	}
	async file(url, config = {}) {
		if (url.startsWith("data:")) {
			const comma = url.indexOf(",");
			const meta = url.slice(5, comma);
			const bytes = Buffer.from(decodeURIComponent(url.slice(comma + 1)), meta.includes(";base64") ? "base64" : "utf8");
			return {
				data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
				type: meta.split(";")[0] || sniff(bytes) || "application/octet-stream"
			};
		}
		const response = await this.request("GET", url, {
			...config,
			responseType: "arraybuffer"
		});
		const given = response.headers.get("content-type")?.split(";")[0].trim();
		const type = given && given !== "application/octet-stream" ? given : sniff(new Uint8Array(response.data)) ?? given ?? "application/octet-stream";
		return {
			data: response.data,
			type,
			filename: filenameOf(response.headers, new URL(response.url || url))
		};
	}
};
/**
* `ctx.http`. Plain fetch() is left alone: the bot's own requests (login, QQ media, OneBot reports) never pass
* `http/fetch-init` and so never take a proxy.
*/
var HttpService = class extends Service {
	client;
	constructor(ctx, config = {}) {
		super(ctx, "http");
		this.client = new HttpClient(ctx, config);
	}
	get config() {
		return this.client.config;
	}
	extend(config) {
		return this.client.extend(config);
	}
	proxy(url, config) {
		return this.client.proxy(url, config);
	}
	fetch(url, init, config) {
		return this.client.fetch(url, init, config);
	}
	request(method, url, config) {
		return this.client.request(method, url, config);
	}
	get(url, config) {
		return this.client.get(url, config);
	}
	delete(url, config) {
		return this.client.delete(url, config);
	}
	head(url, config) {
		return this.client.head(url, config);
	}
	post(url, data, config) {
		return this.client.post(url, data, config);
	}
	put(url, data, config) {
		return this.client.put(url, data, config);
	}
	patch(url, data, config) {
		return this.client.patch(url, data, config);
	}
	file(url, config) {
		return this.client.file(url, config);
	}
};
//#endregion
//#region src/plugin/internal/service/webui/BE/passwordHash.ts
function hashPassword(password) {
	return crypto.createHash("sha256").update(password).digest("hex");
}
//#endregion
//#region src/plugin/internal/service/webui/BE/gateway.ts
/**
* Under the instance manager the WebUI is reached through its gateway only: one address and one login for every
* instance. This instance then listens on 127.0.0.1 and trusts the login check the gateway made.
*/
var behindGateway = (env = process.env) => isManaged(env) && !!env["LLBOT_GATEWAY_SECRET"];
/** Whether the gateway sent this request: its secret is there. Anything else on this port is turned away. */
function fromGateway(header, env = process.env) {
	const secret = env[GATEWAY_SECRET_ENV];
	const presented = header(GATEWAY_SECRET_HEADER);
	if (!secret || !presented) return false;
	const a = Buffer.from(presented);
	const b = Buffer.from(secret);
	return a.length === b.length && timingSafeEqual(a, b);
}
/** Whether the gateway checked this request's WebUI login */
function gatewayAuthenticated(header, env = process.env) {
	return fromGateway(header, env) && header("x-llbot-auth") === "ok";
}
//#endregion
//#region src/plugin/internal/service/webui/BE/auth.ts
var globalLoginAttempt = {
	consecutiveFailures: 0,
	lockedUntil: null,
	lastAttempt: 0
};
var accessLogPath = path$1.join(LOG_DIR, "webui_access.log");
function logAccess(ip, method, path, status, message) {
	const logEntry = `${(/* @__PURE__ */ new Date()).toISOString()} | IP: ${ip} | ${method} ${path} | Status: ${status}${message ? ` | ${message}` : ""}\n`;
	try {
		appendFileSync(accessLogPath, logEntry);
	} catch (err) {
		getLogger("webui-auth").error("写入访问日志失败:", err);
	}
}
setInterval(() => {
	if (globalLoginAttempt.lockedUntil) {
		if (Date.now() >= globalLoginAttempt.lockedUntil) {
			globalLoginAttempt.consecutiveFailures = 0;
			globalLoginAttempt.lockedUntil = null;
		}
	}
}, 36e5);
var PASSWORD_FAILURE_MAX = 4;
/**
* The password hash a request presents, checked against the WebUI password with the failures counting towards the
* lockout. Every way in goes through here, the API's header or query and the plugin modules' cookie alike, so that
* none is free to guess on. Undefined when the request may pass.
*/
function checkToken(presented, ip, method, path) {
	const token = webuiTokenUtil.getToken();
	if (!token) {
		logAccess(ip, method, path, 401, "未设置密码");
		return {
			status: 401,
			reason: "unset",
			body: {
				success: false,
				message: "请先设置WebUI密码"
			}
		};
	}
	if (globalLoginAttempt.lockedUntil) {
		const now = Date.now();
		if (now < globalLoginAttempt.lockedUntil) {
			const remainingMinutes = Math.ceil((globalLoginAttempt.lockedUntil - now) / 6e4);
			logAccess(ip, method, path, 403, `账户锁定中，剩余${remainingMinutes}分钟`);
			return {
				status: 403,
				reason: "locked",
				body: {
					success: false,
					message: `密码错误次数过多，请在 ${remainingMinutes} 分钟后重试`,
					locked: true,
					remainingMinutes
				}
			};
		}
		globalLoginAttempt.consecutiveFailures = 0;
		globalLoginAttempt.lockedUntil = null;
	}
	if (!presented) return {
		status: 403,
		reason: "required",
		body: {
			success: false,
			message: "请输入密码"
		}
	};
	if (presented !== hashPassword(token)) {
		globalLoginAttempt.consecutiveFailures++;
		globalLoginAttempt.lastAttempt = Date.now();
		if (globalLoginAttempt.consecutiveFailures >= PASSWORD_FAILURE_MAX) {
			globalLoginAttempt.lockedUntil = Date.now() + 36e5;
			logAccess(ip, method, path, 403, `密码连续错误${PASSWORD_FAILURE_MAX}次，账户锁定1小时`);
			return {
				status: 403,
				reason: "locked",
				body: {
					success: false,
					message: `密码连续错误${PASSWORD_FAILURE_MAX}次，账户已被锁定1小时`,
					locked: true,
					remainingMinutes: 60
				}
			};
		}
		const remainingAttempts = PASSWORD_FAILURE_MAX - globalLoginAttempt.consecutiveFailures;
		logAccess(ip, method, path, 403, `Token验证失败，剩余${remainingAttempts}次尝试`);
		return {
			status: 403,
			reason: "wrong",
			body: {
				success: false,
				message: `Token校验失败，剩余尝试次数：${remainingAttempts}`,
				remainingAttempts
			}
		};
	}
	if (globalLoginAttempt.consecutiveFailures > 0) {
		logAccess(ip, method, path, 200, "登录成功，重置失败计数");
		globalLoginAttempt.consecutiveFailures = 0;
		globalLoginAttempt.lockedUntil = null;
	}
	logAccess(ip, method, path, 200);
}
async function authMiddleware(c, next) {
	if (behindGateway()) {
		if (gatewayAuthenticated((name) => c.req.header(name))) return await next();
		c.header("X-Webui-Auth", "required");
		return c.json({
			success: false,
			message: "请输入密码"
		}, 403);
	}
	if (c.req.path === "/api/set-token" && !webuiTokenUtil.getToken()) return await next();
	const refusal = checkToken(c.req.header("X-Webui-Token") || c.req.query("token"), c.env.incoming.socket.remoteAddress, c.req.method, c.req.path);
	if (refusal) {
		c.header("X-Webui-Auth", refusal.reason);
		return c.json(refusal.body, refusal.status);
	}
	await next();
}
//#endregion
//#region src/plugin/internal/service/webui/BE/routes/plugins.ts
function createPluginRoutes(ctx) {
	const router = new Hono();
	const respond = async (c, task) => {
		try {
			return c.json({
				success: true,
				data: await task() ?? null
			});
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			if (e instanceof PluginNotFoundError) return c.json({
				success: false,
				message
			}, 404);
			if (e instanceof PluginForbiddenError) return c.json({
				success: false,
				message
			}, 403);
			if (e instanceof PluginConfigError) return c.json({
				success: false,
				message,
				data: { issues: e.issues }
			}, 400);
			if (e instanceof PluginRevConflictError) return c.json({
				success: false,
				message,
				data: { rev: e.rev }
			}, 409);
			if (e instanceof PluginTrustRequiredError) return c.json({
				success: false,
				message,
				data: { package: e.pkg }
			}, 428);
			ctx.logger("webui").warn(e);
			return c.json({
				success: false,
				message
			}, 500);
		}
	};
	router.get("/", (c) => respond(c, () => ctx.plugins.list().filter((status) => !status.manifest.hidden)));
	router.get("/stream", (c) => streamSSE(c, async (stream) => {
		const dispose = ctx.on("plugins/changed", (id) => {
			let data = { type: "list" };
			if (id !== void 0) try {
				data = {
					type: "status",
					data: ctx.plugins.get(id)
				};
			} catch {
				return;
			}
			stream.writeSSE({
				event: "changed",
				data: JSON.stringify(data)
			});
		});
		const disposeUi = ctx.on("plugins/ui", (prefs) => {
			stream.writeSSE({
				event: "changed",
				data: JSON.stringify({
					type: "ui",
					data: prefs
				})
			});
		});
		stream.onAbort(() => {
			dispose();
			disposeUi();
		});
		await stream.writeSSE({
			event: "connected",
			data: "{}"
		});
		await new Promise((resolve) => stream.onAbort(resolve));
	}));
	router.post("/scan", (c) => respond(c, () => ctx.plugins.scan()));
	router.get("/directories", (c) => respond(c, () => ({ roots: ctx.plugins.config.roots.map((root) => path.resolve(root)) })));
	router.get("/ui", (c) => respond(c, () => ctx.plugins.uiPrefs()));
	router.patch("/ui", async (c) => {
		const patch = await c.req.json();
		return respond(c, () => ctx.plugins.updateUiPrefs(patch && typeof patch === "object" ? patch : {}));
	});
	router.post("/", async (c) => {
		const { name, config, trust } = await c.req.json();
		return respond(c, () => ctx.plugins.add(name, config, { trust: trust === true }));
	});
	router.put("/order", async (c) => {
		const { order } = await c.req.json();
		return respond(c, () => ctx.plugins.setMessageOrder(order));
	});
	router.delete("/:id", (c) => respond(c, () => ctx.plugins.remove(c.req.param("id"))));
	router.post("/:id/uninstall", (c) => respond(c, async () => {
		const body = await c.req.json();
		if (typeof body?.keepConfig !== "boolean") throw new PluginConfigError([{
			path: ["keepConfig"],
			message: "keepConfig must be a boolean"
		}]);
		const entry = ctx.plugins.get(c.req.param("id"));
		return ctx.plugins.uninstallPackage(entry.name, { keepConfig: body.keepConfig });
	}));
	router.post("/:id/remove-missing", (c) => respond(c, async () => {
		const body = await c.req.json().catch(() => ({}));
		if (body?.keepConfig !== void 0 && typeof body.keepConfig !== "boolean") throw new PluginConfigError([{
			path: ["keepConfig"],
			message: "keepConfig must be a boolean"
		}]);
		await ctx.plugins.scan();
		const entry = ctx.plugins.get(c.req.param("id"));
		return { removed: await ctx.plugins.removePackage(entry.name, {
			keepConfig: body?.keepConfig === true,
			missingOnly: true
		}) };
	}));
	router.post("/:id/enable", async (c) => {
		const body = await c.req.json().catch(() => ({}));
		return respond(c, () => ctx.plugins.enable(c.req.param("id"), { trust: body?.trust === true }));
	});
	router.post("/:id/disable", (c) => respond(c, () => ctx.plugins.disable(c.req.param("id"))));
	router.post("/:id/reload", (c) => respond(c, () => ctx.plugins.reload(c.req.param("id"))));
	router.get("/:id/schema", (c) => respond(c, () => ctx.plugins.describe(c.req.param("id"))));
	router.get("/:id/dependencies", (c) => respond(c, () => ctx.plugins.dependencies(c.req.param("id"))));
	router.get("/:id/details", (c) => respond(c, () => ctx.plugins.details(c.req.param("id"))));
	router.delete("/:id/listener-error", (c) => respond(c, () => ctx.plugins.clearListenerError(c.req.param("id"))));
	router.put("/:id/scope", async (c) => {
		const { scope } = await c.req.json();
		return respond(c, () => ctx.plugins.setScope(c.req.param("id"), scope));
	});
	router.put("/:id/config", async (c) => {
		const { config, ifRev, clear } = await c.req.json();
		return respond(c, () => ctx.plugins.updateConfig(c.req.param("id"), config, ifRev, clear));
	});
	return router;
}
var CONTENT_TYPES = {
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".map": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".woff2": "font/woff2",
	".woff": "font/woff",
	".ttf": "font/ttf"
};
function cookie(request, name) {
	for (const part of (request.headers.get("cookie") ?? "").split(";")) {
		const [key, ...value] = part.trim().split("=");
		if (key === name) return value.join("=");
	}
}
/**
* The WebUI keeps its login under a per-port cookie name (FE/utils/api.ts `tokenCookieName`): cookies ignore the
* port while every instance on a machine has its own password. The port is the one the browser used, i.e. the
* Host header's, defaulting by scheme like the browser does.
*/
function loginCookie(request) {
	const host = request.headers.get("host") ?? "";
	return cookie(request, `webui_token_${/:(\d+)$/.exec(host)?.[1] ?? (new URL(request.url).protocol === "https:" ? "443" : "80")}`);
}
/**
* `/<route>/<key>/<version>/<file>`, a file of a plugin package. import() and <img> send the cookies but no headers,
* so the WebUI login is checked against its cookie, which holds the same hash, with the API's lockout.
*/
async function servePackageFile(request, env, resolve, headers = {}) {
	if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });
	const { pathname } = new URL(request.url);
	const ip = env?.incoming?.socket?.remoteAddress ?? "";
	if (behindGateway()) {
		if (!gatewayAuthenticated((name) => request.headers.get(name))) return new Response(null, { status: 401 });
	} else if (checkToken(loginCookie(request), ip, request.method, pathname)) return new Response(null, { status: 401 });
	const [, , key, , ...file] = pathname.split("/");
	let target;
	try {
		target = key && file.length ? resolve(decodeURIComponent(key), file.map(decodeURIComponent).join("/")) : void 0;
	} catch {}
	const info = target ? await stat$1(target).catch(() => void 0) : void 0;
	if (!target || !info?.isFile()) return new Response(null, { status: 404 });
	const etag = `W/"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
	const common = {
		"Cache-Control": "no-cache",
		ETag: etag,
		...headers
	};
	if (request.headers.get("if-none-match") === etag) return new Response(null, {
		status: 304,
		headers: common
	});
	return new Response(request.method === "HEAD" ? null : await readFile(target), { headers: {
		"Content-Type": CONTENT_TYPES[path.extname(target).toLowerCase()] ?? "application/octet-stream",
		...common
	} });
}
/** `/plugin-webui/...`: plugin WebUI modules and their chunks, served to the logged-in WebUI. */
function servePluginAsset(ctx, request, env) {
	return servePackageFile(request, env, (key, file) => ctx.plugins.webuiAsset(key, file));
}
/** `/plugin-assets/...`: the images of a package, its icon, screenshots and what its details show */
function servePluginImage(ctx, request, env) {
	return servePackageFile(request, env, (key, file) => ctx.plugins.asset(key, file), {
		"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
		"X-Content-Type-Options": "nosniff"
	});
}
/** Serves /api/plugins through the WebUI's runtime route table, so it is up as soon as both services are. */
var PluginRoutes = {
	name: "webui-plugin-routes",
	inject: ["webuiServer", "plugins"],
	apply(ctx) {
		ctx.webuiServer.route("/api/plugins", new Hono().route("/api/plugins", createPluginRoutes(ctx)));
		ctx.webuiServer.route("/plugin-webui", { fetch: (request, env) => servePluginAsset(ctx, request, env) }, { public: true });
		ctx.webuiServer.route("/plugin-assets", { fetch: (request, env) => servePluginImage(ctx, request, env) }, { public: true });
	}
};
//#endregion
//#region node_modules/get-port/index.js
var Locked = class extends Error {
	constructor(port) {
		super(`${port} is locked`);
	}
};
var lockedPorts = {
	old: /* @__PURE__ */ new Set(),
	young: /* @__PURE__ */ new Set()
};
var releaseOldLockedPortsIntervalMs = 15e3;
var reservedPorts = /* @__PURE__ */ new Set();
var timeout;
var getLocalHosts = () => {
	const interfaces = os.networkInterfaces();
	const results = /* @__PURE__ */ new Set([void 0, "0.0.0.0"]);
	for (const _interface of Object.values(interfaces)) for (const config of _interface) results.add(config.address);
	return results;
};
var checkAvailablePort = (options) => new Promise((resolve, reject) => {
	const server = net.createServer();
	server.unref();
	server.on("error", reject);
	server.listen(options, () => {
		const { port } = server.address();
		server.close(() => {
			resolve(port);
		});
	});
});
var getAvailablePort$1 = async (options, hosts) => {
	if (options.host || options.port === 0) return checkAvailablePort(options);
	for (const host of hosts) try {
		await checkAvailablePort({
			port: options.port,
			host
		});
	} catch (error) {
		if (!["EADDRNOTAVAIL", "EINVAL"].includes(error.code)) throw error;
	}
	return options.port;
};
var isLockedPort = (port) => lockedPorts.old.has(port) || lockedPorts.young.has(port) || reservedPorts.has(port);
var portCheckSequence = function* (ports) {
	if (ports) yield* ports;
	yield 0;
};
async function getPorts(options) {
	let ports;
	let exclude = /* @__PURE__ */ new Set();
	if (options) {
		if (options.port) ports = typeof options.port === "number" ? [options.port] : options.port;
		if (options.exclude) {
			const excludeIterable = options.exclude;
			if (typeof excludeIterable[Symbol.iterator] !== "function") throw new TypeError("The `exclude` option must be an iterable.");
			for (const element of excludeIterable) {
				if (typeof element !== "number") throw new TypeError("Each item in the `exclude` option must be a number corresponding to the port you want excluded.");
				if (!Number.isSafeInteger(element)) throw new TypeError(`Number ${element} in the exclude option is not a safe integer and can't be used`);
			}
			exclude = new Set(excludeIterable);
		}
	}
	const { reserve, ...netOptions } = options ?? {};
	if (timeout === void 0) {
		timeout = setTimeout(() => {
			timeout = void 0;
			lockedPorts.old = lockedPorts.young;
			lockedPorts.young = /* @__PURE__ */ new Set();
		}, releaseOldLockedPortsIntervalMs);
		if (timeout.unref) timeout.unref();
	}
	const hosts = getLocalHosts();
	for (const port of portCheckSequence(ports)) try {
		if (exclude.has(port)) continue;
		let availablePort = await getAvailablePort$1({
			...netOptions,
			port
		}, hosts);
		while (isLockedPort(availablePort)) {
			if (port !== 0) throw new Locked(port);
			availablePort = await getAvailablePort$1({
				...netOptions,
				port
			}, hosts);
		}
		if (reserve) reservedPorts.add(availablePort);
		else lockedPorts.young.add(availablePort);
		return availablePort;
	} catch (error) {
		if (!["EADDRINUSE", "EACCES"].includes(error.code) && !(error instanceof Locked)) throw error;
	}
	throw new Error("No available ports found");
}
//#endregion
//#region src/common/utils/port.ts
var port_exports = /* @__PURE__ */ __exportAll({ getAvailablePort: () => getAvailablePort });
function probePort(port) {
	return new Promise((resolve, reject) => {
		const server = net.createServer();
		server.unref();
		server.once("error", reject);
		server.listen({ port }, () => {
			const addr = server.address();
			const bound = typeof addr === "object" && addr ? addr.port : port;
			server.close(() => resolve(bound));
		});
	});
}
async function getAvailablePort(startPort, range = 100) {
	const ports = Array.from({ length: range }, (_, i) => startPort + i);
	try {
		return await getPorts({ port: ports });
	} catch {
		for (const port of [...ports, 0]) try {
			return await probePort(port);
		} catch (error) {
			const code = error.code;
			if (code !== "EADDRINUSE" && code !== "EACCES") throw error;
		}
		throw new Error("No available ports found");
	}
}
//#endregion
//#region src/plugin/internal/service/webui/BE/routes/config.ts
function createConfigRoutes(ctx) {
	const router = new Hono();
	router.get("/network-interfaces", async (c) => {
		try {
			const isDocker = isDockerEnvironment();
			const addresses = [];
			if (!isDocker) try {
				const interfaces = networkInterfaces$1();
				for (const name in interfaces) for (const iface of interfaces[name] || []) if (iface.family === "IPv4" && !iface.internal) addresses.push(iface.address);
			} catch {}
			return c.json({
				success: true,
				data: addresses,
				isDocker
			});
		} catch (e) {
			return c.json({
				success: false,
				message: "获取网卡列表失败",
				error: e
			}, 500);
		}
	});
	router.post("/set-token", async (c) => {
		if (behindGateway()) return c.json({
			success: false,
			message: "密码由实例管理器统一管理"
		}, 403);
		const { token } = await c.req.json();
		if (!token) return c.json({
			success: false,
			message: "Token不能为空"
		}, 400);
		webuiTokenUtil.setToken(token);
		return c.json({
			success: true,
			message: "Token设置成功"
		});
	});
	router.get("/config", async (c) => {
		try {
			const resJson = {
				config: ctx.config.get(),
				envLocked: ctx.config.envLocks(),
				instance: currentInstance().name
			};
			return c.json({
				success: true,
				data: resJson
			});
		} catch (e) {
			return c.json({
				success: false,
				message: "获取配置失败",
				error: e
			}, 500);
		}
	});
	router.post("/config", async (c) => {
		try {
			const { config } = await c.req.json();
			await applyLegacyConfig(ctx, config);
			return c.json({
				success: true,
				message: "配置保存成功"
			});
		} catch (e) {
			if (e instanceof PluginConfigError) return c.json({
				success: false,
				message: e.message
			}, 400);
			if (e instanceof PluginTrustRequiredError) return c.json({
				success: false,
				message: e.message,
				data: { package: e.pkg }
			}, 428);
			return c.json({
				success: false,
				message: "保存配置失败",
				error: e
			}, 500);
		}
	});
	return router;
}
//#endregion
//#region src/plugin/internal/service/webui/BE/routes/bots.ts
/** Part of the WebUI shell: the accounts plugins send through, and whether each is online right now. */
function createBotsRoutes(ctx) {
	const router = new Hono();
	router.get("/bots", (c) => {
		const bots = ctx.get("bots");
		const data = bots ? [...bots].map((bot) => {
			const user = bot.user;
			return {
				sid: bot.sid,
				platform: bot.platform,
				selfId: bot.selfId,
				status: bot.status,
				name: user?.name,
				avatar: user?.avatar
			};
		}) : [];
		return c.json({
			success: true,
			data
		});
	});
	return router;
}
//#endregion
//#region src/plugin/internal/service/webui/BE/routes/files.ts
var run = promisify(execFile);
/** Entries past this many are left out of a listing, which says so */
var LIMIT$3 = 2e3;
/**
* The drive letters Windows has, without touching the drives: probing them from here would tie up libuv's few
* file system threads for as long as a disconnected network drive takes to time out.
*/
async function roots() {
	if (process.platform !== "win32") return [{
		name: "/",
		path: "/"
	}];
	try {
		const { stdout } = await run("powershell.exe", [
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			"[System.IO.Directory]::GetLogicalDrives()"
		], {
			windowsHide: true,
			timeout: 1e4
		});
		const drives = stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^[A-Za-z]:\\$/.test(line));
		if (drives.length) return drives.map((drive) => ({
			name: drive.slice(0, 2),
			path: drive
		}));
	} catch {}
	const root = path.parse(process.cwd()).root;
	return [{
		name: root.slice(0, 2),
		path: root
	}];
}
async function directoryOf(requested) {
	let current = path.resolve(process.platform === "win32" && /^[A-Za-z]:$/.test(requested) ? `${requested}\\` : requested);
	for (;;) {
		if ((await stat$1(current).catch(() => void 0))?.isDirectory()) return current;
		const parent = path.dirname(current);
		if (parent === current) return current;
		current = parent;
	}
}
function defaultHomeDir() {
	try {
		const home = os.homedir();
		if (home && !(process.platform === "android" && home === "/" && !process.env.HOME)) return home;
	} catch {}
	return process.cwd();
}
/** Names only, never contents, of the machine the bot runs on: the WebUI's file picker, opened from anywhere */
async function listDirectory(requested, withRoots = false) {
	const home = defaultHomeDir();
	const dir = await directoryOf(requested?.trim() || home);
	const dirents = await readdir(dir, { withFileTypes: true });
	const entries = (await Promise.all(dirents.map(async (dirent) => {
		const full = path.join(dir, dirent.name);
		if (!dirent.isSymbolicLink()) return {
			name: dirent.name,
			path: full,
			dir: dirent.isDirectory()
		};
		const target = await stat$1(full).catch(() => void 0);
		return target && {
			name: dirent.name,
			path: full,
			dir: target.isDirectory()
		};
	}))).filter((entry) => entry !== void 0);
	entries.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, void 0, {
		numeric: true,
		sensitivity: "base"
	}));
	const parent = path.dirname(dir);
	return {
		path: dir,
		parent: parent === dir ? null : parent,
		entries: entries.slice(0, LIMIT$3),
		truncated: entries.length > LIMIT$3,
		...withRoots && { roots: await roots() },
		home
	};
}
function createFileRoutes() {
	const router = new Hono();
	router.get("/fs/list", async (c) => {
		try {
			return c.json({
				success: true,
				data: await listDirectory(c.req.query("path"), c.req.query("roots") === "1")
			});
		} catch (e) {
			return c.json({
				success: false,
				message: `打不开这个目录：${e.message}`
			}, 400);
		}
	});
	return router;
}
//#endregion
//#region node_modules/@hono/node-server/dist/utils/stream.mjs
var pr54206Applied = () => {
	const [major, minor] = versions.node.split(".").map((component) => parseInt(component));
	return major >= 23 || major === 22 && minor >= 7 || major === 20 && minor >= 18;
};
var useReadableToWeb = pr54206Applied();
var createStreamBody = (stream, useNativeReadableToWeb = useReadableToWeb) => {
	if (useNativeReadableToWeb) return Readable.toWeb(stream);
	let controller;
	let settled = false;
	const cleanup = () => {
		stream.off("data", onData);
		stream.off("error", onError);
		stream.off("end", onTerminate);
		stream.off("close", onTerminate);
	};
	const settle = (callback) => {
		if (settled) return;
		settled = true;
		cleanup();
		callback?.();
	};
	const onData = (chunk) => {
		if (settled || !controller) return;
		controller.enqueue(chunk);
		if ((controller.desiredSize ?? 0) <= 0) stream.pause();
	};
	const onError = (error) => {
		settle(() => {
			controller?.error(error);
		});
	};
	const onTerminate = () => {
		settle(() => {
			controller?.close();
		});
	};
	return new ReadableStream({
		start(streamController) {
			controller = streamController;
			stream.on("data", onData);
			stream.on("error", onError);
			stream.on("end", onTerminate);
			stream.on("close", onTerminate);
			stream.pause();
		},
		pull() {
			if (!settled) stream.resume();
		},
		cancel() {
			settle();
			const ignoreError = () => {};
			stream.on("error", ignoreError);
			stream.once("close", () => stream.off("error", ignoreError));
			stream.destroy();
		}
	});
};
//#endregion
//#region node_modules/hono/dist/utils/mime.js
var getMimeType = (filename, mimes = baseMimes) => {
	const match = filename.match(/\.([a-zA-Z0-9]+?)$/);
	if (!match) return;
	return mimes[match[1].toLowerCase()];
};
var baseMimes = {
	aac: "audio/aac",
	avi: "video/x-msvideo",
	avif: "image/avif",
	av1: "video/av1",
	bin: "application/octet-stream",
	bmp: "image/bmp",
	css: "text/css; charset=utf-8",
	csv: "text/csv; charset=utf-8",
	eot: "application/vnd.ms-fontobject",
	epub: "application/epub+zip",
	gif: "image/gif",
	gz: "application/gzip",
	htm: "text/html; charset=utf-8",
	html: "text/html; charset=utf-8",
	ico: "image/x-icon",
	ics: "text/calendar; charset=utf-8",
	jpeg: "image/jpeg",
	jpg: "image/jpeg",
	js: "text/javascript; charset=utf-8",
	json: "application/json",
	jsonld: "application/ld+json",
	map: "application/json",
	mid: "audio/x-midi",
	midi: "audio/x-midi",
	mjs: "text/javascript; charset=utf-8",
	mp3: "audio/mpeg",
	mp4: "video/mp4",
	mpeg: "video/mpeg",
	oga: "audio/ogg",
	ogv: "video/ogg",
	ogx: "application/ogg",
	opus: "audio/opus",
	otf: "font/otf",
	pdf: "application/pdf",
	png: "image/png",
	rtf: "application/rtf",
	svg: "image/svg+xml; charset=utf-8",
	tif: "image/tiff",
	tiff: "image/tiff",
	ts: "video/mp2t",
	ttf: "font/ttf",
	txt: "text/plain; charset=utf-8",
	wasm: "application/wasm",
	webm: "video/webm",
	weba: "audio/webm",
	webmanifest: "application/manifest+json",
	webp: "image/webp",
	woff: "font/woff",
	woff2: "font/woff2",
	xhtml: "application/xhtml+xml; charset=utf-8",
	xml: "application/xml; charset=utf-8",
	zip: "application/zip",
	"3gp": "video/3gpp",
	"3g2": "video/3gpp2",
	gltf: "model/gltf+json",
	glb: "model/gltf-binary"
};
//#endregion
//#region node_modules/@hono/node-server/dist/serve-static.mjs
var COMPRESSIBLE_CONTENT_TYPE_REGEX = /^\s*(?:text\/[^;\s]+|application\/(?:javascript|json|xml|xml-dtd|ecmascript|dart|postscript|rtf|tar|toml|vnd\.dart|vnd\.ms-fontobject|vnd\.ms-opentype|wasm|x-httpd-php|x-javascript|x-ns-proxy-autoconfig|x-sh|x-tar|x-virtualbox-hdd|x-virtualbox-ova|x-virtualbox-ovf|x-virtualbox-vbox|x-virtualbox-vdi|x-virtualbox-vhd|x-virtualbox-vmdk|x-www-form-urlencoded)|font\/(?:otf|ttf)|image\/(?:bmp|vnd\.adobe\.photoshop|vnd\.microsoft\.icon|vnd\.ms-dds|x-icon|x-ms-bmp)|message\/rfc822|model\/gltf-binary|x-shader\/x-fragment|x-shader\/x-vertex|[^;\s]+?\+(?:json|text|xml|yaml))(?:[;\s]|$)/i;
var ENCODINGS = {
	br: ".br",
	zstd: ".zst",
	gzip: ".gz"
};
var ENCODINGS_ORDERED_KEYS = Object.keys(ENCODINGS);
var getStats = (path) => {
	let stats;
	try {
		stats = statSync(path);
	} catch {}
	return stats;
};
var BYTE_RANGE_PATTERN = /^(?:bytes=)?(?!-$)(\d*)-(\d*)$/;
var parseByteRange = (range) => {
	const match = range.match(BYTE_RANGE_PATTERN);
	if (!match) return;
	const [, start, end] = match;
	if (start === "") return {
		type: "suffix",
		length: Number(end)
	};
	if (end === "") return {
		type: "open-ended",
		start: Number(start)
	};
	return {
		type: "bounded",
		start: Number(start),
		end: Number(end)
	};
};
var resolveByteRange = (spec, size) => {
	if (size === 0) return;
	if (spec.type === "suffix") {
		if (spec.length === 0) return;
		return {
			start: Math.max(size - spec.length, 0),
			end: size - 1
		};
	}
	const end = spec.type === "bounded" ? Math.min(spec.end, size - 1) : size - 1;
	if (spec.start >= size || spec.start > end) return;
	return {
		start: spec.start,
		end
	};
};
var tryDecode = (str, decoder) => {
	try {
		return decoder(str);
	} catch {
		return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match) => {
			try {
				return decoder(match);
			} catch {
				return match;
			}
		});
	}
};
var tryDecodeURI = (str) => tryDecode(str, decodeURI);
var serveStatic = (options = { root: "" }) => {
	const root = options.root || "";
	const optionPath = options.path;
	if (root !== "" && !existsSync(root)) console.error(`serveStatic: root path '${root}' is not found, are you sure it's correct?`);
	return async (c, next) => {
		if (c.finalized) return next();
		let filename;
		if (optionPath) filename = optionPath;
		else try {
			filename = tryDecodeURI(c.req.path);
			if (/(?:^|[\/\\])\.{1,2}(?:$|[\/\\])|[\/\\]{2,}|\\/.test(filename)) throw new Error();
		} catch {
			await options.onNotFound?.(c.req.path, c);
			return next();
		}
		let path = join(root, !optionPath && options.rewriteRequestPath ? options.rewriteRequestPath(filename, c) : filename);
		let stats = getStats(path);
		if (stats && stats.isDirectory()) {
			const indexFile = options.index ?? "index.html";
			path = join(path, indexFile);
			stats = getStats(path);
		}
		if (!stats) {
			await options.onNotFound?.(path, c);
			return next();
		}
		const mimeType = getMimeType(path);
		c.header("Content-Type", mimeType || "application/octet-stream");
		if (options.precompressed && (!mimeType || mimeType === "application/octet-stream" || COMPRESSIBLE_CONTENT_TYPE_REGEX.test(mimeType))) {
			const acceptEncodingSet = new Set(c.req.header("Accept-Encoding")?.split(",").map((encoding) => encoding.trim()));
			for (const encoding of ENCODINGS_ORDERED_KEYS) {
				if (!acceptEncodingSet.has(encoding)) continue;
				const precompressedStats = getStats(path + ENCODINGS[encoding]);
				if (precompressedStats) {
					c.header("Content-Encoding", encoding);
					c.header("Vary", "Accept-Encoding", { append: true });
					stats = precompressedStats;
					path = path + ENCODINGS[encoding];
					break;
				}
			}
		}
		let result;
		const size = stats.size;
		const range = c.req.header("range") || "";
		c.header("Last-Modified", stats.mtime.toUTCString());
		if (c.req.method == "HEAD" || c.req.method == "OPTIONS") {
			c.header("Content-Length", size.toString());
			c.status(200);
			result = c.body(null);
		} else if (!range) {
			c.header("Content-Length", size.toString());
			result = c.body(createStreamBody(createReadStream(path)), 200);
		} else {
			c.header("Accept-Ranges", "bytes");
			const resolvedRange = resolveByteRange(parseByteRange(range) ?? {
				type: "open-ended",
				start: 0
			}, size);
			if (!resolvedRange) {
				c.header("Content-Range", `bytes */${size}`);
				result = c.body(null, 416);
			} else {
				const { start, end } = resolvedRange;
				const chunkSize = end - start + 1;
				const stream = createReadStream(path, {
					start,
					end
				});
				c.header("Content-Length", chunkSize.toString());
				c.header("Content-Range", `bytes ${start}-${end}/${size}`);
				result = c.body(createStreamBody(stream), 206);
			}
		}
		await options.onFound?.(path, c);
		return result;
	};
};
//#endregion
//#region node_modules/hono/dist/helper/websocket/index.js
var defineWebSocketHelper = (handler) => {
	return ((...args) => {
		if (typeof args[0] === "function") {
			const [createEvents, options] = args;
			return async function upgradeWebSocket(c, next) {
				const result = await handler(c, await createEvents(c), options);
				if (result) return result;
				await next();
			};
		} else {
			const [c, events, options] = args;
			return (async () => {
				const upgraded = await handler(c, events, options);
				if (!upgraded) throw new Error("Failed to upgrade WebSocket");
				return upgraded;
			})();
		}
	});
};
//#endregion
//#region node_modules/@hono/node-server/dist/index.mjs
var RequestError = class extends Error {
	constructor(message, options) {
		super(message, options);
		this.name = "RequestError";
	}
};
var nonJoinedHeaders = /* @__PURE__ */ new Set([
	"age",
	"authorization",
	"content-length",
	"content-type",
	"etag",
	"expires",
	"from",
	"host",
	"if-modified-since",
	"if-unmodified-since",
	"last-modified",
	"location",
	"max-forwards",
	"proxy-authorization",
	"referer",
	"retry-after",
	"server",
	"user-agent"
]);
var validHeaderName = /^[!#$%&'*+\-.^_`|~\dA-Za-z]+$/;
var isHttpWhitespace = (code) => code === 9 || code === 10 || code === 13 || code === 32;
var normalizeHeaderValue = (value) => {
	if (!isHttpWhitespace(value.charCodeAt(0)) && !isHttpWhitespace(value.charCodeAt(value.length - 1))) return value;
	let start = 0;
	let end = value.length;
	while (start < end && isHttpWhitespace(value.charCodeAt(start))) start++;
	while (end > start && isHttpWhitespace(value.charCodeAt(end - 1))) end--;
	return value.slice(start, end);
};
var forbiddenHeaderValue = /[\0\r\n]/;
var GlobalHeaders = globalThis.Headers;
var materializeHeaders = (rawHeaders, HeadersCtor = GlobalHeaders) => {
	const headers = new HeadersCtor();
	for (let i = 0; i < rawHeaders.length; i += 2) {
		const name = rawHeaders[i];
		if (!name.startsWith(":")) headers.append(name, rawHeaders[i + 1]);
	}
	return headers;
};
var RequestHeaders = class {
	#incoming;
	#rawHeaders;
	#headers;
	#invalidValue;
	constructor(incoming) {
		this.#incoming = incoming;
		if (incoming instanceof Http2ServerRequest) this.#rawHeaders = incoming.rawHeaders.slice();
	}
	get #lazyRawHeaders() {
		return this.#rawHeaders ??= this.#incoming.rawHeaders.slice();
	}
	get #native() {
		if (!this.#headers) {
			this.#headers = materializeHeaders(this.#lazyRawHeaders);
			this.#rawHeaders = void 0;
		}
		return this.#headers;
	}
	#normalizedName(name) {
		if (typeof name !== "string") return;
		if (!validHeaderName.test(name)) throw new TypeError(`Invalid header name: ${name}`);
		return name.toLowerCase();
	}
	#lookupHttp1(lowerName) {
		const headers = this.#incoming instanceof Http2ServerRequest ? void 0 : this.#incoming.headers;
		if (!headers || nonJoinedHeaders.has(lowerName) || lowerName === "set-cookie" || lowerName === "__proto__") return;
		if (!Object.hasOwn(headers, lowerName)) return null;
		const rawValue = headers[lowerName];
		if (typeof rawValue === "string") {
			const value = normalizeHeaderValue(rawValue);
			return forbiddenHeaderValue.test(value) ? void 0 : value;
		}
	}
	#lookup(rawHeaders, lowerName) {
		const separator = lowerName === "cookie" ? "; " : ", ";
		let value = null;
		for (let i = 0; i < rawHeaders.length; i += 2) {
			const rawName = rawHeaders[i];
			if (rawName.length === lowerName.length && rawName.toLowerCase() === lowerName) {
				const rawValue = normalizeHeaderValue(rawHeaders[i + 1]);
				if (forbiddenHeaderValue.test(rawValue)) {
					this.#invalidValue = true;
					return;
				}
				value = value === null ? rawValue : value + separator + rawValue;
			}
		}
		return value;
	}
	append(name, value) {
		this.#native.append(name, value);
	}
	delete(name) {
		this.#native.delete(name);
	}
	get(name) {
		const lowerName = this.#normalizedName(name);
		if (lowerName && !this.#headers && !this.#invalidValue) {
			const http1Value = this.#lookupHttp1(lowerName);
			if (http1Value !== void 0) return http1Value;
			const value = this.#lookup(this.#lazyRawHeaders, lowerName);
			if (value !== void 0) return value;
		}
		return this.#native.get(name);
	}
	has(name) {
		const lowerName = this.#normalizedName(name);
		if (lowerName && !this.#headers && !this.#invalidValue) {
			const http1Value = this.#lookupHttp1(lowerName);
			if (http1Value !== void 0) return http1Value !== null;
			const value = this.#lookup(this.#lazyRawHeaders, lowerName);
			if (value !== void 0) return value !== null;
		}
		return this.#native.has(name);
	}
	set(name, value) {
		this.#native.set(name, value);
	}
	getSetCookie() {
		return this.#native.getSetCookie();
	}
	keys() {
		return this.#native.keys();
	}
	values() {
		return this.#native.values();
	}
	entries() {
		return this.#native.entries();
	}
	forEach(callback, thisArg) {
		this.#native.forEach((value, key) => {
			callback.call(thisArg, value, key, this);
		});
	}
	[Symbol.iterator]() {
		return this.entries();
	}
};
Object.defineProperty(RequestHeaders.prototype, Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
	return `Headers (lightweight) ${inspectFn(Object.fromEntries(this), {
		...options,
		depth: depth == null ? null : depth - 1
	})}`;
} });
Object.setPrototypeOf(RequestHeaders.prototype, GlobalHeaders.prototype);
var newHeadersFromIncoming = (incoming) => globalThis.Headers === GlobalHeaders ? new RequestHeaders(incoming) : materializeHeaders(incoming.rawHeaders, globalThis.Headers);
var reValidRequestUrl = /^\/[!#$&-;=?-\[\]_a-z~]*$/;
var reDotSegment = /\/\.\.?(?:[/?#]|$)/;
var reValidHost = /^[a-z0-9._-]+(?::(?:[1-5]\d{3,4}|[6-9]\d{3}))?$/;
var buildUrl = (scheme, host, incomingUrl) => {
	const url = `${scheme}://${host}${incomingUrl}`;
	if (!reValidHost.test(host)) {
		const urlObj = new URL(url);
		if (urlObj.hostname.length !== host.length && urlObj.hostname !== (host.includes(":") ? host.replace(/:\d+$/, "") : host).toLowerCase()) throw new RequestError("Invalid host header");
		return urlObj.href;
	} else if (incomingUrl.length === 0) return url + "/";
	else {
		if (incomingUrl.charCodeAt(0) !== 47) throw new RequestError("Invalid URL");
		if (!reValidRequestUrl.test(incomingUrl) || reDotSegment.test(incomingUrl)) return new URL(url).href;
		return url;
	}
};
var toRequestError = (e) => {
	if (e instanceof RequestError) return e;
	return new RequestError(e.message, { cause: e });
};
var GlobalRequest = global.Request;
var Request$1 = class extends GlobalRequest {
	constructor(input, options) {
		if (typeof input === "object" && getRequestCache in input) {
			const hasReplacementBody = options !== void 0 && "body" in options && options.body != null;
			if (input[bodyConsumedDirectlyKey] && !hasReplacementBody) throw new TypeError("Cannot construct a Request with a Request object that has already been used.");
			input = input[getRequestCache]();
		}
		if (typeof (options?.body)?.getReader !== "undefined") options.duplex ??= "half";
		super(input, options);
	}
};
var wrapBodyStream = Symbol("wrapBodyStream");
var byteExactEncodings = /* @__PURE__ */ new Set([
	"latin1",
	"binary",
	"hex",
	"base64",
	"base64url"
]);
var isByteExactEncoding = (encoding) => encoding === null || byteExactEncodings.has(encoding);
var bodyBufferedBeforeDisconnectKey = Symbol("bodyBufferedBeforeDisconnect");
var bodyBufferedLengthBeforeDisconnectKey = Symbol("bodyBufferedLengthBeforeDisconnect");
var toBufferChunk = (chunk, encoding) => Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding ?? "utf8");
var isRecoverableDisconnectedIncoming = (incoming) => !(incoming instanceof Http2ServerRequest) && !!incoming.complete && !!incoming.readableAborted && typeof incoming.read === "function" && isByteExactEncoding(incoming.readableEncoding);
var recordBodyBufferedBeforeDisconnect = (incoming) => {
	if (incoming.readableDidRead || !isRecoverableDisconnectedIncoming(incoming)) return;
	const incomingWithRecovery = incoming;
	incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] ??= incoming.readableLength;
};
var readBodyBufferedBeforeDisconnect = (incoming, chunks) => {
	if (incoming.readableDidRead && !chunks || !isRecoverableDisconnectedIncoming(incoming)) return;
	const incomingWithRecovery = incoming;
	if (incomingWithRecovery[bodyBufferedBeforeDisconnectKey] !== void 0) return incomingWithRecovery[bodyBufferedBeforeDisconnectKey];
	let result;
	const errored = incoming.errored;
	if (errored && errored.code !== "ECONNRESET") result = errored;
	else if (incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] !== void 0 && incoming.readableLength !== incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey]) result = newBodyUnusableError();
	else {
		const bodyChunks = chunks ?? [];
		const chunk = incoming.read();
		if (chunk !== null) bodyChunks.push(toBufferChunk(chunk, incoming.readableEncoding));
		const buffer = bodyChunks.length === 1 ? bodyChunks[0] : Buffer.concat(bodyChunks);
		result = buffer;
		const contentLength = incoming.headers["content-length"];
		if (typeof contentLength === "string" && /^\d+$/.test(contentLength)) {
			const expectedLength = Number(contentLength);
			if (Number.isSafeInteger(expectedLength) && buffer.length !== expectedLength) result = newBodyUnusableError();
		}
	}
	incomingWithRecovery[bodyBufferedBeforeDisconnectKey] = result;
	return result;
};
var enqueueBufferedBody = (controller, buffered) => {
	if (buffered instanceof Error) {
		controller.error(buffered);
		return;
	}
	if (buffered.length > 0) controller.enqueue(buffered);
	controller.close();
};
var newRequestFromIncoming = (method, url, headers, incoming, abortController) => {
	const init = {
		method,
		headers,
		signal: abortController.signal
	};
	if (method === "TRACE") {
		init.method = "GET";
		const req = new Request$1(url, init);
		Object.defineProperty(req, "method", { get() {
			return "TRACE";
		} });
		return req;
	}
	if (!(method === "GET" || method === "HEAD")) if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) init.body = new ReadableStream({ start(controller) {
		controller.enqueue(incoming.rawBody);
		controller.close();
	} });
	else if (incoming[wrapBodyStream]) {
		let reader;
		init.body = new ReadableStream({ async pull(controller) {
			try {
				if (!reader) {
					const buffered = readBodyBufferedBeforeDisconnect(incoming);
					if (buffered !== void 0) {
						enqueueBufferedBody(controller, buffered);
						return;
					}
				}
				reader ||= Readable.toWeb(incoming).getReader();
				const { done, value } = await reader.read();
				if (done) controller.close();
				else controller.enqueue(value);
			} catch (error) {
				controller.error(error);
			}
		} });
	} else {
		const buffered = readBodyBufferedBeforeDisconnect(incoming);
		if (buffered !== void 0) init.body = new ReadableStream({ start(controller) {
			enqueueBufferedBody(controller, buffered);
		} });
		else init.body = Readable.toWeb(incoming);
	}
	return new Request$1(url, init);
};
var getRequestCache = Symbol("getRequestCache");
var requestCache = Symbol("requestCache");
var incomingKey = Symbol("incomingKey");
var urlKey = Symbol("urlKey");
var methodKey = Symbol("methodKey");
var headersKey = Symbol("headersKey");
var abortControllerKey = Symbol("abortControllerKey");
var getAbortController = Symbol("getAbortController");
var abortRequest = Symbol("abortRequest");
var bodyBufferKey = Symbol("bodyBuffer");
var bodyReadPromiseKey = Symbol("bodyReadPromise");
var bodyConsumedDirectlyKey = Symbol("bodyConsumedDirectly");
var bodyLockReaderKey = Symbol("bodyLockReader");
var abortReasonKey = Symbol("abortReason");
var newBodyUnusableError = () => {
	return /* @__PURE__ */ new TypeError("Body is unusable");
};
var rejectBodyUnusable = () => {
	return Promise.reject(newBodyUnusableError());
};
var textDecoder = new TextDecoder();
var consumeBodyDirectOnce = (request) => {
	if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
	request[bodyConsumedDirectlyKey] = true;
};
var toArrayBuffer = (buf) => {
	return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
};
var contentType = (request) => {
	return (request[headersKey] ||= newHeadersFromIncoming(request[incomingKey])).get("content-type") || "";
};
var methodTokenRegExp = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
var normalizeIncomingMethod = (method) => {
	if (typeof method !== "string" || method.length === 0) return "GET";
	switch (method) {
		case "DELETE":
		case "GET":
		case "HEAD":
		case "OPTIONS":
		case "PATCH":
		case "POST":
		case "PUT":
		case "QUERY": return method;
	}
	const upper = method.toUpperCase();
	switch (upper) {
		case "DELETE":
		case "GET":
		case "HEAD":
		case "OPTIONS":
		case "POST":
		case "PUT": return upper;
		default: return method;
	}
};
var validateDirectReadMethod = (method) => {
	if (!methodTokenRegExp.test(method)) return /* @__PURE__ */ new TypeError(`'${method}' is not a valid HTTP method.`);
	const normalized = method.toUpperCase();
	if (normalized === "CONNECT" || normalized === "TRACK" || normalized === "TRACE" && method !== "TRACE") return /* @__PURE__ */ new TypeError(`'${method}' HTTP method is unsupported.`);
};
var readBodyWithFastPath = (request, method, fromBuffer) => {
	if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
	const methodName = request.method;
	if (methodName === "GET" || methodName === "HEAD") return request[getRequestCache]()[method]();
	const methodValidationError = validateDirectReadMethod(methodName);
	if (methodValidationError) return Promise.reject(methodValidationError);
	if (request[requestCache]) {
		if (methodName !== "TRACE") return request[requestCache][method]();
	}
	const alreadyUsedError = consumeBodyDirectOnce(request);
	if (alreadyUsedError) return alreadyUsedError;
	const raw = readRawBodyIfAvailable(request);
	if (raw) {
		const result = Promise.resolve(fromBuffer(raw, request));
		request[bodyBufferKey] = void 0;
		return result;
	}
	return readBodyDirect(request).then((buf) => {
		const result = fromBuffer(buf, request);
		request[bodyBufferKey] = void 0;
		return result;
	});
};
var readRawBodyIfAvailable = (request) => {
	const incoming = request[incomingKey];
	if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) return incoming.rawBody;
};
var normalizeAbortError = (request, incoming) => {
	if (incoming.errored) return incoming.errored;
	const reason = request[abortReasonKey];
	if (reason !== void 0) return reason instanceof Error ? reason : new Error(String(reason));
	return /* @__PURE__ */ new Error("Client connection prematurely closed.");
};
var readBodyDirect = (request) => {
	if (request[bodyBufferKey]) return Promise.resolve(request[bodyBufferKey]);
	if (request[bodyReadPromiseKey]) return request[bodyReadPromiseKey];
	const incoming = request[incomingKey];
	if (incoming.readableDidRead) return rejectBodyUnusable();
	const buffered = readBodyBufferedBeforeDisconnect(incoming);
	if (buffered !== void 0) {
		if (buffered instanceof Error) return Promise.reject(buffered);
		request[bodyBufferKey] = buffered;
		return Promise.resolve(buffered);
	}
	const promise = new Promise((resolve, reject) => {
		const chunks = [];
		let settled = false;
		const finish = (callback) => {
			if (settled) return;
			settled = true;
			cleanup();
			callback();
		};
		const recoverCompleteBodyAfterDisconnect = (error) => {
			const streamError = incoming.errored ?? error;
			if (!isRecoverableDisconnectedIncoming(incoming) || streamError && streamError.code !== "ECONNRESET") return false;
			finish(() => {
				const recovered = readBodyBufferedBeforeDisconnect(incoming, chunks);
				if (recovered instanceof Error) reject(recovered);
				else if (recovered === void 0) reject(error ?? normalizeAbortError(request, incoming));
				else {
					request[bodyBufferKey] = recovered;
					resolve(recovered);
				}
			});
			return true;
		};
		const onData = (chunk) => {
			chunks.push(toBufferChunk(chunk, incoming.readableEncoding));
		};
		const onEnd = () => {
			finish(() => {
				const buffer = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
				request[bodyBufferKey] = buffer;
				resolve(buffer);
			});
		};
		const onError = (error) => {
			if (recoverCompleteBodyAfterDisconnect(error)) return;
			finish(() => {
				reject(error);
			});
		};
		const onClose = () => {
			if (incoming.readableEnded) {
				onEnd();
				return;
			}
			if (recoverCompleteBodyAfterDisconnect()) return;
			finish(() => {
				reject(normalizeAbortError(request, incoming));
			});
		};
		const cleanup = () => {
			incoming.off("data", onData);
			incoming.off("end", onEnd);
			incoming.off("error", onError);
			incoming.off("close", onClose);
			request[bodyReadPromiseKey] = void 0;
		};
		incoming.on("data", onData);
		incoming.on("end", onEnd);
		incoming.on("error", onError);
		incoming.on("close", onClose);
		queueMicrotask(() => {
			if (settled) return;
			if (incoming.readableEnded) onEnd();
			else if (incoming.errored) onError(incoming.errored);
			else if (incoming.destroyed) onClose();
		});
	});
	request[bodyReadPromiseKey] = promise;
	return promise;
};
var requestPrototype = {
	get method() {
		return this[methodKey];
	},
	get url() {
		return this[urlKey];
	},
	get headers() {
		return this[headersKey] ||= newHeadersFromIncoming(this[incomingKey]);
	},
	[abortRequest](reason) {
		if (this[abortReasonKey] === void 0) this[abortReasonKey] = reason;
		const abortController = this[abortControllerKey];
		if (abortController && !abortController.signal.aborted) abortController.abort(reason);
	},
	[getAbortController]() {
		this[abortControllerKey] ||= new AbortController();
		if (this[abortReasonKey] !== void 0 && !this[abortControllerKey].signal.aborted) this[abortControllerKey].abort(this[abortReasonKey]);
		return this[abortControllerKey];
	},
	[getRequestCache]() {
		const abortController = this[getAbortController]();
		if (this[requestCache]) return this[requestCache];
		const method = this.method;
		if (this[bodyConsumedDirectlyKey] && !(method === "GET" || method === "HEAD")) {
			this[bodyBufferKey] = void 0;
			const init = {
				method: method === "TRACE" ? "GET" : method,
				headers: this.headers,
				signal: abortController.signal
			};
			if (method !== "TRACE") {
				init.body = new ReadableStream({ start(c) {
					c.close();
				} });
				init.duplex = "half";
			}
			const req = new Request$1(this[urlKey], init);
			if (method === "TRACE") Object.defineProperty(req, "method", { get() {
				return "TRACE";
			} });
			return this[requestCache] = req;
		}
		return this[requestCache] = newRequestFromIncoming(this.method, this[urlKey], this.headers, this[incomingKey], abortController);
	},
	get body() {
		if (!this[bodyConsumedDirectlyKey]) return this[getRequestCache]().body;
		const request = this[getRequestCache]();
		if (!this[bodyLockReaderKey] && request.body) this[bodyLockReaderKey] = request.body.getReader();
		return request.body;
	},
	get bodyUsed() {
		if (this[bodyConsumedDirectlyKey]) return true;
		if (this[requestCache]) return this[requestCache].bodyUsed;
		return false;
	}
};
Object.defineProperty(requestPrototype, "signal", { get() {
	return this[getAbortController]().signal;
} });
[
	"cache",
	"credentials",
	"destination",
	"integrity",
	"mode",
	"redirect",
	"referrer",
	"referrerPolicy",
	"keepalive"
].forEach((k) => {
	Object.defineProperty(requestPrototype, k, { get() {
		return this[getRequestCache]()[k];
	} });
});
["clone", "formData"].forEach((k) => {
	Object.defineProperty(requestPrototype, k, { value: function() {
		if (this[bodyConsumedDirectlyKey]) {
			if (k === "clone") throw newBodyUnusableError();
			return rejectBodyUnusable();
		}
		return this[getRequestCache]()[k]();
	} });
});
Object.defineProperty(requestPrototype, "text", { value: function() {
	return readBodyWithFastPath(this, "text", (buf) => textDecoder.decode(buf));
} });
Object.defineProperty(requestPrototype, "arrayBuffer", { value: function() {
	return readBodyWithFastPath(this, "arrayBuffer", (buf) => toArrayBuffer(buf));
} });
Object.defineProperty(requestPrototype, "blob", { value: function() {
	return readBodyWithFastPath(this, "blob", (buf, request) => {
		const type = contentType(request);
		return new Response(buf, type ? { headers: { "content-type": type } } : void 0).blob();
	});
} });
Object.defineProperty(requestPrototype, "json", { value: function() {
	if (this[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
	return this.text().then(JSON.parse);
} });
Object.defineProperty(requestPrototype, Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
	return `Request (lightweight) ${inspectFn({
		method: this.method,
		url: this.url,
		headers: this.headers,
		nativeRequest: this[requestCache]
	}, {
		...options,
		depth: depth == null ? null : depth - 1
	})}`;
} });
Object.setPrototypeOf(requestPrototype, Request$1.prototype);
var newRequest = (incoming, defaultHostname) => {
	const req = Object.create(requestPrototype);
	req[incomingKey] = incoming;
	req[methodKey] = normalizeIncomingMethod(incoming.method);
	const incomingUrl = incoming.url || "";
	if (incomingUrl[0] !== "/" && (incomingUrl.startsWith("http://") || incomingUrl.startsWith("https://"))) {
		if (incoming instanceof Http2ServerRequest) throw new RequestError("Absolute URL for :path is not allowed in HTTP/2");
		try {
			req[urlKey] = new URL(incomingUrl).href;
		} catch (e) {
			throw new RequestError("Invalid absolute URL", { cause: e });
		}
		return req;
	}
	const host = (incoming instanceof Http2ServerRequest ? incoming.authority : incoming.headers.host) || defaultHostname;
	if (!host) throw new RequestError("Missing host header");
	let scheme;
	if (incoming instanceof Http2ServerRequest) {
		scheme = incoming.scheme;
		if (!(scheme === "http" || scheme === "https")) throw new RequestError("Unsupported scheme");
	} else scheme = incoming.socket && incoming.socket.encrypted ? "https" : "http";
	try {
		req[urlKey] = buildUrl(scheme, host, incomingUrl);
	} catch (e) {
		if (e instanceof RequestError) throw e;
		else throw new RequestError("Invalid URL", { cause: e });
	}
	return req;
};
var defaultContentType = "text/plain; charset=UTF-8";
var responseCache = Symbol("responseCache");
var getResponseCache = Symbol("getResponseCache");
var cacheKey = Symbol("cache");
var GlobalResponse = global.Response;
var Response$1 = class Response$1 {
	#body;
	#init;
	[getResponseCache]() {
		const cache = this[cacheKey];
		const liveHeaders = cache && cache[2] instanceof Headers ? cache[2] : void 0;
		delete this[cacheKey];
		return this[responseCache] ||= new GlobalResponse(this.#body, liveHeaders ? {
			status: this.#init?.status,
			statusText: this.#init?.statusText,
			headers: liveHeaders
		} : this.#init);
	}
	constructor(body, init) {
		let headers;
		this.#body = body;
		if (init instanceof GlobalResponse) {
			const cachedGlobalResponse = init[responseCache];
			if (cachedGlobalResponse) {
				this.#init = cachedGlobalResponse;
				this[getResponseCache]();
				return;
			}
			this.#init = init instanceof Response$1 ? init.#init : init;
			headers = new Headers(init.headers);
		} else this.#init = init;
		if (body == null || typeof body === "string" || typeof body?.getReader !== "undefined" || body instanceof Blob || body instanceof Uint8Array) this[cacheKey] = [
			init?.status || 200,
			body ?? null,
			headers || init?.headers
		];
	}
	get headers() {
		const cache = this[cacheKey];
		if (cache) {
			if (!(cache[2] instanceof Headers)) cache[2] = new Headers(cache[2] || (cache[1] === null ? void 0 : { "content-type": defaultContentType }));
			return cache[2];
		}
		return this[getResponseCache]().headers;
	}
	get status() {
		return this[cacheKey]?.[0] ?? this[getResponseCache]().status;
	}
	get ok() {
		const status = this.status;
		return status >= 200 && status < 300;
	}
};
[
	"body",
	"bodyUsed",
	"redirected",
	"statusText",
	"trailers",
	"type",
	"url"
].forEach((k) => {
	Object.defineProperty(Response$1.prototype, k, { get() {
		return this[getResponseCache]()[k];
	} });
});
[
	"arrayBuffer",
	"blob",
	"clone",
	"formData",
	"json",
	"text"
].forEach((k) => {
	Object.defineProperty(Response$1.prototype, k, { value: function() {
		return this[getResponseCache]()[k]();
	} });
});
Object.defineProperty(Response$1.prototype, Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
	return `Response (lightweight) ${inspectFn({
		status: this.status,
		headers: this.headers,
		ok: this.ok,
		nativeResponse: this[responseCache]
	}, {
		...options,
		depth: depth == null ? null : depth - 1
	})}`;
} });
Object.setPrototypeOf(Response$1, GlobalResponse);
Object.setPrototypeOf(Response$1.prototype, GlobalResponse.prototype);
var validRedirectUrl = /^https?:\/\/[!#-;=?-[\]_a-z~A-Z]+$/;
var parseRedirectUrl = (url) => {
	if (url instanceof URL) return url.href;
	if (validRedirectUrl.test(url)) return url;
	return new URL(url).href;
};
var validRedirectStatuses = /* @__PURE__ */ new Set([
	301,
	302,
	303,
	307,
	308
]);
Object.defineProperty(Response$1, "redirect", {
	value: function redirect(url, status = 302) {
		if (!validRedirectStatuses.has(status)) throw new RangeError("Invalid status code");
		return new Response$1(null, {
			status,
			headers: { location: parseRedirectUrl(url) }
		});
	},
	writable: true,
	configurable: true
});
Object.defineProperty(Response$1, "json", {
	value: function json(data, init) {
		const body = JSON.stringify(data);
		if (body === void 0) throw new TypeError("The data is not JSON serializable");
		const initHeaders = init?.headers;
		let headers;
		if (initHeaders) {
			headers = new Headers(initHeaders);
			if (!headers.has("content-type")) headers.set("content-type", "application/json");
		} else headers = { "content-type": "application/json" };
		return new Response$1(body, {
			status: init?.status ?? 200,
			statusText: init?.statusText,
			headers
		});
	},
	writable: true,
	configurable: true
});
async function readWithoutBlocking(readPromise) {
	return Promise.race([readPromise, Promise.resolve().then(() => Promise.resolve(void 0))]);
}
function writeFromReadableStreamDefaultReader(reader, writable, currentReadPromise) {
	const cancel = (error) => {
		reader.cancel(error).catch(() => {});
	};
	writable.on("close", cancel);
	writable.on("error", cancel);
	(currentReadPromise ?? reader.read()).then(flow, handleStreamError);
	return reader.closed.finally(() => {
		writable.off("close", cancel);
		writable.off("error", cancel);
	});
	function handleStreamError(error) {
		if (error) writable.destroy(error);
	}
	function onDrain() {
		reader.read().then(flow, handleStreamError);
	}
	function flow({ done, value }) {
		try {
			if (done) writable.end();
			else if (!writable.write(value)) writable.once("drain", onDrain);
			else return reader.read().then(flow, handleStreamError);
		} catch (e) {
			handleStreamError(e);
		}
	}
}
function writeFromReadableStream(stream, writable) {
	if (stream.locked) throw new TypeError("ReadableStream is locked.");
	else if (writable.destroyed) return;
	return writeFromReadableStreamDefaultReader(stream.getReader(), writable);
}
var buildOutgoingHttpHeaders = (headers, defaultContentType) => {
	const res = {};
	if (!(headers instanceof Headers)) headers = new Headers(headers ?? void 0);
	if (headers.has("set-cookie")) {
		const cookies = [];
		for (const [k, v] of headers) if (k === "set-cookie") cookies.push(v);
		else res[k] = v;
		if (cookies.length > 0) res["set-cookie"] = cookies;
	} else for (const [k, v] of headers) res[k] = v;
	if (defaultContentType) res["content-type"] ??= defaultContentType;
	return res;
};
var outgoingEnded = Symbol("outgoingEnded");
var incomingDraining = Symbol("incomingDraining");
var DRAIN_TIMEOUT_MS = 500;
var MAX_DRAIN_BYTES = 67108864;
var drainIncoming = (incoming) => {
	const incomingWithDrainState = incoming;
	if (incoming.destroyed || incomingWithDrainState[incomingDraining]) return;
	incomingWithDrainState[incomingDraining] = true;
	if (incoming instanceof Http2ServerRequest) {
		try {
			incoming.stream?.close?.(constants$1.NGHTTP2_NO_ERROR);
		} catch {}
		return;
	}
	let bytesRead = 0;
	const cleanup = () => {
		clearTimeout(timer);
		incoming.off("data", onData);
		incoming.off("end", cleanup);
		incoming.off("error", cleanup);
	};
	const forceClose = () => {
		cleanup();
		const socket = incoming.socket;
		if (socket && !socket.destroyed) {
			if (typeof socket.destroySoon === "function") socket.destroySoon();
			else if (typeof socket.destroy === "function") socket.destroy();
		}
	};
	const timer = setTimeout(forceClose, DRAIN_TIMEOUT_MS);
	timer.unref?.();
	const onData = (chunk) => {
		bytesRead += chunk.length;
		if (bytesRead > MAX_DRAIN_BYTES) forceClose();
	};
	incoming.on("data", onData);
	incoming.on("end", cleanup);
	incoming.on("error", cleanup);
	incoming.resume();
};
var makeCloseHandler = (req, incoming, outgoing, needsBodyCleanup) => () => {
	if (incoming.errored) {
		recordBodyBufferedBeforeDisconnect(incoming);
		req[abortRequest](incoming.errored.toString());
	} else if (!outgoing.writableFinished) {
		recordBodyBufferedBeforeDisconnect(incoming);
		req[abortRequest]("Client connection prematurely closed.");
	}
	if (needsBodyCleanup && !incoming.readableEnded) setTimeout(() => {
		if (!incoming.readableEnded) setTimeout(() => {
			drainIncoming(incoming);
		});
	});
};
var isImmediateCacheableResponse = (res) => {
	if (!(cacheKey in res)) return false;
	const body = res[cacheKey][1];
	return body === null || typeof body === "string" || body instanceof Uint8Array;
};
var handleRequestError = () => new Response(null, { status: 400 });
var handleFetchError = (e) => new Response(null, { status: e instanceof Error && (e.name === "TimeoutError" || e.constructor.name === "TimeoutError") ? 504 : 500 });
var handleResponseError = (e, outgoing) => {
	const err = e instanceof Error ? e : new Error("unknown error", { cause: e });
	if (err.code === "ERR_STREAM_PREMATURE_CLOSE") console.info("The user aborted a request.");
	else {
		console.error(e);
		if (!outgoing.headersSent) outgoing.writeHead(500, { "Content-Type": "text/plain" });
		outgoing.end(`Error: ${err.message}`);
		outgoing.destroy(err);
	}
};
var flushHeaders = (outgoing) => {
	if ("flushHeaders" in outgoing && outgoing.writable) outgoing.flushHeaders();
};
var responseViaCache = async (res, outgoing) => {
	let [status, body, header] = res[cacheKey];
	if (!header) {
		if (body === null) {
			outgoing.writeHead(status);
			outgoing.end();
		} else if (typeof body === "string") {
			outgoing.writeHead(status, {
				"Content-Type": defaultContentType,
				"Content-Length": Buffer.byteLength(body)
			});
			outgoing.end(body);
		} else if (body instanceof Uint8Array) {
			outgoing.writeHead(status, {
				"Content-Type": defaultContentType,
				"Content-Length": body.byteLength
			});
			outgoing.end(body);
		} else if (body instanceof Blob) {
			outgoing.writeHead(status, {
				"Content-Type": defaultContentType,
				"Content-Length": body.size
			});
			outgoing.end(new Uint8Array(await body.arrayBuffer()));
		} else {
			outgoing.writeHead(status, { "Content-Type": defaultContentType });
			flushHeaders(outgoing);
			await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
		}
		outgoing[outgoingEnded]?.();
		return;
	}
	let hasContentLength = false;
	if (header instanceof Headers) {
		hasContentLength = header.has("content-length");
		header = buildOutgoingHttpHeaders(header, body === null ? void 0 : defaultContentType);
	} else if (Array.isArray(header)) {
		const headerObj = new Headers(header);
		hasContentLength = headerObj.has("content-length");
		header = buildOutgoingHttpHeaders(headerObj, body === null ? void 0 : defaultContentType);
	} else for (const key in header) if (key.length === 14 && key.toLowerCase() === "content-length") {
		hasContentLength = true;
		break;
	}
	if (!hasContentLength) {
		if (typeof body === "string") header["Content-Length"] = Buffer.byteLength(body);
		else if (body instanceof Uint8Array) header["Content-Length"] = body.byteLength;
		else if (body instanceof Blob) header["Content-Length"] = body.size;
	}
	outgoing.writeHead(status, header);
	if (body == null) outgoing.end();
	else if (typeof body === "string" || body instanceof Uint8Array) outgoing.end(body);
	else if (body instanceof Blob) outgoing.end(new Uint8Array(await body.arrayBuffer()));
	else {
		flushHeaders(outgoing);
		await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
	}
	outgoing[outgoingEnded]?.();
};
var isPromise = (res) => typeof res.then === "function";
var responseViaResponseObject = async (res, outgoing, options = {}) => {
	if (isPromise(res)) if (options.errorHandler) try {
		res = await res;
	} catch (err) {
		const errRes = await options.errorHandler(err);
		if (!errRes) return;
		res = errRes;
	}
	else res = await res.catch(handleFetchError);
	if (cacheKey in res) return responseViaCache(res, outgoing);
	const resHeaderRecord = buildOutgoingHttpHeaders(res.headers, res.body === null ? void 0 : defaultContentType);
	if (res.body) {
		const reader = res.body.getReader();
		const values = [];
		let done = false;
		let currentReadPromise = void 0;
		if (resHeaderRecord["transfer-encoding"] !== "chunked") {
			let maxReadCount = 2;
			for (let i = 0; i < maxReadCount; i++) {
				currentReadPromise ||= reader.read();
				const chunk = await readWithoutBlocking(currentReadPromise).catch((e) => {
					console.error(e);
					done = true;
				});
				if (!chunk) {
					if (i === 1) {
						await new Promise((resolve) => setTimeout(resolve));
						maxReadCount = 3;
						continue;
					}
					break;
				}
				currentReadPromise = void 0;
				if (chunk.value) values.push(chunk.value);
				if (chunk.done) {
					done = true;
					break;
				}
			}
			if (done && !("content-length" in resHeaderRecord)) resHeaderRecord["content-length"] = values.reduce((acc, value) => acc + value.length, 0);
		}
		outgoing.writeHead(res.status, resHeaderRecord);
		values.forEach((value) => {
			outgoing.write(value);
		});
		if (done) outgoing.end();
		else {
			if (values.length === 0) flushHeaders(outgoing);
			await writeFromReadableStreamDefaultReader(reader, outgoing, currentReadPromise);
		}
	} else if (resHeaderRecord["x-hono-already-sent"]) {} else {
		outgoing.writeHead(res.status, resHeaderRecord);
		outgoing.end();
	}
	outgoing[outgoingEnded]?.();
};
var getRequestListener = (fetchCallback, options = {}) => {
	const autoCleanupIncoming = options.autoCleanupIncoming ?? true;
	if (options.overrideGlobalObjects !== false && global.Request !== Request$1) {
		Object.defineProperty(global, "Request", { value: Request$1 });
		Object.defineProperty(global, "Response", { value: Response$1 });
	}
	return async (incoming, outgoing) => {
		let res, req;
		let needsBodyCleanup = false;
		let closeHandlerAttached = false;
		const ensureCloseHandler = () => {
			if (!req || closeHandlerAttached) return;
			closeHandlerAttached = true;
			outgoing.on("close", makeCloseHandler(req, incoming, outgoing, needsBodyCleanup));
		};
		try {
			req = newRequest(incoming, options.hostname);
			needsBodyCleanup = autoCleanupIncoming && !(incoming.method === "GET" || incoming.method === "HEAD");
			if (needsBodyCleanup) {
				incoming[wrapBodyStream] = true;
				if (incoming instanceof Http2ServerRequest) outgoing[outgoingEnded] = () => {
					if (!incoming.readableEnded) setTimeout(() => {
						if (!incoming.readableEnded) setTimeout(() => {
							incoming.destroy();
							outgoing.destroy();
						});
					});
				};
			}
			res = fetchCallback(req, {
				incoming,
				outgoing
			});
			if (!isPromise(res) && isImmediateCacheableResponse(res)) {
				if (needsBodyCleanup && !incoming.readableEnded) outgoing.once("finish", () => {
					if (!incoming.readableEnded) drainIncoming(incoming);
				});
				return responseViaCache(res, outgoing);
			}
			ensureCloseHandler();
		} catch (e) {
			if (!res) if (options.errorHandler) {
				ensureCloseHandler();
				res = await options.errorHandler(req ? e : toRequestError(e));
				if (!res) return;
			} else if (!req) res = handleRequestError();
			else res = handleFetchError(e);
			else return handleResponseError(e, outgoing);
		}
		try {
			return await responseViaResponseObject(res, outgoing, options);
		} catch (e) {
			return handleResponseError(e, outgoing);
		}
	};
};
/**
* @link https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent
*/
var CloseEvent = globalThis.CloseEvent ?? class extends Event {
	#eventInitDict;
	constructor(type, eventInitDict = {}) {
		super(type, eventInitDict);
		this.#eventInitDict = eventInitDict;
	}
	get wasClean() {
		return this.#eventInitDict.wasClean ?? false;
	}
	get code() {
		return this.#eventInitDict.code ?? 0;
	}
	get reason() {
		return this.#eventInitDict.reason ?? "";
	}
};
/**
* Node.js has no global `ErrorEvent`, unlike `Event`/`MessageEvent`/`CloseEvent`.
* @link https://developer.mozilla.org/en-US/docs/Web/API/ErrorEvent
*/
var ErrorEvent = globalThis.ErrorEvent ?? class extends Event {
	#eventInitDict;
	constructor(type, eventInitDict = {}) {
		super(type, eventInitDict);
		this.#eventInitDict = eventInitDict;
	}
	get message() {
		return this.#eventInitDict.message ?? "";
	}
	get filename() {
		return this.#eventInitDict.filename ?? "";
	}
	get lineno() {
		return this.#eventInitDict.lineno ?? 0;
	}
	get colno() {
		return this.#eventInitDict.colno ?? 0;
	}
	get error() {
		return this.#eventInitDict.error ?? null;
	}
};
var generateConnectionSymbol = () => Symbol("connection");
var CONNECTION_SYMBOL_KEY = Symbol("CONNECTION_SYMBOL_KEY");
var WAIT_FOR_WEBSOCKET_SYMBOL = Symbol("WAIT_FOR_WEBSOCKET_SYMBOL");
var responseHeadersToSkip = /* @__PURE__ */ new Set([
	"connection",
	"content-length",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade",
	"sec-websocket-accept",
	"sec-websocket-extensions",
	"sec-websocket-protocol"
]);
var appendResponseHeaders = (headers, responseHeaders) => {
	if (!responseHeaders) return;
	responseHeaders.forEach((value, key) => {
		if (responseHeadersToSkip.has(key.toLowerCase())) return;
		headers.push(`${key}: ${value}`);
	});
};
var rejectUpgradeRequest = (socket, status, responseHeaders) => {
	const responseLines = ["Connection: close", "Content-Length: 0"];
	appendResponseHeaders(responseLines, responseHeaders);
	socket.end(`HTTP/1.1 ${status.toString()} ${STATUS_CODES[status] ?? ""}\r\n${responseLines.join("\r\n")}\r\n\r
`);
};
var createUpgradeRequest = (request) => {
	const protocol = request.socket.encrypted ? "https" : "http";
	const url = new URL(request.url ?? "/", `${protocol}://${request.headers.host ?? "localhost"}`);
	const headers = new Headers();
	for (const key in request.headers) {
		const value = request.headers[key];
		if (!value) continue;
		headers.append(key, Array.isArray(value) ? value[0] : value);
	}
	return new Request(url, { headers });
};
var setupWebSocket = (options) => {
	const { server, fetchCallback, wss } = options;
	const waiterMap = /* @__PURE__ */ new Map();
	wss.on("connection", (ws, request) => {
		const waiter = waiterMap.get(request);
		if (waiter) {
			waiter.resolve(ws);
			waiterMap.delete(request);
		}
	});
	const rejectWaiter = (request) => {
		const waiter = waiterMap.get(request);
		if (waiter) {
			waiterMap.delete(request);
			waiter.reject(/* @__PURE__ */ new Error("WebSocket handshake aborted"));
		}
	};
	const waitForWebSocket = (request, connectionSymbol) => {
		return new Promise((resolve, reject) => {
			waiterMap.set(request, {
				resolve,
				reject,
				connectionSymbol
			});
		});
	};
	server.on("upgrade", async (request, socket, head) => {
		if (request.headers.upgrade?.toLowerCase() !== "websocket") return;
		const env = {
			incoming: request,
			outgoing: void 0,
			wss,
			[WAIT_FOR_WEBSOCKET_SYMBOL]: waitForWebSocket
		};
		let status = 400;
		let responseHeaders;
		try {
			const response = await fetchCallback(createUpgradeRequest(request), env);
			if (response instanceof Response) {
				status = response.status;
				responseHeaders = response.headers;
			}
		} catch {
			if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, 500);
			return;
		}
		const waiter = waiterMap.get(request);
		if (!waiter || waiter.connectionSymbol !== env[CONNECTION_SYMBOL_KEY]) {
			rejectWaiter(request);
			if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, status, responseHeaders);
			return;
		}
		const addResponseHeaders = (headers) => {
			appendResponseHeaders(headers, responseHeaders);
		};
		const reclaimWaiterOnClose = () => rejectWaiter(request);
		socket.once("close", reclaimWaiterOnClose);
		wss.on("headers", addResponseHeaders);
		try {
			wss.handleUpgrade(request, socket, head, (ws) => {
				socket.off("close", reclaimWaiterOnClose);
				wss.emit("connection", ws, request);
			});
		} finally {
			wss.off("headers", addResponseHeaders);
		}
	});
	server.on("close", () => {
		wss.close();
	});
};
var upgradeWebSocket = defineWebSocketHelper(async (c, events, options) => {
	if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return;
	const env = c.env;
	const waitForWebSocket = env[WAIT_FOR_WEBSOCKET_SYMBOL];
	if (!waitForWebSocket || !env.incoming) return new Response(null, { status: 500 });
	const connectionSymbol = generateConnectionSymbol();
	env[CONNECTION_SYMBOL_KEY] = connectionSymbol;
	(async () => {
		let ws;
		try {
			ws = await waitForWebSocket(env.incoming, connectionSymbol);
		} catch {
			return;
		}
		const messagesReceivedInStarting = [];
		const bufferMessage = (data, isBinary) => {
			messagesReceivedInStarting.push([data, isBinary]);
		};
		ws.on("message", bufferMessage);
		const ctx = {
			binaryType: "arraybuffer",
			close(code, reason) {
				ws.close(code, reason);
			},
			protocol: ws.protocol,
			raw: ws,
			get readyState() {
				return ws.readyState;
			},
			send(source, opts) {
				ws.send(source, { compress: opts?.compress });
			},
			url: new URL(c.req.url)
		};
		try {
			events?.onOpen?.(new Event("open"), ctx);
		} catch (e) {
			(options?.onError ?? console.error)(e);
		}
		const handleMessage = (data, isBinary) => {
			const datas = Array.isArray(data) ? data : [data];
			for (const data of datas) try {
				events?.onMessage?.(new MessageEvent("message", { data: isBinary ? data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : typeof data === "string" ? data : Buffer.from(data).toString("utf-8") }), ctx);
			} catch (e) {
				(options?.onError ?? console.error)(e);
			}
		};
		ws.off("message", bufferMessage);
		for (const message of messagesReceivedInStarting) handleMessage(...message);
		ws.on("message", (data, isBinary) => {
			handleMessage(data, isBinary);
		});
		ws.on("close", (code, reason) => {
			try {
				events?.onClose?.(new CloseEvent("close", {
					code,
					reason: reason.toString()
				}), ctx);
			} catch (e) {
				(options?.onError ?? console.error)(e);
			}
		});
		ws.on("error", (error) => {
			try {
				events?.onError?.(new ErrorEvent("error", { error }), ctx);
			} catch (e) {
				(options?.onError ?? console.error)(e);
			}
		});
	})();
	return new Response();
});
var createAdaptorServer = (options) => {
	const fetchCallback = options.fetch;
	const requestListener = getRequestListener(fetchCallback, {
		hostname: options.hostname,
		overrideGlobalObjects: options.overrideGlobalObjects,
		autoCleanupIncoming: options.autoCleanupIncoming
	});
	const server = (options.createServer || createServer)(options.serverOptions || {}, requestListener);
	if (options.websocket && options.websocket.server) {
		if (options.websocket.server.options.noServer !== true) throw new Error("WebSocket server must be created with { noServer: true } option");
		setupWebSocket({
			server,
			fetchCallback,
			wss: options.websocket.server
		});
	}
	return server;
};
var serve = (options, listeningListener) => {
	const server = createAdaptorServer(options);
	server.listen(options?.port ?? 3e3, options.hostname, () => {
		const serverInfo = server.address();
		listeningListener && listeningListener(serverInfo);
	});
	return server;
};
//#endregion
//#region src/plugin/internal/service/webui/BE/server.ts
var feDistPath = path$1.resolve(import.meta.dirname, "webui/");
function findMounted(table, path) {
	for (const [prefix, handler] of table) if (path === prefix || path.startsWith(`${prefix}/`)) return handler;
}
var WebuiServer = class extends Service {
	static inject = ["config"];
	server = null;
	app = new Hono();
	currentPort;
	port = void 0;
	mounted = /* @__PURE__ */ new Map();
	publicMounted = /* @__PURE__ */ new Map();
	async [Service.init]() {
		await this.start();
		return noop;
	}
	config;
	constructor(ctx) {
		super(ctx, "webuiServer");
		this.config = ctx.config.get().webui;
		this.initServer();
		this.setupConfigListener();
	}
	setupConfigListener() {
		this.ctx.on("llob/config-updated", (newConfig) => {
			const oldConfig = { ...this.config };
			this.setConfig(newConfig);
			if (behindGateway()) return;
			const forcePort = oldConfig.port === newConfig.webui?.port ? this.currentPort : void 0;
			if (oldConfig.host != newConfig.webui?.host || oldConfig.enable != newConfig.webui?.enable || oldConfig.port != newConfig.webui?.port) {
				this.ctx.logger.info("WebUI 配置已更新:", this.config);
				setTimeout(() => this.restart(forcePort), 1e3);
			}
		});
	}
	/**
	* Serves requests under `prefix` with `handler` until the returned disposer runs, which happens on
	* its own when the calling plugin is disposed. The handler sees the full URL: give a Hono app
	* basePath(prefix) or route(prefix, ...).
	*
	* Routes live under /api behind the WebUI login. `public` ones live outside it, for what the browser
	* requests by itself without the login header (ES module imports); they have to check access themselves.
	*/
	route(prefix, handler, options = {}) {
		const key = prefix.replace(/\/+$/, "");
		if ((key === "/api" || key.startsWith("/api/")) === !!options.public) throw new Error(options.public ? `public route ${key} must not be under /api` : `route ${key} must be under /api`);
		const table = options.public ? this.publicMounted : this.mounted;
		return this.ctx.effect(() => {
			if (table.has(key)) throw new Error(`${key} is already mounted`);
			table.set(key, handler);
			return () => {
				table.delete(key);
			};
		}, `webuiServer.route(${key})`);
	}
	initServer() {
		if (behindGateway()) this.app.use("*", async (c, next) => {
			if (!fromGateway((name) => c.req.header(name))) return c.text("Forbidden", 403);
			await next();
		});
		this.app.use("/api/*", authMiddleware);
		this.app.route("/api", createConfigRoutes(this.ctx));
		this.app.route("/api", createBotsRoutes(this.ctx));
		this.app.route("/api", createFileRoutes());
		this.app.use("/api/*", async (c) => {
			const handler = findMounted(this.mounted, c.req.path);
			if (handler) return handler.fetch(c.req.raw, c.env);
			return c.json({
				success: false,
				message: "接口不存在，或者提供它的插件未启用 / 尚未就绪"
			}, 404);
		});
		this.app.use("*", async (c, next) => {
			const handler = findMounted(this.publicMounted, c.req.path);
			if (handler) return handler.fetch(c.req.raw, c.env);
			await next();
		});
		const readIndexHtml = () => readFile(path$1.join(feDistPath, "index.html"), "utf8");
		this.app.get("/", async (c) => {
			c.header("Cache-Control", "no-store");
			return c.html(await readIndexHtml());
		});
		this.app.get("/index.html", async (c) => {
			c.header("Cache-Control", "no-store");
			return c.html(await readIndexHtml());
		});
		this.app.use("/*", serveStatic({ root: feDistPath }));
	}
	getHostPort() {
		return {
			host: this.config.host,
			port: this.config.port
		};
	}
	async startServer(forcePort) {
		const gateway = behindGateway();
		const { host, port } = gateway ? {
			host: "127.0.0.1",
			port: 0
		} : this.getHostPort();
		const targetPort = gateway ? 0 : forcePort !== void 0 ? forcePort : await getAvailablePort(port);
		return new Promise((resolve, reject) => {
			this.server = serve({
				fetch: this.app.fetch,
				port: targetPort,
				hostname: host
			}, (info) => {
				this.currentPort = info.port;
				if (gateway) {
					process.send?.({
						type: "webui",
						port: info.port
					});
					this.ctx.logger.info(`实例 WebUI 已就绪（内部端口 127.0.0.1:${info.port}，通过管理器的 WebUI 地址访问）`);
				} else {
					const displayHost = host || "0.0.0.0";
					this.ctx.logger.info(`Webui 服务器已启动 ${displayHost}:${info.port}`);
				}
				resolve(info.port);
			});
			this.server.once("error", reject);
		});
	}
	stop() {
		return new Promise((resolve) => {
			if (this.server) this.server.close((err) => {
				if (err) this.ctx.logger.error(`Webui 停止时出错:`, err);
				else this.ctx.logger.info(`Webui 服务器已停止`);
				this.server = null;
				resolve();
			});
			else {
				this.ctx.logger.info(`Webui 服务器未运行`);
				resolve();
			}
		});
	}
	async restart(forcePort) {
		await this.stop();
		await new Promise((resolve) => setTimeout(resolve, 1e3));
		await this.startWithPort(forcePort);
	}
	setConfig(newConfig) {
		this.config = newConfig.webui;
	}
	async start() {
		if (!this.config?.enable && !behindGateway()) return;
		this.port = await this.startServer();
	}
	async startWithPort(forcePort) {
		if (!this.config?.enable && !behindGateway()) return;
		this.port = await this.startServer(forcePort);
	}
};
//#endregion
//#region src/plugin/internal/service/webui/builtin.ts
var builtin$9 = {
	name: "builtin:webui",
	title: "页面设置",
	plugin: {
		name: "builtin:webui",
		apply(ctx) {
			ctx.plugin(WebuiServer);
			ctx.plugin(PluginRoutes);
		}
	},
	manifest: {
		category: "service",
		icon: "globe",
		service: { implements: ["webuiServer"] },
		description: {
			zh: "这个网页界面本身：插件管理、侧边栏和插槽，别的插件的页面和接口都挂在它上面",
			en: "This web interface itself: plugin management, the sidebar and the slots other plugins hang their pages and API on"
		}
	},
	core: true
};
//#endregion
//#region src/plugin/internal/tool/dashboard/routes.ts
function readCpuTimes() {
	let idle = 0;
	let total = 0;
	for (const c of os.cpus()) {
		idle += c.times.idle;
		total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
	}
	return {
		idle,
		total
	};
}
async function sampleSystemCpuPercent(sampleMs = 150) {
	const a = readCpuTimes();
	await new Promise((r) => setTimeout(r, sampleMs));
	const b = readCpuTimes();
	const totalDelta = b.total - a.total;
	const idleDelta = b.idle - a.idle;
	if (totalDelta <= 0) return 0;
	return Math.min(100, Math.max(0, (1 - idleDelta / totalDelta) * 100));
}
function createDashboardRoutes(ctx) {
	const router = new Hono();
	router.get("/dashboard/stats", async (c) => {
		try {
			const botTotalMem = os.totalmem();
			const cpuCores = os.cpus().length || os.availableParallelism() || 1;
			const memUsage = process.memoryUsage();
			const cpuUsage = process.cpuUsage();
			const uptime = process.uptime();
			const botCpuPercent = uptime > 0 ? (cpuUsage.user + cpuUsage.system) / 1e6 / uptime / cpuCores * 100 : 0;
			const botMemoryPercent = botTotalMem > 0 ? memUsage.rss / botTotalMem * 100 : 0;
			const sysTotalMem = os.totalmem();
			const sysUsedMem = sysTotalMem - os.freemem();
			const sysMemPercent = sysTotalMem > 0 ? sysUsedMem / sysTotalMem * 100 : 0;
			const sysCpuPercent = await sampleSystemCpuPercent();
			return c.json({
				success: true,
				data: {
					version: version$10,
					startupTime: Math.trunc(Date.now() / 1e3 - process.uptime()),
					bot: {
						memory: memUsage.rss,
						totalMemory: botTotalMem,
						memoryPercent: botMemoryPercent,
						cpu: botCpuPercent
					},
					system: {
						memory: sysUsedMem,
						totalMemory: sysTotalMem,
						memoryPercent: sysMemPercent,
						cpu: sysCpuPercent,
						label: `${cpuCores} 核`
					}
				}
			});
		} catch (e) {
			return c.json({
				success: false,
				message: "获取统计数据失败",
				error: e
			}, 500);
		}
	});
	return router;
}
//#endregion
//#region src/plugin/internal/tool/dashboard/builtin.ts
var builtin$8 = {
	name: "builtin:dashboard",
	title: "状态面板",
	plugin: {
		name: "builtin:dashboard",
		inject: ["webuiServer"],
		apply(ctx) {
			ctx.webuiServer.route("/api/dashboard", new Hono().route("/api", createDashboardRoutes(ctx)));
		}
	},
	manifest: {
		category: "tool",
		icon: "layout-dashboard",
		description: {
			zh: "首页：运行时间、LLBot 和系统的资源占用，别的插件也往这里放卡片",
			en: "The front page: uptime and resource usage of LLBot and the machine, and the cards other plugins put there"
		}
	}
};
//#endregion
//#region src/plugin/internal/tool/logs/routes.ts
function createLogsRoutes(ctx) {
	const router = new Hono();
	router.get("/logs/stream", async (c) => {
		return streamSSE(c, async (stream) => {
			stream.writeSSE({
				data: "{}",
				event: "connected"
			});
			for (const record of getLogCache()) stream.writeSSE({ data: JSON.stringify(record) });
			const dispose = ctx.on("llob/log", (record) => {
				stream.writeSSE({ data: JSON.stringify(record) });
			});
			stream.onAbort(() => {
				dispose();
			});
			return new Promise((resolve) => {
				stream.onAbort(resolve);
			});
		});
	});
	return router;
}
//#endregion
//#region src/plugin/internal/tool/logs/builtin.ts
var builtin$7 = {
	name: "builtin:logs",
	title: "日志",
	plugin: {
		name: "builtin:logs",
		inject: ["webuiServer"],
		apply(ctx) {
			ctx.webuiServer.route("/api/logs", new Hono().route("/api", createLogsRoutes(ctx)));
		}
	},
	manifest: {
		category: "tool",
		icon: "scroll-text",
		description: {
			zh: "在 WebUI 里实时看日志",
			en: "Live logs in the WebUI"
		}
	}
};
//#endregion
//#region src/plugin/internal/adapter/adapterEntry.ts
var adapterEntry_exports = /* @__PURE__ */ __exportAll({ adapterEntry: () => adapterEntry });
/**
* Mounts an adapter with its entry's settings plus the bot settings it reads.
* The adapter's own dependencies are repeated so the entry stays pending until the adapter can start.
*/
function adapterEntry(name, plugin, Config, fromBotSettings = () => ({})) {
	return {
		name,
		inject: ["config", ...plugin.inject],
		Config,
		async apply(ctx, config) {
			await ctx.plugin(plugin, {
				...config,
				enable: true,
				...fromBotSettings(ctx.config.get())
			});
		}
	};
}
//#endregion
//#region src/plugin/internal/adapter/satori/wire.ts
function adapterName(platform) {
	return `luckylillia-${platform}`;
}
var InvalidMessageContent = class extends Error {};
function rewrite(content, from, change, faces) {
	if (!from.some((prefix) => content.includes(`<${prefix}:`) || [
		" ",
		"	",
		"\r",
		"\n"
	].some((space) => content.includes(`${space}${prefix}:`))) && !(faces && content.includes("<face"))) return content;
	const visit = (elements) => elements.map((element) => {
		const changed = change(element);
		return h(changed.type, changed.attrs, visit(element.children));
	});
	return visit(h.parse(content)).join("");
}
function rename$1(element, from, to, face) {
	const name = (value, prefixes = from, target = to) => {
		const prefix = prefixes.find((prefix) => value.startsWith(`${prefix}:`));
		return prefix ? `${target}:${value.slice(prefix.length + 1)}` : value;
	};
	const attrPrefixes = from.map((prefix) => camelize(prefix));
	let attrs = Object.fromEntries(Object.entries(element.attrs).map(([key, value]) => [name(key, attrPrefixes, camelize(to)), value]));
	if (element.type === "face" && face) attrs = face(attrs);
	return h(name(element.type), attrs);
}
/** A bot's element markup as its clients know it. */
function wireContent(content, platform) {
	const from = [platform];
	return rewrite(content, from, (element) => rename$1(element, from, adapterName(platform), platform === "ntqq" ? (attrs) => ({
		...attrs,
		platform
	}) : void 0), platform === "ntqq");
}
/** A client's element markup as the neutral layer reads it. */
function neutralContent(content, platform) {
	const from = [adapterName(platform)];
	const obsolete = [platform, "llonebot"];
	return rewrite(content, [...from, ...obsolete], (element) => {
		const oldElement = obsolete.some((prefix) => element.type.startsWith(`${prefix}:`));
		const oldAttribute = Object.keys(element.attrs).some((key) => obsolete.some((prefix) => key.startsWith(`${camelize(prefix)}:`)));
		if (oldElement || oldAttribute || element.type === "face" && element.attrs.platform === "llonebot") throw new InvalidMessageContent(`Use ${adapterName(platform)}: for extension elements and attributes, and ${platform} for platform.`);
		return rename$1(element, from, platform, platform === "ntqq" ? ({ platform: _, ...attrs }) => attrs : void 0);
	}, true);
}
/**
* An event or resource as clients get it: message elements converted without mutating the bot's data,
* and nothing undefined, as JSON would have it. Platform names already match the bot's platform.
*/
function toWire(value, platform) {
	if (Array.isArray(value)) return value.map((item) => toWire(item, platform));
	if (!value || typeof value !== "object") return value;
	const out = {};
	for (const [key, field] of Object.entries(value)) {
		if (field === void 0) continue;
		if (key === "content" && typeof field === "string") out[key] = wireContent(field, platform);
		else out[key] = toWire(field, platform);
	}
	return out;
}
/** The bot's own call for a Satori method, if it has one; createMessage and getLogin are the adapter's. */
function implemented(bot, name) {
	if (name === "createMessage" || name === "getLogin") return true;
	return typeof bot[name] === "function";
}
/** Satori's features: the methods the bot has, and what it says it can send. */
function featuresOf(bot) {
	return [...Object.entries(Methods).filter(([, method]) => implemented(bot, method.name)).map(([feature]) => feature), ...bot.features ?? []];
}
//#endregion
//#region node_modules/hono/dist/middleware/cors/index.js
var cors = (options) => {
	const opts = {
		origin: "*",
		allowMethods: [
			"GET",
			"HEAD",
			"PUT",
			"POST",
			"DELETE",
			"PATCH",
			"QUERY"
		],
		allowHeaders: [],
		exposeHeaders: [],
		...options
	};
	const exposeHeadersStr = opts.exposeHeaders?.length ? opts.exposeHeaders.join(",") : void 0;
	const allowHeadersStr = opts.allowHeaders?.length ? opts.allowHeaders.join(",") : void 0;
	const findAllowOrigin = ((optsOrigin) => {
		if (typeof optsOrigin === "string") {
			if (optsOrigin === "*") return () => optsOrigin;
			else return (origin) => optsOrigin === origin ? origin : null;
		} else if (typeof optsOrigin === "function") return optsOrigin;
		else return (origin) => optsOrigin.includes(origin) ? origin : null;
	})(opts.origin);
	const findAllowMethods = ((optsAllowMethods) => {
		if (typeof optsAllowMethods === "function") return async (origin, c) => (await optsAllowMethods(origin, c)).join(",");
		else if (Array.isArray(optsAllowMethods)) {
			const methodsStr = optsAllowMethods.join(",");
			return () => methodsStr;
		} else return () => "";
	})(opts.allowMethods);
	return async function cors2(c, next) {
		function set(key, value) {
			c.res.headers.set(key, value);
		}
		const allowOrigin = await findAllowOrigin(c.req.header("origin") || "", c);
		if (allowOrigin) set("Access-Control-Allow-Origin", allowOrigin);
		if (opts.credentials) set("Access-Control-Allow-Credentials", "true");
		if (exposeHeadersStr) set("Access-Control-Expose-Headers", exposeHeadersStr);
		if (c.req.method === "OPTIONS") {
			if (opts.origin !== "*") c.res.headers.append("Vary", "Origin");
			if (opts.maxAge != null) set("Access-Control-Max-Age", opts.maxAge.toString());
			const allowMethods = await findAllowMethods(c.req.header("origin") || "", c);
			if (allowMethods) set("Access-Control-Allow-Methods", allowMethods);
			let headersStr = allowHeadersStr;
			if (!headersStr) {
				const requestHeaders = c.req.header("Access-Control-Request-Headers");
				if (requestHeaders) headersStr = requestHeaders.split(",").map((h) => h.trim()).join(",");
			}
			if (headersStr) {
				set("Access-Control-Allow-Headers", headersStr);
				c.res.headers.append("Vary", "Access-Control-Request-Headers");
			}
			c.res.headers.delete("Content-Length");
			c.res.headers.delete("Content-Type");
			return new Response(null, {
				headers: c.res.headers,
				status: 204,
				statusText: "No Content"
			});
		}
		await next();
		if (opts.origin !== "*") c.header("Vary", "Origin", { append: true });
	};
};
//#endregion
//#region src/plugin/internal/adapter/satori/server.ts
var SatoriServer = class {
	ctx;
	config;
	adapter;
	app;
	httpServer;
	wsServer;
	wsClients = [];
	routesRegistered = false;
	internalRoutes = /* @__PURE__ */ new Map();
	constructor(ctx, config, adapter) {
		this.ctx = ctx;
		this.config = config;
		this.adapter = adapter;
		this.app = new Hono();
	}
	/** Serves /v1/internal/<name>/... with handler until the returned function runs. */
	mountInternal(name, handler) {
		if (this.internalRoutes.has(name)) throw new Error(`Satori internal route ${name} is already mounted`);
		this.internalRoutes.set(name, handler);
		return () => {
			if (this.internalRoutes.get(name) === handler) this.internalRoutes.delete(name);
		};
	}
	/**
	* /v1/internal/<path>: Satori's passthrough to the platform's own API, whose request and response formats are the
	* platform's. A plugin's route serves the paths under its name; the rest is <group>/<method> of the account's
	* bot.internal, called with the JSON array in the body as its arguments. Only methods of a group are reachable:
	* functions directly on bot.internal (NTQQ's deprecated OneBot compatibility methods) are not.
	*/
	async handleInternal(c) {
		const path = c.req.path.slice(13);
		const segments = path.split("/");
		const mounted = this.internalRoutes.get(segments[0]);
		if (mounted) return mounted.fetch(c.req.raw);
		if (c.req.method !== "POST") return c.text("Please use POST method to send requests.", 405);
		const bot = this.botOf(c);
		if (!bot) return c.text("login not found", 403);
		const [groupName, methodName, ...rest] = segments.length === 1 ? path.split(".") : segments;
		const internal = bot.internal ?? {};
		const found = groupName && Object.hasOwn(internal, groupName) ? internal[groupName] : void 0;
		const group = found && typeof found === "object" ? found : void 0;
		const method = !rest.length && methodName && group && Object.hasOwn(group, methodName) ? group[methodName] : void 0;
		if (typeof method !== "function") return c.text("method not found", 404);
		let args;
		try {
			const text = await c.req.text();
			const body = text.trim() ? JSON.parse(text) : [];
			args = Array.isArray(body) ? body : [body];
		} catch (e) {
			return c.text(`invalid request body: ${e.message}`, 400);
		}
		try {
			const result = await method.apply(group, args);
			return c.json(result ?? null);
		} catch (e) {
			this.ctx.logger.error(e);
			return c.text(e.message, 500);
		}
	}
	/** The login the Satori-Platform and Satori-User-ID headers name */
	botOf(c) {
		const selfId = c.req.header("Satori-User-ID");
		const platform = c.req.header("Satori-Platform");
		return selfId && platform ? this.ctx.bots.get(`${platform}:${selfId}`) : void 0;
	}
	start() {
		if (!this.routesRegistered) {
			this.registerRoutes();
			this.routesRegistered = true;
		}
		const { host, port } = this.config;
		const wss = new WebSocketServer({
			noServer: true,
			maxPayload: constants$2.MAX_STRING_LENGTH
		});
		this.httpServer = serve({
			fetch: this.app.fetch,
			websocket: { server: wss },
			port,
			hostname: host
		}, () => {
			this.ctx.logger.info(`Satori server started ${host || "0.0.0.0"}:${port}`);
		});
	}
	registerRoutes() {
		this.app.get("/v1/events", upgradeWebSocket((c) => {
			return {
				onMessage: async (event, ws) => {
					let payload;
					try {
						payload = JSON.parse(event.data.toString());
					} catch {
						return ws.close(4e3, "invalid message");
					}
					if (payload.op === Universal.Opcode.IDENTIFY) {
						if (this.config.token && payload.body?.token !== this.config.token) return ws.close(4004, "invalid token");
						this.ctx.logger.info("ws connect", c.req.path);
						ws.send(JSON.stringify({
							op: Universal.Opcode.READY,
							body: {
								logins: [...this.ctx.bots].map((bot) => this.adapter.login(bot)),
								proxy_urls: []
							}
						}));
						this.wsClients.push(ws);
					} else if (payload.op === Universal.Opcode.PING) ws.send(JSON.stringify({
						op: Universal.Opcode.PONG,
						body: {}
					}));
				},
				onClose: (_evt, ws) => {
					this.wsClients = this.wsClients.filter((c) => c !== ws);
				}
			};
		}));
		this.app.use("/v1/*", cors());
		this.app.use("/v1/*", this.checkAuth.bind(this));
		this.app.all("/v1/internal/*", this.handleInternal.bind(this));
		this.app.get("/v1/*", async (c) => {
			return c.text("Please use POST method to send requests.", 405);
		});
		this.app.post("/v1/:name", async (c) => {
			const bot = this.botOf(c);
			if (!bot) return c.text("login not found", 403);
			const method = Universal.Methods[c.req.param("name")];
			if (!method || !implemented(bot, method.name)) return c.text("method not found", 404);
			try {
				const result = await this.call(bot, method, await c.req.json());
				return c.json(result ?? {});
			} catch (e) {
				if (e instanceof InvalidMessageContent) return c.text(e.message, 400);
				this.ctx.logger.error(e);
				return c.text(e.message, 500);
			}
		});
	}
	/** A method by its Satori name, arguments in its field order (the Bot methods take them so). */
	async call(bot, method, payload) {
		if (method.name === "getLogin") return this.adapter.login(bot);
		if (method.name === "createMessage") {
			const content = neutralContent(String(payload.content ?? ""), bot.platform);
			return toWire(await bot.sendMessage(payload.channel_id, content, {
				relay: true,
				referrer: payload.referrer
			}), bot.platform);
		}
		const call = bot[method.name];
		const args = method.fields.map((field) => {
			const value = payload[field.name];
			return field.name === "content" && typeof value === "string" ? neutralContent(value, bot.platform) : value;
		});
		return toWire(await call.apply(bot, args), bot.platform);
	}
	async stop() {
		for (const socket of this.wsClients) try {
			if (socket.readyState === WebSocket.OPEN) socket.close();
		} catch {}
		this.wsClients = [];
		if (this.wsServer) {
			await new Promise((resolve) => {
				this.wsServer.close(() => resolve());
			});
			this.wsServer = void 0;
		}
		if (this.httpServer) {
			const server = this.httpServer;
			server.closeAllConnections();
			await new Promise((resolve) => {
				server.close(() => resolve());
			});
			this.httpServer = void 0;
		}
	}
	async checkAuth(c, next) {
		if (!this.config.token) return await next();
		if (c.req.header("Authorization") !== `Bearer ${this.config.token}`) return c.text("invalid token", 403);
		await next();
	}
	async dispatch(body) {
		this.wsClients.forEach((socket) => {
			if (socket.readyState === WebSocket.OPEN) {
				socket.send(JSON.stringify({
					op: Universal.Opcode.EVENT,
					body
				}));
				this.ctx.logger.info("WebSocket 事件上报", body.type);
			}
		});
	}
	updateConfig(config) {
		Object.assign(this.config, config);
	}
};
//#endregion
//#region src/plugin/internal/adapter/satori/adapter.ts
/**
* The bots of the neutral layer (ctx.bots), every one of them, as Satori logins: events from bot/session, API calls
* to the bot's own methods. Nothing here knows a platform beyond the names clients see (wire.ts). ctx.satori is typed
* by the plugin SDK, which plugins adding internal routes build against.
*/
var SatoriAdapter = class extends Service {
	ctx;
	config;
	static inject = ["bots"];
	server;
	eventSn = 0;
	nextLoginSn = 0;
	loginSns = /* @__PURE__ */ new Map();
	constructor(ctx, config) {
		super(ctx, "satori");
		this.ctx = ctx;
		this.config = config;
		this.server = new SatoriServer(ctx, config, this);
	}
	async [Service.init]() {
		if (!this.config.enable) return;
		this.server.start();
		this.ctx.on("bot/session", (session) => {
			this.dispatch(session.bot, toWire(session.event, session.bot.platform));
		});
		this.ctx.on("bot/status", (bot) => {
			const removed = this.ctx.bots.get(bot.sid) !== bot;
			const type = removed ? "login-removed" : this.loginSns.has(bot.sid) ? "login-updated" : "login-added";
			this.dispatch(bot, {
				type,
				self_id: bot.selfId,
				platform: bot.platform,
				timestamp: Date.now(),
				login: this.login(bot)
			});
			if (removed) this.loginSns.delete(bot.sid);
		});
		return () => this.server.stop();
	}
	internal(name, handler) {
		if (!/^[A-Za-z0-9][\w.-]*$/.test(name)) throw new Error(`invalid Satori internal route name ${name}`);
		return this.ctx.effect(() => this.server.mountInternal(name, handler), `satori.internal(${name})`);
	}
	loginSn(bot) {
		let sn = this.loginSns.get(bot.sid);
		if (sn === void 0) this.loginSns.set(bot.sid, sn = ++this.nextLoginSn);
		return sn;
	}
	/** The whole login, for READY and login.get. */
	login(bot) {
		return {
			sn: this.loginSn(bot),
			adapter: adapterName(bot.platform),
			platform: bot.platform,
			user: toWire(bot.user ?? { id: bot.selfId }, bot.platform),
			status: bot.status,
			features: featuresOf(bot),
			proxy_urls: []
		};
	}
	dispatch(bot, event) {
		const sn = ++this.eventSn;
		const login = event.type.startsWith("login-") ? event.login : {
			sn: this.loginSn(bot),
			user: toWire(bot.user ?? { id: bot.selfId }, bot.platform),
			platform: bot.platform
		};
		this.server.dispatch({
			...event,
			id: sn,
			sn,
			login
		});
	}
};
//#endregion
//#region src/main/config/validate.ts
var validate_exports = /* @__PURE__ */ __exportAll({
	milkyIssues: () => milkyIssues,
	ob11Issues: () => ob11Issues,
	satoriIssues: () => satoriIssues
});
function listensOnAllInterfaces(host) {
	return !host || host === "0.0.0.0" || host === "::";
}
function satoriIssues(satori, enabled) {
	if (enabled && listensOnAllInterfaces(satori?.host) && !satori?.token) return [{
		path: ["token"],
		message: "Satori 监听全部地址时必须设置 Token"
	}];
	return [];
}
function milkyIssues(milky, enabled) {
	if (enabled && listensOnAllInterfaces(milky?.http?.host) && !milky?.http?.accessToken) return [{
		path: ["http", "accessToken"],
		message: "Milky HTTP 监听全部地址时必须设置 Token"
	}];
	return [];
}
function ob11Issues(ob11, enabled) {
	if (!enabled || !Array.isArray(ob11?.connect)) return [];
	const issues = [];
	ob11.connect.forEach((conn, index) => {
		if (!conn.enable) return;
		if ((conn.type === "ws" || conn.type === "http") && listensOnAllInterfaces(conn.host) && !conn.token) issues.push({
			path: [
				"connect",
				String(index),
				"token"
			],
			message: `OneBot11 ${conn.type === "ws" ? "WebSocket" : "HTTP"} 适配器监听全部地址时必须设置 Token`
		});
	});
	return issues;
}
//#endregion
//#region src/plugin/internal/adapter/settingsTemplate.ts
var settingsTemplate_exports = /* @__PURE__ */ __exportAll({ fromTemplate: () => fromTemplate });
/** An adapter's section of default_config.json as a new entry: its `enable` is the entry switch now. */
function fromTemplate(key) {
	const { enable, ...config } = templateSection(key);
	return {
		enabled: !!enable,
		config
	};
}
//#endregion
//#region src/plugin/internal/adapter/satori/settings.ts
var SatoriSchema = Schema.object({
	host: Schema.string().role("host").default("127.0.0.1").description("监听地址（留空 = 监听全部地址）"),
	port: Schema.natural().min(1).max(65535).default(5600).description("Satori 端口"),
	token: Schema.string().role("secret").default("").description("Satori Token：用于 Satori 连接验证")
});
//#endregion
//#region src/plugin/internal/adapter/satori/builtin.ts
var builtin$6 = {
	name: "builtin:satori",
	title: "Satori",
	config: {
		check: satoriIssues,
		checkOnEnable: true,
		initial: () => fromTemplate("satori")
	},
	plugin: adapterEntry("builtin:satori", SatoriAdapter, SatoriSchema),
	manifest: {
		category: "adapter",
		icon: "cpu",
		service: { implements: ["satori"] },
		description: {
			zh: "支持全部协议端的 Satori 适配器",
			en: "Supports all protocol backends through Satori"
		},
		launch: [
			{
				field: "host",
				arg: "--satori-host",
				env: "SATORI_HOST"
			},
			{
				field: "port",
				arg: "--satori-port",
				env: "SATORI_PORT"
			},
			{
				field: "token",
				arg: "--satori-token",
				env: "SATORI_TOKEN"
			}
		]
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/api.ts
var API_BASE = "https://api.bot.qq.com";
var TOKEN_URL = "https://api.bot.qq.com/app/getAppAccessToken";
/** Token endpoint codes no retry can fix: wrong AppID or secret, or the bot was removed. */
var CREDENTIAL_ERRORS = /* @__PURE__ */ new Set([
	10004,
	100007,
	100016
]);
var ApiError = class extends Error {
	status;
	code;
	traceId;
	constructor(message, status, code, traceId) {
		super(message);
		this.status = status;
		this.code = code;
		this.traceId = traceId;
	}
};
/** The AppID or secret is wrong: retrying is pointless until the settings change. */
var CredentialError = class extends Error {};
/** The API base: a custom endpoint, `sandbox.` put in front of the host for the sandbox. */
function apiBase(endpoint, sandbox) {
	let base = (endpoint?.trim() || API_BASE).replace(/\/+$/, "");
	if (!/^[a-z][a-z\d+.-]*:\/\//i.test(base)) base = "https://" + base;
	return sandbox ? base.replace(/^([a-z][a-z\d+.-]*:\/\/)/i, "$1sandbox.") : base;
}
var QQOfficialApi = class {
	ctx;
	options;
	base;
	token;
	pending;
	disposeRefresh;
	logger;
	constructor(ctx, options) {
		this.ctx = ctx;
		this.options = options;
		this.base = apiBase(options.endpoint, options.sandbox);
		this.logger = ctx.logger("qq-official");
	}
	accessToken() {
		if (this.token) return Promise.resolve(this.token);
		return this.pending ??= this.fetchToken().finally(() => {
			this.pending = void 0;
		});
	}
	invalidateToken() {
		this.token = void 0;
	}
	dispose() {
		this.disposeRefresh?.();
		this.disposeRefresh = void 0;
	}
	async request(method, path, body, options = {}) {
		let url = this.base + path;
		const query = Object.entries(options.params ?? {}).filter(([, value]) => value !== void 0 && value !== null);
		if (query.length) url += "?" + new URLSearchParams(query.map(([key, value]) => [key, String(value)])).toString();
		if (this.options.debug) this.logger.info("%s %s 请求: %o", method, path, options.form ? "(multipart)" : body);
		for (let attempt = 0;; attempt++) {
			const token = await this.accessToken();
			let res;
			try {
				res = await fetch(url, {
					method,
					headers: {
						"Authorization": `QQBot ${token}`,
						"X-Union-Appid": this.options.appId,
						...body === void 0 || options.form ? {} : { "Content-Type": "application/json" }
					},
					body: options.form ?? (body === void 0 ? void 0 : JSON.stringify(body)),
					signal: AbortSignal.timeout(6e4)
				});
			} catch (e) {
				const cause = e.cause;
				throw new Error(`${method} ${path} 请求失败: ${cause?.message ?? e.message}`);
			}
			const text = await res.text();
			const data = parseBody(text);
			if (res.status === 401 && attempt === 0) {
				this.invalidateToken();
				continue;
			}
			const traceId = res.headers.get("x-tps-trace-id") ?? void 0;
			if (this.options.debug) this.logger.info("%s %s 响应 %d: %o, trace id: %s", method, path, res.status, data, traceId);
			if (!res.ok || numberField(data, "err_code")) {
				const code = numberField(data, "err_code") ?? numberField(data, "code");
				const message = data && typeof data === "object" && typeof data.message === "string" ? data.message : text || res.statusText;
				throw new ApiError(`${method} ${path} 失败: [${code ?? res.status}] ${message}`, res.status, code, traceId);
			}
			return data;
		}
	}
	async fetchToken() {
		let res;
		try {
			res = await fetch(TOKEN_URL, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					appId: this.options.appId,
					clientSecret: this.options.secret
				}),
				signal: AbortSignal.timeout(15e3)
			});
		} catch (e) {
			const cause = e.cause;
			throw new Error(`获取 AccessToken 失败: ${cause?.message ?? e.message}`);
		}
		const data = parseBody(await res.text()) ?? {};
		const expiresIn = Number(data.expires_in);
		if (typeof data.access_token !== "string" || !data.access_token || !Number.isFinite(expiresIn)) {
			const code = numberField(data, "code");
			const message = `获取 AccessToken 失败: [${code ?? res.status}] ${data.message ?? res.statusText}`;
			if (code !== void 0 && CREDENTIAL_ERRORS.has(code)) throw new CredentialError(message);
			throw new ApiError(message, res.status, code, res.headers.get("x-tps-trace-id") ?? void 0);
		}
		this.token = data.access_token;
		this.scheduleRefresh(Math.max(expiresIn - 50, 5) * 1e3);
		return data.access_token;
	}
	scheduleRefresh(delay) {
		this.disposeRefresh?.();
		this.disposeRefresh = this.ctx.timeout(() => {
			this.fetchToken().catch((e) => {
				this.logger.warn("刷新 AccessToken 失败, 10 秒后重试: %s", e.message);
				this.scheduleRefresh(1e4);
			});
		}, delay);
	}
};
function parseBody(text) {
	if (!text) return void 0;
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}
function numberField(data, key) {
	if (!data || typeof data !== "object") return;
	const value = data[key];
	return typeof value === "number" ? value : void 0;
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/types.ts
var Opcode = {
	Dispatch: 0,
	Heartbeat: 1,
	Identify: 2,
	Resume: 6,
	Reconnect: 7,
	InvalidSession: 9,
	Hello: 10,
	HeartbeatAck: 11
};
var Intents = {
	/** Guilds and their sub-channels created, changed, deleted */
	GUILDS: 1,
	/** Guild members joining, changing, leaving */
	GUILD_MEMBERS: 2,
	/** Every guild message (MESSAGE_CREATE / MESSAGE_DELETE); private bots only */
	GUILD_MESSAGES: 512,
	/** Reactions on guild messages */
	GUILD_MESSAGE_REACTIONS: 1024,
	/** Guild direct messages */
	DIRECT_MESSAGE: 4096,
	/** Forum events of public bots */
	OPEN_FORUMS_EVENT: 1 << 18,
	/** Members entering and leaving audio / live sub-channels */
	AUDIO_OR_LIVE_CHANNEL_MEMBER: 1 << 19,
	/** Group members joining, changing, leaving, and join requests */
	GROUP_MEMBER_EVENT: 1 << 24,
	/** Group @ and full group messages, C2C messages, friend and group add / remove */
	GROUP_AND_C2C_EVENT: 1 << 25,
	/** Interactions: button callbacks and the like */
	INTERACTION: 1 << 26,
	/** Results of the audit some proactive messages go through */
	MESSAGE_AUDIT: 1 << 27,
	/** Forum events; private bots only */
	FORUMS_EVENT: 1 << 28,
	/** Audio playback and mic events */
	AUDIO_ACTION: 1 << 29,
	/** Guild messages that @ the bot (AT_MESSAGE_CREATE / PUBLIC_MESSAGE_DELETE) */
	PUBLIC_GUILD_MESSAGES: 1 << 30
};
/** Intents whose events come from guilds, the sub-bot's domain */
var GUILD_INTENTS = [
	"GUILDS",
	"GUILD_MEMBERS",
	"GUILD_MESSAGES",
	"GUILD_MESSAGE_REACTIONS",
	"DIRECT_MESSAGE",
	"OPEN_FORUMS_EVENT",
	"AUDIO_OR_LIVE_CHANNEL_MEMBER",
	"FORUMS_EVENT",
	"AUDIO_ACTION",
	"PUBLIC_GUILD_MESSAGES"
];
var ChatType = {
	Group: 1,
	Direct: 2,
	Channel: 3
};
var ChannelType = {
	Text: 0,
	Voice: 2,
	Group: 4,
	Live: 10005,
	Application: 10006,
	Forum: 10007
};
var MessageType = {
	Text: 0,
	Markdown: 2,
	Ark: 3,
	Embed: 4,
	Media: 7
};
var FileType = {
	Image: 1,
	Video: 2,
	Audio: 3,
	File: 4
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/decode.ts
var PRIVATE_PREFIX = "private:";
var privateChannel = (openid) => PRIVATE_PREFIX + openid;
/** The openid of a `private:` channel, or undefined for a group. */
function privateTarget(channelId) {
	return channelId.startsWith(PRIVATE_PREFIX) ? channelId.slice(8) : void 0;
}
/** Events of groups, C2C and the bot itself, which the `qq` bot reports; the rest belong to guilds. */
var GROUP_EVENTS = /* @__PURE__ */ new Set([
	"GROUP_AT_MESSAGE_CREATE",
	"GROUP_MESSAGE_CREATE",
	"C2C_MESSAGE_CREATE",
	"GROUP_ADD_ROBOT",
	"GROUP_DEL_ROBOT",
	"FRIEND_ADD",
	"FRIEND_DEL",
	"GROUP_MSG_RECEIVE",
	"GROUP_MSG_REJECT",
	"C2C_MSG_RECEIVE",
	"C2C_MSG_REJECT",
	"GROUP_MEMBER_ADD",
	"GROUP_MEMBER_UPDATE",
	"GROUP_MEMBER_REMOVE",
	"GROUP_JOIN_REQUEST"
]);
/** Whether an INTERACTION_CREATE comes from a guild */
var isGuildInteraction = (payload) => payload.d?.chat_type === ChatType.Channel;
function decodeDispatch(host, payload) {
	switch (payload.t) {
		case "GROUP_AT_MESSAGE_CREATE": return decodeGroupMessage(host, payload.d, true);
		case "GROUP_MESSAGE_CREATE": return decodeGroupMessage(host, payload.d, false);
		case "C2C_MESSAGE_CREATE": return decodePrivateMessage(host, payload.d);
		case "GROUP_ADD_ROBOT":
		case "GROUP_DEL_ROBOT": {
			const data = payload.d;
			const added = payload.t === "GROUP_ADD_ROBOT";
			const referrer = added ? rememberEvent(host, payload, "group", data.group_openid, data.timestamp) : void 0;
			return host.event(added ? "guild-added" : "guild-removed", {
				referrer,
				guild: { id: data.group_openid },
				channel: {
					id: data.group_openid,
					type: Channel.Type.TEXT
				},
				operator: data.op_member_openid ? { id: data.op_member_openid } : void 0
			});
		}
		case "GROUP_MSG_RECEIVE":
		case "GROUP_MSG_REJECT": {
			const data = payload.d;
			const receive = payload.t === "GROUP_MSG_RECEIVE";
			const referrer = receive ? rememberEvent(host, payload, "group", data.group_openid, data.timestamp) : void 0;
			return host.event(receive ? "group-msg-receive" : "group-msg-reject", {
				referrer,
				guild: { id: data.group_openid },
				channel: {
					id: data.group_openid,
					type: Channel.Type.TEXT
				},
				operator: data.op_member_openid ? { id: data.op_member_openid } : void 0
			});
		}
		case "FRIEND_ADD":
		case "FRIEND_DEL": {
			const data = payload.d;
			const added = payload.t === "FRIEND_ADD";
			const channelId = privateChannel(data.openid);
			const referrer = added ? rememberEvent(host, payload, "c2c", channelId, data.timestamp) : void 0;
			return host.event(added ? "friend-added" : "friend-deleted", {
				referrer,
				user: decodeUser(host, data.openid),
				channel: {
					id: channelId,
					type: Channel.Type.DIRECT
				}
			});
		}
		case "C2C_MSG_RECEIVE": {
			const data = payload.d;
			rememberEvent(host, payload, "c2c", privateChannel(data.openid), data.timestamp);
			return;
		}
		case "GROUP_MEMBER_ADD":
		case "GROUP_MEMBER_UPDATE":
		case "GROUP_MEMBER_REMOVE": return decodeGroupMember(host, payload);
		case "GROUP_JOIN_REQUEST": return decodeJoinRequest(host, payload.d);
		case "INTERACTION_CREATE": return decodeInteraction(host, payload);
	}
}
function decodeGuildDispatch(host, payload, options = {}) {
	switch (payload.t) {
		case "AT_MESSAGE_CREATE":
			if (options.skipAtMessages) return;
			return decodeGuildMessage(host, payload.d);
		case "MESSAGE_CREATE":
		case "DIRECT_MESSAGE_CREATE": return decodeGuildMessage(host, payload.d);
		case "MESSAGE_DELETE":
		case "PUBLIC_MESSAGE_DELETE":
		case "DIRECT_MESSAGE_DELETE":
			if (payload.t === "PUBLIC_MESSAGE_DELETE" && options.skipAtMessages) return;
			return decodeDeletion(host, payload.d);
		case "MESSAGE_REACTION_ADD":
		case "MESSAGE_REACTION_REMOVE": {
			const data = payload.d;
			if (data.target?.type !== "ReactionTargetType_MSG" && data.target?.type !== 0) return;
			return host.event(payload.t === "MESSAGE_REACTION_ADD" ? "reaction-added" : "reaction-removed", {
				message: {
					id: data.target.id,
					content: `${data.emoji.type}:${data.emoji.id}`
				},
				user: guildUser(host, { id: data.user_id }),
				channel: {
					id: data.channel_id,
					type: Channel.Type.TEXT
				},
				guild: { id: data.guild_id }
			});
		}
		case "CHANNEL_CREATE":
		case "CHANNEL_UPDATE":
		case "CHANNEL_DELETE": {
			const data = payload.d;
			const type = {
				CHANNEL_CREATE: "channel-added",
				CHANNEL_UPDATE: "channel-updated",
				CHANNEL_DELETE: "channel-deleted"
			}[payload.t];
			return host.event(type, {
				guild: { id: data.guild_id },
				channel: decodeChannel(data),
				operator: data.op_user_id ? { id: data.op_user_id } : void 0
			});
		}
		case "GUILD_CREATE":
		case "GUILD_UPDATE":
		case "GUILD_DELETE": {
			const data = payload.d;
			const type = {
				GUILD_CREATE: "guild-added",
				GUILD_UPDATE: "guild-updated",
				GUILD_DELETE: "guild-deleted"
			}[payload.t];
			return host.event(type, {
				guild: decodeGuild(data),
				operator: data.op_user_id ? { id: data.op_user_id } : void 0
			});
		}
		case "GUILD_MEMBER_ADD":
		case "GUILD_MEMBER_UPDATE":
		case "GUILD_MEMBER_REMOVE":
		case "GUILD_MEMBER_DELETE": {
			const data = payload.d;
			const type = payload.t === "GUILD_MEMBER_ADD" ? "guild-member-added" : payload.t === "GUILD_MEMBER_UPDATE" ? "guild-member-updated" : "guild-member-removed";
			const member = decodeGuildMember(host, data);
			return host.event(type, {
				guild: { id: data.guild_id ?? "" },
				member,
				user: member.user,
				operator: data.op_user_id ? { id: data.op_user_id } : void 0
			});
		}
		case "INTERACTION_CREATE": {
			const data = payload.d;
			const resolved = data.data?.resolved;
			if (!resolved || !data.channel_id) return;
			const userId = resolved.user_id;
			if (payload.id) host.passive.remember({
				id: payload.id,
				kind: "event",
				scope: "guild",
				channelId: data.channel_id,
				at: data.timestamp ? parseTime(data.timestamp) : Date.now()
			});
			return host.event("interaction/button", {
				referrer: payload.id ? { event_id: payload.id } : void 0,
				button: {
					id: resolved.button_id ?? "",
					data: resolved.button_data
				},
				user: userId ? guildUser(host, { id: userId }) : void 0,
				channel: {
					id: data.channel_id,
					type: Channel.Type.TEXT
				},
				guild: data.guild_id ? { id: data.guild_id } : void 0
			});
		}
	}
}
function decodeGroupMessage(host, data, atBot) {
	const groupId = data.group_openid ?? data.group_id;
	if (!groupId) return;
	const at = parseTime(data.timestamp);
	if (!host.passive.remember({
		id: data.id,
		kind: "message",
		scope: "group",
		channelId: groupId,
		at
	})) return;
	rememberRef(host, data);
	learnSelf(host, data.mentions);
	const elements = decodeContent(host, data);
	if (atBot && !(elements[0]?.type === "at" && elements[0].attrs.id === host.selfId)) elements.unshift(h.at(host.selfId));
	const quote = decodeQuote(host, data);
	if (quote) elements.unshift(quote);
	const user = decodeUser(host, data.author.member_openid ?? data.author.id, data.author.username, data.author.bot);
	return host.event("message-created", {
		referrer: { msg_id: data.id },
		message: {
			id: data.id,
			content: elements.join(""),
			created_at: at
		},
		user,
		member: {
			user,
			nick: user.name,
			roles: data.author.member_role ? [{
				id: data.author.member_role,
				name: data.author.member_role
			}] : void 0
		},
		channel: {
			id: groupId,
			type: Channel.Type.TEXT
		},
		guild: { id: groupId }
	});
}
function decodePrivateMessage(host, data) {
	const userId = data.author.user_openid ?? data.author.id;
	const channelId = privateChannel(userId);
	const at = parseTime(data.timestamp);
	if (!host.passive.remember({
		id: data.id,
		kind: "message",
		scope: "c2c",
		channelId,
		at
	})) return;
	rememberRef(host, data);
	const elements = decodeContent(host, data);
	const quote = decodeQuote(host, data);
	if (quote) elements.unshift(quote);
	return host.event("message-created", {
		referrer: { msg_id: data.id },
		message: {
			id: data.id,
			content: elements.join(""),
			created_at: at
		},
		user: decodeUser(host, userId, data.author.username, data.author.bot),
		channel: {
			id: channelId,
			type: Channel.Type.DIRECT
		}
	});
}
function decodeGroupMember(host, payload) {
	const data = payload.d;
	const type = payload.t === "GROUP_MEMBER_ADD" ? "guild-member-added" : payload.t === "GROUP_MEMBER_UPDATE" ? "guild-member-updated" : "guild-member-removed";
	const user = decodeUser(host, data.user?.id ?? data.member_openid, data.user?.username ?? data.member?.nick, data.user?.bot);
	return host.event(type, {
		guild: { id: data.group_openid },
		channel: {
			id: data.group_openid,
			type: Channel.Type.TEXT
		},
		user,
		member: {
			user,
			nick: data.member?.nick ?? user.name,
			roles: data.member?.roles?.map((id) => ({ id })) ?? [],
			joined_at: data.member?.joined_at ? parseTime(data.member.joined_at) : data.timestamp ? data.timestamp * 1e3 : void 0
		},
		operator: data.op_member_openid ? { id: data.op_member_openid } : void 0
	});
}
function decodeJoinRequest(host, data) {
	if (!data.group_openid) return;
	host.registerJoinRequest?.(data.join_request_id, data.group_openid, data.member_openid);
	const verify = data.verify_info;
	const content = verify?.verify_message ?? verify?.review_qa_list?.map((qa) => `${qa.question}: ${qa.answer}`).join("\n") ?? "";
	return host.event("guild-member-request", {
		message: {
			id: data.join_request_id,
			content
		},
		user: decodeUser(host, data.member_openid, data.username, data.bot),
		guild: { id: data.group_openid },
		channel: {
			id: data.group_openid,
			type: Channel.Type.TEXT
		},
		operator: data.op_member_openid ? { id: data.op_member_openid } : void 0,
		timestamp: data.timestamp ? data.timestamp * 1e3 : data.apply_at ? parseTime(data.apply_at) : Date.now()
	});
}
function decodeInteraction(host, payload) {
	const data = payload.d;
	const resolved = data.data?.resolved;
	if (!resolved) return;
	const userId = data.group_member_openid ?? data.user_openid ?? resolved.user_id;
	const group = data.chat_type === ChatType.Group ? data.group_openid : void 0;
	const channelId = group ?? (data.chat_type === ChatType.Direct && userId ? privateChannel(userId) : void 0);
	if (!channelId) return;
	if (payload.id) host.passive.remember({
		id: payload.id,
		kind: "event",
		scope: group ? "group" : "c2c",
		channelId,
		at: data.timestamp ? parseTime(data.timestamp) : Date.now()
	});
	return host.event("interaction/button", {
		referrer: payload.id ? { event_id: payload.id } : void 0,
		button: {
			id: resolved.button_id ?? "",
			data: resolved.button_data
		},
		user: userId ? decodeUser(host, userId) : void 0,
		channel: {
			id: channelId,
			type: group ? Channel.Type.TEXT : Channel.Type.DIRECT
		},
		guild: group ? { id: group } : void 0
	});
}
function guildPlace(data) {
	return data.direct_message ? {
		guild: { id: `${data.src_guild_id}_${data.guild_id}` },
		channel: {
			id: `${data.guild_id}_${data.channel_id}`,
			type: Channel.Type.DIRECT
		}
	} : {
		guild: { id: data.guild_id },
		channel: {
			id: data.channel_id,
			type: Channel.Type.TEXT
		}
	};
}
function decodeGuildMessage(host, data) {
	const place = guildPlace(data);
	const at = parseTime(data.timestamp);
	if (!host.passive.remember({
		id: data.id,
		kind: "message",
		scope: "guild",
		channelId: place.channel.id,
		at
	})) return;
	const elements = decodeGuildContent(host, data);
	const user = guildUser(host, data.author);
	return host.event("message-created", {
		referrer: { msg_id: data.id },
		message: {
			id: data.id,
			content: elements.join(""),
			created_at: at
		},
		user,
		member: data.member ? {
			user,
			nick: data.member.nick,
			roles: data.member.roles?.map((id) => ({ id }))
		} : void 0,
		...place
	});
}
function decodeGuildContent(host, data) {
	const elements = [];
	if (data.message_reference?.message_id) elements.push(h("quote", { id: data.message_reference.message_id }));
	const content = data.content ?? "";
	let last = 0;
	for (const match of content.matchAll(/<@!?(\w+)>|<emoji:(\d+)>|<#(\w+)>/g)) {
		if (match.index > last) elements.push(h.text(content.slice(last, match.index)));
		last = match.index + match[0].length;
		if (match[3]) elements.push(h("sharp", { id: match[3] }));
		else if (match[2]) elements.push(h("face", { id: match[2] }));
		else elements.push(h.at(match[1] === host.guildUserId ? host.selfId : match[1]));
	}
	if (last < content.length) elements.push(h.text(content.slice(last)));
	for (const attachment of data.attachments ?? []) elements.push(decodeAttachment(attachment));
	return elements;
}
function decodeDeletion(host, data) {
	const message = data.message;
	if (!message?.id) return;
	return host.event("message-deleted", {
		message: { id: message.id },
		user: message.author ? guildUser(host, message.author) : void 0,
		operator: data.op_user ? { id: data.op_user.id } : void 0,
		...guildPlace(message)
	});
}
function decodeGuild(guild) {
	return {
		id: guild.id,
		name: guild.name,
		avatar: guild.icon
	};
}
function decodeChannel(channel) {
	const type = channel.type === ChannelType.Voice ? Channel.Type.VOICE : channel.type === ChannelType.Group ? Channel.Type.CATEGORY : Channel.Type.TEXT;
	return {
		id: channel.id,
		name: channel.name,
		type,
		parent_id: channel.parent_id,
		position: channel.position
	};
}
function decodeGuildMember(host, member) {
	return {
		user: member.user ? guildUser(host, member.user) : void 0,
		nick: member.nick,
		roles: member.roles?.map((id) => ({ id })),
		joined_at: member.joined_at ? parseTime(member.joined_at) : void 0
	};
}
function guildUser(host, user) {
	if (user.username) host.names?.set("qqguild", user.id, user.username);
	return {
		id: user.id,
		name: user.username ?? host.names?.get("qqguild", user.id),
		avatar: user.avatar,
		is_bot: user.bot
	};
}
var MENTION = /<@!?([^>\s]+)>|<qqbot-at-user\s+id="([^"]+)"\s*\/>|<qqbot-at-everyone\s*\/>|<faceType=\d+,faceId="(\d+)"(?:,ext="([^"]*)")?>/g;
function decodeContent(host, data) {
	const elements = [];
	const mentions = data.mentions ?? [];
	for (const mention of mentions) {
		const id = mention.member_openid ?? mention.user_openid ?? mention.id;
		if (id && mention.username && !mention.is_you) host.names?.set("qq", id, mention.username);
	}
	const content = data.content ?? "";
	let last = 0;
	for (const match of content.matchAll(MENTION)) {
		if (match.index > last) elements.push(h.text(content.slice(last, match.index)));
		last = match.index + match[0].length;
		if (match[3]) {
			elements.push(decodeFace(match[3], match[4]));
			continue;
		}
		const id = match[1] ?? match[2];
		if (!id || id === "all") {
			elements.push(h("at", { type: "all" }));
			continue;
		}
		const mention = mentions.find((item) => item.member_openid === id || item.user_openid === id || item.id === id);
		if (id === host.botOpenid || mention?.is_you) elements.push(h.at(host.selfId));
		else if (mention || match[2]) elements.push(h.at(id, mention?.username ? { name: mention.username } : {}));
		else elements.push(h.text(match[0]));
	}
	if (last < content.length) elements.push(h.text(content.slice(last)));
	while (elements.length && elements[0].type === "text" && !elements[0].attrs.content.trim()) elements.shift();
	for (const attachment of data.attachments ?? []) elements.push(decodeAttachment(attachment));
	return elements;
}
/** The face's name is in `ext`, base64 of `{"text":"[呲牙]"}`; the brackets may be missing. */
function decodeFace(id, ext) {
	let name = "";
	try {
		const text = ext ? JSON.parse(Buffer.from(ext, "base64").toString("utf8"))?.text : void 0;
		if (typeof text === "string") name = text.replace(/^\[(.*)\]$/, "$1").replace(/^\//, "");
	} catch {}
	return h("face", name ? {
		id,
		name
	} : { id });
}
function decodeAttachment(attachment) {
	const url = absoluteUrl(attachment.url);
	const type = attachment.content_type ?? "";
	if (type.startsWith("image")) return h.image(url, {
		width: attachment.width,
		height: attachment.height
	});
	if (type === "voice" || type.startsWith("audio")) return h.audio(attachment.voice_wav_url ? absoluteUrl(attachment.voice_wav_url) : url);
	if (type.startsWith("video")) return h.video(url);
	return h.file(url, { title: attachment.filename });
}
function decodeQuote(host, data) {
	const ref = sceneValue(data, "ref_msg_idx");
	if (!ref && data.message_type !== 103) return;
	const quoted = data.msg_elements?.[0];
	const id = ref && host.passive.messageIdOf(ref) || ref || quoted?.msg_idx || "";
	return h("quote", { id }, quoted ? decodeQuotedElement(quoted) : []);
}
function decodeQuotedElement(element) {
	const children = [];
	if (element.content) children.push(h.text(quotedText(element.content)));
	for (const attachment of element.attachments ?? []) children.push(decodeAttachment(attachment));
	return children;
}
function quotedText(text) {
	const lines = text.replace(/\r\n/g, "\n").split("\n");
	const start = lines.findIndex((line) => /^\s*\[消息内容\]/.test(line));
	if (start < 0) return text;
	const body = [lines[start].replace(/^\s*\[消息内容\]\s*/, "")];
	for (const line of lines.slice(start + 1)) {
		if (/^\s*(?:\[消息类型\]|\[关联消息\]|---\s*第\d+条\s*---|===\s*消息\b)/.test(line)) break;
		body.push(line);
	}
	return body.join("\n").trimEnd();
}
function rememberRef(host, data) {
	const ref = sceneValue(data, "msg_idx");
	if (ref) host.passive.rememberRef(data.id, ref);
}
/** Lets replies cite the event; the referrer naming it */
function rememberEvent(host, payload, scope, channelId, timestamp) {
	if (!payload.id) return;
	host.passive.remember({
		id: payload.id,
		kind: "event",
		scope,
		channelId,
		at: timestamp ? timestamp * 1e3 : Date.now()
	});
	return { event_id: payload.id };
}
function learnSelf(host, mentions) {
	const self = mentions?.find((mention) => mention.is_you);
	const id = self?.member_openid ?? self?.id;
	if (id) host.botOpenid = id;
}
function sceneValue(data, key) {
	for (const item of data.message_scene?.ext ?? []) if (item.startsWith(key + "=")) return item.slice(key.length + 1);
}
function decodeUser(host, id, name, isBot) {
	if (name) host.names?.set("qq", id, name);
	return {
		id,
		name: name ?? host.names?.get("qq", id),
		avatar: `https://q.qlogo.cn/qqapp/${host.selfId}/${id}/640`,
		is_bot: isBot
	};
}
function absoluteUrl(url) {
	if (url.startsWith("//")) return "https:" + url;
	return /^[a-z][a-z\d+.-]*:/i.test(url) ? url : "https://" + url;
}
function parseTime(timestamp) {
	const time = Date.parse(timestamp);
	return Number.isNaN(time) ? Date.now() : time;
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/elements.ts
var isRecord = (value) => typeof value === "object" && value !== null;
var isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
/**
* h() camelizes attribute names (`render_data` arrives as `renderData`), while the platform fields are snake_case:
* both spellings are read. Nested objects keep their keys.
*/
function snakeAttrs(attrs) {
	const result = { ...attrs };
	for (const [key, value] of Object.entries(attrs)) {
		const snake = key.replace(/[A-Z]/g, (char) => "_" + char.toLowerCase());
		if (snake !== key && !(snake in result)) result[snake] = value;
	}
	return result;
}
var entity = (char) => char === "&" ? "&amp;" : char === "<" ? "&lt;" : char === ">" ? "&gt;" : `&#${char.charCodeAt(0)};`;
var blank = (match) => match.endsWith(" ") ? "&nbsp;" : "";
/**
* Text that markdown shows as it is. QQ shows a backslash escape with its backslash, while an HTML entity comes out
* as the bare character, read as no syntax (2026-10-31); a symbol that makes no syntax shows as it is anyway.
*/
var escapeMarkdown = (text) => text.replace(/([&<>*_~`[\]#$]) ?/g, (match, char) => entity(char) + blank(match)).replace(/^([ \t]*)([-+=]) ?/gm, (match, space, char) => space + entity(char) + blank(match)).replace(/^([ \t]*\d+)([.)]) ?/gm, (match, number, char) => number + entity(char) + blank(match));
var EMBEDDED_TAG = /(<qqbot-at-user\s+id="[^"]*"\s*\/>|<qqbot-at-everyone\s*\/>|<@!?[^>\s]+>|<#[^>\s]+>|<emoji:\d+>)/;
/** Text written for a plain message, as markdown: escaped, except for the tags in it */
var textToMarkdown = (text) => text.split(EMBEDDED_TAG).map((part, i) => i % 2 ? part : escapeMarkdown(part)).join("");
/** The text of a markdown element's children; a `<markdown>` wrapper left in the text is dropped. */
function extractMarkdownText(children) {
	let content = "";
	const paragraph = () => {
		if (content && !content.endsWith("\n")) content += "\n";
	};
	for (const child of children) if (child.type === "text") {
		let text = typeof child.attrs.content === "string" ? child.attrs.content : "";
		while (text.startsWith("<markdown>")) text = text.slice(10);
		while (text.endsWith("</markdown>")) text = text.slice(0, -11);
		content += text;
	} else if (child.type === "br") content += "\n";
	else if (child.type === "p") {
		paragraph();
		content += extractMarkdownText(child.children);
		paragraph();
	} else content += extractMarkdownText(child.children);
	return content;
}
function plainText(children) {
	let content = "";
	for (const child of children) if (child.type === "text") content += typeof child.attrs.content === "string" ? child.attrs.content : "";
	else if (child.type === "br") content += "\n";
	else content += plainText(child.children);
	return content;
}
/** `<button>` / `<qq:button>`: Satori's text, type and href, or the platform's own render_data and action. */
function decodeButton(attrs, label) {
	attrs = snakeAttrs(attrs);
	const action = isRecord(attrs.action) ? attrs.action : {};
	const renderData = isRecord(attrs.render_data) ? attrs.render_data : {};
	const permission = isRecord(attrs.permission) ? attrs.permission : isRecord(action.permission) ? action.permission : void 0;
	const type = attrs.type ?? action.type;
	const link = type === "link" || type === 0;
	const callback = type === "action";
	const text = typeof attrs.text === "string" ? attrs.text : void 0;
	let data = attrs.data ?? action.data;
	if (data === void 0 || data === null || data === "") {
		const id = typeof attrs.id === "string" ? attrs.id : "";
		data = link ? attrs.href ?? "" : callback ? id || text || label : text || label || id;
	}
	const display = renderData.label || label || text || data;
	const button = {
		...typeof attrs.id === "string" ? { id: attrs.id } : {},
		...typeof attrs.group_id === "string" ? { group_id: attrs.group_id } : {},
		render_data: {
			label: String(display || ""),
			visited_label: String(display || ""),
			style: renderData.style ?? (typeof attrs.style === "number" ? attrs.style : 1)
		},
		action: {
			type: typeof type === "number" ? type : link ? 0 : callback ? 1 : 2,
			permission: permission || { type: 2 },
			data: String(data || ""),
			...link ? {} : { enter: true }
		}
	};
	Object.assign(button.action, action);
	Object.assign(button.render_data, renderData);
	if (!button.render_data.label) button.render_data.label = String(button.action.data || "");
	if (!button.render_data.visited_label) button.render_data.visited_label = button.render_data.label;
	if (button.render_data.style === void 0) button.render_data.style = 1;
	return button;
}
function parseMarkdown(value) {
	if (!isRecord(value)) return;
	const markdown = {};
	if (typeof value.content === "string") markdown.content = value.content;
	if (typeof value.custom_template_id === "string") markdown.custom_template_id = value.custom_template_id;
	if (value.params !== void 0) {
		if (!Array.isArray(value.params)) return;
		const params = [];
		for (const param of value.params) {
			if (!isRecord(param) || typeof param.key !== "string" || !isStrings(param.values)) return;
			params.push({
				key: param.key,
				values: param.values
			});
		}
		markdown.params = params;
	}
	if (!markdown.content && !markdown.custom_template_id) return;
	return markdown;
}
function parseButton(value) {
	if (!isRecord(value) || !isRecord(value.render_data) || !isRecord(value.action)) return;
	const { render_data: render, action } = value;
	if (typeof render.label !== "string") return;
	if (typeof action.type !== "number" || typeof action.data !== "string") return;
	if (!isRecord(action.permission) || typeof action.permission.type !== "number") return;
	const permission = { type: action.permission.type };
	if (isStrings(action.permission.specify_user_ids)) permission.specify_user_ids = action.permission.specify_user_ids;
	if (isStrings(action.permission.specify_role_ids)) permission.specify_role_ids = action.permission.specify_role_ids;
	const button = {
		render_data: {
			label: render.label,
			...typeof render.visited_label === "string" ? { visited_label: render.visited_label } : {},
			...typeof render.style === "number" ? { style: render.style } : {}
		},
		action: {
			type: action.type,
			permission,
			data: action.data
		}
	};
	for (const key of [
		"reply",
		"enter",
		"at_bot_show_channel_list"
	]) if (typeof action[key] === "boolean") button.action[key] = action[key];
	for (const key of ["anchor", "click_limit"]) if (typeof action[key] === "number") button.action[key] = action[key];
	if (typeof action.unsupport_tips === "string") button.action.unsupport_tips = action.unsupport_tips;
	if (isRecord(action.modal)) {
		const modal = {};
		for (const key of [
			"content",
			"confirm_text",
			"cancel_text"
		]) if (typeof action.modal[key] === "string") modal[key] = action.modal[key];
		if (Object.keys(modal).length) button.action.modal = modal;
	}
	if (typeof value.id === "string") button.id = value.id;
	if (typeof value.group_id === "string") button.group_id = value.group_id;
	return button;
}
function parseKeyboard(value) {
	if (!isRecord(value)) return;
	const keyboard = {};
	if (typeof value.id === "string") keyboard.id = value.id;
	if (isRecord(value.content) && Array.isArray(value.content.rows)) {
		const rows = [];
		for (const row of value.content.rows) {
			if (!isRecord(row) || !Array.isArray(row.buttons)) return;
			const buttons = [];
			for (const item of row.buttons) {
				const button = parseButton(item);
				if (!button) return;
				buttons.push(button);
			}
			rows.push({ buttons });
		}
		keyboard.content = { rows };
	}
	if (!keyboard.id && !keyboard.content) return;
	return keyboard;
}
function parseStream(value) {
	if (!isRecord(value) || typeof value.state !== "number") return;
	const stream = { state: value.state };
	if (typeof value.id === "string") stream.id = value.id;
	if (typeof value.index === "number") stream.index = value.index;
	if (typeof value.reset === "boolean") stream.reset = value.reset;
	return stream;
}
var autoStreamOf = (attrs, stream) => stream ? void 0 : typeof attrs.stream === "boolean" || attrs.stream === "end" ? attrs.stream : void 0;
function wrapperOf(attrs) {
	for (const value of [attrs.content, attrs.markdown]) if (isRecord(value) && ("markdown" in value || "keyboard" in value || "id" in value || "templateId" in value)) return value;
}
function markdownRequest(markdown, keyboard, stream) {
	return {
		msg_type: MessageType.Markdown,
		markdown,
		...keyboard ? { keyboard } : {},
		...stream ? { stream } : {}
	};
}
var contentOf = (attrs, children) => typeof attrs.content === "string" ? attrs.content : extractMarkdownText(children) || " ";
/** `<qq:json>`: a keyboard template (or full keyboard) on its own */
function parseJson(attrs, children) {
	const stream = parseStream(attrs.stream);
	const wrapper = wrapperOf(attrs);
	const source = wrapper?.keyboard ?? attrs.keyboard;
	const templateId = [
		attrs.id,
		attrs.templateId,
		wrapper?.id,
		wrapper?.templateId,
		source,
		attrs.content
	].find((value) => typeof value === "string") ?? extractMarkdownText(children).trim();
	const keyboard = parseKeyboard(source) || (templateId ? { id: templateId } : void 0);
	if (!keyboard?.id) return;
	return {
		request: {
			msg_type: MessageType.Markdown,
			content: "",
			keyboard,
			...stream ? { stream } : {}
		},
		autoStream: autoStreamOf(attrs, stream)
	};
}
/** `<qq:markdown>`: a markdown template with its params, or plain content */
function parseTemplateMarkdown(attrs, children) {
	const stream = parseStream(attrs.stream);
	const autoStream = autoStreamOf(attrs, stream);
	const wrapper = wrapperOf(attrs);
	const keyboard = parseKeyboard(attrs.keyboard ?? wrapper?.keyboard);
	const direct = parseMarkdown(attrs);
	if (direct?.custom_template_id) return {
		request: markdownRequest(direct, keyboard, stream),
		autoStream
	};
	const source = wrapper?.markdown ?? attrs.markdown;
	if (!source) return {
		request: markdownRequest({ content: contentOf(attrs, children) }, void 0, stream),
		autoStream
	};
	const markdown = parseMarkdown(source);
	if (!markdown?.custom_template_id) return;
	return {
		request: markdownRequest(markdown, keyboard, stream),
		autoStream
	};
}
/** `<qq:rawmarkdown>`: native markdown, optionally with a keyboard */
function parseRawMarkdown(attrs, children) {
	const stream = parseStream(attrs.stream);
	const autoStream = autoStreamOf(attrs, stream);
	const wrapper = wrapperOf(attrs);
	const keyboard = parseKeyboard(attrs.keyboard ?? wrapper?.keyboard);
	const direct = parseMarkdown(attrs);
	if (direct?.content) return {
		request: markdownRequest(direct, keyboard, stream),
		autoStream
	};
	const source = wrapper?.markdown ?? attrs.markdown;
	if (!source) return {
		request: markdownRequest({ content: contentOf(attrs, children) }, keyboard, stream),
		autoStream
	};
	const markdown = parseMarkdown(source);
	if (!markdown?.content) return;
	return {
		request: markdownRequest(markdown, keyboard, stream),
		autoStream
	};
}
function parseCustomElement(element) {
	const { type, children } = element;
	const attrs = snakeAttrs(element.attrs);
	switch (type) {
		case "qq:rawmarkdown-without-keyboard": {
			const stream = parseStream(attrs.stream);
			return {
				request: markdownRequest({ content: contentOf(attrs, children) }, void 0, stream),
				autoStream: autoStreamOf(attrs, stream)
			};
		}
		case "qq:json": return parseJson(attrs, children);
		case "qq:markdown": return parseTemplateMarkdown(attrs, children);
		case "qq:rawmarkdown": return parseRawMarkdown(attrs, children);
	}
}
function arkRequest(ark) {
	return {
		msg_type: MessageType.Ark,
		content: " ",
		ark
	};
}
/**
* `<card>` (packages/plugin-sdk CardAttrs): with a picture the text and image template (24), its subtitle the
* link's host; without one a list (23) of the description linked. Undefined without a title and a link.
*/
function parseCardElement(element) {
	if (element.type !== "card") return;
	const attrs = element.attrs;
	const title = field(attrs, "title");
	const url = field(attrs, "url");
	if (!title || !url) return;
	const desc = field(attrs, "desc") || title;
	const prompt = field(attrs, "prompt") || title;
	const image = field(attrs, "image");
	if (!image) return arkRequest({
		template_id: 23,
		kv: [
			{
				key: "#DESC#",
				value: title
			},
			{
				key: "#PROMPT#",
				value: prompt
			},
			{
				key: "#LIST#",
				obj: [{ obj_kv: [{
					key: "desc",
					value: desc
				}, {
					key: "link",
					value: url
				}] }]
			}
		]
	});
	let host = title;
	try {
		host = new URL(url).host || title;
	} catch {}
	return arkRequest({
		template_id: 24,
		kv: [
			{
				key: "#DESC#",
				value: desc
			},
			{
				key: "#PROMPT#",
				value: prompt
			},
			{
				key: "#TITLE#",
				value: title
			},
			{
				key: "#METADESC#",
				value: desc
			},
			{
				key: "#IMG#",
				value: image
			},
			{
				key: "#LINK#",
				value: url
			},
			{
				key: "#SUBTITLE#",
				value: host
			}
		]
	});
}
var isWebUrl = (src) => /^https?:\/\//i.test(src);
var markdownUrl = (url) => url.replace(/[()\s]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
/**
* `<card>` as markdown, which takes no application, unlike ark templates: the title in bold, linked when there is a
* link, the description, then an image on the web, which QQ markdown sizes as `#<width>px #<height>px`.
*/
function cardMarkdown(attrs, size) {
	const title = field(attrs, "title");
	const url = field(attrs, "url");
	const desc = field(attrs, "desc");
	const image = field(attrs, "image");
	const link = (text) => url ? `[${escapeMarkdown(text)}](${markdownUrl(url)})` : escapeMarkdown(text);
	const lines = [];
	if (title) lines.push(`**${link(title)}**`);
	else if (url) lines.push(link(url));
	if (desc) lines.push(escapeMarkdown(desc));
	if (image && isWebUrl(image)) lines.push(`![${escapeMarkdown(title || "img")}${size ? ` #${size.width}px #${size.height}px` : ""}](${markdownUrl(image)})`);
	return lines.join("\n");
}
function field(source, ...keys) {
	for (const key of keys) if (typeof source[key] === "string") return source[key];
}
function parseArk(value) {
	if (!isRecord(value) || typeof value.template_id !== "number" || !Array.isArray(value.kv)) return;
	const kv = [];
	for (const item of value.kv) {
		if (!isRecord(item) || typeof item.key !== "string") return;
		if (typeof item.value === "string") {
			kv.push({
				key: item.key,
				value: item.value
			});
			continue;
		}
		if (!Array.isArray(item.obj)) return;
		const obj = [];
		for (const entry of item.obj) {
			if (!isRecord(entry) || !Array.isArray(entry.obj_kv)) return;
			const pairs = [];
			for (const pair of entry.obj_kv) {
				if (!isRecord(pair) || typeof pair.key !== "string" || typeof pair.value !== "string") return;
				pairs.push({
					key: pair.key,
					value: pair.value
				});
			}
			obj.push({ obj_kv: pairs });
		}
		kv.push({
			key: item.key,
			obj
		});
	}
	return {
		template_id: value.template_id,
		kv
	};
}
/** `<qq:ark>` with a full ark, or the templates 23 (list), 24 (text and image) and 37 (big image). */
function parseArkElement(element) {
	const { type, children } = element;
	const attrs = snakeAttrs(element.attrs);
	const source = isRecord(attrs.content) ? attrs.content : attrs;
	if (type === "qq:ark24") {
		const values = {
			desc: field(source, "desc"),
			prompt: field(source, "prompt"),
			title: field(source, "title"),
			metaDesc: field(source, "metaDesc", "metadesc"),
			img: field(source, "img"),
			link: field(source, "link"),
			subTitle: field(source, "subTitle", "subtitle")
		};
		if (Object.values(values).some((value) => !value)) return;
		return arkRequest({
			template_id: 24,
			kv: [
				{
					key: "#DESC#",
					value: values.desc
				},
				{
					key: "#PROMPT#",
					value: values.prompt
				},
				{
					key: "#TITLE#",
					value: values.title
				},
				{
					key: "#METADESC#",
					value: values.metaDesc
				},
				{
					key: "#IMG#",
					value: values.img
				},
				{
					key: "#LINK#",
					value: values.link
				},
				{
					key: "#SUBTITLE#",
					value: values.subTitle
				}
			]
		});
	}
	if (type === "qq:ark37") {
		const prompt = field(source, "prompt");
		const title = field(source, "metaTitle", "metatitle", "title");
		const subTitle = field(source, "metaSubTitle", "metasubtitle", "subtitle");
		const cover = field(source, "metaCover", "metacover", "cover");
		const url = field(source, "metaUrl", "metaurl", "url") ?? plainText(children).trim();
		if (!prompt || !title || !subTitle || !cover || !url) return;
		return arkRequest({
			template_id: 37,
			kv: [
				{
					key: "#PROMPT#",
					value: prompt
				},
				{
					key: "#METATITLE#",
					value: title
				},
				{
					key: "#METASUBTITLE#",
					value: subTitle
				},
				{
					key: "#METACOVER#",
					value: cover
				},
				{
					key: "#METAURL#",
					value: url
				}
			]
		});
	}
	if (type === "qq:ark23") {
		const desc = field(source, "desc");
		const prompt = field(source, "prompt");
		if (!desc || !prompt || !Array.isArray(source.list)) return;
		const list = [];
		for (const item of source.list) {
			if (!isRecord(item) || typeof item.desc !== "string" || !item.desc) return;
			list.push({ obj_kv: [{
				key: "desc",
				value: item.desc
			}, ...typeof item.link === "string" && item.link ? [{
				key: "link",
				value: item.link
			}] : []] });
		}
		return arkRequest({
			template_id: 23,
			kv: [
				{
					key: "#DESC#",
					value: desc
				},
				{
					key: "#PROMPT#",
					value: prompt
				},
				{
					key: "#LIST#",
					obj: list
				}
			]
		});
	}
	if (type === "qq:ark") {
		const ark = parseArk(isRecord(attrs.content) ? attrs.content : attrs.ark);
		return ark && arkRequest(ark);
	}
}
var MARKDOWN_DATA_IMAGE = /!\[[^\]\n]*\]\((data:image\/[\w.+-]+;base64,[^)\s]+)\)/g;
/** Markdown with inline `data:` images split around them: those go out as media of their own. */
function splitDataImages(content) {
	const parts = [];
	let last = 0;
	for (const match of content.matchAll(MARKDOWN_DATA_IMAGE)) {
		if (match.index > last) parts.push({
			type: "text",
			content: content.slice(last, match.index)
		});
		parts.push({
			type: "image",
			src: match[1]
		});
		last = match.index + match[0].length;
	}
	if (!parts.length) return;
	if (last < content.length) parts.push({
		type: "text",
		content: content.slice(last)
	});
	return parts;
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/internal.ts
/** Group and C2C endpoints, and those of the bot itself */
var GROUP_ROUTES = {
	"/v2/groups/{channel.id}/messages": { POST: "sendMessage" },
	"/v2/groups/{channel.id}/messages/{message.id}": { DELETE: "deleteMessage" },
	"/v2/users/{user.id}/messages": { POST: "sendPrivateMessage" },
	"/v2/users/{user.id}/messages/{message.id}": { DELETE: "deletePrivateMessage" },
	"/v2/users/{user.id}/files": { POST: ["sendFilePrivate", "completeUploadPrivate"] },
	"/v2/groups/{channel.id}/files": { POST: ["sendFileGuild", "completeUploadGuild"] },
	"/v2/users/{user.id}/upload_prepare": { POST: "uploadPreparePrivate" },
	"/v2/users/{user.id}/upload_part_finish": { POST: "uploadPartFinishPrivate" },
	"/v2/groups/{channel.id}/upload_prepare": { POST: "uploadPrepareGuild" },
	"/v2/groups/{channel.id}/upload_part_finish": { POST: "uploadPartFinishGuild" },
	"/v2/media-images/prepare": { POST: "prepareMediaImage" },
	"/v2/media-images/complete": { POST: "completeMediaImage" },
	"/v2/media-images": { GET: "getMediaImages" },
	"/v2/media-images/{image.id}/delete": { DELETE: "deleteMediaImage" },
	"/gateway": { GET: "getGateway" },
	"/gateway/bot": { GET: "getGatewayBot" },
	"/interactions/{interaction.id}": { PUT: "acknowledgeInteraction" },
	"/v2/groups/{group.openid}/info": { GET: "getGroupInfo" },
	"/v2/groups/{group.openid}/bot_state": { GET: "getBotGroupState" },
	"/v2/groups/{group.openid}/members": { GET: "getGroupMembers" },
	"/v2/groups/{group.openid}/members/{member.openid}": { GET: "getGroupMember" },
	"/v2/groups/{group.openid}/batch_remove_members": { POST: "batchRemoveGroupMembers" },
	"/v2/groups/{group.openid}/member_blacklist": {
		GET: "getGroupMemberBlacklist",
		POST: "modifyGroupMemberBlacklist"
	},
	"/v2/groups/{group.openid}/join_request_list": { GET: "getJoinRequestList" },
	"/v2/groups/{group.openid}/approval_join_request/{member.openid}": { POST: "approveJoinRequest" },
	"/v2/groups/{group.openid}/restrict_chat_setting": {
		GET: "getRestrictChatSetting",
		POST: "setRestrictChatSetting"
	},
	"/v2/groups/join_approval_strategy": {
		GET: "getJoinApprovalStrategyList",
		POST: "createJoinApprovalStrategy"
	},
	"/v2/groups/join_approval_strategy/{strategy.id}": {
		PATCH: "modifyJoinApprovalStrategy",
		DELETE: "deleteJoinApprovalStrategy"
	},
	"/v2/groups/join_approval_strategy/{strategy.id}/execute": { POST: "executeJoinApprovalStrategy" },
	"/v2/groups/join_approval_strategy/{strategy.id}/whitelist_users": { POST: "modifyJoinApprovalStrategyWhitelist" },
	"/v2/menu": {
		GET: "getMenu",
		PUT: "setMenu"
	},
	"/v2/panels": {
		GET: "getPanels",
		POST: "createPanel"
	},
	"/v2/panels/{panel.id}": {
		GET: "getPanel",
		PUT: "modifyPanel",
		DELETE: "deletePanel"
	},
	"/v2/panels/{panel.id}/target": { PUT: "modifyPanelTarget" },
	"/v2/generate_url_link": { POST: "generateUrlLink" }
};
/** Guild endpoints */
var GUILD_ROUTES = {
	"/users/@me": { GET: "getMe" },
	"/users/@me/guilds": { GET: "getGuilds" },
	"/guilds/{guild.id}": { GET: "getGuild" },
	"/guilds/{guild.id}/channels": {
		GET: "getChannels",
		POST: "createGuildChannel"
	},
	"/channels/{channel.id}": {
		GET: "getChannel",
		PATCH: "modifyChannel",
		DELETE: "deleteChannel"
	},
	"/channels/{channel.id}/online_nums": { GET: "getChannelOnlineNums" },
	"/channels/{channel.id}/mic": {
		PUT: "setChannelMic",
		DELETE: "removeChannelMic"
	},
	"/channels/{channel.id}/audio": { POST: "controlChannelAudio" },
	"/guilds/{guild.id}/members": { GET: "getGuildMembers" },
	"/guilds/{guild.id}/roles/{role.id}/members": { GET: "getGuildRoleMembers" },
	"/guilds/{guild.id}/members/{user.id}": {
		GET: "getGuildMember",
		DELETE: "removeGuildMember"
	},
	"/guilds/{guild.id}/roles": {
		GET: "getGuildRoles",
		POST: "createGuildRole"
	},
	"/guilds/{guild.id}/roles/{role.id}": {
		PATCH: "modifyGuildRole",
		DELETE: "removeGuildRole"
	},
	"/guilds/{guild.id}/members/{user.id}/roles/{role.id}": {
		PUT: "addGuildMemberRole",
		DELETE: "removeGuildMemberRole"
	},
	"/channels/{channel.id}/members/{user.id}/permissions": {
		GET: "getChannelMemberPermissions",
		PUT: "modifyChannelMemberPermissions"
	},
	"/channels/{channel.id}/roles/{role.id}/permissions": {
		GET: "getChannelRole",
		PUT: "modifyChannelRole"
	},
	"/channels/{channel.id}/messages/{message.id}": {
		GET: "getMessage",
		DELETE: "deleteMessage"
	},
	"/channels/{channel.id}/messages": { POST: "sendMessage" },
	"/dms/{guild.id}/messages": { POST: "sendDM" },
	"/guilds/{guild.id}/message/setting": { GET: "getMessageSetting" },
	"/users/@me/dms": { POST: "createDMS" },
	"/dms/{guild.id}/messages/{message.id}": { DELETE: "deleteDM" },
	"/guilds/{guild.id}/mute": { PATCH: "muteGuildOrMembers" },
	"/guilds/{guild.id}/members/{user.id}/mute": { PATCH: "muteGuildMember" },
	"/guilds/{guild.id}/announces": { POST: "createGuildAnnounce" },
	"/guilds/{guild.id}/announces/{message.id}": { DELETE: "removeGuildAnnounce" },
	"/channels/{channel.id}/pins/{message.id}": {
		PUT: "createPinsMessage",
		DELETE: "removePinsMessage"
	},
	"/channels/{channel.id}/pins": { GET: "getPinsMessage" },
	"/channels/{channel.id}/schedules": {
		GET: "getSchedules",
		POST: "createSchedule"
	},
	"/channels/{channel.id}/schedules/{schedule.id}": {
		GET: "getSchedule",
		PATCH: "modifySchedule",
		DELETE: "removeSchedule"
	},
	"/channels/{channel.id}/messages/{message.id}/reactions/{type}/{id}": {
		PUT: "createReaction",
		DELETE: "deleteReaction",
		GET: "getReactions"
	},
	"/channels/{channel.id}/threads": {
		GET: "listThreads",
		PUT: "createPost"
	},
	"/channels/{channel.id}/threads/{thread.id}": {
		GET: "getThread",
		DELETE: "removePost"
	},
	"/guilds/{guild.id}/api_permission": { GET: "getGuildApiPermissions" },
	"/guilds/{guild.id}/api_permission/demand": { POST: "createGuildApiPermissionDemand" }
};
function define(api, routes) {
	const internal = {};
	for (const [path, methods] of Object.entries(routes)) for (const [method, names] of Object.entries(methods)) for (const name of [names].flat()) internal[name] = async (...args) => {
		const raw = args.join(", ");
		const url = path.replace(/\{[^}]+\}/g, () => {
			if (!args.length) throw new Error(`${name}: too few arguments for ${path}, received ${raw}`);
			return encodeURIComponent(String(args.shift()));
		});
		const query = method === "GET" || method === "DELETE";
		if (args.length > (query ? 1 : 2)) throw new Error(`${name}: too many arguments for ${path}, received ${raw}`);
		const [first, second] = args;
		return query ? api.request(method, url, void 0, { params: first }) : api.request(method, url, first, { params: second });
	};
	return internal;
}
var groupInternal = (api) => define(api, GROUP_ROUTES);
var guildInternal = (api) => define(api, GUILD_ROUTES);
/**
* Grouped under `group` and `guild` (reachable both from plugins and Satori `/v1/internal/<group>/<method>`),
* with deprecated root methods retained for existing SDK callers.
*/
function officialInternal(api, options) {
	const group = groupInternal(api);
	if (options?.onJoinRequests) {
		const list = group.getJoinRequestList;
		group.getJoinRequestList = async (groupOpenid, params) => {
			const result = await list(groupOpenid, params);
			if (result?.list?.length) options.onJoinRequests(groupOpenid, result.list);
			return result;
		};
	}
	const guild = guildInternal(api);
	return Object.assign({}, guild, {
		sendGuildMessage: guild.sendMessage,
		deleteGuildMessage: guild.deleteMessage
	}, group, {
		group: Object.freeze(group),
		guild: Object.freeze(guild)
	});
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/guildIds.ts
var PREFIX = "qqguild:";
var DIRECT_PREFIX = "private:" + PREFIX;
var isGuildId = (id) => id.startsWith(PREFIX) || id.startsWith(DIRECT_PREFIX);
var guildId = (id) => PREFIX + id;
/** At the public API boundary, guild IDs must be explicit so a group can never become a guild request. */
function rawGuildId(id) {
	if (id.startsWith(DIRECT_PREFIX)) return id.slice(16);
	if (id.startsWith(PREFIX)) return id.slice(8);
	throw new Error(`需要 QQ 频道 ID（qqguild: 前缀）: ${id}`);
}
/** Native payloads and opaque pagination tokens keep Tencent's IDs. */
var rawGuildValue = (id) => isGuildId(id) ? rawGuildId(id) : id;
/** Only standardized identity attributes change; button IDs/data and native payloads are untouched. */
function guildElements(elements, outward, selfId) {
	const change = (id) => outward ? guildId(id) : rawGuildValue(id);
	return elements.map((element) => {
		const attrs = { ...element.attrs };
		if ((element.type === "at" || element.type === "sharp" || element.type === "quote") && typeof attrs.id === "string") {
			if (element.type !== "at" || attrs.id !== selfId) attrs.id = change(attrs.id);
		}
		if (element.type === "passive") {
			for (const key of ["messageId", "eventId"]) if (typeof attrs[key] === "string") attrs[key] = change(attrs[key]);
		}
		return h(element.type, attrs, guildElements(element.children, outward, selfId));
	});
}
/** Turns a native guild resource/event into the unified QQ namespace without changing the bot's own identity. */
function guildResource(value, kind, selfId, guildSelfId) {
	const out = { ...value };
	if (typeof value.id === "string" && !["event", "member"].includes(kind)) out.id = kind === "user" && value.id === guildSelfId ? selfId : kind === "channel" && value.type === Channel.Type.DIRECT ? DIRECT_PREFIX + value.id : guildId(value.id);
	if (kind === "channel" && typeof value.parent_id === "string" && value.parent_id !== "0") out.parent_id = guildId(value.parent_id);
	if (kind === "message" && typeof value.content === "string") out.content = guildElements(h.parse(value.content), true, selfId).join("");
	for (const key of [
		"message",
		"user",
		"channel",
		"guild",
		"member",
		"operator",
		"quote"
	]) {
		if (!value[key] || typeof value[key] !== "object") continue;
		const childKind = key === "operator" ? "user" : key === "quote" ? "message" : key;
		out[key] = guildResource(value[key], childKind, selfId, guildSelfId);
	}
	if (value.referrer && typeof value.referrer === "object") {
		out.referrer = { ...value.referrer };
		for (const key of ["msg_id", "event_id"]) if (typeof out.referrer[key] === "string") out.referrer[key] = guildId(out.referrer[key]);
	}
	return out;
}
//#endregion
//#region src/common/image-size/lib/types/utils.ts
var decoder = new TextDecoder();
var toUTF8String = (input, start = 0, end = input.length) => decoder.decode(input.slice(start, end));
var toHexString = (input, start = 0, end = input.length) => input.slice(start, end).reduce((memo, i) => memo + `0${i.toString(16)}`.slice(-2), "");
var getView = (input, offset) => new DataView(input.buffer, input.byteOffset + offset);
var readInt16LE = (input, offset = 0) => getView(input, offset).getInt16(0, true);
var readUInt16BE = (input, offset = 0) => getView(input, offset).getUint16(0, false);
var readUInt16LE = (input, offset = 0) => getView(input, offset).getUint16(0, true);
var readUInt24LE = (input, offset = 0) => {
	const view = getView(input, offset);
	return view.getUint16(0, true) + (view.getUint8(2) << 16);
};
var readInt32LE = (input, offset = 0) => getView(input, offset).getInt32(0, true);
var readUInt32BE = (input, offset = 0) => getView(input, offset).getUint32(0, false);
var readUInt32LE = (input, offset = 0) => getView(input, offset).getUint32(0, true);
var readUInt64 = (input, offset, isBigEndian) => getView(input, offset).getBigUint64(0, !isBigEndian);
var methods = {
	readUInt16BE,
	readUInt16LE,
	readUInt32BE,
	readUInt32LE
};
function readUInt(input, bits, offset = 0, isBigEndian = false) {
	return methods[`readUInt${bits}${isBigEndian ? "BE" : "LE"}`](input, offset);
}
function readBox(input, offset) {
	if (input.length - offset < 4) return;
	const boxSize = readUInt32BE(input, offset);
	if (input.length - offset < boxSize) return;
	return {
		name: toUTF8String(input, 4 + offset, 8 + offset),
		offset,
		size: boxSize
	};
}
function findBox(input, boxName, currentOffset) {
	while (currentOffset < input.length) {
		const box = readBox(input, currentOffset);
		if (!box) break;
		if (box.name === boxName) return box;
		currentOffset += box.size > 0 ? box.size : 8;
	}
}
//#endregion
//#region src/common/image-size/lib/types/bmp.ts
var BMP = {
	validate: (input) => toUTF8String(input, 0, 2) === "BM",
	calculate: (input) => ({
		height: Math.abs(readInt32LE(input, 22)),
		width: readUInt32LE(input, 18)
	})
};
//#endregion
//#region src/common/image-size/lib/types/ico.ts
var TYPE_ICON = 1;
/**
* ICON Header
*
* | Offset | Size | Purpose |
* | 0	    | 2    | Reserved. Must always be 0.  |
* | 2      | 2    | Image type: 1 for icon (.ICO) image, 2 for cursor (.CUR) image. Other values are invalid. |
* | 4      | 2    | Number of images in the file. |
*
*/
var SIZE_HEADER$1 = 6;
/**
* Image Entry
*
* | Offset | Size | Purpose |
* | 0	    | 1    | Image width in pixels. Can be any number between 0 and 255. Value 0 means width is 256 pixels. |
* | 1      | 1    | Image height in pixels. Can be any number between 0 and 255. Value 0 means height is 256 pixels. |
* | 2      | 1    | Number of colors in the color palette. Should be 0 if the image does not use a color palette. |
* | 3      | 1    | Reserved. Should be 0. |
* | 4      | 2    | ICO format: Color planes. Should be 0 or 1. |
* |        |      | CUR format: The horizontal coordinates of the hotspot in number of pixels from the left. |
* | 6      | 2    | ICO format: Bits per pixel. |
* |        |      | CUR format: The vertical coordinates of the hotspot in number of pixels from the top. |
* | 8      | 4    | The size of the image's data in bytes |
* | 12     | 4    | The offset of BMP or PNG data from the beginning of the ICO/CUR file |
*
*/
var SIZE_IMAGE_ENTRY = 16;
function getSizeFromOffset(input, offset) {
	const value = input[offset];
	return value === 0 ? 256 : value;
}
function getImageSize$1(input, imageIndex) {
	const offset = SIZE_HEADER$1 + imageIndex * SIZE_IMAGE_ENTRY;
	return {
		height: getSizeFromOffset(input, offset + 1),
		width: getSizeFromOffset(input, offset)
	};
}
var ICO = {
	validate(input) {
		const reserved = readUInt16LE(input, 0);
		const imageCount = readUInt16LE(input, 4);
		if (reserved !== 0 || imageCount === 0) return false;
		return readUInt16LE(input, 2) === TYPE_ICON;
	},
	calculate(input) {
		const nbImages = readUInt16LE(input, 4);
		const imageSize = getImageSize$1(input, 0);
		if (nbImages === 1) return imageSize;
		const images = [];
		for (let imageIndex = 0; imageIndex < nbImages; imageIndex += 1) images.push(getImageSize$1(input, imageIndex));
		return {
			width: imageSize.width,
			height: imageSize.height,
			images
		};
	}
};
//#endregion
//#region src/common/image-size/lib/types/cur.ts
var TYPE_CURSOR = 2;
var CUR = {
	validate(input) {
		const reserved = readUInt16LE(input, 0);
		const imageCount = readUInt16LE(input, 4);
		if (reserved !== 0 || imageCount === 0) return false;
		return readUInt16LE(input, 2) === TYPE_CURSOR;
	},
	calculate: (input) => ICO.calculate(input)
};
//#endregion
//#region src/common/image-size/lib/types/dds.ts
var DDS = {
	validate: (input) => readUInt32LE(input, 0) === 542327876,
	calculate: (input) => ({
		height: readUInt32LE(input, 12),
		width: readUInt32LE(input, 16)
	})
};
//#endregion
//#region src/common/image-size/lib/types/gif.ts
var gifRegexp = /^GIF8[79]a/;
var GIF = {
	validate: (input) => gifRegexp.test(toUTF8String(input, 0, 6)),
	calculate: (input) => ({
		height: readUInt16LE(input, 8),
		width: readUInt16LE(input, 6)
	})
};
//#endregion
//#region src/common/image-size/lib/types/heif.ts
var brandMap = {
	avif: "avif",
	mif1: "heif",
	msf1: "heif",
	heic: "heic",
	heix: "heic",
	hevc: "heic",
	hevx: "heic"
};
var HEIF = {
	validate(input) {
		if (toUTF8String(input, 4, 8) !== "ftyp") return false;
		const ftypBox = findBox(input, "ftyp", 0);
		if (!ftypBox) return false;
		return toUTF8String(input, ftypBox.offset + 8, ftypBox.offset + 12) in brandMap;
	},
	calculate(input) {
		const metaBox = findBox(input, "meta", 0);
		const iprpBox = metaBox && findBox(input, "iprp", metaBox.offset + 12);
		const ipcoBox = iprpBox && findBox(input, "ipco", iprpBox.offset + 8);
		if (!ipcoBox) throw new TypeError("Invalid HEIF, no ipco box found");
		const type = toUTF8String(input, 8, 12);
		const images = [];
		let currentOffset = ipcoBox.offset + 8;
		while (currentOffset < ipcoBox.offset + ipcoBox.size) {
			const ispeBox = findBox(input, "ispe", currentOffset);
			if (!ispeBox) break;
			const rawWidth = readUInt32BE(input, ispeBox.offset + 12);
			const rawHeight = readUInt32BE(input, ispeBox.offset + 16);
			const clapBox = findBox(input, "clap", currentOffset);
			let width = rawWidth;
			let height = rawHeight;
			if (clapBox && clapBox.offset < ipcoBox.offset + ipcoBox.size) width = rawWidth - readUInt32BE(input, clapBox.offset + 12);
			images.push({
				height,
				width
			});
			currentOffset = ispeBox.offset + ispeBox.size;
		}
		if (images.length === 0) throw new TypeError("Invalid HEIF, no sizes found");
		return {
			width: images[0].width,
			height: images[0].height,
			type,
			...images.length > 1 ? { images } : {}
		};
	}
};
//#endregion
//#region src/common/image-size/lib/types/icns.ts
/**
* ICNS Header
*
* | Offset | Size | Purpose                                                |
* | 0	    | 4    | Magic literal, must be "icns" (0x69, 0x63, 0x6e, 0x73) |
* | 4      | 4    | Length of file, in bytes, msb first.                   |
*
*/
var SIZE_HEADER = 8;
var FILE_LENGTH_OFFSET = 4;
/**
* Image Entry
*
* | Offset | Size | Purpose                                                          |
* | 0	    | 4    | Icon type, see OSType below.                                     |
* | 4      | 4    | Length of data, in bytes (including type and length), msb first. |
* | 8      | n    | Icon data                                                        |
*/
var ENTRY_LENGTH_OFFSET = 4;
var ICON_TYPE_SIZE = {
	ICON: 32,
	"ICN#": 32,
	"icm#": 16,
	icm4: 16,
	icm8: 16,
	"ics#": 16,
	ics4: 16,
	ics8: 16,
	is32: 16,
	s8mk: 16,
	icp4: 16,
	icl4: 32,
	icl8: 32,
	il32: 32,
	l8mk: 32,
	icp5: 32,
	ic11: 32,
	ich4: 48,
	ich8: 48,
	ih32: 48,
	h8mk: 48,
	icp6: 64,
	ic12: 32,
	it32: 128,
	t8mk: 128,
	ic07: 128,
	ic08: 256,
	ic13: 256,
	ic09: 512,
	ic14: 512,
	ic10: 1024
};
function readImageHeader(input, imageOffset) {
	const imageLengthOffset = imageOffset + ENTRY_LENGTH_OFFSET;
	return [toUTF8String(input, imageOffset, imageLengthOffset), readUInt32BE(input, imageLengthOffset)];
}
function getImageSize(type) {
	const size = ICON_TYPE_SIZE[type];
	return {
		width: size,
		height: size,
		type
	};
}
var ICNS = {
	validate: (input) => toUTF8String(input, 0, 4) === "icns",
	calculate(input) {
		const inputLength = input.length;
		const fileLength = readUInt32BE(input, FILE_LENGTH_OFFSET);
		let imageOffset = SIZE_HEADER;
		const images = [];
		while (imageOffset < fileLength && imageOffset < inputLength) {
			const imageHeader = readImageHeader(input, imageOffset);
			const imageSize = getImageSize(imageHeader[0]);
			images.push(imageSize);
			imageOffset += imageHeader[1];
		}
		if (images.length === 0) throw new TypeError("Invalid ICNS, no sizes found");
		return {
			width: images[0].width,
			height: images[0].height,
			...images.length > 1 ? { images } : {}
		};
	}
};
//#endregion
//#region src/common/image-size/lib/types/j2c.ts
var J2C = {
	validate: (input) => readUInt32BE(input, 0) === 4283432785,
	calculate: (input) => ({
		height: readUInt32BE(input, 12),
		width: readUInt32BE(input, 8)
	})
};
//#endregion
//#region src/common/image-size/lib/types/jp2.ts
var JP2 = {
	validate(input) {
		if (toUTF8String(input, 4, 8) !== "jP  ") return false;
		const ftypBox = findBox(input, "ftyp", 0);
		if (!ftypBox) return false;
		return toUTF8String(input, ftypBox.offset + 8, ftypBox.offset + 12) === "jp2 ";
	},
	calculate(input) {
		const jp2hBox = findBox(input, "jp2h", 0);
		const ihdrBox = jp2hBox && findBox(input, "ihdr", jp2hBox.offset + 8);
		if (ihdrBox) return {
			height: readUInt32BE(input, ihdrBox.offset + 8),
			width: readUInt32BE(input, ihdrBox.offset + 12)
		};
		throw new TypeError("Unsupported JPEG 2000 format");
	}
};
//#endregion
//#region src/common/image-size/lib/types/jpg.ts
var EXIF_MARKER = "45786966";
var APP1_DATA_SIZE_BYTES = 2;
var EXIF_HEADER_BYTES = 6;
var BIG_ENDIAN_BYTE_ALIGN = "4d4d";
var LITTLE_ENDIAN_BYTE_ALIGN = "4949";
var IDF_ENTRY_BYTES = 12;
function isEXIF(input) {
	return toHexString(input, 2, 6) === EXIF_MARKER;
}
function extractSize(input, index) {
	return {
		height: readUInt16BE(input, index),
		width: readUInt16BE(input, index + 2)
	};
}
function extractOrientation(exifBlock, isBigEndian) {
	const idfDirectoryEntries = readUInt(exifBlock, 16, 14, isBigEndian);
	for (let directoryEntryNumber = 0; directoryEntryNumber < idfDirectoryEntries; directoryEntryNumber++) {
		const start = 16 + directoryEntryNumber * IDF_ENTRY_BYTES;
		const end = start + IDF_ENTRY_BYTES;
		if (start > exifBlock.length) return;
		const block = exifBlock.slice(start, end);
		if (block.length < IDF_ENTRY_BYTES) return;
		if (readUInt(block, 16, 0, isBigEndian) === 274) {
			if (readUInt(block, 16, 2, isBigEndian) !== 3) return;
			if (readUInt(block, 32, 4, isBigEndian) !== 1) return;
			return readUInt(block, 16, 8, isBigEndian);
		}
	}
}
function validateExifBlock(input, index) {
	const exifBlock = input.slice(APP1_DATA_SIZE_BYTES, index);
	const byteAlign = toHexString(exifBlock, EXIF_HEADER_BYTES, 8);
	const isBigEndian = byteAlign === BIG_ENDIAN_BYTE_ALIGN;
	if (isBigEndian || byteAlign === LITTLE_ENDIAN_BYTE_ALIGN) return extractOrientation(exifBlock, isBigEndian);
}
function validateInput(input, index) {
	if (index > input.length) throw new TypeError("Corrupt JPG, exceeded buffer limits");
}
var JPG = {
	validate: (input) => toHexString(input, 0, 2) === "ffd8",
	calculate(_input) {
		let input = _input.slice(4);
		let orientation;
		let next;
		while (input.length) {
			const i = readUInt16BE(input, 0);
			validateInput(input, i);
			if (input[i] !== 255) {
				input = input.slice(1);
				continue;
			}
			if (isEXIF(input)) orientation = validateExifBlock(input, i);
			next = input[i + 1];
			if (next === 192 || next === 193 || next === 194) {
				const size = extractSize(input, i + 5);
				if (!orientation) return size;
				return {
					height: size.height,
					orientation,
					width: size.width
				};
			}
			input = input.slice(i + 2);
		}
		throw new TypeError("Invalid JPG, no size found");
	}
};
//#endregion
//#region src/common/image-size/lib/utils/bit-reader.ts
/** This class helps read Uint8Array bit-by-bit */
var BitReader = class {
	input;
	endianness;
	byteOffset = 2;
	bitOffset = 0;
	constructor(input, endianness) {
		this.input = input;
		this.endianness = endianness;
	}
	/** Reads a specified number of bits, and move the offset */
	getBits(length = 1) {
		let result = 0;
		let bitsRead = 0;
		while (bitsRead < length) {
			if (this.byteOffset >= this.input.length) throw new Error("Reached end of input");
			const currentByte = this.input[this.byteOffset];
			const bitsLeft = 8 - this.bitOffset;
			const bitsToRead = Math.min(length - bitsRead, bitsLeft);
			if (this.endianness === "little-endian") {
				const mask = (1 << bitsToRead) - 1;
				const bits = currentByte >> this.bitOffset & mask;
				result |= bits << bitsRead;
			} else {
				const bits = (currentByte & (1 << bitsToRead) - 1 << 8 - this.bitOffset - bitsToRead) >> 8 - this.bitOffset - bitsToRead;
				result = result << bitsToRead | bits;
			}
			bitsRead += bitsToRead;
			this.bitOffset += bitsToRead;
			if (this.bitOffset === 8) {
				this.byteOffset++;
				this.bitOffset = 0;
			}
		}
		return result;
	}
};
//#endregion
//#region src/common/image-size/lib/types/jxl-stream.ts
function calculateImageDimension(reader, isSmallImage) {
	if (isSmallImage) return 8 * (1 + reader.getBits(5));
	const extraBits = [
		9,
		13,
		18,
		30
	][reader.getBits(2)];
	return 1 + reader.getBits(extraBits);
}
function calculateImageWidth(reader, isSmallImage, widthMode, height) {
	if (isSmallImage && widthMode === 0) return 8 * (1 + reader.getBits(5));
	if (widthMode === 0) return calculateImageDimension(reader, false);
	return Math.floor(height * [
		1,
		1.2,
		4 / 3,
		1.5,
		16 / 9,
		5 / 4,
		2
	][widthMode - 1]);
}
var JXLStream = {
	validate: (input) => {
		return toHexString(input, 0, 2) === "ff0a";
	},
	calculate(input) {
		const reader = new BitReader(input, "little-endian");
		const isSmallImage = reader.getBits(1) === 1;
		const height = calculateImageDimension(reader, isSmallImage);
		return {
			width: calculateImageWidth(reader, isSmallImage, reader.getBits(3), height),
			height
		};
	}
};
//#endregion
//#region src/common/image-size/lib/types/jxl.ts
/** Extracts the codestream from a containerized JPEG XL image */
function extractCodestream(input) {
	const jxlcBox = findBox(input, "jxlc", 0);
	if (jxlcBox) return input.slice(jxlcBox.offset + 8, jxlcBox.offset + jxlcBox.size);
	const partialStreams = extractPartialStreams(input);
	if (partialStreams.length > 0) return concatenateCodestreams(partialStreams);
}
/** Extracts partial codestreams from jxlp boxes */
function extractPartialStreams(input) {
	const partialStreams = [];
	let offset = 0;
	while (offset < input.length) {
		const jxlpBox = findBox(input, "jxlp", offset);
		if (!jxlpBox) break;
		partialStreams.push(input.slice(jxlpBox.offset + 12, jxlpBox.offset + jxlpBox.size));
		offset = jxlpBox.offset + jxlpBox.size;
	}
	return partialStreams;
}
/** Concatenates partial codestreams into a single codestream */
function concatenateCodestreams(partialCodestreams) {
	const totalLength = partialCodestreams.reduce((acc, curr) => acc + curr.length, 0);
	const codestream = new Uint8Array(totalLength);
	let position = 0;
	for (const partial of partialCodestreams) {
		codestream.set(partial, position);
		position += partial.length;
	}
	return codestream;
}
var JXL = {
	validate: (input) => {
		if (toUTF8String(input, 4, 8) !== "JXL ") return false;
		const ftypBox = findBox(input, "ftyp", 0);
		if (!ftypBox) return false;
		return toUTF8String(input, ftypBox.offset + 8, ftypBox.offset + 12) === "jxl ";
	},
	calculate(input) {
		const codestream = extractCodestream(input);
		if (codestream) return JXLStream.calculate(codestream);
		throw new Error("No codestream found in JXL container");
	}
};
//#endregion
//#region src/common/image-size/lib/types/ktx.ts
var KTX = {
	validate: (input) => {
		const signature = toUTF8String(input, 1, 7);
		return ["KTX 11", "KTX 20"].includes(signature);
	},
	calculate: (input) => {
		const type = input[5] === 49 ? "ktx" : "ktx2";
		const offset = type === "ktx" ? 36 : 20;
		return {
			height: readUInt32LE(input, offset + 4),
			width: readUInt32LE(input, offset),
			type
		};
	}
};
//#endregion
//#region src/common/image-size/lib/types/png.ts
var pngSignature = "PNG\r\n\n";
var pngImageHeaderChunkName = "IHDR";
var pngFriedChunkName = "CgBI";
var PNG = {
	validate(input) {
		if (pngSignature === toUTF8String(input, 1, 8)) {
			let chunkName = toUTF8String(input, 12, 16);
			if (chunkName === pngFriedChunkName) chunkName = toUTF8String(input, 28, 32);
			if (chunkName !== pngImageHeaderChunkName) throw new TypeError("Invalid PNG");
			return true;
		}
		return false;
	},
	calculate(input) {
		if (toUTF8String(input, 12, 16) === pngFriedChunkName) return {
			height: readUInt32BE(input, 36),
			width: readUInt32BE(input, 32)
		};
		return {
			height: readUInt32BE(input, 20),
			width: readUInt32BE(input, 16)
		};
	}
};
//#endregion
//#region src/common/image-size/lib/types/pnm.ts
var PNMTypes = {
	P1: "pbm/ascii",
	P2: "pgm/ascii",
	P3: "ppm/ascii",
	P4: "pbm",
	P5: "pgm",
	P6: "ppm",
	P7: "pam",
	PF: "pfm"
};
var handlers = {
	default: (lines) => {
		let dimensions = [];
		while (lines.length > 0) {
			const line = lines.shift();
			if (line[0] === "#") continue;
			dimensions = line.split(" ");
			break;
		}
		if (dimensions.length === 2) return {
			height: Number.parseInt(dimensions[1], 10),
			width: Number.parseInt(dimensions[0], 10)
		};
		throw new TypeError("Invalid PNM");
	},
	pam: (lines) => {
		const size = {};
		while (lines.length > 0) {
			const line = lines.shift();
			if (line.length > 16 || line.charCodeAt(0) > 128) continue;
			const [key, value] = line.split(" ");
			if (key && value) size[key.toLowerCase()] = Number.parseInt(value, 10);
			if (size.height && size.width) break;
		}
		if (size.height && size.width) return {
			height: size.height,
			width: size.width
		};
		throw new TypeError("Invalid PAM");
	}
};
var PNM = {
	validate: (input) => toUTF8String(input, 0, 2) in PNMTypes,
	calculate(input) {
		const type = PNMTypes[toUTF8String(input, 0, 2)];
		const lines = toUTF8String(input, 3).split(/[\r\n]+/);
		return (handlers[type] || handlers.default)(lines);
	}
};
//#endregion
//#region src/common/image-size/lib/types/psd.ts
var PSD = {
	validate: (input) => toUTF8String(input, 0, 4) === "8BPS",
	calculate: (input) => ({
		height: readUInt32BE(input, 14),
		width: readUInt32BE(input, 18)
	})
};
//#endregion
//#region src/common/image-size/lib/types/svg.ts
var svgReg = /<svg\s([^>"']|"[^"]*"|'[^']*')*>/;
var extractorRegExps = {
	height: /\sheight=(['"])([^%]+?)\1/,
	root: svgReg,
	viewbox: /\sviewBox=(['"])(.+?)\1/i,
	width: /\swidth=(['"])([^%]+?)\1/
};
var INCH_CM = 2.54;
var units = {
	in: 96,
	cm: 96 / INCH_CM,
	em: 16,
	ex: 8,
	m: 96 / INCH_CM * 100,
	mm: 96 / INCH_CM / 10,
	pc: 96 / 72 / 12,
	pt: 96 / 72,
	px: 1
};
var unitsReg = new RegExp(`^([0-9.]+(?:e\\d+)?)(${Object.keys(units).join("|")})?$`);
function parseLength(len) {
	const m = unitsReg.exec(len);
	if (!m) return;
	return Math.round(Number(m[1]) * (units[m[2]] || 1));
}
function parseViewbox(viewbox) {
	const bounds = viewbox.split(" ");
	return {
		height: parseLength(bounds[3]),
		width: parseLength(bounds[2])
	};
}
function parseAttributes(root) {
	const width = root.match(extractorRegExps.width);
	const height = root.match(extractorRegExps.height);
	const viewbox = root.match(extractorRegExps.viewbox);
	return {
		height: height && parseLength(height[2]),
		viewbox: viewbox && parseViewbox(viewbox[2]),
		width: width && parseLength(width[2])
	};
}
function calculateByDimensions(attrs) {
	return {
		height: attrs.height,
		width: attrs.width
	};
}
function calculateByViewbox(attrs, viewbox) {
	const ratio = viewbox.width / viewbox.height;
	if (attrs.width) return {
		height: Math.floor(attrs.width / ratio),
		width: attrs.width
	};
	if (attrs.height) return {
		height: attrs.height,
		width: Math.floor(attrs.height * ratio)
	};
	return {
		height: viewbox.height,
		width: viewbox.width
	};
}
var SVG = {
	validate: (input) => svgReg.test(toUTF8String(input, 0, 1e3)),
	calculate(input) {
		const root = toUTF8String(input).match(extractorRegExps.root);
		if (root) {
			const attrs = parseAttributes(root[0]);
			if (attrs.width && attrs.height) return calculateByDimensions(attrs);
			if (attrs.viewbox) return calculateByViewbox(attrs, attrs.viewbox);
		}
		throw new TypeError("Invalid SVG");
	}
};
//#endregion
//#region src/common/image-size/lib/types/tga.ts
var TGA = {
	validate(input) {
		return readUInt16LE(input, 0) === 0 && readUInt16LE(input, 4) === 0;
	},
	calculate(input) {
		return {
			height: readUInt16LE(input, 14),
			width: readUInt16LE(input, 12)
		};
	}
};
//#endregion
//#region src/common/image-size/lib/types/tiff.ts
var CONSTANTS = {
	TAG: {
		WIDTH: 256,
		HEIGHT: 257,
		COMPRESSION: 259
	},
	TYPE: {
		SHORT: 3,
		LONG: 4,
		LONG8: 16
	},
	ENTRY_SIZE: {
		STANDARD: 12,
		BIG: 20
	},
	COUNT_SIZE: {
		STANDARD: 2,
		BIG: 8
	}
};
function readIFD(input, { isBigEndian, isBigTiff }) {
	const ifdOffset = isBigTiff ? Number(readUInt64(input, 8, isBigEndian)) : readUInt(input, 32, 4, isBigEndian);
	const entryCountSize = isBigTiff ? CONSTANTS.COUNT_SIZE.BIG : CONSTANTS.COUNT_SIZE.STANDARD;
	return input.slice(ifdOffset + entryCountSize);
}
function readTagValue(input, type, offset, isBigEndian) {
	switch (type) {
		case CONSTANTS.TYPE.SHORT: return readUInt(input, 16, offset, isBigEndian);
		case CONSTANTS.TYPE.LONG: return readUInt(input, 32, offset, isBigEndian);
		case CONSTANTS.TYPE.LONG8: {
			const value = Number(readUInt64(input, offset, isBigEndian));
			if (value > Number.MAX_SAFE_INTEGER) throw new TypeError("Value too large");
			return value;
		}
		default: return 0;
	}
}
function nextTag(input, isBigTiff) {
	const entrySize = isBigTiff ? CONSTANTS.ENTRY_SIZE.BIG : CONSTANTS.ENTRY_SIZE.STANDARD;
	if (input.length > entrySize) return input.slice(entrySize);
}
function extractTags(input, { isBigEndian, isBigTiff }) {
	const tags = {};
	let temp = input;
	while (temp?.length) {
		const code = readUInt(temp, 16, 0, isBigEndian);
		const type = readUInt(temp, 16, 2, isBigEndian);
		const length = isBigTiff ? Number(readUInt64(temp, 4, isBigEndian)) : readUInt(temp, 32, 4, isBigEndian);
		if (code === 0) break;
		if (length === 1 && (type === CONSTANTS.TYPE.SHORT || type === CONSTANTS.TYPE.LONG || isBigTiff && type === CONSTANTS.TYPE.LONG8)) tags[code] = readTagValue(temp, type, isBigTiff ? 12 : 8, isBigEndian);
		temp = nextTag(temp, isBigTiff);
	}
	return tags;
}
function determineFormat(input) {
	const signature = toUTF8String(input, 0, 2);
	const version = readUInt(input, 16, 2, signature === "MM");
	return {
		isBigEndian: signature === "MM",
		isBigTiff: version === 43
	};
}
function validateBigTIFFHeader(input, isBigEndian) {
	const byteSize = readUInt(input, 16, 4, isBigEndian);
	const reserved = readUInt(input, 16, 6, isBigEndian);
	if (byteSize !== 8 || reserved !== 0) throw new TypeError("Invalid BigTIFF header");
}
var signatures = /* @__PURE__ */ new Set([
	"49492a00",
	"4d4d002a",
	"49492b00",
	"4d4d002b"
]);
var TIFF = {
	validate: (input) => {
		const signature = toHexString(input, 0, 4);
		return signatures.has(signature);
	},
	calculate(input) {
		const format = determineFormat(input);
		if (format.isBigTiff) validateBigTIFFHeader(input, format.isBigEndian);
		const tags = extractTags(readIFD(input, format), format);
		const info = {
			height: tags[CONSTANTS.TAG.HEIGHT],
			width: tags[CONSTANTS.TAG.WIDTH],
			type: format.isBigTiff ? "bigtiff" : "tiff"
		};
		if (tags[CONSTANTS.TAG.COMPRESSION]) info.compression = tags[CONSTANTS.TAG.COMPRESSION];
		if (!info.width || !info.height) throw new TypeError("Invalid Tiff. Missing tags");
		return info;
	}
};
//#endregion
//#region src/common/image-size/lib/types/webp.ts
function calculateExtended(input) {
	return {
		height: 1 + readUInt24LE(input, 7),
		width: 1 + readUInt24LE(input, 4)
	};
}
function calculateLossless(input) {
	return {
		height: 1 + ((input[4] & 15) << 10 | input[3] << 2 | (input[2] & 192) >> 6),
		width: 1 + ((input[2] & 63) << 8 | input[1])
	};
}
function calculateLossy(input) {
	return {
		height: readInt16LE(input, 8) & 16383,
		width: readInt16LE(input, 6) & 16383
	};
}
//#endregion
//#region src/common/image-size/lib/types/index.ts
var typeHandlers = /* @__PURE__ */ new Map([
	["bmp", BMP],
	["cur", CUR],
	["dds", DDS],
	["gif", GIF],
	["heif", HEIF],
	["icns", ICNS],
	["ico", ICO],
	["j2c", J2C],
	["jp2", JP2],
	["jpg", JPG],
	["jxl", JXL],
	["jxl-stream", JXLStream],
	["ktx", KTX],
	["png", PNG],
	["pnm", PNM],
	["psd", PSD],
	["svg", SVG],
	["tga", TGA],
	["tiff", TIFF],
	["webp", {
		validate(input) {
			const riffHeader = "RIFF" === toUTF8String(input, 0, 4);
			const webpHeader = "WEBP" === toUTF8String(input, 8, 12);
			const vp8Header = "VP8" === toUTF8String(input, 12, 15);
			return riffHeader && webpHeader && vp8Header;
		},
		calculate(_input) {
			const chunkHeader = toUTF8String(_input, 12, 16);
			const input = _input.slice(20, 30);
			if (chunkHeader === "VP8X") {
				const extendedHeader = input[0];
				const validStart = (extendedHeader & 192) === 0;
				const validEnd = (extendedHeader & 1) === 0;
				if (validStart && validEnd) return calculateExtended(input);
				throw new TypeError("Invalid WebP");
			}
			if (chunkHeader === "VP8 " && input[0] !== 47) return calculateLossy(input);
			const signature = toHexString(input, 3, 6);
			if (chunkHeader === "VP8L" && signature !== "9d012a") return calculateLossless(input);
			throw new TypeError("Invalid WebP");
		}
	}]
]);
var types = Array.from(typeHandlers.keys());
//#endregion
//#region src/common/image-size/lib/detector.ts
var firstBytes = /* @__PURE__ */ new Map([
	[0, "heif"],
	[56, "psd"],
	[66, "bmp"],
	[68, "dds"],
	[71, "gif"],
	[73, "tiff"],
	[77, "tiff"],
	[82, "webp"],
	[105, "icns"],
	[137, "png"],
	[255, "jpg"]
]);
function detector(input) {
	const byte = input[0];
	const type = firstBytes.get(byte);
	if (type && typeHandlers.get(type).validate(input)) return type;
	return types.find((type) => typeHandlers.get(type).validate(input));
}
//#endregion
//#region src/common/image-size/lib/lookup.ts
var globalOptions = { disabledTypes: [] };
/**
* Return size information based on an Uint8Array
*
* @param {Uint8Array} input
* @returns {ISizeCalculationResult}
*/
function imageSize(input) {
	const type = detector(input);
	if (typeof type !== "undefined") {
		if (globalOptions.disabledTypes.indexOf(type) > -1) throw new TypeError(`disabled file type: ${type}`);
		const size = typeHandlers.get(type).calculate(input);
		if (size !== void 0) {
			size.type = size.type ?? type;
			if (size.images && size.images.length > 1) {
				const largestImage = size.images.reduce((largest, current) => {
					return current.width * current.height > largest.width * largest.height ? current : largest;
				}, size.images[0]);
				size.width = largestImage.width;
				size.height = largestImage.height;
			}
			return size;
		}
	}
	throw new TypeError(`unsupported file type: ${type}`);
}
var disableTypes = (types) => {
	globalOptions.disabledTypes = types;
};
//#endregion
//#region src/common/image-size/lib/index.ts
var lib_exports = /* @__PURE__ */ __exportAll({
	default: () => imageSize,
	disableTypes: () => disableTypes,
	imageSize: () => imageSize,
	types: () => types
});
//#endregion
//#region src/plugin/internal/protocol/qq-official/media.ts
var FILE_DATA_LIMIT = 5242880;
var MD5_10M_SIZE = 10002432;
/** The platform could not download the URL it was given */
var DOWNLOAD_FAILED = 850026;
/** upload_part_finish: a transient error of the storage channel */
var PART_RETRYABLE = 40093001;
/**
* Uploads one medium for a group (`/v2/groups/<openid>`) or a user (`/v2/users/<openid>`) and returns its
* `file_info`. A remote URL is handed to the platform to fetch, falling back to sending the bytes.
*/
async function uploadMedia(ctx, api, base, type, src, name) {
	if (/^https?:\/\//i.test(src) && type !== FileType.Audio) try {
		return (await api.request("POST", `${base}/files`, {
			file_type: type,
			url: src,
			srv_send_msg: false
		})).file_info;
	} catch (e) {
		if (!(e instanceof ApiError) || e.code !== DOWNLOAD_FAILED) throw e;
	}
	const media = await loadMedia(src);
	if (type === FileType.Audio) media.data = await toSilk(ctx, media.data);
	const fileName = name || media.name;
	if (media.data.length <= FILE_DATA_LIMIT) return (await api.request("POST", `${base}/files`, {
		file_type: type,
		file_data: media.data.toString("base64"),
		file_name: fileName,
		srv_send_msg: false
	})).file_info;
	return await uploadChunked(api, base, type, media.data, fileName);
}
/** The size of an image on the web, read from its bytes; undefined when it cannot be read in time */
async function webImageSize(url) {
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(1e4) });
		if (!res.ok) return;
		const { width, height } = imageSize(new Uint8Array(await res.arrayBuffer()));
		return width && height ? {
			width,
			height
		} : void 0;
	} catch {}
}
async function loadMedia(src) {
	if (src.startsWith("data:")) {
		const capture = /^data:[^,]*?(;base64)?,(.*)$/s.exec(src);
		if (!capture) throw new Error("无法解析的 data URL");
		return {
			data: Buffer.from(decodeURIComponent(capture[2]), capture[1] ? "base64" : "utf8"),
			name: "file"
		};
	}
	if (src.startsWith("base64://")) return {
		data: Buffer.from(src.slice(9), "base64"),
		name: "file"
	};
	if (/^https?:\/\//i.test(src)) {
		const res = await fetch(src, { signal: AbortSignal.timeout(6e4) });
		if (!res.ok) throw new Error(`下载 ${src} 失败: ${res.status} ${res.statusText}`);
		return {
			data: Buffer.from(await res.arrayBuffer()),
			name: path.basename(new URL(res.url || src).pathname) || "file"
		};
	}
	const file = src.startsWith("file://") ? fileURLToPath(src) : src;
	return {
		data: await readFile(file),
		name: path.basename(file)
	};
}
async function toSilk(ctx, data) {
	if (isSilk(data)) return data;
	const input = path.join(TEMP_DIR, randomUUID());
	await writeFile(input, data);
	try {
		const { path: output } = await encodeSilk(ctx, input);
		try {
			return await readFile(output);
		} finally {
			if (output !== input) await rm(output, { force: true });
		}
	} finally {
		await rm(input, { force: true });
	}
}
async function uploadChunked(api, base, type, data, name) {
	const md5 = createHash("md5").update(data).digest("hex");
	const prepare = await api.request("POST", `${base}/upload_prepare`, {
		file_type: type,
		file_name: name,
		file_size: data.length,
		md5,
		sha1: createHash("sha1").update(data).digest("hex"),
		md5_10m: data.length > MD5_10M_SIZE ? createHash("md5").update(data.subarray(0, MD5_10M_SIZE)).digest("hex") : md5
	});
	const blockSize = Number(prepare.block_size);
	const retryFor = Math.min(Number(prepare.retry_timeout ?? 120), 600) * 1e3;
	for (const part of prepare.parts) {
		const block = data.subarray((part.index - 1) * blockSize, part.index * blockSize);
		await withRetry(async () => {
			const res = await fetch(part.presigned_url, {
				method: "PUT",
				body: new Uint8Array(block),
				signal: AbortSignal.timeout(3e5)
			});
			if (!res.ok) throw new Error(`上传第 ${part.index} 块失败: ${res.status} ${res.statusText}`);
		});
		const finish = {
			upload_id: prepare.upload_id,
			part_index: part.index,
			block_size: block.length,
			md5: createHash("md5").update(block).digest("hex")
		};
		const deadline = Date.now() + retryFor;
		for (;;) try {
			await api.request("POST", `${base}/upload_part_finish`, finish);
			break;
		} catch (e) {
			if (!(e instanceof ApiError) || e.code !== PART_RETRYABLE || Date.now() > deadline) throw e;
			await new Promise((resolve) => setTimeout(resolve, 1e3));
		}
	}
	return (await api.request("POST", `${base}/files`, { upload_id: prepare.upload_id })).file_info;
}
async function withRetry(task, attempts = 3) {
	for (let i = 1;; i++) try {
		return await task();
	} catch (e) {
		if (i >= attempts) throw e;
		await new Promise((resolve) => setTimeout(resolve, 1e3 * 2 ** (i - 1)));
	}
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/menu.ts
var PANEL_REMARK = "llbot-qq-official";
/** The panel API takes about one write per this many ms */
var PANEL_WRITE_INTERVAL = 6500;
var MENU_MAX = 10;
var PANEL_MAX = 20;
/** Too many panels */
var QUANTITY_LIMIT = 40030013;
/** The panel is gone already */
var PANEL_NOT_FOUND = 40030006;
var truncate = (value, max) => Array.from(value).slice(0, max).join("");
var slash = (name) => name.startsWith("/") ? name : `/${name}`;
function describe(command) {
	const { description } = command;
	if (typeof description === "string") return description || command.name;
	return description?.[""] || description?.["zh-CN"] || command.name;
}
function toMenuItem(item) {
	switch (item.type) {
		case "send_message": return {
			name: item.name,
			type: "send_message",
			send_message: item.value ?? ""
		};
		case "link": return {
			name: item.name,
			type: "link",
			link: item.value ?? ""
		};
		case "switch": return {
			name: item.name,
			type: "switch",
			switch: {
				switch_id: item.value || item.name,
				default: !!item.switchDefault
			}
		};
		case "menu": return {
			name: item.name,
			type: "menu",
			sub_menu_items: (item.subMenuItems ?? []).map((sub) => sub.type === "link" ? {
				name: sub.name,
				type: "link",
				link: sub.value ?? ""
			} : {
				name: sub.name,
				type: "send_message",
				send_message: sub.value ?? ""
			})
		};
	}
}
function toPanelItem(item) {
	return {
		name: item.name,
		desc: item.description ?? "",
		type: item.type,
		only_admin: !!item.onlyAdmin,
		...item.type === "link" ? { link: item.value ?? "" } : {}
	};
}
/** C2C menu from commands: a command with subcommands becomes a submenu of them */
function commandMenu(commands) {
	return commands.slice(0, MENU_MAX).map((command) => {
		const children = (command.children ?? []).slice(0, 5);
		if (!children.length) return {
			name: truncate(command.name, 9),
			type: "send_message",
			send_message: slash(command.name)
		};
		return {
			name: truncate(command.name, 9),
			type: "menu",
			sub_menu_items: children.map((child) => ({
				name: truncate(child.name, 13),
				type: "send_message",
				send_message: slash(child.name)
			}))
		};
	});
}
/** Group panel from commands: top-level ones only, subcommands would overflow it */
function commandPanel(commands) {
	return commands.slice(0, PANEL_MAX).map((command) => ({
		name: truncate(slash(command.name), 14),
		desc: truncate(describe(command), 30),
		type: "command",
		only_admin: false
	}));
}
function normalizeMenu(items = []) {
	return items.map((item) => {
		if (item.type === "send_message") return {
			name: item.name,
			type: item.type,
			send_message: item.send_message ?? ""
		};
		if (item.type === "link") return {
			name: item.name,
			type: item.type,
			link: item.link ?? ""
		};
		if (item.type === "menu") return {
			name: item.name,
			type: item.type,
			sub_menu_items: (item.sub_menu_items ?? []).map((sub) => sub.type === "send_message" ? {
				name: sub.name,
				type: sub.type,
				send_message: sub.send_message ?? ""
			} : {
				name: sub.name,
				type: sub.type,
				link: sub.link ?? ""
			})
		};
		return {
			name: item.name,
			type: item.type,
			switch: {
				switch_id: item.switch?.switch_id ?? "",
				default: !!item.switch?.default
			}
		};
	});
}
function normalizePanel(items = []) {
	return items.map((item) => ({
		name: item.name,
		desc: item.desc ?? "",
		type: item.type,
		only_admin: !!item.only_admin,
		...item.type === "link" ? { link: item.link ?? "" } : {}
	}));
}
var codeOf = (error) => error instanceof ApiError ? error.code : void 0;
var MenuManager = class {
	ctx;
	internal;
	config;
	wait;
	disposed = false;
	syncing;
	lastPanelWrite = 0;
	panelQueue = Promise.resolve();
	logger;
	constructor(ctx, internal, config, wait = PANEL_WRITE_INTERVAL) {
		this.ctx = ctx;
		this.internal = internal;
		this.config = config;
		this.wait = wait;
		this.logger = ctx.logger("qq-official");
	}
	dispose() {
		this.disposed = true;
	}
	/** Puts the configured menu and panel in place; each is left alone when its list is empty. */
	sync() {
		if (this.disposed) return Promise.resolve();
		return this.syncing ??= this.run().finally(() => {
			this.syncing = void 0;
		});
	}
	/** The command framework's commands, for the menus switched to follow them. */
	async updateCommands(commands) {
		if (this.disposed || !commands.length) return;
		if (this.config.privateSlash) {
			if (commands.length > MENU_MAX) this.logger.warn("单聊菜单最多 %d 项，只同步前 %d 个指令", MENU_MAX, MENU_MAX);
			await this.syncMenu(commandMenu(commands)).catch((e) => this.logger.warn("同步单聊指令菜单失败: %s", e.message));
		}
		if (this.disposed || !this.config.groupSlash) return;
		if (commands.length > PANEL_MAX) this.logger.warn("群聊指令面板最多 %d 项，只同步前 %d 个指令", PANEL_MAX, PANEL_MAX);
		await this.syncPanel(commandPanel(commands)).catch((e) => this.warnPanel("同步群聊指令面板失败", e));
	}
	async run() {
		if (!this.config.privateSlash && this.config.privateMenu?.length) await this.syncMenu(this.config.privateMenu.map(toMenuItem)).catch((e) => this.logger.warn("同步单聊自定义菜单失败: %s", e.message));
		if (this.disposed) return;
		if (!this.config.groupSlash && this.config.groupPanels?.length) await this.syncPanel(this.config.groupPanels.map(toPanelItem)).catch((e) => this.warnPanel("同步群聊指令面板失败", e));
	}
	warnPanel(message, error) {
		if (codeOf(error) === QUANTITY_LIMIT) this.logger.warn("%s: 指令面板数量超出平台限制", message);
		else this.logger.warn("%s: %s", message, error.message);
	}
	async syncMenu(items) {
		const current = await this.internal.getMenu();
		if (isDeepStrictEqual(normalizeMenu(current?.menu?.items), normalizeMenu(items))) return;
		await this.internal.setMenu({ menu: { items } });
	}
	/** One panel for every group: kept up to date, any other panel deleted to free the quota. */
	async syncPanel(items) {
		const records = await this.listPanels();
		const target = records.find((record) => record.target_type === "all");
		if (!target) {
			for (const record of records) {
				await this.deletePanel(record);
				if (this.disposed) return;
			}
			await this.writeSlot();
			if (this.disposed) return;
			await this.internal.createPanel({
				scope: "group",
				target_type: "all",
				panel: {
					items,
					remark: PANEL_REMARK
				}
			});
			return;
		}
		if (!isDeepStrictEqual(normalizePanel(target.panel?.items), normalizePanel(items))) {
			await this.writeSlot();
			if (this.disposed) return;
			await this.internal.modifyPanel(target.panel_id, { panel: {
				items,
				remark: target.panel?.remark ?? PANEL_REMARK
			} });
		}
		for (const record of records) {
			if (this.disposed) return;
			if (record.panel_id !== target.panel_id) await this.deletePanel(record);
		}
	}
	async deletePanel(record) {
		await this.writeSlot();
		if (this.disposed) return;
		try {
			await this.internal.deletePanel(record.panel_id);
		} catch (e) {
			if (codeOf(e) !== PANEL_NOT_FOUND) throw e;
		}
	}
	async listPanels() {
		const records = [];
		const seen = /* @__PURE__ */ new Set();
		let cursor = "";
		while (!this.disposed) {
			const page = await this.internal.getPanels({
				scope: "group",
				cursor,
				limit: 50
			});
			records.push(...page?.records ?? []);
			if (page?.is_end || !page?.next_cursor || seen.has(page.next_cursor)) break;
			seen.add(page.next_cursor);
			cursor = page.next_cursor;
		}
		return records;
	}
	async writeSlot() {
		const previous = this.panelQueue;
		let release;
		this.panelQueue = new Promise((resolve) => {
			release = resolve;
		});
		await previous;
		try {
			const delay = this.lastPanelWrite + this.wait - Date.now();
			if (delay > 0) await new Promise((resolve) => this.ctx.timeout(resolve, delay));
			this.lastPanelWrite = Date.now();
		} finally {
			release();
		}
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/log.ts
var MEDIA = {
	img: "[图片]",
	image: "[图片]",
	audio: "[语音]",
	video: "[视频]",
	file: "[文件]",
	face: "[表情]",
	quote: "[引用]",
	card: "[卡片]",
	message: "[合并转发]"
};
/** Keep regular logs readable; attachment URLs, base64 and platform payload attributes stay out. */
function messageSummary(content) {
	const plain = (elements) => elements.map((element) => {
		if (element.type === "text") return element.attrs.content;
		if (typeof MEDIA[element.type] === "string") return MEDIA[element.type];
		if (element.type === "at") return `@${element.attrs.name || element.attrs.id || "全体成员"}`;
		if (element.type === "sharp") return `#${element.attrs.name || element.attrs.id || "频道"}`;
		if (element.type === "br") return " ";
		if (element.type === "markdown") return "[Markdown]" + (element.attrs.content || plain(element.children)).replace(/!\[[^\]]*\]\([^)]*\)/g, "[图片]");
		if (element.type.startsWith("qq:")) return "[平台消息]";
		if (element.type === "button") return "[按钮]" + plain(element.children);
		return plain(element.children) + (element.type === "p" ? " " : "");
	}).join("");
	const summary = plain(h.parse(content)).replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim();
	return summary.length > 300 ? summary.slice(0, 300) + "…" : summary || "[消息]";
}
function logMessage(ctx, direction, channelId, content, user, stream) {
	if (stream?.id || (stream?.index ?? 0) > 0) return;
	const direct = channelId.startsWith("private:");
	const guild = isGuildId(channelId);
	const kind = guild ? direct ? "频道私信" : "频道" : direct ? "私" : "群";
	const target = guild ? rawGuildId(channelId) : direct ? channelId.slice(8) : channelId;
	const sender = user?.name ? ` ${user.name}(${user.id ?? ""})` : user?.id ? ` ${user.id}` : "";
	ctx.logger("qq-official").info("[%s-%s] %s%s%s：%s", direction, kind, target, sender, stream ? " (流式回复)" : "", messageSummary(content));
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/passive.ts
var WINDOW = {
	group: 3e5,
	c2c: 36e5,
	guild: 3e5
};
var LIMIT$2 = {
	group: 5,
	c2c: 4,
	guild: Infinity
};
var MARGIN = 1e4;
var PER_CHANNEL = 20;
var REF_LIMIT = 2e3;
var REF_TTL = 36e5;
var PassiveReplies = class {
	now;
	channels = /* @__PURE__ */ new Map();
	byId = /* @__PURE__ */ new Map();
	refs = /* @__PURE__ */ new Map();
	lastSweep = 0;
	constructor(now = Date.now) {
		this.now = now;
	}
	/** False when it is already known, i.e. the platform pushed it again. */
	remember(context) {
		const now = this.now();
		if (now - this.lastSweep > 6e4) {
			this.sweep(now);
			this.lastSweep = now;
		}
		if (this.byId.has(context.id)) return false;
		const entry = {
			...context,
			seq: 0,
			replies: 0
		};
		const list = this.channels.get(context.channelId) ?? [];
		list.push(entry);
		while (list.length > PER_CHANNEL) this.byId.delete(list.shift().id);
		this.channels.set(context.channelId, list);
		this.byId.set(entry.id, entry);
		return true;
	}
	/**
	* The preferred message if it can still take a reply in this channel, else the latest one that can. For a part of
	* a stream (`streaming` tells which messages have one open), a stream open on the preferred message carries on
	* however many replies it took; with no message preferred, the latest stream open in the channel does.
	*/
	pick(channelId, preferred, streaming) {
		const now = this.now();
		const list = this.channels.get(channelId) ?? [];
		const latest = (accept) => {
			for (let i = list.length - 1; i >= 0; i--) if (accept(list[i])) return list[i];
		};
		const wanted = preferred ? this.byId.get(preferred) : void 0;
		if (wanted && wanted.channelId === channelId) {
			if (streaming?.(wanted.id) ? this.live(wanted, now) : this.usable(wanted, now)) return wanted;
		} else if (streaming) {
			const open = latest((context) => streaming(context.id) && this.live(context, now));
			if (open) return open;
		}
		return latest((context) => this.usable(context, now));
	}
	find(id) {
		return this.byId.get(id);
	}
	/** The fields of one reply; counts it against the context unless told not to. */
	claim(context, counted = true) {
		if (counted) context.replies++;
		context.seq++;
		return context.kind === "message" ? {
			msg_id: context.id,
			msg_seq: context.seq
		} : {
			event_id: context.id,
			msg_seq: context.seq
		};
	}
	/** The server refused it as expired or used up: never offer it again. */
	exhaust(context) {
		context.exhausted = true;
	}
	rememberRef(messageId, ref) {
		this.refs.delete(messageId);
		this.refs.set(messageId, {
			ref,
			at: this.now()
		});
		while (this.refs.size > REF_LIMIT) this.refs.delete(this.refs.keys().next().value);
	}
	refOf(messageId) {
		if (messageId.startsWith("REFIDX_")) return messageId;
		const entry = this.refs.get(messageId);
		if (entry && this.now() - entry.at < REF_TTL) return entry.ref;
	}
	messageIdOf(ref) {
		const now = this.now();
		for (const [messageId, entry] of this.refs) if (entry.ref === ref && now - entry.at < REF_TTL) return messageId;
	}
	live(context, now) {
		return !context.exhausted && now < context.at + WINDOW[context.scope] - MARGIN;
	}
	usable(context, now) {
		return this.live(context, now) && context.replies < LIMIT$2[context.scope];
	}
	sweep(now) {
		for (const [channelId, list] of this.channels) {
			const kept = list.filter((entry) => now < entry.at + WINDOW[entry.scope]);
			for (const entry of list) if (!kept.includes(entry)) this.byId.delete(entry.id);
			if (kept.length) this.channels.set(channelId, kept);
			else this.channels.delete(channelId);
		}
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/sender.ts
var MEDIA_TYPES = {
	img: FileType.Image,
	image: FileType.Image,
	video: FileType.Video,
	audio: FileType.Audio,
	file: FileType.File
};
var MEDIA_TAGS = {
	[FileType.Image]: "img",
	[FileType.Video]: "video",
	[FileType.Audio]: "audio",
	[FileType.File]: "file"
};
/**
* What both senders share: text that turns into markdown once a markdown element, a button or (by setting) a
* mention shows up, rows of buttons, and the platform's own payloads, each sent as a message of its own.
*/
var Encoder = class {
	content = "";
	plain = "";
	markup = "";
	useMarkdown = false;
	plainTextOnly = true;
	rows = [];
	paragraphEnd = -1;
	custom;
	quote;
	passive = {};
	results = [];
	errors = [];
	async send(elements) {
		await this.render(elements);
		await this.flush();
		if (this.errors.length === 1) throw this.errors[0];
		if (this.errors.length) throw new AggregateError(this.errors, this.errors.map((e) => e.message).join("; "));
		return this.results;
	}
	async render(elements) {
		for (const element of elements) await this.visit(element);
	}
	async visit(element) {
		const { type, attrs, children } = element;
		if (type === "markdown") {
			const content = typeof attrs.content === "string" ? attrs.content : extractMarkdownText(children);
			if (attrs.stream !== void 0) return this.sendCustom(parseCustomElement(h("qq:rawmarkdown", {
				content,
				stream: attrs.stream
			})));
			return this.markdownElement(content);
		}
		if (type === "button" || type === "qq:button") {
			this.enterMarkdown();
			this.lastRow().push(decodeButton(attrs, extractMarkdownText(children)));
			return;
		}
		if (type === "button-group") {
			this.enterMarkdown();
			this.rows.push([]);
			return this.render(children);
		}
		const ark = parseArkElement(element);
		if (ark) return this.sendCustom({ request: ark });
		if (type === "card") return this.card(element);
		const custom = parseCustomElement(element);
		if (custom) return this.sendCustom(custom);
		if (type === "text") this.appendText(attrs.content ?? "");
		else if (type === "br") this.appendText("\n");
		else if (type === "p") {
			if (this.plain && !this.plain.endsWith("\n")) this.appendText("\n");
			await this.render(children);
			if (!this.plain.endsWith("\n")) this.appendText("\n");
			this.paragraphEnd = this.content.length;
		} else if (type === "at") {
			const mention = this.mention(attrs);
			if (mention) {
				this.content += mention;
				this.plain += mention;
				this.markup += element.toString();
			}
		} else if (type === "quote") {
			if (attrs.id) this.quote = attrs.id;
		} else if (type === "passive") {
			if (attrs.messageId) this.passive.messageId = String(attrs.messageId);
			if (attrs.seq) this.passive.seq = Number(attrs.seq);
			if (attrs.eventId) this.passive.eventId = String(attrs.eventId);
		} else if (type in MEDIA_TYPES && (attrs.src || attrs.url)) {
			if (!await this.media(type, attrs)) {
				this.plainTextOnly = false;
				await this.render(children);
			}
		} else if (type === "message") {
			await this.flush();
			await this.render(children);
			await this.flush();
		} else if (type === "a") {
			const text = extractMarkdownText(children);
			this.appendText(attrs.href && text && text !== attrs.href ? `${text} ( ${attrs.href} )` : attrs.href || text);
		} else if (type === "i" || type === "em" || type === "b" || type === "strong") await this.render(children);
		else {
			this.plainTextOnly = false;
			await this.render(children);
		}
	}
	appendText(text) {
		this.content += this.useMarkdown ? escapeMarkdown(text) : text;
		this.plain += text;
		this.markup += h.escape(text);
	}
	appendMarkdown(content) {
		if (!content) return;
		this.enterMarkdown();
		this.content += content;
		this.plain += content;
		this.markup += h("markdown", {}, content).toString();
	}
	enterMarkdown() {
		this.plainTextOnly = false;
		if (this.useMarkdown) return;
		this.content = textToMarkdown(this.content);
		this.useMarkdown = true;
	}
	async sendCustom(payload) {
		await this.flush();
		this.custom = payload;
		await this.flush();
	}
	/** As ark 24 (with an image) or 23; the fallback when it lacks a title or a link */
	async card(element) {
		const card = parseCardElement(element);
		return card ? this.sendCustom({ request: card }) : this.render(fallback(element));
	}
	/** Markdown on lines of its own, as a paragraph is */
	appendBlock(markdown, markup) {
		if (this.plain && !this.plain.endsWith("\n")) this.appendText("\n");
		this.enterMarkdown();
		this.content += markdown + "\n";
		this.plain += markdown + "\n";
		this.markup += markup;
		this.paragraphEnd = this.content.length;
	}
	lastRow() {
		if (!this.rows.length) this.rows.push([]);
		let last = this.rows[this.rows.length - 1];
		if (last.length >= 5) this.rows.push(last = []);
		return last;
	}
	exportRows() {
		while (this.rows.length && !this.rows[this.rows.length - 1].length) this.rows.pop();
		return this.rows.filter((row) => row.length).map((buttons) => ({ buttons }));
	}
	/** Called first thing by flush(). */
	dropParagraphBreak() {
		if (this.paragraphEnd !== this.content.length || !this.content.endsWith("\n")) return;
		this.content = this.content.slice(0, -1);
		this.plain = this.plain.replace(/\n$/, "");
		this.markup = this.markup.replace(/\n$/, "");
	}
	resetMessage() {
		this.paragraphEnd = -1;
		this.content = "";
		this.plain = "";
		this.markup = "";
		this.useMarkdown = false;
		this.plainTextOnly = true;
		this.rows = [];
		this.custom = void 0;
	}
};
/**
* Group and C2C messages. One message holds text plus at most one medium, shown above the text, so text
* written before a medium goes out first; video, voice and files take no text at all.
*/
var MessageSender = class extends Encoder {
	bot;
	channelId;
	replyTo;
	file;
	fileMarkup = "";
	tagged = false;
	direct;
	constructor(bot, channelId, replyTo) {
		super();
		this.bot = bot;
		this.channelId = channelId;
		this.replyTo = replyTo;
		this.direct = privateTarget(channelId) !== void 0;
	}
	mention(attrs) {
		if (this.direct) return attrs.name ? `@${attrs.name}` : "";
		if (attrs.type === "all") {
			this.tagged = true;
			return "<qqbot-at-everyone />";
		}
		if (!attrs.id || attrs.id === this.bot.selfId) return "";
		if (this.bot.config.useMarkdownIfAt) {
			this.enterMarkdown();
			return `<qqbot-at-user id="${attrs.id}" />`;
		}
		const name = attrs.name ?? this.bot.names.get(this.bot.platform, attrs.id);
		return name ? `@${name}` : "";
	}
	async media(type, attrs) {
		const fileType = MEDIA_TYPES[type];
		const src = attrs.src ?? attrs.url;
		this.plainTextOnly = false;
		await this.flush();
		try {
			this.file = await uploadMedia(this.bot.ctx, this.bot.api, this.bot.target(this.channelId), fileType, src, attrs.title ?? attrs.name ?? attrs.filename);
		} catch (e) {
			this.errors.push(e);
			return true;
		}
		this.fileMarkup = h(MEDIA_TAGS[fileType], { src }).toString();
		if (fileType !== FileType.Image) await this.flush();
		return true;
	}
	async card(element) {
		const image = element.attrs.image;
		const web = typeof image === "string" && isWebUrl(image);
		const markdown = cardMarkdown(element.attrs, web ? await webImageSize(image) : void 0);
		if (markdown) this.appendBlock(markdown, element.toString());
		if (image && !web) await this.media("img", { src: image });
	}
	async markdownElement(content) {
		const parts = splitDataImages(content);
		if (!parts) return this.appendMarkdown(content);
		for (const part of parts) if (part.type === "text") {
			if (this.file) await this.flush();
			this.appendMarkdown(part.content);
		} else await this.media("img", { src: part.src });
	}
	async sendCustom(payload) {
		const { request } = payload;
		const content = request.markdown?.content;
		if (request.msg_type === MessageType.Markdown && content && !request.keyboard && !request.stream && splitDataImages(content)) return this.markdownElement(content);
		return super.sendCustom(payload);
	}
	resetMessage() {
		super.resetMessage();
		this.file = void 0;
		this.fileMarkup = "";
		this.tagged = false;
	}
	async flush() {
		this.dropParagraphBreak();
		const rows = this.exportRows();
		const { content, plain, markup, custom, fileMarkup, useMarkdown, plainTextOnly, tagged } = this;
		let { file } = this;
		this.resetMessage();
		if (file && (useMarkdown || tagged)) {
			await this.post({
				msg_type: MessageType.Media,
				media: { file_info: file }
			}, fileMarkup);
			file = void 0;
		}
		if (!plain.trim() && !rows.length && !file && !custom) return;
		let body;
		if (custom) body = { ...custom.request };
		else if (file) body = {
			msg_type: MessageType.Media,
			media: { file_info: file },
			...plain.trim() ? { content: plain } : {}
		};
		else if (useMarkdown) body = {
			msg_type: MessageType.Markdown,
			markdown: { content: content || " " },
			...rows.length ? { keyboard: { content: { rows } } } : {}
		};
		else body = {
			msg_type: MessageType.Text,
			content
		};
		const streamTarget = this.direct ? "private" : "group";
		await this.post(body, (file ? fileMarkup : "") + markup, {
			streamText: !custom && !file && !useMarkdown && plainTextOnly && this.bot.config.autoStreamText.includes(streamTarget),
			autoStream: !!custom?.autoStream,
			endStream: custom?.autoStream === "end"
		});
	}
	async post(body, markup, options = {}) {
		const quote = this.quote;
		this.quote = void 0;
		try {
			this.results.push(await this.bot.deliver(this.channelId, body, {
				...options,
				quote,
				markup,
				passive: this.passive,
				replyTo: this.replyTo
			}));
		} catch (e) {
			this.errors.push(e);
		}
	}
};
/** Messages to a guild sub-channel, or a guild DM (`<dm guild>_<dm channel>`). */
var GuildMessageSender = class extends Encoder {
	bot;
	channelId;
	replyTo;
	file;
	fileUrl;
	direct;
	constructor(bot, channelId, replyTo) {
		super();
		this.bot = bot;
		this.channelId = channelId;
		this.replyTo = replyTo;
		this.direct = channelId.includes("_");
	}
	mention(attrs) {
		if (attrs.type === "all") return "@everyone";
		if (!attrs.id || attrs.id === this.bot.selfId) return "";
		return `<@${attrs.id}>`;
	}
	async visit(element) {
		const embedded = element.type === "sharp" && element.attrs.id ? `<#${element.attrs.id}>` : element.type === "face" && element.attrs.id ? `<emoji:${element.attrs.id}>` : void 0;
		if (embedded) {
			this.content += embedded;
			this.plain += embedded;
			this.markup += element.toString();
			return;
		}
		return super.visit(element);
	}
	async media(type, attrs) {
		if (type !== "img" && type !== "image") return false;
		const src = attrs.src ?? attrs.url;
		await this.flush();
		try {
			if (/^https?:\/\//i.test(src)) this.fileUrl = src;
			else this.file = await loadMedia(src);
		} catch (e) {
			this.errors.push(e);
			return true;
		}
		this.markup += h("img", { src }).toString();
		await this.flush();
		return true;
	}
	async markdownElement(content) {
		this.appendMarkdown(content);
	}
	async flush() {
		this.dropParagraphBreak();
		const rows = this.exportRows();
		if (!this.plain.trim() && !rows.length && !this.file && !this.fileUrl && !this.custom) {
			this.resetMessage();
			return;
		}
		const { content, markup, custom, file, fileUrl, useMarkdown, plainTextOnly } = this;
		this.resetMessage();
		this.file = void 0;
		this.fileUrl = void 0;
		let data;
		if (custom) {
			data = { ...custom.request };
			delete data.media;
		} else if (useMarkdown && !file && !fileUrl) data = {
			msg_type: MessageType.Markdown,
			markdown: { content: content || " " },
			...rows.length ? { keyboard: { content: { rows } } } : {}
		};
		else data = { content };
		const quote = this.quote;
		this.quote = void 0;
		try {
			this.results.push(await this.bot.deliver(this.channelId, data, {
				quote,
				markup,
				passive: this.passive,
				replyTo: this.replyTo,
				file,
				fileUrl,
				streamText: !custom && !file && !fileUrl && !useMarkdown && plainTextOnly && this.bot.config.autoStreamText.includes("guild"),
				autoStream: !!custom?.autoStream,
				endStream: custom?.autoStream === "end"
			}));
		} catch (e) {
			this.errors.push(e);
		}
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/stream.ts
var LIMIT$1 = 500;
/** A stream that went this long without a part is ended for the plugin */
var STREAM_IDLE = 1e4;
/**
* Streaming replies, keyed by the message or event the replies cite. In C2C each part continues the stream the
* first one opened, by its message id and the next index. Groups have no streams (2026-10-31: every part came out
* as a message of its own), so there the parts gather instead. A stream ends with its end part, or STREAM_IDLE
* after its last part.
*/
var StreamStates = class {
	ctx;
	states = /* @__PURE__ */ new Map();
	constructor(ctx) {
		this.ctx = ctx;
	}
	/** A stream is open on this message or event: a part went out, or was gathered, and none ended it. */
	has(key) {
		return this.states.has(key);
	}
	/** Fills in the stream fields unless the request brings its own. */
	apply(key, request, enabled, end = false) {
		if (!enabled || request.stream || !key) return;
		const state = this.states.get(key);
		request.stream = {
			state: end ? 10 : 1,
			id: state?.id,
			index: state?.index ?? 0,
			reset: false
		};
	}
	/** After a successful send: the next part continues from here, unless this one ended the stream. */
	update(key, request, messageId) {
		if (!key || !request.stream) return;
		if (request.stream.reset || request.stream.state >= 10) {
			this.drop(key);
			return;
		}
		const state = this.states.get(key) ?? { index: 0 };
		state.id = messageId || request.stream.id;
		state.index = (request.stream.index ?? 0) + 1;
		this.states.delete(key);
		this.states.set(key, state);
		this.evict();
	}
	/** Keeps a part for a target without streams. */
	gather(key, content) {
		const state = this.states.get(key) ?? { index: 0 };
		state.gathered = [...state.gathered ?? [], content];
		this.states.delete(key);
		this.states.set(key, state);
		this.evict();
	}
	/** The gathered parts, if the stream gathered any; the stream is over either way. */
	take(key) {
		const gathered = this.states.get(key)?.gathered;
		this.drop(key);
		return gathered?.join("");
	}
	isGathering(key) {
		return !!this.states.get(key)?.gathered;
	}
	/** Runs `end` once the stream has gone STREAM_IDLE without a part; another part sets the clock back. */
	arm(key, end) {
		const state = this.states.get(key);
		if (!state) return;
		state.disposeTimer?.();
		state.disposeTimer = this.ctx.timeout(() => {
			state.disposeTimer = void 0;
			if (this.states.get(key) === state) end();
		}, STREAM_IDLE);
	}
	/** Forgets the stream without ending it. */
	clear(key) {
		if (key) this.drop(key);
	}
	drop(key) {
		this.states.get(key)?.disposeTimer?.();
		this.states.delete(key);
	}
	evict() {
		while (this.states.size > LIMIT$1) this.drop(this.states.keys().next().value);
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/stats.ts
/** Local to one enable of the plugin; gateway reconnects keep the same counters. */
var QQOfficialStatsTracker = class {
	appId;
	configured;
	sandbox;
	startedAt = Date.now();
	messageReceived = 0;
	messageSent = 0;
	lastMessageAt;
	constructor(config) {
		this.appId = config.appId;
		this.configured = !!config.appId.trim() && !!config.secret;
		this.sandbox = config.sandbox;
	}
	received() {
		this.messageReceived++;
		this.lastMessageAt = Date.now();
	}
	sent(stream) {
		if (stream?.id || (stream?.index ?? 0) > 0) return;
		this.messageSent++;
		this.lastMessageAt = Date.now();
	}
	snapshot(bot) {
		return {
			appId: this.appId,
			name: bot?.user.name,
			avatar: bot?.user.avatar,
			status: bot?.status ?? Status.OFFLINE,
			configured: this.configured,
			sandbox: this.sandbox,
			messageReceived: this.messageReceived,
			messageSent: this.messageSent,
			startedAt: this.startedAt,
			lastMessageAt: this.lastMessageAt
		};
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/bot.ts
/** Same msg_id and msg_seq as an earlier reply: retry with the next msg_seq */
var DUPLICATE = 40054005;
/** The cited message or event can take no more replies: expired, used up or unknown */
var PASSIVE_REFUSED = /* @__PURE__ */ new Set([
	304103,
	40034005,
	40034024,
	40034025,
	40034026,
	40034027,
	40034128
]);
/** A guild proactive message went to audit */
var UNDER_AUDIT = 304023;
/** How long a send waits for the audit of its message */
var AUDIT_TIMEOUT = 3e5;
/** Sends that went to audit wait here for MESSAGE_AUDIT_PASS / MESSAGE_AUDIT_REJECT. */
var Audits = class {
	ctx;
	pending = /* @__PURE__ */ new Map();
	constructor(ctx) {
		this.ctx = ctx;
	}
	wait(auditId, timeout = AUDIT_TIMEOUT) {
		return new Promise((resolve) => {
			const dispose = this.ctx.timeout(() => settle(void 0), timeout);
			const settle = (result) => {
				dispose();
				this.pending.delete(auditId);
				resolve(result);
			};
			this.pending.set(auditId, settle);
		});
	}
	/** A rejected message has no id; its send resolves without one. */
	settle(passed, data) {
		this.pending.get(data.audit_id)?.(passed ? data : void 0);
	}
};
/** The message or event a referrer of decode.ts names */
function referred(referrer) {
	if (!referrer || typeof referrer !== "object") return;
	const { msg_id: message, event_id: event } = referrer;
	return typeof message === "string" ? message : typeof event === "string" ? event : void 0;
}
function resource(bot, channelId, direct, content, id, timestamp) {
	const created = timestamp ? Date.parse(timestamp) : NaN;
	return {
		id,
		content,
		channel: {
			id: channelId,
			type: direct ? Channel.Type.DIRECT : Channel.Type.TEXT
		},
		user: bot.user,
		created_at: Number.isNaN(created) ? Date.now() : created
	};
}
/** One QQ open platform bot (q.qq.com) per AppID, with namespaced guild resources. */
var QQOfficialBot = class {
	ctx;
	api;
	config;
	names;
	audits;
	stats;
	platform = "qq";
	sid;
	features = [
		"message.markdown",
		"message.button",
		"message.card",
		"message.face",
		"message.stream",
		"message.proactive",
		"guild.plain"
	];
	status = Status.OFFLINE;
	user;
	passive = new PassiveReplies();
	streams;
	/** Both REST surfaces, with raw Tencent IDs. */
	internal;
	menu;
	guild;
	botOpenid;
	joinRequests = /* @__PURE__ */ new Map();
	initialized = false;
	sn = 0;
	constructor(ctx, api, config, names, audits, stats = new QQOfficialStatsTracker(config)) {
		this.ctx = ctx;
		this.api = api;
		this.config = config;
		this.names = names;
		this.audits = audits;
		this.stats = stats;
		this.selfId = config.appId;
		this.sid = `${this.platform}:${this.selfId}`;
		this.streams = new StreamStates(ctx);
		this.user = { id: this.selfId };
		this.internal = officialInternal(api, { onJoinRequests: (group, list) => {
			for (const item of list) this.registerJoinRequest(item.join_request_id, group, item.member_openid);
		} });
		this.menu = new MenuManager(ctx, this.internal.group, config);
		this.guild = new QQGuildClient(this);
	}
	selfId;
	event(type, data) {
		return {
			sn: ++this.sn,
			type,
			self_id: this.selfId,
			platform: this.platform,
			timestamp: Date.now(),
			login: {
				sn: 1,
				user: this.user,
				platform: this.platform
			},
			referrer: void 0,
			...data
		};
	}
	setStatus(status) {
		if (this.status === status) return;
		this.status = status;
		this.ctx.parallel("bot/status", this).catch((e) => this.ctx.logger("qq-official").warn(e));
	}
	/** After READY: the bot's own profile, then the menus, once. */
	async initialize() {
		const logger = this.ctx.logger("qq-official");
		try {
			const me = await this.internal.guild.getMe();
			if (me?.username) this.user.name = me.username;
			if (me?.avatar) this.user.avatar = me.avatar;
			if (me?.union_openid) this.botOpenid ??= me.union_openid;
		} catch (e) {
			logger.warn("获取机器人资料失败: %s", e.message);
		}
		if (this.initialized) return;
		this.initialized = true;
		await this.menu.sync();
	}
	async sendMessage(channelId, content, options = {}) {
		const elements = h.normalize(content);
		if (options.quote) elements.unshift(h("quote", { id: options.quote }));
		const outgoing = await this.ctx.bots.beforeSend(this, channelId, elements, options);
		if (!outgoing.length) return [];
		if (isGuildId(channelId)) {
			const reference = referred(options.referrer);
			return (await new GuildMessageSender(this.guild, rawGuildId(channelId), reference && rawGuildValue(reference)).send(guildElements(outgoing, false, this.selfId))).map((result) => ({
				...this.exposeGuild(result, "message"),
				user: this.user
			}));
		}
		return await new MessageSender(this, channelId, referred(options.referrer)).send(await this.groupElements(outgoing, channelId, !options.relay));
	}
	async sendPrivateMessage(userId, content, options) {
		const channel = await this.createDirectChannel(userId, options?.guildId);
		return this.sendMessage(channel.id, content, options);
	}
	async deleteMessage(channelId, messageId) {
		if (isGuildId(channelId)) return this.guild.deleteMessage(rawGuildId(channelId), rawGuildValue(messageId));
		await this.api.request("DELETE", `${this.target(channelId)}/messages/${encodeURIComponent(messageId)}`);
	}
	/** The API path of a channel: a group, or the user of a `private:` channel. */
	target(channelId) {
		const openid = privateTarget(channelId);
		return openid ? `/v2/users/${encodeURIComponent(openid)}` : `/v2/groups/${encodeURIComponent(channelId)}`;
	}
	async createDirectChannel(userId, guildId) {
		if (isGuildId(userId) || guildId && isGuildId(guildId)) return this.exposeGuild(await this.guild.createDirectChannel(this.guildUserTarget(userId), guildId && rawGuildId(guildId)), "channel");
		return {
			id: privateChannel(userId),
			type: Channel.Type.DIRECT
		};
	}
	/** What is known of a user: the name seen last, else what the lookup service (if any) says. */
	async getUser(userId, guildId) {
		if (userId === this.selfId) return { ...this.user };
		if (isGuildId(userId)) return this.exposeGuild(await this.guild.getUser(rawGuildId(userId), guildId && rawGuildId(guildId)), "user");
		let name = this.names.get(this.platform, userId);
		let avatar;
		if (!name) {
			const info = await this.names.lookup(userId);
			name = info?.name;
			avatar = info?.avatar;
			this.names.set(this.platform, userId, name);
		}
		return {
			id: userId,
			name,
			avatar: avatar ?? `https://q.qlogo.cn/qqapp/${this.selfId}/${userId}/640`
		};
	}
	async getGuild(guildId) {
		if (isGuildId(guildId)) return this.exposeGuild(await this.guild.getGuild(rawGuildId(guildId)), "guild");
		const openid = privateTarget(guildId);
		if (openid) {
			const user = await this.getUser(openid);
			return {
				id: guildId,
				name: user.name ?? openid,
				avatar: user.avatar
			};
		}
		const group = await this.internal.group.getGroupInfo(guildId);
		return {
			id: group.group_openid ?? guildId,
			name: group.group_name
		};
	}
	async getChannel(channelId) {
		if (isGuildId(channelId)) {
			const raw = rawGuildId(channelId);
			if (channelId.startsWith("private:")) return {
				id: channelId,
				type: Channel.Type.DIRECT
			};
			return this.exposeGuild(await this.guild.getChannel(raw), "channel");
		}
		const openid = privateTarget(channelId);
		if (openid) {
			const user = await this.getUser(openid);
			return {
				id: channelId,
				type: Channel.Type.DIRECT,
				name: user.name ?? openid
			};
		}
		const group = await this.internal.group.getGroupInfo(channelId);
		return {
			id: group.group_openid ?? channelId,
			type: Channel.Type.TEXT,
			name: group.group_name
		};
	}
	async getChannelList(guildId) {
		if (isGuildId(guildId)) return { data: (await this.guild.getChannelList(rawGuildId(guildId))).data.map((channel) => this.exposeGuild(channel, "channel")) };
		return { data: [await this.getChannel(guildId)] };
	}
	async getGuildMember(guildId, userId) {
		if (isGuildId(guildId)) return this.exposeGuild(await this.guild.getGuildMember(rawGuildId(guildId), this.guildUserTarget(userId)), "member");
		return this.decodeMember(await this.internal.group.getGroupMember(guildId, userId));
	}
	async getGuildMemberList(guildId, next) {
		if (isGuildId(guildId)) {
			const page = await this.guild.getGuildMemberList(rawGuildId(guildId), next);
			return {
				...page,
				data: page.data.map((member) => this.exposeGuild(member, "member"))
			};
		}
		const page = await this.internal.group.getGroupMembers(guildId, next ? { cursor: next } : void 0);
		return {
			data: (page?.members ?? []).map((member) => this.decodeMember(member)),
			next: page?.next_cursor || void 0
		};
	}
	/** `permanent` also puts the member on the group's blacklist. */
	async kickGuildMember(guildId, userId, permanent) {
		if (isGuildId(guildId)) return this.guild.kickGuildMember(rawGuildId(guildId), this.guildUserTarget(userId));
		await this.internal.group.batchRemoveGroupMembers(guildId, {
			member_openids: [userId],
			add_to_member_blacklist: !!permanent
		});
	}
	/** `duration` in ms; 0 lifts the mute. */
	async muteGuildMember(guildId, userId, duration) {
		if (isGuildId(guildId)) return this.guild.muteGuildMember(rawGuildId(guildId), this.guildUserTarget(userId), duration);
		const op = duration <= 0 ? "del" : await this.muteOp(guildId, userId);
		await this.internal.group.setRestrictChatSetting(guildId, { members: [{
			op,
			member_openid: userId,
			mute_expire_at: duration > 0 ? new Date(Date.now() + duration).toISOString() : ""
		}] });
	}
	/** Answers a guild-member-request event, by its message id. */
	async handleGuildMemberRequest(messageId, approve, comment) {
		const request = this.joinRequests.get(messageId);
		if (!request) throw new Error(`没有这个入群申请: ${messageId}`);
		await this.internal.group.approveJoinRequest(request.group, request.member, {
			op: approve ? "approve" : "decline",
			join_request_id: messageId,
			reject_reason: approve ? void 0 : comment,
			add_to_member_blacklist: false
		});
		this.joinRequests.delete(messageId);
	}
	registerJoinRequest(requestId, group, member) {
		this.joinRequests.delete(requestId);
		this.joinRequests.set(requestId, {
			group,
			member
		});
		while (this.joinRequests.size > 1e3) this.joinRequests.delete(this.joinRequests.keys().next().value);
	}
	/** The bot's own place in a group: its role, whether it may send proactively, what messages it gets. */
	async refreshBotGroupState(guildId) {
		const state = await this.internal.group.getBotGroupState(guildId);
		if (state?.member_role) this.user.role = state.member_role;
		return state;
	}
	/** Commands of a command framework, for the C2C menu / group panel when they are set to follow them. */
	updateCommands(commands) {
		return this.menu.updateCommands(commands);
	}
	setGuildUserId(id) {
		this.guild.guildUserId = id;
	}
	decodeGuild(payload, options) {
		return decodeGuildDispatch(this.guild, payload, options);
	}
	exposeGuild(value, kind) {
		return guildResource(value, kind, this.selfId, this.guild.guildUserId);
	}
	guildUserTarget(userId) {
		return userId === this.selfId && this.guild.guildUserId ? this.guild.guildUserId : rawGuildId(userId);
	}
	/** Faces exist only in guilds; retain the same plugin fallback on group/C2C destinations. */
	async groupElements(elements, channelId, plugins) {
		const out = [];
		for (const element of elements) if (element.type === "face") {
			const custom = plugins ? await this.ctx.serial("bot/fallback", this, channelId, element) : void 0;
			out.push(...custom === void 0 ? fallback(element) : h.normalize(custom));
		} else out.push(element.children.length ? h(element.type, element.attrs, await this.groupElements(element.children, channelId, plugins)) : element);
		return out;
	}
	async getMessage(channelId, messageId) {
		return this.exposeGuild(await this.guild.getMessage(rawGuildId(channelId), rawGuildValue(messageId)), "message");
	}
	/** The platform can list joined guilds; it offers no corresponding group-list endpoint. */
	async getGuildList(next) {
		const page = await this.guild.getGuildList(next);
		return {
			...page,
			data: page.data.map((guild) => this.exposeGuild(guild, "guild"))
		};
	}
	async createChannel(guildId, data) {
		return this.exposeGuild(await this.guild.createChannel(rawGuildId(guildId), this.guildChannelData(data)), "channel");
	}
	async updateChannel(channelId, data) {
		await this.guild.updateChannel(rawGuildId(channelId), this.guildChannelData(data));
	}
	guildChannelData(data) {
		const parent = data.parentId ?? data.parent_id;
		return {
			...data,
			parentId: typeof parent === "string" ? rawGuildValue(parent) : parent,
			private_user_ids: data.private_user_ids?.map((id) => id === this.selfId ? this.guildUserTarget(id) : rawGuildValue(id))
		};
	}
	async deleteChannel(channelId) {
		await this.guild.deleteChannel(rawGuildId(channelId));
	}
	async muteChannel(channelId, guildId, enable = true) {
		await this.guild.muteChannel(rawGuildId(channelId), guildId && rawGuildId(guildId), enable);
	}
	async getChannelOnlineNums(channelId) {
		return this.guild.getChannelOnlineNums(rawGuildId(channelId));
	}
	async getChannelUserPermissions(channelId, userId) {
		return this.guild.getChannelUserPermissions(rawGuildId(channelId), this.guildUserTarget(userId));
	}
	async setChannelUserPermissions(channelId, userId, data) {
		await this.guild.setChannelUserPermissions(rawGuildId(channelId), this.guildUserTarget(userId), data);
	}
	async getChannelRolePermissions(channelId, roleId) {
		return this.guild.getChannelRolePermissions(rawGuildId(channelId), roleId);
	}
	async setChannelRolePermissions(channelId, roleId, data) {
		await this.guild.setChannelRolePermissions(rawGuildId(channelId), roleId, data);
	}
	async setChannelMic(channelId) {
		await this.guild.setChannelMic(rawGuildId(channelId));
	}
	async removeChannelMic(channelId) {
		await this.guild.removeChannelMic(rawGuildId(channelId));
	}
	async controlChannelAudio(channelId, data) {
		await this.guild.controlChannelAudio(rawGuildId(channelId), data);
	}
	async createReaction(channelId, messageId, emoji) {
		await this.guild.createReaction(rawGuildId(channelId), rawGuildValue(messageId), emoji);
	}
	async deleteReaction(channelId, messageId, emoji) {
		await this.guild.deleteReaction(rawGuildId(channelId), rawGuildValue(messageId), emoji);
	}
	async getReactionList(channelId, messageId, emoji, next) {
		const page = await this.guild.getReactionList(rawGuildId(channelId), rawGuildValue(messageId), emoji, next);
		return {
			...page,
			data: page.data.map((user) => this.exposeGuild(user, "user"))
		};
	}
	/**
	* Sends one platform message, as a passive reply when possible: to the message or event it answers or quotes if
	* that can still take one, else to the latest in the channel; with nothing left to cite it goes out proactively.
	*/
	async deliver(channelId, body, options = {}) {
		const direct = privateTarget(channelId) !== void 0;
		const ref = options.quote && this.passive.refOf(options.quote);
		if (ref && !body.message_reference) body = {
			...body,
			message_reference: { message_id: ref }
		};
		const streaming = options.streamText || options.autoStream || !!body.stream;
		let context = this.pinned(channelId, options.passive) ?? this.passive.pick(channelId, options.replyTo ?? options.quote, streaming ? (id) => this.streams.has(id) : void 0);
		if (!streaming && context && this.streams.has(context.id)) await this.endStream(channelId, context.id);
		if (context?.scope === "group" && (options.streamText || options.autoStream)) return this.gatherPart(channelId, context.id, body, options);
		let retried = false;
		for (let attempt = 0;; attempt++) {
			const key = context?.id;
			const free = streaming && !!key && context.scope === "c2c" && this.streams.has(key);
			let request = {
				...body,
				...context ? this.passive.claim(context, !free) : {}
			};
			if (options.streamText && key && request.msg_type === MessageType.Text) {
				request = {
					...request,
					msg_type: MessageType.Markdown,
					markdown: { content: textToMarkdown(request.content ?? "") || " " }
				};
				delete request.content;
			}
			if (options.streamText || options.autoStream) this.streams.apply(key, request, !!key, options.endStream);
			if (request.event_id && request.msg_type === MessageType.Media) {
				delete request.event_id;
				delete request.msg_seq;
			}
			try {
				const res = await this.api.request("POST", `${this.target(channelId)}/messages`, request);
				let id = res?.id;
				if (res?.audit_id && !id) id = (await this.audited(res.audit_id))?.message_id;
				if (id && res?.ext_info?.ref_idx) this.passive.rememberRef(id, res.ext_info.ref_idx);
				this.streams.update(key, request, id);
				if (key && request.stream && this.streams.has(key)) this.streams.arm(key, () => this.endStream(channelId, key));
				if (id) {
					this.stats.sent(request.stream);
					logMessage(this.ctx, "发", channelId, options.markup ?? body.content ?? "", void 0, request.stream);
				}
				return resource(this, channelId, direct, options.markup ?? body.content ?? "", id, res?.timestamp);
			} catch (e) {
				if (!(e instanceof ApiError)) throw e;
				if (!retried && e.code !== void 0 && this.config.retryWhen.includes(e.code)) {
					retried = true;
					continue;
				}
				if (!context || attempt >= 2) throw e;
				if (e.code === DUPLICATE) continue;
				if (!PASSIVE_REFUSED.has(e.code)) throw e;
				this.passive.exhaust(context);
				context = this.passive.pick(channelId);
			}
		}
	}
	/** Groups have no streams: a part waits there for the end of its stream, to go out with the others as one message */
	async gatherPart(channelId, key, body, options) {
		this.streams.gather(key, body.msg_type === MessageType.Text ? textToMarkdown(body.content ?? "") : body.markdown?.content ?? "");
		if (options.endStream) return await this.sendGathered(channelId, key) ?? resource(this, channelId, false, "");
		this.streams.arm(key, () => this.endStream(channelId, key));
		return resource(this, channelId, false, options.markup ?? "");
	}
	async sendGathered(channelId, key) {
		const content = this.streams.take(key);
		if (content === void 0) return;
		return await this.deliver(channelId, {
			msg_type: MessageType.Markdown,
			markdown: { content: content || " " }
		}, {
			replyTo: key,
			markup: h("markdown", {}, content).toString()
		});
	}
	/** Ends the stream open on a message or event: a C2C one by an end part, a group's by sending what it gathered. */
	async endStream(channelId, key) {
		try {
			if (this.streams.isGathering(key)) {
				await this.sendGathered(channelId, key);
				return;
			}
			const request = {
				msg_type: MessageType.Markdown,
				markdown: { content: " " }
			};
			this.streams.apply(key, request, true, true);
			this.streams.clear(key);
			const context = this.passive.find(key);
			if (context) await this.api.request("POST", `${this.target(channelId)}/messages`, {
				...request,
				...this.passive.claim(context, false)
			});
		} catch (e) {
			this.ctx.logger("qq-official").warn("结束流式回复失败: %s", e.message);
		}
	}
	async audited(auditId) {
		if (!this.config.intents.includes("MESSAGE_AUDIT")) return;
		return this.audits.wait(auditId);
	}
	/** The context a `<passive>` element names, known or not. */
	pinned(channelId, passive) {
		const id = passive?.messageId ?? passive?.eventId;
		if (!id) return;
		const scope = privateTarget(channelId) === void 0 ? "group" : "c2c";
		this.passive.remember({
			id,
			kind: passive.messageId ? "message" : "event",
			scope,
			channelId,
			at: Date.now()
		});
		const context = this.passive.find(id);
		if (context && passive.seq) context.seq = passive.seq - 1;
		return context;
	}
	async muteOp(guildId, userId) {
		try {
			return (await this.internal.group.getRestrictChatSetting(guildId))?.members?.some((member) => member.member_openid === userId) ? "update" : "add";
		} catch {
			return "add";
		}
	}
	decodeMember(member) {
		const name = member.username ?? this.names.get(this.platform, member.member_openid);
		if (member.username) this.names.set(this.platform, member.member_openid, member.username);
		return {
			user: {
				id: member.member_openid,
				name,
				avatar: `https://q.qlogo.cn/qqapp/${this.selfId}/${member.member_openid}/640`,
				is_bot: member.bot
			},
			nick: name,
			roles: member.member_role ? [{
				id: member.member_role,
				name: member.member_role
			}] : [],
			joined_at: member.joined_at ? Date.parse(member.joined_at) : void 0
		};
	}
};
/** Guilds take a channel id as it is; their DMs a `<dm guild>_<dm channel>` id. */
function assertGuildChannel(channelId, method) {
	if (privateTarget(channelId) !== void 0) throw new Error(`${method} 只支持子频道，不支持单聊 ${channelId}`);
	if (channelId.includes("_")) throw new Error(`${method} 只支持子频道，不支持频道私信 ${channelId}`);
}
/**
* Internal guild implementation, with Tencent's raw IDs and its own passive/stream state.
* It is never registered as a bot or exposed to plugin listeners.
*/
var QQGuildClient = class {
	parent;
	platform = "qqguild";
	selfId;
	passive = new PassiveReplies();
	streams;
	internal;
	/** The bot's user id in guilds, from READY */
	guildUserId;
	constructor(parent) {
		this.parent = parent;
		this.selfId = parent.selfId;
		this.internal = parent.internal.guild;
		this.streams = new StreamStates(parent.ctx);
	}
	get user() {
		return this.parent.user;
	}
	get ctx() {
		return this.parent.ctx;
	}
	get config() {
		return this.parent.config;
	}
	get names() {
		return this.parent.names;
	}
	event(type, data) {
		return this.parent.event(type, guildResource(data, "event", this.selfId, this.guildUserId));
	}
	async createDirectChannel(userId, guildId) {
		const source = guildId?.includes("_") ? guildId.split("_")[0] : guildId;
		const dms = await this.internal.createDMS({
			recipient_id: userId,
			source_guild_id: source
		});
		return {
			id: `${dms.guild_id}_${dms.channel_id}`,
			type: Channel.Type.DIRECT
		};
	}
	async getMessage(channelId, messageId) {
		assertGuildChannel(channelId, "getMessage");
		const { message } = await this.internal.getMessage(channelId, messageId);
		return {
			id: message.id,
			content: decodeGuildContent(this, message).join(""),
			user: message.author ? {
				id: message.author.id,
				name: message.author.username,
				avatar: message.author.avatar
			} : void 0,
			channel: {
				id: message.channel_id,
				type: Channel.Type.TEXT
			},
			guild: { id: message.guild_id },
			created_at: Date.parse(message.timestamp) || void 0
		};
	}
	async deleteMessage(channelId, messageId) {
		if (channelId.includes("_")) await this.internal.deleteDM(channelId.split("_")[0], messageId);
		else await this.internal.deleteMessage(channelId, messageId);
	}
	async getUser(userId, guildId) {
		if (!guildId) return {
			id: userId,
			name: this.names.get(this.platform, userId)
		};
		return (await this.getGuildMember(guildId, userId)).user ?? { id: userId };
	}
	async getGuildList(next) {
		const limit = 100;
		const guilds = await this.internal.getGuilds({
			...next ? { after: next } : {},
			limit
		});
		return {
			data: guilds.map(decodeGuild),
			next: guilds.length === limit ? guilds[guilds.length - 1].id : void 0
		};
	}
	async getGuild(guildId) {
		return decodeGuild(await this.internal.getGuild(guildId.split("_")[0]));
	}
	async getChannelList(guildId) {
		return { data: (await this.internal.getChannels(guildId.split("_")[0])).map(decodeChannel) };
	}
	async getChannel(channelId) {
		return decodeChannel(await this.internal.getChannel(channelId));
	}
	async createChannel(guildId, data) {
		const type = data.type === Channel.Type.CATEGORY ? 4 : data.type === Channel.Type.VOICE ? 2 : 0;
		return decodeChannel(await this.internal.createGuildChannel(guildId.split("_")[0], {
			name: data.name,
			type,
			parent_id: data.parentId ?? data.parent_id,
			position: data.position,
			sub_type: data.sub_type ?? 0,
			private_type: data.private_type ?? 0,
			speak_permission: data.speak_permission ?? 1,
			private_user_ids: data.private_user_ids ?? [],
			application_id: data.application_id
		}));
	}
	async updateChannel(channelId, data) {
		assertGuildChannel(channelId, "updateChannel");
		await this.internal.modifyChannel(channelId, {
			name: data.name,
			position: data.position,
			parent_id: data.parentId ?? data.parent_id,
			private_type: data.private_type,
			speak_permission: data.speak_permission
		});
	}
	async deleteChannel(channelId) {
		assertGuildChannel(channelId, "deleteChannel");
		await this.internal.deleteChannel(channelId);
	}
	/** QQ has no per-channel mute: this mutes the whole guild (30 days), `enable` false lifts it. */
	async muteChannel(channelId, guildId, enable = true) {
		assertGuildChannel(channelId, "muteChannel");
		const target = guildId?.split("_")[0] ?? (await this.internal.getChannel(channelId)).guild_id;
		await this.internal.muteGuildOrMembers(target, { mute_seconds: enable ? "2592000" : "0" });
	}
	async getChannelOnlineNums(channelId) {
		assertGuildChannel(channelId, "getChannelOnlineNums");
		return (await this.internal.getChannelOnlineNums(channelId)).online_nums;
	}
	async getChannelUserPermissions(channelId, userId) {
		assertGuildChannel(channelId, "getChannelUserPermissions");
		return this.internal.getChannelMemberPermissions(channelId, userId);
	}
	async setChannelUserPermissions(channelId, userId, data) {
		assertGuildChannel(channelId, "setChannelUserPermissions");
		await this.internal.modifyChannelMemberPermissions(channelId, userId, data);
	}
	async getChannelRolePermissions(channelId, roleId) {
		assertGuildChannel(channelId, "getChannelRolePermissions");
		return this.internal.getChannelRole(channelId, roleId);
	}
	async setChannelRolePermissions(channelId, roleId, data) {
		assertGuildChannel(channelId, "setChannelRolePermissions");
		await this.internal.modifyChannelRole(channelId, roleId, data);
	}
	async setChannelMic(channelId) {
		assertGuildChannel(channelId, "setChannelMic");
		await this.internal.setChannelMic(channelId);
	}
	async removeChannelMic(channelId) {
		assertGuildChannel(channelId, "removeChannelMic");
		await this.internal.removeChannelMic(channelId);
	}
	/** status: 0 play `audio_url`, 1 pause, 2 resume, 3 stop */
	async controlChannelAudio(channelId, data) {
		assertGuildChannel(channelId, "controlChannelAudio");
		await this.internal.controlChannelAudio(channelId, data);
	}
	async getGuildMemberList(guildId, next) {
		const members = await this.internal.getGuildMembers(guildId.split("_")[0], {
			limit: 400,
			...next ? { after: next } : {}
		});
		return {
			data: members.map((member) => decodeGuildMember(this, member)),
			next: members[members.length - 1]?.user?.id
		};
	}
	async getGuildMember(guildId, userId) {
		return decodeGuildMember(this, await this.internal.getGuildMember(guildId.split("_")[0], userId));
	}
	async kickGuildMember(guildId, userId) {
		await this.internal.removeGuildMember(guildId.split("_")[0], userId);
	}
	/** `duration` in ms; 0 lifts the mute. */
	async muteGuildMember(guildId, userId, duration) {
		await this.internal.muteGuildMember(guildId.split("_")[0], userId, { mute_seconds: Math.floor(duration / 1e3) });
	}
	/** `emoji` is `<type>:<id>`, as reaction events report it. */
	async createReaction(channelId, messageId, emoji) {
		const [type, id] = emoji.split(":");
		await this.internal.createReaction(channelId, messageId, type, id);
	}
	async deleteReaction(channelId, messageId, emoji) {
		const [type, id] = emoji.split(":");
		await this.internal.deleteReaction(channelId, messageId, type, id);
	}
	async getReactionList(channelId, messageId, emoji, next) {
		const [type, id] = emoji.split(":");
		const { users, cookie } = await this.internal.getReactions(channelId, messageId, type, id, {
			limit: 50,
			...next ? { cookie: next } : {}
		});
		return {
			data: (users ?? []).map((user) => ({
				id: user.id,
				name: user.username,
				avatar: user.avatar
			})),
			next: cookie || void 0
		};
	}
	/**
	* One guild message, citing the latest message of the channel within its window when there is one. A local
	* image goes as multipart, a remote one by URL; a message under audit resolves once the audit is through.
	*/
	async deliver(channelId, data, options = {}) {
		const direct = channelId.includes("_");
		const path = direct ? `/dms/${encodeURIComponent(channelId.split("_")[0])}/messages` : `/channels/${encodeURIComponent(channelId)}/messages`;
		let body = { ...data };
		if (options.quote && !body.message_reference) body.message_reference = { message_id: options.quote };
		const context = options.passive?.messageId ? void 0 : this.passive.pick(channelId, options.replyTo ?? options.quote);
		const msgId = options.passive?.messageId ?? context?.id;
		if (msgId) {
			if (!options.passive?.messageId && context?.kind === "event") body.event_id = msgId;
			else body.msg_id = msgId;
		}
		if (options.passive?.eventId) body.event_id = options.passive.eventId;
		const key = msgId ?? body.event_id;
		if (options.streamText && key && !body.markdown) {
			body = {
				...body,
				msg_type: MessageType.Markdown,
				markdown: { content: textToMarkdown(body.content ?? "") || " " }
			};
			delete body.content;
		}
		const streaming = this.config.autoStreamText.includes("guild");
		if (!streaming) delete body.stream;
		if (streaming && (options.streamText || options.autoStream)) this.streams.apply(key, body, !!key, options.endStream);
		else if (!body.stream) this.streams.clear(key);
		if (typeof body.content === "string" && !body.content.trim()) delete body.content;
		if (body.keyboard) body.bot_appid = this.selfId;
		let file = options.file;
		let fileUrl = options.fileUrl;
		for (let retried = false;; retried = true) {
			let res;
			try {
				if (file) {
					const form = new FormData();
					if (body.content) form.append("content", body.content);
					if (body.msg_id) form.append("msg_id", body.msg_id);
					if (body.event_id) form.append("event_id", body.event_id);
					form.append("file_image", new Blob([new Uint8Array(file.data)]), file.name);
					res = await this.parent.api.request("POST", path, void 0, { form });
				} else res = await this.parent.api.request("POST", path, fileUrl ? {
					...body,
					image: fileUrl
				} : body);
			} catch (e) {
				if (!retried && fileUrl && e instanceof ApiError && e.code !== void 0 && this.config.retryWhen.includes(e.code)) {
					file = await loadMedia(fileUrl);
					fileUrl = void 0;
					continue;
				}
				throw e;
			}
			let id = res?.id;
			let timestamp = res?.timestamp;
			const auditId = res?.code === UNDER_AUDIT ? res.data?.message_audit?.audit_id : res?.audit_id;
			if (!id && auditId && this.config.intents.includes("MESSAGE_AUDIT")) {
				const audited = await this.parent.audits.wait(auditId);
				id = audited?.message_id;
				timestamp = audited?.create_time || audited?.audit_time;
			}
			this.streams.update(key, body, id);
			if (id) {
				this.parent.stats.sent(body.stream);
				logMessage(this.parent.ctx, "发", `${direct ? "private:" : ""}qqguild:${channelId}`, options.markup ?? data.content ?? "", void 0, body.stream);
			}
			return resource(this, channelId, direct, options.markup ?? data.content ?? "", id, timestamp);
		}
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/gateway.ts
/** Close codes after which the connection must not come back (bot.q.qq.com, websocket error codes) */
var FATAL = /* @__PURE__ */ new Map([
	[4001, "无效的 opcode"],
	[4002, "无效的 payload"],
	[4010, "无效的 shard"],
	[4011, "连接需要处理的 guild 过多"],
	[4012, "无效的 version"],
	[4013, "无效的 intent, 检查订阅的事件"],
	[4014, "intent 无权限, 检查订阅的事件"],
	[4914, "机器人已下架, 只能连接沙箱环境"],
	[4915, "机器人已封禁"]
]);
/** The session is gone: identify again instead of resuming */
function sessionLost(code) {
	return code === 4006 || code === 4007 || code >= 4900 && code <= 4913;
}
var BACKOFF = [
	1,
	2,
	5,
	10,
	30,
	60
];
var STABLE = 3e4;
/**
* The event gateway: identify, or resume a dropped session so missed events are replayed; heartbeat with the
* last sequence number, and reconnect when a heartbeat goes unanswered.
*/
var Gateway = class {
	ctx;
	api;
	intents;
	handlers;
	backoff;
	options;
	socket;
	sessionId = "";
	seq = null;
	acked = true;
	attempt = 0;
	readyAt = 0;
	stopped = false;
	stopHeartbeat;
	stopRetry;
	logger;
	constructor(ctx, api, intents, handlers, backoff = BACKOFF.map((seconds) => seconds * 1e3), options = {}) {
		this.ctx = ctx;
		this.api = api;
		this.intents = intents;
		this.handlers = handlers;
		this.backoff = backoff;
		this.options = options;
		this.logger = ctx.logger("qq-official");
	}
	start() {
		this.stopped = false;
		this.logger.info("正在连接 QQ 官方机器人网关");
		this.connect();
	}
	stop() {
		if (!this.stopped) this.logger.info("QQ 官方机器人网关已停止");
		this.stopped = true;
		this.stopRetry?.();
		this.stopHeartbeat?.();
		const socket = this.socket;
		this.socket = void 0;
		socket?.close(1e3);
		this.handlers.status(Status.OFFLINE);
	}
	async connect() {
		this.stopRetry = void 0;
		if (this.stopped) return;
		this.handlers.status(this.sessionId ? Status.RECONNECT : Status.CONNECT);
		let url;
		try {
			url = this.options.url || this.onApiHost((await this.api.request("GET", "/gateway")).url);
		} catch (e) {
			if (e instanceof CredentialError) return this.halt(e.message);
			this.logger.warn("获取网关地址失败: %s", e.message);
			return this.retry();
		}
		if (this.stopped) return;
		let socket;
		try {
			socket = new WebSocket(url);
		} catch (e) {
			this.logger.warn("网关地址无效 %s: %s", url, e.message);
			return this.retry();
		}
		this.socket = socket;
		socket.on("message", (data) => this.receive(socket, data));
		socket.on("close", (code, reason) => this.closed(socket, code, reason.toString()));
		socket.on("error", (e) => this.logger.warn("网关连接出错: %s", e.message));
	}
	onApiHost(url) {
		if (!this.api.base) return url;
		try {
			const gateway = new URL(url);
			if (!/(^|\.)qq\.com$/i.test(gateway.hostname)) return url;
			gateway.host = new URL(this.api.base).host;
			return gateway.toString();
		} catch {
			return url;
		}
	}
	receive(socket, data) {
		let payload;
		try {
			payload = JSON.parse(data.toString());
		} catch {
			return this.logger.warn("无法解析的网关消息: %s", data.toString().slice(0, 200));
		}
		if (this.options.debug && payload.op !== Opcode.HeartbeatAck) this.logger.info("网关消息: %o", payload);
		switch (payload.op) {
			case Opcode.Hello:
				this.hello(socket, payload.d.heartbeat_interval);
				return;
			case Opcode.HeartbeatAck:
				this.acked = true;
				return;
			case Opcode.Heartbeat: return this.sendHeartbeat(socket);
			case Opcode.Dispatch: return this.dispatch(payload);
			case Opcode.Reconnect:
				this.logger.info("网关要求重连");
				return socket.close(4e3, "reconnect requested");
			case Opcode.InvalidSession:
				this.logger.warn("会话失效, 重新鉴权");
				this.sessionId = "";
				this.seq = null;
				return socket.close(4e3, "invalid session");
		}
	}
	async hello(socket, interval) {
		let token;
		try {
			token = `QQBot ${await this.api.accessToken()}`;
		} catch (e) {
			if (e instanceof CredentialError) {
				socket.close(1e3);
				return this.halt(e.message);
			}
			this.logger.warn("%s", e.message);
			return socket.close(4e3, "no access token");
		}
		if (this.socket !== socket) return;
		this.acked = true;
		if (this.sessionId) socket.send(JSON.stringify({
			op: Opcode.Resume,
			d: {
				token,
				session_id: this.sessionId,
				seq: this.seq
			}
		}));
		else socket.send(JSON.stringify({
			op: Opcode.Identify,
			d: {
				token,
				intents: this.intents,
				shard: [0, 1]
			}
		}));
		this.stopHeartbeat?.();
		this.stopHeartbeat = this.ctx.interval(() => this.heartbeat(socket), interval);
	}
	heartbeat(socket) {
		if (!this.acked) {
			this.logger.warn("网关心跳无响应, 重新连接");
			this.stopHeartbeat?.();
			this.stopHeartbeat = void 0;
			return socket.terminate();
		}
		this.acked = false;
		this.sendHeartbeat(socket);
	}
	sendHeartbeat(socket) {
		if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({
			op: Opcode.Heartbeat,
			d: this.seq
		}));
	}
	dispatch(payload) {
		if (typeof payload.s === "number") this.seq = payload.s;
		if (payload.t === "READY") {
			const data = payload.d;
			this.sessionId = data.session_id;
			this.readyAt = Date.now();
			this.handlers.ready(data);
			this.handlers.status(Status.ONLINE);
		} else if (payload.t === "RESUMED") {
			this.readyAt = Date.now();
			this.logger.info("网关会话已恢复");
			this.handlers.status(Status.ONLINE);
		} else try {
			this.handlers.dispatch(payload);
		} catch (e) {
			this.logger.warn("处理事件 %s 失败: %s", payload.t, e.message);
		}
	}
	closed(socket, code, reason) {
		if (this.socket !== socket) return;
		this.socket = void 0;
		this.stopHeartbeat?.();
		this.stopHeartbeat = void 0;
		if (this.stopped) return;
		const fatal = FATAL.get(code);
		if (fatal) return this.halt(`网关断开 (${code}): ${fatal}`);
		if (sessionLost(code)) {
			this.sessionId = "";
			this.seq = null;
		}
		if (code === 4004) this.api.invalidateToken();
		if (this.readyAt && Date.now() - this.readyAt > STABLE) this.attempt = 0;
		this.readyAt = 0;
		this.logger.info("网关连接断开 (%d%s), 准备重连", code, reason ? `: ${reason}` : "");
		this.retry(code === 4008 ? 1e4 : 0);
	}
	retry(atLeast = 0) {
		this.handlers.status(Status.RECONNECT);
		const delay = Math.max(atLeast, this.backoff[Math.min(this.attempt, this.backoff.length - 1)]);
		this.attempt++;
		this.stopRetry = this.ctx.timeout(() => void this.connect(), delay);
	}
	halt(message) {
		this.logger.error("%s, 已停止重连", message);
		this.stopped = true;
		this.handlers.status(Status.OFFLINE);
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/statsRoutes.ts
function createQQOfficialStatsRoutes(read) {
	return new Hono().get("/qq-official/stats", (c) => {
		c.header("Cache-Control", "no-store");
		return c.json({
			success: true,
			data: read()
		});
	});
}
/** The bot runs without WebUI; its authenticated stats route follows the optional service's lifetime. */
function mountQQOfficialStatsRoutes(ctx, read) {
	ctx.inject(["webuiServer"], (ctx) => {
		ctx.webuiServer.route("/api/qq-official/stats", new Hono().route("/api", createQQOfficialStatsRoutes(read)));
	});
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/users.ts
var LIMIT = 2e4;
var SAVE_DELAY = 5e3;
/**
* Names seen in events, by platform and user id: most events leave them out (C2C messages, interactions, member
* events), so they are filled in from here, and kept in a file in the plugin's data directory.
*/
var UserNames = class {
	ctx;
	options;
	names = /* @__PURE__ */ new Map();
	file;
	disposeSave;
	logger;
	constructor(ctx, options) {
		this.ctx = ctx;
		this.options = options;
		this.logger = ctx.logger("qq-official");
	}
	async load() {
		if (!this.options.persist) return;
		let storage;
		try {
			storage = this.ctx.storage;
		} catch {}
		if (!storage) return;
		const safe = this.options.appId.replace(/[^\w-]/g, "_");
		try {
			this.file = path.join(await storage.dir(), `usernames-${safe}.json`);
			const data = JSON.parse(await readFile(this.file, "utf8"));
			for (const [key, name] of Object.entries(data)) if (typeof name === "string" && !this.names.has(key)) this.names.set(key, name);
		} catch (e) {
			if (e.code !== "ENOENT") this.logger.warn("读取用户名缓存失败: %s", e.message);
		}
	}
	get(platform, userId) {
		return this.names.get(`${platform}:${userId}`);
	}
	set(platform, userId, name) {
		const key = `${platform}:${userId}`;
		name = name?.trim();
		if (!userId || !name || this.names.get(key) === name) return;
		this.names.delete(key);
		this.names.set(key, name);
		while (this.names.size > LIMIT) this.names.delete(this.names.keys().next().value);
		this.scheduleSave();
	}
	/** Asks the lookup service, when one is set. */
	async lookup(userId) {
		const api = this.options.lookupApi?.trim();
		if (!api || !userId) return;
		try {
			const url = new URL(api);
			url.searchParams.set("appid", this.options.appId);
			url.searchParams.set("openid", userId);
			const body = await (await fetch(url, { signal: AbortSignal.timeout(1e4) })).json();
			if (body?.code !== 1 || !body.data) return;
			return {
				name: body.data.nickname || void 0,
				avatar: body.data.avatar || void 0
			};
		} catch (e) {
			this.logger.warn("查询用户昵称失败: %s", e.message);
		}
	}
	async dispose() {
		if (!this.disposeSave) return;
		this.disposeSave();
		this.disposeSave = void 0;
		await this.save();
	}
	scheduleSave() {
		if (!this.file || this.disposeSave) return;
		this.disposeSave = this.ctx.timeout(() => {
			this.disposeSave = void 0;
			this.save();
		}, SAVE_DELAY);
	}
	async save() {
		if (!this.file) return;
		try {
			await mkdir(path.dirname(this.file), { recursive: true });
			await writeFile(this.file, JSON.stringify(Object.fromEntries(this.names)));
		} catch (e) {
			this.logger.warn("保存用户名缓存失败: %s", e.message);
		}
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/config.ts
var INTENTS = [
	["GROUP_AND_C2C_EVENT", "群聊和单聊消息、加好友、机器人进退群、群消息接收开关"],
	["GROUP_MEMBER_EVENT", "群成员进出、入群申请"],
	["INTERACTION", "按钮回调等互动事件"],
	["MESSAGE_AUDIT", "消息审核结果"],
	["GUILDS", "频道和子频道的创建、变更、删除"],
	["GUILD_MEMBERS", "频道成员进出、变更"],
	["PUBLIC_GUILD_MESSAGES", "频道里 @ 机器人的消息"],
	["GUILD_MESSAGES", "频道全部消息（仅私域）"],
	["DIRECT_MESSAGE", "频道私信"],
	["GUILD_MESSAGE_REACTIONS", "频道表情表态"],
	["FORUMS_EVENT", "论坛（仅私域）"],
	["OPEN_FORUMS_EVENT", "论坛（公域）"],
	["AUDIO_ACTION", "音频播放和上下麦"],
	["AUDIO_OR_LIVE_CHANNEL_MEMBER", "音视频 / 直播子频道成员进出"]
];
var DEFAULT_INTENTS = [
	"GROUP_AND_C2C_EVENT",
	"GROUP_MEMBER_EVENT",
	"INTERACTION",
	"MESSAGE_AUDIT",
	"GUILDS",
	"GUILD_MEMBERS",
	"PUBLIC_GUILD_MESSAGES",
	"DIRECT_MESSAGE",
	"GUILD_MESSAGE_REACTIONS",
	"OPEN_FORUMS_EVENT",
	"AUDIO_ACTION",
	"AUDIO_OR_LIVE_CHANNEL_MEMBER"
];
var name$15 = (max) => Schema.string().required().description(`名称，最多 ${max} 个字符，一个汉字算 2 个`);
var MenuItem = Schema.union([
	Schema.object({
		type: Schema.const("send_message").required().description("发送"),
		name: name$15(10),
		value: Schema.string().default("").description("点击后填入输入框的内容")
	}).description("发送"),
	Schema.object({
		type: Schema.const("link").required().description("链接"),
		name: name$15(10),
		value: Schema.string().default("").description("跳转链接，必须以 https:// 开头")
	}).description("链接"),
	Schema.object({
		type: Schema.const("switch").required().description("开关"),
		name: name$15(10),
		value: Schema.string().default("").description("开关的唯一标识"),
		switchDefault: Schema.boolean().default(false).description("默认打开")
	}).description("开关"),
	Schema.object({
		type: Schema.const("menu").required().description("子菜单"),
		name: name$15(10),
		subMenuItems: Schema.array(Schema.object({
			type: Schema.union([Schema.const("send_message").description("发送"), Schema.const("link").description("链接")]).default("send_message").description("类型"),
			name: Schema.string().required().description("名称"),
			value: Schema.string().default("").description("发送的内容或跳转链接")
		})).max(5).default([]).description("子菜单项，最多 5 个")
	}).description("子菜单")
]);
var PanelItem = Schema.union([Schema.object({
	type: Schema.const("command").required().description("指令"),
	name: Schema.string().required().description("指令文本，最多 14 个字符"),
	description: Schema.string().default("").description("指令说明，最多 30 个字符"),
	onlyAdmin: Schema.boolean().default(false).description("仅群管理员可点击")
}).description("指令"), Schema.object({
	type: Schema.const("link").required().description("链接"),
	name: Schema.string().required().description("按钮文本，最多 14 个字符"),
	description: Schema.string().default("").description("说明，最多 30 个字符"),
	value: Schema.string().default("").description("跳转链接，必须以 https:// 开头"),
	onlyAdmin: Schema.boolean().default(false).description("仅群管理员可点击")
}).description("链接")]);
var Config$2 = Schema.object({
	appId: Schema.string().default("").description("机器人 AppID"),
	secret: Schema.string().role("secret").default("").description("机器人 AppSecret：保存后不再显示，留空保留原值"),
	sandbox: Schema.boolean().default(false).description("连接沙箱环境"),
	type: Schema.union([Schema.const("private").description("私域"), Schema.const("public").description("公域")]).default("private").description("机器人类型：私域机器人订阅了频道全部消息时，不再重复处理 @ 消息"),
	intents: Schema.array(Schema.union(INTENTS.map(([value, label]) => Schema.const(value).description(label)))).role("qq-official-intents").default(DEFAULT_INTENTS).description("订阅的事件"),
	useMarkdownIfAt: Schema.boolean().default(true).hidden().description("群里 @ 某人时改用 Markdown 发送（平台只在 Markdown 里渲染 @ 某人）；关闭时写成纯文本的“@名字”，对方不会收到提醒"),
	autoStreamText: Schema.array(Schema.union([
		Schema.const("private").description("单聊"),
		Schema.const("group").description("群聊"),
		Schema.const("guild").description("频道")
	])).role("checkbox").default([]).hidden().description("用原生 Markdown 流式发送纯文本的会话"),
	retryWhen: Schema.array(Schema.natural()).default([]).hidden().description("发送遇到这些平台错误码时重试一次"),
	manualAcknowledge: Schema.boolean().default(false).hidden().description("不自动回应按钮回调，由插件自己调用回应接口"),
	privateSlash: Schema.boolean().default(false).hidden().description("单聊菜单由插件通过 bot.updateCommands() 提供；关闭时用下面配置的菜单"),
	privateMenu: Schema.array(MenuItem).max(10).default([]).hidden().description("单聊自定义菜单，最多 10 项；非空时整体覆盖平台上的菜单"),
	groupSlash: Schema.boolean().default(false).hidden().description("群聊指令面板由插件通过 bot.updateCommands() 提供；关闭时用下面配置的面板"),
	groupPanels: Schema.array(PanelItem).max(20).default([]).hidden().description("群聊指令面板，最多 20 项；非空时整体覆盖平台上的面板"),
	endpoint: Schema.string().default("").hidden().description("API 地址，留空用 https://api.bot.qq.com"),
	gatewayUrl: Schema.string().default("").hidden().description("WebSocket 网关地址，留空向平台查询"),
	userInfoApi: Schema.string().default("").hidden().description("按 openid 查询昵称的第三方接口（如 https://oiapi.net/api/Openid），留空不查询；会把用户 openid 发给该接口"),
	disableUserNamePersist: Schema.boolean().default(false).hidden().description("不把消息里见到的用户名存到磁盘"),
	debug: Schema.boolean().default(false).hidden().description("调试日志：记录收到的每个事件和每次 API 调用")
});
//#endregion
//#region src/plugin/internal/protocol/qq-official/index.ts
var qq_official_exports = /* @__PURE__ */ __exportAll({
	Config: () => Config$2,
	QQOfficialBot: () => QQOfficialBot,
	apply: () => apply$4,
	inject: () => inject$1,
	name: () => name$14
});
var name$14 = "qq-official";
var inject$1 = ["bots", "timer"];
/**
* One QQ open platform bot per AppID, across groups, C2C and guilds.
*/
async function apply$4(ctx, config) {
	const logger = ctx.logger("qq-official");
	const stats = new QQOfficialStatsTracker(config);
	let identity;
	mountQQOfficialStatsRoutes(ctx, () => stats.snapshot(identity));
	if (!config.appId.trim() || !config.secret) {
		logger.info("还没有填写 AppID 和 AppSecret，在设置页填好保存后连接");
		return;
	}
	const api = new QQOfficialApi(ctx, {
		appId: config.appId,
		secret: config.secret,
		sandbox: config.sandbox,
		endpoint: config.endpoint,
		debug: config.debug
	});
	try {
		await api.accessToken();
	} catch (e) {
		if (e instanceof CredentialError) throw e;
		logger.warn("%s", e.message);
	}
	const names = new UserNames(ctx, {
		appId: config.appId,
		persist: !config.disableUserNamePersist,
		lookupApi: config.userInfoApi
	});
	await names.load();
	const audits = new Audits(ctx);
	const bot = new QQOfficialBot(ctx, api, config, names, audits, stats);
	identity = bot;
	ctx.bots.register(bot);
	const guildEvents = config.intents.some((intent) => GUILD_INTENTS.includes(intent));
	const skipAtMessages = config.type === "private" && config.intents.includes("GUILD_MESSAGES");
	const handle = async (payload) => {
		const type = payload.t;
		await ctx.bots.dispatch(bot, bot.event("internal", {
			_type: "qq/" + type.toLowerCase().replace(/_/g, "-"),
			_data: payload.d
		}));
		if (type === "MESSAGE_AUDIT_PASS" || type === "MESSAGE_AUDIT_REJECT") return audits.settle(type === "MESSAGE_AUDIT_PASS", payload.d);
		if (type === "INTERACTION_CREATE" && payload.d?.id && !config.manualAcknowledge) bot.internal.group.acknowledgeInteraction(payload.d.id, { code: 0 }).catch((e) => logger.warn("回应按钮交互失败: %s", e.message));
		let event;
		if (GROUP_EVENTS.has(type) || type === "INTERACTION_CREATE" && !isGuildInteraction(payload)) event = decodeDispatch(bot, payload);
		else {
			if (!guildEvents) return;
			event = bot.decodeGuild(payload, { skipAtMessages });
		}
		if (!event) return;
		await nameUser(event);
		if (event.type === "message-created" && event.channel?.id && event.user?.id !== bot.selfId) {
			stats.received();
			logMessage(ctx, "收", event.channel.id, event.message?.content ?? "", event.user);
		}
		await ctx.bots.dispatch(bot, event);
	};
	const nameUser = async (event) => {
		const user = event.user;
		if (!user?.id || user.name || isGuildId(user.id) || !config.userInfoApi) return;
		const info = await names.lookup(user.id);
		if (!info?.name) return;
		user.name = info.name;
		if (info.avatar) user.avatar = info.avatar;
		names.set(bot.platform, user.id, info.name);
		if (event.member && !event.member.nick) event.member.nick = info.name;
	};
	const gateway = new Gateway(ctx, api, config.intents.reduce((bits, intent) => bits | (Intents[intent] ?? 0), 0), {
		ready(data) {
			if (data.user?.username) bot.user.name = data.user.username;
			if (data.user?.id) bot.setGuildUserId(data.user.id);
			logger.info("QQ 官方机器人已上线: %s (%s)", data.user?.username ?? "", config.appId);
			bot.initialize().catch((e) => logger.warn(e));
		},
		status: (status) => bot.setStatus(status),
		dispatch(payload) {
			if (!config.debug) logger.debug("收到事件 %s", payload.t);
			handle(payload).catch((e) => logger.warn("处理事件 %s 失败: %s", payload.t, e.message));
		}
	}, void 0, {
		url: config.gatewayUrl,
		debug: config.debug
	});
	ctx.effect(() => {
		gateway.start();
		return () => {
			gateway.stop();
			bot.menu.dispose();
			api.dispose();
			names.dispose();
		};
	});
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/settings.ts
var missing = (value) => !value.appId?.trim() || !value.secret;
var qqOfficialSettings = {
	check(value, enabled) {
		if (!enabled) return [];
		const issues = [];
		if (!value.appId.trim()) issues.push({
			path: ["appId"],
			message: "请填写 AppID"
		});
		if (!value.secret) issues.push({
			path: ["secret"],
			message: "请填写 AppSecret"
		});
		return issues;
	},
	notice: (value) => missing(value) ? "还没有填写 AppID 和 AppSecret" : void 0,
	secrets: ["secret"],
	initial: () => ({ enabled: true })
};
//#endregion
//#region node_modules/qrcode/lib/can-promise.js
var require_can_promise = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = function() {
		return typeof Promise === "function" && Promise.prototype && Promise.prototype.then;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/utils.js
var require_utils$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	var toSJISFunction;
	var CODEWORDS_COUNT = [
		0,
		26,
		44,
		70,
		100,
		134,
		172,
		196,
		242,
		292,
		346,
		404,
		466,
		532,
		581,
		655,
		733,
		815,
		901,
		991,
		1085,
		1156,
		1258,
		1364,
		1474,
		1588,
		1706,
		1828,
		1921,
		2051,
		2185,
		2323,
		2465,
		2611,
		2761,
		2876,
		3034,
		3196,
		3362,
		3532,
		3706
	];
	/**
	* Returns the QR Code size for the specified version
	*
	* @param  {Number} version QR Code version
	* @return {Number}         size of QR code
	*/
	exports.getSymbolSize = function getSymbolSize(version) {
		if (!version) throw new Error("\"version\" cannot be null or undefined");
		if (version < 1 || version > 40) throw new Error("\"version\" should be in range from 1 to 40");
		return version * 4 + 17;
	};
	/**
	* Returns the total number of codewords used to store data and EC information.
	*
	* @param  {Number} version QR Code version
	* @return {Number}         Data length in bits
	*/
	exports.getSymbolTotalCodewords = function getSymbolTotalCodewords(version) {
		return CODEWORDS_COUNT[version];
	};
	/**
	* Encode data with Bose-Chaudhuri-Hocquenghem
	*
	* @param  {Number} data Value to encode
	* @return {Number}      Encoded value
	*/
	exports.getBCHDigit = function(data) {
		let digit = 0;
		while (data !== 0) {
			digit++;
			data >>>= 1;
		}
		return digit;
	};
	exports.setToSJISFunction = function setToSJISFunction(f) {
		if (typeof f !== "function") throw new Error("\"toSJISFunc\" is not a valid function.");
		toSJISFunction = f;
	};
	exports.isKanjiModeEnabled = function() {
		return typeof toSJISFunction !== "undefined";
	};
	exports.toSJIS = function toSJIS(kanji) {
		return toSJISFunction(kanji);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/error-correction-level.js
var require_error_correction_level = /* @__PURE__ */ __commonJSMin(((exports) => {
	exports.L = { bit: 1 };
	exports.M = { bit: 0 };
	exports.Q = { bit: 3 };
	exports.H = { bit: 2 };
	function fromString(string) {
		if (typeof string !== "string") throw new Error("Param is not a string");
		switch (string.toLowerCase()) {
			case "l":
			case "low": return exports.L;
			case "m":
			case "medium": return exports.M;
			case "q":
			case "quartile": return exports.Q;
			case "h":
			case "high": return exports.H;
			default: throw new Error("Unknown EC Level: " + string);
		}
	}
	exports.isValid = function isValid(level) {
		return level && typeof level.bit !== "undefined" && level.bit >= 0 && level.bit < 4;
	};
	exports.from = function from(value, defaultValue) {
		if (exports.isValid(value)) return value;
		try {
			return fromString(value);
		} catch (e) {
			return defaultValue;
		}
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/bit-buffer.js
var require_bit_buffer = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	function BitBuffer() {
		this.buffer = [];
		this.length = 0;
	}
	BitBuffer.prototype = {
		get: function(index) {
			const bufIndex = Math.floor(index / 8);
			return (this.buffer[bufIndex] >>> 7 - index % 8 & 1) === 1;
		},
		put: function(num, length) {
			for (let i = 0; i < length; i++) this.putBit((num >>> length - i - 1 & 1) === 1);
		},
		getLengthInBits: function() {
			return this.length;
		},
		putBit: function(bit) {
			const bufIndex = Math.floor(this.length / 8);
			if (this.buffer.length <= bufIndex) this.buffer.push(0);
			if (bit) this.buffer[bufIndex] |= 128 >>> this.length % 8;
			this.length++;
		}
	};
	module.exports = BitBuffer;
}));
//#endregion
//#region node_modules/qrcode/lib/core/bit-matrix.js
var require_bit_matrix = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/**
	* Helper class to handle QR Code symbol modules
	*
	* @param {Number} size Symbol size
	*/
	function BitMatrix(size) {
		if (!size || size < 1) throw new Error("BitMatrix size must be defined and greater than 0");
		this.size = size;
		this.data = new Uint8Array(size * size);
		this.reservedBit = new Uint8Array(size * size);
	}
	/**
	* Set bit value at specified location
	* If reserved flag is set, this bit will be ignored during masking process
	*
	* @param {Number}  row
	* @param {Number}  col
	* @param {Boolean} value
	* @param {Boolean} reserved
	*/
	BitMatrix.prototype.set = function(row, col, value, reserved) {
		const index = row * this.size + col;
		this.data[index] = value;
		if (reserved) this.reservedBit[index] = true;
	};
	/**
	* Returns bit value at specified location
	*
	* @param  {Number}  row
	* @param  {Number}  col
	* @return {Boolean}
	*/
	BitMatrix.prototype.get = function(row, col) {
		return this.data[row * this.size + col];
	};
	/**
	* Applies xor operator at specified location
	* (used during masking process)
	*
	* @param {Number}  row
	* @param {Number}  col
	* @param {Boolean} value
	*/
	BitMatrix.prototype.xor = function(row, col, value) {
		this.data[row * this.size + col] ^= value;
	};
	/**
	* Check if bit at specified location is reserved
	*
	* @param {Number}   row
	* @param {Number}   col
	* @return {Boolean}
	*/
	BitMatrix.prototype.isReserved = function(row, col) {
		return this.reservedBit[row * this.size + col];
	};
	module.exports = BitMatrix;
}));
//#endregion
//#region node_modules/qrcode/lib/core/alignment-pattern.js
var require_alignment_pattern = /* @__PURE__ */ __commonJSMin(((exports) => {
	/**
	* Alignment pattern are fixed reference pattern in defined positions
	* in a matrix symbology, which enables the decode software to re-synchronise
	* the coordinate mapping of the image modules in the event of moderate amounts
	* of distortion of the image.
	*
	* Alignment patterns are present only in QR Code symbols of version 2 or larger
	* and their number depends on the symbol version.
	*/
	var getSymbolSize = require_utils$1().getSymbolSize;
	/**
	* Calculate the row/column coordinates of the center module of each alignment pattern
	* for the specified QR Code version.
	*
	* The alignment patterns are positioned symmetrically on either side of the diagonal
	* running from the top left corner of the symbol to the bottom right corner.
	*
	* Since positions are simmetrical only half of the coordinates are returned.
	* Each item of the array will represent in turn the x and y coordinate.
	* @see {@link getPositions}
	*
	* @param  {Number} version QR Code version
	* @return {Array}          Array of coordinate
	*/
	exports.getRowColCoords = function getRowColCoords(version) {
		if (version === 1) return [];
		const posCount = Math.floor(version / 7) + 2;
		const size = getSymbolSize(version);
		const intervals = size === 145 ? 26 : Math.ceil((size - 13) / (2 * posCount - 2)) * 2;
		const positions = [size - 7];
		for (let i = 1; i < posCount - 1; i++) positions[i] = positions[i - 1] - intervals;
		positions.push(6);
		return positions.reverse();
	};
	/**
	* Returns an array containing the positions of each alignment pattern.
	* Each array's element represent the center point of the pattern as (x, y) coordinates
	*
	* Coordinates are calculated expanding the row/column coordinates returned by {@link getRowColCoords}
	* and filtering out the items that overlaps with finder pattern
	*
	* @example
	* For a Version 7 symbol {@link getRowColCoords} returns values 6, 22 and 38.
	* The alignment patterns, therefore, are to be centered on (row, column)
	* positions (6,22), (22,6), (22,22), (22,38), (38,22), (38,38).
	* Note that the coordinates (6,6), (6,38), (38,6) are occupied by finder patterns
	* and are not therefore used for alignment patterns.
	*
	* let pos = getPositions(7)
	* // [[6,22], [22,6], [22,22], [22,38], [38,22], [38,38]]
	*
	* @param  {Number} version QR Code version
	* @return {Array}          Array of coordinates
	*/
	exports.getPositions = function getPositions(version) {
		const coords = [];
		const pos = exports.getRowColCoords(version);
		const posLength = pos.length;
		for (let i = 0; i < posLength; i++) for (let j = 0; j < posLength; j++) {
			if (i === 0 && j === 0 || i === 0 && j === posLength - 1 || i === posLength - 1 && j === 0) continue;
			coords.push([pos[i], pos[j]]);
		}
		return coords;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/finder-pattern.js
var require_finder_pattern = /* @__PURE__ */ __commonJSMin(((exports) => {
	var getSymbolSize = require_utils$1().getSymbolSize;
	var FINDER_PATTERN_SIZE = 7;
	/**
	* Returns an array containing the positions of each finder pattern.
	* Each array's element represent the top-left point of the pattern as (x, y) coordinates
	*
	* @param  {Number} version QR Code version
	* @return {Array}          Array of coordinates
	*/
	exports.getPositions = function getPositions(version) {
		const size = getSymbolSize(version);
		return [
			[0, 0],
			[size - FINDER_PATTERN_SIZE, 0],
			[0, size - FINDER_PATTERN_SIZE]
		];
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/mask-pattern.js
var require_mask_pattern = /* @__PURE__ */ __commonJSMin(((exports) => {
	/**
	* Data mask pattern reference
	* @type {Object}
	*/
	exports.Patterns = {
		PATTERN000: 0,
		PATTERN001: 1,
		PATTERN010: 2,
		PATTERN011: 3,
		PATTERN100: 4,
		PATTERN101: 5,
		PATTERN110: 6,
		PATTERN111: 7
	};
	/**
	* Weighted penalty scores for the undesirable features
	* @type {Object}
	*/
	var PenaltyScores = {
		N1: 3,
		N2: 3,
		N3: 40,
		N4: 10
	};
	/**
	* Check if mask pattern value is valid
	*
	* @param  {Number}  mask    Mask pattern
	* @return {Boolean}         true if valid, false otherwise
	*/
	exports.isValid = function isValid(mask) {
		return mask != null && mask !== "" && !isNaN(mask) && mask >= 0 && mask <= 7;
	};
	/**
	* Returns mask pattern from a value.
	* If value is not valid, returns undefined
	*
	* @param  {Number|String} value        Mask pattern value
	* @return {Number}                     Valid mask pattern or undefined
	*/
	exports.from = function from(value) {
		return exports.isValid(value) ? parseInt(value, 10) : void 0;
	};
	/**
	* Find adjacent modules in row/column with the same color
	* and assign a penalty value.
	*
	* Points: N1 + i
	* i is the amount by which the number of adjacent modules of the same color exceeds 5
	*/
	exports.getPenaltyN1 = function getPenaltyN1(data) {
		const size = data.size;
		let points = 0;
		let sameCountCol = 0;
		let sameCountRow = 0;
		let lastCol = null;
		let lastRow = null;
		for (let row = 0; row < size; row++) {
			sameCountCol = sameCountRow = 0;
			lastCol = lastRow = null;
			for (let col = 0; col < size; col++) {
				let module$1 = data.get(row, col);
				if (module$1 === lastCol) sameCountCol++;
				else {
					if (sameCountCol >= 5) points += PenaltyScores.N1 + (sameCountCol - 5);
					lastCol = module$1;
					sameCountCol = 1;
				}
				module$1 = data.get(col, row);
				if (module$1 === lastRow) sameCountRow++;
				else {
					if (sameCountRow >= 5) points += PenaltyScores.N1 + (sameCountRow - 5);
					lastRow = module$1;
					sameCountRow = 1;
				}
			}
			if (sameCountCol >= 5) points += PenaltyScores.N1 + (sameCountCol - 5);
			if (sameCountRow >= 5) points += PenaltyScores.N1 + (sameCountRow - 5);
		}
		return points;
	};
	/**
	* Find 2x2 blocks with the same color and assign a penalty value
	*
	* Points: N2 * (m - 1) * (n - 1)
	*/
	exports.getPenaltyN2 = function getPenaltyN2(data) {
		const size = data.size;
		let points = 0;
		for (let row = 0; row < size - 1; row++) for (let col = 0; col < size - 1; col++) {
			const last = data.get(row, col) + data.get(row, col + 1) + data.get(row + 1, col) + data.get(row + 1, col + 1);
			if (last === 4 || last === 0) points++;
		}
		return points * PenaltyScores.N2;
	};
	/**
	* Find 1:1:3:1:1 ratio (dark:light:dark:light:dark) pattern in row/column,
	* preceded or followed by light area 4 modules wide
	*
	* Points: N3 * number of pattern found
	*/
	exports.getPenaltyN3 = function getPenaltyN3(data) {
		const size = data.size;
		let points = 0;
		let bitsCol = 0;
		let bitsRow = 0;
		for (let row = 0; row < size; row++) {
			bitsCol = bitsRow = 0;
			for (let col = 0; col < size; col++) {
				bitsCol = bitsCol << 1 & 2047 | data.get(row, col);
				if (col >= 10 && (bitsCol === 1488 || bitsCol === 93)) points++;
				bitsRow = bitsRow << 1 & 2047 | data.get(col, row);
				if (col >= 10 && (bitsRow === 1488 || bitsRow === 93)) points++;
			}
		}
		return points * PenaltyScores.N3;
	};
	/**
	* Calculate proportion of dark modules in entire symbol
	*
	* Points: N4 * k
	*
	* k is the rating of the deviation of the proportion of dark modules
	* in the symbol from 50% in steps of 5%
	*/
	exports.getPenaltyN4 = function getPenaltyN4(data) {
		let darkCount = 0;
		const modulesCount = data.data.length;
		for (let i = 0; i < modulesCount; i++) darkCount += data.data[i];
		return Math.abs(Math.ceil(darkCount * 100 / modulesCount / 5) - 10) * PenaltyScores.N4;
	};
	/**
	* Return mask value at given position
	*
	* @param  {Number} maskPattern Pattern reference value
	* @param  {Number} i           Row
	* @param  {Number} j           Column
	* @return {Boolean}            Mask value
	*/
	function getMaskAt(maskPattern, i, j) {
		switch (maskPattern) {
			case exports.Patterns.PATTERN000: return (i + j) % 2 === 0;
			case exports.Patterns.PATTERN001: return i % 2 === 0;
			case exports.Patterns.PATTERN010: return j % 3 === 0;
			case exports.Patterns.PATTERN011: return (i + j) % 3 === 0;
			case exports.Patterns.PATTERN100: return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0;
			case exports.Patterns.PATTERN101: return i * j % 2 + i * j % 3 === 0;
			case exports.Patterns.PATTERN110: return (i * j % 2 + i * j % 3) % 2 === 0;
			case exports.Patterns.PATTERN111: return (i * j % 3 + (i + j) % 2) % 2 === 0;
			default: throw new Error("bad maskPattern:" + maskPattern);
		}
	}
	/**
	* Apply a mask pattern to a BitMatrix
	*
	* @param  {Number}    pattern Pattern reference number
	* @param  {BitMatrix} data    BitMatrix data
	*/
	exports.applyMask = function applyMask(pattern, data) {
		const size = data.size;
		for (let col = 0; col < size; col++) for (let row = 0; row < size; row++) {
			if (data.isReserved(row, col)) continue;
			data.xor(row, col, getMaskAt(pattern, row, col));
		}
	};
	/**
	* Returns the best mask pattern for data
	*
	* @param  {BitMatrix} data
	* @return {Number} Mask pattern reference number
	*/
	exports.getBestMask = function getBestMask(data, setupFormatFunc) {
		const numPatterns = Object.keys(exports.Patterns).length;
		let bestPattern = 0;
		let lowerPenalty = Infinity;
		for (let p = 0; p < numPatterns; p++) {
			setupFormatFunc(p);
			exports.applyMask(p, data);
			const penalty = exports.getPenaltyN1(data) + exports.getPenaltyN2(data) + exports.getPenaltyN3(data) + exports.getPenaltyN4(data);
			exports.applyMask(p, data);
			if (penalty < lowerPenalty) {
				lowerPenalty = penalty;
				bestPattern = p;
			}
		}
		return bestPattern;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/error-correction-code.js
var require_error_correction_code = /* @__PURE__ */ __commonJSMin(((exports) => {
	var ECLevel = require_error_correction_level();
	var EC_BLOCKS_TABLE = [
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		2,
		2,
		1,
		2,
		2,
		4,
		1,
		2,
		4,
		4,
		2,
		4,
		4,
		4,
		2,
		4,
		6,
		5,
		2,
		4,
		6,
		6,
		2,
		5,
		8,
		8,
		4,
		5,
		8,
		8,
		4,
		5,
		8,
		11,
		4,
		8,
		10,
		11,
		4,
		9,
		12,
		16,
		4,
		9,
		16,
		16,
		6,
		10,
		12,
		18,
		6,
		10,
		17,
		16,
		6,
		11,
		16,
		19,
		6,
		13,
		18,
		21,
		7,
		14,
		21,
		25,
		8,
		16,
		20,
		25,
		8,
		17,
		23,
		25,
		9,
		17,
		23,
		34,
		9,
		18,
		25,
		30,
		10,
		20,
		27,
		32,
		12,
		21,
		29,
		35,
		12,
		23,
		34,
		37,
		12,
		25,
		34,
		40,
		13,
		26,
		35,
		42,
		14,
		28,
		38,
		45,
		15,
		29,
		40,
		48,
		16,
		31,
		43,
		51,
		17,
		33,
		45,
		54,
		18,
		35,
		48,
		57,
		19,
		37,
		51,
		60,
		19,
		38,
		53,
		63,
		20,
		40,
		56,
		66,
		21,
		43,
		59,
		70,
		22,
		45,
		62,
		74,
		24,
		47,
		65,
		77,
		25,
		49,
		68,
		81
	];
	var EC_CODEWORDS_TABLE = [
		7,
		10,
		13,
		17,
		10,
		16,
		22,
		28,
		15,
		26,
		36,
		44,
		20,
		36,
		52,
		64,
		26,
		48,
		72,
		88,
		36,
		64,
		96,
		112,
		40,
		72,
		108,
		130,
		48,
		88,
		132,
		156,
		60,
		110,
		160,
		192,
		72,
		130,
		192,
		224,
		80,
		150,
		224,
		264,
		96,
		176,
		260,
		308,
		104,
		198,
		288,
		352,
		120,
		216,
		320,
		384,
		132,
		240,
		360,
		432,
		144,
		280,
		408,
		480,
		168,
		308,
		448,
		532,
		180,
		338,
		504,
		588,
		196,
		364,
		546,
		650,
		224,
		416,
		600,
		700,
		224,
		442,
		644,
		750,
		252,
		476,
		690,
		816,
		270,
		504,
		750,
		900,
		300,
		560,
		810,
		960,
		312,
		588,
		870,
		1050,
		336,
		644,
		952,
		1110,
		360,
		700,
		1020,
		1200,
		390,
		728,
		1050,
		1260,
		420,
		784,
		1140,
		1350,
		450,
		812,
		1200,
		1440,
		480,
		868,
		1290,
		1530,
		510,
		924,
		1350,
		1620,
		540,
		980,
		1440,
		1710,
		570,
		1036,
		1530,
		1800,
		570,
		1064,
		1590,
		1890,
		600,
		1120,
		1680,
		1980,
		630,
		1204,
		1770,
		2100,
		660,
		1260,
		1860,
		2220,
		720,
		1316,
		1950,
		2310,
		750,
		1372,
		2040,
		2430
	];
	/**
	* Returns the number of error correction block that the QR Code should contain
	* for the specified version and error correction level.
	*
	* @param  {Number} version              QR Code version
	* @param  {Number} errorCorrectionLevel Error correction level
	* @return {Number}                      Number of error correction blocks
	*/
	exports.getBlocksCount = function getBlocksCount(version, errorCorrectionLevel) {
		switch (errorCorrectionLevel) {
			case ECLevel.L: return EC_BLOCKS_TABLE[(version - 1) * 4 + 0];
			case ECLevel.M: return EC_BLOCKS_TABLE[(version - 1) * 4 + 1];
			case ECLevel.Q: return EC_BLOCKS_TABLE[(version - 1) * 4 + 2];
			case ECLevel.H: return EC_BLOCKS_TABLE[(version - 1) * 4 + 3];
			default: return;
		}
	};
	/**
	* Returns the number of error correction codewords to use for the specified
	* version and error correction level.
	*
	* @param  {Number} version              QR Code version
	* @param  {Number} errorCorrectionLevel Error correction level
	* @return {Number}                      Number of error correction codewords
	*/
	exports.getTotalCodewordsCount = function getTotalCodewordsCount(version, errorCorrectionLevel) {
		switch (errorCorrectionLevel) {
			case ECLevel.L: return EC_CODEWORDS_TABLE[(version - 1) * 4 + 0];
			case ECLevel.M: return EC_CODEWORDS_TABLE[(version - 1) * 4 + 1];
			case ECLevel.Q: return EC_CODEWORDS_TABLE[(version - 1) * 4 + 2];
			case ECLevel.H: return EC_CODEWORDS_TABLE[(version - 1) * 4 + 3];
			default: return;
		}
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/galois-field.js
var require_galois_field = /* @__PURE__ */ __commonJSMin(((exports) => {
	var EXP_TABLE = /* @__PURE__ */ new Uint8Array(512);
	var LOG_TABLE = /* @__PURE__ */ new Uint8Array(256);
	(function initTables() {
		let x = 1;
		for (let i = 0; i < 255; i++) {
			EXP_TABLE[i] = x;
			LOG_TABLE[x] = i;
			x <<= 1;
			if (x & 256) x ^= 285;
		}
		for (let i = 255; i < 512; i++) EXP_TABLE[i] = EXP_TABLE[i - 255];
	})();
	/**
	* Returns log value of n inside Galois Field
	*
	* @param  {Number} n
	* @return {Number}
	*/
	exports.log = function log(n) {
		if (n < 1) throw new Error("log(" + n + ")");
		return LOG_TABLE[n];
	};
	/**
	* Returns anti-log value of n inside Galois Field
	*
	* @param  {Number} n
	* @return {Number}
	*/
	exports.exp = function exp(n) {
		return EXP_TABLE[n];
	};
	/**
	* Multiplies two number inside Galois Field
	*
	* @param  {Number} x
	* @param  {Number} y
	* @return {Number}
	*/
	exports.mul = function mul(x, y) {
		if (x === 0 || y === 0) return 0;
		return EXP_TABLE[LOG_TABLE[x] + LOG_TABLE[y]];
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/polynomial.js
var require_polynomial = /* @__PURE__ */ __commonJSMin(((exports) => {
	var GF = require_galois_field();
	/**
	* Multiplies two polynomials inside Galois Field
	*
	* @param  {Uint8Array} p1 Polynomial
	* @param  {Uint8Array} p2 Polynomial
	* @return {Uint8Array}    Product of p1 and p2
	*/
	exports.mul = function mul(p1, p2) {
		const coeff = new Uint8Array(p1.length + p2.length - 1);
		for (let i = 0; i < p1.length; i++) for (let j = 0; j < p2.length; j++) coeff[i + j] ^= GF.mul(p1[i], p2[j]);
		return coeff;
	};
	/**
	* Calculate the remainder of polynomials division
	*
	* @param  {Uint8Array} divident Polynomial
	* @param  {Uint8Array} divisor  Polynomial
	* @return {Uint8Array}          Remainder
	*/
	exports.mod = function mod(divident, divisor) {
		let result = new Uint8Array(divident);
		while (result.length - divisor.length >= 0) {
			const coeff = result[0];
			for (let i = 0; i < divisor.length; i++) result[i] ^= GF.mul(divisor[i], coeff);
			let offset = 0;
			while (offset < result.length && result[offset] === 0) offset++;
			result = result.slice(offset);
		}
		return result;
	};
	/**
	* Generate an irreducible generator polynomial of specified degree
	* (used by Reed-Solomon encoder)
	*
	* @param  {Number} degree Degree of the generator polynomial
	* @return {Uint8Array}    Buffer containing polynomial coefficients
	*/
	exports.generateECPolynomial = function generateECPolynomial(degree) {
		let poly = new Uint8Array([1]);
		for (let i = 0; i < degree; i++) poly = exports.mul(poly, new Uint8Array([1, GF.exp(i)]));
		return poly;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/reed-solomon-encoder.js
var require_reed_solomon_encoder = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Polynomial = require_polynomial();
	function ReedSolomonEncoder(degree) {
		this.genPoly = void 0;
		this.degree = degree;
		if (this.degree) this.initialize(this.degree);
	}
	/**
	* Initialize the encoder.
	* The input param should correspond to the number of error correction codewords.
	*
	* @param  {Number} degree
	*/
	ReedSolomonEncoder.prototype.initialize = function initialize(degree) {
		this.degree = degree;
		this.genPoly = Polynomial.generateECPolynomial(this.degree);
	};
	/**
	* Encodes a chunk of data
	*
	* @param  {Uint8Array} data Buffer containing input data
	* @return {Uint8Array}      Buffer containing encoded data
	*/
	ReedSolomonEncoder.prototype.encode = function encode(data) {
		if (!this.genPoly) throw new Error("Encoder not initialized");
		const paddedData = new Uint8Array(data.length + this.degree);
		paddedData.set(data);
		const remainder = Polynomial.mod(paddedData, this.genPoly);
		const start = this.degree - remainder.length;
		if (start > 0) {
			const buff = new Uint8Array(this.degree);
			buff.set(remainder, start);
			return buff;
		}
		return remainder;
	};
	module.exports = ReedSolomonEncoder;
}));
//#endregion
//#region node_modules/qrcode/lib/core/version-check.js
var require_version_check = /* @__PURE__ */ __commonJSMin(((exports) => {
	/**
	* Check if QR Code version is valid
	*
	* @param  {Number}  version QR Code version
	* @return {Boolean}         true if valid version, false otherwise
	*/
	exports.isValid = function isValid(version) {
		return !isNaN(version) && version >= 1 && version <= 40;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/regex.js
var require_regex = /* @__PURE__ */ __commonJSMin(((exports) => {
	var numeric = "[0-9]+";
	var alphanumeric = "[A-Z $%*+\\-./:]+";
	var kanji = "(?:[u3000-u303F]|[u3040-u309F]|[u30A0-u30FF]|[uFF00-uFFEF]|[u4E00-u9FAF]|[u2605-u2606]|[u2190-u2195]|u203B|[u2010u2015u2018u2019u2025u2026u201Cu201Du2225u2260]|[u0391-u0451]|[u00A7u00A8u00B1u00B4u00D7u00F7])+";
	kanji = kanji.replace(/u/g, "\\u");
	var byte = "(?:(?![A-Z0-9 $%*+\\-./:]|" + kanji + ")(?:.|[\r\n]))+";
	exports.KANJI = new RegExp(kanji, "g");
	exports.BYTE_KANJI = /* @__PURE__ */ new RegExp("[^A-Z0-9 $%*+\\-./:]+", "g");
	exports.BYTE = new RegExp(byte, "g");
	exports.NUMERIC = new RegExp(numeric, "g");
	exports.ALPHANUMERIC = new RegExp(alphanumeric, "g");
	var TEST_KANJI = new RegExp("^" + kanji + "$");
	var TEST_NUMERIC = /* @__PURE__ */ new RegExp("^[0-9]+$");
	var TEST_ALPHANUMERIC = /* @__PURE__ */ new RegExp("^[A-Z0-9 $%*+\\-./:]+$");
	exports.testKanji = function testKanji(str) {
		return TEST_KANJI.test(str);
	};
	exports.testNumeric = function testNumeric(str) {
		return TEST_NUMERIC.test(str);
	};
	exports.testAlphanumeric = function testAlphanumeric(str) {
		return TEST_ALPHANUMERIC.test(str);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/mode.js
var require_mode = /* @__PURE__ */ __commonJSMin(((exports) => {
	var VersionCheck = require_version_check();
	var Regex = require_regex();
	/**
	* Numeric mode encodes data from the decimal digit set (0 - 9)
	* (byte values 30HEX to 39HEX).
	* Normally, 3 data characters are represented by 10 bits.
	*
	* @type {Object}
	*/
	exports.NUMERIC = {
		id: "Numeric",
		bit: 1,
		ccBits: [
			10,
			12,
			14
		]
	};
	/**
	* Alphanumeric mode encodes data from a set of 45 characters,
	* i.e. 10 numeric digits (0 - 9),
	*      26 alphabetic characters (A - Z),
	*   and 9 symbols (SP, $, %, *, +, -, ., /, :).
	* Normally, two input characters are represented by 11 bits.
	*
	* @type {Object}
	*/
	exports.ALPHANUMERIC = {
		id: "Alphanumeric",
		bit: 2,
		ccBits: [
			9,
			11,
			13
		]
	};
	/**
	* In byte mode, data is encoded at 8 bits per character.
	*
	* @type {Object}
	*/
	exports.BYTE = {
		id: "Byte",
		bit: 4,
		ccBits: [
			8,
			16,
			16
		]
	};
	/**
	* The Kanji mode efficiently encodes Kanji characters in accordance with
	* the Shift JIS system based on JIS X 0208.
	* The Shift JIS values are shifted from the JIS X 0208 values.
	* JIS X 0208 gives details of the shift coded representation.
	* Each two-byte character value is compacted to a 13-bit binary codeword.
	*
	* @type {Object}
	*/
	exports.KANJI = {
		id: "Kanji",
		bit: 8,
		ccBits: [
			8,
			10,
			12
		]
	};
	/**
	* Mixed mode will contain a sequences of data in a combination of any of
	* the modes described above
	*
	* @type {Object}
	*/
	exports.MIXED = { bit: -1 };
	/**
	* Returns the number of bits needed to store the data length
	* according to QR Code specifications.
	*
	* @param  {Mode}   mode    Data mode
	* @param  {Number} version QR Code version
	* @return {Number}         Number of bits
	*/
	exports.getCharCountIndicator = function getCharCountIndicator(mode, version) {
		if (!mode.ccBits) throw new Error("Invalid mode: " + mode);
		if (!VersionCheck.isValid(version)) throw new Error("Invalid version: " + version);
		if (version >= 1 && version < 10) return mode.ccBits[0];
		else if (version < 27) return mode.ccBits[1];
		return mode.ccBits[2];
	};
	/**
	* Returns the most efficient mode to store the specified data
	*
	* @param  {String} dataStr Input data string
	* @return {Mode}           Best mode
	*/
	exports.getBestModeForData = function getBestModeForData(dataStr) {
		if (Regex.testNumeric(dataStr)) return exports.NUMERIC;
		else if (Regex.testAlphanumeric(dataStr)) return exports.ALPHANUMERIC;
		else if (Regex.testKanji(dataStr)) return exports.KANJI;
		else return exports.BYTE;
	};
	/**
	* Return mode name as string
	*
	* @param {Mode} mode Mode object
	* @returns {String}  Mode name
	*/
	exports.toString = function toString(mode) {
		if (mode && mode.id) return mode.id;
		throw new Error("Invalid mode");
	};
	/**
	* Check if input param is a valid mode object
	*
	* @param   {Mode}    mode Mode object
	* @returns {Boolean} True if valid mode, false otherwise
	*/
	exports.isValid = function isValid(mode) {
		return mode && mode.bit && mode.ccBits;
	};
	/**
	* Get mode object from its name
	*
	* @param   {String} string Mode name
	* @returns {Mode}          Mode object
	*/
	function fromString(string) {
		if (typeof string !== "string") throw new Error("Param is not a string");
		switch (string.toLowerCase()) {
			case "numeric": return exports.NUMERIC;
			case "alphanumeric": return exports.ALPHANUMERIC;
			case "kanji": return exports.KANJI;
			case "byte": return exports.BYTE;
			default: throw new Error("Unknown mode: " + string);
		}
	}
	/**
	* Returns mode from a value.
	* If value is not a valid mode, returns defaultValue
	*
	* @param  {Mode|String} value        Encoding mode
	* @param  {Mode}        defaultValue Fallback value
	* @return {Mode}                     Encoding mode
	*/
	exports.from = function from(value, defaultValue) {
		if (exports.isValid(value)) return value;
		try {
			return fromString(value);
		} catch (e) {
			return defaultValue;
		}
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/version.js
var require_version = /* @__PURE__ */ __commonJSMin(((exports) => {
	var Utils = require_utils$1();
	var ECCode = require_error_correction_code();
	var ECLevel = require_error_correction_level();
	var Mode = require_mode();
	var VersionCheck = require_version_check();
	var G18 = 7973;
	var G18_BCH = Utils.getBCHDigit(G18);
	function getBestVersionForDataLength(mode, length, errorCorrectionLevel) {
		for (let currentVersion = 1; currentVersion <= 40; currentVersion++) if (length <= exports.getCapacity(currentVersion, errorCorrectionLevel, mode)) return currentVersion;
	}
	function getReservedBitsCount(mode, version) {
		return Mode.getCharCountIndicator(mode, version) + 4;
	}
	function getTotalBitsFromDataArray(segments, version) {
		let totalBits = 0;
		segments.forEach(function(data) {
			const reservedBits = getReservedBitsCount(data.mode, version);
			totalBits += reservedBits + data.getBitsLength();
		});
		return totalBits;
	}
	function getBestVersionForMixedData(segments, errorCorrectionLevel) {
		for (let currentVersion = 1; currentVersion <= 40; currentVersion++) if (getTotalBitsFromDataArray(segments, currentVersion) <= exports.getCapacity(currentVersion, errorCorrectionLevel, Mode.MIXED)) return currentVersion;
	}
	/**
	* Returns version number from a value.
	* If value is not a valid version, returns defaultValue
	*
	* @param  {Number|String} value        QR Code version
	* @param  {Number}        defaultValue Fallback value
	* @return {Number}                     QR Code version number
	*/
	exports.from = function from(value, defaultValue) {
		if (VersionCheck.isValid(value)) return parseInt(value, 10);
		return defaultValue;
	};
	/**
	* Returns how much data can be stored with the specified QR code version
	* and error correction level
	*
	* @param  {Number} version              QR Code version (1-40)
	* @param  {Number} errorCorrectionLevel Error correction level
	* @param  {Mode}   mode                 Data mode
	* @return {Number}                      Quantity of storable data
	*/
	exports.getCapacity = function getCapacity(version, errorCorrectionLevel, mode) {
		if (!VersionCheck.isValid(version)) throw new Error("Invalid QR Code version");
		if (typeof mode === "undefined") mode = Mode.BYTE;
		const dataTotalCodewordsBits = (Utils.getSymbolTotalCodewords(version) - ECCode.getTotalCodewordsCount(version, errorCorrectionLevel)) * 8;
		if (mode === Mode.MIXED) return dataTotalCodewordsBits;
		const usableBits = dataTotalCodewordsBits - getReservedBitsCount(mode, version);
		switch (mode) {
			case Mode.NUMERIC: return Math.floor(usableBits / 10 * 3);
			case Mode.ALPHANUMERIC: return Math.floor(usableBits / 11 * 2);
			case Mode.KANJI: return Math.floor(usableBits / 13);
			case Mode.BYTE:
			default: return Math.floor(usableBits / 8);
		}
	};
	/**
	* Returns the minimum version needed to contain the amount of data
	*
	* @param  {Segment} data                    Segment of data
	* @param  {Number} [errorCorrectionLevel=H] Error correction level
	* @param  {Mode} mode                       Data mode
	* @return {Number}                          QR Code version
	*/
	exports.getBestVersionForData = function getBestVersionForData(data, errorCorrectionLevel) {
		let seg;
		const ecl = ECLevel.from(errorCorrectionLevel, ECLevel.M);
		if (Array.isArray(data)) {
			if (data.length > 1) return getBestVersionForMixedData(data, ecl);
			if (data.length === 0) return 1;
			seg = data[0];
		} else seg = data;
		return getBestVersionForDataLength(seg.mode, seg.getLength(), ecl);
	};
	/**
	* Returns version information with relative error correction bits
	*
	* The version information is included in QR Code symbols of version 7 or larger.
	* It consists of an 18-bit sequence containing 6 data bits,
	* with 12 error correction bits calculated using the (18, 6) Golay code.
	*
	* @param  {Number} version QR Code version
	* @return {Number}         Encoded version info bits
	*/
	exports.getEncodedBits = function getEncodedBits(version) {
		if (!VersionCheck.isValid(version) || version < 7) throw new Error("Invalid QR Code version");
		let d = version << 12;
		while (Utils.getBCHDigit(d) - G18_BCH >= 0) d ^= G18 << Utils.getBCHDigit(d) - G18_BCH;
		return version << 12 | d;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/format-info.js
var require_format_info = /* @__PURE__ */ __commonJSMin(((exports) => {
	var Utils = require_utils$1();
	var G15 = 1335;
	var G15_MASK = 21522;
	var G15_BCH = Utils.getBCHDigit(G15);
	/**
	* Returns format information with relative error correction bits
	*
	* The format information is a 15-bit sequence containing 5 data bits,
	* with 10 error correction bits calculated using the (15, 5) BCH code.
	*
	* @param  {Number} errorCorrectionLevel Error correction level
	* @param  {Number} mask                 Mask pattern
	* @return {Number}                      Encoded format information bits
	*/
	exports.getEncodedBits = function getEncodedBits(errorCorrectionLevel, mask) {
		const data = errorCorrectionLevel.bit << 3 | mask;
		let d = data << 10;
		while (Utils.getBCHDigit(d) - G15_BCH >= 0) d ^= G15 << Utils.getBCHDigit(d) - G15_BCH;
		return (data << 10 | d) ^ G15_MASK;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/numeric-data.js
var require_numeric_data = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Mode = require_mode();
	function NumericData(data) {
		this.mode = Mode.NUMERIC;
		this.data = data.toString();
	}
	NumericData.getBitsLength = function getBitsLength(length) {
		return 10 * Math.floor(length / 3) + (length % 3 ? length % 3 * 3 + 1 : 0);
	};
	NumericData.prototype.getLength = function getLength() {
		return this.data.length;
	};
	NumericData.prototype.getBitsLength = function getBitsLength() {
		return NumericData.getBitsLength(this.data.length);
	};
	NumericData.prototype.write = function write(bitBuffer) {
		let i, group, value;
		for (i = 0; i + 3 <= this.data.length; i += 3) {
			group = this.data.substr(i, 3);
			value = parseInt(group, 10);
			bitBuffer.put(value, 10);
		}
		const remainingNum = this.data.length - i;
		if (remainingNum > 0) {
			group = this.data.substr(i);
			value = parseInt(group, 10);
			bitBuffer.put(value, remainingNum * 3 + 1);
		}
	};
	module.exports = NumericData;
}));
//#endregion
//#region node_modules/qrcode/lib/core/alphanumeric-data.js
var require_alphanumeric_data = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Mode = require_mode();
	/**
	* Array of characters available in alphanumeric mode
	*
	* As per QR Code specification, to each character
	* is assigned a value from 0 to 44 which in this case coincides
	* with the array index
	*
	* @type {Array}
	*/
	var ALPHA_NUM_CHARS = [
		"0",
		"1",
		"2",
		"3",
		"4",
		"5",
		"6",
		"7",
		"8",
		"9",
		"A",
		"B",
		"C",
		"D",
		"E",
		"F",
		"G",
		"H",
		"I",
		"J",
		"K",
		"L",
		"M",
		"N",
		"O",
		"P",
		"Q",
		"R",
		"S",
		"T",
		"U",
		"V",
		"W",
		"X",
		"Y",
		"Z",
		" ",
		"$",
		"%",
		"*",
		"+",
		"-",
		".",
		"/",
		":"
	];
	function AlphanumericData(data) {
		this.mode = Mode.ALPHANUMERIC;
		this.data = data;
	}
	AlphanumericData.getBitsLength = function getBitsLength(length) {
		return 11 * Math.floor(length / 2) + 6 * (length % 2);
	};
	AlphanumericData.prototype.getLength = function getLength() {
		return this.data.length;
	};
	AlphanumericData.prototype.getBitsLength = function getBitsLength() {
		return AlphanumericData.getBitsLength(this.data.length);
	};
	AlphanumericData.prototype.write = function write(bitBuffer) {
		let i = 0;
		for (; i + 2 <= this.data.length; i += 2) {
			let value = ALPHA_NUM_CHARS.indexOf(this.data[i]) * 45;
			value += ALPHA_NUM_CHARS.indexOf(this.data[i + 1]);
			bitBuffer.put(value, 11);
		}
		if (this.data.length % 2) bitBuffer.put(ALPHA_NUM_CHARS.indexOf(this.data[i]), 6);
	};
	module.exports = AlphanumericData;
}));
//#endregion
//#region node_modules/qrcode/lib/core/byte-data.js
var require_byte_data = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Mode = require_mode();
	function ByteData(data) {
		this.mode = Mode.BYTE;
		if (typeof data === "string") this.data = new TextEncoder().encode(data);
		else this.data = new Uint8Array(data);
	}
	ByteData.getBitsLength = function getBitsLength(length) {
		return length * 8;
	};
	ByteData.prototype.getLength = function getLength() {
		return this.data.length;
	};
	ByteData.prototype.getBitsLength = function getBitsLength() {
		return ByteData.getBitsLength(this.data.length);
	};
	ByteData.prototype.write = function(bitBuffer) {
		for (let i = 0, l = this.data.length; i < l; i++) bitBuffer.put(this.data[i], 8);
	};
	module.exports = ByteData;
}));
//#endregion
//#region node_modules/qrcode/lib/core/kanji-data.js
var require_kanji_data = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Mode = require_mode();
	var Utils = require_utils$1();
	function KanjiData(data) {
		this.mode = Mode.KANJI;
		this.data = data;
	}
	KanjiData.getBitsLength = function getBitsLength(length) {
		return length * 13;
	};
	KanjiData.prototype.getLength = function getLength() {
		return this.data.length;
	};
	KanjiData.prototype.getBitsLength = function getBitsLength() {
		return KanjiData.getBitsLength(this.data.length);
	};
	KanjiData.prototype.write = function(bitBuffer) {
		let i = 0;
		for (; i < this.data.length; i++) {
			let value = Utils.toSJIS(this.data[i]);
			if (value >= 33088 && value <= 40956) value -= 33088;
			else if (value >= 57408 && value <= 60351) value -= 49472;
			else throw new Error("Invalid SJIS character: " + this.data[i] + "\nMake sure your charset is UTF-8");
			value = (value >>> 8 & 255) * 192 + (value & 255);
			bitBuffer.put(value, 13);
		}
	};
	module.exports = KanjiData;
}));
//#endregion
//#region node_modules/dijkstrajs/dijkstra.js
var require_dijkstra = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	/******************************************************************************
	* Created 2008-08-19.
	*
	* Dijkstra path-finding functions. Adapted from the Dijkstar Python project.
	*
	* Copyright (C) 2008
	*   Wyatt Baldwin <self@wyattbaldwin.com>
	*   All rights reserved
	*
	* Licensed under the MIT license.
	*
	*   http://www.opensource.org/licenses/mit-license.php
	*
	* THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
	* IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
	* FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
	* AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
	* LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
	* OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
	* THE SOFTWARE.
	*****************************************************************************/
	var dijkstra = {
		single_source_shortest_paths: function(graph, s, d) {
			var predecessors = {};
			var costs = {};
			costs[s] = 0;
			var open = dijkstra.PriorityQueue.make();
			open.push(s, 0);
			var closest, u, v, cost_of_s_to_u, adjacent_nodes, cost_of_e, cost_of_s_to_u_plus_cost_of_e, cost_of_s_to_v, first_visit;
			while (!open.empty()) {
				closest = open.pop();
				u = closest.value;
				cost_of_s_to_u = closest.cost;
				adjacent_nodes = graph[u] || {};
				for (v in adjacent_nodes) if (adjacent_nodes.hasOwnProperty(v)) {
					cost_of_e = adjacent_nodes[v];
					cost_of_s_to_u_plus_cost_of_e = cost_of_s_to_u + cost_of_e;
					cost_of_s_to_v = costs[v];
					first_visit = typeof costs[v] === "undefined";
					if (first_visit || cost_of_s_to_v > cost_of_s_to_u_plus_cost_of_e) {
						costs[v] = cost_of_s_to_u_plus_cost_of_e;
						open.push(v, cost_of_s_to_u_plus_cost_of_e);
						predecessors[v] = u;
					}
				}
			}
			if (typeof d !== "undefined" && typeof costs[d] === "undefined") {
				var msg = [
					"Could not find a path from ",
					s,
					" to ",
					d,
					"."
				].join("");
				throw new Error(msg);
			}
			return predecessors;
		},
		extract_shortest_path_from_predecessor_list: function(predecessors, d) {
			var nodes = [];
			var u = d;
			while (u) {
				nodes.push(u);
				predecessors[u];
				u = predecessors[u];
			}
			nodes.reverse();
			return nodes;
		},
		find_path: function(graph, s, d) {
			var predecessors = dijkstra.single_source_shortest_paths(graph, s, d);
			return dijkstra.extract_shortest_path_from_predecessor_list(predecessors, d);
		},
		/**
		* A very naive priority queue implementation.
		*/
		PriorityQueue: {
			make: function(opts) {
				var T = dijkstra.PriorityQueue, t = {}, key;
				opts = opts || {};
				for (key in T) if (T.hasOwnProperty(key)) t[key] = T[key];
				t.queue = [];
				t.sorter = opts.sorter || T.default_sorter;
				return t;
			},
			default_sorter: function(a, b) {
				return a.cost - b.cost;
			},
			/**
			* Add a new item to the queue and ensure the highest priority element
			* is at the front of the queue.
			*/
			push: function(value, cost) {
				var item = {
					value,
					cost
				};
				this.queue.push(item);
				this.queue.sort(this.sorter);
			},
			/**
			* Return the highest priority element in the queue.
			*/
			pop: function() {
				return this.queue.shift();
			},
			empty: function() {
				return this.queue.length === 0;
			}
		}
	};
	if (typeof module !== "undefined") module.exports = dijkstra;
}));
//#endregion
//#region node_modules/qrcode/lib/core/segments.js
var require_segments = /* @__PURE__ */ __commonJSMin(((exports) => {
	var Mode = require_mode();
	var NumericData = require_numeric_data();
	var AlphanumericData = require_alphanumeric_data();
	var ByteData = require_byte_data();
	var KanjiData = require_kanji_data();
	var Regex = require_regex();
	var Utils = require_utils$1();
	var dijkstra = require_dijkstra();
	/**
	* Returns UTF8 byte length
	*
	* @param  {String} str Input string
	* @return {Number}     Number of byte
	*/
	function getStringByteLength(str) {
		return unescape(encodeURIComponent(str)).length;
	}
	/**
	* Get a list of segments of the specified mode
	* from a string
	*
	* @param  {Mode}   mode Segment mode
	* @param  {String} str  String to process
	* @return {Array}       Array of object with segments data
	*/
	function getSegments(regex, mode, str) {
		const segments = [];
		let result;
		while ((result = regex.exec(str)) !== null) segments.push({
			data: result[0],
			index: result.index,
			mode,
			length: result[0].length
		});
		return segments;
	}
	/**
	* Extracts a series of segments with the appropriate
	* modes from a string
	*
	* @param  {String} dataStr Input string
	* @return {Array}          Array of object with segments data
	*/
	function getSegmentsFromString(dataStr) {
		const numSegs = getSegments(Regex.NUMERIC, Mode.NUMERIC, dataStr);
		const alphaNumSegs = getSegments(Regex.ALPHANUMERIC, Mode.ALPHANUMERIC, dataStr);
		let byteSegs;
		let kanjiSegs;
		if (Utils.isKanjiModeEnabled()) {
			byteSegs = getSegments(Regex.BYTE, Mode.BYTE, dataStr);
			kanjiSegs = getSegments(Regex.KANJI, Mode.KANJI, dataStr);
		} else {
			byteSegs = getSegments(Regex.BYTE_KANJI, Mode.BYTE, dataStr);
			kanjiSegs = [];
		}
		return numSegs.concat(alphaNumSegs, byteSegs, kanjiSegs).sort(function(s1, s2) {
			return s1.index - s2.index;
		}).map(function(obj) {
			return {
				data: obj.data,
				mode: obj.mode,
				length: obj.length
			};
		});
	}
	/**
	* Returns how many bits are needed to encode a string of
	* specified length with the specified mode
	*
	* @param  {Number} length String length
	* @param  {Mode} mode     Segment mode
	* @return {Number}        Bit length
	*/
	function getSegmentBitsLength(length, mode) {
		switch (mode) {
			case Mode.NUMERIC: return NumericData.getBitsLength(length);
			case Mode.ALPHANUMERIC: return AlphanumericData.getBitsLength(length);
			case Mode.KANJI: return KanjiData.getBitsLength(length);
			case Mode.BYTE: return ByteData.getBitsLength(length);
		}
	}
	/**
	* Merges adjacent segments which have the same mode
	*
	* @param  {Array} segs Array of object with segments data
	* @return {Array}      Array of object with segments data
	*/
	function mergeSegments(segs) {
		return segs.reduce(function(acc, curr) {
			const prevSeg = acc.length - 1 >= 0 ? acc[acc.length - 1] : null;
			if (prevSeg && prevSeg.mode === curr.mode) {
				acc[acc.length - 1].data += curr.data;
				return acc;
			}
			acc.push(curr);
			return acc;
		}, []);
	}
	/**
	* Generates a list of all possible nodes combination which
	* will be used to build a segments graph.
	*
	* Nodes are divided by groups. Each group will contain a list of all the modes
	* in which is possible to encode the given text.
	*
	* For example the text '12345' can be encoded as Numeric, Alphanumeric or Byte.
	* The group for '12345' will contain then 3 objects, one for each
	* possible encoding mode.
	*
	* Each node represents a possible segment.
	*
	* @param  {Array} segs Array of object with segments data
	* @return {Array}      Array of object with segments data
	*/
	function buildNodes(segs) {
		const nodes = [];
		for (let i = 0; i < segs.length; i++) {
			const seg = segs[i];
			switch (seg.mode) {
				case Mode.NUMERIC:
					nodes.push([
						seg,
						{
							data: seg.data,
							mode: Mode.ALPHANUMERIC,
							length: seg.length
						},
						{
							data: seg.data,
							mode: Mode.BYTE,
							length: seg.length
						}
					]);
					break;
				case Mode.ALPHANUMERIC:
					nodes.push([seg, {
						data: seg.data,
						mode: Mode.BYTE,
						length: seg.length
					}]);
					break;
				case Mode.KANJI:
					nodes.push([seg, {
						data: seg.data,
						mode: Mode.BYTE,
						length: getStringByteLength(seg.data)
					}]);
					break;
				case Mode.BYTE: nodes.push([{
					data: seg.data,
					mode: Mode.BYTE,
					length: getStringByteLength(seg.data)
				}]);
			}
		}
		return nodes;
	}
	/**
	* Builds a graph from a list of nodes.
	* All segments in each node group will be connected with all the segments of
	* the next group and so on.
	*
	* At each connection will be assigned a weight depending on the
	* segment's byte length.
	*
	* @param  {Array} nodes    Array of object with segments data
	* @param  {Number} version QR Code version
	* @return {Object}         Graph of all possible segments
	*/
	function buildGraph(nodes, version) {
		const table = {};
		const graph = { start: {} };
		let prevNodeIds = ["start"];
		for (let i = 0; i < nodes.length; i++) {
			const nodeGroup = nodes[i];
			const currentNodeIds = [];
			for (let j = 0; j < nodeGroup.length; j++) {
				const node = nodeGroup[j];
				const key = "" + i + j;
				currentNodeIds.push(key);
				table[key] = {
					node,
					lastCount: 0
				};
				graph[key] = {};
				for (let n = 0; n < prevNodeIds.length; n++) {
					const prevNodeId = prevNodeIds[n];
					if (table[prevNodeId] && table[prevNodeId].node.mode === node.mode) {
						graph[prevNodeId][key] = getSegmentBitsLength(table[prevNodeId].lastCount + node.length, node.mode) - getSegmentBitsLength(table[prevNodeId].lastCount, node.mode);
						table[prevNodeId].lastCount += node.length;
					} else {
						if (table[prevNodeId]) table[prevNodeId].lastCount = node.length;
						graph[prevNodeId][key] = getSegmentBitsLength(node.length, node.mode) + 4 + Mode.getCharCountIndicator(node.mode, version);
					}
				}
			}
			prevNodeIds = currentNodeIds;
		}
		for (let n = 0; n < prevNodeIds.length; n++) graph[prevNodeIds[n]].end = 0;
		return {
			map: graph,
			table
		};
	}
	/**
	* Builds a segment from a specified data and mode.
	* If a mode is not specified, the more suitable will be used.
	*
	* @param  {String} data             Input data
	* @param  {Mode | String} modesHint Data mode
	* @return {Segment}                 Segment
	*/
	function buildSingleSegment(data, modesHint) {
		let mode;
		const bestMode = Mode.getBestModeForData(data);
		mode = Mode.from(modesHint, bestMode);
		if (mode !== Mode.BYTE && mode.bit < bestMode.bit) throw new Error("\"" + data + "\" cannot be encoded with mode " + Mode.toString(mode) + ".\n Suggested mode is: " + Mode.toString(bestMode));
		if (mode === Mode.KANJI && !Utils.isKanjiModeEnabled()) mode = Mode.BYTE;
		switch (mode) {
			case Mode.NUMERIC: return new NumericData(data);
			case Mode.ALPHANUMERIC: return new AlphanumericData(data);
			case Mode.KANJI: return new KanjiData(data);
			case Mode.BYTE: return new ByteData(data);
		}
	}
	/**
	* Builds a list of segments from an array.
	* Array can contain Strings or Objects with segment's info.
	*
	* For each item which is a string, will be generated a segment with the given
	* string and the more appropriate encoding mode.
	*
	* For each item which is an object, will be generated a segment with the given
	* data and mode.
	* Objects must contain at least the property "data".
	* If property "mode" is not present, the more suitable mode will be used.
	*
	* @param  {Array} array Array of objects with segments data
	* @return {Array}       Array of Segments
	*/
	exports.fromArray = function fromArray(array) {
		return array.reduce(function(acc, seg) {
			if (typeof seg === "string") acc.push(buildSingleSegment(seg, null));
			else if (seg.data) acc.push(buildSingleSegment(seg.data, seg.mode));
			return acc;
		}, []);
	};
	/**
	* Builds an optimized sequence of segments from a string,
	* which will produce the shortest possible bitstream.
	*
	* @param  {String} data    Input string
	* @param  {Number} version QR Code version
	* @return {Array}          Array of segments
	*/
	exports.fromString = function fromString(data, version) {
		const graph = buildGraph(buildNodes(getSegmentsFromString(data, Utils.isKanjiModeEnabled())), version);
		const path = dijkstra.find_path(graph.map, "start", "end");
		const optimizedSegs = [];
		for (let i = 1; i < path.length - 1; i++) optimizedSegs.push(graph.table[path[i]].node);
		return exports.fromArray(mergeSegments(optimizedSegs));
	};
	/**
	* Splits a string in various segments with the modes which
	* best represent their content.
	* The produced segments are far from being optimized.
	* The output of this function is only used to estimate a QR Code version
	* which may contain the data.
	*
	* @param  {string} data Input string
	* @return {Array}       Array of segments
	*/
	exports.rawSplit = function rawSplit(data) {
		return exports.fromArray(getSegmentsFromString(data, Utils.isKanjiModeEnabled()));
	};
}));
//#endregion
//#region node_modules/qrcode/lib/core/qrcode.js
var require_qrcode = /* @__PURE__ */ __commonJSMin(((exports) => {
	var Utils = require_utils$1();
	var ECLevel = require_error_correction_level();
	var BitBuffer = require_bit_buffer();
	var BitMatrix = require_bit_matrix();
	var AlignmentPattern = require_alignment_pattern();
	var FinderPattern = require_finder_pattern();
	var MaskPattern = require_mask_pattern();
	var ECCode = require_error_correction_code();
	var ReedSolomonEncoder = require_reed_solomon_encoder();
	var Version = require_version();
	var FormatInfo = require_format_info();
	var Mode = require_mode();
	var Segments = require_segments();
	/**
	* QRCode for JavaScript
	*
	* modified by Ryan Day for nodejs support
	* Copyright (c) 2011 Ryan Day
	*
	* Licensed under the MIT license:
	*   http://www.opensource.org/licenses/mit-license.php
	*
	//---------------------------------------------------------------------
	// QRCode for JavaScript
	//
	// Copyright (c) 2009 Kazuhiko Arase
	//
	// URL: http://www.d-project.com/
	//
	// Licensed under the MIT license:
	//   http://www.opensource.org/licenses/mit-license.php
	//
	// The word "QR Code" is registered trademark of
	// DENSO WAVE INCORPORATED
	//   http://www.denso-wave.com/qrcode/faqpatent-e.html
	//
	//---------------------------------------------------------------------
	*/
	/**
	* Add finder patterns bits to matrix
	*
	* @param  {BitMatrix} matrix  Modules matrix
	* @param  {Number}    version QR Code version
	*/
	function setupFinderPattern(matrix, version) {
		const size = matrix.size;
		const pos = FinderPattern.getPositions(version);
		for (let i = 0; i < pos.length; i++) {
			const row = pos[i][0];
			const col = pos[i][1];
			for (let r = -1; r <= 7; r++) {
				if (row + r <= -1 || size <= row + r) continue;
				for (let c = -1; c <= 7; c++) {
					if (col + c <= -1 || size <= col + c) continue;
					if (r >= 0 && r <= 6 && (c === 0 || c === 6) || c >= 0 && c <= 6 && (r === 0 || r === 6) || r >= 2 && r <= 4 && c >= 2 && c <= 4) matrix.set(row + r, col + c, true, true);
					else matrix.set(row + r, col + c, false, true);
				}
			}
		}
	}
	/**
	* Add timing pattern bits to matrix
	*
	* Note: this function must be called before {@link setupAlignmentPattern}
	*
	* @param  {BitMatrix} matrix Modules matrix
	*/
	function setupTimingPattern(matrix) {
		const size = matrix.size;
		for (let r = 8; r < size - 8; r++) {
			const value = r % 2 === 0;
			matrix.set(r, 6, value, true);
			matrix.set(6, r, value, true);
		}
	}
	/**
	* Add alignment patterns bits to matrix
	*
	* Note: this function must be called after {@link setupTimingPattern}
	*
	* @param  {BitMatrix} matrix  Modules matrix
	* @param  {Number}    version QR Code version
	*/
	function setupAlignmentPattern(matrix, version) {
		const pos = AlignmentPattern.getPositions(version);
		for (let i = 0; i < pos.length; i++) {
			const row = pos[i][0];
			const col = pos[i][1];
			for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) if (r === -2 || r === 2 || c === -2 || c === 2 || r === 0 && c === 0) matrix.set(row + r, col + c, true, true);
			else matrix.set(row + r, col + c, false, true);
		}
	}
	/**
	* Add version info bits to matrix
	*
	* @param  {BitMatrix} matrix  Modules matrix
	* @param  {Number}    version QR Code version
	*/
	function setupVersionInfo(matrix, version) {
		const size = matrix.size;
		const bits = Version.getEncodedBits(version);
		let row, col, mod;
		for (let i = 0; i < 18; i++) {
			row = Math.floor(i / 3);
			col = i % 3 + size - 8 - 3;
			mod = (bits >> i & 1) === 1;
			matrix.set(row, col, mod, true);
			matrix.set(col, row, mod, true);
		}
	}
	/**
	* Add format info bits to matrix
	*
	* @param  {BitMatrix} matrix               Modules matrix
	* @param  {ErrorCorrectionLevel}    errorCorrectionLevel Error correction level
	* @param  {Number}    maskPattern          Mask pattern reference value
	*/
	function setupFormatInfo(matrix, errorCorrectionLevel, maskPattern) {
		const size = matrix.size;
		const bits = FormatInfo.getEncodedBits(errorCorrectionLevel, maskPattern);
		let i, mod;
		for (i = 0; i < 15; i++) {
			mod = (bits >> i & 1) === 1;
			if (i < 6) matrix.set(i, 8, mod, true);
			else if (i < 8) matrix.set(i + 1, 8, mod, true);
			else matrix.set(size - 15 + i, 8, mod, true);
			if (i < 8) matrix.set(8, size - i - 1, mod, true);
			else if (i < 9) matrix.set(8, 15 - i - 1 + 1, mod, true);
			else matrix.set(8, 15 - i - 1, mod, true);
		}
		matrix.set(size - 8, 8, 1, true);
	}
	/**
	* Add encoded data bits to matrix
	*
	* @param  {BitMatrix}  matrix Modules matrix
	* @param  {Uint8Array} data   Data codewords
	*/
	function setupData(matrix, data) {
		const size = matrix.size;
		let inc = -1;
		let row = size - 1;
		let bitIndex = 7;
		let byteIndex = 0;
		for (let col = size - 1; col > 0; col -= 2) {
			if (col === 6) col--;
			while (true) {
				for (let c = 0; c < 2; c++) if (!matrix.isReserved(row, col - c)) {
					let dark = false;
					if (byteIndex < data.length) dark = (data[byteIndex] >>> bitIndex & 1) === 1;
					matrix.set(row, col - c, dark);
					bitIndex--;
					if (bitIndex === -1) {
						byteIndex++;
						bitIndex = 7;
					}
				}
				row += inc;
				if (row < 0 || size <= row) {
					row -= inc;
					inc = -inc;
					break;
				}
			}
		}
	}
	/**
	* Create encoded codewords from data input
	*
	* @param  {Number}   version              QR Code version
	* @param  {ErrorCorrectionLevel}   errorCorrectionLevel Error correction level
	* @param  {ByteData} data                 Data input
	* @return {Uint8Array}                    Buffer containing encoded codewords
	*/
	function createData(version, errorCorrectionLevel, segments) {
		const buffer = new BitBuffer();
		segments.forEach(function(data) {
			buffer.put(data.mode.bit, 4);
			buffer.put(data.getLength(), Mode.getCharCountIndicator(data.mode, version));
			data.write(buffer);
		});
		const dataTotalCodewordsBits = (Utils.getSymbolTotalCodewords(version) - ECCode.getTotalCodewordsCount(version, errorCorrectionLevel)) * 8;
		if (buffer.getLengthInBits() + 4 <= dataTotalCodewordsBits) buffer.put(0, 4);
		while (buffer.getLengthInBits() % 8 !== 0) buffer.putBit(0);
		const remainingByte = (dataTotalCodewordsBits - buffer.getLengthInBits()) / 8;
		for (let i = 0; i < remainingByte; i++) buffer.put(i % 2 ? 17 : 236, 8);
		return createCodewords(buffer, version, errorCorrectionLevel);
	}
	/**
	* Encode input data with Reed-Solomon and return codewords with
	* relative error correction bits
	*
	* @param  {BitBuffer} bitBuffer            Data to encode
	* @param  {Number}    version              QR Code version
	* @param  {ErrorCorrectionLevel} errorCorrectionLevel Error correction level
	* @return {Uint8Array}                     Buffer containing encoded codewords
	*/
	function createCodewords(bitBuffer, version, errorCorrectionLevel) {
		const totalCodewords = Utils.getSymbolTotalCodewords(version);
		const dataTotalCodewords = totalCodewords - ECCode.getTotalCodewordsCount(version, errorCorrectionLevel);
		const ecTotalBlocks = ECCode.getBlocksCount(version, errorCorrectionLevel);
		const blocksInGroup1 = ecTotalBlocks - totalCodewords % ecTotalBlocks;
		const totalCodewordsInGroup1 = Math.floor(totalCodewords / ecTotalBlocks);
		const dataCodewordsInGroup1 = Math.floor(dataTotalCodewords / ecTotalBlocks);
		const dataCodewordsInGroup2 = dataCodewordsInGroup1 + 1;
		const ecCount = totalCodewordsInGroup1 - dataCodewordsInGroup1;
		const rs = new ReedSolomonEncoder(ecCount);
		let offset = 0;
		const dcData = new Array(ecTotalBlocks);
		const ecData = new Array(ecTotalBlocks);
		let maxDataSize = 0;
		const buffer = new Uint8Array(bitBuffer.buffer);
		for (let b = 0; b < ecTotalBlocks; b++) {
			const dataSize = b < blocksInGroup1 ? dataCodewordsInGroup1 : dataCodewordsInGroup2;
			dcData[b] = buffer.slice(offset, offset + dataSize);
			ecData[b] = rs.encode(dcData[b]);
			offset += dataSize;
			maxDataSize = Math.max(maxDataSize, dataSize);
		}
		const data = new Uint8Array(totalCodewords);
		let index = 0;
		let i, r;
		for (i = 0; i < maxDataSize; i++) for (r = 0; r < ecTotalBlocks; r++) if (i < dcData[r].length) data[index++] = dcData[r][i];
		for (i = 0; i < ecCount; i++) for (r = 0; r < ecTotalBlocks; r++) data[index++] = ecData[r][i];
		return data;
	}
	/**
	* Build QR Code symbol
	*
	* @param  {String} data                 Input string
	* @param  {Number} version              QR Code version
	* @param  {ErrorCorretionLevel} errorCorrectionLevel Error level
	* @param  {MaskPattern} maskPattern     Mask pattern
	* @return {Object}                      Object containing symbol data
	*/
	function createSymbol(data, version, errorCorrectionLevel, maskPattern) {
		let segments;
		if (Array.isArray(data)) segments = Segments.fromArray(data);
		else if (typeof data === "string") {
			let estimatedVersion = version;
			if (!estimatedVersion) {
				const rawSegments = Segments.rawSplit(data);
				estimatedVersion = Version.getBestVersionForData(rawSegments, errorCorrectionLevel);
			}
			segments = Segments.fromString(data, estimatedVersion || 40);
		} else throw new Error("Invalid data");
		const bestVersion = Version.getBestVersionForData(segments, errorCorrectionLevel);
		if (!bestVersion) throw new Error("The amount of data is too big to be stored in a QR Code");
		if (!version) version = bestVersion;
		else if (version < bestVersion) throw new Error("\nThe chosen QR Code version cannot contain this amount of data.\nMinimum version required to store current data is: " + bestVersion + ".\n");
		const dataBits = createData(version, errorCorrectionLevel, segments);
		const modules = new BitMatrix(Utils.getSymbolSize(version));
		setupFinderPattern(modules, version);
		setupTimingPattern(modules);
		setupAlignmentPattern(modules, version);
		setupFormatInfo(modules, errorCorrectionLevel, 0);
		if (version >= 7) setupVersionInfo(modules, version);
		setupData(modules, dataBits);
		if (isNaN(maskPattern)) maskPattern = MaskPattern.getBestMask(modules, setupFormatInfo.bind(null, modules, errorCorrectionLevel));
		MaskPattern.applyMask(maskPattern, modules);
		setupFormatInfo(modules, errorCorrectionLevel, maskPattern);
		return {
			modules,
			version,
			errorCorrectionLevel,
			maskPattern,
			segments
		};
	}
	/**
	* QR Code
	*
	* @param {String | Array} data                 Input data
	* @param {Object} options                      Optional configurations
	* @param {Number} options.version              QR Code version
	* @param {String} options.errorCorrectionLevel Error correction level
	* @param {Function} options.toSJISFunc         Helper func to convert utf8 to sjis
	*/
	exports.create = function create(data, options) {
		if (typeof data === "undefined" || data === "") throw new Error("No input text");
		let errorCorrectionLevel = ECLevel.M;
		let version;
		let mask;
		if (typeof options !== "undefined") {
			errorCorrectionLevel = ECLevel.from(options.errorCorrectionLevel, ECLevel.M);
			version = Version.from(options.version);
			mask = MaskPattern.from(options.maskPattern);
			if (options.toSJISFunc) Utils.setToSJISFunction(options.toSJISFunc);
		}
		return createSymbol(data, version, errorCorrectionLevel, mask);
	};
}));
//#endregion
//#region node_modules/pngjs/lib/chunkstream.js
var require_chunkstream = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var util$5 = __require("util");
	var Stream$2 = __require("stream");
	var ChunkStream = module.exports = function() {
		Stream$2.call(this);
		this._buffers = [];
		this._buffered = 0;
		this._reads = [];
		this._paused = false;
		this._encoding = "utf8";
		this.writable = true;
	};
	util$5.inherits(ChunkStream, Stream$2);
	ChunkStream.prototype.read = function(length, callback) {
		this._reads.push({
			length: Math.abs(length),
			allowLess: length < 0,
			func: callback
		});
		process.nextTick(function() {
			this._process();
			if (this._paused && this._reads && this._reads.length > 0) {
				this._paused = false;
				this.emit("drain");
			}
		}.bind(this));
	};
	ChunkStream.prototype.write = function(data, encoding) {
		if (!this.writable) {
			this.emit("error", /* @__PURE__ */ new Error("Stream not writable"));
			return false;
		}
		let dataBuffer;
		if (Buffer.isBuffer(data)) dataBuffer = data;
		else dataBuffer = Buffer.from(data, encoding || this._encoding);
		this._buffers.push(dataBuffer);
		this._buffered += dataBuffer.length;
		this._process();
		if (this._reads && this._reads.length === 0) this._paused = true;
		return this.writable && !this._paused;
	};
	ChunkStream.prototype.end = function(data, encoding) {
		if (data) this.write(data, encoding);
		this.writable = false;
		if (!this._buffers) return;
		if (this._buffers.length === 0) this._end();
		else {
			this._buffers.push(null);
			this._process();
		}
	};
	ChunkStream.prototype.destroySoon = ChunkStream.prototype.end;
	ChunkStream.prototype._end = function() {
		if (this._reads.length > 0) this.emit("error", /* @__PURE__ */ new Error("Unexpected end of input"));
		this.destroy();
	};
	ChunkStream.prototype.destroy = function() {
		if (!this._buffers) return;
		this.writable = false;
		this._reads = null;
		this._buffers = null;
		this.emit("close");
	};
	ChunkStream.prototype._processReadAllowingLess = function(read) {
		this._reads.shift();
		let smallerBuf = this._buffers[0];
		if (smallerBuf.length > read.length) {
			this._buffered -= read.length;
			this._buffers[0] = smallerBuf.slice(read.length);
			read.func.call(this, smallerBuf.slice(0, read.length));
		} else {
			this._buffered -= smallerBuf.length;
			this._buffers.shift();
			read.func.call(this, smallerBuf);
		}
	};
	ChunkStream.prototype._processRead = function(read) {
		this._reads.shift();
		let pos = 0;
		let count = 0;
		let data = Buffer.alloc(read.length);
		while (pos < read.length) {
			let buf = this._buffers[count++];
			let len = Math.min(buf.length, read.length - pos);
			buf.copy(data, pos, 0, len);
			pos += len;
			if (len !== buf.length) this._buffers[--count] = buf.slice(len);
		}
		if (count > 0) this._buffers.splice(0, count);
		this._buffered -= read.length;
		read.func.call(this, data);
	};
	ChunkStream.prototype._process = function() {
		try {
			while (this._buffered > 0 && this._reads && this._reads.length > 0) {
				let read = this._reads[0];
				if (read.allowLess) this._processReadAllowingLess(read);
				else if (this._buffered >= read.length) this._processRead(read);
				else break;
			}
			if (this._buffers && !this.writable) this._end();
		} catch (ex) {
			this.emit("error", ex);
		}
	};
}));
//#endregion
//#region node_modules/pngjs/lib/interlace.js
var require_interlace = /* @__PURE__ */ __commonJSMin(((exports) => {
	var imagePasses = [
		{
			x: [0],
			y: [0]
		},
		{
			x: [4],
			y: [0]
		},
		{
			x: [0, 4],
			y: [4]
		},
		{
			x: [2, 6],
			y: [0, 4]
		},
		{
			x: [
				0,
				2,
				4,
				6
			],
			y: [2, 6]
		},
		{
			x: [
				1,
				3,
				5,
				7
			],
			y: [
				0,
				2,
				4,
				6
			]
		},
		{
			x: [
				0,
				1,
				2,
				3,
				4,
				5,
				6,
				7
			],
			y: [
				1,
				3,
				5,
				7
			]
		}
	];
	exports.getImagePasses = function(width, height) {
		let images = [];
		let xLeftOver = width % 8;
		let yLeftOver = height % 8;
		let xRepeats = (width - xLeftOver) / 8;
		let yRepeats = (height - yLeftOver) / 8;
		for (let i = 0; i < imagePasses.length; i++) {
			let pass = imagePasses[i];
			let passWidth = xRepeats * pass.x.length;
			let passHeight = yRepeats * pass.y.length;
			for (let j = 0; j < pass.x.length; j++) if (pass.x[j] < xLeftOver) passWidth++;
			else break;
			for (let j = 0; j < pass.y.length; j++) if (pass.y[j] < yLeftOver) passHeight++;
			else break;
			if (passWidth > 0 && passHeight > 0) images.push({
				width: passWidth,
				height: passHeight,
				index: i
			});
		}
		return images;
	};
	exports.getInterlaceIterator = function(width) {
		return function(x, y, pass) {
			let outerXLeftOver = x % imagePasses[pass].x.length;
			let outerX = (x - outerXLeftOver) / imagePasses[pass].x.length * 8 + imagePasses[pass].x[outerXLeftOver];
			let outerYLeftOver = y % imagePasses[pass].y.length;
			let outerY = (y - outerYLeftOver) / imagePasses[pass].y.length * 8 + imagePasses[pass].y[outerYLeftOver];
			return outerX * 4 + outerY * width * 4;
		};
	};
}));
//#endregion
//#region node_modules/pngjs/lib/paeth-predictor.js
var require_paeth_predictor = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = function paethPredictor(left, above, upLeft) {
		let paeth = left + above - upLeft;
		let pLeft = Math.abs(paeth - left);
		let pAbove = Math.abs(paeth - above);
		let pUpLeft = Math.abs(paeth - upLeft);
		if (pLeft <= pAbove && pLeft <= pUpLeft) return left;
		if (pAbove <= pUpLeft) return above;
		return upLeft;
	};
}));
//#endregion
//#region node_modules/pngjs/lib/filter-parse.js
var require_filter_parse = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var interlaceUtils = require_interlace();
	var paethPredictor = require_paeth_predictor();
	function getByteWidth(width, bpp, depth) {
		let byteWidth = width * bpp;
		if (depth !== 8) byteWidth = Math.ceil(byteWidth / (8 / depth));
		return byteWidth;
	}
	var Filter = module.exports = function(bitmapInfo, dependencies) {
		let width = bitmapInfo.width;
		let height = bitmapInfo.height;
		let interlace = bitmapInfo.interlace;
		let bpp = bitmapInfo.bpp;
		let depth = bitmapInfo.depth;
		this.read = dependencies.read;
		this.write = dependencies.write;
		this.complete = dependencies.complete;
		this._imageIndex = 0;
		this._images = [];
		if (interlace) {
			let passes = interlaceUtils.getImagePasses(width, height);
			for (let i = 0; i < passes.length; i++) this._images.push({
				byteWidth: getByteWidth(passes[i].width, bpp, depth),
				height: passes[i].height,
				lineIndex: 0
			});
		} else this._images.push({
			byteWidth: getByteWidth(width, bpp, depth),
			height,
			lineIndex: 0
		});
		if (depth === 8) this._xComparison = bpp;
		else if (depth === 16) this._xComparison = bpp * 2;
		else this._xComparison = 1;
	};
	Filter.prototype.start = function() {
		this.read(this._images[this._imageIndex].byteWidth + 1, this._reverseFilterLine.bind(this));
	};
	Filter.prototype._unFilterType1 = function(rawData, unfilteredLine, byteWidth) {
		let xComparison = this._xComparison;
		let xBiggerThan = xComparison - 1;
		for (let x = 0; x < byteWidth; x++) {
			let rawByte = rawData[1 + x];
			let f1Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
			unfilteredLine[x] = rawByte + f1Left;
		}
	};
	Filter.prototype._unFilterType2 = function(rawData, unfilteredLine, byteWidth) {
		let lastLine = this._lastLine;
		for (let x = 0; x < byteWidth; x++) {
			let rawByte = rawData[1 + x];
			let f2Up = lastLine ? lastLine[x] : 0;
			unfilteredLine[x] = rawByte + f2Up;
		}
	};
	Filter.prototype._unFilterType3 = function(rawData, unfilteredLine, byteWidth) {
		let xComparison = this._xComparison;
		let xBiggerThan = xComparison - 1;
		let lastLine = this._lastLine;
		for (let x = 0; x < byteWidth; x++) {
			let rawByte = rawData[1 + x];
			let f3Up = lastLine ? lastLine[x] : 0;
			let f3Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
			let f3Add = Math.floor((f3Left + f3Up) / 2);
			unfilteredLine[x] = rawByte + f3Add;
		}
	};
	Filter.prototype._unFilterType4 = function(rawData, unfilteredLine, byteWidth) {
		let xComparison = this._xComparison;
		let xBiggerThan = xComparison - 1;
		let lastLine = this._lastLine;
		for (let x = 0; x < byteWidth; x++) {
			let rawByte = rawData[1 + x];
			let f4Up = lastLine ? lastLine[x] : 0;
			let f4Add = paethPredictor(x > xBiggerThan ? unfilteredLine[x - xComparison] : 0, f4Up, x > xBiggerThan && lastLine ? lastLine[x - xComparison] : 0);
			unfilteredLine[x] = rawByte + f4Add;
		}
	};
	Filter.prototype._reverseFilterLine = function(rawData) {
		let filter = rawData[0];
		let unfilteredLine;
		let currentImage = this._images[this._imageIndex];
		let byteWidth = currentImage.byteWidth;
		if (filter === 0) unfilteredLine = rawData.slice(1, byteWidth + 1);
		else {
			unfilteredLine = Buffer.alloc(byteWidth);
			switch (filter) {
				case 1:
					this._unFilterType1(rawData, unfilteredLine, byteWidth);
					break;
				case 2:
					this._unFilterType2(rawData, unfilteredLine, byteWidth);
					break;
				case 3:
					this._unFilterType3(rawData, unfilteredLine, byteWidth);
					break;
				case 4:
					this._unFilterType4(rawData, unfilteredLine, byteWidth);
					break;
				default: throw new Error("Unrecognised filter type - " + filter);
			}
		}
		this.write(unfilteredLine);
		currentImage.lineIndex++;
		if (currentImage.lineIndex >= currentImage.height) {
			this._lastLine = null;
			this._imageIndex++;
			currentImage = this._images[this._imageIndex];
		} else this._lastLine = unfilteredLine;
		if (currentImage) this.read(currentImage.byteWidth + 1, this._reverseFilterLine.bind(this));
		else {
			this._lastLine = null;
			this.complete();
		}
	};
}));
//#endregion
//#region node_modules/pngjs/lib/filter-parse-async.js
var require_filter_parse_async = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var util$4 = __require("util");
	var ChunkStream = require_chunkstream();
	var Filter = require_filter_parse();
	var FilterAsync = module.exports = function(bitmapInfo) {
		ChunkStream.call(this);
		let buffers = [];
		let that = this;
		this._filter = new Filter(bitmapInfo, {
			read: this.read.bind(this),
			write: function(buffer) {
				buffers.push(buffer);
			},
			complete: function() {
				that.emit("complete", Buffer.concat(buffers));
			}
		});
		this._filter.start();
	};
	util$4.inherits(FilterAsync, ChunkStream);
}));
//#endregion
//#region node_modules/pngjs/lib/constants.js
var require_constants = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = {
		PNG_SIGNATURE: [
			137,
			80,
			78,
			71,
			13,
			10,
			26,
			10
		],
		TYPE_IHDR: 1229472850,
		TYPE_IEND: 1229278788,
		TYPE_IDAT: 1229209940,
		TYPE_PLTE: 1347179589,
		TYPE_tRNS: 1951551059,
		TYPE_gAMA: 1732332865,
		COLORTYPE_GRAYSCALE: 0,
		COLORTYPE_PALETTE: 1,
		COLORTYPE_COLOR: 2,
		COLORTYPE_ALPHA: 4,
		COLORTYPE_PALETTE_COLOR: 3,
		COLORTYPE_COLOR_ALPHA: 6,
		COLORTYPE_TO_BPP_MAP: {
			0: 1,
			2: 3,
			3: 1,
			4: 2,
			6: 4
		},
		GAMMA_DIVISION: 1e5
	};
}));
//#endregion
//#region node_modules/pngjs/lib/crc.js
var require_crc = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var crcTable = [];
	(function() {
		for (let i = 0; i < 256; i++) {
			let currentCrc = i;
			for (let j = 0; j < 8; j++) if (currentCrc & 1) currentCrc = 3988292384 ^ currentCrc >>> 1;
			else currentCrc = currentCrc >>> 1;
			crcTable[i] = currentCrc;
		}
	})();
	var CrcCalculator = module.exports = function() {
		this._crc = -1;
	};
	CrcCalculator.prototype.write = function(data) {
		for (let i = 0; i < data.length; i++) this._crc = crcTable[(this._crc ^ data[i]) & 255] ^ this._crc >>> 8;
		return true;
	};
	CrcCalculator.prototype.crc32 = function() {
		return this._crc ^ -1;
	};
	CrcCalculator.crc32 = function(buf) {
		let crc = -1;
		for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 255] ^ crc >>> 8;
		return crc ^ -1;
	};
}));
//#endregion
//#region node_modules/pngjs/lib/parser.js
var require_parser = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var constants = require_constants();
	var CrcCalculator = require_crc();
	var Parser = module.exports = function(options, dependencies) {
		this._options = options;
		options.checkCRC = options.checkCRC !== false;
		this._hasIHDR = false;
		this._hasIEND = false;
		this._emittedHeadersFinished = false;
		this._palette = [];
		this._colorType = 0;
		this._chunks = {};
		this._chunks[constants.TYPE_IHDR] = this._handleIHDR.bind(this);
		this._chunks[constants.TYPE_IEND] = this._handleIEND.bind(this);
		this._chunks[constants.TYPE_IDAT] = this._handleIDAT.bind(this);
		this._chunks[constants.TYPE_PLTE] = this._handlePLTE.bind(this);
		this._chunks[constants.TYPE_tRNS] = this._handleTRNS.bind(this);
		this._chunks[constants.TYPE_gAMA] = this._handleGAMA.bind(this);
		this.read = dependencies.read;
		this.error = dependencies.error;
		this.metadata = dependencies.metadata;
		this.gamma = dependencies.gamma;
		this.transColor = dependencies.transColor;
		this.palette = dependencies.palette;
		this.parsed = dependencies.parsed;
		this.inflateData = dependencies.inflateData;
		this.finished = dependencies.finished;
		this.simpleTransparency = dependencies.simpleTransparency;
		this.headersFinished = dependencies.headersFinished || function() {};
	};
	Parser.prototype.start = function() {
		this.read(constants.PNG_SIGNATURE.length, this._parseSignature.bind(this));
	};
	Parser.prototype._parseSignature = function(data) {
		let signature = constants.PNG_SIGNATURE;
		for (let i = 0; i < signature.length; i++) if (data[i] !== signature[i]) {
			this.error(/* @__PURE__ */ new Error("Invalid file signature"));
			return;
		}
		this.read(8, this._parseChunkBegin.bind(this));
	};
	Parser.prototype._parseChunkBegin = function(data) {
		let length = data.readUInt32BE(0);
		let type = data.readUInt32BE(4);
		let name = "";
		for (let i = 4; i < 8; i++) name += String.fromCharCode(data[i]);
		let ancillary = Boolean(data[4] & 32);
		if (!this._hasIHDR && type !== constants.TYPE_IHDR) {
			this.error(/* @__PURE__ */ new Error("Expected IHDR on beggining"));
			return;
		}
		this._crc = new CrcCalculator();
		this._crc.write(Buffer.from(name));
		if (this._chunks[type]) return this._chunks[type](length);
		if (!ancillary) {
			this.error(/* @__PURE__ */ new Error("Unsupported critical chunk type " + name));
			return;
		}
		this.read(length + 4, this._skipChunk.bind(this));
	};
	Parser.prototype._skipChunk = function() {
		this.read(8, this._parseChunkBegin.bind(this));
	};
	Parser.prototype._handleChunkEnd = function() {
		this.read(4, this._parseChunkEnd.bind(this));
	};
	Parser.prototype._parseChunkEnd = function(data) {
		let fileCrc = data.readInt32BE(0);
		let calcCrc = this._crc.crc32();
		if (this._options.checkCRC && calcCrc !== fileCrc) {
			this.error(/* @__PURE__ */ new Error("Crc error - " + fileCrc + " - " + calcCrc));
			return;
		}
		if (!this._hasIEND) this.read(8, this._parseChunkBegin.bind(this));
	};
	Parser.prototype._handleIHDR = function(length) {
		this.read(length, this._parseIHDR.bind(this));
	};
	Parser.prototype._parseIHDR = function(data) {
		this._crc.write(data);
		let width = data.readUInt32BE(0);
		let height = data.readUInt32BE(4);
		let depth = data[8];
		let colorType = data[9];
		let compr = data[10];
		let filter = data[11];
		let interlace = data[12];
		if (depth !== 8 && depth !== 4 && depth !== 2 && depth !== 1 && depth !== 16) {
			this.error(/* @__PURE__ */ new Error("Unsupported bit depth " + depth));
			return;
		}
		if (!(colorType in constants.COLORTYPE_TO_BPP_MAP)) {
			this.error(/* @__PURE__ */ new Error("Unsupported color type"));
			return;
		}
		if (compr !== 0) {
			this.error(/* @__PURE__ */ new Error("Unsupported compression method"));
			return;
		}
		if (filter !== 0) {
			this.error(/* @__PURE__ */ new Error("Unsupported filter method"));
			return;
		}
		if (interlace !== 0 && interlace !== 1) {
			this.error(/* @__PURE__ */ new Error("Unsupported interlace method"));
			return;
		}
		this._colorType = colorType;
		let bpp = constants.COLORTYPE_TO_BPP_MAP[this._colorType];
		this._hasIHDR = true;
		this.metadata({
			width,
			height,
			depth,
			interlace: Boolean(interlace),
			palette: Boolean(colorType & constants.COLORTYPE_PALETTE),
			color: Boolean(colorType & constants.COLORTYPE_COLOR),
			alpha: Boolean(colorType & constants.COLORTYPE_ALPHA),
			bpp,
			colorType
		});
		this._handleChunkEnd();
	};
	Parser.prototype._handlePLTE = function(length) {
		this.read(length, this._parsePLTE.bind(this));
	};
	Parser.prototype._parsePLTE = function(data) {
		this._crc.write(data);
		let entries = Math.floor(data.length / 3);
		for (let i = 0; i < entries; i++) this._palette.push([
			data[i * 3],
			data[i * 3 + 1],
			data[i * 3 + 2],
			255
		]);
		this.palette(this._palette);
		this._handleChunkEnd();
	};
	Parser.prototype._handleTRNS = function(length) {
		this.simpleTransparency();
		this.read(length, this._parseTRNS.bind(this));
	};
	Parser.prototype._parseTRNS = function(data) {
		this._crc.write(data);
		if (this._colorType === constants.COLORTYPE_PALETTE_COLOR) {
			if (this._palette.length === 0) {
				this.error(/* @__PURE__ */ new Error("Transparency chunk must be after palette"));
				return;
			}
			if (data.length > this._palette.length) {
				this.error(/* @__PURE__ */ new Error("More transparent colors than palette size"));
				return;
			}
			for (let i = 0; i < data.length; i++) this._palette[i][3] = data[i];
			this.palette(this._palette);
		}
		if (this._colorType === constants.COLORTYPE_GRAYSCALE) this.transColor([data.readUInt16BE(0)]);
		if (this._colorType === constants.COLORTYPE_COLOR) this.transColor([
			data.readUInt16BE(0),
			data.readUInt16BE(2),
			data.readUInt16BE(4)
		]);
		this._handleChunkEnd();
	};
	Parser.prototype._handleGAMA = function(length) {
		this.read(length, this._parseGAMA.bind(this));
	};
	Parser.prototype._parseGAMA = function(data) {
		this._crc.write(data);
		this.gamma(data.readUInt32BE(0) / constants.GAMMA_DIVISION);
		this._handleChunkEnd();
	};
	Parser.prototype._handleIDAT = function(length) {
		if (!this._emittedHeadersFinished) {
			this._emittedHeadersFinished = true;
			this.headersFinished();
		}
		this.read(-length, this._parseIDAT.bind(this, length));
	};
	Parser.prototype._parseIDAT = function(length, data) {
		this._crc.write(data);
		if (this._colorType === constants.COLORTYPE_PALETTE_COLOR && this._palette.length === 0) throw new Error("Expected palette not found");
		this.inflateData(data);
		let leftOverLength = length - data.length;
		if (leftOverLength > 0) this._handleIDAT(leftOverLength);
		else this._handleChunkEnd();
	};
	Parser.prototype._handleIEND = function(length) {
		this.read(length, this._parseIEND.bind(this));
	};
	Parser.prototype._parseIEND = function(data) {
		this._crc.write(data);
		this._hasIEND = true;
		this._handleChunkEnd();
		if (this.finished) this.finished();
	};
}));
//#endregion
//#region node_modules/pngjs/lib/bitmapper.js
var require_bitmapper = /* @__PURE__ */ __commonJSMin(((exports) => {
	var interlaceUtils = require_interlace();
	var pixelBppMapper = [
		function() {},
		function(pxData, data, pxPos, rawPos) {
			if (rawPos === data.length) throw new Error("Ran out of data");
			let pixel = data[rawPos];
			pxData[pxPos] = pixel;
			pxData[pxPos + 1] = pixel;
			pxData[pxPos + 2] = pixel;
			pxData[pxPos + 3] = 255;
		},
		function(pxData, data, pxPos, rawPos) {
			if (rawPos + 1 >= data.length) throw new Error("Ran out of data");
			let pixel = data[rawPos];
			pxData[pxPos] = pixel;
			pxData[pxPos + 1] = pixel;
			pxData[pxPos + 2] = pixel;
			pxData[pxPos + 3] = data[rawPos + 1];
		},
		function(pxData, data, pxPos, rawPos) {
			if (rawPos + 2 >= data.length) throw new Error("Ran out of data");
			pxData[pxPos] = data[rawPos];
			pxData[pxPos + 1] = data[rawPos + 1];
			pxData[pxPos + 2] = data[rawPos + 2];
			pxData[pxPos + 3] = 255;
		},
		function(pxData, data, pxPos, rawPos) {
			if (rawPos + 3 >= data.length) throw new Error("Ran out of data");
			pxData[pxPos] = data[rawPos];
			pxData[pxPos + 1] = data[rawPos + 1];
			pxData[pxPos + 2] = data[rawPos + 2];
			pxData[pxPos + 3] = data[rawPos + 3];
		}
	];
	var pixelBppCustomMapper = [
		function() {},
		function(pxData, pixelData, pxPos, maxBit) {
			let pixel = pixelData[0];
			pxData[pxPos] = pixel;
			pxData[pxPos + 1] = pixel;
			pxData[pxPos + 2] = pixel;
			pxData[pxPos + 3] = maxBit;
		},
		function(pxData, pixelData, pxPos) {
			let pixel = pixelData[0];
			pxData[pxPos] = pixel;
			pxData[pxPos + 1] = pixel;
			pxData[pxPos + 2] = pixel;
			pxData[pxPos + 3] = pixelData[1];
		},
		function(pxData, pixelData, pxPos, maxBit) {
			pxData[pxPos] = pixelData[0];
			pxData[pxPos + 1] = pixelData[1];
			pxData[pxPos + 2] = pixelData[2];
			pxData[pxPos + 3] = maxBit;
		},
		function(pxData, pixelData, pxPos) {
			pxData[pxPos] = pixelData[0];
			pxData[pxPos + 1] = pixelData[1];
			pxData[pxPos + 2] = pixelData[2];
			pxData[pxPos + 3] = pixelData[3];
		}
	];
	function bitRetriever(data, depth) {
		let leftOver = [];
		let i = 0;
		function split() {
			if (i === data.length) throw new Error("Ran out of data");
			let byte = data[i];
			i++;
			let byte8, byte7, byte6, byte5, byte4, byte3, byte2, byte1;
			switch (depth) {
				default: throw new Error("unrecognised depth");
				case 16:
					byte2 = data[i];
					i++;
					leftOver.push((byte << 8) + byte2);
					break;
				case 4:
					byte2 = byte & 15;
					byte1 = byte >> 4;
					leftOver.push(byte1, byte2);
					break;
				case 2:
					byte4 = byte & 3;
					byte3 = byte >> 2 & 3;
					byte2 = byte >> 4 & 3;
					byte1 = byte >> 6 & 3;
					leftOver.push(byte1, byte2, byte3, byte4);
					break;
				case 1:
					byte8 = byte & 1;
					byte7 = byte >> 1 & 1;
					byte6 = byte >> 2 & 1;
					byte5 = byte >> 3 & 1;
					byte4 = byte >> 4 & 1;
					byte3 = byte >> 5 & 1;
					byte2 = byte >> 6 & 1;
					byte1 = byte >> 7 & 1;
					leftOver.push(byte1, byte2, byte3, byte4, byte5, byte6, byte7, byte8);
			}
		}
		return {
			get: function(count) {
				while (leftOver.length < count) split();
				let returner = leftOver.slice(0, count);
				leftOver = leftOver.slice(count);
				return returner;
			},
			resetAfterLine: function() {
				leftOver.length = 0;
			},
			end: function() {
				if (i !== data.length) throw new Error("extra data found");
			}
		};
	}
	function mapImage8Bit(image, pxData, getPxPos, bpp, data, rawPos) {
		let imageWidth = image.width;
		let imageHeight = image.height;
		let imagePass = image.index;
		for (let y = 0; y < imageHeight; y++) for (let x = 0; x < imageWidth; x++) {
			let pxPos = getPxPos(x, y, imagePass);
			pixelBppMapper[bpp](pxData, data, pxPos, rawPos);
			rawPos += bpp;
		}
		return rawPos;
	}
	function mapImageCustomBit(image, pxData, getPxPos, bpp, bits, maxBit) {
		let imageWidth = image.width;
		let imageHeight = image.height;
		let imagePass = image.index;
		for (let y = 0; y < imageHeight; y++) {
			for (let x = 0; x < imageWidth; x++) {
				let pixelData = bits.get(bpp);
				let pxPos = getPxPos(x, y, imagePass);
				pixelBppCustomMapper[bpp](pxData, pixelData, pxPos, maxBit);
			}
			bits.resetAfterLine();
		}
	}
	exports.dataToBitMap = function(data, bitmapInfo) {
		let width = bitmapInfo.width;
		let height = bitmapInfo.height;
		let depth = bitmapInfo.depth;
		let bpp = bitmapInfo.bpp;
		let interlace = bitmapInfo.interlace;
		let bits;
		if (depth !== 8) bits = bitRetriever(data, depth);
		let pxData;
		if (depth <= 8) pxData = Buffer.alloc(width * height * 4);
		else pxData = new Uint16Array(width * height * 4);
		let maxBit = Math.pow(2, depth) - 1;
		let rawPos = 0;
		let images;
		let getPxPos;
		if (interlace) {
			images = interlaceUtils.getImagePasses(width, height);
			getPxPos = interlaceUtils.getInterlaceIterator(width, height);
		} else {
			let nonInterlacedPxPos = 0;
			getPxPos = function() {
				let returner = nonInterlacedPxPos;
				nonInterlacedPxPos += 4;
				return returner;
			};
			images = [{
				width,
				height
			}];
		}
		for (let imageIndex = 0; imageIndex < images.length; imageIndex++) if (depth === 8) rawPos = mapImage8Bit(images[imageIndex], pxData, getPxPos, bpp, data, rawPos);
		else mapImageCustomBit(images[imageIndex], pxData, getPxPos, bpp, bits, maxBit);
		if (depth === 8) {
			if (rawPos !== data.length) throw new Error("extra data found");
		} else bits.end();
		return pxData;
	};
}));
//#endregion
//#region node_modules/pngjs/lib/format-normaliser.js
var require_format_normaliser = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	function dePalette(indata, outdata, width, height, palette) {
		let pxPos = 0;
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			let color = palette[indata[pxPos]];
			if (!color) throw new Error("index " + indata[pxPos] + " not in palette");
			for (let i = 0; i < 4; i++) outdata[pxPos + i] = color[i];
			pxPos += 4;
		}
	}
	function replaceTransparentColor(indata, outdata, width, height, transColor) {
		let pxPos = 0;
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			let makeTrans = false;
			if (transColor.length === 1) {
				if (transColor[0] === indata[pxPos]) makeTrans = true;
			} else if (transColor[0] === indata[pxPos] && transColor[1] === indata[pxPos + 1] && transColor[2] === indata[pxPos + 2]) makeTrans = true;
			if (makeTrans) for (let i = 0; i < 4; i++) outdata[pxPos + i] = 0;
			pxPos += 4;
		}
	}
	function scaleDepth(indata, outdata, width, height, depth) {
		let maxOutSample = 255;
		let maxInSample = Math.pow(2, depth) - 1;
		let pxPos = 0;
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			for (let i = 0; i < 4; i++) outdata[pxPos + i] = Math.floor(indata[pxPos + i] * maxOutSample / maxInSample + .5);
			pxPos += 4;
		}
	}
	module.exports = function(indata, imageData) {
		let depth = imageData.depth;
		let width = imageData.width;
		let height = imageData.height;
		let colorType = imageData.colorType;
		let transColor = imageData.transColor;
		let palette = imageData.palette;
		let outdata = indata;
		if (colorType === 3) dePalette(indata, outdata, width, height, palette);
		else {
			if (transColor) replaceTransparentColor(indata, outdata, width, height, transColor);
			if (depth !== 8) {
				if (depth === 16) outdata = Buffer.alloc(width * height * 4);
				scaleDepth(indata, outdata, width, height, depth);
			}
		}
		return outdata;
	};
}));
//#endregion
//#region node_modules/pngjs/lib/parser-async.js
var require_parser_async = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var util$3 = __require("util");
	var zlib$4 = __require("zlib");
	var ChunkStream = require_chunkstream();
	var FilterAsync = require_filter_parse_async();
	var Parser = require_parser();
	var bitmapper = require_bitmapper();
	var formatNormaliser = require_format_normaliser();
	var ParserAsync = module.exports = function(options) {
		ChunkStream.call(this);
		this._parser = new Parser(options, {
			read: this.read.bind(this),
			error: this._handleError.bind(this),
			metadata: this._handleMetaData.bind(this),
			gamma: this.emit.bind(this, "gamma"),
			palette: this._handlePalette.bind(this),
			transColor: this._handleTransColor.bind(this),
			finished: this._finished.bind(this),
			inflateData: this._inflateData.bind(this),
			simpleTransparency: this._simpleTransparency.bind(this),
			headersFinished: this._headersFinished.bind(this)
		});
		this._options = options;
		this.writable = true;
		this._parser.start();
	};
	util$3.inherits(ParserAsync, ChunkStream);
	ParserAsync.prototype._handleError = function(err) {
		this.emit("error", err);
		this.writable = false;
		this.destroy();
		if (this._inflate && this._inflate.destroy) this._inflate.destroy();
		if (this._filter) {
			this._filter.destroy();
			this._filter.on("error", function() {});
		}
		this.errord = true;
	};
	ParserAsync.prototype._inflateData = function(data) {
		if (!this._inflate) {
			if (this._bitmapInfo.interlace) {
				this._inflate = zlib$4.createInflate();
				this._inflate.on("error", this.emit.bind(this, "error"));
				this._filter.on("complete", this._complete.bind(this));
				this._inflate.pipe(this._filter);
			} else {
				let imageSize = ((this._bitmapInfo.width * this._bitmapInfo.bpp * this._bitmapInfo.depth + 7 >> 3) + 1) * this._bitmapInfo.height;
				let chunkSize = Math.max(imageSize, zlib$4.Z_MIN_CHUNK);
				this._inflate = zlib$4.createInflate({ chunkSize });
				let leftToInflate = imageSize;
				let emitError = this.emit.bind(this, "error");
				this._inflate.on("error", function(err) {
					if (!leftToInflate) return;
					emitError(err);
				});
				this._filter.on("complete", this._complete.bind(this));
				let filterWrite = this._filter.write.bind(this._filter);
				this._inflate.on("data", function(chunk) {
					if (!leftToInflate) return;
					if (chunk.length > leftToInflate) chunk = chunk.slice(0, leftToInflate);
					leftToInflate -= chunk.length;
					filterWrite(chunk);
				});
				this._inflate.on("end", this._filter.end.bind(this._filter));
			}
		}
		this._inflate.write(data);
	};
	ParserAsync.prototype._handleMetaData = function(metaData) {
		this._metaData = metaData;
		this._bitmapInfo = Object.create(metaData);
		this._filter = new FilterAsync(this._bitmapInfo);
	};
	ParserAsync.prototype._handleTransColor = function(transColor) {
		this._bitmapInfo.transColor = transColor;
	};
	ParserAsync.prototype._handlePalette = function(palette) {
		this._bitmapInfo.palette = palette;
	};
	ParserAsync.prototype._simpleTransparency = function() {
		this._metaData.alpha = true;
	};
	ParserAsync.prototype._headersFinished = function() {
		this.emit("metadata", this._metaData);
	};
	ParserAsync.prototype._finished = function() {
		if (this.errord) return;
		if (!this._inflate) this.emit("error", "No Inflate block");
		else this._inflate.end();
	};
	ParserAsync.prototype._complete = function(filteredData) {
		if (this.errord) return;
		let normalisedBitmapData;
		try {
			let bitmapData = bitmapper.dataToBitMap(filteredData, this._bitmapInfo);
			normalisedBitmapData = formatNormaliser(bitmapData, this._bitmapInfo);
			bitmapData = null;
		} catch (ex) {
			this._handleError(ex);
			return;
		}
		this.emit("parsed", normalisedBitmapData);
	};
}));
//#endregion
//#region node_modules/pngjs/lib/bitpacker.js
var require_bitpacker = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var constants = require_constants();
	module.exports = function(dataIn, width, height, options) {
		let outHasAlpha = [constants.COLORTYPE_COLOR_ALPHA, constants.COLORTYPE_ALPHA].indexOf(options.colorType) !== -1;
		if (options.colorType === options.inputColorType) {
			let bigEndian = (function() {
				let buffer = /* @__PURE__ */ new ArrayBuffer(2);
				new DataView(buffer).setInt16(0, 256, true);
				return new Int16Array(buffer)[0] !== 256;
			})();
			if (options.bitDepth === 8 || options.bitDepth === 16 && bigEndian) return dataIn;
		}
		let data = options.bitDepth !== 16 ? dataIn : new Uint16Array(dataIn.buffer);
		let maxValue = 255;
		let inBpp = constants.COLORTYPE_TO_BPP_MAP[options.inputColorType];
		if (inBpp === 4 && !options.inputHasAlpha) inBpp = 3;
		let outBpp = constants.COLORTYPE_TO_BPP_MAP[options.colorType];
		if (options.bitDepth === 16) {
			maxValue = 65535;
			outBpp *= 2;
		}
		let outData = Buffer.alloc(width * height * outBpp);
		let inIndex = 0;
		let outIndex = 0;
		let bgColor = options.bgColor || {};
		if (bgColor.red === void 0) bgColor.red = maxValue;
		if (bgColor.green === void 0) bgColor.green = maxValue;
		if (bgColor.blue === void 0) bgColor.blue = maxValue;
		function getRGBA() {
			let red;
			let green;
			let blue;
			let alpha = maxValue;
			switch (options.inputColorType) {
				case constants.COLORTYPE_COLOR_ALPHA:
					alpha = data[inIndex + 3];
					red = data[inIndex];
					green = data[inIndex + 1];
					blue = data[inIndex + 2];
					break;
				case constants.COLORTYPE_COLOR:
					red = data[inIndex];
					green = data[inIndex + 1];
					blue = data[inIndex + 2];
					break;
				case constants.COLORTYPE_ALPHA:
					alpha = data[inIndex + 1];
					red = data[inIndex];
					green = red;
					blue = red;
					break;
				case constants.COLORTYPE_GRAYSCALE:
					red = data[inIndex];
					green = red;
					blue = red;
					break;
				default: throw new Error("input color type:" + options.inputColorType + " is not supported at present");
			}
			if (options.inputHasAlpha) {
				if (!outHasAlpha) {
					alpha /= maxValue;
					red = Math.min(Math.max(Math.round((1 - alpha) * bgColor.red + alpha * red), 0), maxValue);
					green = Math.min(Math.max(Math.round((1 - alpha) * bgColor.green + alpha * green), 0), maxValue);
					blue = Math.min(Math.max(Math.round((1 - alpha) * bgColor.blue + alpha * blue), 0), maxValue);
				}
			}
			return {
				red,
				green,
				blue,
				alpha
			};
		}
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			let rgba = getRGBA(data, inIndex);
			switch (options.colorType) {
				case constants.COLORTYPE_COLOR_ALPHA:
				case constants.COLORTYPE_COLOR:
					if (options.bitDepth === 8) {
						outData[outIndex] = rgba.red;
						outData[outIndex + 1] = rgba.green;
						outData[outIndex + 2] = rgba.blue;
						if (outHasAlpha) outData[outIndex + 3] = rgba.alpha;
					} else {
						outData.writeUInt16BE(rgba.red, outIndex);
						outData.writeUInt16BE(rgba.green, outIndex + 2);
						outData.writeUInt16BE(rgba.blue, outIndex + 4);
						if (outHasAlpha) outData.writeUInt16BE(rgba.alpha, outIndex + 6);
					}
					break;
				case constants.COLORTYPE_ALPHA:
				case constants.COLORTYPE_GRAYSCALE: {
					let grayscale = (rgba.red + rgba.green + rgba.blue) / 3;
					if (options.bitDepth === 8) {
						outData[outIndex] = grayscale;
						if (outHasAlpha) outData[outIndex + 1] = rgba.alpha;
					} else {
						outData.writeUInt16BE(grayscale, outIndex);
						if (outHasAlpha) outData.writeUInt16BE(rgba.alpha, outIndex + 2);
					}
					break;
				}
				default: throw new Error("unrecognised color Type " + options.colorType);
			}
			inIndex += inBpp;
			outIndex += outBpp;
		}
		return outData;
	};
}));
//#endregion
//#region node_modules/pngjs/lib/filter-pack.js
var require_filter_pack = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var paethPredictor = require_paeth_predictor();
	function filterNone(pxData, pxPos, byteWidth, rawData, rawPos) {
		for (let x = 0; x < byteWidth; x++) rawData[rawPos + x] = pxData[pxPos + x];
	}
	function filterSumNone(pxData, pxPos, byteWidth) {
		let sum = 0;
		let length = pxPos + byteWidth;
		for (let i = pxPos; i < length; i++) sum += Math.abs(pxData[i]);
		return sum;
	}
	function filterSub(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
		for (let x = 0; x < byteWidth; x++) {
			let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
			let val = pxData[pxPos + x] - left;
			rawData[rawPos + x] = val;
		}
	}
	function filterSumSub(pxData, pxPos, byteWidth, bpp) {
		let sum = 0;
		for (let x = 0; x < byteWidth; x++) {
			let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
			let val = pxData[pxPos + x] - left;
			sum += Math.abs(val);
		}
		return sum;
	}
	function filterUp(pxData, pxPos, byteWidth, rawData, rawPos) {
		for (let x = 0; x < byteWidth; x++) {
			let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
			let val = pxData[pxPos + x] - up;
			rawData[rawPos + x] = val;
		}
	}
	function filterSumUp(pxData, pxPos, byteWidth) {
		let sum = 0;
		let length = pxPos + byteWidth;
		for (let x = pxPos; x < length; x++) {
			let up = pxPos > 0 ? pxData[x - byteWidth] : 0;
			let val = pxData[x] - up;
			sum += Math.abs(val);
		}
		return sum;
	}
	function filterAvg(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
		for (let x = 0; x < byteWidth; x++) {
			let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
			let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
			let val = pxData[pxPos + x] - (left + up >> 1);
			rawData[rawPos + x] = val;
		}
	}
	function filterSumAvg(pxData, pxPos, byteWidth, bpp) {
		let sum = 0;
		for (let x = 0; x < byteWidth; x++) {
			let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
			let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
			let val = pxData[pxPos + x] - (left + up >> 1);
			sum += Math.abs(val);
		}
		return sum;
	}
	function filterPaeth(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
		for (let x = 0; x < byteWidth; x++) {
			let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
			let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
			let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
			let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
			rawData[rawPos + x] = val;
		}
	}
	function filterSumPaeth(pxData, pxPos, byteWidth, bpp) {
		let sum = 0;
		for (let x = 0; x < byteWidth; x++) {
			let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
			let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
			let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
			let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
			sum += Math.abs(val);
		}
		return sum;
	}
	var filters = {
		0: filterNone,
		1: filterSub,
		2: filterUp,
		3: filterAvg,
		4: filterPaeth
	};
	var filterSums = {
		0: filterSumNone,
		1: filterSumSub,
		2: filterSumUp,
		3: filterSumAvg,
		4: filterSumPaeth
	};
	module.exports = function(pxData, width, height, options, bpp) {
		let filterTypes;
		if (!("filterType" in options) || options.filterType === -1) filterTypes = [
			0,
			1,
			2,
			3,
			4
		];
		else if (typeof options.filterType === "number") filterTypes = [options.filterType];
		else throw new Error("unrecognised filter types");
		if (options.bitDepth === 16) bpp *= 2;
		let byteWidth = width * bpp;
		let rawPos = 0;
		let pxPos = 0;
		let rawData = Buffer.alloc((byteWidth + 1) * height);
		let sel = filterTypes[0];
		for (let y = 0; y < height; y++) {
			if (filterTypes.length > 1) {
				let min = Infinity;
				for (let i = 0; i < filterTypes.length; i++) {
					let sum = filterSums[filterTypes[i]](pxData, pxPos, byteWidth, bpp);
					if (sum < min) {
						sel = filterTypes[i];
						min = sum;
					}
				}
			}
			rawData[rawPos] = sel;
			rawPos++;
			filters[sel](pxData, pxPos, byteWidth, rawData, rawPos, bpp);
			rawPos += byteWidth;
			pxPos += byteWidth;
		}
		return rawData;
	};
}));
//#endregion
//#region node_modules/pngjs/lib/packer.js
var require_packer = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var constants = require_constants();
	var CrcStream = require_crc();
	var bitPacker = require_bitpacker();
	var filter = require_filter_pack();
	var zlib$3 = __require("zlib");
	var Packer = module.exports = function(options) {
		this._options = options;
		options.deflateChunkSize = options.deflateChunkSize || 32768;
		options.deflateLevel = options.deflateLevel != null ? options.deflateLevel : 9;
		options.deflateStrategy = options.deflateStrategy != null ? options.deflateStrategy : 3;
		options.inputHasAlpha = options.inputHasAlpha != null ? options.inputHasAlpha : true;
		options.deflateFactory = options.deflateFactory || zlib$3.createDeflate;
		options.bitDepth = options.bitDepth || 8;
		options.colorType = typeof options.colorType === "number" ? options.colorType : constants.COLORTYPE_COLOR_ALPHA;
		options.inputColorType = typeof options.inputColorType === "number" ? options.inputColorType : constants.COLORTYPE_COLOR_ALPHA;
		if ([
			constants.COLORTYPE_GRAYSCALE,
			constants.COLORTYPE_COLOR,
			constants.COLORTYPE_COLOR_ALPHA,
			constants.COLORTYPE_ALPHA
		].indexOf(options.colorType) === -1) throw new Error("option color type:" + options.colorType + " is not supported at present");
		if ([
			constants.COLORTYPE_GRAYSCALE,
			constants.COLORTYPE_COLOR,
			constants.COLORTYPE_COLOR_ALPHA,
			constants.COLORTYPE_ALPHA
		].indexOf(options.inputColorType) === -1) throw new Error("option input color type:" + options.inputColorType + " is not supported at present");
		if (options.bitDepth !== 8 && options.bitDepth !== 16) throw new Error("option bit depth:" + options.bitDepth + " is not supported at present");
	};
	Packer.prototype.getDeflateOptions = function() {
		return {
			chunkSize: this._options.deflateChunkSize,
			level: this._options.deflateLevel,
			strategy: this._options.deflateStrategy
		};
	};
	Packer.prototype.createDeflate = function() {
		return this._options.deflateFactory(this.getDeflateOptions());
	};
	Packer.prototype.filterData = function(data, width, height) {
		let packedData = bitPacker(data, width, height, this._options);
		let bpp = constants.COLORTYPE_TO_BPP_MAP[this._options.colorType];
		return filter(packedData, width, height, this._options, bpp);
	};
	Packer.prototype._packChunk = function(type, data) {
		let len = data ? data.length : 0;
		let buf = Buffer.alloc(len + 12);
		buf.writeUInt32BE(len, 0);
		buf.writeUInt32BE(type, 4);
		if (data) data.copy(buf, 8);
		buf.writeInt32BE(CrcStream.crc32(buf.slice(4, buf.length - 4)), buf.length - 4);
		return buf;
	};
	Packer.prototype.packGAMA = function(gamma) {
		let buf = Buffer.alloc(4);
		buf.writeUInt32BE(Math.floor(gamma * constants.GAMMA_DIVISION), 0);
		return this._packChunk(constants.TYPE_gAMA, buf);
	};
	Packer.prototype.packIHDR = function(width, height) {
		let buf = Buffer.alloc(13);
		buf.writeUInt32BE(width, 0);
		buf.writeUInt32BE(height, 4);
		buf[8] = this._options.bitDepth;
		buf[9] = this._options.colorType;
		buf[10] = 0;
		buf[11] = 0;
		buf[12] = 0;
		return this._packChunk(constants.TYPE_IHDR, buf);
	};
	Packer.prototype.packIDAT = function(data) {
		return this._packChunk(constants.TYPE_IDAT, data);
	};
	Packer.prototype.packIEND = function() {
		return this._packChunk(constants.TYPE_IEND, null);
	};
}));
//#endregion
//#region node_modules/pngjs/lib/packer-async.js
var require_packer_async = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var util$2 = __require("util");
	var Stream$1 = __require("stream");
	var constants = require_constants();
	var Packer = require_packer();
	var PackerAsync = module.exports = function(opt) {
		Stream$1.call(this);
		let options = opt || {};
		this._packer = new Packer(options);
		this._deflate = this._packer.createDeflate();
		this.readable = true;
	};
	util$2.inherits(PackerAsync, Stream$1);
	PackerAsync.prototype.pack = function(data, width, height, gamma) {
		this.emit("data", Buffer.from(constants.PNG_SIGNATURE));
		this.emit("data", this._packer.packIHDR(width, height));
		if (gamma) this.emit("data", this._packer.packGAMA(gamma));
		let filteredData = this._packer.filterData(data, width, height);
		this._deflate.on("error", this.emit.bind(this, "error"));
		this._deflate.on("data", function(compressedData) {
			this.emit("data", this._packer.packIDAT(compressedData));
		}.bind(this));
		this._deflate.on("end", function() {
			this.emit("data", this._packer.packIEND());
			this.emit("end");
		}.bind(this));
		this._deflate.end(filteredData);
	};
}));
//#endregion
//#region node_modules/pngjs/lib/sync-inflate.js
var require_sync_inflate = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var assert = __require("assert").ok;
	var zlib$2 = __require("zlib");
	var util$1 = __require("util");
	var kMaxLength = __require("buffer").kMaxLength;
	function Inflate(opts) {
		if (!(this instanceof Inflate)) return new Inflate(opts);
		if (opts && opts.chunkSize < zlib$2.Z_MIN_CHUNK) opts.chunkSize = zlib$2.Z_MIN_CHUNK;
		zlib$2.Inflate.call(this, opts);
		this._offset = this._offset === void 0 ? this._outOffset : this._offset;
		this._buffer = this._buffer || this._outBuffer;
		if (opts && opts.maxLength != null) this._maxLength = opts.maxLength;
	}
	function createInflate(opts) {
		return new Inflate(opts);
	}
	function _close(engine, callback) {
		if (callback) process.nextTick(callback);
		if (!engine._handle) return;
		engine._handle.close();
		engine._handle = null;
	}
	Inflate.prototype._processChunk = function(chunk, flushFlag, asyncCb) {
		if (typeof asyncCb === "function") return zlib$2.Inflate._processChunk.call(this, chunk, flushFlag, asyncCb);
		let self = this;
		let availInBefore = chunk && chunk.length;
		let availOutBefore = this._chunkSize - this._offset;
		let leftToInflate = this._maxLength;
		let inOff = 0;
		let buffers = [];
		let nread = 0;
		let error;
		this.on("error", function(err) {
			error = err;
		});
		function handleChunk(availInAfter, availOutAfter) {
			if (self._hadError) return;
			let have = availOutBefore - availOutAfter;
			assert(have >= 0, "have should not go down");
			if (have > 0) {
				let out = self._buffer.slice(self._offset, self._offset + have);
				self._offset += have;
				if (out.length > leftToInflate) out = out.slice(0, leftToInflate);
				buffers.push(out);
				nread += out.length;
				leftToInflate -= out.length;
				if (leftToInflate === 0) return false;
			}
			if (availOutAfter === 0 || self._offset >= self._chunkSize) {
				availOutBefore = self._chunkSize;
				self._offset = 0;
				self._buffer = Buffer.allocUnsafe(self._chunkSize);
			}
			if (availOutAfter === 0) {
				inOff += availInBefore - availInAfter;
				availInBefore = availInAfter;
				return true;
			}
			return false;
		}
		assert(this._handle, "zlib binding closed");
		let res;
		do {
			res = this._handle.writeSync(flushFlag, chunk, inOff, availInBefore, this._buffer, this._offset, availOutBefore);
			res = res || this._writeState;
		} while (!this._hadError && handleChunk(res[0], res[1]));
		if (this._hadError) throw error;
		if (nread >= kMaxLength) {
			_close(this);
			throw new RangeError("Cannot create final Buffer. It would be larger than 0x" + kMaxLength.toString(16) + " bytes");
		}
		let buf = Buffer.concat(buffers, nread);
		_close(this);
		return buf;
	};
	util$1.inherits(Inflate, zlib$2.Inflate);
	function zlibBufferSync(engine, buffer) {
		if (typeof buffer === "string") buffer = Buffer.from(buffer);
		if (!(buffer instanceof Buffer)) throw new TypeError("Not a string or buffer");
		let flushFlag = engine._finishFlushFlag;
		if (flushFlag == null) flushFlag = zlib$2.Z_FINISH;
		return engine._processChunk(buffer, flushFlag);
	}
	function inflateSync(buffer, opts) {
		return zlibBufferSync(new Inflate(opts), buffer);
	}
	module.exports = exports = inflateSync;
	exports.Inflate = Inflate;
	exports.createInflate = createInflate;
	exports.inflateSync = inflateSync;
}));
//#endregion
//#region node_modules/pngjs/lib/sync-reader.js
var require_sync_reader = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SyncReader = module.exports = function(buffer) {
		this._buffer = buffer;
		this._reads = [];
	};
	SyncReader.prototype.read = function(length, callback) {
		this._reads.push({
			length: Math.abs(length),
			allowLess: length < 0,
			func: callback
		});
	};
	SyncReader.prototype.process = function() {
		while (this._reads.length > 0 && this._buffer.length) {
			let read = this._reads[0];
			if (this._buffer.length && (this._buffer.length >= read.length || read.allowLess)) {
				this._reads.shift();
				let buf = this._buffer;
				this._buffer = buf.slice(read.length);
				read.func.call(this, buf.slice(0, read.length));
			} else break;
		}
		if (this._reads.length > 0) return /* @__PURE__ */ new Error("There are some read requests waitng on finished stream");
		if (this._buffer.length > 0) return /* @__PURE__ */ new Error("unrecognised content at end of stream");
	};
}));
//#endregion
//#region node_modules/pngjs/lib/filter-parse-sync.js
var require_filter_parse_sync = /* @__PURE__ */ __commonJSMin(((exports) => {
	var SyncReader = require_sync_reader();
	var Filter = require_filter_parse();
	exports.process = function(inBuffer, bitmapInfo) {
		let outBuffers = [];
		let reader = new SyncReader(inBuffer);
		new Filter(bitmapInfo, {
			read: reader.read.bind(reader),
			write: function(bufferPart) {
				outBuffers.push(bufferPart);
			},
			complete: function() {}
		}).start();
		reader.process();
		return Buffer.concat(outBuffers);
	};
}));
//#endregion
//#region node_modules/pngjs/lib/parser-sync.js
var require_parser_sync = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var hasSyncZlib = true;
	var zlib$1 = __require("zlib");
	var inflateSync = require_sync_inflate();
	if (!zlib$1.deflateSync) hasSyncZlib = false;
	var SyncReader = require_sync_reader();
	var FilterSync = require_filter_parse_sync();
	var Parser = require_parser();
	var bitmapper = require_bitmapper();
	var formatNormaliser = require_format_normaliser();
	module.exports = function(buffer, options) {
		if (!hasSyncZlib) throw new Error("To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0");
		let err;
		function handleError(_err_) {
			err = _err_;
		}
		let metaData;
		function handleMetaData(_metaData_) {
			metaData = _metaData_;
		}
		function handleTransColor(transColor) {
			metaData.transColor = transColor;
		}
		function handlePalette(palette) {
			metaData.palette = palette;
		}
		function handleSimpleTransparency() {
			metaData.alpha = true;
		}
		let gamma;
		function handleGamma(_gamma_) {
			gamma = _gamma_;
		}
		let inflateDataList = [];
		function handleInflateData(inflatedData) {
			inflateDataList.push(inflatedData);
		}
		let reader = new SyncReader(buffer);
		new Parser(options, {
			read: reader.read.bind(reader),
			error: handleError,
			metadata: handleMetaData,
			gamma: handleGamma,
			palette: handlePalette,
			transColor: handleTransColor,
			inflateData: handleInflateData,
			simpleTransparency: handleSimpleTransparency
		}).start();
		reader.process();
		if (err) throw err;
		let inflateData = Buffer.concat(inflateDataList);
		inflateDataList.length = 0;
		let inflatedData;
		if (metaData.interlace) inflatedData = zlib$1.inflateSync(inflateData);
		else {
			let imageSize = ((metaData.width * metaData.bpp * metaData.depth + 7 >> 3) + 1) * metaData.height;
			inflatedData = inflateSync(inflateData, {
				chunkSize: imageSize,
				maxLength: imageSize
			});
		}
		inflateData = null;
		if (!inflatedData || !inflatedData.length) throw new Error("bad png - invalid inflate data response");
		let unfilteredData = FilterSync.process(inflatedData, metaData);
		inflateData = null;
		let bitmapData = bitmapper.dataToBitMap(unfilteredData, metaData);
		unfilteredData = null;
		let normalisedBitmapData = formatNormaliser(bitmapData, metaData);
		metaData.data = normalisedBitmapData;
		metaData.gamma = gamma || 0;
		return metaData;
	};
}));
//#endregion
//#region node_modules/pngjs/lib/packer-sync.js
var require_packer_sync = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var hasSyncZlib = true;
	var zlib = __require("zlib");
	if (!zlib.deflateSync) hasSyncZlib = false;
	var constants = require_constants();
	var Packer = require_packer();
	module.exports = function(metaData, opt) {
		if (!hasSyncZlib) throw new Error("To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0");
		let packer = new Packer(opt || {});
		let chunks = [];
		chunks.push(Buffer.from(constants.PNG_SIGNATURE));
		chunks.push(packer.packIHDR(metaData.width, metaData.height));
		if (metaData.gamma) chunks.push(packer.packGAMA(metaData.gamma));
		let filteredData = packer.filterData(metaData.data, metaData.width, metaData.height);
		let compressedData = zlib.deflateSync(filteredData, packer.getDeflateOptions());
		filteredData = null;
		if (!compressedData || !compressedData.length) throw new Error("bad png - invalid compressed data response");
		chunks.push(packer.packIDAT(compressedData));
		chunks.push(packer.packIEND());
		return Buffer.concat(chunks);
	};
}));
//#endregion
//#region node_modules/pngjs/lib/png-sync.js
var require_png_sync = /* @__PURE__ */ __commonJSMin(((exports) => {
	var parse = require_parser_sync();
	var pack = require_packer_sync();
	exports.read = function(buffer, options) {
		return parse(buffer, options || {});
	};
	exports.write = function(png, options) {
		return pack(png, options);
	};
}));
//#endregion
//#region node_modules/pngjs/lib/png.js
var require_png$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	var util = __require("util");
	var Stream = __require("stream");
	var Parser = require_parser_async();
	var Packer = require_packer_async();
	var PNGSync = require_png_sync();
	var PNG = exports.PNG = function(options) {
		Stream.call(this);
		options = options || {};
		this.width = options.width | 0;
		this.height = options.height | 0;
		this.data = this.width > 0 && this.height > 0 ? Buffer.alloc(4 * this.width * this.height) : null;
		if (options.fill && this.data) this.data.fill(0);
		this.gamma = 0;
		this.readable = this.writable = true;
		this._parser = new Parser(options);
		this._parser.on("error", this.emit.bind(this, "error"));
		this._parser.on("close", this._handleClose.bind(this));
		this._parser.on("metadata", this._metadata.bind(this));
		this._parser.on("gamma", this._gamma.bind(this));
		this._parser.on("parsed", function(data) {
			this.data = data;
			this.emit("parsed", data);
		}.bind(this));
		this._packer = new Packer(options);
		this._packer.on("data", this.emit.bind(this, "data"));
		this._packer.on("end", this.emit.bind(this, "end"));
		this._parser.on("close", this._handleClose.bind(this));
		this._packer.on("error", this.emit.bind(this, "error"));
	};
	util.inherits(PNG, Stream);
	PNG.sync = PNGSync;
	PNG.prototype.pack = function() {
		if (!this.data || !this.data.length) {
			this.emit("error", "No data provided");
			return this;
		}
		process.nextTick(function() {
			this._packer.pack(this.data, this.width, this.height, this.gamma);
		}.bind(this));
		return this;
	};
	PNG.prototype.parse = function(data, callback) {
		if (callback) {
			let onParsed, onError;
			onParsed = function(parsedData) {
				this.removeListener("error", onError);
				this.data = parsedData;
				callback(null, this);
			}.bind(this);
			onError = function(err) {
				this.removeListener("parsed", onParsed);
				callback(err, null);
			}.bind(this);
			this.once("parsed", onParsed);
			this.once("error", onError);
		}
		this.end(data);
		return this;
	};
	PNG.prototype.write = function(data) {
		this._parser.write(data);
		return true;
	};
	PNG.prototype.end = function(data) {
		this._parser.end(data);
	};
	PNG.prototype._metadata = function(metadata) {
		this.width = metadata.width;
		this.height = metadata.height;
		this.emit("metadata", metadata);
	};
	PNG.prototype._gamma = function(gamma) {
		this.gamma = gamma;
	};
	PNG.prototype._handleClose = function() {
		if (!this._parser.writable && !this._packer.readable) this.emit("close");
	};
	PNG.bitblt = function(src, dst, srcX, srcY, width, height, deltaX, deltaY) {
		srcX |= 0;
		srcY |= 0;
		width |= 0;
		height |= 0;
		deltaX |= 0;
		deltaY |= 0;
		if (srcX > src.width || srcY > src.height || srcX + width > src.width || srcY + height > src.height) throw new Error("bitblt reading outside image");
		if (deltaX > dst.width || deltaY > dst.height || deltaX + width > dst.width || deltaY + height > dst.height) throw new Error("bitblt writing outside image");
		for (let y = 0; y < height; y++) src.data.copy(dst.data, (deltaY + y) * dst.width + deltaX << 2, (srcY + y) * src.width + srcX << 2, (srcY + y) * src.width + srcX + width << 2);
	};
	PNG.prototype.bitblt = function(dst, srcX, srcY, width, height, deltaX, deltaY) {
		PNG.bitblt(this, dst, srcX, srcY, width, height, deltaX, deltaY);
		return this;
	};
	PNG.adjustGamma = function(src) {
		if (src.gamma) {
			for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) {
				let idx = src.width * y + x << 2;
				for (let i = 0; i < 3; i++) {
					let sample = src.data[idx + i] / 255;
					sample = Math.pow(sample, 1 / 2.2 / src.gamma);
					src.data[idx + i] = Math.round(sample * 255);
				}
			}
			src.gamma = 0;
		}
	};
	PNG.prototype.adjustGamma = function() {
		PNG.adjustGamma(this);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/utils.js
var require_utils = /* @__PURE__ */ __commonJSMin(((exports) => {
	function hex2rgba(hex) {
		if (typeof hex === "number") hex = hex.toString();
		if (typeof hex !== "string") throw new Error("Color should be defined as hex string");
		let hexCode = hex.slice().replace("#", "").split("");
		if (hexCode.length < 3 || hexCode.length === 5 || hexCode.length > 8) throw new Error("Invalid hex color: " + hex);
		if (hexCode.length === 3 || hexCode.length === 4) hexCode = Array.prototype.concat.apply([], hexCode.map(function(c) {
			return [c, c];
		}));
		if (hexCode.length === 6) hexCode.push("F", "F");
		const hexValue = parseInt(hexCode.join(""), 16);
		return {
			r: hexValue >> 24 & 255,
			g: hexValue >> 16 & 255,
			b: hexValue >> 8 & 255,
			a: hexValue & 255,
			hex: "#" + hexCode.slice(0, 6).join("")
		};
	}
	exports.getOptions = function getOptions(options) {
		if (!options) options = {};
		if (!options.color) options.color = {};
		const margin = typeof options.margin === "undefined" || options.margin === null || options.margin < 0 ? 4 : options.margin;
		const width = options.width && options.width >= 21 ? options.width : void 0;
		const scale = options.scale || 4;
		return {
			width,
			scale: width ? 4 : scale,
			margin,
			color: {
				dark: hex2rgba(options.color.dark || "#000000ff"),
				light: hex2rgba(options.color.light || "#ffffffff")
			},
			type: options.type,
			rendererOpts: options.rendererOpts || {}
		};
	};
	exports.getScale = function getScale(qrSize, opts) {
		return opts.width && opts.width >= qrSize + opts.margin * 2 ? opts.width / (qrSize + opts.margin * 2) : opts.scale;
	};
	exports.getImageWidth = function getImageWidth(qrSize, opts) {
		const scale = exports.getScale(qrSize, opts);
		return Math.floor((qrSize + opts.margin * 2) * scale);
	};
	exports.qrToImageData = function qrToImageData(imgData, qr, opts) {
		const size = qr.modules.size;
		const data = qr.modules.data;
		const scale = exports.getScale(size, opts);
		const symbolSize = Math.floor((size + opts.margin * 2) * scale);
		const scaledMargin = opts.margin * scale;
		const palette = [opts.color.light, opts.color.dark];
		for (let i = 0; i < symbolSize; i++) for (let j = 0; j < symbolSize; j++) {
			let posDst = (i * symbolSize + j) * 4;
			let pxColor = opts.color.light;
			if (i >= scaledMargin && j >= scaledMargin && i < symbolSize - scaledMargin && j < symbolSize - scaledMargin) {
				const iSrc = Math.floor((i - scaledMargin) / scale);
				const jSrc = Math.floor((j - scaledMargin) / scale);
				pxColor = palette[data[iSrc * size + jSrc] ? 1 : 0];
			}
			imgData[posDst++] = pxColor.r;
			imgData[posDst++] = pxColor.g;
			imgData[posDst++] = pxColor.b;
			imgData[posDst] = pxColor.a;
		}
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/png.js
var require_png = /* @__PURE__ */ __commonJSMin(((exports) => {
	var fs$1 = __require("fs");
	var PNG = require_png$1().PNG;
	var Utils = require_utils();
	exports.render = function render(qrData, options) {
		const opts = Utils.getOptions(options);
		const pngOpts = opts.rendererOpts;
		const size = Utils.getImageWidth(qrData.modules.size, opts);
		pngOpts.width = size;
		pngOpts.height = size;
		const pngImage = new PNG(pngOpts);
		Utils.qrToImageData(pngImage.data, qrData, opts);
		return pngImage;
	};
	exports.renderToDataURL = function renderToDataURL(qrData, options, cb) {
		if (typeof cb === "undefined") {
			cb = options;
			options = void 0;
		}
		exports.renderToBuffer(qrData, options, function(err, output) {
			if (err) cb(err);
			let url = "data:image/png;base64,";
			url += output.toString("base64");
			cb(null, url);
		});
	};
	exports.renderToBuffer = function renderToBuffer(qrData, options, cb) {
		if (typeof cb === "undefined") {
			cb = options;
			options = void 0;
		}
		const png = exports.render(qrData, options);
		const buffer = [];
		png.on("error", cb);
		png.on("data", function(data) {
			buffer.push(data);
		});
		png.on("end", function() {
			cb(null, Buffer.concat(buffer));
		});
		png.pack();
	};
	exports.renderToFile = function renderToFile(path, qrData, options, cb) {
		if (typeof cb === "undefined") {
			cb = options;
			options = void 0;
		}
		let called = false;
		const done = (...args) => {
			if (called) return;
			called = true;
			cb.apply(null, args);
		};
		const stream = fs$1.createWriteStream(path);
		stream.on("error", done);
		stream.on("close", done);
		exports.renderToFileStream(stream, qrData, options);
	};
	exports.renderToFileStream = function renderToFileStream(stream, qrData, options) {
		exports.render(qrData, options).pack().pipe(stream);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/utf8.js
var require_utf8 = /* @__PURE__ */ __commonJSMin(((exports) => {
	var Utils = require_utils();
	var BLOCK_CHAR = {
		WW: " ",
		WB: "▄",
		BB: "█",
		BW: "▀"
	};
	var INVERTED_BLOCK_CHAR = {
		BB: " ",
		BW: "▄",
		WW: "█",
		WB: "▀"
	};
	function getBlockChar(top, bottom, blocks) {
		if (top && bottom) return blocks.BB;
		if (top && !bottom) return blocks.BW;
		if (!top && bottom) return blocks.WB;
		return blocks.WW;
	}
	exports.render = function(qrData, options, cb) {
		const opts = Utils.getOptions(options);
		let blocks = BLOCK_CHAR;
		if (opts.color.dark.hex === "#ffffff" || opts.color.light.hex === "#000000") blocks = INVERTED_BLOCK_CHAR;
		const size = qrData.modules.size;
		const data = qrData.modules.data;
		let output = "";
		let hMargin = Array(size + opts.margin * 2 + 1).join(blocks.WW);
		hMargin = Array(opts.margin / 2 + 1).join(hMargin + "\n");
		const vMargin = Array(opts.margin + 1).join(blocks.WW);
		output += hMargin;
		for (let i = 0; i < size; i += 2) {
			output += vMargin;
			for (let j = 0; j < size; j++) {
				const topModule = data[i * size + j];
				const bottomModule = data[(i + 1) * size + j];
				output += getBlockChar(topModule, bottomModule, blocks);
			}
			output += vMargin + "\n";
		}
		output += hMargin.slice(0, -1);
		if (typeof cb === "function") cb(null, output);
		return output;
	};
	exports.renderToFile = function renderToFile(path, qrData, options, cb) {
		if (typeof cb === "undefined") {
			cb = options;
			options = void 0;
		}
		const fs = __require("fs");
		const utf8 = exports.render(qrData, options);
		fs.writeFile(path, utf8, cb);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/terminal/terminal.js
var require_terminal$1 = /* @__PURE__ */ __commonJSMin(((exports) => {
	exports.render = function(qrData, options, cb) {
		const size = qrData.modules.size;
		const data = qrData.modules.data;
		const black = "\x1B[40m  \x1B[0m";
		const white = "\x1B[47m  \x1B[0m";
		let output = "";
		const hMargin = Array(size + 3).join(white);
		const vMargin = Array(2).join(white);
		output += hMargin + "\n";
		for (let i = 0; i < size; ++i) {
			output += white;
			for (let j = 0; j < size; j++) output += data[i * size + j] ? black : white;
			output += vMargin + "\n";
		}
		output += hMargin + "\n";
		if (typeof cb === "function") cb(null, output);
		return output;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/terminal/terminal-small.js
var require_terminal_small = /* @__PURE__ */ __commonJSMin(((exports) => {
	var foregroundWhite = "\x1B[37m";
	var foregroundBlack = "\x1B[30m";
	var reset = "\x1B[0m";
	var lineSetupNormal = "\x1B[47m\x1B[30m";
	var lineSetupInverse = "\x1B[40m\x1B[37m";
	var createPalette = function(lineSetup, foregroundWhite, foregroundBlack) {
		return {
			"00": "\x1B[0m " + lineSetup,
			"01": reset + foregroundWhite + "▄" + lineSetup,
			"02": reset + foregroundBlack + "▄" + lineSetup,
			10: reset + foregroundWhite + "▀" + lineSetup,
			11: " ",
			12: "▄",
			20: reset + foregroundBlack + "▀" + lineSetup,
			21: "▀",
			22: "█"
		};
	};
	/**
	* Returns code for QR pixel
	* @param {boolean[][]} modules
	* @param {number} size
	* @param {number} x
	* @param {number} y
	* @return {'0' | '1' | '2'}
	*/
	var mkCodePixel = function(modules, size, x, y) {
		const sizePlus = size + 1;
		if (x >= sizePlus || y >= sizePlus || y < -1 || x < -1) return "0";
		if (x >= size || y >= size || y < 0 || x < 0) return "1";
		return modules[y * size + x] ? "2" : "1";
	};
	/**
	* Returns code for four QR pixels. Suitable as key in palette.
	* @param {boolean[][]} modules
	* @param {number} size
	* @param {number} x
	* @param {number} y
	* @return {keyof palette}
	*/
	var mkCode = function(modules, size, x, y) {
		return mkCodePixel(modules, size, x, y) + mkCodePixel(modules, size, x, y + 1);
	};
	exports.render = function(qrData, options, cb) {
		const size = qrData.modules.size;
		const data = qrData.modules.data;
		const inverse = !!(options && options.inverse);
		const lineSetup = options && options.inverse ? lineSetupInverse : lineSetupNormal;
		const palette = createPalette(lineSetup, inverse ? foregroundBlack : foregroundWhite, inverse ? foregroundWhite : foregroundBlack);
		const newLine = "\x1B[0m\n" + lineSetup;
		let output = lineSetup;
		for (let y = -1; y < size + 1; y += 2) {
			for (let x = -1; x < size; x++) output += palette[mkCode(data, size, x, y)];
			output += palette[mkCode(data, size, size, y)] + newLine;
		}
		output += reset;
		if (typeof cb === "function") cb(null, output);
		return output;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/terminal.js
var require_terminal = /* @__PURE__ */ __commonJSMin(((exports) => {
	var big = require_terminal$1();
	var small = require_terminal_small();
	exports.render = function(qrData, options, cb) {
		if (options && options.small) return small.render(qrData, options, cb);
		return big.render(qrData, options, cb);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/svg-tag.js
var require_svg_tag = /* @__PURE__ */ __commonJSMin(((exports) => {
	var Utils = require_utils();
	function getColorAttrib(color, attrib) {
		const alpha = color.a / 255;
		const str = attrib + "=\"" + color.hex + "\"";
		return alpha < 1 ? str + " " + attrib + "-opacity=\"" + alpha.toFixed(2).slice(1) + "\"" : str;
	}
	function svgCmd(cmd, x, y) {
		let str = cmd + x;
		if (typeof y !== "undefined") str += " " + y;
		return str;
	}
	function qrToPath(data, size, margin) {
		let path = "";
		let moveBy = 0;
		let newRow = false;
		let lineLength = 0;
		for (let i = 0; i < data.length; i++) {
			const col = Math.floor(i % size);
			const row = Math.floor(i / size);
			if (!col && !newRow) newRow = true;
			if (data[i]) {
				lineLength++;
				if (!(i > 0 && col > 0 && data[i - 1])) {
					path += newRow ? svgCmd("M", col + margin, .5 + row + margin) : svgCmd("m", moveBy, 0);
					moveBy = 0;
					newRow = false;
				}
				if (!(col + 1 < size && data[i + 1])) {
					path += svgCmd("h", lineLength);
					lineLength = 0;
				}
			} else moveBy++;
		}
		return path;
	}
	exports.render = function render(qrData, options, cb) {
		const opts = Utils.getOptions(options);
		const size = qrData.modules.size;
		const data = qrData.modules.data;
		const qrcodesize = size + opts.margin * 2;
		const bg = !opts.color.light.a ? "" : "<path " + getColorAttrib(opts.color.light, "fill") + " d=\"M0 0h" + qrcodesize + "v" + qrcodesize + "H0z\"/>";
		const path = "<path " + getColorAttrib(opts.color.dark, "stroke") + " d=\"" + qrToPath(data, size, opts.margin) + "\"/>";
		const viewBox = "viewBox=\"0 0 " + qrcodesize + " " + qrcodesize + "\"";
		const svgTag = "<svg xmlns=\"http://www.w3.org/2000/svg\" " + (!opts.width ? "" : "width=\"" + opts.width + "\" height=\"" + opts.width + "\" ") + viewBox + " shape-rendering=\"crispEdges\">" + bg + path + "</svg>\n";
		if (typeof cb === "function") cb(null, svgTag);
		return svgTag;
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/svg.js
var require_svg = /* @__PURE__ */ __commonJSMin(((exports) => {
	exports.render = require_svg_tag().render;
	exports.renderToFile = function renderToFile(path, qrData, options, cb) {
		if (typeof cb === "undefined") {
			cb = options;
			options = void 0;
		}
		const fs = __require("fs");
		const xmlStr = "<?xml version=\"1.0\" encoding=\"utf-8\"?><!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\">" + exports.render(qrData, options);
		fs.writeFile(path, xmlStr, cb);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/renderer/canvas.js
var require_canvas = /* @__PURE__ */ __commonJSMin(((exports) => {
	var Utils = require_utils();
	function clearCanvas(ctx, canvas, size) {
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (!canvas.style) canvas.style = {};
		canvas.height = size;
		canvas.width = size;
		canvas.style.height = size + "px";
		canvas.style.width = size + "px";
	}
	function getCanvasElement() {
		try {
			return document.createElement("canvas");
		} catch (e) {
			throw new Error("You need to specify a canvas element");
		}
	}
	exports.render = function render(qrData, canvas, options) {
		let opts = options;
		let canvasEl = canvas;
		if (typeof opts === "undefined" && (!canvas || !canvas.getContext)) {
			opts = canvas;
			canvas = void 0;
		}
		if (!canvas) canvasEl = getCanvasElement();
		opts = Utils.getOptions(opts);
		const size = Utils.getImageWidth(qrData.modules.size, opts);
		const ctx = canvasEl.getContext("2d");
		const image = ctx.createImageData(size, size);
		Utils.qrToImageData(image.data, qrData, opts);
		clearCanvas(ctx, canvasEl, size);
		ctx.putImageData(image, 0, 0);
		return canvasEl;
	};
	exports.renderToDataURL = function renderToDataURL(qrData, canvas, options) {
		let opts = options;
		if (typeof opts === "undefined" && (!canvas || !canvas.getContext)) {
			opts = canvas;
			canvas = void 0;
		}
		if (!opts) opts = {};
		const canvasEl = exports.render(qrData, canvas, opts);
		const type = opts.type || "image/png";
		const rendererOpts = opts.rendererOpts || {};
		return canvasEl.toDataURL(type, rendererOpts.quality);
	};
}));
//#endregion
//#region node_modules/qrcode/lib/browser.js
var require_browser = /* @__PURE__ */ __commonJSMin(((exports) => {
	var canPromise = require_can_promise();
	var QRCode = require_qrcode();
	var CanvasRenderer = require_canvas();
	var SvgRenderer = require_svg_tag();
	function renderCanvas(renderFunc, canvas, text, opts, cb) {
		const args = [].slice.call(arguments, 1);
		const argsNum = args.length;
		const isLastArgCb = typeof args[argsNum - 1] === "function";
		if (!isLastArgCb && !canPromise()) throw new Error("Callback required as last argument");
		if (isLastArgCb) {
			if (argsNum < 2) throw new Error("Too few arguments provided");
			if (argsNum === 2) {
				cb = text;
				text = canvas;
				canvas = opts = void 0;
			} else if (argsNum === 3) {
				if (canvas.getContext && typeof cb === "undefined") {
					cb = opts;
					opts = void 0;
				} else {
					cb = opts;
					opts = text;
					text = canvas;
					canvas = void 0;
				}
			}
		} else {
			if (argsNum < 1) throw new Error("Too few arguments provided");
			if (argsNum === 1) {
				text = canvas;
				canvas = opts = void 0;
			} else if (argsNum === 2 && !canvas.getContext) {
				opts = text;
				text = canvas;
				canvas = void 0;
			}
			return new Promise(function(resolve, reject) {
				try {
					resolve(renderFunc(QRCode.create(text, opts), canvas, opts));
				} catch (e) {
					reject(e);
				}
			});
		}
		try {
			const data = QRCode.create(text, opts);
			cb(null, renderFunc(data, canvas, opts));
		} catch (e) {
			cb(e);
		}
	}
	exports.create = QRCode.create;
	exports.toCanvas = renderCanvas.bind(null, CanvasRenderer.render);
	exports.toDataURL = renderCanvas.bind(null, CanvasRenderer.renderToDataURL);
	exports.toString = renderCanvas.bind(null, function(data, _, opts) {
		return SvgRenderer.render(data, opts);
	});
}));
//#endregion
//#region src/plugin/internal/protocol/qq-official/setup.ts
var import_server = /* @__PURE__ */ __toESM((/* @__PURE__ */ __commonJSMin(((exports) => {
	var canPromise = require_can_promise();
	var QRCode = require_qrcode();
	var PngRenderer = require_png();
	var Utf8Renderer = require_utf8();
	require_terminal();
	var SvgRenderer = require_svg();
	function checkParams(text, opts, cb) {
		if (typeof text === "undefined") throw new Error("String required as first argument");
		if (typeof cb === "undefined") {
			cb = opts;
			opts = {};
		}
		if (typeof cb !== "function") {
			if (!canPromise()) throw new Error("Callback required as last argument");
			else {
				opts = cb || {};
				cb = null;
			}
		}
		return {
			opts,
			cb
		};
	}
	function getRendererFromType(type) {
		switch (type) {
			case "svg": return SvgRenderer;
			case "txt":
			case "utf8": return Utf8Renderer;
			default: return PngRenderer;
		}
	}
	function render(renderFunc, text, params) {
		if (!params.cb) return new Promise(function(resolve, reject) {
			try {
				return renderFunc(QRCode.create(text, params.opts), params.opts, function(err, data) {
					return err ? reject(err) : resolve(data);
				});
			} catch (e) {
				reject(e);
			}
		});
		try {
			return renderFunc(QRCode.create(text, params.opts), params.opts, params.cb);
		} catch (e) {
			params.cb(e);
		}
	}
	exports.create = QRCode.create;
	exports.toCanvas = require_browser().toCanvas;
	exports.toDataURL = function toDataURL(text, opts, cb) {
		const params = checkParams(text, opts, cb);
		return render(getRendererFromType(params.opts.type).renderToDataURL, text, params);
	};
})))(), 1);
var SESSION_TIMEOUT = 6e5;
var REQUEST_TIMEOUT = 1e4;
var POLL_INTERVAL = 2e3;
var API = "https://q.qq.com/lite/";
var terminal = /* @__PURE__ */ new Set([
	"complete",
	"failed",
	"cancelled",
	"expired"
]);
var QQSetupError = class extends Error {
	status;
	constructor(message, status = 409) {
		super(message);
		this.status = status;
	}
};
function record(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** One instance owns one setup session; HTTP GET never starts or polls a remote task. */
var QQOfficialSetup = class {
	ctx;
	active;
	sessions = /* @__PURE__ */ new Map();
	disposed = false;
	constructor(ctx) {
		this.ctx = ctx;
	}
	start() {
		if (this.disposed) throw new QQSetupError("扫码配置暂不可用，请稍后重试", 503);
		if (this.active?.state.phase === "saving") throw new QQSetupError("正在保存配置，请稍候");
		if (this.active && !terminal.has(this.active.state.phase)) this.finish(this.active, "cancelled", "已换用新的二维码");
		const session = {
			state: {
				id: randomUUID(),
				phase: "starting"
			},
			controller: new AbortController(),
			deadline: Date.now() + SESSION_TIMEOUT,
			stopDeadline: () => {}
		};
		this.active = session;
		this.sessions.set(session.state.id, session);
		while (this.sessions.size > 16) this.sessions.delete(this.sessions.keys().next().value);
		session.stopDeadline = this.ctx.timer.setTimeout(() => {
			if (this.live(session)) this.finish(session, "expired", "本次扫码已超时，请重新获取二维码");
		}, SESSION_TIMEOUT);
		this.run(session);
		return { ...session.state };
	}
	get(id) {
		const session = this.sessions.get(id);
		if (!session) throw new QQSetupError("扫码会话不存在，请重新获取二维码", 404);
		return { ...session.state };
	}
	cancel(id) {
		const session = this.sessions.get(id);
		if (!session) throw new QQSetupError("扫码会话不存在", 404);
		if (session.state.phase === "saving") throw new QQSetupError("正在保存配置，请稍候");
		if (!terminal.has(session.state.phase)) this.finish(session, "cancelled", "已取消扫码");
		return { ...session.state };
	}
	dispose() {
		this.disposed = true;
		for (const session of this.sessions.values()) if (!terminal.has(session.state.phase)) this.finish(session, "cancelled", "扫码配置已停止");
	}
	live(session) {
		return !this.disposed && this.active === session && !session.controller.signal.aborted && !terminal.has(session.state.phase);
	}
	clearKey(session) {
		session.key?.fill(0);
		session.key = void 0;
	}
	finish(session, phase, message, appId) {
		session.state = {
			id: session.state.id,
			phase,
			message,
			...appId ? { appId } : {}
		};
		session.stopDeadline();
		session.controller.abort();
		this.clearKey(session);
	}
	async run(session) {
		try {
			const entry = this.ctx.plugins.list().find((plugin) => plugin.name === "builtin:qq-official");
			if (!entry) throw new QQSetupError("没有找到官方机器人配置，请稍后重试");
			const description = await this.ctx.plugins.describe(entry.id);
			if (!this.live(session)) return;
			if (!record(description.effective)) throw new QQSetupError("读取官方机器人配置失败，请重试");
			const effective = structuredClone(description.effective);
			if (Date.now() >= session.deadline) {
				this.finish(session, "expired", "本次扫码已超时，请重新获取二维码");
				return;
			}
			session.key = randomBytes(32);
			const task = await this.request(session, "create_bind_task", { key: session.key.toString("base64") });
			if (!this.live(session)) return;
			const taskId = task.task_id;
			if (typeof taskId !== "string" || !/^[A-Za-z0-9_-]{1,256}$/.test(taskId)) throw new QQSetupError("腾讯返回的扫码任务无效，请重新获取二维码");
			const url = `https://q.qq.com/qqbot/openclaw/connect.html?task_id=${encodeURIComponent(taskId)}&source=luckylillia&_wv=2`;
			const qrCode = await import_server.toDataURL(url, {
				width: 280,
				margin: 2,
				errorCorrectionLevel: "M"
			});
			if (!this.live(session)) return;
			session.state = {
				id: session.state.id,
				phase: "waiting",
				url,
				qrCode
			};
			const result = await this.poll(session, taskId);
			if (!result || !this.live(session)) return;
			const appId = typeof result.bot_appid === "number" && Number.isSafeInteger(result.bot_appid) ? String(result.bot_appid) : result.bot_appid;
			if (typeof appId !== "string" || !/^[1-9][0-9]{0,19}$/.test(appId)) throw new QQSetupError("腾讯返回的机器人 AppID 无效，请重新扫码");
			const secret = this.decrypt(session, result.bot_encrypt_secret);
			this.clearKey(session);
			if (!this.live(session)) return;
			session.state = {
				id: session.state.id,
				phase: "saving",
				appId,
				message: "正在保存机器人配置"
			};
			session.stopDeadline();
			try {
				await this.ctx.plugins.updateConfig(entry.id, {
					...effective,
					appId,
					secret
				}, description.rev);
			} catch (error) {
				if (error instanceof PluginRevConflictError) throw new QQSetupError("配置已被修改，请重新扫码后再试");
				throw new QQSetupError("保存机器人配置失败，请重试");
			}
			if (this.live(session)) this.finish(session, "complete", "机器人配置已保存", appId);
		} catch (error) {
			if (!this.live(session)) return;
			this.finish(session, "failed", error instanceof QQSetupError ? error.message : "扫码配置失败，请重试");
		}
	}
	async poll(session, taskId) {
		while (this.live(session)) {
			let data;
			try {
				data = await this.request(session, "poll_bind_result", { task_id: taskId });
			} catch {
				if (!this.live(session)) return;
				session.state = {
					...session.state,
					message: "暂时无法查询扫码结果，正在重试"
				};
				await this.delay(session);
				continue;
			}
			if (!this.live(session)) return;
			if (data.status === 2) return data;
			if (data.status === 3) {
				this.finish(session, "expired", "二维码已过期，请重新获取二维码");
				return;
			}
			if (data.status !== 0 && data.status !== 1) throw new QQSetupError("腾讯返回了未知的扫码状态，请重新扫码");
			delete session.state.message;
			await this.delay(session);
		}
	}
	async request(session, action, body) {
		const controller = new AbortController();
		const stop = this.ctx.timer.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
		const signal = AbortSignal.any([session.controller.signal, controller.signal]);
		signal.addEventListener("abort", stop, { once: true });
		try {
			const response = await this.ctx.http.fetch(`${API}${action}`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json"
				},
				body: JSON.stringify(body),
				signal,
				redirect: "error"
			});
			if (signal.aborted) {
				await response.body?.cancel();
				signal.throwIfAborted();
			}
			if (response.status !== 200) {
				await response.body?.cancel();
				throw new QQSetupError("腾讯扫码服务暂不可用，请稍后重试");
			}
			const value = await response.json();
			signal.throwIfAborted();
			if (!record(value) || value.retcode !== 0 || !record(value.data)) throw new QQSetupError("腾讯扫码服务未能完成请求，请稍后重试");
			return value.data;
		} finally {
			stop();
			signal.removeEventListener("abort", stop);
		}
	}
	decrypt(session, encrypted) {
		if (!session.key || typeof encrypted !== "string" || encrypted.length > 4096 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encrypted)) throw new QQSetupError("腾讯返回的机器人凭据无效，请重新扫码");
		const bytes = Buffer.from(encrypted, "base64");
		if (bytes.length <= 28) throw new QQSetupError("腾讯返回的机器人凭据无效，请重新扫码");
		const decipher = createDecipheriv("aes-256-gcm", session.key, bytes.subarray(0, 12));
		decipher.setAuthTag(bytes.subarray(-16));
		let plaintext;
		try {
			plaintext = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
			const secret = plaintext.toString("utf8");
			if (!/^[\x21-\x7e]{1,256}$/.test(secret)) throw new Error("invalid secret");
			return secret;
		} catch {
			throw new QQSetupError("无法读取扫码凭据，请重新扫码");
		} finally {
			plaintext?.fill(0);
			bytes.fill(0);
		}
	}
	delay(session) {
		if (!this.live(session)) return Promise.resolve();
		return new Promise((resolve) => {
			const signal = session.controller.signal;
			const done = () => {
				stop();
				signal.removeEventListener("abort", done);
				resolve();
			};
			const stop = this.ctx.timer.setTimeout(done, POLL_INTERVAL);
			signal.addEventListener("abort", done, { once: true });
		});
	}
};
//#endregion
//#region src/plugin/internal/protocol/qq-official/setupRoutes.ts
function createQQSetupRoutes(setup) {
	const routes = new Hono();
	routes.use("*", async (c, next) => {
		c.header("Cache-Control", "no-store");
		await next();
	});
	routes.onError((error, c) => error instanceof QQSetupError ? c.json({ message: error.message }, error.status) : c.json({ message: "扫码配置暂不可用，请重试" }, 500));
	routes.post("/start", (c) => c.json(setup.start(), 202));
	routes.get("/:id", (c) => c.json(setup.get(c.req.param("id"))));
	routes.delete("/:id", (c) => c.json(setup.cancel(c.req.param("id"))));
	return routes;
}
//#endregion
//#region src/plugin/internal/protocol/qq-official/builtin.ts
var builtin$5 = {
	name: "builtin:qq-official",
	title: "QQ 官方机器人",
	plugin: qq_official_exports,
	standby: {
		name: "webui-qq-official-setup",
		inject: [
			"webuiServer",
			"plugins",
			"http",
			"timer"
		],
		apply(ctx) {
			const setup = new QQOfficialSetup(ctx);
			ctx.effect(() => () => setup.dispose());
			const prefix = "/api/qq-official/setup";
			ctx.webuiServer.route(prefix, new Hono().route(prefix, createQQSetupRoutes(setup)));
		}
	},
	config: qqOfficialSettings,
	manifest: {
		category: "protocol",
		icon: "bot",
		description: {
			zh: "接入 QQ 开放平台的官方机器人（AppID 登录），插件同样能在它上面收发消息",
			en: "Runs a QQ open platform bot (AppID login) that plugins can chat through as well"
		}
	}
};
//#endregion
//#region src/universal/commands.ts
var DEFAULT_SETTINGS = {
	prefixes: ["/"],
	bare: true,
	denyNotice: true,
	owners: [],
	aliases: [],
	permissions: []
};
var ArgvError = class extends Error {};
var TYPES = /* @__PURE__ */ new Set([
	"string",
	"text",
	"number",
	"integer",
	"posint",
	"natural",
	"user"
]);
var PARAM = /^([<[])([^:>\]]+)(?::([^>\]]+))?[>\]]$/;
var MENU_DELAY = 2e3;
function parseParam(token) {
	const match = PARAM.exec(token);
	if (!match) return;
	const type = (match[3] ?? "string").trim();
	if (!TYPES.has(type)) throw new TypeError(`unknown parameter type ${type} in ${token}`);
	return {
		name: match[2].trim(),
		type,
		required: match[1] === "<"
	};
}
function parseDef(def) {
	const [name, ...rest] = def.trim().split(/\s+/);
	if (!name) throw new TypeError("a command needs a name");
	const args = rest.map((token) => {
		const param = parseParam(token);
		if (!param) throw new TypeError(`expected <param> or [param] in "${def}", got ${token}`);
		return param;
	});
	if (args.slice(0, -1).some((arg) => arg.type === "text")) throw new TypeError(`only the last parameter of "${def}" can be text`);
	return {
		name,
		args
	};
}
function parseOption(name, syntax, config = {}) {
	const tokens = syntax.trim().split(/\s+/).filter(Boolean);
	const flags = [];
	let param;
	let i = 0;
	for (; i < tokens.length; i++) {
		const token = tokens[i].replace(/,$/, "");
		if (/^--?[^-\s\d]/.test(token)) {
			flags.push(token);
			continue;
		}
		if (!param && (param = parseParam(token))) continue;
		break;
	}
	if (!flags.includes(`--${name}`)) flags.push(`--${name}`);
	return {
		name,
		flags,
		param,
		description: tokens.slice(i).join(" "),
		fallback: config.fallback
	};
}
var formatParam = (param) => {
	const inner = param.type === "string" ? param.name : `${param.name}:${param.type}`;
	return param.required ? `<${inner}>` : `[${inner}]`;
};
var QUOTED = /"([^"]*)"|'([^']*)'|“([^”]*)”|「([^」]*)」|(\S+)/g;
var PLACEHOLDER = /(\d+)/g;
var ONLY_PLACEHOLDER = /^(\d+)$/;
/** The words of a message, elements kept whole: an @ never falls apart at the blank inside its markup. */
function tokenize(markup) {
	const elements = [];
	let flat = "";
	for (const element of h.parse(markup)) if (element.type === "text") flat += h.escape(String(element.attrs.content ?? ""));
	else flat += `${elements.push(element) - 1}`;
	const restore = (value) => value.replace(PLACEHOLDER, (_, index) => elements[+index].toString());
	return [...flat.matchAll(QUOTED)].map((match) => {
		const raw = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5];
		const only = ONLY_PLACEHOLDER.exec(raw);
		return {
			value: restore(raw),
			element: only ? elements[+only[1]] : void 0,
			rest: restore(flat.slice(match.index))
		};
	});
}
function convert(param, token) {
	const fail = (what) => {
		throw new ArgvError(`参数 ${param.name} 应该是${what}，收到的是 ${h.unescape(token.value)}`);
	};
	const number = Number(h.unescape(token.value));
	switch (param.type) {
		case "number": return Number.isFinite(number) ? number : fail("数字");
		case "integer": return Number.isInteger(number) ? number : fail("整数");
		case "posint": return Number.isInteger(number) && number > 0 ? number : fail("正整数");
		case "natural": return Number.isInteger(number) && number >= 0 ? number : fail("非负整数");
		case "user":
			if (token.element) return token.element.type === "at" && token.element.attrs.id ? String(token.element.attrs.id) : fail("一个 @ 或用户 id");
			return h.unescape(token.value);
		default: return token.value;
	}
}
var Command = class {
	ctx;
	description;
	config;
	name;
	args;
	aliases = [];
	options = [];
	handler;
	disposeCommand;
	constructor(ctx, def, description, config) {
		this.ctx = ctx;
		this.description = description;
		this.config = config;
		const { name, args } = parseDef(def);
		this.name = name;
		this.args = args;
	}
	get names() {
		return [this.name, ...this.aliases];
	}
	get syntax() {
		return [this.name, ...this.args.map(formatParam)].join(" ");
	}
	alias(...names) {
		for (const name of names) if (name && !this.names.includes(name)) this.aliases.push(name);
		return this;
	}
	option(name, syntax, config) {
		this.options.push(parseOption(name, syntax, config));
		return this;
	}
	action(action) {
		this.handler = action;
		return this;
	}
	dispose() {
		this.disposeCommand?.();
	}
	/** Reads what follows the name; words beyond the parameters are left out. */
	parse(rest) {
		const options = {};
		for (const option of this.options) if (option.fallback !== void 0) options[option.name] = option.fallback;
		const args = [];
		const tokens = tokenize(rest);
		for (let i = 0; i < tokens.length; i++) {
			const token = tokens[i];
			const [flag, inline] = token.element ? [] : h.unescape(token.value).split(/=(.*)/s);
			const option = flag ? this.options.find((option) => option.flags.includes(flag)) : void 0;
			if (option) {
				if (!option.param) {
					options[option.name] = true;
					continue;
				}
				const value = inline !== void 0 ? {
					...token,
					value: h.escape(inline)
				} : tokens[++i];
				if (!value) throw new ArgvError(`选项 ${flag} 后面要跟 ${formatParam(option.param)}`);
				options[option.name] = convert(option.param, value);
				continue;
			}
			const param = this.args[args.length];
			if (!param) continue;
			if (param.type === "text") {
				args.push(token.rest.trim());
				break;
			}
			args.push(convert(param, token));
		}
		const missing = this.args.slice(args.length).find((param) => param.required);
		if (missing) throw new ArgvError(`缺少参数 ${missing.name}`);
		return {
			options,
			args
		};
	}
};
/**
* `ctx.command()`: every command, matched in one middleware. Called through ctx, `this.ctx` is the caller's
* context, which is what a command belongs to; the service's own timers and logs use `home`. Those calls run on a
* shadow of the instance: fields are changed in place, never reassigned.
*/
var CommandService = class extends Service {
	settings;
	static inject = ["bots", "timer"];
	commands = [];
	cooldowns = /* @__PURE__ */ new Map();
	menus = /* @__PURE__ */ new Map();
	pending = {};
	home;
	constructor(ctx, settings = { current: DEFAULT_SETTINGS }) {
		super(ctx, "commands");
		this.settings = settings;
		this.home = ctx;
		ctx.mixin("commands", ["command"]);
		ctx.on("bot/message", (session, next) => this.handle(session, next), { prepend: true });
		ctx.on("bot/status", (bot) => {
			if (this.bots.get(bot.sid) !== bot) {
				this.menus.delete(bot.sid);
				return;
			}
			if (bot.status === 1) this.syncMenu(bot);
		});
	}
	get bots() {
		return this.home.get("bots");
	}
	command(def, description = "", config = {}) {
		const command = new Command(this.ctx, def, description, config);
		command.disposeCommand = this.ctx.effect(() => {
			const names = this.names(command);
			const clash = this.commands.find((other) => this.names(other).some((name) => names.some((mine) => same(name, mine))));
			if (clash) this.home.logger("commands").warn(`指令 ${command.name} 和已有的 ${clash.name} 重名，两个插件都收的消息由先注册的处理`);
			this.commands.push(command);
			this.scheduleMenus();
			return () => {
				const index = this.commands.indexOf(command);
				if (index >= 0) this.commands.splice(index, 1);
				this.scheduleMenus();
			};
		}, `ctx.command(${JSON.stringify(command.name)})`);
		return command;
	}
	/** Resolve settings at use time so changing aliases never replaces commands or their owning plugins. */
	names(command) {
		const owner = this.bots.ownerOf(command.ctx) ?? "";
		const custom = (this.settings.current.aliases ?? []).filter((row) => row.owner === owner && row.command === command.name).flatMap((row) => row.aliases);
		const names = /* @__PURE__ */ new Map();
		for (const name of [...command.names, ...custom]) if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
		return [...names.values()];
	}
	list() {
		const names = new Map(this.commands.map((command) => [command, this.names(command)]));
		return this.commands.map((command) => {
			const conflicts = [];
			for (const other of this.commands) {
				if (other === command) continue;
				for (const name of names.get(command)) if (names.get(other).some((theirs) => same(theirs, name))) conflicts.push({
					name,
					with: this.bots.ownerOf(other.ctx)
				});
			}
			return {
				name: command.name,
				aliases: names.get(command).slice(1),
				description: command.description,
				syntax: command.syntax,
				hidden: !!command.config.hidden,
				authority: this.authority(command),
				defaultAuthority: command.config.authority ?? "everyone",
				owner: this.bots.ownerOf(command.ctx),
				conflicts
			};
		});
	}
	/** The commands a session can run: with an action, of a plugin that takes the session. */
	reachable(session) {
		return this.commands.filter((command) => command.handler && this.bots.allows(command.ctx, session));
	}
	async handle(session, next) {
		const found = this.match(session);
		if (!found) return next();
		const { command, rest } = found;
		if (!await this.permitted(command, session)) {
			if (this.settings.current.denyNotice !== false) await session.send(h.text("你没有权限使用这个指令。"));
			return;
		}
		const cooldown = command.config.cooldown;
		const key = `${command.name}\n${session.platform}:${session.userId}`;
		const last = this.cooldowns.get(key);
		if (cooldown && last !== void 0 && Date.now() - last < cooldown) {
			await session.send(h.text(`请在 ${Math.ceil((cooldown - (Date.now() - last)) / 1e3)} 秒后再试。`));
			return;
		}
		let parsed;
		try {
			parsed = command.parse(rest);
		} catch (error) {
			if (!(error instanceof ArgvError)) throw error;
			await session.send(h.text(`${error.message}\n用法：${command.syntax}`));
			return;
		}
		if (cooldown) this.cooldowns.set(key, Date.now());
		const argv = {
			session,
			command,
			next,
			...parsed
		};
		let result;
		try {
			result = await command.handler(argv, ...parsed.args);
		} catch (error) {
			command.ctx.logger("commands").warn(`指令 ${command.name} 出错:`, error);
			this.bots.reportFailure(command.ctx, error);
			await session.send(h.text("执行指令时出错了。"));
			return;
		}
		if (result !== void 0 && result !== null && result !== "") await session.send(result);
	}
	/** The command the message starts with, past a prefix; the longest name wins, then the first registered. */
	match(session) {
		const content = session.stripped.content;
		const first = h.parse(content)[0];
		if (first?.type !== "text") return;
		const text = first.toString();
		const { prefixes: given, bare } = this.settings.current;
		const prefixes = [.../* @__PURE__ */ new Set([...given.filter(Boolean), ...bare ? [""] : []])].sort((a, b) => b.length - a.length);
		const candidates = this.reachable(session);
		for (const prefix of prefixes) {
			if (!text.startsWith(prefix)) continue;
			const body = text.slice(prefix.length);
			let best;
			for (const command of candidates) for (const name of this.names(command)) {
				if (body.length < name.length || !same(body.slice(0, name.length), name)) continue;
				if (body.length > name.length && !/\s/.test(body[name.length])) continue;
				if (!best || name.length > best.name.length) best = {
					command,
					name
				};
			}
			if (best) return {
				command: best.command,
				rest: content.slice(prefix.length + best.name.length)
			};
		}
	}
	isOwner(session) {
		const id = session.userId;
		const platform = normalizePlatform(session.platform);
		return !!id && this.settings.current.owners.some((owner) => owner === id || normalizePlatformId(owner) === `${platform}:${id}`);
	}
	authority(command) {
		const owner = this.bots.ownerOf(command.ctx) ?? "";
		return (this.settings.current.permissions?.find((row) => row.owner === owner && same(row.command, command.name)))?.authority ?? command.config.authority ?? "everyone";
	}
	async permitted(command, session) {
		const authority = this.authority(command);
		if (authority === "everyone" || this.isOwner(session)) return true;
		if (authority === "owner" || !session.guildId || !session.userId) return false;
		const known = session.event.member?.roles;
		return !!(known?.length ? known : await session.bot.getGuildMember?.(session.guildId, session.userId).then((member) => member?.roles, () => void 0))?.some((role) => ["owner", "admin"].includes(role.name ?? role.id ?? ""));
	}
	menu() {
		return this.commands.filter((command) => command.handler && !command.config.hidden).map((command) => ({
			name: command.name,
			description: { "": command.description },
			arguments: command.args.map((arg) => ({
				name: arg.name,
				description: {},
				type: arg.type,
				required: arg.required
			})),
			options: command.options.map((option) => ({
				name: option.name,
				description: { "": option.description },
				type: option.param?.type ?? "boolean",
				required: false
			})),
			children: []
		}));
	}
	scheduleMenus() {
		this.pending.menus?.();
		this.pending.menus = this.home.timeout(() => {
			for (const bot of this.bots) if (bot.status === 1) this.syncMenu(bot);
		}, MENU_DELAY);
	}
	/** Puts the commands on a bot's menu, unless it has these already. */
	syncMenu(bot) {
		if (bot.platform === "qq" || !bot.updateCommands) return;
		const menu = this.menu();
		const key = JSON.stringify(menu);
		if (this.menus.get(bot.sid) === key) return;
		this.menus.set(bot.sid, key);
		bot.updateCommands(menu).catch((e) => this.home.logger("commands").warn(`同步 ${bot.sid} 的指令菜单失败:`, e));
	}
};
/** Names compare without case, for the Latin ones. */
function same(a, b) {
	return a.toLowerCase() === b.toLowerCase();
}
//#endregion
//#region src/plugin/internal/service/commands/settings.ts
var CommandsSchema = Schema.object({
	prefixes: Schema.array(Schema.string()).default(DEFAULT_SETTINGS.prefixes).description("指令前缀：消息以其中一个开头就算指令"),
	bare: Schema.boolean().default(DEFAULT_SETTINGS.bare).description("不写前缀也算指令"),
	denyNotice: Schema.boolean().default(true).description("没有权限的人使用指令时，回复“你没有权限使用这个指令。”；关闭后不回复"),
	owners: Schema.array(Schema.string()).default([]).description("主人：能用所有指令的人。NTQQ 填 QQ 号，QQ 官方机器人填用户的 openid；选择所有平台时按用户 id 匹配"),
	permissions: Schema.array(Schema.object({
		owner: Schema.string().default("").description("指令所属的插件条目"),
		command: Schema.string().required().min(1).description("指令原名"),
		authority: Schema.union([
			"everyone",
			"admin",
			"owner"
		]).required().description("谁能用")
	})).default([]).description("指令权限；没有单独设置时使用插件的默认权限"),
	aliases: Schema.array(Schema.object({
		owner: Schema.string().default("").description("指令所属的插件条目"),
		command: Schema.string().required().min(1).description("指令原名"),
		aliases: Schema.array(Schema.string()).default([]).description("额外的指令别名")
	})).default([]).description("为每个指令设置多个别名，原名和插件自带的别名仍然有效")
});
function normalizePermissions(rows) {
	const entries = /* @__PURE__ */ new Map();
	for (const row of rows ?? []) {
		const owner = row.owner.trim();
		const command = row.command.trim();
		if (command) entries.set(JSON.stringify([owner, command.toLowerCase()]), {
			owner,
			command,
			authority: row.authority
		});
	}
	return [...entries.values()];
}
function normalizeAliases(rows) {
	if (rows != null && (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== "object" || row.owner !== void 0 && typeof row.owner !== "string" || row.command !== void 0 && typeof row.command !== "string" || row.aliases !== void 0 && (!Array.isArray(row.aliases) || row.aliases.some((alias) => typeof alias !== "string"))))) return rows;
	const entries = /* @__PURE__ */ new Map();
	for (const row of rows ?? []) {
		const owner = (row.owner ?? "").trim();
		const command = (row.command ?? "").trim();
		const key = JSON.stringify([owner, command]);
		const entry = entries.get(key) ?? {
			owner,
			command,
			aliases: []
		};
		const seen = new Set([command, ...entry.aliases].map((name) => name.toLowerCase()));
		for (const raw of row.aliases ?? []) {
			const alias = raw.trim();
			if (!alias || seen.has(alias.toLowerCase())) continue;
			entry.aliases.push(alias);
			seen.add(alias.toLowerCase());
		}
		if (entry.aliases.length) entries.set(key, entry);
	}
	return [...entries.values()];
}
var commandsSettings = {
	normalize: (value) => ({
		...value,
		prefixes: (value.prefixes ?? []).map((prefix) => prefix.trim()).filter(Boolean),
		owners: [...new Set((value.owners ?? []).map((owner) => normalizePlatformId(owner.trim())).filter((owner) => owner && owner.indexOf(":") !== owner.length - 1))],
		permissions: normalizePermissions(value.permissions),
		aliases: normalizeAliases(value.aliases)
	}),
	check: (value) => (value.aliases ?? []).flatMap((row, index) => row.aliases.flatMap((alias, aliasIndex) => /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(alias) ? [{
		path: [
			"aliases",
			String(index),
			"aliases",
			String(aliasIndex)
		],
		message: "每个别名只能填写一行，不能包含换行、制表符或其他控制字符"
	}] : []))
};
//#endregion
//#region src/plugin/internal/service/commands/index.ts
var commands_exports = /* @__PURE__ */ __exportAll({
	Config: () => Config$1,
	apply: () => apply$3,
	name: () => name$13
});
var name$13 = "commands";
var Config$1 = CommandsSchema;
/**
* The command service under the settings of its entry. A change of them applies in place: restarting the service
* would restart every plugin with commands.
*/
function apply$3(ctx, config) {
	const settings = { current: config };
	ctx.on("internal/update", (next) => {
		settings.current = next;
	});
	ctx.plugin(CommandService, settings);
	ctx.inject(["webuiServer", "commands"], (ctx) => {
		const routes = new Hono();
		routes.get("/commands", (c) => c.json({
			success: true,
			data: ctx.commands.list()
		}));
		ctx.webuiServer.route("/api/commands", new Hono().route("/api", routes));
	});
}
//#endregion
//#region src/plugin/internal/service/commands/builtin.ts
var builtin$4 = {
	name: "builtin:commands",
	title: "指令",
	plugin: commands_exports,
	config: commandsSettings,
	core: true,
	manifest: {
		category: "service",
		icon: "terminal",
		service: {
			implements: ["commands"],
			labels: { commands: "指令" }
		},
		description: {
			zh: "管理指令前缀、别名和使用权限，查看全部指令及重名提示；同步 QQ 官方机器人的指令菜单",
			en: "Manage command prefixes, aliases and permissions, view all commands and conflicts, and synchronize QQ official bot command menus"
		}
	}
};
//#endregion
//#region node_modules/@cordisjs/plugin-database/lib/index.js
var __create = Object.create;
var __defProp$2 = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __knownSymbol = (name, symbol) => (symbol = Symbol[name]) ? symbol : /* @__PURE__ */ Symbol.for("Symbol." + name);
var __typeError = (msg) => {
	throw TypeError(msg);
};
var __defNormalProp = (obj, key, value) => key in obj ? __defProp$2(obj, key, {
	enumerable: true,
	configurable: true,
	writable: true,
	value
}) : obj[key] = value;
var __name$2 = (target, value) => __defProp$2(target, "name", {
	value,
	configurable: true
});
var __decoratorStart = (base) => [
	,
	,
	,
	__create(base?.[__knownSymbol("metadata")] ?? null)
];
var __decoratorStrings = [
	"class",
	"method",
	"getter",
	"setter",
	"accessor",
	"field",
	"value",
	"get",
	"set"
];
var __expectFn = (fn) => fn !== void 0 && typeof fn !== "function" ? __typeError("Function expected") : fn;
var __decoratorContext = (kind, name, done, metadata, fns) => ({
	kind: __decoratorStrings[kind],
	name,
	metadata,
	addInitializer: (fn) => done._ ? __typeError("Already initialized") : fns.push(__expectFn(fn || null))
});
var __decoratorMetadata = (array, target) => __defNormalProp(target, __knownSymbol("metadata"), array[3]);
var __runInitializers = (array, flags, self, value) => {
	for (var i = 0, fns = array[flags >> 1], n = fns && fns.length; i < n; i++) flags & 1 ? fns[i].call(self) : value = fns[i].call(self, value);
	return value;
};
var __decorateElement = (array, flags, name, decorators, target, extra) => {
	var fn, it, done, ctx, access, k = flags & 7, s = !!(flags & 8), p = !!(flags & 16);
	var j = k > 3 ? array.length + 1 : k ? s ? 1 : 2 : 0, key = __decoratorStrings[k + 5];
	var initializers = k > 3 && (array[j - 1] = []), extraInitializers = array[j] || (array[j] = []);
	var desc = k && (!p && !s && (target = target.prototype), k < 5 && (k > 3 || !p) && __getOwnPropDesc(k < 4 ? target : {
		get [name]() {
			return __privateGet(this, extra);
		},
		set [name](x) {
			return __privateSet(this, extra, x);
		}
	}, name));
	k ? p && k < 4 && __name$2(extra, (k > 2 ? "set " : k > 1 ? "get " : "") + name) : __name$2(target, name);
	for (var i = decorators.length - 1; i >= 0; i--) {
		ctx = __decoratorContext(k, name, done = {}, array[3], extraInitializers);
		if (k) {
			ctx.static = s, ctx.private = p, access = ctx.access = { has: p ? (x) => __privateIn(target, x) : (x) => name in x };
			if (k ^ 3) access.get = p ? (x) => (k ^ 1 ? __privateGet : __privateMethod)(x, target, k ^ 4 ? extra : desc.get) : (x) => x[name];
			if (k > 2) access.set = p ? (x, y) => __privateSet(x, target, y, k ^ 4 ? extra : desc.set) : (x, y) => x[name] = y;
		}
		it = (0, decorators[i])(k ? k < 4 ? p ? extra : desc[key] : k > 4 ? void 0 : {
			get: desc.get,
			set: desc.set
		} : target, ctx), done._ = 1;
		if (k ^ 4 || it === void 0) __expectFn(it) && (k > 4 ? initializers.unshift(it) : k ? p ? extra = it : desc[key] = it : target = it);
		else if (typeof it !== "object" || it === null) __typeError("Object expected");
		else __expectFn(fn = it.get) && (desc.get = fn), __expectFn(fn = it.set) && (desc.set = fn), __expectFn(fn = it.init) && initializers.unshift(fn);
	}
	return k || __decoratorMetadata(array, target), desc && __defProp$2(target, name, desc), p ? k ^ 4 ? extra : desc : target;
};
var __accessCheck = (obj, member, msg) => member.has(obj) || __typeError("Cannot " + msg);
var __privateIn = (member, obj) => Object(obj) !== obj ? __typeError("Cannot use the \"in\" operator on this value") : member.has(obj);
var __privateGet = (obj, member, getter) => (__accessCheck(obj, member, "read from private field"), getter ? getter.call(obj) : member.get(obj));
var __privateSet = (obj, member, value, setter) => (__accessCheck(obj, member, "write to private field"), setter ? setter.call(obj, value) : member.set(obj, value), value);
var __privateMethod = (obj, member, method) => (__accessCheck(obj, member, "access private method"), method);
var Type;
((Type2) => {
	Type2.kType = /* @__PURE__ */ Symbol.for("minato.type");
	Type2.Any = fromField("expr");
	Type2.Boolean = fromField("boolean");
	Type2.Number = fromField("double");
	Type2.String = fromField("string");
	Type2.Object = /* @__PURE__ */ __name$2((obj) => defineProperty({
		type: "json",
		inner: globalThis.Object.keys(obj ?? {}).length ? mapValues(obj, (value) => isType(value) ? value : fromField(value)) : void 0
	}, Type2.kType, true), "Object");
	Type2.Array = /* @__PURE__ */ __name$2((type) => defineProperty({
		type: "json",
		inner: type,
		array: true
	}, Type2.kType, true), "Array");
	function fromPrimitive(value) {
		if (isNullable(value)) return fromField("expr");
		else if (typeof value === "number") return Type2.Number;
		else if (typeof value === "string") return Type2.String;
		else if (typeof value === "boolean") return Type2.Boolean;
		else if (typeof value === "bigint") return fromField("bigint");
		else if (value instanceof Date) return fromField("timestamp");
		else if (Binary.is(value)) return fromField("binary");
		else if (globalThis.Array.isArray(value)) return (0, Type2.Array)(value.length ? fromPrimitive(value[0]) : void 0);
		else if (typeof value === "object") return fromField("json");
		throw new TypeError(`invalid primitive: ${value}`);
	}
	Type2.fromPrimitive = fromPrimitive;
	__name$2(fromPrimitive, "fromPrimitive");
	function fromField(field) {
		if (isType(field)) return field;
		else if (field === "array") return (0, Type2.Array)();
		else if (field === "object") return (0, Type2.Object)();
		else if (typeof field === "string") return defineProperty({ type: field }, Type2.kType, true);
		else if (field.type) return field.type;
		else if (field.expr?.[Type2.kType]) return field.expr[Type2.kType];
		throw new TypeError(`invalid field: ${field}`);
	}
	Type2.fromField = fromField;
	__name$2(fromField, "fromField");
	function fromTerm(value, initial) {
		if (isEvalExpr(value)) return value[Type2.kType] ?? initial ?? fromField("expr");
		else return fromPrimitive(value);
	}
	Type2.fromTerm = fromTerm;
	__name$2(fromTerm, "fromTerm");
	function fromTerms(values, initial) {
		return values.map((x) => fromTerm(x)).find((type) => type.type !== "expr") ?? initial ?? fromField("expr");
	}
	Type2.fromTerms = fromTerms;
	__name$2(fromTerms, "fromTerms");
	function isType(value) {
		return value?.[Type2.kType] === true;
	}
	Type2.isType = isType;
	__name$2(isType, "isType");
	function isArray(type) {
		return type?.type === "json" && type?.array;
	}
	Type2.isArray = isArray;
	__name$2(isArray, "isArray");
	function getInner(type, key) {
		if (!type?.inner) return;
		if (isArray(type)) return type.inner;
		if (isNullable(key)) return;
		if (type.inner[key]) return type.inner[key];
		if (key.includes(".")) return key.split(".").reduce((t, k) => getInner(t, k), type);
		const fields = globalThis.Object.entries(type.inner).filter(([k]) => k.startsWith(`${key}.`)).map(([k, v]) => [k.slice(key.length + 1), v]);
		return fields.length ? (0, Type2.Object)(globalThis.Object.fromEntries(fields)) : void 0;
	}
	Type2.getInner = getInner;
	__name$2(getInner, "getInner");
	function transform(value, type, callback) {
		if (!isNullable(value) && type?.inner) {
			if (Type2.isArray(type)) {
				const innerType = Type2.getInner(type);
				return value.map((x) => callback(x, innerType)).filter((x) => !type.ignoreNull || !isEmpty(x));
			} else {
				if (type.ignoreNull && isEmpty(value)) return null;
				return mapValues(value, (x, k) => callback(x, Type2.getInner(type, k)));
			}
		}
		return value;
	}
	Type2.transform = transform;
	__name$2(transform, "transform");
})(Type || (Type = {}));
var Relation;
((Relation4) => {
	Relation4.Type = [
		"oneToOne",
		"oneToMany",
		"manyToOne",
		"manyToMany"
	];
	function buildAssociationTable(...tables) {
		return "_" + tables.sort().join("_");
	}
	Relation4.buildAssociationTable = buildAssociationTable;
	__name$2(buildAssociationTable, "buildAssociationTable");
	function buildAssociationKey(key, table) {
		return `${table}.${key}`;
	}
	Relation4.buildAssociationKey = buildAssociationKey;
	__name$2(buildAssociationKey, "buildAssociationKey");
	function buildSharedKey(field, reference) {
		return [field, reference].sort().join("_");
	}
	Relation4.buildSharedKey = buildSharedKey;
	__name$2(buildSharedKey, "buildSharedKey");
	function parse(def, key, model, relModel, subprimary) {
		const shared = !def.shared ? {} : typeof def.shared === "string" ? { [def.shared]: def.shared } : Array.isArray(def.shared) ? Object.fromEntries(def.shared.map((x) => [x, x])) : def.shared;
		const fields = def.fields ?? (subprimary || def.type === "manyToOne" || def.type === "oneToOne" && (model.name === relModel.name || !makeArray(relModel.primary).every((key2) => !relModel.fields[key2]?.nullable)) ? makeArray(relModel.primary).map((x) => `${key}.${x}`) : model.primary);
		const relation = {
			type: def.type,
			table: def.table ?? relModel.name,
			fields: makeArray(fields),
			shared,
			references: makeArray(def.references ?? relModel.primary),
			required: def.type !== "manyToOne" && model.name !== relModel.name && makeArray(fields).every((key2) => !model.fields[key2]?.nullable || makeArray(model.primary).includes(key2))
		};
		Object.entries(shared).forEach(([k, v]) => {
			relation.fields = relation.fields.filter((x) => x !== k);
			relation.references = relation.references.filter((x) => x !== v);
		});
		const inverse = {
			type: relation.type === "oneToMany" ? "manyToOne" : relation.type === "manyToOne" ? "oneToMany" : relation.type,
			table: model.name,
			fields: relation.references,
			references: relation.fields,
			shared: Object.fromEntries(Object.entries(shared).map(([k, v]) => [v, k])),
			required: relation.type !== "oneToMany" && relation.references.every((key2) => !relModel.fields[key2]?.nullable || makeArray(relModel.primary).includes(key2))
		};
		if (inverse.required) relation.required = false;
		return [relation, inverse];
	}
	Relation4.parse = parse;
	__name$2(parse, "parse");
})(Relation || (Relation = {}));
var Field;
((Field2) => {
	Field2.number = [
		"integer",
		"unsigned",
		"float",
		"double",
		"decimal"
	];
	Field2.string = [
		"char",
		"string",
		"text"
	];
	Field2.boolean = ["boolean"];
	Field2.date = [
		"timestamp",
		"date",
		"time"
	];
	Field2.object = ["list", "json"];
	const regexp = /^(\w+)(?:\((.+)\))?$/;
	function parse(source) {
		if (typeof source === "function") throw new TypeError("view field is not supported");
		if (typeof source !== "string") return {
			initial: null,
			deftype: source.type,
			...source,
			type: Type.fromField(source.type)
		};
		const capture = regexp.exec(source);
		if (!capture) throw new TypeError("invalid field definition");
		const type = capture[1];
		const args = (capture[2] || "").split(",");
		const field = {
			deftype: type,
			type: Type.fromField(type)
		};
		if (field.initial === void 0) field.initial = getInitial(type);
		if (type === "decimal") {
			field.precision = +args[0];
			field.scale = +args[1];
		} else if (args[0]) field.length = +args[0];
		return field;
	}
	Field2.parse = parse;
	__name$2(parse, "parse");
	function getInitial(type, initial) {
		if (initial === void 0) {
			if (Field2.number.includes(type)) return 0;
			if (Field2.string.includes(type)) return "";
			if (type === "list") return [];
			if (type === "json") return {};
		}
		return initial;
	}
	Field2.getInitial = getInitial;
	__name$2(getInitial, "getInitial");
	function available(field) {
		return !!field && !field.deprecated && !field.relation && field.deftype !== "expr";
	}
	Field2.available = available;
	__name$2(available, "available");
})(Field || (Field = {}));
var Model = class {
	constructor(name) {
		this.name = name;
		this.autoInc = false;
		this.primary = "id";
		this.unique = [];
		this.indexes = [];
		this.foreign = {};
	}
	name;
	static {
		__name$2(this, "Model");
	}
	fields = {};
	migrations = /* @__PURE__ */ new Map();
	extend(fields = {}, config = {}) {
		const { primary, autoInc, unique = [], indexes = [], foreign, callback } = config;
		this.primary = primary || this.primary;
		this.autoInc = autoInc || this.autoInc;
		unique.forEach((key) => this.unique.includes(key) || this.unique.push(key));
		indexes.map((x) => this.parseIndex(x)).forEach((index) => this.indexes.some((ind) => deepEqual(ind, index)) || this.indexes.push(index));
		Object.assign(this.foreign, foreign);
		if (callback) this.migrations.set(callback, Object.keys(fields));
		for (const key in fields) {
			this.fields[key] = Field.parse(fields[key]);
			this.fields[key].deprecated = !!callback;
		}
		if (typeof this.primary === "string" && this.fields[this.primary]?.deftype === "primary") this.autoInc = true;
		this.checkIndex(this.primary);
		this.unique.forEach((index) => this.checkIndex(index));
		this.indexes.forEach((index) => this.checkIndex(index));
		defineProperty(this, "type", Type.Object(mapValues(this.fields, (field) => Type.fromField(field))));
	}
	parseIndex(index) {
		if (typeof index === "string" || Array.isArray(index)) return {
			name: `index:${this.name}:` + makeArray(index).join("+"),
			unique: false,
			keys: Object.fromEntries(makeArray(index).map((key) => [key, "asc"]))
		};
		else return {
			name: index.name ?? `index:${this.name}:` + Object.keys(index.keys).join("+"),
			unique: index.unique ?? false,
			keys: index.keys
		};
	}
	checkIndex(index) {
		for (const key of typeof index === "string" || Array.isArray(index) ? makeArray(index) : Object.keys(index.keys)) if (!this.fields[key]) throw new TypeError(`missing field definition for index key "${key}"`);
	}
	resolveValue(field, value) {
		if (isNullable(value)) return value;
		if (typeof field === "string") field = this.fields[field];
		if (field) field = Type.fromField(field);
		if (field?.type === "time") {
			const date = /* @__PURE__ */ new Date(0);
			date.setHours(value.getHours(), value.getMinutes(), value.getSeconds(), value.getMilliseconds());
			return date;
		} else if (field?.type === "date") {
			const date = new Date(value);
			date.setHours(0, 0, 0, 0);
			return date;
		}
		return value;
	}
	resolveModel(obj, model) {
		if (!model) model = this.getType();
		if (isNullable(obj) || !model.inner) return obj;
		if (Type.isArray(model) && Array.isArray(obj)) return obj.map((x) => this.resolveModel(x, Type.getInner(model)));
		const result = {};
		for (const key in obj) {
			const type = Type.getInner(model, key);
			if (!type || isNullable(obj[key])) result[key] = obj[key];
			else if (type.type !== "json") result[key] = this.resolveValue(type, obj[key]);
			else if (isEvalExpr(obj[key])) result[key] = obj[key];
			else if (type.inner && Type.isArray(type) && Array.isArray(obj[key])) result[key] = obj[key].map((x) => this.resolveModel(x, Type.getInner(type)));
			else if (type.inner) result[key] = this.resolveModel(obj[key], type);
			else result[key] = obj[key];
		}
		return result;
	}
	format(source, strict = true, prefix = "", result = {}) {
		const fields = Object.keys(this.fields).filter((key) => !this.fields[key].relation);
		Object.entries(source).map(([key, value]) => {
			key = prefix + key;
			if (value === void 0) return;
			if (fields.includes(key)) {
				result[key] = value;
				return;
			}
			if (fields.find((field2) => key.startsWith(field2 + "."))) result[key] = value;
			else if (isFlat(value)) {
				if (strict && (typeof value !== "object" || Object.keys(value).length)) throw new TypeError(`unknown field "${key}" in model ${this.name}`);
			} else this.format(value, strict, key + ".", result);
		});
		return strict && prefix === "" ? this.resolveModel(result) : result;
	}
	parse(source, strict = true, prefix = "", result = {}) {
		const fields = Object.keys(this.fields).filter((key) => !this.fields[key].relation);
		if (strict && prefix === "") Object.assign(result, unravel(Object.fromEntries(fields.filter((key) => key.includes(".")).map((key) => [key.slice(0, key.lastIndexOf(".")), {}]))));
		for (const key in source) {
			let node = result;
			const segments = key.split(".").reverse();
			for (let index = segments.length - 1; index > 0; index--) {
				const segment = segments[index];
				node = node[segment] ??= {};
			}
			if (key in source) {
				const fullKey = prefix + key, value = source[key];
				if (fields.find((field2) => fullKey === field2 || fullKey.startsWith(field2 + "."))) node[segments[0]] = value;
				else if (isFlat(value)) {
					if (strict) throw new TypeError(`unknown field "${fullKey}" in model ${this.name}`);
					else node[segments[0]] = value;
				} else this.parse(value, strict, fullKey + ".", node[segments[0]] ??= {});
			}
		}
		return strict && prefix === "" ? this.resolveModel(result) : result;
	}
	create(data) {
		const result = {};
		const keys = makeArray(this.primary);
		for (const key in this.fields) {
			if (!Field.available(this.fields[key])) continue;
			const { initial } = this.fields[key];
			if (!keys.includes(key) && !isNullable(initial)) result[key] = clone(initial);
		}
		return this.parse({
			...result,
			...data
		});
	}
	availableFields() {
		return filterKeys(this.fields, (_, field) => Field.available(field));
	}
	getType(key) {
		if (!this.type) defineProperty(this, "type", Type.Object(mapValues(this.fields, (field) => Type.fromField(field))));
		return key ? Type.getInner(this.type, key) : this.type;
	}
};
function isEvalExpr(value) {
	return value && Object.keys(value).some((key) => key.startsWith("$"));
}
__name$2(isEvalExpr, "isEvalExpr");
var isUpdateExpr = isEvalExpr;
function isAggrExpr(expr) {
	return expr["$"] || expr["$select"];
}
__name$2(isAggrExpr, "isAggrExpr");
function hasSubquery(value) {
	if (!isEvalExpr(value)) return false;
	return Object.entries(value).filter(([k]) => k.startsWith("$")).some(([k, v]) => {
		if (isNullable(v) || isComparable(v)) return false;
		if (k === "$exec") return true;
		if (isEvalExpr(v)) return hasSubquery(v);
		if (Array.isArray(v)) return v.some((x) => hasSubquery(x));
		if (typeof v === "object") return Object.values(v).some((x) => hasSubquery(x));
		return false;
	});
}
__name$2(hasSubquery, "hasSubquery");
var kExpr = /* @__PURE__ */ Symbol("expr");
var Eval3 = /* @__PURE__ */ __name$2(((key, value, type) => defineProperty(defineProperty({ ["$" + key]: value }, kExpr, true), Type.kType, type)), "Eval");
var operators = /* @__PURE__ */ Object.create(null);
operators["$"] = getRecursive;
function unary(key, callback, type) {
	operators[`$${key}`] = callback;
	return ((value) => Eval3(key, value, typeof type === "function" ? type(value) : type));
}
__name$2(unary, "unary");
function multary(key, callback, type) {
	operators[`$${key}`] = callback;
	return (...args) => Eval3(key, args, typeof type === "function" ? type(...args) : type);
}
__name$2(multary, "multary");
function comparator(key, callback) {
	operators[`$${key}`] = (args, data) => {
		const left = executeEval(data, args[0]);
		const right = executeEval(data, args[1]);
		if (isNullable(left) || isNullable(right)) return true;
		return callback(left.valueOf(), right.valueOf());
	};
	return (...args) => Eval3(key, args, Type.Boolean);
}
__name$2(comparator, "comparator");
Eval3.switch = (branches, vDefault) => Eval3("switch", {
	branches,
	default: vDefault
}, Type.fromTerm(branches[0]));
operators.$switch = (args, data) => {
	for (const branch of args.branches) if (executeEval(data, branch.case)) return executeEval(data, branch.then);
	return executeEval(data, args.default);
};
Eval3.ignoreNull = (expr) => (expr["$ignoreNull"] = true, expr[Type.kType].ignoreNull = true, expr);
Eval3.select = multary("select", (args, table) => args.map((arg) => executeEval(table, arg)), Type.Array());
Eval3.query = (row, query, expr = true) => ({
	$expr: expr,
	...query
});
Eval3.exec = unary("exec", (expr, data) => expr.driver.executeSelection(expr, data), (expr) => Type.fromTerm(expr.args[0]));
Eval3.if = multary("if", ([cond, vThen, vElse], data) => executeEval(data, cond) ? executeEval(data, vThen) : executeEval(data, vElse), (cond, vThen, vElse) => Type.fromTerm(vThen));
Eval3.ifNull = multary("ifNull", ([value, fallback], data) => executeEval(data, value) ?? executeEval(data, fallback), (value) => Type.fromTerm(value));
Eval3.add = multary("add", (args, data) => args.reduce((prev, curr) => prev + executeEval(data, curr), 0), Type.Number);
Eval3.mul = Eval3.multiply = multary("multiply", (args, data) => args.reduce((prev, curr) => prev * executeEval(data, curr), 1), Type.Number);
Eval3.sub = Eval3.subtract = multary("subtract", ([left, right], data) => executeEval(data, left) - executeEval(data, right), Type.Number);
Eval3.div = Eval3.divide = multary("divide", ([left, right], data) => executeEval(data, left) / executeEval(data, right), Type.Number);
Eval3.mod = Eval3.modulo = multary("modulo", ([left, right], data) => executeEval(data, left) % executeEval(data, right), Type.Number);
Eval3.abs = unary("abs", (arg, data) => Math.abs(executeEval(data, arg)), Type.Number);
Eval3.floor = unary("floor", (arg, data) => Math.floor(executeEval(data, arg)), Type.Number);
Eval3.ceil = unary("ceil", (arg, data) => Math.ceil(executeEval(data, arg)), Type.Number);
Eval3.round = unary("round", (arg, data) => Math.round(executeEval(data, arg)), Type.Number);
Eval3.exp = unary("exp", (arg, data) => Math.exp(executeEval(data, arg)), Type.Number);
Eval3.log = multary("log", ([left, right], data) => Math.log(executeEval(data, left)) / Math.log(executeEval(data, right ?? Math.E)), Type.Number);
Eval3.pow = Eval3.power = multary("power", ([left, right], data) => Math.pow(executeEval(data, left), executeEval(data, right)), Type.Number);
Eval3.random = () => Eval3("random", {}, Type.Number);
operators.$random = () => Math.random();
Eval3.eq = comparator("eq", (left, right) => left === right);
Eval3.ne = comparator("ne", (left, right) => left !== right);
Eval3.gt = comparator("gt", (left, right) => left > right);
Eval3.ge = Eval3.gte = comparator("gte", (left, right) => left >= right);
Eval3.lt = comparator("lt", (left, right) => left < right);
Eval3.le = Eval3.lte = comparator("lte", (left, right) => left <= right);
Eval3.in = (value, array) => Eval3("in", [Array.isArray(value) ? Eval3.select(...value) : value, array], Type.Boolean);
operators.$in = ([value, array], data) => {
	const val = executeEval(data, value), arr = executeEval(data, array);
	if (typeof val === "object") return arr.includes(val) || arr.map(JSON.stringify).includes(JSON.stringify(val));
	return arr.includes(val);
};
Eval3.nin = (value, array) => Eval3("nin", [Array.isArray(value) ? Eval3.select(...value) : value, array], Type.Boolean);
operators.$nin = ([value, array], data) => {
	const val = executeEval(data, value), arr = executeEval(data, array);
	if (typeof val === "object") return !arr.includes(val) && !arr.map(JSON.stringify).includes(JSON.stringify(val));
	return !arr.includes(val);
};
Eval3.concat = multary("concat", (args, data) => args.map((arg) => executeEval(data, arg)).join(""), Type.String);
Eval3.regex = multary("regex", ([value, regex, flags], data) => makeRegExp(executeEval(data, regex), flags).test(executeEval(data, value)), Type.Boolean);
Eval3.startsWith = comparator("startsWith", (str, prefix) => str.startsWith(prefix));
Eval3.and = multary("and", (args, data) => {
	const type = Type.fromTerms(args, Type.Boolean);
	if (Field.boolean.includes(type.type)) return args.every((arg) => executeEval(data, arg));
	else if (Field.number.includes(type.type)) return args.map((arg) => executeEval(data, arg)).reduce((prev, curr) => prev & curr);
	else if (type.type === "bigint") return args.map((arg) => BigInt(executeEval(data, arg) ?? 0)).reduce((prev, curr) => prev & curr);
}, (...args) => Type.fromTerms(args, Type.Boolean));
Eval3.or = multary("or", (args, data) => {
	const type = Type.fromTerms(args, Type.Boolean);
	if (Field.boolean.includes(type.type)) return args.some((arg) => executeEval(data, arg));
	else if (Field.number.includes(type.type)) return args.map((arg) => executeEval(data, arg)).reduce((prev, curr) => prev | curr);
	else if (type.type === "bigint") return args.map((arg) => BigInt(executeEval(data, arg) ?? 0)).reduce((prev, curr) => prev | curr);
}, (...args) => Type.fromTerms(args, Type.Boolean));
Eval3.not = unary("not", (value, data) => {
	const type = Type.fromTerms([value], Type.Boolean);
	if (Field.boolean.includes(type.type)) return !executeEval(data, value);
	else if (Field.number.includes(type.type)) return ~executeEval(data, value);
	else if (type.type === "bigint") return ~BigInt(executeEval(data, value) ?? 0);
}, (value) => Type.fromTerms([value], Type.Boolean));
Eval3.xor = multary("xor", (args, data) => {
	const type = Type.fromTerms(args, Type.Boolean);
	if (Field.boolean.includes(type.type)) return args.map((arg) => executeEval(data, arg)).reduce((prev, curr) => prev !== curr);
	else if (Field.number.includes(type.type)) return args.map((arg) => executeEval(data, arg)).reduce((prev, curr) => prev ^ curr);
	else if (type.type === "bigint") return args.map((arg) => BigInt(executeEval(data, arg) ?? 0)).reduce((prev, curr) => prev ^ curr);
}, (...args) => Type.fromTerms(args, Type.Boolean));
Eval3.literal = multary("literal", ([value, type]) => value, (value, type) => type ? Type.fromField(type) : Type.fromTerm(value));
Eval3.number = unary("number", (arg, data) => {
	const value = executeEval(data, arg);
	return value instanceof Date ? Math.floor(value.valueOf() / 1e3) : Number(value);
}, Type.Number);
var unwrapAggr = /* @__PURE__ */ __name$2((expr, def) => {
	let type = Type.fromTerm(expr);
	type = Type.getInner(type) ?? type;
	return def && type.type === "expr" ? def : type;
}, "unwrapAggr");
Eval3.first = unary("first", (expr, table) => Array.isArray(table) ? table.map((data) => executeAggr(expr, data))[0] : Array.from(executeEval(table, expr))[0], (expr) => unwrapAggr(expr));
Eval3.sum = unary("sum", (expr, table) => Array.isArray(table) ? table.reduce((prev, curr) => prev + executeAggr(expr, curr), 0) : Array.from(executeEval(table, expr)).reduce((prev, curr) => prev + curr, 0), Type.Number);
Eval3.avg = unary("avg", (expr, table) => {
	if (Array.isArray(table)) return table.reduce((prev, curr) => prev + executeAggr(expr, curr), 0) / table.length;
	else {
		const array = Array.from(executeEval(table, expr));
		return array.reduce((prev, curr) => prev + curr, 0) / array.length;
	}
}, Type.Number);
Eval3.max = unary("max", (expr, table) => Array.isArray(table) ? table.map((data) => executeAggr(expr, data)).reduce((x, y) => x > y ? x : y, -Infinity) : Array.from(executeEval(table, expr)).reduce((x, y) => x > y ? x : y, -Infinity), (expr) => unwrapAggr(expr, Type.Number));
Eval3.min = unary("min", (expr, table) => Array.isArray(table) ? table.map((data) => executeAggr(expr, data)).reduce((x, y) => x < y ? x : y, Infinity) : Array.from(executeEval(table, expr)).reduce((x, y) => x < y ? x : y, Infinity), (expr) => unwrapAggr(expr, Type.Number));
Eval3.count = unary("count", (expr, table) => new Set(table.map((data) => executeAggr(expr, data))).size, Type.Number);
defineProperty(Eval3, "length", unary("length", (expr, table) => Array.isArray(table) ? table.map((data) => executeAggr(expr, data)).length : Array.from(executeEval(table, expr)).length, Type.Number));
operators.$object = (field, table) => mapValues(field, (value) => executeAggr(value, table));
Eval3.object = (fields) => {
	if (fields.$model) {
		const modelFields = Object.entries(fields.$model.fields);
		const prefix = fields.$prefix;
		fields = Object.fromEntries(modelFields.filter(([, field]) => Field.available(field)).filter(([path]) => path.startsWith(prefix)).map(([k]) => [k.slice(prefix.length), fields[k.slice(prefix.length)]]));
		return Object.assign(Eval3("object", fields, Type.Object(mapValues(fields, (value) => Type.fromTerm(value)))), fields);
	}
	fields = filterKeys(fields, (key) => key !== "$object");
	return Object.assign(Eval3("object", fields, Type.Object(mapValues(fields, (value) => Type.fromTerm(value)))), fields);
};
Eval3.array = unary("array", (expr, table) => Array.isArray(table) ? table.map((data) => executeAggr(expr, data)).filter((x) => !expr[Type.kType]?.ignoreNull || !isEmpty(x)) : Array.from(executeEval(table, expr)).filter((x) => !expr[Type.kType]?.ignoreNull || !isEmpty(x)), (expr) => Type.Array(Type.fromTerm(expr)));
Eval3.get = multary("get", ([x, key], data) => executeEval(data, x)?.[executeEval(data, key)], (x, key) => Type.getInner(Type.fromTerm(x), key) ?? Type.Any);
function getRecursive(args, data) {
	if (typeof args === "string") return getRecursive(["_", args], data);
	const [ref, path] = args;
	let value = data[ref];
	if (!value) return value;
	if (path in value) return value[path];
	const prefix = Object.keys(value).find((s) => path.startsWith(s + ".")) || path.split(".", 1)[0];
	const rest = path.slice(prefix.length + 1).split(".").filter(Boolean);
	rest.unshift(prefix);
	for (const key of rest) {
		value = value[key];
		if (!value) return value;
	}
	return value;
}
__name$2(getRecursive, "getRecursive");
function executeEvalExpr(expr, data) {
	for (const key in expr) if (key in operators) return operators[key](expr[key], data);
	return expr;
}
__name$2(executeEvalExpr, "executeEvalExpr");
function executeAggr(expr, data) {
	if (typeof expr === "string") return getRecursive(expr, data);
	return executeEvalExpr(expr, data);
}
__name$2(executeAggr, "executeAggr");
function executeEval(data, expr) {
	if (isComparable(expr) || isNullable(expr)) return expr;
	if (Array.isArray(expr)) return expr.map((item) => executeEval(data, item));
	return executeEvalExpr(expr, data);
}
__name$2(executeEval, "executeEval");
function executeUpdate(data, update, ref) {
	for (const key in update) {
		let root = data;
		const path = key.split(".");
		const last = path.pop();
		for (const key2 of path) root = root[key2] ||= {};
		root[last] = executeEval({
			[ref]: data,
			_: data
		}, update[key]);
	}
	return data;
}
__name$2(executeUpdate, "executeUpdate");
function isComparable(value) {
	return typeof value === "string" || typeof value === "number" || typeof value === "boolean" || typeof value === "bigint" || value instanceof Date;
}
__name$2(isComparable, "isComparable");
function isFlat(value) {
	return !value || typeof value !== "object" || isEvalExpr(value) || Object.keys(value).length === 0 || Array.isArray(value) || value instanceof Date || value instanceof RegExp || Binary.isSource(value);
}
__name$2(isFlat, "isFlat");
var letters = "abcdefghijklmnopqrstuvwxyz";
function randomId() {
	return Array(8).fill(0).map(() => letters[Math.floor(Math.random() * letters.length)]).join("");
}
__name$2(randomId, "randomId");
function makeRegExp(source, flags) {
	return source instanceof RegExp && !flags ? source : new RegExp(source.source ?? source, flags ?? source.flags);
}
__name$2(makeRegExp, "makeRegExp");
function unravel(source, init) {
	const result = {};
	for (const key in source) {
		let node = result;
		const segments = key.split(".").reverse();
		for (let index = segments.length - 1; index > 0; index--) {
			const segment = segments[index];
			node = node[segment] ??= {};
			if (init) node = init(node);
		}
		node[segments[0]] = source[key];
	}
	return result;
}
__name$2(unravel, "unravel");
function flatten(source, prefix = "", ignore = isFlat) {
	const result = {};
	for (const key in source) {
		const value = source[key];
		if (ignore(value)) result[`${prefix}${key}`] = value;
		else Object.assign(result, flatten(value, `${prefix}${key}.`, ignore));
	}
	return result;
}
__name$2(flatten, "flatten");
function getCell(row, path) {
	if (path in row) return row[path];
	if (path.includes(".")) {
		const index = path.indexOf(".");
		return getCell(row[path.slice(0, index)] ?? {}, path.slice(index + 1));
	} else return row[path];
}
__name$2(getCell, "getCell");
function isEmpty(value) {
	if (isNullable(value)) return true;
	if (typeof value !== "object") return false;
	for (const key in value) if (!isEmpty(value[key])) return false;
	return true;
}
__name$2(isEmpty, "isEmpty");
var uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuidToBuffer(value) {
	if (!uuidRegex.test(value)) throw new TypeError(`invalid uuid: ${value}`);
	const hex = value.replace(/-/g, "");
	const buffer = /* @__PURE__ */ new Uint8Array(16);
	for (let i = 0; i < 16; i++) buffer[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return buffer;
}
__name$2(uuidToBuffer, "uuidToBuffer");
function bufferToUuid(value) {
	let bytes;
	if (value instanceof Uint8Array) bytes = value;
	else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
	else bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
	if (bytes.byteLength !== 16) throw new TypeError(`invalid uuid buffer length: ${bytes.byteLength}`);
	const hex = [];
	for (let i = 0; i < 16; i++) hex.push(bytes[i].toString(16).padStart(2, "0"));
	return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}
__name$2(bufferToUuid, "bufferToUuid");
var createRow = /* @__PURE__ */ __name$2((ref, expr = {}, prefix = "", model, intermediate) => new Proxy(expr, { get(target, key) {
	if (key === "$prefix") return prefix;
	if (key === "$model") return model;
	if (typeof key === "symbol" || key in target || key.startsWith("$")) return Reflect.get(target, key);
	if (intermediate) {
		if (Type.isArray(expr?.[Type.kType]) && Number.isInteger(+key)) return createRow(ref, Eval3.get(expr, +key), "", model, Eval3.get(expr, +key));
		else return createRow(ref, Eval3.get(intermediate, `${prefix}${key}`), `${prefix}${key}.`, model, intermediate);
	}
	let type;
	const field = model?.fields[prefix + key];
	if (Type.isArray(expr?.[Type.kType]) && Number.isInteger(+key)) {
		type = Type.getInner(expr?.[Type.kType]) ?? Type.fromField("expr");
		return createRow(ref, Eval3.get(expr, +key), "", model, Eval3.get(expr, +key));
	} else if (Type.getInner(expr?.[Type.kType], key)) type = Type.getInner(expr?.[Type.kType], key);
	else if (field) type = Type.fromField(field);
	else if (Object.keys(model?.fields).some((k) => k.startsWith(`${prefix}${key}.`))) type = Type.Object(Object.fromEntries(Object.entries(model?.fields).filter(([k]) => k.startsWith(`${prefix}${key}`)).map(([k, field2]) => [k.slice(prefix.length + key.length + 1), Type.fromField(field2)])));
	else type = model?.getType(`${prefix}${key}`) ?? Type.fromField("expr");
	const row = createRow(ref, Eval3("", [ref, `${prefix}${key}`], type), `${prefix}${key}.`, model);
	if (!field && Object.keys(model?.fields).some((k) => k.startsWith(`${prefix}${key}.`))) return createRow(ref, Eval3.object(row), `${prefix}${key}.`, model);
	else return row;
} }), "createRow");
var Executable = class {
	static {
		__name$2(this, "Executable");
	}
	row;
	model;
	driver;
	constructor(driver, payload) {
		Object.assign(this, payload);
		defineProperty(this, "driver", driver);
		defineProperty(this, "model", driver.model(this.table));
		defineProperty(this, "row", createRow(this.ref, Eval3.object(createRow(this.ref, {}, "", this.model)), "", this.model));
	}
	isCallaback(query) {
		if (typeof query !== "function") return false;
		const fields = query(this.row);
		return isEvalExpr(omit(fields, ["$object"]));
	}
	resolveQuery(query = {}) {
		if (typeof query === "function") {
			const expr = query(this.row);
			return expr["$expr"] ? expr : isEvalExpr(expr) ? { $expr: expr } : expr;
		}
		if (Array.isArray(query) || query instanceof RegExp || [
			"string",
			"number",
			"bigint"
		].includes(typeof query)) {
			const { primary } = this.model;
			if (Array.isArray(primary)) throw new TypeError("invalid shorthand for composite primary key");
			return { [primary]: query };
		}
		return query;
	}
	resolveField(field) {
		if (typeof field === "string") return this.row[field];
		else if (typeof field === "function") return field(this.row);
		else if (isEvalExpr(field)) return field;
		else throw new TypeError("invalid field definition");
	}
	resolveFields(fields) {
		if (typeof fields === "function") fields = fields(this.row);
		if (typeof fields === "string") fields = [fields];
		if (Array.isArray(fields)) {
			const modelFields = Object.keys(this.model.fields);
			const entries = fields.flatMap((key) => {
				if (this.model.fields[key]) return [[key, this.row[key]]];
				else if (modelFields.some((path) => path.startsWith(key + "."))) return modelFields.filter((path) => path.startsWith(key + ".")).map((path) => [path, this.row[path]]);
				return [[key, key.split(".").reduce((row, k) => row[k], this.row)]];
			});
			return Object.fromEntries(entries);
		} else {
			const entries = Object.entries(fields).flatMap(([key, field]) => {
				if (key.startsWith("$")) return [];
				const expr = this.resolveField(field);
				if (expr["$object"] && !Type.fromTerm(expr).ignoreNull) return Object.entries(expr["$object"]).map(([key2, expr2]) => [`${key}.${key2}`, expr2]);
				return [[key, expr]];
			});
			return Object.fromEntries(entries);
		}
	}
	async execute() {
		await this.driver.database.prepared();
		await this.driver._ensureSession();
		return this.driver[this.type](this, ...this.args);
	}
};
var Selection = class _Selection extends Executable {
	static {
		__name$2(this, "Selection");
	}
	tables = {};
	constructor(driver, table, query) {
		super(driver, {
			type: "get",
			ref: randomId(),
			table,
			query: null,
			args: [{
				sort: [],
				limit: Infinity,
				offset: 0,
				group: void 0,
				having: Eval3.and(),
				optional: {}
			}]
		});
		this.tables[this.ref] = this.model;
		this.query = this.resolveQuery(query);
		if (typeof table !== "string") Object.assign(this.tables, table.tables);
	}
	where(query) {
		this.query.$and ||= [];
		this.query.$and.push(this.resolveQuery(query));
		return this;
	}
	limit(...args) {
		if (args.length > 1) this.offset(args.shift());
		this.args[0].limit = args[0];
		return this;
	}
	offset(offset) {
		this.args[0].offset = offset;
		return this;
	}
	orderBy(field, direction = "asc") {
		this.args[0].sort.push([this.resolveField(field), direction]);
		return this;
	}
	groupBy(fields, ...args) {
		this.args[0].fields = this.resolveFields(fields);
		this.args[0].group = Object.keys(this.args[0].fields);
		const extra = this.isCallaback(args[0]) ? void 0 : args.shift();
		Object.assign(this.args[0].fields, this.resolveFields(extra || {}));
		if (args[0]) this.having(args[0]);
		return new _Selection(this.driver, this);
	}
	having(query) {
		this.args[0].having["$and"].push(this.resolveField(query));
		return this;
	}
	project(fields) {
		this.args[0].fields = this.resolveFields(fields);
		return new _Selection(this.driver, this);
	}
	join(name, selection, callback = () => Eval3.and(), optional = false) {
		const fields = Object.fromEntries(Object.entries(this.model.fields).filter(([key, field]) => Field.available(field) && !key.startsWith(name + ".")).map(([key]) => [key, (row) => getCell(row[this.ref], key)]));
		const joinFields = Object.fromEntries(Object.entries(selection.model.fields).filter(([key, field]) => Field.available(field) || Field.available(this.model.fields[`${name}.${key}`])).map(([key]) => [key, (row) => Field.available(this.model.fields[`${name}.${key}`]) ? getCell(row[this.ref], `${name}.${key}`) : getCell(row[name], key)]));
		if (optional) return this.driver.ctx.model.join({
			[this.ref]: this,
			[name]: selection
		}, (t) => callback(t[this.ref], t[name]), {
			[this.ref]: false,
			[name]: true
		}).project({
			...fields,
			[name]: (row) => Eval3.ignoreNull(Eval3.object(mapValues(joinFields, (x) => x(row))))
		});
		else return this.driver.ctx.model.join({
			[this.ref]: this,
			[name]: selection
		}, (t) => callback(t[this.ref], t[name])).project({
			...fields,
			[name]: (row) => Eval3.ignoreNull(Eval3.object(mapValues(joinFields, (x) => x(row))))
		});
	}
	_action(type, ...args) {
		return new Executable(this.driver, {
			...this,
			type,
			args
		});
	}
	evaluate(callback) {
		const selection = new _Selection(this.driver, this);
		if (!callback) callback = /* @__PURE__ */ __name$2((row) => Eval3.array(Eval3.object(row)), "callback");
		const expr = Array.isArray(callback) ? Eval3.select(...callback.map((x) => this.resolveField(x))) : this.resolveField(callback);
		if (isAggrExpr(expr)) defineProperty(expr, Type.kType, Type.Array(Type.fromTerm(expr)));
		return Eval3.exec(selection._action("eval", expr));
	}
	async execute(cursor) {
		if (typeof cursor === "function") return new _Selection(this.driver, this)._action("eval", this.resolveField(cursor)).execute();
		if (Array.isArray(cursor)) cursor = { fields: cursor };
		else if (!cursor) cursor = {};
		if (cursor.fields) this.project(cursor.fields);
		if (cursor.limit !== void 0) this.limit(cursor.limit);
		if (cursor.offset !== void 0) this.offset(cursor.offset);
		if (cursor.sort) for (const field in cursor.sort) this.orderBy(field, cursor.sort[field]);
		const rows = await super.execute();
		if (!cursor.fields) return rows;
		return rows.map((row) => {
			return filterKeys(row, (key) => {
				return cursor.fields.some((k) => k === key || k.startsWith(`${key}.`));
			});
		});
	}
};
((Selection2) => {
	function is(sel) {
		return sel && !!sel.tables;
	}
	Selection2.is = is;
	__name$2(is, "is");
})(Selection || (Selection = {}));
function executeSort(data, modifier, name) {
	const { limit, offset, sort } = modifier;
	data.sort((a, b) => {
		for (const [field, direction] of sort) {
			const sign = direction === "asc" ? 1 : -1;
			const x = executeEval({
				[name]: a,
				_: a
			}, field);
			const y = executeEval({
				[name]: b,
				_: b
			}, field);
			if (x < y) return -sign;
			if (x > y) return sign;
		}
		return 0;
	});
	return data.slice(offset, offset + limit);
}
__name$2(executeSort, "executeSort");
function mergeQuery(base, query) {
	if (typeof query === "function") return (row) => {
		const q = query(row);
		return {
			$expr: true,
			...base,
			...q.$expr ? q : { $expr: q }
		};
	};
	else return (_) => ({
		$expr: true,
		...base,
		...query
	});
}
__name$2(mergeQuery, "mergeQuery");
var Database = class _Database extends Service {
	static {
		__name$2(this, "Database");
	}
	static transact = /* @__PURE__ */ Symbol.for("minato.transact");
	static migrate = /* @__PURE__ */ Symbol.for("minato.migrate");
	tables = /* @__PURE__ */ Object.create(null);
	drivers = [];
	types = /* @__PURE__ */ Object.create(null);
	_driver;
	stashed = /* @__PURE__ */ new Set();
	prepareTasks = /* @__PURE__ */ Object.create(null);
	migrateTasks = /* @__PURE__ */ Object.create(null);
	constructor(ctx) {
		super(ctx, "model");
	}
	refresh() {
		for (const name in this.tables) this.prepareTasks[name] = this.prepare(name);
	}
	async prepared() {
		if (this[_Database.migrate]) return;
		await Promise.all(Object.values(this.prepareTasks));
	}
	getDriver(table) {
		if (Selection.is(table)) return table.driver;
		const model = this.tables[table];
		if (!model) throw new Error(`cannot resolve table "${table}"`);
		return model.ctx?.get("database")?._driver;
	}
	async prepare(name) {
		this.stashed.add(name);
		const previous = this.prepareTasks[name];
		await previous?.catch(() => {});
		await Promise.resolve();
		if (!this.stashed.delete(name)) return previous;
		const driver = this.getDriver(name);
		if (!driver) return;
		const dependencies = this.getPrepareDependencies(name);
		await Promise.all(dependencies.map((table) => this.prepareTasks[table]));
		driver.tables.add(name);
		const { fields } = driver.model(name);
		Object.values(fields).forEach((field) => field?.transformers?.forEach((x) => driver.define(x)));
		await driver.prepare(name);
		await driver.prepareIndexes(name);
	}
	getPrepareDependencies(name) {
		const visited = /* @__PURE__ */ new Set();
		const path = [];
		const dependencies = /* @__PURE__ */ __name$2((name2) => deduplicate(Object.values(this.tables[name2]?.foreign ?? {}).map((foreign) => foreign[0]).filter((table) => table !== name2 && this.prepareTasks[table])), "dependencies");
		const visit = /* @__PURE__ */ __name$2((name2) => {
			const index = path.indexOf(name2);
			if (index >= 0) throw new Error(`circular foreign key dependency: ${[...path.slice(index), name2].join(" -> ")}`);
			if (visited.has(name2)) return;
			path.push(name2);
			dependencies(name2).forEach(visit);
			path.pop();
			visited.add(name2);
		}, "visit");
		visit(name);
		return dependencies(name);
	}
	extend(name, fields, config = {}) {
		let model = this.tables[name];
		if (!model) model = this.tables[name] = new Model(name);
		Object.entries(fields).forEach(([key, field]) => {
			const transformer = [];
			this.parseField(field, transformer, void 0, (value) => field = fields[key] = value);
			if (typeof field === "object") field.transformers = transformer;
		});
		model.extend(fields, config);
		if (makeArray(model.primary).every((key) => key in fields)) defineProperty(model, "ctx", this.ctx);
		Object.entries(fields).forEach(([key, def]) => {
			if (!Relation.Type.includes(def.type)) return;
			const subprimary = !def.fields && makeArray(model.primary).includes(key);
			const [relation, inverse] = Relation.parse(def, key, model, this.tables[def.table ?? key], subprimary);
			const relModel = this.tables[relation.table];
			if (!relModel) throw new Error(`relation table ${relation.table} does not exist`);
			(model.fields[key] = Field.parse("expr")).relation = relation;
			if (def.target) (relModel.fields[def.target] ??= Field.parse("expr")).relation = inverse;
			if (relation.type === "oneToOne" || relation.type === "manyToOne") relation.fields.forEach((x, i) => {
				model.fields[x] ??= { ...relModel.fields[relation.references[i]] };
				if (!relation.required) {
					model.fields[x].nullable = true;
					model.fields[x].initial = null;
				}
			});
			else if (relation.type === "manyToMany") {
				const assocTable = Relation.buildAssociationTable(relation.table, name);
				if (this.tables[assocTable]) return;
				const shared = Object.entries(relation.shared).map(([x, y]) => [Relation.buildSharedKey(x, y), model.fields[x].deftype]);
				const fields2 = relation.fields.map((x) => [Relation.buildAssociationKey(x, name), model.fields[x].deftype]);
				const references = relation.references.map((x) => [Relation.buildAssociationKey(x, relation.table), relModel.fields[x]?.deftype]);
				this.extend(assocTable, {
					...Object.fromEntries([
						...shared,
						...fields2,
						...references
					]),
					[name]: {
						type: "manyToOne",
						table: name,
						fields: [...shared, ...fields2].map((x) => x[0]),
						references: [...Object.keys(relation.shared), ...relation.fields]
					},
					[relation.table]: {
						type: "manyToOne",
						table: relation.table,
						fields: [...shared, ...references].map((x) => x[0]),
						references: [...Object.values(relation.shared), ...relation.references]
					}
				}, { primary: [
					...shared,
					...fields2,
					...references
				].map((x) => x[0]) });
			}
		});
		if (Array.isArray(model.primary) || model.fields[model.primary].relation) model.primary = deduplicate(makeArray(model.primary).map((key) => model.fields[key].relation?.fields || key).flat());
		model.unique = model.unique.map((keys) => typeof keys === "string" ? model.fields[keys].relation?.fields || keys : keys.map((key) => model.fields[key].relation?.fields || key).flat());
		defineProperty(model, "type", Type.Object(mapValues(model.fields, (field) => Type.fromField(field))));
		this.prepareTasks[name] = this.prepare(name);
		this.ctx.emit("database/model", name);
	}
	_parseField(field, transformers = [], setInitial, setField) {
		if (field === "object") {
			setInitial?.({});
			setField?.({
				initial: {},
				deftype: "json",
				type: Type.Object()
			});
			return Type.Object();
		} else if (field === "array") {
			setInitial?.([]);
			setField?.({
				initial: [],
				deftype: "json",
				type: Type.Array()
			});
			return Type.Array();
		} else if (typeof field === "string" && this.types[field]) {
			transformers.push({
				types: [field],
				load: this.types[field].load,
				dump: this.types[field].dump
			}, ...this.types[field].transformers ?? []);
			setInitial?.(this.types[field].initial);
			setField?.({
				...this.types[field],
				type: field
			});
			return Type.fromField(field);
		} else if (typeof field === "string") {
			setInitial?.(Field.getInitial(field.split("(")[0]));
			setField?.(field);
			return Type.fromField(field.split("(")[0]);
		} else if (typeof field === "object" && field.type === "object") {
			const inner = field.inner ? unravel(field.inner, (value) => (value.type = "object", value.inner ??= {})) : /* @__PURE__ */ Object.create(null);
			const initial = /* @__PURE__ */ Object.create(null);
			const res = Type.Object(mapValues(inner, (x, k) => this.parseField(x, transformers, (value) => initial[k] = value)));
			setInitial?.(Field.getInitial("json", initial));
			setField?.({
				initial: Field.getInitial("json", initial),
				...field,
				deftype: "json",
				type: res
			});
			return res;
		} else if (typeof field === "object" && field.type === "array") {
			const res = field.inner ? Type.Array(this.parseField(field.inner, transformers)) : Type.Array();
			setInitial?.([]);
			setField?.({
				initial: [],
				...field,
				deftype: "json",
				type: res
			});
			return res;
		} else if (typeof field === "object" && this.types[field.type]) {
			transformers.push({
				types: [field.type],
				load: this.types[field.type].load,
				dump: this.types[field.type].dump
			}, ...this.types[field.type].transformers ?? []);
			setInitial?.(field.initial === void 0 ? this.types[field.type].initial : field.initial);
			setField?.({
				initial: this.types[field.type].initial,
				...field
			});
			return Type.fromField(field.type);
		} else {
			setInitial?.(Field.getInitial(field.type, field.initial));
			setField?.(field);
			return Type.fromField(field.type);
		}
	}
	parseField(field, transformers = [], setInitial, setField) {
		let midfield;
		let type = this._parseField(field, transformers, setInitial, (value) => (midfield = value, setField?.(value)));
		if (typeof field === "object" && field.load && field.dump) {
			if (type.inner) type = Type.fromField(this.define({
				...omit(midfield, ["load", "dump"]),
				type
			}));
			const name = this.define({
				...field,
				deftype: midfield.deftype,
				type: type.type
			});
			transformers.push({
				types: [name],
				load: field.load,
				dump: field.dump
			});
			setInitial?.(field.initial);
			setField?.({
				...field,
				deftype: midfield.deftype ?? this.types[type.type]?.deftype ?? type.type,
				initial: midfield.initial,
				type: name
			});
			return Type.fromField(name);
		}
		if (typeof midfield === "object") setField?.({
			...midfield,
			deftype: midfield.deftype ?? this.types[type.type]?.deftype ?? type?.type
		});
		return type;
	}
	define(name, field) {
		if (typeof name === "object") {
			field = name;
			name = void 0;
		}
		if (name && this.types[name]) throw new Error(`type "${name}" already defined`);
		if (!name) while (this.types[name = "_define_" + randomId()]);
		const transformers = [];
		const type = this._parseField(field, transformers, void 0, (value) => field = value);
		field.transformers = transformers;
		this.ctx.effect(() => {
			this.types[name] = { ...field };
			this.types[name].deftype ??= this.types[field.type]?.deftype ?? type.type;
			return () => delete this.types[name];
		});
		return name;
	}
	migrate(name, fields, callback) {
		this.extend(name, fields, { callback });
	}
	select(table, query, include) {
		let sel = new Selection(this.getDriver(table), table, query);
		if (typeof table !== "string") return sel;
		const whereOnly = include === null, isAssoc = !!include?.$assoc;
		const rawQuery = typeof query === "function" ? query : () => query;
		const modelFields = this.tables[table].fields;
		if (include) include = filterKeys(include, (key) => !!modelFields[key]?.relation);
		for (const key in {
			...sel.query,
			...sel.query.$not
		}) if (modelFields[key]?.relation) {
			if (sel.query[key] === null && !modelFields[key].relation.required) sel.query[key] = Object.fromEntries(modelFields[key].relation.references.map((k) => [k, null]));
			if (sel.query[key] && typeof sel.query[key] !== "function" && typeof sel.query[key] === "object" && Object.keys(sel.query[key]).every((x) => modelFields[key].relation.fields.includes(`${key}.${x}`))) {
				Object.entries(sel.query[key]).forEach(([k, v]) => sel.query[`${key}.${k}`] = v);
				delete sel.query[key];
			}
			if (sel.query.$not?.[key] === null && !modelFields[key].relation.required) sel.query.$not[key] = Object.fromEntries(modelFields[key].relation.references.map((k) => [k, null]));
			if (sel.query.$not?.[key] && typeof sel.query.$not[key] !== "function" && typeof sel.query.$not[key] === "object" && Object.keys(sel.query.$not[key]).every((x) => modelFields[key].relation.fields.includes(`${key}.${x}`))) {
				Object.entries(sel.query.$not[key]).forEach(([k, v]) => sel.query.$not[`${key}.${k}`] = v);
				delete sel.query.$not[key];
			}
			if (!include || !Object.getOwnPropertyNames(include).includes(key)) (include ??= {})[key] = true;
		}
		sel.query = omit(sel.query, Object.keys(include ?? {}));
		if (Object.keys(sel.query.$not ?? {}).length) {
			sel.query.$not = omit(sel.query.$not, Object.keys(include ?? {}));
			if (Object.keys(sel.query.$not).length === 0) Reflect.deleteProperty(sel.query, "$not");
		}
		if (include && typeof include === "object") {
			if (typeof table !== "string") throw new Error("cannot include relations on derived selection");
			const extraFields = [];
			const applyQuery = /* @__PURE__ */ __name$2((sel2, key) => {
				const query2 = rawQuery(sel2.row);
				const relQuery = query2[key] !== void 0 ? query2[key] : query2.$not?.[key] !== void 0 ? { $not: query2.$not?.[key] } : void 0;
				return relQuery === void 0 ? sel2 : sel2.where(this.transformRelationQuery(table, sel2.row, key, relQuery));
			}, "applyQuery");
			for (const key in include) {
				if (!include[key] || !modelFields[key]?.relation) continue;
				const relation = modelFields[key].relation;
				const relModel = this.tables[relation.table];
				if (relation.type === "oneToOne" || relation.type === "manyToOne") {
					sel = whereOnly ? sel : sel.join(key, this.select(relation.table, typeof include[key] === "object" ? filterKeys(include[key], (k) => !relModel.fields[k]?.relation) : {}, typeof include[key] === "object" ? filterKeys(include[key], (k) => !!relModel.fields[k]?.relation) : include[key]), (self, other) => Eval3.and(...relation.fields.map((k, i) => Eval3.eq(self[k], other[relation.references[i]]))), !isAssoc);
					sel = applyQuery(sel, key);
				} else if (relation.type === "oneToMany") {
					sel = whereOnly ? sel : sel.join(key, this.select(relation.table, typeof include[key] === "object" ? filterKeys(include[key], (k) => !relModel.fields[k]?.relation) : {}, typeof include[key] === "object" ? filterKeys(include[key], (k) => !!relModel.fields[k]?.relation) : include[key]), (self, other) => Eval3.and(...relation.fields.map((k, i) => Eval3.eq(self[k], other[relation.references[i]]))), true);
					sel = applyQuery(sel, key);
					sel = whereOnly ? sel : sel.groupBy([...Object.entries(modelFields).filter(([k, field]) => !extraFields.some((x) => k.startsWith(`${x}.`)) && Field.available(field)).map(([k]) => k), ...extraFields], { [key]: (row) => Eval3.ignoreNull(Eval3.array(row[key])) });
				} else if (relation.type === "manyToMany") {
					const assocTable = Relation.buildAssociationTable(relation.table, table);
					const references = relation.fields.map((x) => Relation.buildAssociationKey(x, table));
					const shared = Object.entries(relation.shared).map(([x, y]) => [Relation.buildSharedKey(x, y), {
						field: x,
						reference: y
					}]);
					sel = whereOnly ? sel : sel.join(key, this.select(assocTable, {}, {
						$assoc: true,
						[relation.table]: include[key]
					}), (self, other) => Eval3.and(...shared.map(([k, v]) => Eval3.eq(self[v.field], other[k])), ...relation.fields.map((k, i) => Eval3.eq(self[k], other[references[i]]))), true);
					sel = applyQuery(sel, key);
					sel = whereOnly ? sel : sel.groupBy([...Object.entries(modelFields).filter(([k, field]) => !extraFields.some((x) => k.startsWith(`${x}.`)) && Field.available(field)).map(([k]) => k), ...extraFields], { [key]: (row) => Eval3.ignoreNull(Eval3.array(row[key][relation.table])) });
				}
				extraFields.push(key);
			}
		}
		return sel;
	}
	join(tables, query = (...args) => Eval3.and(), optional) {
		const oldTables = tables;
		if (Array.isArray(oldTables)) tables = Object.fromEntries(oldTables.map((name) => [name, this.select(name)]));
		let sels = mapValues(tables, (t) => {
			return typeof t === "string" ? this.select(t) : t;
		});
		if (Object.keys(sels).length === 0) throw new Error("no tables to join");
		const drivers = new Set(Object.values(sels).map((sel2) => sel2.driver[_Database.transact] ?? sel2.driver));
		if (drivers.size !== 1) throw new Error("cannot join tables from different drivers");
		if (Object.keys(sels).length === 2 && (optional?.[0] || optional?.[Object.keys(sels)[0]])) {
			if (optional[1] || optional[Object.keys(sels)[1]]) throw new Error("full join is not supported");
			sels = Object.fromEntries(Object.entries(sels).reverse());
		}
		const sel = new Selection([...drivers][0], sels);
		if (Array.isArray(oldTables)) {
			sel.args[0].having = Eval3.and(query(...oldTables.map((name) => sel.row[name])));
			sel.args[0].optional = Object.fromEntries(oldTables.map((name, index) => [name, optional?.[index]]));
		} else {
			sel.args[0].having = Eval3.and(query(sel.row));
			sel.args[0].optional = optional;
		}
		return this.select(sel);
	}
	async get(table, query, cursor) {
		let fields = Array.isArray(cursor) ? cursor : cursor?.fields;
		fields = fields ? Object.fromEntries(fields.map((x) => [x, true])) : cursor?.include;
		return this.select(table, query, fields).execute(cursor);
	}
	async eval(table, expr, query) {
		return this.select(table, query).execute(typeof expr === "function" ? expr : () => expr);
	}
	async set(table, query, update) {
		const rawUpdate = typeof update === "function" ? update : () => update;
		let sel = this.select(table, query, null);
		if (typeof update === "function") update = update(sel.row);
		if (makeArray(sel.model.primary).some((key) => key in update)) throw new TypeError(`cannot modify primary key`);
		const relations = Object.entries(sel.model.fields).filter(([key, field]) => key in update && field.relation).map(([key, field]) => [key, field.relation]);
		if (relations.length) return await this.ensureTransaction(async (database) => {
			const rows = await database.get(table, query);
			sel = database.select(table, query, null);
			let baseUpdate = omit(rawUpdate(sel.row), relations.map(([key]) => key));
			baseUpdate = sel.model.format(baseUpdate);
			for (const [key] of relations) await Promise.all(rows.map((row) => database.processRelationUpdate(table, row, key, rawUpdate(row)[key])));
			return Object.keys(baseUpdate).length === 0 ? {} : await sel._action("set", baseUpdate).execute();
		});
		update = sel.model.format(update);
		if (Object.keys(update).length === 0) return {};
		return sel._action("set", update).execute();
	}
	async setOne(table, query, update) {
		const sel = this.select(table, query, null);
		if (typeof update === "function") update = update(sel.row);
		if (makeArray(sel.model.primary).some((key) => key in update)) throw new TypeError(`cannot modify primary key`);
		update = sel.model.format(update);
		if (Object.keys(update).length === 0) return (await this.get(table, query))[0];
		return sel._action("setOne", update).execute();
	}
	async remove(table, query) {
		return this.select(table, query, null)._action("remove").execute();
	}
	async create(table, data) {
		const sel = this.select(table);
		if (!this.hasRelation(table, data)) {
			const { primary, autoInc } = sel.model;
			if (!autoInc) {
				if (makeArray(primary).some((key) => getCell(data, key) === void 0)) throw new Error("missing primary key");
			}
			return sel._action("create", sel.model.create(data)).execute();
		} else return this.ensureTransaction((database) => database.createOrUpdate(table, data, false));
	}
	async upsert(table, upsert, keys) {
		const sel = this.select(table);
		if (typeof upsert === "function") upsert = upsert(sel.row);
		upsert = upsert.map((item) => sel.model.format(item));
		keys = makeArray(keys || sel.model.primary);
		return sel._action("upsert", upsert, keys).execute();
	}
	makeProxy(marker, getDriver) {
		const drivers = /* @__PURE__ */ new Map();
		const database = new Proxy(this, { get: /* @__PURE__ */ __name$2((target, p, receiver) => {
			if (p === /* @__PURE__ */ Symbol.for("cordis.tracker")) return void 0;
			if (p === marker) return true;
			if (p !== "getDriver") return Reflect.get(target, p, receiver);
			return (name) => {
				const original = this.getDriver(name);
				let driver = drivers.get(original);
				if (!driver) {
					driver = getDriver?.(original, database) ?? new Proxy(original, { get: /* @__PURE__ */ __name$2((target2, p2, receiver2) => {
						if (p2 === "database") return database;
						return Reflect.get(target2, p2, receiver2);
					}, "get") });
					drivers.set(original, driver);
				}
				return driver;
			};
		}, "get") });
		return database;
	}
	withTransaction(callback) {
		return this.transact(callback);
	}
	async transact(callback) {
		if (this[_Database.transact]) throw new Error("nested transactions are not supported");
		const finalTasks = [];
		const database = this.makeProxy(_Database.transact, (driver) => {
			let initialized = false, session;
			let _resolve, _reject;
			const sessionTask = new Promise((resolve, reject) => {
				_resolve = resolve;
				_reject = reject;
			});
			sessionTask.catch(() => {});
			driver = new Proxy(driver, { get: /* @__PURE__ */ __name$2((target, p, receiver) => {
				if (p === _Database.transact) return target;
				if (p === "database") return database;
				if (p === "session") return session;
				if (p === "_ensureSession") return () => sessionTask;
				return Reflect.get(target, p, receiver);
			}, "get") });
			const task = Promise.resolve().then(() => driver.withTransaction(async (_session) => {
				initialized = true;
				session = _session;
				_resolve();
				await initialTask;
			}));
			task.catch((error) => !initialized && _reject(error));
			finalTasks.push(task);
			return driver;
		});
		const initialTask = Promise.resolve().then(() => callback(database));
		return initialTask.finally(() => Promise.all(finalTasks));
	}
	async stopAll() {
		await Promise.all(this.drivers.splice(0).map((driver) => driver.stop()));
	}
	async drop(table) {
		if (this[_Database.transact]) throw new Error("cannot drop table in transaction");
		await this.getDriver(table).drop(table);
	}
	async dropAll() {
		if (this[_Database.transact]) throw new Error("cannot drop table in transaction");
		await Promise.all(Object.values(this.drivers).map((driver) => driver.dropAll()));
	}
	async stats() {
		await this.prepared();
		const stats = {
			size: 0,
			tables: {}
		};
		await Promise.all(Object.values(this.drivers).map(async (driver) => {
			const { size = 0, tables } = await driver.stats();
			stats.size += size;
			Object.assign(stats.tables, tables);
		}));
		return stats;
	}
	ensureTransaction(callback) {
		if (this[_Database.transact]) return callback(this);
		else return this.transact(callback);
	}
	transformRelationQuery(table, row, key, query) {
		const relation = this.tables[table].fields[key].relation;
		const results = [];
		if (relation.type === "oneToOne" || relation.type === "manyToOne") {
			if (query === null) results.push(Eval3.nin(relation.fields.map((x) => row[x]), this.select(relation.table).evaluate(relation.references)));
			else results.push(Eval3.in(relation.fields.map((x) => row[x]), this.select(relation.table, query).evaluate(relation.references)));
		} else if (relation.type === "oneToMany") {
			if (query.$or) results.push(Eval3.or(...query.$or.map((q) => this.transformRelationQuery(table, row, key, q).$expr)));
			if (query.$and) results.push(...query.$and.map((q) => this.transformRelationQuery(table, row, key, q).$expr));
			if (query.$not) results.push(Eval3.not(this.transformRelationQuery(table, row, key, query.$not).$expr));
			if (query.$some) results.push(Eval3.in(relation.fields.map((x) => row[x]), this.select(relation.table, query.$some).evaluate(relation.references)));
			if (query.$none) results.push(Eval3.nin(relation.fields.map((x) => row[x]), this.select(relation.table, query.$none).evaluate(relation.references)));
			if (query.$every) results.push(Eval3.nin(relation.fields.map((x) => row[x]), this.select(relation.table, Eval3.not(query.$every)).evaluate(relation.references)));
		} else if (relation.type === "manyToMany") {
			const assocTable = Relation.buildAssociationTable(table, relation.table);
			const fields = relation.fields.map((x) => Relation.buildAssociationKey(x, table));
			const references = relation.references.map((x) => Relation.buildAssociationKey(x, relation.table));
			if (query.$or) results.push(Eval3.or(...query.$or.map((q) => this.transformRelationQuery(table, row, key, q).$expr)));
			if (query.$and) results.push(...query.$and.map((q) => this.transformRelationQuery(table, row, key, q).$expr));
			if (query.$not) results.push(Eval3.not(this.transformRelationQuery(table, row, key, query.$not).$expr));
			if (query.$some) {
				const innerTable = this.select(relation.table, query.$some).evaluate(relation.references);
				const relTable = this.select(assocTable, (r) => Eval3.in(references.map((x) => r[x]), innerTable)).evaluate(fields);
				results.push(Eval3.in(relation.fields.map((x) => row[x]), relTable));
			}
			if (query.$none) {
				const innerTable = this.select(relation.table, query.$none).evaluate(relation.references);
				const relTable = this.select(assocTable, (r) => Eval3.in(references.map((x) => r[x]), innerTable)).evaluate(fields);
				results.push(Eval3.nin(relation.fields.map((x) => row[x]), relTable));
			}
			if (query.$every) {
				const innerTable = this.select(relation.table, Eval3.not(query.$every)).evaluate(relation.references);
				const relTable = this.select(assocTable, (r) => Eval3.in(references.map((x) => r[x]), innerTable)).evaluate(fields);
				results.push(Eval3.nin(relation.fields.map((x) => row[x]), relTable));
			}
		}
		return { $expr: Eval3.and(...results) };
	}
	async createOrUpdate(table, data, upsert = true) {
		const sel = this.select(table);
		data = { ...data };
		const tasks = [""];
		for (const key in data) if (data[key] !== void 0 && this.tables[table].fields[key]?.relation) {
			const relation = this.tables[table].fields[key].relation;
			if (relation.type === "oneToOne" && relation.required) tasks.push(key);
			else if (relation.type === "oneToOne") tasks.unshift(key);
			else if (relation.type === "oneToMany") tasks.push(key);
			else if (relation.type === "manyToOne") tasks.unshift(key);
			else if (relation.type === "manyToMany") tasks.push(key);
		}
		for (const key of [...tasks]) {
			if (!key) {
				const { primary, autoInc } = sel.model;
				const keys = makeArray(primary);
				if (keys.some((key2) => isNullable(getCell(data, key2)))) {
					if (!autoInc) throw new Error("missing primary key");
					else {
						delete data[primary];
						upsert = false;
					}
				}
				if (upsert) await sel._action("upsert", [sel.model.format(omit(data, tasks))], keys).execute();
				else Object.assign(data, await sel._action("create", sel.model.create(omit(data, tasks))).execute());
				continue;
			}
			const value = data[key];
			const relation = this.tables[table].fields[key].relation;
			if (relation.type === "oneToOne") {
				if (value.$literal) {
					data[key] = value.$literal;
					remove(tasks, key);
				} else if (value.$create || !isUpdateExpr(value)) {
					const result = await this.createOrUpdate(relation.table, {
						...Object.fromEntries(relation.references.map((k, i) => [k, getCell(data, relation.fields[i])])),
						...value.$create ?? value
					});
					if (!relation.required) relation.references.forEach((k, i) => data[relation.fields[i]] = getCell(result, k));
				} else if (value.$upsert) {
					await this.upsert(relation.table, [{
						...Object.fromEntries(relation.references.map((k, i) => [k, getCell(data, relation.fields[i])])),
						...value.$upsert
					}]);
					if (!relation.required) relation.references.forEach((k, i) => data[relation.fields[i]] = getCell(value.$upsert, k));
				} else if (value.$connect) {
					if (relation.required) await this.set(relation.table, value.$connect, Object.fromEntries(relation.references.map((k, i) => [k, getCell(data, relation.fields[i])])));
					else {
						const result = relation.references.every((k) => value.$connect[k] !== void 0) ? [value.$connect] : await this.get(relation.table, value.$connect);
						if (result.length !== 1) throw new Error("related row not found or not unique");
						relation.references.forEach((k, i) => data[relation.fields[i]] = getCell(result[0], k));
					}
				}
			} else if (relation.type === "manyToOne") {
				if (value.$literal) {
					data[key] = value.$literal;
					remove(tasks, key);
				} else if (value.$create || !isUpdateExpr(value)) {
					const result = await this.createOrUpdate(relation.table, value.$create ?? value);
					relation.references.forEach((k, i) => data[relation.fields[i]] = getCell(result, k));
				} else if (value.$upsert) {
					await this.upsert(relation.table, [value.$upsert]);
					relation.references.forEach((k, i) => data[relation.fields[i]] = getCell(value.$upsert, k));
				} else if (value.$connect) {
					const result = relation.references.every((k) => value.$connect[k] !== void 0) ? [value.$connect] : await this.get(relation.table, value.$connect);
					if (result.length !== 1) throw new Error("related row not found or not unique");
					relation.references.forEach((k, i) => data[relation.fields[i]] = getCell(result[0], k));
				}
			} else if (relation.type === "oneToMany") {
				if (value.$create || Array.isArray(value)) for (const item of makeArray(value.$create ?? value)) await this.createOrUpdate(relation.table, {
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(data, relation.fields[i])])),
					...item
				});
				if (value.$upsert) await this.upsert(relation.table, makeArray(value.$upsert).map((r) => ({
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(data, relation.fields[i])])),
					...r
				})));
				if (value.$connect) await this.set(relation.table, value.$connect, Object.fromEntries(relation.references.map((k, i) => [k, getCell(data, relation.fields[i])])));
			} else if (relation.type === "manyToMany") {
				const assocTable = Relation.buildAssociationTable(relation.table, table);
				const fields = relation.fields.map((x) => Relation.buildAssociationKey(x, table));
				const references = relation.references.map((x) => Relation.buildAssociationKey(x, relation.table));
				const shared = Object.entries(relation.shared).map(([x, y]) => [Relation.buildSharedKey(x, y), {
					field: x,
					reference: y
				}]);
				const result = [];
				if (value.$create || Array.isArray(value)) for (const item of makeArray(value.$create ?? value)) result.push(await this.createOrUpdate(relation.table, {
					...Object.fromEntries(shared.map(([, v]) => [v.reference, getCell(item, v.reference) ?? getCell(data, v.field)])),
					...item
				}));
				if (value.$upsert) {
					const upsert2 = makeArray(value.$upsert).map((r) => ({
						...Object.fromEntries(shared.map(([, v]) => [v.reference, getCell(r, v.reference) ?? getCell(data, v.field)])),
						...r
					}));
					await this.upsert(relation.table, upsert2);
					result.push(...upsert2);
				}
				if (value.$connect) for (const item of makeArray(value.$connect)) if (references.every((k) => item[k] !== void 0)) result.push(item);
				else result.push(...await this.get(relation.table, item));
				await this.upsert(assocTable, result.map((r) => ({
					...Object.fromEntries(shared.map(([k, v]) => [k, getCell(r, v.reference) ?? getCell(data, v.field)])),
					...Object.fromEntries(fields.map((k, i) => [k, getCell(data, relation.fields[i])])),
					...Object.fromEntries(references.map((k, i) => [k, getCell(r, relation.references[i])]))
				})));
			}
		}
		return data;
	}
	async processRelationUpdate(table, row, key, value) {
		const model = this.tables[table], update = /* @__PURE__ */ Object.create(null);
		const relation = this.tables[table].fields[key].relation;
		if (relation.type === "oneToOne") {
			if (value === null) value = relation.required ? { $remove: {} } : { $disconnect: {} };
			if (typeof value === "object" && !isUpdateExpr(value)) value = { $create: value };
			if (value.$remove) await this.remove(relation.table, Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])));
			if (value.$disconnect) {
				if (relation.required) await this.set(relation.table, mergeQuery(Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])), value.$disconnect), Object.fromEntries(relation.references.map((k, i) => [k, null])));
				else Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, null])));
			}
			if (value.$set || typeof value === "function") await this.set(relation.table, Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])), value.$set ?? value);
			if (value.$create) {
				const result = await this.createOrUpdate(relation.table, {
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
					...value.$create
				});
				if (!relation.required) Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, getCell(result, relation.references[i])])));
			}
			if (value.$upsert) {
				await this.upsert(relation.table, makeArray(value.$upsert).map((r) => ({
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
					...r
				})));
				if (!relation.required) Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, getCell(value.$upsert, relation.references[i])])));
			}
			if (value.$connect) {
				if (relation.required) await this.set(relation.table, value.$connect, Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])));
				else {
					const result = await this.get(relation.table, value.$connect);
					if (result.length !== 1) throw new Error("related row not found or not unique");
					Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, getCell(result[0], relation.references[i])])));
				}
			}
		} else if (relation.type === "manyToOne") {
			if (value === null) value = { $disconnect: {} };
			if (typeof value === "object" && !isUpdateExpr(value)) value = { $create: value };
			if (value.$remove) await this.remove(relation.table, Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])));
			if (value.$disconnect) Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, null])));
			if (value.$set || typeof value === "function") await this.set(relation.table, Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])), value.$set ?? value);
			if (value.$create) {
				const result = await this.createOrUpdate(relation.table, {
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
					...value.$create
				});
				Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, getCell(result, relation.references[i])])));
			}
			if (value.$upsert) {
				await this.upsert(relation.table, makeArray(value.$upsert).map((r) => ({
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
					...r
				})));
				Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, getCell(value.$upsert, relation.references[i])])));
			}
			if (value.$connect) {
				const result = await this.get(relation.table, value.$connect);
				if (result.length !== 1) throw new Error("related row not found or not unique");
				Object.assign(update, Object.fromEntries(relation.fields.map((k, i) => [k, getCell(result[0], relation.references[i])])));
			}
		} else if (relation.type === "oneToMany") {
			if (Array.isArray(value)) {
				const $create = [], $upsert = [];
				value.forEach((item) => this.hasRelation(relation.table, item) ? $create.push(item) : $upsert.push(item));
				value = {
					$remove: {},
					$create,
					$upsert
				};
			}
			if (value.$remove) await this.remove(relation.table, mergeQuery(Object.fromEntries(relation.references.map((k, i) => [k, row[relation.fields[i]]])), value.$remove));
			if (value.$disconnect) await this.set(relation.table, mergeQuery(Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])), value.$disconnect), Object.fromEntries(relation.references.map((k, i) => [k, null])));
			if (value.$set || typeof value === "function") for (const setExpr of makeArray(value.$set ?? value)) {
				const [query, update2] = setExpr.update ? [setExpr.where, setExpr.update] : [{}, setExpr];
				await this.set(relation.table, mergeQuery(Object.fromEntries(relation.references.map((k, i) => [k, row[relation.fields[i]]])), query), update2);
			}
			if (value.$create) for (const item of makeArray(value.$create)) await this.createOrUpdate(relation.table, {
				...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
				...item
			});
			if (value.$upsert) await this.upsert(relation.table, makeArray(value.$upsert).map((r) => ({
				...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
				...r
			})));
			if (value.$connect) await this.set(relation.table, value.$connect, Object.fromEntries(relation.references.map((k, i) => [k, row[relation.fields[i]]])));
		} else if (relation.type === "manyToMany") {
			const assocTable = Relation.buildAssociationTable(table, relation.table);
			const fields = relation.fields.map((x) => Relation.buildAssociationKey(x, table));
			const references = relation.references.map((x) => Relation.buildAssociationKey(x, relation.table));
			const shared = Object.entries(relation.shared).map(([x, y]) => [Relation.buildSharedKey(x, y), {
				field: x,
				reference: y
			}]);
			if (Array.isArray(value)) {
				const $create = [], $upsert = [];
				value.forEach((item) => this.hasRelation(relation.table, item) ? $create.push(item) : $upsert.push(item));
				value = {
					$disconnect: {},
					$create,
					$upsert
				};
			}
			if (value.$remove) {
				const rows = await this.select(assocTable, {
					...Object.fromEntries(shared.map(([k, v]) => [k, getCell(row, v.field)])),
					...Object.fromEntries(fields.map((k, i) => [k, getCell(row, relation.fields[i])])),
					[relation.table]: value.$remove
				}, null).execute();
				await this.remove(assocTable, (r) => Eval3.in([
					...shared.map(([k, v]) => r[k]),
					...fields.map((x) => r[x]),
					...references.map((x) => r[x])
				], rows.map((r2) => [
					...shared.map(([k, v]) => getCell(r2, k)),
					...fields.map((x) => getCell(r2, x)),
					...references.map((x) => getCell(r2, x))
				])));
				await this.remove(relation.table, (r) => Eval3.in([...shared.map(([k, v]) => r[v.reference]), ...relation.references.map((x) => r[x])], rows.map((r2) => [...shared.map(([k, v]) => getCell(r2, k)), ...references.map((x) => getCell(r2, x))])));
			}
			if (value.$disconnect) {
				const rows = await this.select(assocTable, {
					...Object.fromEntries(shared.map(([k, v]) => [k, getCell(row, v.field)])),
					...Object.fromEntries(fields.map((k, i) => [k, getCell(row, relation.fields[i])])),
					[relation.table]: value.$disconnect
				}, null).execute();
				await this.remove(assocTable, (r) => Eval3.in([
					...shared.map(([k, v]) => r[k]),
					...fields.map((x) => r[x]),
					...references.map((x) => r[x])
				], rows.map((r2) => [
					...shared.map(([k, v]) => getCell(r2, k)),
					...fields.map((x) => getCell(r2, x)),
					...references.map((x) => getCell(r2, x))
				])));
			}
			if (value.$set) for (const setExpr of makeArray(value.$set)) {
				const [query, update2] = setExpr.update ? [setExpr.where, setExpr.update] : [{}, setExpr];
				const rows = await this.select(assocTable, (r) => ({
					...Object.fromEntries(shared.map(([k, v]) => [k, getCell(row, v.field)])),
					...Object.fromEntries(fields.map((k, i) => [k, getCell(row, relation.fields[i])])),
					[relation.table]: query
				}), null).execute();
				await this.set(relation.table, (r) => Eval3.in([...shared.map(([k, v]) => r[v.reference]), ...relation.references.map((x) => r[x])], rows.map((r2) => [...shared.map(([k, v]) => getCell(r2, k)), ...references.map((x) => getCell(r2, x))])), update2);
			}
			if (value.$create) {
				const result = [];
				for (const item of makeArray(value.$create)) result.push(await this.createOrUpdate(relation.table, {
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
					...item
				}));
				await this.upsert(assocTable, result.map((r) => ({
					...Object.fromEntries(shared.map(([k, v]) => [k, getCell(row, v.field)])),
					...Object.fromEntries(fields.map((k, i) => [k, row[relation.fields[i]]])),
					...Object.fromEntries(references.map((k, i) => [k, r[relation.references[i]]]))
				})));
			}
			if (value.$upsert) {
				await this.upsert(relation.table, makeArray(value.$upsert).map((r) => ({
					...Object.fromEntries(relation.references.map((k, i) => [k, getCell(row, relation.fields[i])])),
					...r
				})));
				await this.upsert(assocTable, makeArray(value.$upsert).map((r) => ({
					...Object.fromEntries(shared.map(([k, v]) => [k, getCell(row, v.field)])),
					...Object.fromEntries(fields.map((k, i) => [k, row[relation.fields[i]]])),
					...Object.fromEntries(references.map((k, i) => [k, r[relation.references[i]]]))
				})));
			}
			if (value.$connect) {
				const rows = await this.get(relation.table, mergeQuery(Object.fromEntries(shared.map(([k, v]) => [v.reference, getCell(row, v.field)])), value.$connect));
				await this.upsert(assocTable, rows.map((r) => ({
					...Object.fromEntries(shared.map(([k, v]) => [k, getCell(row, v.field)])),
					...Object.fromEntries(fields.map((k, i) => [k, row[relation.fields[i]]])),
					...Object.fromEntries(references.map((k, i) => [k, r[relation.references[i]]]))
				})));
			}
		}
		if (Object.keys(update).length) await this.set(table, pick(model.format(row), makeArray(model.primary)), update);
	}
	hasRelation(table, data) {
		for (const key in data) if (data[key] !== void 0 && this.tables[table].fields[key]?.relation) return true;
		return false;
	}
};
var _Driver_decorators = [Inject("model")];
var _init;
var Driver = class {
	constructor(ctx, config) {
		this.ctx = ctx;
		this.config = config;
	}
	ctx;
	config;
	static {
		__name$2(this, "Driver");
	}
	database;
	tables = /* @__PURE__ */ new Set();
	types = /* @__PURE__ */ Object.create(null);
	async *[Service.init]() {
		await this.start();
		yield () => this.stop();
		this.ctx.model.drivers.push(this);
		yield () => remove(this.ctx.model.drivers, this);
		this.ctx.model.refresh();
		const database = this.database = Object.create(this.ctx.model);
		defineProperty(database, "ctx", this.ctx);
		defineProperty(database, Service.tracker, {
			associate: "database",
			property: "ctx"
		});
		defineProperty(database, "_driver", this);
		yield this.ctx.provide("database", database);
	}
	model(table) {
		if (typeof table === "string") {
			const model2 = this.ctx.model.tables[table];
			if (model2) return model2;
			throw new TypeError(`unknown table name "${table}"`);
		}
		if (Selection.is(table)) {
			if (!table.args[0].fields && (typeof table.table === "string" || Selection.is(table.table))) return table.model;
			const model2 = new Model("temp");
			if (table.args[0].fields) model2.fields = mapValues(table.args[0].fields, (expr) => ({ type: Type.fromTerm(expr) }));
			else model2.fields = mapValues(table.model.fields, (field) => ({ type: Type.fromField(field) }));
			return model2;
		}
		const model = new Model("temp");
		for (const key in table) {
			const subModel = this.model(table[key]);
			for (const field in subModel.fields) {
				if (!Field.available(subModel.fields[field])) continue;
				model.fields[`${key}.${field}`] = {
					expr: Eval3("", [table[key].ref, field], Type.fromField(subModel.fields[field])),
					type: Type.fromField(subModel.fields[field])
				};
			}
		}
		return model;
	}
	async migrate(name, hooks) {
		const database = this.ctx.model.makeProxy(Database.migrate);
		const model = this.model(name);
		await (database.migrateTasks[name] = Promise.resolve(database.migrateTasks[name]).then(() => {
			return Promise.all([...model.migrations].map(async ([migrate, keys]) => {
				try {
					if (!hooks.before(keys)) return;
					await migrate(database);
					hooks.after(keys);
				} catch (reason) {
					hooks.error(reason);
				}
			}));
		}).then(hooks.finalize).catch(hooks.error));
	}
	define(converter) {
		converter.types.forEach((type) => this.types[type] = converter);
	}
	async _ensureSession() {}
	async prepareIndexes(table) {
		const oldIndexes = await this.getIndexes(table);
		const { indexes } = this.model(table);
		for (const index of indexes) {
			const oldIndex = oldIndexes.find((info) => info.name === index.name);
			if (!oldIndex) await this.createIndex(table, index);
			else if (!deepEqual(oldIndex, index)) {
				await this.dropIndex(table, index.name);
				await this.createIndex(table, index);
			}
		}
	}
};
_init = __decoratorStart(null);
Driver = __decorateElement(_init, 0, "Driver", _Driver_decorators, Driver);
__runInitializers(_init, 1, Driver);
(class _RuntimeError extends Error {
	constructor(code, message) {
		super(message || code.replace("-", " "));
		this.code = code;
	}
	code;
	static {
		__name$2(this, "RuntimeError");
	}
	name = "RuntimeError";
	static check(error, code) {
		if (!(error instanceof _RuntimeError)) return false;
		return !code || error.message === code;
	}
});
var queryOperators = {
	$or: /* @__PURE__ */ __name$2((query, data) => query.reduce((prev, query2) => prev || executeFieldQuery(query2, data), false), "$or"),
	$and: /* @__PURE__ */ __name$2((query, data) => query.reduce((prev, query2) => prev && executeFieldQuery(query2, data), true), "$and"),
	$not: /* @__PURE__ */ __name$2((query, data) => !executeFieldQuery(query, data), "$not"),
	$exists: /* @__PURE__ */ __name$2((query, data) => query !== isNullable(data), "$exists"),
	$eq: /* @__PURE__ */ __name$2((query, data) => data.valueOf() === query.valueOf(), "$eq"),
	$ne: /* @__PURE__ */ __name$2((query, data) => data.valueOf() !== query.valueOf(), "$ne"),
	$gt: /* @__PURE__ */ __name$2((query, data) => data.valueOf() > query.valueOf(), "$gt"),
	$gte: /* @__PURE__ */ __name$2((query, data) => data.valueOf() >= query.valueOf(), "$gte"),
	$lt: /* @__PURE__ */ __name$2((query, data) => data.valueOf() < query.valueOf(), "$lt"),
	$lte: /* @__PURE__ */ __name$2((query, data) => data.valueOf() <= query.valueOf(), "$lte"),
	$in: /* @__PURE__ */ __name$2((query, data) => query.includes(data), "$in"),
	$nin: /* @__PURE__ */ __name$2((query, data) => !query.includes(data), "$nin"),
	$regex: /* @__PURE__ */ __name$2((query, data) => makeRegExp(query).test(data), "$regex"),
	$regexFor: /* @__PURE__ */ __name$2((query, data) => typeof query === "string" ? makeRegExp(data).test(query) : makeRegExp(data, query.flags).test(query.input), "$regexFor"),
	$startsWith: /* @__PURE__ */ __name$2((query, data) => data.startsWith(query), "$startsWith"),
	$bitsAllSet: /* @__PURE__ */ __name$2((query, data) => (query & data) === query, "$bitsAllSet"),
	$bitsAllClear: /* @__PURE__ */ __name$2((query, data) => (query & data) === 0, "$bitsAllClear"),
	$bitsAnySet: /* @__PURE__ */ __name$2((query, data) => (query & data) !== 0, "$bitsAnySet"),
	$bitsAnyClear: /* @__PURE__ */ __name$2((query, data) => (query & data) !== query, "$bitsAnyClear"),
	$el: /* @__PURE__ */ __name$2((query, data) => data.some((item) => executeFieldQuery(query, item)), "$el"),
	$size: /* @__PURE__ */ __name$2((query, data) => data.length === query, "$size")
};
function executeFieldQuery(query, data) {
	if (Array.isArray(query)) return query.includes(data);
	else if (query instanceof RegExp) return query.test(data);
	else if (isComparable(query)) return data.valueOf() === query.valueOf();
	else if (isNullable(query)) return isNullable(data);
	for (const key in query) if (key in queryOperators) {
		if (!queryOperators[key](query[key], data)) return false;
	}
	return true;
}
__name$2(executeFieldQuery, "executeFieldQuery");
function executeQuery(data, query, ref, env = {}) {
	return Object.entries(query).every(([key, value]) => {
		if (key === "$and") return value.reduce((prev, query2) => prev && executeQuery(data, query2, ref, env), true);
		else if (key === "$or") return value.reduce((prev, query2) => prev || executeQuery(data, query2, ref, env), false);
		else if (key === "$not") return !executeQuery(data, value, ref, env);
		else if (key === "$expr") return executeEval({
			...env,
			[ref]: data,
			_: data
		}, value);
		try {
			const flattenQuery = isFlat(query[key]) ? { [key]: query[key] } : flatten(query[key], `${key}.`);
			return Object.entries(flattenQuery).every(([key2, value2]) => executeFieldQuery(value2, getCell(data, key2)));
		} catch {
			return false;
		}
	});
}
__name$2(executeQuery, "executeQuery");
var index_default$1 = Database;
//#endregion
//#region node_modules/@cordisjs/sql-utils/lib/index.js
var __defProp$1 = Object.defineProperty;
var __name$1 = (target, value) => __defProp$1(target, "name", {
	value,
	configurable: true
});
function escapeId(value) {
	return "`" + value + "`";
}
__name$1(escapeId, "escapeId");
function isBracketed(value) {
	return value.startsWith("(") && value.endsWith(")");
}
__name$1(isBracketed, "isBracketed");
function isSqlJson(type) {
	return type ? type.type === "json" || !!type.inner : false;
}
__name$1(isSqlJson, "isSqlJson");
var Builder = class {
	constructor(driver, tables) {
		this.driver = driver;
		this.state.tables = tables;
		this.queryOperators = {
			$or: /* @__PURE__ */ __name$1((key, value) => this.logicalOr(value.map((value2) => this.parseFieldQuery(key, value2))), "$or"),
			$and: /* @__PURE__ */ __name$1((key, value) => this.logicalAnd(value.map((value2) => this.parseFieldQuery(key, value2))), "$and"),
			$not: /* @__PURE__ */ __name$1((key, value) => this.logicalNot(this.parseFieldQuery(key, value)), "$not"),
			$exists: /* @__PURE__ */ __name$1((key, value) => this.createNullQuery(key, value), "$exists"),
			$eq: this.createEqualQuery,
			$ne: this.comparator("!="),
			$gt: this.comparator(">"),
			$gte: this.comparator(">="),
			$lt: this.comparator("<"),
			$lte: this.comparator("<="),
			$in: /* @__PURE__ */ __name$1((key, value) => this.createMemberQuery(key, value, ""), "$in"),
			$nin: /* @__PURE__ */ __name$1((key, value) => this.createMemberQuery(key, value, " NOT"), "$nin"),
			$regex: /* @__PURE__ */ __name$1((key, value) => this.createRegExpQuery(key, value), "$regex"),
			$bitsAllSet: /* @__PURE__ */ __name$1((key, value) => `${key} & ${this.escape(value)} = ${this.escape(value)}`, "$bitsAllSet"),
			$bitsAllClear: /* @__PURE__ */ __name$1((key, value) => `${key} & ${this.escape(value)} = 0`, "$bitsAllClear"),
			$bitsAnySet: /* @__PURE__ */ __name$1((key, value) => `${key} & ${this.escape(value)} != 0`, "$bitsAnySet"),
			$bitsAnyClear: /* @__PURE__ */ __name$1((key, value) => `${key} & ${this.escape(value)} != ${this.escape(value)}`, "$bitsAnyClear"),
			$el: /* @__PURE__ */ __name$1((key, value) => {
				if (Array.isArray(value)) return this.logicalOr(value.map((value2) => this.createElementQuery(key, value2)));
				else if (typeof value !== "number" && typeof value !== "string") throw new TypeError("query expr under $el is not supported");
				else return this.createElementQuery(key, value);
			}, "$el"),
			$size: /* @__PURE__ */ __name$1((key, value) => {
				if (this.isJsonQuery(key)) return `${this.jsonLength(key)} = ${this.escape(value)}`;
				else {
					if (!value) return this.logicalNot(key);
					return `${key} AND LENGTH(${key}) - LENGTH(REPLACE(${key}, ${this.escape(",")}, ${this.escape("")})) = ${this.escape(value)} - 1`;
				}
			}, "$size")
		};
		this.evalOperators = {
			$: /* @__PURE__ */ __name$1((key) => this.getRecursive(key), "$"),
			$select: /* @__PURE__ */ __name$1((args) => `${args.map((arg) => this.parseEval(arg)).join(", ")}`, "$select"),
			$if: /* @__PURE__ */ __name$1((args) => `if(${args.map((arg) => this.parseEval(arg)).join(", ")})`, "$if"),
			$ifNull: /* @__PURE__ */ __name$1((args) => `ifnull(${args.map((arg) => this.parseEval(arg)).join(", ")})`, "$ifNull"),
			$add: /* @__PURE__ */ __name$1((args) => `(${args.map((arg) => this.parseEval(arg)).join(" + ")})`, "$add"),
			$multiply: /* @__PURE__ */ __name$1((args) => `(${args.map((arg) => this.parseEval(arg)).join(" * ")})`, "$multiply"),
			$subtract: this.binary("-"),
			$divide: this.binary("/"),
			$modulo: this.binary("%"),
			$abs: /* @__PURE__ */ __name$1((arg) => `abs(${this.parseEval(arg)})`, "$abs"),
			$floor: /* @__PURE__ */ __name$1((arg) => `floor(${this.parseEval(arg)})`, "$floor"),
			$ceil: /* @__PURE__ */ __name$1((arg) => `ceil(${this.parseEval(arg)})`, "$ceil"),
			$round: /* @__PURE__ */ __name$1((arg) => `round(${this.parseEval(arg)})`, "$round"),
			$exp: /* @__PURE__ */ __name$1((arg) => `exp(${this.parseEval(arg)})`, "$exp"),
			$log: /* @__PURE__ */ __name$1((args) => `log(${args.filter((x) => !isNullable(x)).map((arg) => this.parseEval(arg)).reverse().join(", ")})`, "$log"),
			$power: /* @__PURE__ */ __name$1((args) => `power(${args.map((arg) => this.parseEval(arg)).join(", ")})`, "$power"),
			$random: /* @__PURE__ */ __name$1(() => `rand()`, "$random"),
			$concat: /* @__PURE__ */ __name$1((args) => `concat(${args.map((arg) => this.parseEval(arg)).join(", ")})`, "$concat"),
			$or: /* @__PURE__ */ __name$1((args) => {
				const type = Type.fromTerm(this.state.expr, Type.Boolean);
				if (Field.boolean.includes(type.type)) return this.logicalOr(args.map((arg) => this.parseEval(arg)));
				else return `(${args.map((arg) => this.parseEval(arg)).join(" | ")})`;
			}, "$or"),
			$and: /* @__PURE__ */ __name$1((args) => {
				const type = Type.fromTerm(this.state.expr, Type.Boolean);
				if (Field.boolean.includes(type.type)) return this.logicalAnd(args.map((arg) => this.parseEval(arg)));
				else return `(${args.map((arg) => this.parseEval(arg)).join(" & ")})`;
			}, "$and"),
			$not: /* @__PURE__ */ __name$1((arg) => {
				const type = Type.fromTerm(this.state.expr, Type.Boolean);
				if (Field.boolean.includes(type.type)) return this.logicalNot(this.parseEval(arg));
				else return `(~(${this.parseEval(arg)}))`;
			}, "$not"),
			$eq: this.binary("="),
			$ne: this.binary("!="),
			$gt: this.binary(">"),
			$gte: this.binary(">="),
			$lt: this.binary("<"),
			$lte: this.binary("<="),
			$in: /* @__PURE__ */ __name$1(([key, value]) => this.asEncoded(this.createMemberQuery(this.parseEval(key, false), value, "", key), false), "$in"),
			$nin: /* @__PURE__ */ __name$1(([key, value]) => this.asEncoded(this.createMemberQuery(this.parseEval(key, false), value, " NOT", key), false), "$nin"),
			$literal: /* @__PURE__ */ __name$1(([value, type]) => this.escape(value, type), "$literal"),
			$first: /* @__PURE__ */ __name$1((expr) => this.parseEval(expr, false), "$first"),
			$sum: /* @__PURE__ */ __name$1((expr) => this.createAggr(expr, (value) => `ifnull(sum(${value}), 0)`), "$sum"),
			$avg: /* @__PURE__ */ __name$1((expr) => this.createAggr(expr, (value) => `avg(${value})`), "$avg"),
			$min: /* @__PURE__ */ __name$1((expr) => this.createAggr(expr, (value) => `min(${value})`), "$min"),
			$max: /* @__PURE__ */ __name$1((expr) => this.createAggr(expr, (value) => `max(${value})`), "$max"),
			$count: /* @__PURE__ */ __name$1((expr) => this.createAggr(expr, (value) => `count(distinct ${value})`), "$count"),
			$length: /* @__PURE__ */ __name$1((expr) => this.createAggr(expr, (value) => `count(${value})`, (value) => this.isEncoded() ? this.jsonLength(value) : this.asEncoded(`if(${value}, LENGTH(${value}) - LENGTH(REPLACE(${value}, ${this.escape(",")}, ${this.escape("")})) + 1, 0)`, false)), "$length"),
			$object: /* @__PURE__ */ __name$1((fields) => this.groupObject(fields), "$object"),
			$array: /* @__PURE__ */ __name$1((expr) => this.groupArray(this.transform(this.parseEval(expr, false), expr, "encode")), "$array"),
			$get: /* @__PURE__ */ __name$1(([x, key]) => typeof key === "string" ? this.asEncoded(`json_extract(${this.parseEval(x, false)}, '$.${key}')`, true) : this.asEncoded(`json_extract(${this.parseEval(x, false)}, concat('$[', ${this.parseEval(key)}, ']'))`, true), "$get"),
			$exec: /* @__PURE__ */ __name$1((sel) => this.parseSelection(sel), "$exec")
		};
	}
	driver;
	static {
		__name$1(this, "Builder");
	}
	escapeMap = {};
	escapeRegExp;
	createEqualQuery = this.comparator("=");
	queryOperators;
	evalOperators;
	state = {};
	$true = "1";
	$false = "0";
	modifiedTable;
	transformers = /* @__PURE__ */ Object.create(null);
	createNullQuery(key, value) {
		return `${key} is ${value ? "not " : ""}null`;
	}
	createMemberQuery(key, value, notStr = "", rawKey) {
		if (Array.isArray(value)) {
			if (!value.length) return notStr ? this.$true : this.$false;
			if (Array.isArray(value[0])) return `(${key})${notStr} in (${value.map((val) => `(${val.map((x) => this.escape(x, this.state.fieldType)).join(", ")})`).join(", ")})`;
			return `${key}${notStr} in (${value.map((val) => isEvalExpr(val) ? this.parseEval(val, false) : this.escape(val, this.state.fieldType)).join(", ")})`;
		} else if (value.$exec) return `(${key})${notStr} in ${this.parseSelection(value.$exec, true)}`;
		else if (Type.fromTerm(value)?.type === "list") {
			const res = this.listContains(this.parseEval(value), key);
			return notStr ? this.logicalNot(res) : res;
		} else {
			const res = this.jsonContains(this.parseEval(value, false), !rawKey || isEvalExpr(rawKey) ? this.encode(key, true, true) : this.escape(rawKey, "json"));
			return notStr ? this.logicalNot(res) : res;
		}
	}
	listContains(list, value) {
		return `find_in_set(${value}, ${list})`;
	}
	createElementQuery(key, value) {
		if (this.isJsonQuery(key)) return this.jsonContains(key, this.encode(this.escape(value), true, true));
		else return `find_in_set(${this.escape(value)}, ${key})`;
	}
	isJsonQuery(key) {
		return Type.fromTerm(this.state.expr)?.type === "json" || this.isEncoded(key);
	}
	comparator(operator) {
		return (key, value) => {
			return `${key} ${operator} ${this.escape(value, this.state.fieldType)}`;
		};
	}
	binary(operator) {
		return ([left, right]) => {
			return `(${this.parseEval(left)} ${operator} ${this.parseEval(right)})`;
		};
	}
	logicalAnd(conditions) {
		if (!conditions.length) return this.$true;
		if (conditions.includes(this.$false)) return this.$false;
		return conditions.join(" AND ");
	}
	logicalOr(conditions) {
		if (!conditions.length) return this.$false;
		if (conditions.includes(this.$true)) return this.$true;
		return `(${conditions.join(" OR ")})`;
	}
	logicalNot(condition) {
		return `NOT(${condition})`;
	}
	parseSelection(sel, inline = false) {
		const { args: [expr], ref, table, tables } = sel;
		const restore = this.saveState({ tables });
		const inner = this.get(table, true, true);
		const output = this.parseEval(expr, false);
		const fields = expr["$select"]?.map((x) => this.getRecursive(x["$"]));
		const where = fields && this.logicalAnd(fields.map((x) => `(${x} is not null)`));
		restore();
		if (inline || !isAggrExpr(expr)) return `(SELECT ${output} FROM ${inner} ${isBracketed(inner) ? ref : ""}${where ? ` WHERE ${where}` : ""})`;
		else return [`(ifnull((SELECT ${this.groupArray(this.transform(output, Type.getInner(Type.fromTerm(expr)), "encode"))}`, `FROM ${inner} ${isBracketed(inner) ? ref : ""}), json_array()))`].join(" ");
	}
	jsonLength(value) {
		return this.asEncoded(`json_length(${value})`, false);
	}
	jsonContains(obj, value) {
		return this.asEncoded(`json_contains(${obj}, ${value})`, false);
	}
	asEncoded(value, encoded) {
		if (encoded !== void 0) this.state.encoded = encoded;
		return value;
	}
	encode(value, encoded, pure = false, type) {
		return this.asEncoded(encoded === this.isEncoded() && !pure ? value : encoded ? `cast(${this.transform(value, type, "encode")} as json)` : this.transform(`json_unquote(${value})`, type, "decode"), pure ? void 0 : encoded);
	}
	isEncoded(key) {
		return key ? this.state.encodedMap?.[key] : this.state.encoded;
	}
	createAggr(expr, aggr, nonaggr) {
		if (this.state.group) {
			this.state.group = false;
			const value = aggr(this.parseEval(expr, false));
			this.state.group = true;
			return value;
		} else {
			const value = this.parseEval(expr, false);
			return nonaggr ? nonaggr(value) : `(select ${aggr(`json_unquote(${this.escapeId("value")})`)} from json_table(${value}, '$[*]' columns (value json path '$')) ${randomId()})`;
		}
	}
	/**
	* Convert value from SQL field to JSON field
	*/
	transform(value, type, method, miss) {
		type = Type.isType(type) ? type : Type.fromTerm(type);
		const transformer = this.transformers[type.type] ?? this.transformers[this.driver.database.types[type.type]?.type];
		return transformer?.[method] ? transformer[method](value) : miss ?? value;
	}
	groupObject(_fields) {
		const _groupObject = /* @__PURE__ */ __name$1((fields, type, prefix = "") => {
			const parse = /* @__PURE__ */ __name$1((expr, key) => {
				const value = !_fields[`${prefix}${key}`] && type && Type.getInner(type, key)?.inner ? _groupObject(expr, Type.getInner(type, key), `${prefix}${key}.`) : this.parseEval(expr, false);
				return this.isEncoded() ? `json_extract(${value}, '$')` : this.transform(value, expr, "encode");
			}, "parse");
			return `json_object(` + Object.entries(fields).map(([key, expr]) => `'${key}', ${parse(expr, key)}`).join(",") + `)`;
		}, "_groupObject");
		return this.asEncoded(_groupObject(unravel(_fields), Type.fromTerm(this.state.expr), ""), true);
	}
	groupArray(value) {
		return this.asEncoded(`ifnull(json_arrayagg(${value}), json_array())`, true);
	}
	parseFieldQuery(key, query) {
		const conditions = [];
		if (Array.isArray(query)) conditions.push(this.createMemberQuery(key, query));
		else if (query instanceof RegExp) conditions.push(this.createRegExpQuery(key, query));
		else if (isComparable(query)) conditions.push(this.createEqualQuery(key, query));
		else if (isNullable(query)) conditions.push(this.createNullQuery(key, false));
		else for (const prop in query) if (prop in this.queryOperators) conditions.push(this.queryOperators[prop](key, query[prop]));
		return this.logicalAnd(conditions);
	}
	parseQuery(query) {
		const conditions = [];
		for (const key in query) if (key === "$not") conditions.push(this.logicalNot(this.parseQuery(query.$not)));
		else if (key === "$and") conditions.push(this.logicalAnd(query.$and.map(this.parseQuery.bind(this))));
		else if (key === "$or") conditions.push(this.logicalOr(query.$or.map(this.parseQuery.bind(this))));
		else if (key === "$expr") conditions.push(this.parseEval(query.$expr));
		else {
			const flattenQuery = isFlat(query[key]) ? { [key]: query[key] } : flatten(query[key], `${key}.`);
			for (const key2 in flattenQuery) {
				const model = this.state.tables[this.state.table] ?? Object.values(this.state.tables)[0];
				const expr = Eval3("", [this.state.table ?? Object.keys(this.state.tables)[0], key2], model.getType(key2));
				const prevType = this.state.fieldType;
				this.state.fieldType = model.getType(key2);
				conditions.push(this.parseFieldQuery(this.parseEval(expr), flattenQuery[key2]));
				this.state.fieldType = prevType;
			}
		}
		return this.logicalAnd(conditions);
	}
	parseEvalExpr(expr) {
		this.state.encoded = false;
		for (const key in expr) if (key in this.evalOperators) {
			this.state.expr = expr;
			return this.evalOperators[key](expr[key]);
		}
		return this.escape(expr);
	}
	transformJsonField(obj, path) {
		return this.asEncoded(`json_extract(${obj}, '$${path}')`, true);
	}
	transformKey(key, fields, prefix) {
		if (key in fields || !key.includes(".")) return this.asEncoded(prefix + this.escapeId(key), this.isEncoded(key) ?? isSqlJson(fields[key]?.type));
		const field = Object.keys(fields).find((k) => key.startsWith(k + ".")) || key.split(".")[0];
		const rest = key.slice(field.length + 1).split(".");
		return this.transformJsonField(`${prefix}${this.escapeId(field)}`, rest.map((key2) => `.${this.escapeKey(key2)}`).join(""));
	}
	getRecursive(args) {
		if (typeof args === "string") return this.getRecursive(["_", args]);
		const [table, key] = args;
		const fields = this.state.tables?.[table]?.fields || {};
		const fkey = Object.keys(fields).find((field) => key === field || key.startsWith(field + "."));
		if (fkey && fields[fkey]?.expr) {
			if (key === fkey) return this.parseEvalExpr(fields[fkey]?.expr);
			else {
				const field = this.parseEvalExpr(fields[fkey]?.expr);
				const rest = key.slice(fkey.length + 1).split(".");
				return this.transformJsonField(`${field}`, rest.map((key2) => `.${this.escapeKey(key2)}`).join(""));
			}
		}
		const prefix = this.modifiedTable ? `${this.escapeId(this.state.tables?.[table]?.name ?? this.modifiedTable)}.` : !this.state.tables || table === "_" || key in fields || table in this.state.tables ? "" : `${this.escapeId(table)}.`;
		if (!(table in (this.state.tables || {})) && table in (this.state.innerTables || {})) {
			const fields2 = this.state.innerTables?.[table]?.fields || {};
			return fields2[key]?.expr ? this.parseEvalExpr(fields2[key]?.expr) : this.transformKey(key, fields2, `${this.escapeId(table)}.`);
		}
		if (!(table in (this.state.tables || {})) && table in (this.state.refTables || {})) {
			const fields2 = this.state.refTables?.[table]?.fields || {};
			const res = fields2[key]?.expr ? this.parseEvalExpr(fields2[key]?.expr) : this.transformKey(key, fields2, `${this.escapeId(table)}.`);
			if (this.state.wrappedSubquery) {
				if (res in (this.state.refFields ?? {})) return this.state.refFields[res];
				const key2 = `minato_tvar_${randomId()}`;
				(this.state.refFields ??= {})[res] = key2;
				return this.asEncoded(this.escapeId(key2), true);
			} else return res;
		}
		return this.transformKey(key, fields, prefix);
	}
	parseEval(expr, unquote = true) {
		this.state.encoded = false;
		if (typeof expr === "string" || typeof expr === "number" || typeof expr === "boolean" || expr instanceof Date || expr instanceof RegExp) return this.escape(expr);
		return unquote ? this.encode(this.parseEvalExpr(expr), false, false, Type.fromTerm(expr)) : this.parseEvalExpr(expr);
	}
	saveState(extra = {}) {
		const thisState = this.state;
		this.state = {
			refTables: {
				...this.state.refTables || {},
				...this.state.tables || {}
			},
			...extra
		};
		return () => {
			thisState.encoded = this.state.encoded;
			this.state = thisState;
		};
	}
	suffix(modifier) {
		const { limit, offset, sort, group, having } = modifier;
		let sql = "";
		if (group?.length) {
			sql += ` GROUP BY ${group.map(this.escapeId).join(", ")}`;
			const filter = this.parseEval(having);
			if (filter !== this.$true) sql += ` HAVING ${filter}`;
		}
		if (sort.length) sql += " ORDER BY " + sort.map(([expr, dir]) => {
			return `${this.parseEval(expr)} ${dir.toUpperCase()}`;
		}).join(", ");
		if (limit < Infinity) sql += " LIMIT " + limit;
		if (offset > 0) sql += " OFFSET " + offset;
		return sql;
	}
	get(sel, inline = false, group = false, addref = true) {
		const { args, table, query, ref, model } = sel;
		this.state.table = ref;
		let prefix;
		if (typeof table === "string") prefix = this.escapeId(table);
		else if (Selection.is(table)) {
			prefix = this.get(table, true);
			if (!prefix) return;
		} else {
			this.state.innerTables = Object.fromEntries(Object.values(table).map((t) => [t.ref, t.model]));
			const joins = Object.entries(table).map(([key, table2]) => {
				const restore = this.saveState({ tables: { ...table2.tables } });
				const t = `${this.get(table2, true, false, false)} AS ${this.escapeId(table2.ref)}`;
				restore();
				return [key, t];
			});
			prefix = [
				" ",
				joins[0][1],
				...joins.slice(1, -1).map(([key, join]) => `${args[0].optional?.[key] ? "LEFT" : ""} JOIN ${join} ON ${this.$true}`),
				`${args[0].optional?.[joins.at(-1)[0]] ? "LEFT " : ""}JOIN`,
				joins.at(-1)[1]
			].join(" ");
			const filter2 = this.parseEval(args[0].having);
			prefix += ` ON ${filter2}`;
		}
		const filter = this.parseQuery(query);
		if (filter === this.$false) return;
		this.state.group = group || !!args[0].group;
		const encodedMap = {};
		const fields = args[0].fields ?? Object.fromEntries(Object.entries(model.fields).filter(([, field]) => Field.available(field)).map(([key, field]) => [key, field.expr ? field.expr : Eval3("", [ref, key], Type.fromField(field))]));
		const keys = Object.entries(fields).map(([key, value]) => {
			value = this.parseEval(value, false);
			encodedMap[key] = this.state.encoded;
			return this.escapeId(key) === value ? this.escapeId(key) : `${value} AS ${this.escapeId(key)}`;
		}).join(", ");
		let suffix = this.suffix(args[0]);
		this.state.encodedMap = encodedMap;
		if (filter !== this.$true) suffix = ` WHERE ${filter}` + suffix;
		if (inline && !args[0].fields && !suffix && (typeof table === "string" || Selection.is(table))) return addref && isBracketed(prefix) ? `${prefix} ${ref}` : prefix;
		if (!prefix.includes(" ") || isBracketed(prefix)) suffix = ` ${ref}` + suffix;
		const result = `SELECT ${keys} FROM ${prefix}${suffix}`;
		return inline ? `(${result})` : result;
	}
	/**
	* Convert value from Type to Field.Type.
	* @param root indicate whether the context is inside json
	*/
	dump(value, type, root = true) {
		if (!type) return value;
		if (Type.isType(type) || isEvalExpr(type)) {
			type = Type.isType(type) ? type : Type.fromTerm(type);
			const converter = type.inner || type.type === "json" ? root ? this.driver.types["json"] : void 0 : this.driver.types[type.type];
			if (type.inner || type.type === "json") root = false;
			let res = value;
			res = Type.transform(res, type, (value2, type2) => this.dump(value2, type2, root));
			res = converter?.dump ? converter.dump(res) : res;
			const ancestor = this.driver.database.types[type.type]?.type;
			if (!root && !ancestor) res = this.transform(res, type, "dump");
			res = this.dump(res, ancestor ? Type.fromField(ancestor) : void 0, root);
			return res;
		}
		value = type.format(value);
		const result = {};
		for (const key in value) {
			const { type: ftype } = type.fields[key];
			result[key] = this.dump(value[key], ftype);
		}
		return result;
	}
	load(value, type, root = true) {
		if (!type) return value;
		const load = this.compileLoad(type, root);
		if (root && Array.isArray(value) && type instanceof Model) return value.map(load);
		return load(value);
	}
	compileTransform(type, method) {
		if (!type) return (value) => value;
		const resolvedType = Type.isType(type) ? type : Type.fromTerm(type);
		const ancestorType = this.driver.database.types[resolvedType.type]?.type;
		const transformer = this.transformers[resolvedType.type] ?? this.transformers[ancestorType];
		return transformer?.[method] ? (value) => transformer[method](value) : (value) => value;
	}
	compileLoad(type, root = true) {
		if (!type) return (value) => value;
		if (Type.isType(type) || isEvalExpr(type)) {
			const resolvedType = Type.isType(type) ? type : Type.fromTerm(type);
			const converter = this.driver.types[root && resolvedType.type === "json" ? "json" : resolvedType.type];
			const ancestor = this.driver.database.types[resolvedType.type]?.type;
			const ancestorLoad = ancestor ? this.compileLoad(Type.fromField(ancestor), root) : null;
			const transformLoad = this.compileTransform(resolvedType, "load");
			const innerLoads = /* @__PURE__ */ new WeakMap();
			const getInnerLoad = /* @__PURE__ */ __name$1((type2) => {
				if (!type2) return (value) => value;
				let load = innerLoads.get(type2);
				if (!load) {
					load = this.compileLoad(type2, false);
					innerLoads.set(type2, load);
				}
				return load;
			}, "getInnerLoad");
			return (value) => {
				let res = ancestorLoad ? ancestorLoad(value) : value;
				res = transformLoad(res);
				if (converter?.load) res = converter.load(res);
				if (resolvedType.inner) res = Type.transform(res, resolvedType, (x, type2) => getInnerLoad(type2 ?? Type.getInner(resolvedType))(x));
				return !isNullable(res) && resolvedType.inner && !Type.isArray(resolvedType) ? unravel(res) : res;
			};
		}
		const fields = type.fields;
		const fieldKeys = Object.keys(fields);
		const jsonLoad = this.driver.types["json"].load;
		const loads = fieldKeys.map((key) => this.compileLoad(fields[key].type, true));
		return (value) => {
			const result = {};
			for (let i = 0; i < fieldKeys.length; i++) {
				const key = fieldKeys[i];
				if (!(key in value)) continue;
				let val = value[key];
				if (val && this.isEncoded(key)) val = jsonLoad(val);
				result[key] = loads[i](val);
			}
			return type.parse(result);
		};
	}
	/**
	* Convert value from Type to SQL.
	*/
	escape(value, type) {
		type &&= Type.fromField(type);
		return this.escapePrimitive(type ? this.dump(value, type) : value, type);
	}
	/**
	* Convert value from Field.Type to SQL.
	*/
	escapePrimitive(value, type) {
		if (isNullable(value)) return "NULL";
		switch (typeof value) {
			case "boolean":
			case "number":
			case "bigint": return value + "";
			case "object": return this.quote(JSON.stringify(value));
			default: return this.quote(value);
		}
	}
	escapeId(value) {
		return escapeId(value);
	}
	escapeKey(value) {
		return `"${value}"`;
	}
	quote(value) {
		this.escapeRegExp ??= new RegExp(`[${Object.values(this.escapeMap).join("")}]`, "g");
		let chunkIndex = this.escapeRegExp.lastIndex = 0;
		let escapedVal = "";
		let match;
		while (match = this.escapeRegExp.exec(value)) {
			escapedVal += value.slice(chunkIndex, match.index) + this.escapeMap[match[0]];
			chunkIndex = this.escapeRegExp.lastIndex;
		}
		if (chunkIndex === 0) return "'" + value + "'";
		if (chunkIndex < value.length) return "'" + escapedVal + value.slice(chunkIndex) + "'";
		return "'" + escapedVal + "'";
	}
};
//#endregion
//#region node_modules/@cordisjs/plugin-database-sqlite/lib/index.js
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", {
	value,
	configurable: true
});
var en_US_default = { path: "Database path." };
var zh_CN_default = { path: "数据库路径。" };
var SQLiteBuilder = class extends Builder {
	constructor(driver, tables) {
		super(driver, tables);
		this.driver = driver;
		this.queryOperators.$regexFor = (key, value) => typeof value === "string" ? `${this.escape(value)} regexp ${key}` : value.flags?.includes("i") ? `regexp2(${key}, ${this.escape(value.input)}, 'i')` : `${this.escape(value.input)} regexp ${key}`;
		this.queryOperators.$startsWith = (key, value) => {
			const escaped = String(value).replace(/[*?[]/g, "[$&]");
			return `${key} GLOB ${this.escape(escaped + "*")}`;
		};
		this.evalOperators.$if = (args) => `iif(${args.map((arg) => this.parseEval(arg)).join(", ")})`;
		this.evalOperators.$regex = ([key, value, flags]) => flags?.includes("i") || value instanceof RegExp && value.flags?.includes("i") ? `regexp2(${this.parseEval(value)}, ${this.parseEval(key)}, ${this.escape(flags ?? value.flags)})` : `regexp(${this.parseEval(value)}, ${this.parseEval(key)})`;
		this.evalOperators.$concat = (args) => `(${args.map((arg) => this.parseEval(arg)).join("||")})`;
		this.evalOperators.$startsWith = ([key, prefix]) => {
			const k = this.parseEval(key);
			if (typeof prefix === "string") {
				const escaped = String(prefix).replace(/[*?[]/g, "[$&]");
				return `${k} GLOB ${this.escape(escaped + "*")}`;
			}
			return `${k} GLOB replace(replace(replace(${this.parseEval(prefix)}, '[', '[[]'), '*', '[*]'), '?', '[?]') || '*'`;
		};
		this.evalOperators.$modulo = ([left, right]) => `modulo(${this.parseEval(left)}, ${this.parseEval(right)})`;
		this.evalOperators.$log = ([left, right]) => isNullable(right) ? `ln(${this.parseEval(left)})` : `ln(${this.parseEval(left)}) / ln(${this.parseEval(right)})`;
		this.evalOperators.$length = (expr) => this.createAggr(expr, (value) => `count(${value})`, (value) => this.isEncoded() ? this.jsonLength(value) : this.asEncoded(`iif(${value}, LENGTH(${value}) - LENGTH(REPLACE(${value}, ${this.escape(",")}, ${this.escape("")})) + 1, 0)`, false));
		this.evalOperators.$number = (arg) => {
			const type = Type.fromTerm(arg);
			const value = this.parseEval(arg);
			const res = Field.date.includes(type.type) ? `cast(${value} / 1000 as integer)` : `cast(${this.parseEval(arg)} as double)`;
			return this.asEncoded(`ifnull(${res}, 0)`, false);
		};
		const binaryXor = /* @__PURE__ */ __name((left, right) => `((${left} & ~${right}) | (~${left} & ${right}))`, "binaryXor");
		this.evalOperators.$xor = (args) => {
			const type = Type.fromTerm(this.state.expr, Type.Boolean);
			if (Field.boolean.includes(type.type)) return args.map((arg) => this.parseEval(arg)).reduce((prev, curr) => `(${prev} != ${curr})`);
			else return args.map((arg) => this.parseEval(arg)).reduce((prev, curr) => binaryXor(prev, curr));
		};
		this.evalOperators.$get = ([x, key]) => typeof key === "string" ? this.asEncoded(`(${this.parseEval(x, false)} -> '$.${key}')`, true) : this.asEncoded(`(${this.parseEval(x, false)} -> ('$[' || ${this.parseEval(key)} || ']'))`, true);
		this.transformers["bigint"] = {
			encode: /* @__PURE__ */ __name((value) => `cast(${value} as text)`, "encode"),
			decode: /* @__PURE__ */ __name((value) => `cast(${value} as integer)`, "decode"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) ? value : BigInt(value), "load"),
			dump: /* @__PURE__ */ __name((value) => isNullable(value) ? value : `${value}`, "dump")
		};
		this.transformers["binary"] = {
			encode: /* @__PURE__ */ __name((value) => `hex(${value})`, "encode"),
			decode: /* @__PURE__ */ __name((value) => `unhex(${value})`, "decode"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) || typeof value === "object" ? value : Binary.fromHex(value), "load"),
			dump: /* @__PURE__ */ __name((value) => isNullable(value) || typeof value === "string" ? value : Binary.toHex(value), "dump")
		};
		this.transformers["uuid"] = {
			encode: /* @__PURE__ */ __name((value) => `hex(${value})`, "encode"),
			decode: /* @__PURE__ */ __name((value) => `unhex(${value})`, "decode"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) || typeof value === "object" ? value : !value ? null : Binary.fromHex(value), "load"),
			dump: /* @__PURE__ */ __name((value) => isNullable(value) || typeof value === "string" ? value : Binary.toHex(value), "dump")
		};
	}
	driver;
	static {
		__name(this, "SQLiteBuilder");
	}
	escapeMap = { "'": "''" };
	escapePrimitive(value, type) {
		if (value instanceof Date) value = +value;
		else if (value instanceof RegExp) value = value.source;
		else if (Binary.is(value)) return `X'${Binary.toHex(value)}'`;
		else if (Binary.isSource(value)) return `X'${Binary.toHex(Binary.fromSource(value))}'`;
		return super.escapePrimitive(value, type);
	}
	createMemberEval(rawKey, value, notStr = "") {
		const key = this.parseEval(rawKey, false);
		if (Array.isArray(value)) {
			if (!value.length) return notStr ? this.$true : this.$false;
			if (Array.isArray(value[0])) return `(${key})${notStr} in (${value.map((val) => `(${val.map((x) => this.escape(x)).join(", ")})`).join(", ")})`;
			return `${key}${notStr} in (${value.map((val) => this.escape(val)).join(", ")})`;
		} else if (value.$exec) return `(${key})${notStr} in ${this.parseSelection(value.$exec, true)}`;
		else if (Type.fromTerm(value)?.type === "list") {
			const res = this.listContains(this.parseEval(value), key);
			return notStr ? this.logicalNot(res) : res;
		} else {
			const res = this.jsonContains(this.parseEval(value, false), isEvalExpr(rawKey) ? this.encode(key, true, true) : this.escape(rawKey, "json"));
			return notStr ? this.logicalNot(res) : res;
		}
	}
	createElementQuery(key, value) {
		if (this.isJsonQuery(key)) return this.jsonContains(key, this.escape(value, "json"));
		else return `(',' || ${key} || ',') LIKE ${this.escape("%," + value + ",%")}`;
	}
	createRegExpQuery(key, value) {
		if (typeof value !== "string" && value.flags?.includes("i")) return `regexp2(${this.escape(typeof value === "string" ? value : value.source)}, ${key}, ${this.escape(value.flags)})`;
		else return `regexp(${this.escape(typeof value === "string" ? value : value.source)}, ${key})`;
	}
	listContains(list, value) {
		return `(',' || ${list} || ',') LIKE '%,' || ${value} || ',%'`;
	}
	jsonLength(value) {
		return this.asEncoded(`json_array_length(${value})`, false);
	}
	jsonContains(obj, value) {
		return this.asEncoded(`json_array_contains(${obj}, ${value})`, false);
	}
	encode(value, encoded, pure = false, type) {
		return encoded ? super.encode(value, encoded, pure, type) : encoded === this.isEncoded() && !pure ? value : this.asEncoded(this.transform(`(${value} ->> '$')`, type, "decode"), pure ? void 0 : false);
	}
	createAggr(expr, aggr, nonaggr) {
		if (!this.state.group && !nonaggr) {
			const value = this.parseEval(expr, false);
			return `(select ${aggr(escapeId("value"))} from json_each(${value}) ${randomId()})`;
		} else return super.createAggr(expr, aggr, nonaggr);
	}
	groupArray(value) {
		const res = this.isEncoded() ? `('[' || group_concat(${value}) || ']')` : `('[' || group_concat(json_quote(${value})) || ']')`;
		return this.asEncoded(`ifnull(${res}, json_array())`, true);
	}
	transformJsonField(obj, path) {
		return this.asEncoded(`(${obj} -> '$${path}')`, true);
	}
};
function getTypeDef({ deftype: type }) {
	switch (type) {
		case "primary":
		case "boolean":
		case "integer":
		case "unsigned":
		case "bigint":
		case "date":
		case "time":
		case "timestamp": return `INTEGER`;
		case "float":
		case "double":
		case "decimal": return `REAL`;
		case "char":
		case "string":
		case "text":
		case "list":
		case "json": return `TEXT`;
		case "binary": return `BLOB`;
		case "uuid": return `BLOB`;
		default: throw new Error(`unsupported type: ${type}`);
	}
}
__name(getTypeDef, "getTypeDef");
var SQLiteDriver = class extends Driver {
	static name = "sqlite";
	path;
	db;
	sql = new SQLiteBuilder(this);
	beforeUnload;
	_transactionTask = Promise.resolve();
	/** synchronize table schema */
	async prepare(table, dropKeys) {
		const columns = this._all(`PRAGMA table_info(${escapeId(table)})`);
		const model = this.model(table);
		const columnDefs = [];
		const indexDefs = [];
		const alter = [];
		const mapping = {};
		let shouldMigrate = false;
		for (const key in model.fields) {
			if (!Field.available(model.fields[key])) {
				if (dropKeys?.includes(key)) shouldMigrate = true;
				continue;
			}
			const legacy = [key, ...model.fields[key].legacy || []];
			const column = columns.find(({ name }) => legacy.includes(name));
			const { initial, nullable = true } = model.fields[key];
			const typedef = getTypeDef(model.fields[key]);
			let def = `${escapeId(key)} ${typedef}`;
			if (key === model.primary && model.autoInc) def += " NOT NULL PRIMARY KEY AUTOINCREMENT";
			else {
				def += (nullable ? " " : " NOT ") + "NULL";
				if (!isNullable(initial)) def += " DEFAULT " + this.sql.escape(this.sql.dump({ [key]: initial }, model)[key]);
			}
			columnDefs.push(def);
			if (!column) alter.push("ADD " + def);
			else {
				mapping[column.name] = key;
				shouldMigrate ||= column.name !== key || column.type !== typedef;
			}
		}
		if (model.primary && !model.autoInc) indexDefs.push(`PRIMARY KEY (${this._joinKeys(makeArray(model.primary))})`);
		if (model.unique) indexDefs.push(...model.unique.map((keys) => `UNIQUE (${this._joinKeys(makeArray(keys))})`));
		if (model.foreign) indexDefs.push(...Object.entries(model.foreign).map(([key, value]) => {
			const [table2, key2] = value;
			return `FOREIGN KEY (\`${key}\`) REFERENCES ${escapeId(table2)} (\`${key2}\`)`;
		}));
		if (!columns.length) {
			this.ctx.logger?.info("auto creating table %C", table);
			this._run(`CREATE TABLE ${escapeId(table)} (${[...columnDefs, ...indexDefs].join(", ")})`);
		} else if (shouldMigrate) {
			for (const { name, type, notnull, pk, dflt_value: value } of columns) {
				if (mapping[name] || dropKeys?.includes(name)) continue;
				let def = `${escapeId(name)} ${type}`;
				def += (notnull ? " NOT " : " ") + "NULL";
				if (pk) def += " PRIMARY KEY";
				if (value !== null) def += " DEFAULT " + this.sql.escape(value);
				columnDefs.push(def);
				mapping[name] = name;
			}
			const temp = table + "_temp";
			const fields = Object.keys(mapping).map(escapeId).join(", ");
			this.ctx.logger?.info("auto migrating table %C", table);
			this._run(`CREATE TABLE ${escapeId(temp)} (${[...columnDefs, ...indexDefs].join(", ")})`);
			try {
				this._run(`INSERT INTO ${escapeId(temp)} SELECT ${fields} FROM ${escapeId(table)}`);
				this._run(`DROP TABLE ${escapeId(table)}`);
			} catch (error) {
				this._run(`DROP TABLE ${escapeId(temp)}`);
				throw error;
			}
			this._run(`ALTER TABLE ${escapeId(temp)} RENAME TO ${escapeId(table)}`);
		} else if (alter.length) {
			this.ctx.logger?.info("auto updating table %C", table);
			for (const def of alter) this._run(`ALTER TABLE ${escapeId(table)} ${def}`);
		}
		if (dropKeys) return;
		dropKeys = [];
		await this.migrate(table, {
			error: this.ctx.logger?.warn,
			before: /* @__PURE__ */ __name((keys) => keys.every((key) => columns.some(({ name }) => name === key)), "before"),
			after: /* @__PURE__ */ __name((keys) => dropKeys.push(...keys), "after"),
			finalize: /* @__PURE__ */ __name(() => {
				if (!dropKeys.length) return;
				this.prepare(table, dropKeys);
			}, "finalize")
		});
	}
	async start() {
		this.path = this.config.path;
		if (this.path !== ":memory:") {
			this.path = fileURLToPath(new URL(this.path, this.ctx.baseUrl));
			mkdirSync(dirname(this.path), { recursive: true });
		}
		const { DatabaseSync } = await __vitePreload(async () => {
			const { DatabaseSync } = await import("node:sqlite");
			return { DatabaseSync };
		}, []);
		this.db = new DatabaseSync(this.path);
		this.db.function("regexp", (pattern, str) => +new RegExp(pattern).test(str));
		this.db.function("regexp2", (pattern, str, flags) => +new RegExp(pattern, flags).test(str));
		this.db.function("json_array_contains", (array, value) => +JSON.parse(array).includes(JSON.parse(value)));
		this.db.function("modulo", (left, right) => left % right);
		this.db.function("rand", () => Math.random());
		this.define({
			types: ["boolean"],
			dump: /* @__PURE__ */ __name((value) => isNullable(value) ? value : +value, "dump"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) ? value : !!value, "load")
		});
		this.define({
			types: ["json"],
			dump: /* @__PURE__ */ __name((value) => JSON.stringify(value), "dump"),
			load: /* @__PURE__ */ __name((value) => typeof value === "string" ? JSON.parse(value) : value, "load")
		});
		this.define({
			types: ["list"],
			dump: /* @__PURE__ */ __name((value) => Array.isArray(value) ? value.join(",") : value, "dump"),
			load: /* @__PURE__ */ __name((value) => value ? value.split(",") : [], "load")
		});
		this.define({
			types: [
				"date",
				"time",
				"timestamp"
			],
			dump: /* @__PURE__ */ __name((value) => isNullable(value) ? value : +new Date(value), "dump"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) ? value : new Date(Number(value)), "load")
		});
		this.define({
			types: ["binary"],
			dump: /* @__PURE__ */ __name((value) => isNullable(value) ? value : new Uint8Array(value), "dump"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) ? value : Binary.fromSource(value), "load")
		});
		this.define({
			types: ["uuid"],
			dump: /* @__PURE__ */ __name((value) => isNullable(value) ? value : uuidToBuffer(value), "dump"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) || typeof value === "string" ? value : bufferToUuid(value), "load")
		});
		this.define({
			types: ["primary", ...Field.number],
			dump: /* @__PURE__ */ __name((value) => value, "dump"),
			load: /* @__PURE__ */ __name((value) => isNullable(value) ? value : Number(value), "load")
		});
	}
	_joinKeys(keys) {
		return keys?.length ? keys.map((key) => `\`${key}\``).join(", ") : "*";
	}
	async stop() {
		await new Promise((resolve) => setTimeout(resolve, 0));
		this.db?.close();
	}
	_exec(sql, params, callback) {
		try {
			const result = callback(this.db.prepare(sql));
			this.ctx.logger?.debug("> %s", sql, params);
			return result;
		} catch (e) {
			this.ctx.logger?.warn("> %s", sql, params);
			throw e;
		}
	}
	_all(sql, params = [], config) {
		return this._exec(sql, params, (stmt) => {
			stmt.setReadBigInts(config?.useBigInt || false);
			return stmt.all(...params);
		});
	}
	_get(sql, params = [], config) {
		return this._exec(sql, params, (stmt) => {
			stmt.setReadBigInts(config?.useBigInt || false);
			return stmt.get(...params);
		});
	}
	_run(sql, params = [], callback) {
		this._exec(sql, params, (stmt) => stmt.run(...params));
		return callback?.();
	}
	async drop(table) {
		this._run(`DROP TABLE ${escapeId(table)}`);
	}
	async dropAll() {
		const tables = [...this.tables];
		for (const table of tables) this._run(`DROP TABLE ${escapeId(table)}`);
	}
	async stats() {
		const tables = [...this.tables];
		const pageCount = this._get(`PRAGMA page_count`);
		const pageSize = this._get(`PRAGMA page_size`);
		const stats = {
			size: Number(pageCount?.page_count ?? 0) * Number(pageSize?.page_size ?? 0),
			tables: {}
		};
		const dbstats = this._all("SELECT name, pgsize as size FROM \"dbstat\" WHERE aggregate=TRUE;");
		tables.forEach((name) => {
			stats.tables[name] = this._get(`SELECT COUNT(*) as count FROM ${escapeId(name)};`);
			stats.tables[name].size = dbstats.find((o) => o.name === name)?.size ?? 0;
		});
		return stats;
	}
	async remove(sel) {
		const { query, table, tables } = sel;
		const filter = new SQLiteBuilder(this, tables).parseQuery(query);
		if (filter === "0") return {};
		const result = this._run(`DELETE FROM ${escapeId(table)} WHERE ${filter}`, [], () => this._get(`SELECT changes() AS count`));
		return {
			matched: result.count,
			removed: result.count
		};
	}
	async get(sel) {
		const { model, tables } = sel;
		const builder = new SQLiteBuilder(this, tables);
		const sql = builder.get(sel);
		if (!sql) return [];
		const rows = this._all(sql, [], { useBigInt: true });
		return builder.load(rows, model);
	}
	async eval(sel, expr) {
		const builder = new SQLiteBuilder(this, sel.tables);
		const inner = builder.get(sel.table, true, true);
		const output = builder.parseEval(expr, false);
		const { value } = this._get(`SELECT ${output} AS value FROM ${inner}`, [], { useBigInt: true });
		return builder.load(value, expr);
	}
	_update(sel, indexFields, updateFields, update, data) {
		const { ref, table, tables, model } = sel;
		const builder = new SQLiteBuilder(this, tables);
		executeUpdate(data, update, ref);
		const row = builder.dump(data, model);
		const assignment = updateFields.map((key) => `${escapeId(key)} = ?`).join(",");
		const query = Object.fromEntries(indexFields.map((key) => [key, row[key]]));
		const filter = builder.parseQuery(query);
		this._run(`UPDATE ${escapeId(table)} SET ${assignment} WHERE ${filter}`, updateFields.map((key) => row[key] ?? null));
	}
	async set(sel, update) {
		const { model, table, query } = sel;
		const { primary } = model, fields = model.availableFields();
		const updateFields = [...new Set(Object.keys(update).map((key) => {
			return Object.keys(fields).find((field) => field === key || key.startsWith(field + "."));
		}))];
		const primaryFields = makeArray(primary);
		if (query.$expr || hasSubquery(sel.query) || Object.values(update).some((x) => hasSubquery(x))) {
			const sel2 = this.database.select(table, query);
			sel2.tables[sel.ref] = sel2.tables[sel2.ref];
			delete sel2.tables[sel2.ref];
			sel2.ref = sel.ref;
			const project = mapValues(update, (value, key) => () => isEvalExpr(value) ? value : Eval3.literal(value, model.getType(key)));
			const upsert = (await sel2.project({
				...project,
				...Object.fromEntries(primaryFields.map((x) => [x, () => Eval3("", [sel.ref, x], sel2.model.getType(x))]))
			}).execute()).map((row) => ({
				...mapValues(update, (_, key) => getCell(row, key)),
				...Object.fromEntries(primaryFields.map((x) => [x, getCell(row, x)]))
			}));
			return this.database.upsert(table, upsert);
		} else {
			const data = await this.database.get(table, query);
			for (const row of data) this._update(sel, primaryFields, updateFields, update, row);
			return { matched: data.length };
		}
	}
	async setOne(sel, data) {
		const { model, table, query } = sel;
		const { primary } = model, fields = model.availableFields();
		const updateFields = [...new Set(Object.keys(data).map((key) => {
			return Object.keys(fields).find((field) => field === key || key.startsWith(field + "."));
		}))];
		const primaryFields = makeArray(primary);
		if (query.$expr || hasSubquery(sel.query) || Object.values(data).some((x) => hasSubquery(x))) {
			const sel2 = this.database.select(table, query);
			sel2.tables[sel.ref] = sel2.tables[sel2.ref];
			delete sel2.tables[sel2.ref];
			sel2.ref = sel.ref;
			const project = mapValues(data, (value, key) => () => isEvalExpr(value) ? value : Eval3.literal(value, model.getType(key)));
			const rawUpsert = await sel2.project({
				...project,
				...Object.fromEntries(primaryFields.map((x) => [x, () => Eval3("", [sel.ref, x], sel2.model.getType(x))]))
			}).limit(1).execute();
			if (!rawUpsert.length) return;
			const row = rawUpsert[0];
			const upsert = [{
				...mapValues(data, (_, key) => getCell(row, key)),
				...Object.fromEntries(primaryFields.map((x) => [x, getCell(row, x)]))
			}];
			await this.database.upsert(table, upsert);
			return (await this.database.get(table, pick(upsert[0], primaryFields)))[0];
		} else {
			const row = (await this.database.get(table, query))[0];
			if (!row) return;
			this._update(sel, primaryFields, updateFields, data, row);
			return (await this.database.get(table, pick(row, primaryFields)))[0];
		}
	}
	_create(table, data) {
		const model = this.model(table);
		data = this.sql.dump(data, model);
		const keys = Object.keys(data);
		const sql = `INSERT INTO ${escapeId(table)} (${this._joinKeys(keys)}) VALUES (${Array(keys.length).fill("?").join(", ")})`;
		return this._run(sql, keys.map((key) => data[key] ?? null), () => this._get(`SELECT last_insert_rowid() AS id`));
	}
	async create(sel, data) {
		const { model, table } = sel;
		const { id } = this._create(table, data);
		const { autoInc, primary } = model;
		if (!autoInc || Array.isArray(primary)) return data;
		return {
			...data,
			[primary]: id
		};
	}
	async upsert(sel, data, keys) {
		if (!data.length) return {};
		const { model, table, ref } = sel;
		const fields = model.availableFields();
		const result = {
			inserted: 0,
			matched: 0,
			modified: 0
		};
		const dataFields = [...new Set(Object.keys(Object.assign({}, ...data)).map((key) => {
			return Object.keys(fields).find((field) => field === key || key.startsWith(field + "."));
		}))];
		let updateFields = difference(dataFields, keys);
		if (!updateFields.length) updateFields = [dataFields[0]];
		const step = Math.floor(960 / keys.length);
		for (let i = 0; i < data.length; i += step) {
			const chunk = data.slice(i, i + step);
			const results = await this.database.get(table, { $or: chunk.map((item) => Object.fromEntries(keys.map((key) => [key, item[key]]))) });
			for (const item of chunk) {
				const row = results.find((row2) => {
					row2 = model.format(row2);
					return keys.every((key) => deepEqual(row2[key], item[key], true));
				});
				if (row) {
					this._update(sel, keys, updateFields, item, row);
					result.matched++;
				} else {
					this._create(table, executeUpdate(model.create(), item, ref));
					result.inserted++;
				}
			}
		}
		return result;
	}
	async withTransaction(callback) {
		return this._transactionTask = this._transactionTask.catch(() => {}).then(async () => {
			this._run("BEGIN TRANSACTION");
			try {
				await callback();
				this._run("COMMIT");
			} catch (error) {
				try {
					this._run("ROLLBACK");
				} catch {}
				throw error;
			}
		});
	}
	async getIndexes(table) {
		const indexes = this._all(`SELECT type,name,tbl_name,sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ?`, [table]);
		const result = [];
		for (const { name, sql } of indexes) result.push({
			name,
			unique: !sql || sql.toUpperCase().startsWith("CREATE UNIQUE"),
			keys: this._parseIndexDef(sql)
		});
		return result;
	}
	async createIndex(table, index) {
		const name = index.name ?? Object.entries(index.keys).map(([key, direction]) => `${key}_${direction ?? "asc"}`).join("+");
		const keyFields = Object.entries(index.keys).map(([key, direction]) => `${escapeId(key)} ${direction ?? "asc"}`).join(", ");
		await this._run(`create ${index.unique ? "UNIQUE" : ""} index ${escapeId(name)} ON ${escapeId(table)} (${keyFields})`);
	}
	async dropIndex(table, name) {
		await this._run(`DROP INDEX ${escapeId(name)}`);
	}
	_parseIndexDef(def) {
		if (!def) return {};
		try {
			const keys = {};
			def.match(/\((.*)\)/)[1].split(",").forEach((key) => {
				const [name, direction] = key.trim().split(" ");
				keys[name.startsWith("`") ? name.slice(1, -1) : name] = direction?.toLowerCase() === "desc" ? "desc" : "asc";
			});
			return keys;
		} catch {
			return {};
		}
	}
};
((SQLiteDriver2) => {
	SQLiteDriver2.Config = Schema.object({ path: Schema.string().role("path").required() }).i18n({
		"en-US": en_US_default,
		"zh-CN": zh_CN_default
	});
})(SQLiteDriver || (SQLiteDriver = {}));
var index_default = SQLiteDriver;
//#endregion
//#region src/plugin/internal/service/database/index.ts
var database_exports = /* @__PURE__ */ __exportAll({
	apply: () => apply$2,
	name: () => name$12
});
var name$12 = "database";
/**
* `ctx.database` for the plugins: one SQLite file in the instance directory, up from the start, whichever account
* logs in or none. The QQ account keeps its own tables in a database of its own (builtin:nt-protocol).
*/
function apply$2(ctx) {
	const file = configPaths.database();
	mkdirSync(path.dirname(file), { recursive: true });
	ctx.plugin(index_default$1);
	ctx.plugin(index_default, { path: pathToFileURL(file).href });
}
//#endregion
//#region src/plugin/internal/service/database/builtin.ts
var builtin$3 = {
	name: "builtin:database",
	title: "数据库",
	plugin: database_exports,
	core: true,
	manifest: {
		category: "service",
		icon: "database",
		service: {
			implements: ["database", "model"],
			labels: { database: "数据库" }
		},
		description: {
			zh: "插件的数据库：实例目录下的一个 SQLite 文件，不用登录就有，所有账号共用",
			en: "The plugins' database: one SQLite file in the instance directory, there without a login and shared by every account"
		}
	}
};
//#endregion
//#region src/plugin/internal/tool/market/builtin.ts
var builtin$2 = {
	name: "builtin:market",
	title: "插件市场",
	plugin: market_exports,
	config: marketSettings,
	manifest: {
		category: "tool",
		icon: "store",
		description: {
			zh: "在 WebUI 里浏览市场目录、安装、更新和卸载收录的 npm 插件",
			en: "Browse the market catalog and install, update or remove listed npm plugins in the WebUI"
		}
	}
};
//#endregion
//#region src/plugin/internal/service/proxy/index.ts
var proxy_exports = /* @__PURE__ */ __exportAll({
	Config: () => Config,
	DEFAULT_TEST_URL: () => DEFAULT_TEST_URL,
	ProxyTestRoutes: () => ProxyTestRoutes,
	apply: () => apply$1,
	createProxyRoutes: () => createProxyRoutes,
	isLocal: () => isLocal,
	name: () => name$11
});
/** Answers 204 when it is reachable: the usual test that a proxy gets out */
var DEFAULT_TEST_URL = "https://www.google.com/generate_204";
/** Loopback and private-network hosts: a proxy elsewhere cannot reach them, so the address set here skips them */
function isLocal(url) {
	const host = url.hostname.replace(/^\[|\]$/g, "");
	if (host === "localhost" || host.endsWith(".localhost") || host === "::1") return true;
	const ip = host.split(".").map(Number);
	if (ip.length !== 4 || ip.some((part) => !Number.isInteger(part))) return false;
	const [a, b] = ip;
	return a === 127 || a === 10 || a === 172 && b >= 16 && b < 32 || a === 192 && b === 168 || a === 169 && b === 254;
}
function withoutPassword(url) {
	const parsed = new URL(url);
	if (parsed.password) parsed.password = "***";
	return parsed.href.replace(/\/$/, "");
}
/** "fetch failed" says nothing: the reason is down its cause chain (ECONNREFUSED, a refused CONNECT...) */
function reasonOf(error) {
	const messages = [];
	for (let cause = error; cause; cause = cause.cause) {
		const text = cause.code && !cause.message?.includes(cause.code) ? `${cause.message} (${cause.code})` : cause.message;
		if (text) messages.push(text);
	}
	return messages.at(-1) ?? String(error);
}
/**
* The settings page's test, with the address its form holds, saved or not. It sets up that proxy itself rather
* than going through the entry, so an address can be tried before the entry is switched on, and a local test
* address goes through it too.
*/
function createProxyRoutes() {
	const routes = new Hono();
	routes.post("/proxy/test", async (c) => {
		const body = await c.req.json().catch(() => ({}));
		const target = typeof body.url === "string" && body.url.trim() ? body.url.trim() : DEFAULT_TEST_URL;
		if (!/^https?:\/\//.test(target)) return c.json({
			success: false,
			message: "测试地址要以 http:// 或 https:// 开头"
		}, 400);
		const address = typeof body.proxyAgent === "string" ? body.proxyAgent.trim() : "";
		const problem = proxyUrlProblem(address);
		if (problem) return c.json({
			success: false,
			message: `代理地址${problem}`
		}, 400);
		const agent = address ? new ProxyAgent(address) : void 0;
		const proxy = address ? withoutPassword(address) : "";
		const started = Date.now();
		try {
			const response = await fetch(target, {
				redirect: "manual",
				signal: AbortSignal.timeout(15e3),
				dispatcher: agent
			});
			await response.body?.cancel();
			return c.json({
				success: true,
				data: {
					ok: true,
					status: response.status,
					latency: Date.now() - started,
					proxy
				}
			});
		} catch (e) {
			return c.json({
				success: true,
				data: {
					ok: false,
					error: reasonOf(e),
					latency: Date.now() - started,
					proxy
				}
			});
		} finally {
			agent?.close().catch(() => {});
		}
	});
	return routes;
}
/** The standby part of builtin:proxy: the settings page tries an address before the entry is switched on */
var ProxyTestRoutes = {
	name: "webui-proxy-routes",
	inject: ["webuiServer"],
	apply(ctx) {
		ctx.webuiServer.route("/api/proxy", new Hono().route("/api", createProxyRoutes()));
	}
};
var name$11 = "proxy";
var Config = ProxySchema;
/**
* Puts a proxy into the requests of `ctx.http`: the one a request names (`proxyAgent`, `''` for none), else the
* address set here. Plain fetch() never passes here, so the bot's own connections stay direct. undici's ProxyAgent
* covers http, https and socks5 proxies; one per address, so connections to a proxy are reused.
*/
function apply$1(ctx, config) {
	const agents = /* @__PURE__ */ new Map();
	const addressOf = (url, http) => {
		const address = http.proxyAgent ?? (isLocal(url) ? "" : config.proxyAgent);
		if (!address) return "";
		if (typeof address !== "string" || proxyUrlProblem(address)) throw new Error("Invalid proxy address");
		try {
			const parsed = new URL(address);
			decodeURIComponent(parsed.username);
			decodeURIComponent(parsed.password);
		} catch {
			throw new Error("Invalid proxy address");
		}
		return address;
	};
	ctx.effect(() => () => {
		for (const agent of agents.values()) agent.close().catch(() => {});
		agents.clear();
	});
	ctx.on("http/proxy", (url, proxy, http) => {
		proxy.url = addressOf(url, http);
	});
	ctx.on("http/fetch-init", (url, init, http) => {
		const address = addressOf(url, http);
		if (!address) return;
		let agent = agents.get(address);
		if (!agent) agents.set(address, agent = new ProxyAgent(address));
		init.dispatcher = agent;
	});
}
//#endregion
//#region src/plugin/internal/service/proxy/builtin.ts
var builtin$1 = {
	name: "builtin:proxy",
	title: "代理",
	plugin: proxy_exports,
	standby: ProxyTestRoutes,
	config: proxySettings,
	manifest: {
		category: "service",
		icon: "globe",
		description: {
			zh: "插件访问外网用的代理（http / socks5），比如 AI 网关连 OpenAI。只管插件经 ctx.http 发的请求，Bot 自己登录、收发图片都直连",
			en: "The proxy (http / socks5) for what plugins send through ctx.http, e.g. the AI gateway calling OpenAI. The bot itself connects directly"
		}
	}
};
//#endregion
//#region src/plugin/internal/tool/message-order/index.ts
var message_order_exports = /* @__PURE__ */ __exportAll({
	apply: () => apply,
	inject: () => inject,
	name: () => name$10
});
var name$10 = "builtin:message-order";
var inject = ["webuiServer"];
/** The editor lives in client/. The host continues enforcing the saved order when this tool is disabled. */
function apply() {}
//#endregion
//#region src/plugin/internal/tool/message-order/builtin.ts
var builtin = {
	name: "builtin:message-order",
	title: "消息处理顺序",
	plugin: message_order_exports,
	manifest: {
		category: "tool",
		icon: "messages-square",
		description: {
			zh: "调整消息经过各插件的先后顺序",
			en: "Arrange the order in which plugins process incoming messages"
		}
	}
};
//#endregion
//#region src/plugin/internal/runtime-imports.ts
registerBuiltinRuntime({
	"common/configPaths.ts": configPaths_exports,
	"common/globalVars.ts": globalVars_exports,
	"common/image-size/lib/index.ts": lib_exports,
	"common/instance.ts": instance_exports,
	"common/logger.ts": logger_exports,
	"common/platform.ts": platform_exports,
	"common/utils/audio.ts": audio_exports,
	"common/utils/audioFormat.ts": audioFormat_exports,
	"common/utils/environment.ts": environment_exports,
	"common/utils/port.ts": port_exports,
	"main/config/index.ts": config_exports,
	"main/config/legacyConfig.ts": legacyConfig_exports,
	"main/config/validate.ts": validate_exports,
	"main/log.ts": log_exports,
	"main/manager/protocol.ts": protocol_exports,
	"plugin/host/index.ts": host_exports,
	"plugin/host/manifest.ts": manifest_exports,
	"plugin/host/renamed.ts": renamed_exports,
	"plugin/host/resolve-hook.ts": resolve_hook_exports,
	"plugin/host/shared-packages.ts": shared_packages_exports,
	"plugin/internal/adapter/adapterEntry.ts": adapterEntry_exports,
	"plugin/internal/adapter/settingsTemplate.ts": settingsTemplate_exports,
	"universal/fallback.ts": fallback_exports,
	"version.ts": version_exports
});
//#endregion
//#region src/plugin/internal/index.ts
var packagesByEntry = new Map([
	{
		name: "@luckylillia-dev/plugin-webui",
		version: "1.0.0",
		type: "module",
		description: "This web interface itself: plugin management, the sidebar and the slots other plugins hang their pages and API on",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/service/webui"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "service",
			"icon": "globe",
			"service": { "implements": ["webuiServer"] },
			"description": {
				"zh": "这个网页界面本身：插件管理、侧边栏和插槽，别的插件的页面和接口都挂在它上面",
				"en": "This web interface itself: plugin management, the sidebar and the slots other plugins hang their pages and API on"
			},
			"title": "页面设置",
			"builtin": {
				"entry": "builtin:webui",
				"abi": 1
			}
		}
	},
	{
		name: "@luckylillia-dev/plugin-dashboard",
		version: "1.0.0",
		type: "module",
		description: "The front page: uptime and resource usage of LLBot and the machine, and the cards other plugins put there",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/tool/dashboard"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "tool",
			"icon": "layout-dashboard",
			"description": {
				"zh": "首页：运行时间、LLBot 和系统的资源占用，别的插件也往这里放卡片",
				"en": "The front page: uptime and resource usage of LLBot and the machine, and the cards other plugins put there"
			},
			"title": "状态面板",
			"builtin": {
				"entry": "builtin:dashboard",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	},
	{
		name: "@luckylillia-dev/plugin-logs",
		version: "1.0.0",
		type: "module",
		description: "Live logs in the WebUI",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/tool/logs"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "tool",
			"icon": "scroll-text",
			"description": {
				"zh": "在 WebUI 里实时看日志",
				"en": "Live logs in the WebUI"
			},
			"title": "日志",
			"builtin": {
				"entry": "builtin:logs",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	},
	{
		name: "@luckylillia-dev/plugin-satori",
		version: "1.0.0",
		type: "module",
		description: "Supports all protocol backends through Satori",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/adapter/satori"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "adapter",
			"icon": "cpu",
			"service": { "implements": ["satori"] },
			"description": {
				"zh": "支持全部协议端的 Satori 适配器",
				"en": "Supports all protocol backends through Satori"
			},
			"launch": [
				{
					"field": "host",
					"arg": "--satori-host",
					"env": "SATORI_HOST"
				},
				{
					"field": "port",
					"arg": "--satori-port",
					"env": "SATORI_PORT"
				},
				{
					"field": "token",
					"arg": "--satori-token",
					"env": "SATORI_TOKEN"
				}
			],
			"title": "Satori",
			"builtin": {
				"entry": "builtin:satori",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	},
	{
		name: "@luckylillia-dev/plugin-qq-official",
		version: "1.0.0",
		type: "module",
		description: "Runs a QQ open platform bot (AppID login) that plugins can chat through as well",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/protocol/qq-official"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "protocol",
			"icon": "bot",
			"description": {
				"zh": "接入 QQ 开放平台的官方机器人（AppID 登录），插件同样能在它上面收发消息",
				"en": "Runs a QQ open platform bot (AppID login) that plugins can chat through as well"
			},
			"title": "QQ 官方机器人",
			"builtin": {
				"entry": "builtin:qq-official",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	},
	{
		name: "@luckylillia-dev/plugin-commands",
		version: "1.0.0",
		type: "module",
		description: "Manage command prefixes, aliases and permissions, view all commands and conflicts, and synchronize QQ official bot command menus",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/service/commands"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "service",
			"icon": "terminal",
			"service": {
				"implements": ["commands"],
				"labels": { "commands": "指令" }
			},
			"description": {
				"zh": "管理指令前缀、别名和使用权限，查看全部指令及重名提示；同步 QQ 官方机器人的指令菜单",
				"en": "Manage command prefixes, aliases and permissions, view all commands and conflicts, and synchronize QQ official bot command menus"
			},
			"title": "指令",
			"builtin": {
				"entry": "builtin:commands",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	},
	{
		name: "@luckylillia-dev/plugin-database",
		version: "1.0.0",
		type: "module",
		description: "The plugins' database: one SQLite file in the instance directory, there without a login and shared by every account",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/service/database"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "service",
			"icon": "database",
			"service": {
				"implements": ["database", "model"],
				"labels": { "database": "数据库" }
			},
			"description": {
				"zh": "插件的数据库：实例目录下的一个 SQLite 文件，不用登录就有，所有账号共用",
				"en": "The plugins' database: one SQLite file in the instance directory, there without a login and shared by every account"
			},
			"title": "数据库",
			"builtin": {
				"entry": "builtin:database",
				"abi": 1
			}
		}
	},
	{
		name: "@luckylillia-dev/plugin-market",
		version: "1.0.0",
		type: "module",
		description: "Browse the market catalog and install, update or remove listed npm plugins in the WebUI",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/tool/market"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "tool",
			"icon": "store",
			"description": {
				"zh": "在 WebUI 里浏览市场目录、安装、更新和卸载收录的 npm 插件",
				"en": "Browse the market catalog and install, update or remove listed npm plugins in the WebUI"
			},
			"title": "插件市场",
			"builtin": {
				"entry": "builtin:market",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	},
	{
		name: "@luckylillia-dev/plugin-proxy",
		version: "1.0.0",
		type: "module",
		description: "The proxy (http / socks5) for what plugins send through ctx.http, e.g. the AI gateway calling OpenAI. The bot itself connects directly",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/service/proxy"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "service",
			"icon": "globe",
			"description": {
				"zh": "插件访问外网用的代理（http / socks5），比如 AI 网关连 OpenAI。只管插件经 ctx.http 发的请求，Bot 自己登录、收发图片都直连",
				"en": "The proxy (http / socks5) for what plugins send through ctx.http, e.g. the AI gateway calling OpenAI. The bot itself connects directly"
			},
			"title": "代理",
			"builtin": {
				"entry": "builtin:proxy",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	},
	{
		name: "@luckylillia-dev/plugin-message-order",
		version: "1.0.0",
		type: "module",
		description: "Arrange the order in which plugins process incoming messages",
		main: "./lib/index.js",
		files: ["lib"],
		author: {
			"name": "LLOneBot",
			"url": "https://github.com/LLOneBot"
		},
		license: "GPL-2.0",
		repository: {
			"type": "git",
			"url": "git+https://github.com/LLOneBot/LuckyLillia.Bot.git",
			"directory": "src/plugin/internal/tool/message-order"
		},
		engines: { "node": ">=22.15" },
		peerDependencies: { "@luckylillia-dev/plugin-sdk": "^1.0.0" },
		llbot: {
			"category": "tool",
			"icon": "messages-square",
			"description": {
				"zh": "调整消息经过各插件的先后顺序",
				"en": "Arrange the order in which plugins process incoming messages"
			},
			"title": "消息处理顺序",
			"builtin": {
				"entry": "builtin:message-order",
				"abi": 1
			},
			"webui": "./lib/client/index.js"
		}
	}
].map((pkg) => [pkg.llbot.builtin.entry, pkg]));
/**
* The builtin entries, each defined next to its code in `<category>/<name>/builtin.ts`: the category is the one its
* manifest gives (the plugin page's grouping), the name the entry's (`builtin:<name>`). The order is the one new
* entries get in plugins.json.
*/
var builtinPlugins = [
	builtin$9,
	builtin$8,
	builtin$7,
	builtin$6,
	builtin$5,
	builtin$4,
	builtin$3,
	builtin$2,
	builtin$1,
	builtin
].map((builtin) => {
	const pkg = packagesByEntry.get(builtin.name);
	if (!pkg) throw new Error("Builtin has no npm package: " + builtin.name);
	return {
		...builtin,
		npm: {
			name: pkg.name,
			version: pkg.version,
			abi: pkg.llbot.builtin.abi
		}
	};
});
//#endregion
//#region src/main/main.ts
function applyLogLevel(ctx) {
	const level = getLogLevel();
	ctx.logger.exporters.forEach((exp) => {
		exp.levels = {
			...exp.levels,
			default: level
		};
	});
}
async function onLoad() {
	if (!existsSync(LOG_DIR)) mkdirSync(LOG_DIR, { recursive: true });
	if (!existsSync(TEMP_DIR)) mkdirSync(TEMP_DIR, { recursive: true });
	const pluginDir = path.join(DATA_DIR, "plugins");
	if (!existsSync(pluginDir)) mkdirSync(pluginDir, { recursive: true });
	const ctx = new Context();
	installFFmpegBridge(ctx);
	const stop = installHostLifecycle(() => ctx.fiber.dispose(), (error) => getLogger("main").error(error));
	await ctx.plugin(Log);
	await ctx.plugin(browser_default, { levels: { default: getLogLevel() } });
	bindLoggerFactory((name) => ctx.logger(name));
	const startupFailed = async (error) => {
		ctx.logger("main").error(startupPluginError(error));
		process.exitCode = 1;
		try {
			await stop();
		} catch (disposeError) {
			getLogger("main").error(disposeError);
		}
		process.exit(1);
	};
	let requestedPlugins;
	let requestedConfigs;
	try {
		requestedPlugins = startupPluginNames();
		requestedConfigs = startupPluginConfigs();
	} catch (error) {
		return startupFailed(error);
	}
	migrateToInstances(ctx.logger("config"));
	let instance;
	try {
		instance = currentInstance();
		await lockInstance(instance.name);
		migrateRenamedPackages(ctx.logger("config"));
		migrateWebuiToken(ctx.logger("config"), instance.name);
		liftBuiltinSettings(ctx.logger("config"));
		renameNativeQQSettings(ctx.logger("config"));
		migrateExtractedPlugins(ctx.logger("config"));
		migrateNTQQMessaging(ctx.logger("config"));
	} catch (e) {
		ctx.logger("main").error(e.message);
		process.exit(1);
	}
	ctx.logger("main").info(`实例 ${instance.name}（${instance.reason}），配置在 ${configPaths.instance()}`);
	await ctx.plugin(index_default$2);
	ctx.plugin(HttpService);
	ctx.plugin(Config$3);
	ctx.plugin(BotsService);
	const plugins = ctx.plugin(PluginService, {
		file: configPaths.plugins(),
		dataDir: configPaths.pluginData(),
		hostDataDir: configPaths.sharedPluginData(),
		roots: [pluginDir, ...getPluginDirs().map((dir) => path.resolve(dir))],
		hmr: isPluginHmr(),
		builtins: builtinPlugins,
		trust: true
	});
	ctx.plugin(coreUpdate_exports);
	ctx.inject(["config"], (ctx) => {
		ctx.logger.info(`LLBot ${version$10}`);
		ctx.logger.info(redactStartupArgv(process.argv));
		const config = ctx.config.get();
		setConfigLogLevel(config.logLevel);
		applyLogLevel(ctx);
		ctx.on("llob/config-updated", (c) => {
			setConfigLogLevel(c.logLevel);
			applyLogLevel(ctx);
		});
		ctx.config.listenChange((c) => {
			ctx.parallel("llob/config-updated", c);
		});
		ctx.parallel("llob/config-updated", config);
	});
	try {
		await plugins;
		const warn = (message) => ctx.logger("startup-plugins").warn(message);
		const sources = pluginLaunchSources(ctx);
		const declared = startupLaunchSettings(sources, process.argv, warn);
		const known = new Set(sources.map((source) => source.target));
		const installedLaunch = (packages) => startupLaunchSettings(pluginLaunchSources(ctx).filter((source) => packages.includes(source.target) && !known.has(source.target)), process.argv, warn);
		await startRequestedPlugins(ctx, requestedPlugins, void 0, [...declared, ...requestedConfigs], installedLaunch);
	} catch (error) {
		return startupFailed(error);
	}
	process.on("unhandledRejection", (reason) => {
		ctx.logger.error("[unhandledRejection]", reason);
	});
	process.on("uncaughtException", (err) => {
		ctx.logger.error("[uncaughtException]", err);
	});
}
onLoad().catch((e) => getLogger("main").error(e));
//#endregion
export {};

//# sourceMappingURL=llbot-core.js.map