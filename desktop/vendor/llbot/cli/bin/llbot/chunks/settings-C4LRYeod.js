import { a as FAILED_RUNTIME_DIR_NAME, d as runtimeDir, l as dataDirOf, m as compareVersions, n as isSupervised, o as RELEASE_NAMES, p as satisfies, r as parentPidOf, u as inContainer } from "./restart-Eq1NDyo6.js";
import { createRequire } from "node:module";
import fs, { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as os$1 from "node:os";
import { hostname, tmpdir } from "node:os";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs$1, { existsSync as existsSync$1 } from "fs";
import { deepEqual } from "cosmokit";
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat as stat$1, unlink, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import net from "node:net";
import Schema from "schemastery";
//#region \0rolldown/runtime.js
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod), cb = null), mod.exports);
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
		key = keys[i];
		if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
			get: ((k) => from[k]).bind(null, key),
			enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
		});
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));
var __require = /* #__PURE__ */ (() => createRequire(import.meta.url))();
//#endregion
//#region src/common/dataDir.ts
function resolveOverride(env, key, cwd) {
	const override = env[key]?.trim();
	return override ? path.resolve(cwd, override) : void 0;
}
/** Bot data directory: `LLBOT_DATA_DIR` if set, otherwise `<cwd>/data`. */
function resolveDataDir(cwd = process.cwd(), env = process.env) {
	return resolveOverride(env, "LLBOT_DATA_DIR", cwd) ?? path.resolve(cwd, "data");
}
function resolveTempDir(cwd = process.cwd(), env = process.env) {
	return resolveOverride(env, "LLBOT_TEMP_DIR", cwd) ?? path.join(resolveDataDir(cwd, env), "temp");
}
function resolveLogDir(cwd = process.cwd(), env = process.env) {
	return resolveOverride(env, "LLBOT_LOG_DIR", cwd) ?? path.join(resolveDataDir(cwd, env), "logs");
}
function resolveStateDir(cwd = process.cwd(), env = process.env) {
	return resolveOverride(env, "LLBOT_STATE_DIR", cwd) ?? path.join(resolveDataDir(cwd, env), "state");
}
/**
* A writable temp directory. On Android `/tmp` does not exist and rootfs is read-only; when the launcher
* does not set `TMPDIR`/`TMP`/`TEMP`, Node's `os.tmpdir()` falls back to `/tmp`, so use the bot's temp dir instead.
*/
function writableTmpDir(env = process.env, platform = process.platform, cwd = process.cwd()) {
	if (platform === "android" && !env.TMPDIR && !env.TMP && !env.TEMP) return resolveTempDir(cwd, env);
	return tmpdir();
}
//#endregion
//#region src/common/globalVars.ts
var globalVars_exports = /* @__PURE__ */ __exportAll({
	DATA_DIR: () => DATA_DIR,
	LOG_DIR: () => LOG_DIR,
	STATE_DIR: () => STATE_DIR,
	TEMP_DIR: () => TEMP_DIR,
	getFixedDataDir: () => getFixedDataDir
});
var DATA_DIR = resolveDataDir();
if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
var TEMP_DIR = resolveTempDir();
var LOG_DIR = resolveLogDir();
/** The bot's private files: locks. Not for hand edits. */
var STATE_DIR = resolveStateDir();
function getFixedDataDir() {
	let dataDir = "";
	if (process.platform === "win32") dataDir = path.join(process.env["LOCALAPPDATA"], "llonebot");
	else {
		let home = "";
		try {
			home = os$1.homedir();
		} catch {
			home = "";
		}
		if (!home || process.platform === "android" && home === "/" && !process.env.HOME) dataDir = DATA_DIR;
		else dataDir = path.join(home, ".llonebot");
	}
	if (!fs$1.existsSync(dataDir)) try {
		fs$1.mkdirSync(dataDir, { recursive: true });
	} catch (e) {}
	return dataDir;
}
//#endregion
//#region src/common/utils/environment.ts
var environment_exports = /* @__PURE__ */ __exportAll({
	getInstanceArg: () => getInstanceArg,
	getPluginDirs: () => getPluginDirs,
	isDevMode: () => isDevMode,
	isDockerEnvironment: () => isDockerEnvironment,
	isPluginHmr: () => isPluginHmr
});
function isDockerEnvironment() {
	try {
		return existsSync$1("/.dockerenv");
	} catch {
		return false;
	}
}
/**
* `--dev`: run against a local manager -- loads the development native bundle and reads data/auth_token.dev.txt.
* argv only, no env fallback: a stray variable on a deployment must never switch it on.
*/
function isDevMode(argv = process.argv) {
	return argv.includes("--dev");
}
/** Extra plugin roots besides data/plugins: `--plugin-dir <path>`, repeatable. */
function getPluginDirs(argv = process.argv) {
	const dirs = [];
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const next = argv[i + 1] && !argv[i + 1].startsWith("-") ? argv[i + 1] : void 0;
		if (a === "--plugin-dir") {
			if (next) dirs.push(next);
		} else if (a.startsWith("--plugin-dir=")) {
			const v = a.slice(13);
			if (v) dirs.push(v);
		}
	}
	return dirs;
}
/** `--instance <name>` / `--instance=<name>`, else `LLBOT_INSTANCE`. Resolved against data/ in common/instance.ts. */
function getInstanceArg(argv = process.argv, env = process.env) {
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--instance" && argv[i + 1] && !argv[i + 1].startsWith("-")) return argv[i + 1];
		if (a.startsWith("--instance=")) return a.slice(11) || void 0;
	}
	return env.LLBOT_INSTANCE || void 0;
}
/** `--plugin-hmr`: watch the plugin roots and hot-reload a package when its files change. */
function isPluginHmr(argv = process.argv) {
	return argv.includes("--plugin-hmr");
}
//#endregion
//#region src/common/instanceName.ts
/** The default instance: always there, made by the first start */
var DEFAULT_INSTANCE = "default";
var INSTANCE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
function isValidInstanceName(name) {
	return INSTANCE_NAME.test(name);
}
var INVALID_INSTANCE_NAME = "实例名只能用字母、数字、_ 和 -，以字母或数字开头，最长 64 个字符";
//#endregion
//#region src/common/instance.ts
var instance_exports = /* @__PURE__ */ __exportAll({
	DEFAULT_INSTANCE: () => DEFAULT_INSTANCE,
	currentInstance: () => currentInstance,
	instancesDir: () => instancesDir,
	isValidInstanceName: () => isValidInstanceName,
	resolveInstance: () => resolveInstance
});
function instancesDir() {
	return path.join(DATA_DIR, "instances");
}
/** --instance, else LLBOT_INSTANCE, else default. See config-storage §4. */
function resolveInstance(argv = process.argv, env = process.env) {
	const fromArgv = getInstanceArg(argv, {});
	const requested = fromArgv ?? getInstanceArg([], env);
	if (requested !== void 0) {
		if (!isValidInstanceName(requested)) throw new Error(`实例名 "${requested}" 不合法：${INVALID_INSTANCE_NAME}`);
		return {
			name: requested,
			reason: fromArgv !== void 0 ? "--instance" : "LLBOT_INSTANCE"
		};
	}
	return {
		name: DEFAULT_INSTANCE,
		reason: "默认实例"
	};
}
var current;
/** The instance this process runs, fixed on first use. main.ts makes that first use after the startup migration. */
function currentInstance() {
	return current ??= resolveInstance();
}
//#endregion
//#region src/common/configPaths.ts
var configPaths_exports = /* @__PURE__ */ __exportAll({
	INSTANCE_FILES: () => INSTANCE_FILES,
	LEGACY_ACCOUNT_FILE: () => LEGACY_ACCOUNT_FILE,
	configPaths: () => configPaths,
	legacyPaths: () => legacyPaths
});
/** What an instance directory holds (docs/config-storage.md §3). */
var INSTANCE_FILES = {
	/** The bot's own settings: log, logLevel, ffmpeg, webui, ... */
	settings: "settings.json",
	plugins: "plugins.json",
	email: "email.json",
	pluginData: "plugin-data",
	/** The plugins' database (builtin:database); the QQ account's own tables are per account under data/database/ */
	database: "database.db"
};
var configPaths = {
	instance: (name = currentInstance().name) => path.join(instancesDir(), name),
	settings: (name) => path.join(configPaths.instance(name), INSTANCE_FILES.settings),
	plugins: (name) => path.join(configPaths.instance(name), INSTANCE_FILES.plugins),
	email: (name) => path.join(configPaths.instance(name), INSTANCE_FILES.email),
	/** Shared WebUI login password at data/webui_token.txt (used by both the unified manager and standalone mode). */
	webuiToken: () => path.join(DATA_DIR, "webui_token.txt"),
	/** Cross-instance plugin data root at data/plugin-data/ (ctx.storage.dir('host')). */
	sharedPluginData: () => path.join(DATA_DIR, "plugin-data"),
	pluginData: (name) => path.join(configPaths.instance(name), INSTANCE_FILES.pluginData),
	database: (name) => path.join(configPaths.instance(name), INSTANCE_FILES.database)
};
/** Where things lived before instances: read once by the startup migration, then renamed to *.bak. */
var legacyPaths = {
	account: (uin) => path.join(DATA_DIR, `config_${uin}.json`),
	email: () => path.join(DATA_DIR, "email_config.json"),
	/** The unreleased data/config/{global,accounts/<uin>}/ layout. */
	configDir: () => path.join(DATA_DIR, "config"),
	/** The plugin entries before data/config/, from early in this branch. */
	pluginsFile: () => path.join(DATA_DIR, "plugins.json"),
	pluginData: () => path.join(DATA_DIR, "plugin-data")
};
var LEGACY_ACCOUNT_FILE = /^config_(\d+)\.json$/;
//#endregion
//#region node_modules/json5/dist/index.js
var require_dist = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	(function(global, factory) {
		typeof exports === "object" && typeof module !== "undefined" ? module.exports = factory() : typeof define === "function" && define.amd ? define(factory) : global.JSON5 = factory();
	})(exports, (function() {
		"use strict";
		function createCommonjsModule(fn, module$1) {
			return module$1 = { exports: {} }, fn(module$1, module$1.exports), module$1.exports;
		}
		var _global = createCommonjsModule(function(module$2) {
			var global = module$2.exports = typeof window != "undefined" && window.Math == Math ? window : typeof self != "undefined" && self.Math == Math ? self : Function("return this")();
			if (typeof __g == "number") __g = global;
		});
		var _core = createCommonjsModule(function(module$3) {
			var core = module$3.exports = { version: "2.6.5" };
			if (typeof __e == "number") __e = core;
		});
		_core.version;
		var _isObject = function(it) {
			return typeof it === "object" ? it !== null : typeof it === "function";
		};
		var _anObject = function(it) {
			if (!_isObject(it)) throw TypeError(it + " is not an object!");
			return it;
		};
		var _fails = function(exec) {
			try {
				return !!exec();
			} catch (e) {
				return true;
			}
		};
		var _descriptors = !_fails(function() {
			return Object.defineProperty({}, "a", { get: function() {
				return 7;
			} }).a != 7;
		});
		var document = _global.document;
		var is = _isObject(document) && _isObject(document.createElement);
		var _domCreate = function(it) {
			return is ? document.createElement(it) : {};
		};
		var _ie8DomDefine = !_descriptors && !_fails(function() {
			return Object.defineProperty(_domCreate("div"), "a", { get: function() {
				return 7;
			} }).a != 7;
		});
		var _toPrimitive = function(it, S) {
			if (!_isObject(it)) return it;
			var fn, val;
			if (S && typeof (fn = it.toString) == "function" && !_isObject(val = fn.call(it))) return val;
			if (typeof (fn = it.valueOf) == "function" && !_isObject(val = fn.call(it))) return val;
			if (!S && typeof (fn = it.toString) == "function" && !_isObject(val = fn.call(it))) return val;
			throw TypeError("Can't convert object to primitive value");
		};
		var dP = Object.defineProperty;
		var _objectDp = { f: _descriptors ? Object.defineProperty : function defineProperty(O, P, Attributes) {
			_anObject(O);
			P = _toPrimitive(P, true);
			_anObject(Attributes);
			if (_ie8DomDefine) try {
				return dP(O, P, Attributes);
			} catch (e) {}
			if ("get" in Attributes || "set" in Attributes) throw TypeError("Accessors not supported!");
			if ("value" in Attributes) O[P] = Attributes.value;
			return O;
		} };
		var _propertyDesc = function(bitmap, value) {
			return {
				enumerable: !(bitmap & 1),
				configurable: !(bitmap & 2),
				writable: !(bitmap & 4),
				value
			};
		};
		var _hide = _descriptors ? function(object, key, value) {
			return _objectDp.f(object, key, _propertyDesc(1, value));
		} : function(object, key, value) {
			object[key] = value;
			return object;
		};
		var hasOwnProperty = {}.hasOwnProperty;
		var _has = function(it, key) {
			return hasOwnProperty.call(it, key);
		};
		var id = 0;
		var px = Math.random();
		var _uid = function(key) {
			return "Symbol(".concat(key === void 0 ? "" : key, ")_", (++id + px).toString(36));
		};
		var _library = false;
		var _functionToString = createCommonjsModule(function(module$4) {
			var SHARED = "__core-js_shared__";
			var store = _global[SHARED] || (_global[SHARED] = {});
			(module$4.exports = function(key, value) {
				return store[key] || (store[key] = value !== void 0 ? value : {});
			})("versions", []).push({
				version: _core.version,
				mode: _library ? "pure" : "global",
				copyright: "© 2019 Denis Pushkarev (zloirock.ru)"
			});
		})("native-function-to-string", Function.toString);
		var _redefine = createCommonjsModule(function(module$5) {
			var SRC = _uid("src");
			var TO_STRING = "toString";
			var TPL = ("" + _functionToString).split(TO_STRING);
			_core.inspectSource = function(it) {
				return _functionToString.call(it);
			};
			(module$5.exports = function(O, key, val, safe) {
				var isFunction = typeof val == "function";
				if (isFunction) _has(val, "name") || _hide(val, "name", key);
				if (O[key] === val) return;
				if (isFunction) _has(val, SRC) || _hide(val, SRC, O[key] ? "" + O[key] : TPL.join(String(key)));
				if (O === _global) O[key] = val;
				else if (!safe) {
					delete O[key];
					_hide(O, key, val);
				} else if (O[key]) O[key] = val;
				else _hide(O, key, val);
			})(Function.prototype, TO_STRING, function toString() {
				return typeof this == "function" && this[SRC] || _functionToString.call(this);
			});
		});
		var _aFunction = function(it) {
			if (typeof it != "function") throw TypeError(it + " is not a function!");
			return it;
		};
		var _ctx = function(fn, that, length) {
			_aFunction(fn);
			if (that === void 0) return fn;
			switch (length) {
				case 1: return function(a) {
					return fn.call(that, a);
				};
				case 2: return function(a, b) {
					return fn.call(that, a, b);
				};
				case 3: return function(a, b, c) {
					return fn.call(that, a, b, c);
				};
			}
			return function() {
				return fn.apply(that, arguments);
			};
		};
		var PROTOTYPE = "prototype";
		var $export = function(type, name, source) {
			var IS_FORCED = type & $export.F;
			var IS_GLOBAL = type & $export.G;
			var IS_STATIC = type & $export.S;
			var IS_PROTO = type & $export.P;
			var IS_BIND = type & $export.B;
			var target = IS_GLOBAL ? _global : IS_STATIC ? _global[name] || (_global[name] = {}) : (_global[name] || {})[PROTOTYPE];
			var exports$1 = IS_GLOBAL ? _core : _core[name] || (_core[name] = {});
			var expProto = exports$1[PROTOTYPE] || (exports$1[PROTOTYPE] = {});
			var key, own, out, exp;
			if (IS_GLOBAL) source = name;
			for (key in source) {
				own = !IS_FORCED && target && target[key] !== void 0;
				out = (own ? target : source)[key];
				exp = IS_BIND && own ? _ctx(out, _global) : IS_PROTO && typeof out == "function" ? _ctx(Function.call, out) : out;
				if (target) _redefine(target, key, out, type & $export.U);
				if (exports$1[key] != out) _hide(exports$1, key, exp);
				if (IS_PROTO && expProto[key] != out) expProto[key] = out;
			}
		};
		_global.core = _core;
		$export.F = 1;
		$export.G = 2;
		$export.S = 4;
		$export.P = 8;
		$export.B = 16;
		$export.W = 32;
		$export.U = 64;
		$export.R = 128;
		var _export = $export;
		var ceil = Math.ceil;
		var floor = Math.floor;
		var _toInteger = function(it) {
			return isNaN(it = +it) ? 0 : (it > 0 ? floor : ceil)(it);
		};
		var _defined = function(it) {
			if (it == void 0) throw TypeError("Can't call method on  " + it);
			return it;
		};
		var _stringAt = function(TO_STRING) {
			return function(that, pos) {
				var s = String(_defined(that));
				var i = _toInteger(pos);
				var l = s.length;
				var a, b;
				if (i < 0 || i >= l) return TO_STRING ? "" : void 0;
				a = s.charCodeAt(i);
				return a < 55296 || a > 56319 || i + 1 === l || (b = s.charCodeAt(i + 1)) < 56320 || b > 57343 ? TO_STRING ? s.charAt(i) : a : TO_STRING ? s.slice(i, i + 2) : (a - 55296 << 10) + (b - 56320) + 65536;
			};
		};
		var $at = _stringAt(false);
		_export(_export.P, "String", { codePointAt: function codePointAt(pos) {
			return $at(this, pos);
		} });
		_core.String.codePointAt;
		var max = Math.max;
		var min = Math.min;
		var _toAbsoluteIndex = function(index, length) {
			index = _toInteger(index);
			return index < 0 ? max(index + length, 0) : min(index, length);
		};
		var fromCharCode = String.fromCharCode;
		var $fromCodePoint = String.fromCodePoint;
		_export(_export.S + _export.F * (!!$fromCodePoint && $fromCodePoint.length != 1), "String", { fromCodePoint: function fromCodePoint(x) {
			var arguments$1 = arguments;
			var res = [];
			var aLen = arguments.length;
			var i = 0;
			var code;
			while (aLen > i) {
				code = +arguments$1[i++];
				if (_toAbsoluteIndex(code, 1114111) !== code) throw RangeError(code + " is not a valid code point");
				res.push(code < 65536 ? fromCharCode(code) : fromCharCode(((code -= 65536) >> 10) + 55296, code % 1024 + 56320));
			}
			return res.join("");
		} });
		_core.String.fromCodePoint;
		var unicode = {
			Space_Separator: /[\u1680\u2000-\u200A\u202F\u205F\u3000]/,
			ID_Start: /[\xAA\xB5\xBA\xC0-\xD6\xD8-\xF6\xF8-\u02C1\u02C6-\u02D1\u02E0-\u02E4\u02EC\u02EE\u0370-\u0374\u0376\u0377\u037A-\u037D\u037F\u0386\u0388-\u038A\u038C\u038E-\u03A1\u03A3-\u03F5\u03F7-\u0481\u048A-\u052F\u0531-\u0556\u0559\u0561-\u0587\u05D0-\u05EA\u05F0-\u05F2\u0620-\u064A\u066E\u066F\u0671-\u06D3\u06D5\u06E5\u06E6\u06EE\u06EF\u06FA-\u06FC\u06FF\u0710\u0712-\u072F\u074D-\u07A5\u07B1\u07CA-\u07EA\u07F4\u07F5\u07FA\u0800-\u0815\u081A\u0824\u0828\u0840-\u0858\u0860-\u086A\u08A0-\u08B4\u08B6-\u08BD\u0904-\u0939\u093D\u0950\u0958-\u0961\u0971-\u0980\u0985-\u098C\u098F\u0990\u0993-\u09A8\u09AA-\u09B0\u09B2\u09B6-\u09B9\u09BD\u09CE\u09DC\u09DD\u09DF-\u09E1\u09F0\u09F1\u09FC\u0A05-\u0A0A\u0A0F\u0A10\u0A13-\u0A28\u0A2A-\u0A30\u0A32\u0A33\u0A35\u0A36\u0A38\u0A39\u0A59-\u0A5C\u0A5E\u0A72-\u0A74\u0A85-\u0A8D\u0A8F-\u0A91\u0A93-\u0AA8\u0AAA-\u0AB0\u0AB2\u0AB3\u0AB5-\u0AB9\u0ABD\u0AD0\u0AE0\u0AE1\u0AF9\u0B05-\u0B0C\u0B0F\u0B10\u0B13-\u0B28\u0B2A-\u0B30\u0B32\u0B33\u0B35-\u0B39\u0B3D\u0B5C\u0B5D\u0B5F-\u0B61\u0B71\u0B83\u0B85-\u0B8A\u0B8E-\u0B90\u0B92-\u0B95\u0B99\u0B9A\u0B9C\u0B9E\u0B9F\u0BA3\u0BA4\u0BA8-\u0BAA\u0BAE-\u0BB9\u0BD0\u0C05-\u0C0C\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C39\u0C3D\u0C58-\u0C5A\u0C60\u0C61\u0C80\u0C85-\u0C8C\u0C8E-\u0C90\u0C92-\u0CA8\u0CAA-\u0CB3\u0CB5-\u0CB9\u0CBD\u0CDE\u0CE0\u0CE1\u0CF1\u0CF2\u0D05-\u0D0C\u0D0E-\u0D10\u0D12-\u0D3A\u0D3D\u0D4E\u0D54-\u0D56\u0D5F-\u0D61\u0D7A-\u0D7F\u0D85-\u0D96\u0D9A-\u0DB1\u0DB3-\u0DBB\u0DBD\u0DC0-\u0DC6\u0E01-\u0E30\u0E32\u0E33\u0E40-\u0E46\u0E81\u0E82\u0E84\u0E87\u0E88\u0E8A\u0E8D\u0E94-\u0E97\u0E99-\u0E9F\u0EA1-\u0EA3\u0EA5\u0EA7\u0EAA\u0EAB\u0EAD-\u0EB0\u0EB2\u0EB3\u0EBD\u0EC0-\u0EC4\u0EC6\u0EDC-\u0EDF\u0F00\u0F40-\u0F47\u0F49-\u0F6C\u0F88-\u0F8C\u1000-\u102A\u103F\u1050-\u1055\u105A-\u105D\u1061\u1065\u1066\u106E-\u1070\u1075-\u1081\u108E\u10A0-\u10C5\u10C7\u10CD\u10D0-\u10FA\u10FC-\u1248\u124A-\u124D\u1250-\u1256\u1258\u125A-\u125D\u1260-\u1288\u128A-\u128D\u1290-\u12B0\u12B2-\u12B5\u12B8-\u12BE\u12C0\u12C2-\u12C5\u12C8-\u12D6\u12D8-\u1310\u1312-\u1315\u1318-\u135A\u1380-\u138F\u13A0-\u13F5\u13F8-\u13FD\u1401-\u166C\u166F-\u167F\u1681-\u169A\u16A0-\u16EA\u16EE-\u16F8\u1700-\u170C\u170E-\u1711\u1720-\u1731\u1740-\u1751\u1760-\u176C\u176E-\u1770\u1780-\u17B3\u17D7\u17DC\u1820-\u1877\u1880-\u1884\u1887-\u18A8\u18AA\u18B0-\u18F5\u1900-\u191E\u1950-\u196D\u1970-\u1974\u1980-\u19AB\u19B0-\u19C9\u1A00-\u1A16\u1A20-\u1A54\u1AA7\u1B05-\u1B33\u1B45-\u1B4B\u1B83-\u1BA0\u1BAE\u1BAF\u1BBA-\u1BE5\u1C00-\u1C23\u1C4D-\u1C4F\u1C5A-\u1C7D\u1C80-\u1C88\u1CE9-\u1CEC\u1CEE-\u1CF1\u1CF5\u1CF6\u1D00-\u1DBF\u1E00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u2071\u207F\u2090-\u209C\u2102\u2107\u210A-\u2113\u2115\u2119-\u211D\u2124\u2126\u2128\u212A-\u212D\u212F-\u2139\u213C-\u213F\u2145-\u2149\u214E\u2160-\u2188\u2C00-\u2C2E\u2C30-\u2C5E\u2C60-\u2CE4\u2CEB-\u2CEE\u2CF2\u2CF3\u2D00-\u2D25\u2D27\u2D2D\u2D30-\u2D67\u2D6F\u2D80-\u2D96\u2DA0-\u2DA6\u2DA8-\u2DAE\u2DB0-\u2DB6\u2DB8-\u2DBE\u2DC0-\u2DC6\u2DC8-\u2DCE\u2DD0-\u2DD6\u2DD8-\u2DDE\u2E2F\u3005-\u3007\u3021-\u3029\u3031-\u3035\u3038-\u303C\u3041-\u3096\u309D-\u309F\u30A1-\u30FA\u30FC-\u30FF\u3105-\u312E\u3131-\u318E\u31A0-\u31BA\u31F0-\u31FF\u3400-\u4DB5\u4E00-\u9FEA\uA000-\uA48C\uA4D0-\uA4FD\uA500-\uA60C\uA610-\uA61F\uA62A\uA62B\uA640-\uA66E\uA67F-\uA69D\uA6A0-\uA6EF\uA717-\uA71F\uA722-\uA788\uA78B-\uA7AE\uA7B0-\uA7B7\uA7F7-\uA801\uA803-\uA805\uA807-\uA80A\uA80C-\uA822\uA840-\uA873\uA882-\uA8B3\uA8F2-\uA8F7\uA8FB\uA8FD\uA90A-\uA925\uA930-\uA946\uA960-\uA97C\uA984-\uA9B2\uA9CF\uA9E0-\uA9E4\uA9E6-\uA9EF\uA9FA-\uA9FE\uAA00-\uAA28\uAA40-\uAA42\uAA44-\uAA4B\uAA60-\uAA76\uAA7A\uAA7E-\uAAAF\uAAB1\uAAB5\uAAB6\uAAB9-\uAABD\uAAC0\uAAC2\uAADB-\uAADD\uAAE0-\uAAEA\uAAF2-\uAAF4\uAB01-\uAB06\uAB09-\uAB0E\uAB11-\uAB16\uAB20-\uAB26\uAB28-\uAB2E\uAB30-\uAB5A\uAB5C-\uAB65\uAB70-\uABE2\uAC00-\uD7A3\uD7B0-\uD7C6\uD7CB-\uD7FB\uF900-\uFA6D\uFA70-\uFAD9\uFB00-\uFB06\uFB13-\uFB17\uFB1D\uFB1F-\uFB28\uFB2A-\uFB36\uFB38-\uFB3C\uFB3E\uFB40\uFB41\uFB43\uFB44\uFB46-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F\uFD92-\uFDC7\uFDF0-\uFDFB\uFE70-\uFE74\uFE76-\uFEFC\uFF21-\uFF3A\uFF41-\uFF5A\uFF66-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC]|\uD800[\uDC00-\uDC0B\uDC0D-\uDC26\uDC28-\uDC3A\uDC3C\uDC3D\uDC3F-\uDC4D\uDC50-\uDC5D\uDC80-\uDCFA\uDD40-\uDD74\uDE80-\uDE9C\uDEA0-\uDED0\uDF00-\uDF1F\uDF2D-\uDF4A\uDF50-\uDF75\uDF80-\uDF9D\uDFA0-\uDFC3\uDFC8-\uDFCF\uDFD1-\uDFD5]|\uD801[\uDC00-\uDC9D\uDCB0-\uDCD3\uDCD8-\uDCFB\uDD00-\uDD27\uDD30-\uDD63\uDE00-\uDF36\uDF40-\uDF55\uDF60-\uDF67]|\uD802[\uDC00-\uDC05\uDC08\uDC0A-\uDC35\uDC37\uDC38\uDC3C\uDC3F-\uDC55\uDC60-\uDC76\uDC80-\uDC9E\uDCE0-\uDCF2\uDCF4\uDCF5\uDD00-\uDD15\uDD20-\uDD39\uDD80-\uDDB7\uDDBE\uDDBF\uDE00\uDE10-\uDE13\uDE15-\uDE17\uDE19-\uDE33\uDE60-\uDE7C\uDE80-\uDE9C\uDEC0-\uDEC7\uDEC9-\uDEE4\uDF00-\uDF35\uDF40-\uDF55\uDF60-\uDF72\uDF80-\uDF91]|\uD803[\uDC00-\uDC48\uDC80-\uDCB2\uDCC0-\uDCF2]|\uD804[\uDC03-\uDC37\uDC83-\uDCAF\uDCD0-\uDCE8\uDD03-\uDD26\uDD50-\uDD72\uDD76\uDD83-\uDDB2\uDDC1-\uDDC4\uDDDA\uDDDC\uDE00-\uDE11\uDE13-\uDE2B\uDE80-\uDE86\uDE88\uDE8A-\uDE8D\uDE8F-\uDE9D\uDE9F-\uDEA8\uDEB0-\uDEDE\uDF05-\uDF0C\uDF0F\uDF10\uDF13-\uDF28\uDF2A-\uDF30\uDF32\uDF33\uDF35-\uDF39\uDF3D\uDF50\uDF5D-\uDF61]|\uD805[\uDC00-\uDC34\uDC47-\uDC4A\uDC80-\uDCAF\uDCC4\uDCC5\uDCC7\uDD80-\uDDAE\uDDD8-\uDDDB\uDE00-\uDE2F\uDE44\uDE80-\uDEAA\uDF00-\uDF19]|\uD806[\uDCA0-\uDCDF\uDCFF\uDE00\uDE0B-\uDE32\uDE3A\uDE50\uDE5C-\uDE83\uDE86-\uDE89\uDEC0-\uDEF8]|\uD807[\uDC00-\uDC08\uDC0A-\uDC2E\uDC40\uDC72-\uDC8F\uDD00-\uDD06\uDD08\uDD09\uDD0B-\uDD30\uDD46]|\uD808[\uDC00-\uDF99]|\uD809[\uDC00-\uDC6E\uDC80-\uDD43]|[\uD80C\uD81C-\uD820\uD840-\uD868\uD86A-\uD86C\uD86F-\uD872\uD874-\uD879][\uDC00-\uDFFF]|\uD80D[\uDC00-\uDC2E]|\uD811[\uDC00-\uDE46]|\uD81A[\uDC00-\uDE38\uDE40-\uDE5E\uDED0-\uDEED\uDF00-\uDF2F\uDF40-\uDF43\uDF63-\uDF77\uDF7D-\uDF8F]|\uD81B[\uDF00-\uDF44\uDF50\uDF93-\uDF9F\uDFE0\uDFE1]|\uD821[\uDC00-\uDFEC]|\uD822[\uDC00-\uDEF2]|\uD82C[\uDC00-\uDD1E\uDD70-\uDEFB]|\uD82F[\uDC00-\uDC6A\uDC70-\uDC7C\uDC80-\uDC88\uDC90-\uDC99]|\uD835[\uDC00-\uDC54\uDC56-\uDC9C\uDC9E\uDC9F\uDCA2\uDCA5\uDCA6\uDCA9-\uDCAC\uDCAE-\uDCB9\uDCBB\uDCBD-\uDCC3\uDCC5-\uDD05\uDD07-\uDD0A\uDD0D-\uDD14\uDD16-\uDD1C\uDD1E-\uDD39\uDD3B-\uDD3E\uDD40-\uDD44\uDD46\uDD4A-\uDD50\uDD52-\uDEA5\uDEA8-\uDEC0\uDEC2-\uDEDA\uDEDC-\uDEFA\uDEFC-\uDF14\uDF16-\uDF34\uDF36-\uDF4E\uDF50-\uDF6E\uDF70-\uDF88\uDF8A-\uDFA8\uDFAA-\uDFC2\uDFC4-\uDFCB]|\uD83A[\uDC00-\uDCC4\uDD00-\uDD43]|\uD83B[\uDE00-\uDE03\uDE05-\uDE1F\uDE21\uDE22\uDE24\uDE27\uDE29-\uDE32\uDE34-\uDE37\uDE39\uDE3B\uDE42\uDE47\uDE49\uDE4B\uDE4D-\uDE4F\uDE51\uDE52\uDE54\uDE57\uDE59\uDE5B\uDE5D\uDE5F\uDE61\uDE62\uDE64\uDE67-\uDE6A\uDE6C-\uDE72\uDE74-\uDE77\uDE79-\uDE7C\uDE7E\uDE80-\uDE89\uDE8B-\uDE9B\uDEA1-\uDEA3\uDEA5-\uDEA9\uDEAB-\uDEBB]|\uD869[\uDC00-\uDED6\uDF00-\uDFFF]|\uD86D[\uDC00-\uDF34\uDF40-\uDFFF]|\uD86E[\uDC00-\uDC1D\uDC20-\uDFFF]|\uD873[\uDC00-\uDEA1\uDEB0-\uDFFF]|\uD87A[\uDC00-\uDFE0]|\uD87E[\uDC00-\uDE1D]/,
			ID_Continue: /[\xAA\xB5\xBA\xC0-\xD6\xD8-\xF6\xF8-\u02C1\u02C6-\u02D1\u02E0-\u02E4\u02EC\u02EE\u0300-\u0374\u0376\u0377\u037A-\u037D\u037F\u0386\u0388-\u038A\u038C\u038E-\u03A1\u03A3-\u03F5\u03F7-\u0481\u0483-\u0487\u048A-\u052F\u0531-\u0556\u0559\u0561-\u0587\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u05D0-\u05EA\u05F0-\u05F2\u0610-\u061A\u0620-\u0669\u066E-\u06D3\u06D5-\u06DC\u06DF-\u06E8\u06EA-\u06FC\u06FF\u0710-\u074A\u074D-\u07B1\u07C0-\u07F5\u07FA\u0800-\u082D\u0840-\u085B\u0860-\u086A\u08A0-\u08B4\u08B6-\u08BD\u08D4-\u08E1\u08E3-\u0963\u0966-\u096F\u0971-\u0983\u0985-\u098C\u098F\u0990\u0993-\u09A8\u09AA-\u09B0\u09B2\u09B6-\u09B9\u09BC-\u09C4\u09C7\u09C8\u09CB-\u09CE\u09D7\u09DC\u09DD\u09DF-\u09E3\u09E6-\u09F1\u09FC\u0A01-\u0A03\u0A05-\u0A0A\u0A0F\u0A10\u0A13-\u0A28\u0A2A-\u0A30\u0A32\u0A33\u0A35\u0A36\u0A38\u0A39\u0A3C\u0A3E-\u0A42\u0A47\u0A48\u0A4B-\u0A4D\u0A51\u0A59-\u0A5C\u0A5E\u0A66-\u0A75\u0A81-\u0A83\u0A85-\u0A8D\u0A8F-\u0A91\u0A93-\u0AA8\u0AAA-\u0AB0\u0AB2\u0AB3\u0AB5-\u0AB9\u0ABC-\u0AC5\u0AC7-\u0AC9\u0ACB-\u0ACD\u0AD0\u0AE0-\u0AE3\u0AE6-\u0AEF\u0AF9-\u0AFF\u0B01-\u0B03\u0B05-\u0B0C\u0B0F\u0B10\u0B13-\u0B28\u0B2A-\u0B30\u0B32\u0B33\u0B35-\u0B39\u0B3C-\u0B44\u0B47\u0B48\u0B4B-\u0B4D\u0B56\u0B57\u0B5C\u0B5D\u0B5F-\u0B63\u0B66-\u0B6F\u0B71\u0B82\u0B83\u0B85-\u0B8A\u0B8E-\u0B90\u0B92-\u0B95\u0B99\u0B9A\u0B9C\u0B9E\u0B9F\u0BA3\u0BA4\u0BA8-\u0BAA\u0BAE-\u0BB9\u0BBE-\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCD\u0BD0\u0BD7\u0BE6-\u0BEF\u0C00-\u0C03\u0C05-\u0C0C\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C39\u0C3D-\u0C44\u0C46-\u0C48\u0C4A-\u0C4D\u0C55\u0C56\u0C58-\u0C5A\u0C60-\u0C63\u0C66-\u0C6F\u0C80-\u0C83\u0C85-\u0C8C\u0C8E-\u0C90\u0C92-\u0CA8\u0CAA-\u0CB3\u0CB5-\u0CB9\u0CBC-\u0CC4\u0CC6-\u0CC8\u0CCA-\u0CCD\u0CD5\u0CD6\u0CDE\u0CE0-\u0CE3\u0CE6-\u0CEF\u0CF1\u0CF2\u0D00-\u0D03\u0D05-\u0D0C\u0D0E-\u0D10\u0D12-\u0D44\u0D46-\u0D48\u0D4A-\u0D4E\u0D54-\u0D57\u0D5F-\u0D63\u0D66-\u0D6F\u0D7A-\u0D7F\u0D82\u0D83\u0D85-\u0D96\u0D9A-\u0DB1\u0DB3-\u0DBB\u0DBD\u0DC0-\u0DC6\u0DCA\u0DCF-\u0DD4\u0DD6\u0DD8-\u0DDF\u0DE6-\u0DEF\u0DF2\u0DF3\u0E01-\u0E3A\u0E40-\u0E4E\u0E50-\u0E59\u0E81\u0E82\u0E84\u0E87\u0E88\u0E8A\u0E8D\u0E94-\u0E97\u0E99-\u0E9F\u0EA1-\u0EA3\u0EA5\u0EA7\u0EAA\u0EAB\u0EAD-\u0EB9\u0EBB-\u0EBD\u0EC0-\u0EC4\u0EC6\u0EC8-\u0ECD\u0ED0-\u0ED9\u0EDC-\u0EDF\u0F00\u0F18\u0F19\u0F20-\u0F29\u0F35\u0F37\u0F39\u0F3E-\u0F47\u0F49-\u0F6C\u0F71-\u0F84\u0F86-\u0F97\u0F99-\u0FBC\u0FC6\u1000-\u1049\u1050-\u109D\u10A0-\u10C5\u10C7\u10CD\u10D0-\u10FA\u10FC-\u1248\u124A-\u124D\u1250-\u1256\u1258\u125A-\u125D\u1260-\u1288\u128A-\u128D\u1290-\u12B0\u12B2-\u12B5\u12B8-\u12BE\u12C0\u12C2-\u12C5\u12C8-\u12D6\u12D8-\u1310\u1312-\u1315\u1318-\u135A\u135D-\u135F\u1380-\u138F\u13A0-\u13F5\u13F8-\u13FD\u1401-\u166C\u166F-\u167F\u1681-\u169A\u16A0-\u16EA\u16EE-\u16F8\u1700-\u170C\u170E-\u1714\u1720-\u1734\u1740-\u1753\u1760-\u176C\u176E-\u1770\u1772\u1773\u1780-\u17D3\u17D7\u17DC\u17DD\u17E0-\u17E9\u180B-\u180D\u1810-\u1819\u1820-\u1877\u1880-\u18AA\u18B0-\u18F5\u1900-\u191E\u1920-\u192B\u1930-\u193B\u1946-\u196D\u1970-\u1974\u1980-\u19AB\u19B0-\u19C9\u19D0-\u19D9\u1A00-\u1A1B\u1A20-\u1A5E\u1A60-\u1A7C\u1A7F-\u1A89\u1A90-\u1A99\u1AA7\u1AB0-\u1ABD\u1B00-\u1B4B\u1B50-\u1B59\u1B6B-\u1B73\u1B80-\u1BF3\u1C00-\u1C37\u1C40-\u1C49\u1C4D-\u1C7D\u1C80-\u1C88\u1CD0-\u1CD2\u1CD4-\u1CF9\u1D00-\u1DF9\u1DFB-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u203F\u2040\u2054\u2071\u207F\u2090-\u209C\u20D0-\u20DC\u20E1\u20E5-\u20F0\u2102\u2107\u210A-\u2113\u2115\u2119-\u211D\u2124\u2126\u2128\u212A-\u212D\u212F-\u2139\u213C-\u213F\u2145-\u2149\u214E\u2160-\u2188\u2C00-\u2C2E\u2C30-\u2C5E\u2C60-\u2CE4\u2CEB-\u2CF3\u2D00-\u2D25\u2D27\u2D2D\u2D30-\u2D67\u2D6F\u2D7F-\u2D96\u2DA0-\u2DA6\u2DA8-\u2DAE\u2DB0-\u2DB6\u2DB8-\u2DBE\u2DC0-\u2DC6\u2DC8-\u2DCE\u2DD0-\u2DD6\u2DD8-\u2DDE\u2DE0-\u2DFF\u2E2F\u3005-\u3007\u3021-\u302F\u3031-\u3035\u3038-\u303C\u3041-\u3096\u3099\u309A\u309D-\u309F\u30A1-\u30FA\u30FC-\u30FF\u3105-\u312E\u3131-\u318E\u31A0-\u31BA\u31F0-\u31FF\u3400-\u4DB5\u4E00-\u9FEA\uA000-\uA48C\uA4D0-\uA4FD\uA500-\uA60C\uA610-\uA62B\uA640-\uA66F\uA674-\uA67D\uA67F-\uA6F1\uA717-\uA71F\uA722-\uA788\uA78B-\uA7AE\uA7B0-\uA7B7\uA7F7-\uA827\uA840-\uA873\uA880-\uA8C5\uA8D0-\uA8D9\uA8E0-\uA8F7\uA8FB\uA8FD\uA900-\uA92D\uA930-\uA953\uA960-\uA97C\uA980-\uA9C0\uA9CF-\uA9D9\uA9E0-\uA9FE\uAA00-\uAA36\uAA40-\uAA4D\uAA50-\uAA59\uAA60-\uAA76\uAA7A-\uAAC2\uAADB-\uAADD\uAAE0-\uAAEF\uAAF2-\uAAF6\uAB01-\uAB06\uAB09-\uAB0E\uAB11-\uAB16\uAB20-\uAB26\uAB28-\uAB2E\uAB30-\uAB5A\uAB5C-\uAB65\uAB70-\uABEA\uABEC\uABED\uABF0-\uABF9\uAC00-\uD7A3\uD7B0-\uD7C6\uD7CB-\uD7FB\uF900-\uFA6D\uFA70-\uFAD9\uFB00-\uFB06\uFB13-\uFB17\uFB1D-\uFB28\uFB2A-\uFB36\uFB38-\uFB3C\uFB3E\uFB40\uFB41\uFB43\uFB44\uFB46-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F\uFD92-\uFDC7\uFDF0-\uFDFB\uFE00-\uFE0F\uFE20-\uFE2F\uFE33\uFE34\uFE4D-\uFE4F\uFE70-\uFE74\uFE76-\uFEFC\uFF10-\uFF19\uFF21-\uFF3A\uFF3F\uFF41-\uFF5A\uFF66-\uFFBE\uFFC2-\uFFC7\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC]|\uD800[\uDC00-\uDC0B\uDC0D-\uDC26\uDC28-\uDC3A\uDC3C\uDC3D\uDC3F-\uDC4D\uDC50-\uDC5D\uDC80-\uDCFA\uDD40-\uDD74\uDDFD\uDE80-\uDE9C\uDEA0-\uDED0\uDEE0\uDF00-\uDF1F\uDF2D-\uDF4A\uDF50-\uDF7A\uDF80-\uDF9D\uDFA0-\uDFC3\uDFC8-\uDFCF\uDFD1-\uDFD5]|\uD801[\uDC00-\uDC9D\uDCA0-\uDCA9\uDCB0-\uDCD3\uDCD8-\uDCFB\uDD00-\uDD27\uDD30-\uDD63\uDE00-\uDF36\uDF40-\uDF55\uDF60-\uDF67]|\uD802[\uDC00-\uDC05\uDC08\uDC0A-\uDC35\uDC37\uDC38\uDC3C\uDC3F-\uDC55\uDC60-\uDC76\uDC80-\uDC9E\uDCE0-\uDCF2\uDCF4\uDCF5\uDD00-\uDD15\uDD20-\uDD39\uDD80-\uDDB7\uDDBE\uDDBF\uDE00-\uDE03\uDE05\uDE06\uDE0C-\uDE13\uDE15-\uDE17\uDE19-\uDE33\uDE38-\uDE3A\uDE3F\uDE60-\uDE7C\uDE80-\uDE9C\uDEC0-\uDEC7\uDEC9-\uDEE6\uDF00-\uDF35\uDF40-\uDF55\uDF60-\uDF72\uDF80-\uDF91]|\uD803[\uDC00-\uDC48\uDC80-\uDCB2\uDCC0-\uDCF2]|\uD804[\uDC00-\uDC46\uDC66-\uDC6F\uDC7F-\uDCBA\uDCD0-\uDCE8\uDCF0-\uDCF9\uDD00-\uDD34\uDD36-\uDD3F\uDD50-\uDD73\uDD76\uDD80-\uDDC4\uDDCA-\uDDCC\uDDD0-\uDDDA\uDDDC\uDE00-\uDE11\uDE13-\uDE37\uDE3E\uDE80-\uDE86\uDE88\uDE8A-\uDE8D\uDE8F-\uDE9D\uDE9F-\uDEA8\uDEB0-\uDEEA\uDEF0-\uDEF9\uDF00-\uDF03\uDF05-\uDF0C\uDF0F\uDF10\uDF13-\uDF28\uDF2A-\uDF30\uDF32\uDF33\uDF35-\uDF39\uDF3C-\uDF44\uDF47\uDF48\uDF4B-\uDF4D\uDF50\uDF57\uDF5D-\uDF63\uDF66-\uDF6C\uDF70-\uDF74]|\uD805[\uDC00-\uDC4A\uDC50-\uDC59\uDC80-\uDCC5\uDCC7\uDCD0-\uDCD9\uDD80-\uDDB5\uDDB8-\uDDC0\uDDD8-\uDDDD\uDE00-\uDE40\uDE44\uDE50-\uDE59\uDE80-\uDEB7\uDEC0-\uDEC9\uDF00-\uDF19\uDF1D-\uDF2B\uDF30-\uDF39]|\uD806[\uDCA0-\uDCE9\uDCFF\uDE00-\uDE3E\uDE47\uDE50-\uDE83\uDE86-\uDE99\uDEC0-\uDEF8]|\uD807[\uDC00-\uDC08\uDC0A-\uDC36\uDC38-\uDC40\uDC50-\uDC59\uDC72-\uDC8F\uDC92-\uDCA7\uDCA9-\uDCB6\uDD00-\uDD06\uDD08\uDD09\uDD0B-\uDD36\uDD3A\uDD3C\uDD3D\uDD3F-\uDD47\uDD50-\uDD59]|\uD808[\uDC00-\uDF99]|\uD809[\uDC00-\uDC6E\uDC80-\uDD43]|[\uD80C\uD81C-\uD820\uD840-\uD868\uD86A-\uD86C\uD86F-\uD872\uD874-\uD879][\uDC00-\uDFFF]|\uD80D[\uDC00-\uDC2E]|\uD811[\uDC00-\uDE46]|\uD81A[\uDC00-\uDE38\uDE40-\uDE5E\uDE60-\uDE69\uDED0-\uDEED\uDEF0-\uDEF4\uDF00-\uDF36\uDF40-\uDF43\uDF50-\uDF59\uDF63-\uDF77\uDF7D-\uDF8F]|\uD81B[\uDF00-\uDF44\uDF50-\uDF7E\uDF8F-\uDF9F\uDFE0\uDFE1]|\uD821[\uDC00-\uDFEC]|\uD822[\uDC00-\uDEF2]|\uD82C[\uDC00-\uDD1E\uDD70-\uDEFB]|\uD82F[\uDC00-\uDC6A\uDC70-\uDC7C\uDC80-\uDC88\uDC90-\uDC99\uDC9D\uDC9E]|\uD834[\uDD65-\uDD69\uDD6D-\uDD72\uDD7B-\uDD82\uDD85-\uDD8B\uDDAA-\uDDAD\uDE42-\uDE44]|\uD835[\uDC00-\uDC54\uDC56-\uDC9C\uDC9E\uDC9F\uDCA2\uDCA5\uDCA6\uDCA9-\uDCAC\uDCAE-\uDCB9\uDCBB\uDCBD-\uDCC3\uDCC5-\uDD05\uDD07-\uDD0A\uDD0D-\uDD14\uDD16-\uDD1C\uDD1E-\uDD39\uDD3B-\uDD3E\uDD40-\uDD44\uDD46\uDD4A-\uDD50\uDD52-\uDEA5\uDEA8-\uDEC0\uDEC2-\uDEDA\uDEDC-\uDEFA\uDEFC-\uDF14\uDF16-\uDF34\uDF36-\uDF4E\uDF50-\uDF6E\uDF70-\uDF88\uDF8A-\uDFA8\uDFAA-\uDFC2\uDFC4-\uDFCB\uDFCE-\uDFFF]|\uD836[\uDE00-\uDE36\uDE3B-\uDE6C\uDE75\uDE84\uDE9B-\uDE9F\uDEA1-\uDEAF]|\uD838[\uDC00-\uDC06\uDC08-\uDC18\uDC1B-\uDC21\uDC23\uDC24\uDC26-\uDC2A]|\uD83A[\uDC00-\uDCC4\uDCD0-\uDCD6\uDD00-\uDD4A\uDD50-\uDD59]|\uD83B[\uDE00-\uDE03\uDE05-\uDE1F\uDE21\uDE22\uDE24\uDE27\uDE29-\uDE32\uDE34-\uDE37\uDE39\uDE3B\uDE42\uDE47\uDE49\uDE4B\uDE4D-\uDE4F\uDE51\uDE52\uDE54\uDE57\uDE59\uDE5B\uDE5D\uDE5F\uDE61\uDE62\uDE64\uDE67-\uDE6A\uDE6C-\uDE72\uDE74-\uDE77\uDE79-\uDE7C\uDE7E\uDE80-\uDE89\uDE8B-\uDE9B\uDEA1-\uDEA3\uDEA5-\uDEA9\uDEAB-\uDEBB]|\uD869[\uDC00-\uDED6\uDF00-\uDFFF]|\uD86D[\uDC00-\uDF34\uDF40-\uDFFF]|\uD86E[\uDC00-\uDC1D\uDC20-\uDFFF]|\uD873[\uDC00-\uDEA1\uDEB0-\uDFFF]|\uD87A[\uDC00-\uDFE0]|\uD87E[\uDC00-\uDE1D]|\uDB40[\uDD00-\uDDEF]/
		};
		var util = {
			isSpaceSeparator: function isSpaceSeparator(c) {
				return typeof c === "string" && unicode.Space_Separator.test(c);
			},
			isIdStartChar: function isIdStartChar(c) {
				return typeof c === "string" && (c >= "a" && c <= "z" || c >= "A" && c <= "Z" || c === "$" || c === "_" || unicode.ID_Start.test(c));
			},
			isIdContinueChar: function isIdContinueChar(c) {
				return typeof c === "string" && (c >= "a" && c <= "z" || c >= "A" && c <= "Z" || c >= "0" && c <= "9" || c === "$" || c === "_" || c === "‌" || c === "‍" || unicode.ID_Continue.test(c));
			},
			isDigit: function isDigit(c) {
				return typeof c === "string" && /[0-9]/.test(c);
			},
			isHexDigit: function isHexDigit(c) {
				return typeof c === "string" && /[0-9A-Fa-f]/.test(c);
			}
		};
		var source;
		var parseState;
		var stack;
		var pos;
		var line;
		var column;
		var token;
		var key;
		var root;
		var parse = function parse(text, reviver) {
			source = String(text);
			parseState = "start";
			stack = [];
			pos = 0;
			line = 1;
			column = 0;
			token = void 0;
			key = void 0;
			root = void 0;
			do {
				token = lex();
				parseStates[parseState]();
			} while (token.type !== "eof");
			if (typeof reviver === "function") return internalize({ "": root }, "", reviver);
			return root;
		};
		function internalize(holder, name, reviver) {
			var value = holder[name];
			if (value != null && typeof value === "object") {
				if (Array.isArray(value)) for (var i = 0; i < value.length; i++) {
					var key = String(i);
					var replacement = internalize(value, key, reviver);
					if (replacement === void 0) delete value[key];
					else Object.defineProperty(value, key, {
						value: replacement,
						writable: true,
						enumerable: true,
						configurable: true
					});
				}
				else for (var key$1 in value) {
					var replacement$1 = internalize(value, key$1, reviver);
					if (replacement$1 === void 0) delete value[key$1];
					else Object.defineProperty(value, key$1, {
						value: replacement$1,
						writable: true,
						enumerable: true,
						configurable: true
					});
				}
			}
			return reviver.call(holder, name, value);
		}
		var lexState;
		var buffer;
		var doubleQuote;
		var sign;
		var c;
		function lex() {
			lexState = "default";
			buffer = "";
			doubleQuote = false;
			sign = 1;
			for (;;) {
				c = peek();
				var token = lexStates[lexState]();
				if (token) return token;
			}
		}
		function peek() {
			if (source[pos]) return String.fromCodePoint(source.codePointAt(pos));
		}
		function read() {
			var c = peek();
			if (c === "\n") {
				line++;
				column = 0;
			} else if (c) column += c.length;
			else column++;
			if (c) pos += c.length;
			return c;
		}
		var lexStates = {
			default: function default$1() {
				switch (c) {
					case "	":
					case "\v":
					case "\f":
					case " ":
					case "\xA0":
					case "﻿":
					case "\n":
					case "\r":
					case "\u2028":
					case "\u2029":
						read();
						return;
					case "/":
						read();
						lexState = "comment";
						return;
					case void 0:
						read();
						return newToken("eof");
				}
				if (util.isSpaceSeparator(c)) {
					read();
					return;
				}
				return lexStates[parseState]();
			},
			comment: function comment() {
				switch (c) {
					case "*":
						read();
						lexState = "multiLineComment";
						return;
					case "/":
						read();
						lexState = "singleLineComment";
						return;
				}
				throw invalidChar(read());
			},
			multiLineComment: function multiLineComment() {
				switch (c) {
					case "*":
						read();
						lexState = "multiLineCommentAsterisk";
						return;
					case void 0: throw invalidChar(read());
				}
				read();
			},
			multiLineCommentAsterisk: function multiLineCommentAsterisk() {
				switch (c) {
					case "*":
						read();
						return;
					case "/":
						read();
						lexState = "default";
						return;
					case void 0: throw invalidChar(read());
				}
				read();
				lexState = "multiLineComment";
			},
			singleLineComment: function singleLineComment() {
				switch (c) {
					case "\n":
					case "\r":
					case "\u2028":
					case "\u2029":
						read();
						lexState = "default";
						return;
					case void 0:
						read();
						return newToken("eof");
				}
				read();
			},
			value: function value() {
				switch (c) {
					case "{":
					case "[": return newToken("punctuator", read());
					case "n":
						read();
						literal("ull");
						return newToken("null", null);
					case "t":
						read();
						literal("rue");
						return newToken("boolean", true);
					case "f":
						read();
						literal("alse");
						return newToken("boolean", false);
					case "-":
					case "+":
						if (read() === "-") sign = -1;
						lexState = "sign";
						return;
					case ".":
						buffer = read();
						lexState = "decimalPointLeading";
						return;
					case "0":
						buffer = read();
						lexState = "zero";
						return;
					case "1":
					case "2":
					case "3":
					case "4":
					case "5":
					case "6":
					case "7":
					case "8":
					case "9":
						buffer = read();
						lexState = "decimalInteger";
						return;
					case "I":
						read();
						literal("nfinity");
						return newToken("numeric", Infinity);
					case "N":
						read();
						literal("aN");
						return newToken("numeric", NaN);
					case "\"":
					case "'":
						doubleQuote = read() === "\"";
						buffer = "";
						lexState = "string";
						return;
				}
				throw invalidChar(read());
			},
			identifierNameStartEscape: function identifierNameStartEscape() {
				if (c !== "u") throw invalidChar(read());
				read();
				var u = unicodeEscape();
				switch (u) {
					case "$":
					case "_": break;
					default: if (!util.isIdStartChar(u)) throw invalidIdentifier();
				}
				buffer += u;
				lexState = "identifierName";
			},
			identifierName: function identifierName() {
				switch (c) {
					case "$":
					case "_":
					case "‌":
					case "‍":
						buffer += read();
						return;
					case "\\":
						read();
						lexState = "identifierNameEscape";
						return;
				}
				if (util.isIdContinueChar(c)) {
					buffer += read();
					return;
				}
				return newToken("identifier", buffer);
			},
			identifierNameEscape: function identifierNameEscape() {
				if (c !== "u") throw invalidChar(read());
				read();
				var u = unicodeEscape();
				switch (u) {
					case "$":
					case "_":
					case "‌":
					case "‍": break;
					default: if (!util.isIdContinueChar(u)) throw invalidIdentifier();
				}
				buffer += u;
				lexState = "identifierName";
			},
			sign: function sign$1() {
				switch (c) {
					case ".":
						buffer = read();
						lexState = "decimalPointLeading";
						return;
					case "0":
						buffer = read();
						lexState = "zero";
						return;
					case "1":
					case "2":
					case "3":
					case "4":
					case "5":
					case "6":
					case "7":
					case "8":
					case "9":
						buffer = read();
						lexState = "decimalInteger";
						return;
					case "I":
						read();
						literal("nfinity");
						return newToken("numeric", sign * Infinity);
					case "N":
						read();
						literal("aN");
						return newToken("numeric", NaN);
				}
				throw invalidChar(read());
			},
			zero: function zero() {
				switch (c) {
					case ".":
						buffer += read();
						lexState = "decimalPoint";
						return;
					case "e":
					case "E":
						buffer += read();
						lexState = "decimalExponent";
						return;
					case "x":
					case "X":
						buffer += read();
						lexState = "hexadecimal";
						return;
				}
				return newToken("numeric", sign * 0);
			},
			decimalInteger: function decimalInteger() {
				switch (c) {
					case ".":
						buffer += read();
						lexState = "decimalPoint";
						return;
					case "e":
					case "E":
						buffer += read();
						lexState = "decimalExponent";
						return;
				}
				if (util.isDigit(c)) {
					buffer += read();
					return;
				}
				return newToken("numeric", sign * Number(buffer));
			},
			decimalPointLeading: function decimalPointLeading() {
				if (util.isDigit(c)) {
					buffer += read();
					lexState = "decimalFraction";
					return;
				}
				throw invalidChar(read());
			},
			decimalPoint: function decimalPoint() {
				switch (c) {
					case "e":
					case "E":
						buffer += read();
						lexState = "decimalExponent";
						return;
				}
				if (util.isDigit(c)) {
					buffer += read();
					lexState = "decimalFraction";
					return;
				}
				return newToken("numeric", sign * Number(buffer));
			},
			decimalFraction: function decimalFraction() {
				switch (c) {
					case "e":
					case "E":
						buffer += read();
						lexState = "decimalExponent";
						return;
				}
				if (util.isDigit(c)) {
					buffer += read();
					return;
				}
				return newToken("numeric", sign * Number(buffer));
			},
			decimalExponent: function decimalExponent() {
				switch (c) {
					case "+":
					case "-":
						buffer += read();
						lexState = "decimalExponentSign";
						return;
				}
				if (util.isDigit(c)) {
					buffer += read();
					lexState = "decimalExponentInteger";
					return;
				}
				throw invalidChar(read());
			},
			decimalExponentSign: function decimalExponentSign() {
				if (util.isDigit(c)) {
					buffer += read();
					lexState = "decimalExponentInteger";
					return;
				}
				throw invalidChar(read());
			},
			decimalExponentInteger: function decimalExponentInteger() {
				if (util.isDigit(c)) {
					buffer += read();
					return;
				}
				return newToken("numeric", sign * Number(buffer));
			},
			hexadecimal: function hexadecimal() {
				if (util.isHexDigit(c)) {
					buffer += read();
					lexState = "hexadecimalInteger";
					return;
				}
				throw invalidChar(read());
			},
			hexadecimalInteger: function hexadecimalInteger() {
				if (util.isHexDigit(c)) {
					buffer += read();
					return;
				}
				return newToken("numeric", sign * Number(buffer));
			},
			string: function string() {
				switch (c) {
					case "\\":
						read();
						buffer += escape();
						return;
					case "\"":
						if (doubleQuote) {
							read();
							return newToken("string", buffer);
						}
						buffer += read();
						return;
					case "'":
						if (!doubleQuote) {
							read();
							return newToken("string", buffer);
						}
						buffer += read();
						return;
					case "\n":
					case "\r": throw invalidChar(read());
					case "\u2028":
					case "\u2029":
						separatorChar(c);
						break;
					case void 0: throw invalidChar(read());
				}
				buffer += read();
			},
			start: function start() {
				switch (c) {
					case "{":
					case "[": return newToken("punctuator", read());
				}
				lexState = "value";
			},
			beforePropertyName: function beforePropertyName() {
				switch (c) {
					case "$":
					case "_":
						buffer = read();
						lexState = "identifierName";
						return;
					case "\\":
						read();
						lexState = "identifierNameStartEscape";
						return;
					case "}": return newToken("punctuator", read());
					case "\"":
					case "'":
						doubleQuote = read() === "\"";
						lexState = "string";
						return;
				}
				if (util.isIdStartChar(c)) {
					buffer += read();
					lexState = "identifierName";
					return;
				}
				throw invalidChar(read());
			},
			afterPropertyName: function afterPropertyName() {
				if (c === ":") return newToken("punctuator", read());
				throw invalidChar(read());
			},
			beforePropertyValue: function beforePropertyValue() {
				lexState = "value";
			},
			afterPropertyValue: function afterPropertyValue() {
				switch (c) {
					case ",":
					case "}": return newToken("punctuator", read());
				}
				throw invalidChar(read());
			},
			beforeArrayValue: function beforeArrayValue() {
				if (c === "]") return newToken("punctuator", read());
				lexState = "value";
			},
			afterArrayValue: function afterArrayValue() {
				switch (c) {
					case ",":
					case "]": return newToken("punctuator", read());
				}
				throw invalidChar(read());
			},
			end: function end() {
				throw invalidChar(read());
			}
		};
		function newToken(type, value) {
			return {
				type,
				value,
				line,
				column
			};
		}
		function literal(s) {
			for (var i = 0, list = s; i < list.length; i += 1) {
				var c = list[i];
				if (peek() !== c) throw invalidChar(read());
				read();
			}
		}
		function escape() {
			switch (peek()) {
				case "b":
					read();
					return "\b";
				case "f":
					read();
					return "\f";
				case "n":
					read();
					return "\n";
				case "r":
					read();
					return "\r";
				case "t":
					read();
					return "	";
				case "v":
					read();
					return "\v";
				case "0":
					read();
					if (util.isDigit(peek())) throw invalidChar(read());
					return "\0";
				case "x":
					read();
					return hexEscape();
				case "u":
					read();
					return unicodeEscape();
				case "\n":
				case "\u2028":
				case "\u2029":
					read();
					return "";
				case "\r":
					read();
					if (peek() === "\n") read();
					return "";
				case "1":
				case "2":
				case "3":
				case "4":
				case "5":
				case "6":
				case "7":
				case "8":
				case "9": throw invalidChar(read());
				case void 0: throw invalidChar(read());
			}
			return read();
		}
		function hexEscape() {
			var buffer = "";
			var c = peek();
			if (!util.isHexDigit(c)) throw invalidChar(read());
			buffer += read();
			c = peek();
			if (!util.isHexDigit(c)) throw invalidChar(read());
			buffer += read();
			return String.fromCodePoint(parseInt(buffer, 16));
		}
		function unicodeEscape() {
			var buffer = "";
			var count = 4;
			while (count-- > 0) {
				var c = peek();
				if (!util.isHexDigit(c)) throw invalidChar(read());
				buffer += read();
			}
			return String.fromCodePoint(parseInt(buffer, 16));
		}
		var parseStates = {
			start: function start() {
				if (token.type === "eof") throw invalidEOF();
				push();
			},
			beforePropertyName: function beforePropertyName() {
				switch (token.type) {
					case "identifier":
					case "string":
						key = token.value;
						parseState = "afterPropertyName";
						return;
					case "punctuator":
						pop();
						return;
					case "eof": throw invalidEOF();
				}
			},
			afterPropertyName: function afterPropertyName() {
				if (token.type === "eof") throw invalidEOF();
				parseState = "beforePropertyValue";
			},
			beforePropertyValue: function beforePropertyValue() {
				if (token.type === "eof") throw invalidEOF();
				push();
			},
			beforeArrayValue: function beforeArrayValue() {
				if (token.type === "eof") throw invalidEOF();
				if (token.type === "punctuator" && token.value === "]") {
					pop();
					return;
				}
				push();
			},
			afterPropertyValue: function afterPropertyValue() {
				if (token.type === "eof") throw invalidEOF();
				switch (token.value) {
					case ",":
						parseState = "beforePropertyName";
						return;
					case "}": pop();
				}
			},
			afterArrayValue: function afterArrayValue() {
				if (token.type === "eof") throw invalidEOF();
				switch (token.value) {
					case ",":
						parseState = "beforeArrayValue";
						return;
					case "]": pop();
				}
			},
			end: function end() {}
		};
		function push() {
			var value;
			switch (token.type) {
				case "punctuator":
					switch (token.value) {
						case "{":
							value = {};
							break;
						case "[": value = [];
					}
					break;
				case "null":
				case "boolean":
				case "numeric":
				case "string": value = token.value;
			}
			if (root === void 0) root = value;
			else {
				var parent = stack[stack.length - 1];
				if (Array.isArray(parent)) parent.push(value);
				else Object.defineProperty(parent, key, {
					value,
					writable: true,
					enumerable: true,
					configurable: true
				});
			}
			if (value !== null && typeof value === "object") {
				stack.push(value);
				if (Array.isArray(value)) parseState = "beforeArrayValue";
				else parseState = "beforePropertyName";
			} else {
				var current = stack[stack.length - 1];
				if (current == null) parseState = "end";
				else if (Array.isArray(current)) parseState = "afterArrayValue";
				else parseState = "afterPropertyValue";
			}
		}
		function pop() {
			stack.pop();
			var current = stack[stack.length - 1];
			if (current == null) parseState = "end";
			else if (Array.isArray(current)) parseState = "afterArrayValue";
			else parseState = "afterPropertyValue";
		}
		function invalidChar(c) {
			if (c === void 0) return syntaxError("JSON5: invalid end of input at " + line + ":" + column);
			return syntaxError("JSON5: invalid character '" + formatChar(c) + "' at " + line + ":" + column);
		}
		function invalidEOF() {
			return syntaxError("JSON5: invalid end of input at " + line + ":" + column);
		}
		function invalidIdentifier() {
			column -= 5;
			return syntaxError("JSON5: invalid identifier character at " + line + ":" + column);
		}
		function separatorChar(c) {
			console.warn("JSON5: '" + formatChar(c) + "' in strings is not valid ECMAScript; consider escaping");
		}
		function formatChar(c) {
			var replacements = {
				"'": "\\'",
				"\"": "\\\"",
				"\\": "\\\\",
				"\b": "\\b",
				"\f": "\\f",
				"\n": "\\n",
				"\r": "\\r",
				"	": "\\t",
				"\v": "\\v",
				"\0": "\\0",
				"\u2028": "\\u2028",
				"\u2029": "\\u2029"
			};
			if (replacements[c]) return replacements[c];
			if (c < " ") {
				var hexString = c.charCodeAt(0).toString(16);
				return "\\x" + ("00" + hexString).substring(hexString.length);
			}
			return c;
		}
		function syntaxError(message) {
			var err = new SyntaxError(message);
			err.lineNumber = line;
			err.columnNumber = column;
			return err;
		}
		return {
			parse,
			stringify: function stringify(value, replacer, space) {
				var stack = [];
				var indent = "";
				var propertyList;
				var replacerFunc;
				var gap = "";
				var quote;
				if (replacer != null && typeof replacer === "object" && !Array.isArray(replacer)) {
					space = replacer.space;
					quote = replacer.quote;
					replacer = replacer.replacer;
				}
				if (typeof replacer === "function") replacerFunc = replacer;
				else if (Array.isArray(replacer)) {
					propertyList = [];
					for (var i = 0, list = replacer; i < list.length; i += 1) {
						var v = list[i];
						var item = void 0;
						if (typeof v === "string") item = v;
						else if (typeof v === "number" || v instanceof String || v instanceof Number) item = String(v);
						if (item !== void 0 && propertyList.indexOf(item) < 0) propertyList.push(item);
					}
				}
				if (space instanceof Number) space = Number(space);
				else if (space instanceof String) space = String(space);
				if (typeof space === "number") {
					if (space > 0) {
						space = Math.min(10, Math.floor(space));
						gap = "          ".substr(0, space);
					}
				} else if (typeof space === "string") gap = space.substr(0, 10);
				return serializeProperty("", { "": value });
				function serializeProperty(key, holder) {
					var value = holder[key];
					if (value != null) {
						if (typeof value.toJSON5 === "function") value = value.toJSON5(key);
						else if (typeof value.toJSON === "function") value = value.toJSON(key);
					}
					if (replacerFunc) value = replacerFunc.call(holder, key, value);
					if (value instanceof Number) value = Number(value);
					else if (value instanceof String) value = String(value);
					else if (value instanceof Boolean) value = value.valueOf();
					switch (value) {
						case null: return "null";
						case true: return "true";
						case false: return "false";
					}
					if (typeof value === "string") return quoteString(value, false);
					if (typeof value === "number") return String(value);
					if (typeof value === "object") return Array.isArray(value) ? serializeArray(value) : serializeObject(value);
				}
				function quoteString(value) {
					var quotes = {
						"'": .1,
						"\"": .2
					};
					var replacements = {
						"'": "\\'",
						"\"": "\\\"",
						"\\": "\\\\",
						"\b": "\\b",
						"\f": "\\f",
						"\n": "\\n",
						"\r": "\\r",
						"	": "\\t",
						"\v": "\\v",
						"\0": "\\0",
						"\u2028": "\\u2028",
						"\u2029": "\\u2029"
					};
					var product = "";
					for (var i = 0; i < value.length; i++) {
						var c = value[i];
						switch (c) {
							case "'":
							case "\"":
								quotes[c]++;
								product += c;
								continue;
							case "\0": if (util.isDigit(value[i + 1])) {
								product += "\\x00";
								continue;
							}
						}
						if (replacements[c]) {
							product += replacements[c];
							continue;
						}
						if (c < " ") {
							var hexString = c.charCodeAt(0).toString(16);
							product += "\\x" + ("00" + hexString).substring(hexString.length);
							continue;
						}
						product += c;
					}
					var quoteChar = quote || Object.keys(quotes).reduce(function(a, b) {
						return quotes[a] < quotes[b] ? a : b;
					});
					product = product.replace(new RegExp(quoteChar, "g"), replacements[quoteChar]);
					return quoteChar + product + quoteChar;
				}
				function serializeObject(value) {
					if (stack.indexOf(value) >= 0) throw TypeError("Converting circular structure to JSON5");
					stack.push(value);
					var stepback = indent;
					indent = indent + gap;
					var keys = propertyList || Object.keys(value);
					var partial = [];
					for (var i = 0, list = keys; i < list.length; i += 1) {
						var key = list[i];
						var propertyString = serializeProperty(key, value);
						if (propertyString !== void 0) {
							var member = serializeKey(key) + ":";
							if (gap !== "") member += " ";
							member += propertyString;
							partial.push(member);
						}
					}
					var final;
					if (partial.length === 0) final = "{}";
					else {
						var properties;
						if (gap === "") {
							properties = partial.join(",");
							final = "{" + properties + "}";
						} else {
							var separator = ",\n" + indent;
							properties = partial.join(separator);
							final = "{\n" + indent + properties + ",\n" + stepback + "}";
						}
					}
					stack.pop();
					indent = stepback;
					return final;
				}
				function serializeKey(key) {
					if (key.length === 0) return quoteString(key, true);
					var firstChar = String.fromCodePoint(key.codePointAt(0));
					if (!util.isIdStartChar(firstChar)) return quoteString(key, true);
					for (var i = firstChar.length; i < key.length; i++) if (!util.isIdContinueChar(String.fromCodePoint(key.codePointAt(i)))) return quoteString(key, true);
					return key;
				}
				function serializeArray(value) {
					if (stack.indexOf(value) >= 0) throw TypeError("Converting circular structure to JSON5");
					stack.push(value);
					var stepback = indent;
					indent = indent + gap;
					var partial = [];
					for (var i = 0; i < value.length; i++) {
						var propertyString = serializeProperty(String(i), value);
						partial.push(propertyString !== void 0 ? propertyString : "null");
					}
					var final;
					if (partial.length === 0) final = "[]";
					else if (gap === "") final = "[" + partial.join(",") + "]";
					else {
						var separator = ",\n" + indent;
						var properties$1 = partial.join(separator);
						final = "[\n" + indent + properties$1 + ",\n" + stepback + "]";
					}
					stack.pop();
					indent = stepback;
					return final;
				}
			}
		};
	}));
}));
//#endregion
//#region src/common/jsonFile.ts
var import_dist = /* @__PURE__ */ __toESM(require_dist(), 1);
var HOST = hostname();
/**
* One JSON file, read-tolerant and crash-safe.
*
* - read: JSON5. A broken file is left in place, since it may be a hand edit; the last good value (or the
*   default) comes back with an error, and the next read retries.
* - write: to a temp file, then rename. Writes within one process are serialized.
* - update(): read-modify-write under a cross-process lock, for files two processes may touch at once.
*/
var JsonFile = class {
	file;
	options;
	writing = Promise.resolve();
	lastGood;
	lastWrittenHash = "";
	lockFile;
	lockTimeoutMs;
	constructor(file, options) {
		this.file = file;
		this.options = options;
		this.lockFile = options.lockFile ?? `${file}.lock`;
		this.lockTimeoutMs = options.lockTimeoutMs ?? 1e4;
	}
	shape(raw) {
		return this.options.normalize ? this.options.normalize(raw) : raw;
	}
	async read() {
		if (!existsSync(this.file)) return { data: this.lastGood ?? this.options.defaultValue() };
		let raw;
		try {
			raw = await readFile(this.file, "utf8");
		} catch (e) {
			return {
				data: this.lastGood ?? this.options.defaultValue(),
				error: e.message
			};
		}
		return this.parse(raw);
	}
	parse(raw) {
		try {
			const data = this.shape(import_dist.default.parse(raw));
			this.lastGood = data;
			return { data };
		} catch (e) {
			return {
				data: this.lastGood ?? this.options.defaultValue(),
				error: e.message
			};
		}
	}
	readSync() {
		if (!existsSync(this.file)) return { data: this.lastGood ?? this.options.defaultValue() };
		let raw;
		try {
			raw = readFileSync(this.file, "utf8");
		} catch (e) {
			return {
				data: this.lastGood ?? this.options.defaultValue(),
				error: e.message
			};
		}
		return this.parse(raw);
	}
	/** Skips the write queue: do not interleave with write(). */
	writeSync(data) {
		const content = JSON.stringify(data, null, 2) + "\n";
		this.lastGood = data;
		mkdirSync(path.dirname(this.file), { recursive: true });
		const tmp = `${this.file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
		writeFileSync(tmp, content, "utf8");
		try {
			renameSync(tmp, this.file);
		} catch {
			writeFileSync(this.file, content, "utf8");
			try {
				unlinkSync(tmp);
			} catch {}
		}
		this.lastWrittenHash = hash(content);
	}
	wasSelfWrite(raw) {
		return !!this.lastWrittenHash && hash(raw) === this.lastWrittenHash;
	}
	rawSync() {
		try {
			return readFileSync(this.file, "utf8");
		} catch {
			return;
		}
	}
	isSelfWriteOnDisk() {
		if (!this.lastWrittenHash) return false;
		try {
			return hash(readFileSync(this.file, "utf8")) === this.lastWrittenHash;
		} catch {
			return false;
		}
	}
	write(data) {
		const content = JSON.stringify(data, null, 2) + "\n";
		this.lastGood = data;
		this.writing = this.writing.catch(() => {}).then(() => this.writeAtomic(content));
		return this.writing;
	}
	async writeAtomic(content) {
		await mkdir(path.dirname(this.file), { recursive: true });
		const tmp = `${this.file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
		await writeFile(tmp, content, "utf8");
		try {
			await rename(tmp, this.file);
		} catch {
			await writeFile(this.file, content, "utf8");
			await unlink(tmp).catch(() => {});
		}
		this.lastWrittenHash = hash(content);
	}
	/** `mutator` gets the value read under the lock, which another process may have changed since. */
	async update(mutator) {
		const release = await this.acquireLock();
		try {
			const { data } = await this.read();
			const next = await mutator(data);
			await this.write(next);
			return next;
		} finally {
			await release();
		}
	}
	async acquireLock() {
		await mkdir(path.dirname(this.lockFile), { recursive: true });
		const record = {
			pid: process.pid,
			host: HOST,
			ts: Date.now()
		};
		const deadline = Date.now() + this.lockTimeoutMs;
		for (;;) try {
			const fh = await open(this.lockFile, "wx");
			await fh.writeFile(JSON.stringify(record), "utf8");
			await fh.close();
			let released = false;
			return async () => {
				if (released) return;
				released = true;
				await unlink(this.lockFile).catch(() => {});
			};
		} catch (e) {
			if (e.code !== "EEXIST") throw e;
			if (await this.reclaimIfStale()) continue;
			if (Date.now() >= deadline) throw new Error(`timed out acquiring lock ${path.basename(this.lockFile)}`);
			await delay(50);
		}
	}
	/** Remove the lock only if its owner is a dead process on THIS host. Across hosts pid is meaningless, so wait. */
	async reclaimIfStale() {
		let held;
		try {
			held = JSON.parse(await readFile(this.lockFile, "utf8"));
		} catch {
			return false;
		}
		if (held.host !== HOST) return false;
		if (isAlive(held.pid)) return false;
		await unlink(this.lockFile).catch(() => {});
		return true;
	}
};
function hash(content) {
	return createHash("sha1").update(content).digest("hex");
}
function isAlive(pid) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (e) {
		return e.code === "EPERM";
	}
}
function delay(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
//#endregion
//#region src/common/utils/misc.ts
/** 只补 oldObj 缺的属性 */
function mergeNewProperties(newObj, oldObj) {
	Object.keys(newObj).forEach((key) => {
		if (!oldObj.hasOwnProperty(key)) oldObj[key] = newObj[key];
		else if (typeof oldObj[key] === "object" && typeof newObj[key] === "object") mergeNewProperties(newObj[key], oldObj[key]);
		else if (typeof oldObj[key] === "object" || typeof newObj[key] === "object") oldObj[key] = newObj[key];
	});
}
/** 对象逐 key 递归, 数组和标量整体替换; patch 覆盖已有值 */
function deepMerge(base, patch) {
	if (!isPlainRecord(base) || !isPlainRecord(patch)) return patch;
	const result = { ...base };
	for (const [key, value] of Object.entries(patch)) result[key] = key in base ? deepMerge(base[key], value) : value;
	return result;
}
function isPlainRecord(value) {
	return !!value && typeof value === "object" && !Array.isArray(value);
}
//#endregion
//#region src/common/platform.ts
var platform_exports = /* @__PURE__ */ __exportAll({
	normalizePlatform: () => normalizePlatform,
	normalizePlatformId: () => normalizePlatformId
});
/** NTQQ used the product name as its platform key before it was renamed to the protocol name. */
function normalizePlatform(platform) {
	return platform === "luckylillia" ? "ntqq" : platform;
}
/** Only rewrite the complete legacy platform prefix; ids and unrelated names remain untouched. */
function normalizePlatformId(id) {
	return id.startsWith("luckylillia:") ? `ntqq:${id.slice(12)}` : id;
}
//#endregion
//#region src/plugin/host/scope.ts
var strings$1 = (value, normalize) => Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === "string").map((item) => normalize(item.trim())).filter(Boolean))] : [];
function normalizeFilter(value) {
	if (!value || typeof value !== "object") return;
	const { mode, ids } = value;
	const list = strings$1(ids, normalizePlatformId);
	if (mode !== "allow" && mode !== "deny" || mode === "deny" && !list.length) return;
	return {
		mode,
		ids: list
	};
}
/** Drops what is malformed or lets everything through anyway; undefined when nothing is left. */
function normalizeScope(value) {
	if (!value || typeof value !== "object") return;
	const input = value;
	const scope = {};
	const platforms = strings$1(input.platforms, normalizePlatform);
	if (platforms.length) scope.platforms = platforms;
	const bots = strings$1(input.bots, normalizePlatformId);
	if (bots.length) scope.bots = bots;
	const guilds = normalizeFilter(input.guilds);
	if (guilds) scope.guilds = guilds;
	const users = normalizeFilter(input.users);
	if (users) scope.users = users;
	if (input.direct === false) scope.direct = false;
	return Object.keys(scope).length ? scope : void 0;
}
function listed(filter, platform, ...ids) {
	return ids.some((id) => id !== void 0 && filter.ids.some((value) => value === id || normalizePlatformId(value) === `${platform}:${id}`));
}
var passes = (filter, found) => filter.mode === "allow" ? found : !found;
/**
* Whether an entry with this scope takes an event from `place`. The group filter only judges group events: private
* chats answer to `direct`, events without a channel to neither. An event without a user passes the user filter.
*/
function acceptsScope(scope, place) {
	if (!scope) return true;
	const platform = normalizePlatform(place.platform);
	if (scope.platforms && !scope.platforms.some((value) => normalizePlatform(value) === platform)) return false;
	if (scope.bots && !scope.bots.some((value) => normalizePlatformId(value) === `${platform}:${place.selfId}`)) return false;
	if (place.isDirect) {
		if (scope.direct === false) return false;
	} else if (scope.guilds && (place.guildId || place.channelId)) {
		if (!passes(scope.guilds, listed(scope.guilds, platform, place.guildId, place.channelId))) return false;
	}
	if (scope.users && place.userId && !passes(scope.users, listed(scope.users, platform, place.userId))) return false;
	return true;
}
//#endregion
//#region src/plugin/host/store.ts
var PluginStore = class {
	file;
	jsonFile;
	constructor(file) {
		this.file = file;
		this.jsonFile = new JsonFile(file, {
			defaultValue: () => ({
				version: 1,
				entries: []
			}),
			normalize: normalize$1
		});
	}
	load() {
		return this.jsonFile.read();
	}
	save(data) {
		return this.jsonFile.write(normalize$1(data));
	}
};
function newEntryId(taken) {
	let id;
	do
		id = randomBytes(4).toString("hex");
	while (taken.has(id));
	return id;
}
function normalize$1(value) {
	const input = value && typeof value === "object" ? value : {};
	const seen = /* @__PURE__ */ new Set();
	const entries = [];
	for (const entry of Array.isArray(input.entries) ? input.entries : []) {
		if (!entry || typeof entry.id !== "string" || typeof entry.name !== "string" || seen.has(entry.id)) continue;
		seen.add(entry.id);
		const scope = normalizeScope(entry.scope);
		if (scope) entry.scope = scope;
		else delete entry.scope;
		if (entry.name === "builtin:commands" && entry.config && typeof entry.config === "object" && !Array.isArray(entry.config)) {
			const config = entry.config;
			if (Array.isArray(config.owners)) config.owners = config.owners.map((owner) => typeof owner === "string" ? normalizePlatformId(owner) : owner);
		}
		entries.push(entry);
	}
	const data = {
		version: 1,
		entries
	};
	const retained = [];
	const reserved = new Set(seen);
	for (const entry of Array.isArray(input.retained) ? input.retained : []) {
		if (!entry || typeof entry.id !== "string" || typeof entry.name !== "string" || entry.name.startsWith("builtin:") || reserved.has(entry.id)) continue;
		reserved.add(entry.id);
		const saved = {
			id: entry.id,
			name: entry.name,
			disabled: true
		};
		if (Object.hasOwn(entry, "config")) saved.config = entry.config;
		const scope = normalizeScope(entry.scope);
		if (scope) saved.scope = scope;
		retained.push(saved);
	}
	if (retained.length) data.retained = retained;
	if (typeof input.hmr === "boolean") data.hmr = input.hmr;
	if (input.ui !== void 0) data.ui = normalizeUi(input.ui);
	if (input.messageOrder !== void 0) data.messageOrder = strings(input.messageOrder).filter((id) => seen.has(id));
	if (input.trusted !== void 0) data.trusted = strings(input.trusted);
	return data;
}
var strings = (value) => Array.isArray(value) ? [...new Set(value.filter((item) => typeof item === "string" && !!item))] : [];
function normalizeUi(value) {
	const input = value && typeof value === "object" ? value : {};
	const order = {};
	if (input.order && typeof input.order === "object") {
		for (const [key, position] of Object.entries(input.order)) if (typeof position === "number" && Number.isFinite(position)) order[key] = position;
	}
	return {
		hidden: strings(input.hidden),
		order
	};
}
//#endregion
//#region src/main/config/defaultConfig.ts
var ob11Default = {
	enable: true,
	connect: []
};
var satoriDefault = {
	enable: false,
	host: "127.0.0.1",
	port: 5600,
	token: ""
};
var milkyDefault = {
	enable: false,
	reportSelfMessage: false,
	http: {
		host: "127.0.0.1",
		port: 3010,
		prefix: "",
		accessToken: ""
	},
	webhook: {
		urls: [],
		accessToken: ""
	}
};
var webuiDefault = {
	enable: true,
	host: "127.0.0.1",
	port: 3080
};
/** The adapters' defaults; default_config.json's sections override them for a new entry. */
var adapterDefaults = {
	ob11: ob11Default,
	satori: satoriDefault,
	milky: milkyDefault
};
var defaultConfig = {
	webui: webuiDefault,
	log: true,
	musicCardSignUrl: "https://ss.xingzhige.com/music_card/card",
	msgCacheExpire: 120,
	ffmpeg: "",
	logLevel: "info"
};
//#endregion
//#region src/main/config/upgrade.ts
var TEMPLATE_FILE = [import.meta.dirname, path.dirname(import.meta.dirname)].map((dir) => path.join(dir, "default_config.json")).find((file) => fs.existsSync(file)) ?? path.join(import.meta.dirname, "default_config.json");
/** Top-level keys no version reads any more: dropped from the settings file and from incoming old-shape configs. */
var DEPRECATED_KEYS = [
	"onlyLocalhost",
	"autoDeleteFile",
	"autoDeleteFileSecond",
	"cardMsgSignUrl",
	"enableLocalFile2Url"
];
/** The sections of the old config file that now live in the adapters' plugin entries. */
var ADAPTER_KEYS = [
	"ob11",
	"satori",
	"milky"
];
var ADAPTER_ENTRIES = {
	ob11: "@luckylillia-dev/plugin-onebot11",
	satori: "builtin:satori",
	milky: "@luckylillia-dev/plugin-milky"
};
function readTemplate(onError) {
	const template = {
		...defaultConfig,
		...adapterDefaults
	};
	try {
		Object.assign(template, import_dist.default.parse(fs.readFileSync(TEMPLATE_FILE, "utf-8")));
	} catch (e) {
		onError?.(e);
	}
	return template;
}
/** The settings a new instance starts from: the code defaults overlaid with default_config.json. */
function templateConfig(onError) {
	const template = readTemplate(onError);
	for (const key of ADAPTER_KEYS) delete template[key];
	return template;
}
/** An adapter's section of default_config.json, what its plugin entry starts with. */
function templateSection(key) {
	return structuredClone(readTemplate()[key] ?? adapterDefaults[key]);
}
function upgradeConfig(oldConfig) {
	let migratedConfig = oldConfig;
	if ("musicSignUrl" in oldConfig) {
		oldConfig.musicCardSignUrl ??= oldConfig.musicSignUrl;
		delete oldConfig.musicSignUrl;
	}
	if (/linyuchen|xingzhige/.test(oldConfig.cardMsgSignUrl ?? "")) oldConfig.musicCardSignUrl ??= oldConfig.cardMsgSignUrl;
	if (oldConfig.musicCardSignUrl?.includes("linyuchen")) oldConfig.musicCardSignUrl = defaultConfig.musicCardSignUrl;
	if (oldConfig.ob11 && !Array.isArray(oldConfig.ob11.connect)) {
		const ob11 = oldConfig.ob11;
		migratedConfig = {
			...oldConfig,
			ob11: {
				enable: ob11.enable || false,
				connect: [
					{
						type: "ws",
						enable: ob11.enableWs || false,
						port: ob11.wsPort || 3001,
						heartInterval: oldConfig.heartInterval || 3e4,
						token: ob11.token || "",
						messageFormat: ob11.messagePostFormat || "array",
						reportSelfMessage: ob11.reportSelfMessage || false,
						reportOfflineMessage: oldConfig.receiveOfflineMsg || false,
						debug: oldConfig.debug || false
					},
					{
						type: "ws-reverse",
						enable: ob11.enableWsReverse || false,
						url: ob11.wsReverseUrls && ob11.wsReverseUrls[0] || "",
						heartInterval: oldConfig.heartInterval || 3e4,
						token: ob11.token || "",
						messageFormat: ob11.messagePostFormat || "array",
						reportSelfMessage: ob11.reportSelfMessage || false,
						reportOfflineMessage: oldConfig.receiveOfflineMsg || false,
						debug: oldConfig.debug || false
					},
					{
						type: "http",
						enable: ob11.enableHttp || false,
						port: ob11.httpPort || 3e3,
						token: ob11.token || "",
						messageFormat: ob11.messagePostFormat || "array",
						reportSelfMessage: ob11.reportSelfMessage || false,
						reportOfflineMessage: oldConfig.receiveOfflineMsg || false,
						debug: oldConfig.debug || false
					},
					{
						type: "http-post",
						enable: ob11.enableHttpPost || false,
						url: ob11.httpPostUrls && ob11.httpPostUrls[0] || "",
						enableHeart: ob11.enableHttpHeart || false,
						heartInterval: oldConfig.heartInterval || 3e4,
						token: ob11.httpSecret || "",
						messageFormat: ob11.messagePostFormat || "array",
						reportSelfMessage: ob11.reportSelfMessage || false,
						reportOfflineMessage: oldConfig.receiveOfflineMsg || false,
						debug: oldConfig.debug || false
					}
				]
			}
		};
	}
	if ("onlyLocalhost" in oldConfig) {
		const host = oldConfig.onlyLocalhost ? "127.0.0.1" : "";
		if (migratedConfig.webui && !migratedConfig.webui.host) migratedConfig.webui.host = host;
		if (migratedConfig.satori && !migratedConfig.satori.host) migratedConfig.satori.host = host;
		if (migratedConfig.milky?.http && !migratedConfig.milky.http.host) migratedConfig.milky.http.host = host;
		if (Array.isArray(migratedConfig.ob11?.connect)) {
			for (const conn of migratedConfig.ob11.connect) if ((conn.type === "ws" || conn.type === "http") && !conn.host) conn.host = host;
		}
		delete migratedConfig.onlyLocalhost;
	}
	return migratedConfig;
}
//#endregion
//#region src/plugin/host/renamed.ts
var renamed_exports = /* @__PURE__ */ __exportAll({
	RENAMED_PACKAGES: () => RENAMED_PACKAGES,
	currentPackageName: () => currentPackageName,
	previousPackageName: () => previousPackageName,
	withCurrentNames: () => withCurrentNames
});
/**
* The packages that moved to the @luckylillia-dev scope (2026-11-20), old name -> new name. Plugins published
* before still import the old SDK name and declare their peers and llbot.dependencies by the old names, installs
* still have the old packages on disk and their settings and data under the old names: all of it keeps working
* as the new name (resolve-hook, manifest, the plugin service) and is moved over once (migrateRenamedPackages).
*/
var RENAMED_PACKAGES = {
	"@luckylillia/plugin-sdk": "@luckylillia-dev/plugin-sdk",
	"@luckylillia/market": "@luckylillia-dev/market",
	"@luckylillia/plugin-nt-protocol": "@luckylillia-dev/plugin-nt-protocol",
	"@luckylillia/plugin-onebot11": "@luckylillia-dev/plugin-onebot11",
	"@luckylillia/plugin-milky": "@luckylillia-dev/plugin-milky",
	"@luckylillia/plugin-webqq": "@luckylillia-dev/plugin-webqq",
	"@luckylillia/plugin-ntqq-offline-email": "@luckylillia-dev/plugin-ntqq-offline-email",
	"@luckylillia/plugin-aiprovider": "@luckylillia-dev/plugin-aiprovider",
	"@luckylillia/plugin-repeat-mute": "@luckylillia-dev/plugin-repeat-mute",
	"@luckylillia/plugin-telegram-protocol": "@luckylillia-dev/plugin-telegram-protocol",
	"@luckylillia/plugin-theme-liuguang": "@luckylillia-dev/plugin-theme-liuguang",
	"@luckylillia/plugin-theme-paper": "@luckylillia-dev/plugin-theme-paper",
	"lucky-lillia-plugin-aiimgdetector": "@luckylillia-dev/plugin-aiimgdetector",
	"lucky-lillia-plugin-blipreview": "@luckylillia-dev/plugin-blipreview",
	"lucky-lillia-plugin-ffmpeg": "@luckylillia-dev/plugin-ffmpeg"
};
/** A package's name now: the new one for a renamed package, else as it is. */
function currentPackageName(name) {
	return Object.hasOwn(RENAMED_PACKAGES, name) ? RENAMED_PACKAGES[name] : name;
}
/** The name a renamed package had before, if it was renamed. */
function previousPackageName(name) {
	return Object.keys(RENAMED_PACKAGES).find((old) => RENAMED_PACKAGES[old] === name);
}
/** A record keyed by package names (peerDependencies, llbot.dependencies) with the old names as the new. */
function withCurrentNames(record) {
	if (!record) return record;
	const result = {};
	for (const [name, value] of Object.entries(record)) {
		const current = currentPackageName(name);
		if (current === name || !Object.hasOwn(record, current)) result[current] = value;
	}
	return result;
}
//#endregion
//#region src/main/config/migrate.ts
/**
* One-time move into data/instances/ (config-storage §9): the most recently used account becomes the default
* instance, every other account whose settings differ gets one named after its QQ number, and the files all
* accounts shared are copied into each. Built in instances.migrating/ and renamed into place at the end, so a
* crash halfway reruns the whole migration.
*/
function migrateToInstances(log) {
	if (existsSync(instancesDir())) {
		reportLeftovers(log);
		return;
	}
	const accounts = findAccounts(log).sort((a, b) => b.mtimeMs - a.mtimeMs);
	const instanceWide = readJson(log, path.join(legacyPaths.configDir(), "global", "settings.json"));
	const email = newest(readJson(log, legacyPaths.email()), readJson(log, path.join(legacyPaths.configDir(), "global", "email.json")));
	const plugins = newest(readJson(log, legacyPaths.pluginsFile()), readJson(log, path.join(legacyPaths.configDir(), "global", "plugins.json")));
	const pluginData = existsSync(legacyPaths.pluginData()) ? legacyPaths.pluginData() : void 0;
	if (!accounts.length && !instanceWide && !email && !plugins && !pluginData) return;
	const baseline = accounts[0] ?? (instanceWide && {
		...instanceWide,
		uin: ""
	});
	const instances = [{
		name: DEFAULT_INSTANCE,
		settings: baseline?.value,
		from: accounts[0]?.uin
	}];
	for (const account of accounts.slice(1)) if (deepEqual(normalize(account.value), normalize(baseline.value))) log.info(`QQ ${account.uin} 的配置和最近使用的 QQ ${baseline.uin} 相同，以后用实例 ${DEFAULT_INSTANCE}`);
	else instances.push({
		name: account.uin,
		settings: account.value,
		from: account.uin
	});
	const staging = `${instancesDir()}.migrating`;
	rmSync(staging, {
		recursive: true,
		force: true
	});
	for (const { name, settings } of instances) {
		const dir = path.join(staging, name);
		mkdirSync(dir, { recursive: true });
		if (settings) writeJson(path.join(dir, INSTANCE_FILES.settings), settings);
		if (email) writeJson(path.join(dir, INSTANCE_FILES.email), email.value);
		writeJson(path.join(dir, INSTANCE_FILES.plugins), keepLoginMethod(plugins?.value));
	}
	if (pluginData) renameSync(pluginData, path.join(staging, DEFAULT_INSTANCE, INSTANCE_FILES.pluginData));
	renameSync(staging, instancesDir());
	const sources = /* @__PURE__ */ new Set([
		...accounts.flatMap((account) => account.sources),
		...instanceWide?.sources ?? [],
		...email?.sources ?? [],
		...plugins?.sources ?? []
	]);
	const configDir = legacyPaths.configDir();
	if (existsSync(configDir)) {
		for (const source of [...sources]) if (source.startsWith(configDir + path.sep)) sources.delete(source);
		sources.add(configDir);
	}
	for (const source of sources) retire(source);
	for (const { name, from } of instances) {
		const what = from ? `QQ ${from} 的配置` : "没有登录过的旧配置";
		log.info(`已把${what}迁到实例 ${name}（data/instances/${name}/）`);
		if (name !== "default") log.info(`QQ ${name} 的配置和 ${DEFAULT_INSTANCE} 不同，单独放在实例 ${name}：用 --instance ${name} 启动就会用它`);
	}
	log.info("登录方式沿用旧版的纯协议 · Linux，可以在 WebUI 的「NTQQ 协议」页更改");
	if (sources.size) log.info(`旧配置文件已改名为 *.bak：${[...sources].map((source) => path.relative(DATA_DIR, source)).join("、")}`);
}
/**
* Released versions logged in with the pure protocol on Linux unless launched otherwise. The NT protocol plugin
* defaults to the official QQ client bridge and macOS since 2026-11-02, so an upgraded install gets the old ones
* written into its entry (launch flags still win). An entry the unreleased layout already had stays as it is,
* and so does a file that has no entry list to add to.
*/
function keepLoginMethod(plugins) {
	if (plugins && !Array.isArray(plugins.entries)) return plugins;
	const file = plugins ?? {
		version: 1,
		entries: []
	};
	if (!file.entries.some((entry) => entry?.name === "builtin:nt-protocol" || entry?.name === "@luckylillia-dev/plugin-nt-protocol")) {
		const id = newEntryId(new Set(file.entries.map((entry) => entry?.id)));
		file.entries.push({
			id,
			name: "builtin:nt-protocol",
			config: {
				mode: "direct",
				protocol: "linux"
			}
		});
	}
	return file;
}
/**
* Moves what the bot's own files still hold for the builtins into the current instance's plugins.json: the
* adapters' sections of settings.json, whose `enable` becomes the entry switch, and email.json. Runs at every
* start, so a section something writes there later (an old desktop app, a hand edit) is taken over as well.
*/
function liftBuiltinSettings(log) {
	const settingsFile = configPaths.settings();
	const emailFile = configPaths.email();
	const pluginsFile = configPaths.plugins();
	const settings = readJson(log, settingsFile)?.value;
	const sections = ADAPTER_KEYS.filter((key) => settings?.[key] !== void 0);
	const email = readJson(log, emailFile)?.value;
	if (!sections.length && !email) return;
	const plugins = readJson(log, pluginsFile)?.value;
	if (existsSync(pluginsFile) && !Array.isArray(plugins?.entries)) {
		log.warn(`${path.relative(DATA_DIR, pluginsFile)} 读不出来，内置插件的设置先不搬，修好后下次启动再搬`);
		return;
	}
	const file = plugins ?? {
		version: 1,
		entries: []
	};
	const upgraded = upgradeConfig(structuredClone(settings ?? {}));
	for (const key of sections) {
		const { enable, ...config } = upgraded[key];
		setEntry(file, ADAPTER_ENTRIES[key], config, enable ?? adapterDefaults[key].enable);
		delete settings[key];
	}
	if (email) {
		const { enabled, ...config } = email;
		setEntry(file, "@luckylillia-dev/plugin-ntqq-offline-email", config, !!enabled);
	}
	writeJson(pluginsFile, file);
	if (sections.length) writeJson(settingsFile, settings);
	if (email) retire(emailFile);
	const moved = [...sections, ...email ? ["email"] : []];
	log.info(`内置插件的设置（${moved.join("、")}）已从实例的 settings.json / email.json 搬进 plugins.json`);
}
/**
* The NT protocol plugin's login method by its NativeQQ names (2026-11-02): the official QQ client bridge was mode
* `pmhq`, its settings the key `pmhq`. Runs at every start, under the instance lock like the rest.
*/
function renameNativeQQSettings(log) {
	const pluginsFile = configPaths.plugins();
	const plugins = readJson(log, pluginsFile)?.value;
	if (!Array.isArray(plugins?.entries)) return;
	const config = plugins.entries.find((item) => item?.name === "builtin:nt-protocol" || item?.name === "@luckylillia-dev/plugin-nt-protocol")?.config;
	if (!config || typeof config !== "object" || config.mode !== "pmhq" && !("pmhq" in config)) return;
	if (config.mode === "pmhq") config.mode = "nativeqq";
	if ("pmhq" in config) {
		config.nativeQQ ??= config.pmhq;
		delete config.pmhq;
	}
	writeJson(pluginsFile, plugins);
	log.info("NTQQ 协议的登录方式设置已改用 NativeQQ 的名字");
}
var EXTRACTED_PLUGINS = {
	"builtin:nt-protocol": "@luckylillia-dev/plugin-nt-protocol",
	"builtin:onebot11": "@luckylillia-dev/plugin-onebot11",
	"builtin:milky": "@luckylillia-dev/plugin-milky",
	"builtin:email-notification": "@luckylillia-dev/plugin-ntqq-offline-email",
	"builtin:webqq": "@luckylillia-dev/plugin-webqq"
};
/** NTQQ messaging is owned by the protocol package now; the old core entry has no independent settings. */
function migrateNTQQMessaging(log) {
	const file = configPaths.plugins();
	const data = readJson(log, file)?.value;
	if (!Array.isArray(data?.entries)) return;
	const retired = "builtin:ntqq-universal";
	let changed = false;
	const removedIds = /* @__PURE__ */ new Set();
	const keep = (entry) => {
		if (entry?.name !== retired) return true;
		removedIds.add(entry.id);
		changed = true;
		return false;
	};
	data.entries = data.entries.filter(keep);
	if (Array.isArray(data.retained)) data.retained = data.retained.filter(keep);
	if (Array.isArray(data.messageOrder)) data.messageOrder = data.messageOrder.filter((id) => !removedIds.has(id));
	const retiredKey = (key) => typeof key === "string" && (key === retired || key.startsWith(retired + "|"));
	if (data.ui && typeof data.ui === "object" && !Array.isArray(data.ui)) {
		if (Array.isArray(data.ui.hidden)) data.ui.hidden = data.ui.hidden.filter((key) => {
			if (!retiredKey(key)) return true;
			changed = true;
			return false;
		});
		const order = data.ui.order;
		if (order && typeof order === "object" && !Array.isArray(order)) for (const key of Object.keys(order)) {
			if (!retiredKey(key)) continue;
			delete order[key];
			changed = true;
		}
	}
	if (!changed) return;
	writeJson(file, data);
	log.info("NTQQ 消息服务已并入 NTQQ 协议插件，旧内置条目已清理");
}
/** Migrate identities only; packages are installed by the user and never receive implicit third-party trust. */
function migrateExtractedPlugins(log) {
	const file = configPaths.plugins();
	const data = readJson(log, file)?.value;
	if (!Array.isArray(data?.entries)) return;
	const extracted = new Set(Object.values(EXTRACTED_PLUGINS));
	const entries = [...data.entries, ...Array.isArray(data.retained) ? data.retained : []].filter((entry) => entry && typeof entry.name === "string");
	if (!entries.filter((entry) => Object.hasOwn(EXTRACTED_PLUGINS, entry.name) || extracted.has(entry.name)).length) return;
	let changed = false;
	if (data.trusted === void 0) {
		data.trusted = [...new Set(data.entries.filter((entry) => entry && !entry.disabled && typeof entry.name === "string").map((entry) => entry.name).filter((name) => !name.startsWith("builtin:") && !extracted.has(name)))];
		changed = true;
	}
	for (const entry of entries) {
		if (!Object.hasOwn(EXTRACTED_PLUGINS, entry.name)) continue;
		entry.name = EXTRACTED_PLUGINS[entry.name];
		changed = true;
	}
	const uiKey = (key) => {
		const split = key.indexOf("|");
		const name = split < 0 ? key : key.slice(0, split);
		return Object.hasOwn(EXTRACTED_PLUGINS, name) ? EXTRACTED_PLUGINS[name] + key.slice(name.length) : key;
	};
	if (data.ui && typeof data.ui === "object" && !Array.isArray(data.ui)) {
		if (Array.isArray(data.ui.hidden)) data.ui.hidden = data.ui.hidden.map((key) => {
			if (typeof key !== "string") return key;
			const renamed = uiKey(key);
			if (renamed !== key) changed = true;
			return renamed;
		});
		const order = data.ui.order;
		for (const [key, position] of Object.entries(order && typeof order === "object" && !Array.isArray(order) ? order : {})) {
			const renamed = uiKey(key);
			if (renamed === key) continue;
			if (!Object.hasOwn(order, renamed)) order[renamed] = position;
			delete order[key];
			changed = true;
		}
	}
	if (!changed) return;
	writeJson(file, data);
	log.info("NTQQ、OneBot 11、Milky、WebQQ 和 NTQQ掉线邮件通知已改为第三方插件，原设置和实例标识已保留；请安装插件并确认信任后启用");
	for (const name of extracted) {
		const duplicates = data.entries.filter((entry) => entry?.name === name && !entry.disabled);
		if (duplicates.length > 1) log.warn(`${name} 存在多个启用条目（${duplicates.map((entry) => entry.id).join("、")}），配置均已保留；请在插件页选择要使用的条目并停用其他条目`);
	}
}
/**
* The packages that moved to @luckylillia-dev (2026-11-20, plugin/host/renamed.ts): their entries, saved entries,
* trust and WebUI keys, and their data directories go from the old names to the new. Packages still installed
* under the old names load as the new ones until they are updated, so nothing has to be reinstalled now. Runs at
* every start, before the migrations that look for the plugins by their new names; a directory both names have is
* left for the user to merge.
*/
/**
* The WebUI password used to be each instance's (data/instances/<name>/webui_token.txt) and is now
* data/webui_token.txt for all of them. Without that file, the first password found becomes it: the instance
* starting now, then default, then the others. Otherwise an upgrade would leave the WebUI without a password,
* for anyone who reaches it to set. The old files stay, unused.
*/
function migrateWebuiToken(log, first) {
	const target = configPaths.webuiToken();
	if (existsSync(target)) return;
	const names = [...new Set([
		first,
		DEFAULT_INSTANCE,
		...list(instancesDir())
	].filter((name) => !!name))];
	for (const name of names) {
		const source = path.join(instancesDir(), name, "webui_token.txt");
		try {
			if (!readFileSync(source, "utf8").trim()) continue;
			mkdirSync(path.dirname(target), { recursive: true });
			copyFileSync(source, target);
			log.info(`WebUI 改为所有实例共用一个密码：沿用实例 ${name} 的密码，现在保存在 ${path.relative(DATA_DIR, target)}`);
			return;
		} catch {}
	}
}
function migrateRenamedPackages(log) {
	const renamed = (name) => typeof name === "string" && Object.hasOwn(RENAMED_PACKAGES, name) ? RENAMED_PACKAGES[name] : void 0;
	const file = configPaths.plugins();
	const data = readJson(log, file)?.value;
	if (Array.isArray(data?.entries)) {
		const moved = /* @__PURE__ */ new Set();
		let changed = false;
		for (const entry of [...data.entries, ...Array.isArray(data.retained) ? data.retained : []]) {
			const next = entry && typeof entry === "object" ? renamed(entry.name) : void 0;
			if (!next) continue;
			moved.add(`${entry.name} → ${next}`);
			entry.name = next;
			changed = true;
		}
		if (Array.isArray(data.trusted)) {
			const trusted = [...new Set(data.trusted.map((name) => renamed(name) ?? name))];
			if (!deepEqual(trusted, data.trusted)) {
				data.trusted = trusted;
				changed = true;
			}
		}
		const uiKey = (key) => {
			const split = key.indexOf("|");
			const name = split < 0 ? key : key.slice(0, split);
			const next = renamed(name);
			return next ? next + key.slice(name.length) : key;
		};
		if (data.ui && typeof data.ui === "object" && !Array.isArray(data.ui)) {
			if (Array.isArray(data.ui.hidden)) {
				const hidden = data.ui.hidden.map((key) => typeof key === "string" ? uiKey(key) : key);
				if (!deepEqual(hidden, data.ui.hidden)) {
					data.ui.hidden = hidden;
					changed = true;
				}
			}
			const order = data.ui.order;
			for (const [key, position] of Object.entries(order && typeof order === "object" && !Array.isArray(order) ? order : {})) {
				const next = uiKey(key);
				if (next === key) continue;
				if (!Object.hasOwn(order, next)) order[next] = position;
				delete order[key];
				changed = true;
			}
		}
		if (changed) {
			writeJson(file, data);
			log.info(`插件已改用 @luckylillia-dev 包名，设置随之迁移：${[...moved].join("、") || "信任与界面设置"}。旧包名的已装插件照常使用，在插件市场更新后换成新包`);
		}
	}
	for (const root of [configPaths.pluginData(), configPaths.sharedPluginData()]) for (const [previous, current] of Object.entries(RENAMED_PACKAGES)) {
		const from = path.join(root, previous.replace("/", "+"));
		const to = path.join(root, current.replace("/", "+"));
		if (!existsSync(from)) continue;
		if (existsSync(to)) {
			log.warn(`插件 ${current} 的数据目录已存在，旧包名 ${previous} 的数据仍在 ${path.relative(DATA_DIR, from)}，需要的话请手动合并`);
			continue;
		}
		renameSync(from, to);
		log.info(`插件数据已从 ${path.relative(DATA_DIR, from)} 移到 ${path.relative(DATA_DIR, to)}`);
	}
}
function setEntry(file, name, config, enabled) {
	const previous = Object.keys(EXTRACTED_PLUGINS).find((key) => EXTRACTED_PLUGINS[key] === name);
	let entry = file.entries.find((item) => item?.name === name) ?? (previous ? file.entries.find((item) => item?.name === previous) : void 0);
	if (!entry) {
		entry = {
			id: newEntryId(new Set(file.entries.map((item) => item?.id))),
			name
		};
		file.entries.push(entry);
	}
	entry.config = config;
	if (enabled) delete entry.disabled;
	else entry.disabled = true;
}
/**
* Each account's complete settings, from the old per-account file or from the unreleased layout. An account in
* both had its old file migrated already: one that is back was rewritten by something that does not know the
* new layout (an old desktop app, with its own defaults), so the unreleased layout wins.
*/
function findAccounts(log) {
	const byUin = /* @__PURE__ */ new Map();
	for (const name of list(DATA_DIR)) {
		const uin = LEGACY_ACCOUNT_FILE.exec(name)?.[1];
		if (!uin) continue;
		const found = readJson(log, legacyPaths.account(uin));
		if (found) byUin.set(uin, {
			...found,
			uin
		});
	}
	const offer = (account) => {
		const legacy = byUin.get(account.uin);
		byUin.set(account.uin, {
			...account,
			sources: [...legacy?.sources ?? [], ...account.sources]
		});
	};
	const accountsDir = path.join(legacyPaths.configDir(), "accounts");
	const instanceWide = readJson(log, path.join(legacyPaths.configDir(), "global", "settings.json"));
	for (const uin of list(accountsDir)) {
		if (existsSync(path.join(accountsDir, uin, "plugins.json"))) log.warn(`QQ ${uin} 的插件账号覆盖配置（data/config/accounts/${uin}/plugins.json）不再支持，没有迁移`);
		const found = readJson(log, path.join(accountsDir, uin, "settings.json"));
		if (!found) continue;
		offer({
			uin,
			value: {
				...instanceWide?.value,
				...found.value
			},
			mtimeMs: found.mtimeMs,
			sources: found.sources
		});
	}
	return [...byUin.values()];
}
/** What the bot would make of these settings, so two accounts compare equal when they would behave the same. */
function normalize(config) {
	const upgraded = upgradeConfig(structuredClone(config));
	mergeNewProperties(templateConfig(), upgraded);
	delete upgraded.webui?.token;
	return upgraded;
}
function newest(...found) {
	const present = found.filter((item) => !!item);
	if (!present.length) return;
	return {
		...present.reduce((a, b) => b.mtimeMs > a.mtimeMs ? b : a),
		sources: present.flatMap((item) => item.sources)
	};
}
function readJson(log, file) {
	if (!existsSync(file)) return;
	try {
		return {
			value: import_dist.default.parse(readFileSync(file, "utf8")),
			mtimeMs: statSync(file).mtimeMs,
			sources: [file]
		};
	} catch (e) {
		log.warn(`${path.relative(DATA_DIR, file)} 解析失败，没有迁移，原样留着：${e.message}`);
	}
}
function writeJson(file, value) {
	new JsonFile(file, { defaultValue: () => ({}) }).writeSync(value);
}
function list(dir) {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}
/** Renames to *.bak, or *.bak.1, ... when an earlier migration already left a *.bak there. */
function retire(file) {
	let target = `${file}.bak`;
	for (let n = 1; existsSync(target); n++) target = `${file}.bak.${n}`;
	renameSync(file, target);
}
/**
* Old files that showed up again after the migration: whatever wrote them, typically a desktop app that has
* not been updated, does not know about instances, so their content is not used.
*/
function reportLeftovers(log) {
	const leftovers = list(DATA_DIR).filter((name) => LEGACY_ACCOUNT_FILE.test(name)).map((name) => path.join(DATA_DIR, name));
	for (const file of [legacyPaths.email(), legacyPaths.configDir()]) if (existsSync(file)) leftovers.push(file);
	for (const file of leftovers) log.warn(`${path.relative(DATA_DIR, file)} 已不再读取（配置都在 data/instances/<实例名>/ 下），它的内容不会生效；可能是没升级的桌面端写的`);
}
//#endregion
//#region node_modules/hono/dist/compose.js
var compose = (middleware, onError, onNotFound) => {
	return (context, next) => {
		let index = -1;
		return dispatch(0);
		async function dispatch(i) {
			if (i <= index) throw new Error("next() called multiple times");
			index = i;
			let res;
			let isError = false;
			let handler;
			if (middleware[i]) {
				handler = middleware[i][0][0];
				context.req.routeIndex = i;
			} else handler = i === middleware.length && next || void 0;
			if (handler) try {
				res = await handler(context, () => dispatch(i + 1));
			} catch (err) {
				if (err instanceof Error && onError) {
					context.error = err;
					res = await onError(err, context);
					isError = true;
				} else throw err;
			}
			else if (context.finalized === false && onNotFound) res = await onNotFound(context);
			if (res && (context.finalized === false || isError)) context.res = res;
			return context;
		}
	};
};
//#endregion
//#region node_modules/hono/dist/request/constants.js
var GET_MATCH_RESULT = /* @__PURE__ */ Symbol();
//#endregion
//#region node_modules/hono/dist/utils/buffer.js
var bufferToFormData = (arrayBuffer, contentType) => {
	return new Response(arrayBuffer, { headers: { "Content-Type": contentType.replace(/^[^;]+/, (mediaType) => mediaType.toLowerCase()) } }).formData();
};
//#endregion
//#region node_modules/hono/dist/utils/body.js
var MAX_NESTING_DEPTH = 32;
var MAX_NESTED_OBJECTS = 1e4;
var isRawRequest = (request) => "headers" in request;
var parseBody = async (request, options = /* @__PURE__ */ Object.create(null)) => {
	const { all = false, dot = false } = options;
	const mediaType = (isRawRequest(request) ? request.headers : request.raw.headers).get("Content-Type")?.split(";")[0].trim().toLowerCase();
	if (mediaType === "multipart/form-data" || mediaType === "application/x-www-form-urlencoded") return parseFormData(request, {
		all,
		dot
	});
	return {};
};
async function parseFormData(request, options) {
	if (!isRawRequest(request) && request.bodyCache.formData) return convertFormDataToBodyData(await request.bodyCache.formData, options);
	const headers = isRawRequest(request) ? request.headers : request.raw.headers;
	const formDataPromise = bufferToFormData(await request.arrayBuffer(), headers.get("Content-Type") || "");
	if (!isRawRequest(request)) request.bodyCache.formData = formDataPromise;
	const formData = await formDataPromise;
	if (formData) return convertFormDataToBodyData(formData, options);
	return {};
}
function convertFormDataToBodyData(formData, options) {
	const form = /* @__PURE__ */ Object.create(null);
	const nestingState = { count: 0 };
	formData.forEach((value, key) => {
		if (!(options.all || key.endsWith("[]"))) form[key] = value;
		else handleParsingAllValues(form, key, value);
	});
	if (options.dot) Object.entries(form).forEach(([key, value]) => {
		if (key.includes(".")) {
			handleParsingNestedValues(form, key, value, nestingState);
			delete form[key];
		}
	});
	return form;
}
var handleParsingAllValues = (form, key, value) => {
	if (form[key] !== void 0) {
		if (Array.isArray(form[key])) form[key].push(value);
		else form[key] = [form[key], value];
	} else if (!key.endsWith("[]")) form[key] = value;
	else form[key] = [value];
};
var handleParsingNestedValues = (form, key, value, state) => {
	if (/(?:^|\.)__proto__\./.test(key)) return;
	let nestedForm = form;
	const keys = key.split(".", MAX_NESTING_DEPTH + 2);
	if (keys.length > MAX_NESTING_DEPTH + 1) throwNestingLimitExceeded();
	keys.forEach((key2, index) => {
		if (index === keys.length - 1) nestedForm[key2] = value;
		else {
			if (!nestedForm[key2] || typeof nestedForm[key2] !== "object" || Array.isArray(nestedForm[key2]) || nestedForm[key2] instanceof File) {
				if (state.count++ >= MAX_NESTED_OBJECTS) throwNestingLimitExceeded();
				nestedForm[key2] = /* @__PURE__ */ Object.create(null);
			}
			nestedForm = nestedForm[key2];
		}
	});
};
var throwNestingLimitExceeded = () => {
	throw new Error("Nesting limit exceeded");
};
//#endregion
//#region node_modules/hono/dist/utils/url.js
var splitPath = (path) => {
	const paths = path.split("/");
	if (paths[0] === "") paths.shift();
	return paths;
};
var splitRoutingPath = (routePath) => {
	const { groups, path } = extractGroupsFromPath(routePath);
	return replaceGroupMarks(splitPath(path), groups);
};
var extractGroupsFromPath = (path) => {
	const groups = [];
	path = path.replace(/\{[^}]+\}/g, (match, index) => {
		const mark = `@${index}`;
		groups.push([mark, match]);
		return mark;
	});
	return {
		groups,
		path
	};
};
var replaceGroupMarks = (paths, groups) => {
	for (let i = groups.length - 1; i >= 0; i--) {
		const [mark] = groups[i];
		for (let j = paths.length - 1; j >= 0; j--) if (paths[j].includes(mark)) {
			paths[j] = paths[j].replace(mark, groups[i][1]);
			break;
		}
	}
	return paths;
};
var patternCache = {};
var getPattern = (label, next) => {
	if (label === "*") return "*";
	const match = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
	if (match) {
		const cacheKey = `${label}#${next}`;
		if (!patternCache[cacheKey]) {
			if (match[2]) patternCache[cacheKey] = next && next[0] !== ":" && next[0] !== "*" ? [
				cacheKey,
				match[1],
				new RegExp(`^${match[2]}(?=/${next})`)
			] : [
				label,
				match[1],
				new RegExp(`^${match[2]}$`)
			];
			else patternCache[cacheKey] = [
				label,
				match[1],
				true
			];
		}
		return patternCache[cacheKey];
	}
	return null;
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
var getPath = (request) => {
	const url = request.url;
	const start = url.indexOf("/", url.indexOf(":") + 4);
	let i = start;
	for (; i < url.length; i++) {
		const charCode = url.charCodeAt(i);
		if (charCode === 37) {
			const queryIndex = url.indexOf("?", i);
			const hashIndex = url.indexOf("#", i);
			const end = queryIndex === -1 ? hashIndex === -1 ? void 0 : hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
			const path = url.slice(start, end);
			return tryDecodeURI(path.includes("%25") ? path.replace(/%25/g, "%2525") : path);
		} else if (charCode === 63 || charCode === 35) break;
	}
	return url.slice(start, i);
};
var getPathNoStrict = (request) => {
	const result = getPath(request);
	return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
};
var mergePath = (base, sub, ...rest) => {
	if (rest.length) sub = mergePath(sub, ...rest);
	return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
};
var checkOptionalParameter = (path) => {
	if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":")) return null;
	const segments = path.split("/");
	const results = [];
	let basePath = "";
	segments.forEach((segment) => {
		if (segment !== "" && !/\:/.test(segment)) basePath += "/" + segment;
		else if (/\:/.test(segment)) {
			if (segment.charCodeAt(segment.length - 1) === 63) {
				if (results.length === 0 && basePath === "") results.push("/");
				else results.push(basePath);
				const optionalSegment = segment.slice(0, -1);
				basePath += "/" + optionalSegment;
				results.push(basePath);
			} else basePath += "/" + segment;
		}
	});
	return results.filter((v, i, a) => a.indexOf(v) === i);
};
var tryDecodeURIComponent = (str) => str.indexOf("%") !== -1 ? tryDecode(str, decodeURIComponent_) : str;
var _decodeURI = (value) => {
	if (value.indexOf("+") !== -1) value = value.replace(/\+/g, " ");
	return tryDecodeURIComponent(value);
};
var _getQueryParam = (url, key, multiple) => {
	const hashIndex = url.indexOf("#", 8);
	if (hashIndex !== -1) url = url.slice(0, hashIndex);
	let encoded;
	if (!multiple && key && key.indexOf("%") === -1 && key.indexOf("+") === -1) {
		let keyIndex2 = url.indexOf("?", 8);
		if (keyIndex2 === -1) return;
		if (!url.startsWith(key, keyIndex2 + 1)) keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
		while (keyIndex2 !== -1) {
			const trailingKeyCode = url.charCodeAt(keyIndex2 + key.length + 1);
			if (trailingKeyCode === 61) {
				const valueIndex = keyIndex2 + key.length + 2;
				const endIndex = url.indexOf("&", valueIndex);
				return _decodeURI(url.slice(valueIndex, endIndex === -1 ? void 0 : endIndex));
			} else if (trailingKeyCode == 38 || isNaN(trailingKeyCode)) return "";
			keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
		}
		encoded = /[%+]/.test(url);
		if (!encoded) return;
	}
	const results = /* @__PURE__ */ Object.create(null);
	encoded ??= /[%+]/.test(url);
	let keyIndex = url.indexOf("?", 8);
	while (keyIndex !== -1) {
		const nextKeyIndex = url.indexOf("&", keyIndex + 1);
		let valueIndex = url.indexOf("=", keyIndex);
		if (valueIndex > nextKeyIndex && nextKeyIndex !== -1) valueIndex = -1;
		let name = url.slice(keyIndex + 1, valueIndex === -1 ? nextKeyIndex === -1 ? void 0 : nextKeyIndex : valueIndex);
		if (encoded) name = _decodeURI(name);
		keyIndex = nextKeyIndex;
		if (name === "") continue;
		let value;
		if (valueIndex === -1) value = "";
		else {
			value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? void 0 : nextKeyIndex);
			if (encoded) value = _decodeURI(value);
		}
		if (multiple) {
			if (!(results[name] && Array.isArray(results[name]))) results[name] = [];
			results[name].push(value);
		} else results[name] ??= value;
	}
	return key ? results[key] : results;
};
var getQueryParam = _getQueryParam;
var getQueryParams = (url, key) => {
	return _getQueryParam(url, key, true);
};
var decodeURIComponent_ = decodeURIComponent;
//#endregion
//#region node_modules/hono/dist/request.js
var HonoRequest = class {
	/**
	* `.raw` can get the raw Request object.
	*
	* @see {@link https://hono.dev/docs/api/request#raw}
	*
	* @example
	* ```ts
	* // For Cloudflare Workers
	* app.post('/', async (c) => {
	*   const metadata = c.req.raw.cf?.hostMetadata?
	*   ...
	* })
	* ```
	*/
	raw;
	#validatedData;
	#matchResult;
	routeIndex = 0;
	/**
	* `.path` can get the pathname of the request.
	*
	* @see {@link https://hono.dev/docs/api/request#path}
	*
	* @example
	* ```ts
	* app.get('/about/me', (c) => {
	*   const pathname = c.req.path // `/about/me`
	* })
	* ```
	*/
	path;
	bodyCache = {};
	constructor(request, path = "/", matchResult = [[]]) {
		this.raw = request;
		this.path = path;
		this.#matchResult = matchResult;
	}
	param(key) {
		return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
	}
	#getDecodedParam(key) {
		const paramKey = this.#matchResult[0][this.routeIndex]?.[1][key];
		const param = this.#getParamValue(paramKey);
		return param && tryDecodeURIComponent(param);
	}
	#getAllDecodedParams() {
		const decoded = {};
		const keys = Object.keys(this.#matchResult[0][this.routeIndex]?.[1] ?? {});
		for (const key of keys) {
			const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
			if (value !== void 0) decoded[key] = tryDecodeURIComponent(value);
		}
		return decoded;
	}
	#getParamValue(paramKey) {
		return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
	}
	query(key) {
		return getQueryParam(this.url, key);
	}
	queries(key) {
		return getQueryParams(this.url, key);
	}
	header(name) {
		if (name) return this.raw.headers.get(name) ?? void 0;
		const headerData = /* @__PURE__ */ Object.create(null);
		this.raw.headers.forEach((value, key) => {
			headerData[key] = value;
		});
		return headerData;
	}
	async parseBody(options) {
		return parseBody(this, options);
	}
	#cachedBody = (key) => {
		const { bodyCache, raw } = this;
		const cachedBody = bodyCache[key];
		if (cachedBody) return cachedBody;
		for (const anyCachedKey in bodyCache) return bodyCache[anyCachedKey].then((body) => {
			if (anyCachedKey === "json") body = JSON.stringify(body);
			return new Response(body)[key]();
		});
		return bodyCache[key] = raw[key]();
	};
	/**
	* `.json()` can parse Request body of type `application/json`
	*
	* @see {@link https://hono.dev/docs/api/request#json}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.json()
	* })
	* ```
	*/
	json() {
		return this.#cachedBody("text").then((text) => JSON.parse(text));
	}
	/**
	* `.text()` can parse Request body of type `text/plain`
	*
	* @see {@link https://hono.dev/docs/api/request#text}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.text()
	* })
	* ```
	*/
	text() {
		return this.#cachedBody("text");
	}
	/**
	* `.arrayBuffer()` parse Request body as an `ArrayBuffer`
	*
	* @see {@link https://hono.dev/docs/api/request#arraybuffer}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.arrayBuffer()
	* })
	* ```
	*/
	arrayBuffer() {
		return this.#cachedBody("arrayBuffer");
	}
	/**
	* `.bytes()` parses the request body as a `Uint8Array`.
	*
	* @see {@link https://hono.dev/docs/api/request#bytes}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.bytes()
	* })
	* ```
	*/
	bytes() {
		return this.#cachedBody("arrayBuffer").then((buffer) => new Uint8Array(buffer));
	}
	/**
	* Parses the request body as a `Blob`.
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.blob();
	* });
	* ```
	* @see https://hono.dev/docs/api/request#blob
	*/
	blob() {
		return this.#cachedBody("blob");
	}
	/**
	* Parses the request body as `FormData`.
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.formData();
	* });
	* ```
	* @see https://hono.dev/docs/api/request#formdata
	*/
	formData() {
		return this.#cachedBody("formData");
	}
	/**
	* Adds validated data to the request.
	*
	* @param target - The target of the validation.
	* @param data - The validated data to add.
	*/
	addValidatedData(target, data) {
		(this.#validatedData ??= {})[target] = data;
	}
	valid(target) {
		return this.#validatedData?.[target];
	}
	/**
	* `.url()` can get the request url strings.
	*
	* @see {@link https://hono.dev/docs/api/request#url}
	*
	* @example
	* ```ts
	* app.get('/about/me', (c) => {
	*   const url = c.req.url // `http://localhost:8787/about/me`
	*   ...
	* })
	* ```
	*/
	get url() {
		return this.raw.url;
	}
	/**
	* `.method()` can get the method name of the request.
	*
	* @see {@link https://hono.dev/docs/api/request#method}
	*
	* @example
	* ```ts
	* app.get('/about/me', (c) => {
	*   const method = c.req.method // `GET`
	* })
	* ```
	*/
	get method() {
		return this.raw.method;
	}
	get [GET_MATCH_RESULT]() {
		return this.#matchResult;
	}
	/**
	* `.matchedRoutes()` can return a matched route in the handler
	*
	* @deprecated
	*
	* Use matchedRoutes helper defined in "hono/route" instead.
	*
	* @see {@link https://hono.dev/docs/api/request#matchedroutes}
	*
	* @example
	* ```ts
	* app.use('*', async function logger(c, next) {
	*   await next()
	*   c.req.matchedRoutes.forEach(({ handler, method, path }, i) => {
	*     const name = handler.name || (handler.length < 2 ? '[handler]' : '[middleware]')
	*     console.log(
	*       method,
	*       ' ',
	*       path,
	*       ' '.repeat(Math.max(10 - path.length, 0)),
	*       name,
	*       i === c.req.routeIndex ? '<- respond from here' : ''
	*     )
	*   })
	* })
	* ```
	*/
	get matchedRoutes() {
		return this.#matchResult[0].map(([[, route]]) => route);
	}
	/**
	* `routePath()` can retrieve the path registered within the handler
	*
	* @deprecated
	*
	* Use routePath helper defined in "hono/route" instead.
	*
	* @see {@link https://hono.dev/docs/api/request#routepath}
	*
	* @example
	* ```ts
	* app.get('/posts/:id', (c) => {
	*   return c.json({ path: c.req.routePath })
	* })
	* ```
	*/
	get routePath() {
		return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
	}
};
//#endregion
//#region node_modules/hono/dist/utils/html.js
var HtmlEscapedCallbackPhase = {
	Stringify: 1,
	BeforeStream: 2,
	Stream: 3
};
var raw = (value, callbacks) => {
	const escapedString = new String(value);
	escapedString.isEscaped = true;
	escapedString.callbacks = callbacks;
	return escapedString;
};
var resolveCallback = async (str, phase, preserveCallbacks, context, buffer) => {
	if (typeof str === "object" && !(str instanceof String)) {
		if (!(str instanceof Promise)) str = str.toString();
		if (str instanceof Promise) str = await str;
	}
	const callbacks = str.callbacks;
	if (!callbacks?.length) return Promise.resolve(str);
	if (buffer) buffer[0] += str;
	else buffer = [str];
	const resStr = Promise.all(callbacks.map((c) => c({
		phase,
		buffer,
		context
	}))).then((res) => Promise.all(res.filter(Boolean).map((str2) => resolveCallback(str2, phase, false, context, buffer))).then(() => buffer[0]));
	if (preserveCallbacks) return raw(await resStr, callbacks);
	else return resStr;
};
//#endregion
//#region node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setDefaultContentType = (contentType, headers) => {
	return {
		"Content-Type": contentType,
		...headers
	};
};
var createResponseInstance = (body, init) => new Response(body, init);
var Context = class {
	#rawRequest;
	#req;
	/**
	* `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
	*
	* @see {@link https://hono.dev/docs/api/context#env}
	*
	* @example
	* ```ts
	* // Environment object for Cloudflare Workers
	* app.get('*', async c => {
	*   const counter = c.env.COUNTER
	* })
	* ```
	*/
	env = {};
	#var;
	finalized = false;
	/**
	* `.error` can get the error object from the middleware if the Handler throws an error.
	*
	* @see {@link https://hono.dev/docs/api/context#error}
	*
	* @example
	* ```ts
	* app.use('*', async (c, next) => {
	*   await next()
	*   if (c.error) {
	*     // do something...
	*   }
	* })
	* ```
	*/
	error;
	#status;
	#executionCtx;
	#res;
	#layout;
	#renderer;
	#notFoundHandler;
	#preparedHeaders;
	#matchResult;
	#path;
	/**
	* Creates an instance of the Context class.
	*
	* @param req - The Request object.
	* @param options - Optional configuration options for the context.
	*/
	constructor(req, options) {
		this.#rawRequest = req;
		if (options) {
			this.#executionCtx = options.executionCtx;
			this.env = options.env;
			this.#notFoundHandler = options.notFoundHandler;
			this.#path = options.path;
			this.#matchResult = options.matchResult;
		}
	}
	/**
	* `.req` is the instance of {@link HonoRequest}.
	*/
	get req() {
		this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
		return this.#req;
	}
	/**
	* @see {@link https://hono.dev/docs/api/context#event}
	* The FetchEvent associated with the current request.
	*
	* @throws Will throw an error if the context does not have a FetchEvent.
	*/
	get event() {
		if (this.#executionCtx && "respondWith" in this.#executionCtx) return this.#executionCtx;
		else throw Error("This context has no FetchEvent");
	}
	/**
	* @see {@link https://hono.dev/docs/api/context#executionctx}
	* The ExecutionContext associated with the current request.
	*
	* @throws Will throw an error if the context does not have an ExecutionContext.
	*/
	get executionCtx() {
		if (this.#executionCtx) return this.#executionCtx;
		else throw Error("This context has no ExecutionContext");
	}
	/**
	* @see {@link https://hono.dev/docs/api/context#res}
	* The Response object for the current request.
	*/
	get res() {
		return this.#res ||= createResponseInstance(null, { headers: this.#preparedHeaders ??= new Headers() });
	}
	/**
	* Sets the Response object for the current request.
	*
	* @param _res - The Response object to set.
	*/
	set res(_res) {
		if (this.#res && _res) {
			_res = createResponseInstance(_res.body, _res);
			for (const [k, v] of this.#res.headers.entries()) {
				if (k === "content-type") continue;
				if (k === "set-cookie") {
					const cookies = this.#res.headers.getSetCookie();
					_res.headers.delete("set-cookie");
					for (const cookie of cookies) _res.headers.append("set-cookie", cookie);
				} else _res.headers.set(k, v);
			}
		}
		this.#res = _res;
		this.finalized = true;
	}
	/**
	* `.render()` can create a response within a layout.
	*
	* @see {@link https://hono.dev/docs/api/context#render-setrenderer}
	*
	* @example
	* ```ts
	* app.get('/', (c) => {
	*   return c.render('Hello!')
	* })
	* ```
	*/
	render = (...args) => {
		this.#renderer ??= (content) => this.html(content);
		return this.#renderer(...args);
	};
	/**
	* Sets the layout for the response.
	*
	* @param layout - The layout to set.
	* @returns The layout function.
	*/
	setLayout = (layout) => this.#layout = layout;
	/**
	* Gets the current layout for the response.
	*
	* @returns The current layout function.
	*/
	getLayout = () => this.#layout;
	/**
	* `.setRenderer()` can set the layout in the custom middleware.
	*
	* @see {@link https://hono.dev/docs/api/context#render-setrenderer}
	*
	* @example
	* ```tsx
	* app.use('*', async (c, next) => {
	*   c.setRenderer((content) => {
	*     return c.html(
	*       <html>
	*         <body>
	*           <p>{content}</p>
	*         </body>
	*       </html>
	*     )
	*   })
	*   await next()
	* })
	* ```
	*/
	setRenderer = (renderer) => {
		this.#renderer = renderer;
	};
	/**
	* `.header()` can set headers.
	*
	* @see {@link https://hono.dev/docs/api/context#header}
	*
	* @example
	* ```ts
	* app.get('/welcome', (c) => {
	*   // Set headers
	*   c.header('X-Message', 'Hello!')
	*   c.header('Content-Type', 'text/plain')
	*
	*   // Append multiple headers using the append option (e.g. Vary)
	*   c.header('Vary', 'Accept-Encoding', { append: true })
	*   c.header('Vary', 'User-Agent', { append: true })
	*
	*   return c.body('Thank you for coming')
	* })
	* ```
	*/
	header = (name, value, options) => {
		if (this.finalized) this.#res = createResponseInstance(this.#res.body, this.#res);
		const headers = this.#res ? this.#res.headers : this.#preparedHeaders ??= new Headers();
		if (value === void 0) headers.delete(name);
		else if (options?.append) headers.append(name, value);
		else headers.set(name, value);
	};
	status = (status) => {
		this.#status = status;
	};
	/**
	* `.set()` can set the value specified by the key.
	*
	* @see {@link https://hono.dev/docs/api/context#set-get}
	*
	* @example
	* ```ts
	* app.use('*', async (c, next) => {
	*   c.set('message', 'Hono is hot!!')
	*   await next()
	* })
	* ```
	*/
	set = (key, value) => {
		this.#var ??= /* @__PURE__ */ new Map();
		this.#var.set(key, value);
	};
	/**
	* `.get()` can use the value specified by the key.
	*
	* @see {@link https://hono.dev/docs/api/context#set-get}
	*
	* @example
	* ```ts
	* app.get('/', (c) => {
	*   const message = c.get('message')
	*   return c.text(`The message is "${message}"`)
	* })
	* ```
	*/
	get = (key) => {
		return this.#var ? this.#var.get(key) : void 0;
	};
	/**
	* `.var` can access the value of a variable.
	*
	* @see {@link https://hono.dev/docs/api/context#var}
	*
	* @example
	* ```ts
	* const result = c.var.client.oneMethod()
	* ```
	*/
	get var() {
		if (!this.#var) return {};
		return Object.fromEntries(this.#var);
	}
	#newResponse(data, arg, headers) {
		let responseHeaders = this.#res ? new Headers(this.#res.headers) : this.#preparedHeaders;
		if (typeof arg === "object" && arg.headers) {
			responseHeaders ??= new Headers();
			for (const [key, value] of new Headers(arg.headers)) if (key === "set-cookie") responseHeaders.append(key, value);
			else responseHeaders.set(key, value);
		}
		if (headers) {
			if (!responseHeaders) {
				let count = 0;
				for (const k in headers) if (++count > 1 || typeof headers[k] !== "string") {
					responseHeaders = new Headers();
					break;
				}
			}
			if (responseHeaders) for (const k in headers) {
				const v = headers[k];
				if (typeof v === "string") responseHeaders.set(k, v);
				else {
					responseHeaders.delete(k);
					for (const v2 of v) responseHeaders.append(k, v2);
				}
			}
		}
		return createResponseInstance(data, {
			status: typeof arg === "number" ? arg : arg?.status ?? this.#status,
			headers: responseHeaders ?? headers
		});
	}
	newResponse = (...args) => this.#newResponse(...args);
	/**
	* `.body()` can return the HTTP response.
	* You can set headers with `.header()` and set HTTP status code with `.status`.
	* This can also be set in `.text()`, `.json()` and so on.
	*
	* @see {@link https://hono.dev/docs/api/context#body}
	*
	* @example
	* ```ts
	* app.get('/welcome', (c) => {
	*   // Set headers
	*   c.header('X-Message', 'Hello!')
	*   c.header('Content-Type', 'text/plain')
	*   // Set HTTP status code
	*   c.status(201)
	*
	*   // Return the response body
	*   return c.body('Thank you for coming')
	* })
	* ```
	*/
	body = (data, arg, headers) => this.#newResponse(data, arg, headers);
	/**
	* `.text()` can render text as `Content-Type:text/plain`.
	*
	* @see {@link https://hono.dev/docs/api/context#text}
	*
	* @example
	* ```ts
	* app.get('/say', (c) => {
	*   return c.text('Hello!')
	* })
	* ```
	*/
	text = (text, arg, headers) => {
		return !this.#preparedHeaders && !this.#status && !arg && !headers && !this.finalized ? new Response(text) : this.#newResponse(text, arg, setDefaultContentType(TEXT_PLAIN, headers));
	};
	/**
	* `.json()` can render JSON as `Content-Type:application/json`.
	*
	* @see {@link https://hono.dev/docs/api/context#json}
	*
	* @example
	* ```ts
	* app.get('/api', (c) => {
	*   return c.json({ message: 'Hello!' })
	* })
	* ```
	*/
	json = (object, arg, headers) => {
		return this.#newResponse(JSON.stringify(object), arg, setDefaultContentType("application/json", headers));
	};
	html = (html, arg, headers) => {
		const res = (html2) => this.#newResponse(html2, arg, setDefaultContentType("text/html; charset=UTF-8", headers));
		return typeof html === "object" ? resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then(res) : res(html);
	};
	/**
	* `.redirect()` can Redirect, default status code is 302.
	*
	* @see {@link https://hono.dev/docs/api/context#redirect}
	*
	* @example
	* ```ts
	* app.get('/redirect', (c) => {
	*   return c.redirect('/')
	* })
	* app.get('/redirect-permanently', (c) => {
	*   return c.redirect('/', 301)
	* })
	* ```
	*/
	redirect = (location, status) => {
		const locationString = String(location);
		this.header("Location", !/[^\x00-\xFF]/.test(locationString) ? locationString : encodeURI(locationString));
		return this.newResponse(null, status ?? 302);
	};
	/**
	* `.notFound()` can return the Not Found Response.
	*
	* @see {@link https://hono.dev/docs/api/context#notfound}
	*
	* @example
	* ```ts
	* app.get('/notfound', (c) => {
	*   return c.notFound()
	* })
	* ```
	*/
	notFound = () => {
		this.#notFoundHandler ??= () => createResponseInstance();
		return this.#notFoundHandler(this);
	};
};
//#endregion
//#region node_modules/hono/dist/router.js
var METHODS = [
	"get",
	"post",
	"put",
	"delete",
	"options",
	"patch",
	"query"
];
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
var UnsupportedPathError = class extends Error {};
//#endregion
//#region node_modules/hono/dist/utils/constants.js
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";
//#endregion
//#region node_modules/hono/dist/hono-base.js
var notFoundHandler = (c) => {
	return c.text("404 Not Found", 404);
};
var errorHandler = (err, c) => {
	if ("getResponse" in err) {
		const res = err.getResponse();
		return c.newResponse(res.body, res);
	}
	console.error(err);
	return c.text("Internal Server Error", 500);
};
var Hono$1 = class _Hono {
	get;
	post;
	put;
	delete;
	options;
	patch;
	query;
	all;
	on;
	use;
	router;
	getPath;
	_basePath = "/";
	#path = "/";
	routes = [];
	constructor(options = {}) {
		[...METHODS, "all"].forEach((method) => {
			this[method] = (args1, ...args) => {
				if (typeof args1 === "string") this.#path = args1;
				else this.#addRoute(method, this.#path, args1);
				args.forEach((handler) => {
					this.#addRoute(method, this.#path, handler);
				});
				return this;
			};
		});
		this.on = (method, path, ...handlers) => {
			for (const p of [path].flat()) {
				this.#path = p;
				for (const m of [method].flat()) handlers.map((handler) => {
					this.#addRoute(m.toUpperCase(), this.#path, handler);
				});
			}
			return this;
		};
		this.use = (arg1, ...handlers) => {
			if (typeof arg1 === "string") this.#path = arg1;
			else {
				this.#path = "*";
				handlers.unshift(arg1);
			}
			handlers.forEach((handler) => {
				this.#addRoute("ALL", this.#path, handler);
			});
			return this;
		};
		const { strict, ...optionsWithoutStrict } = options;
		Object.assign(this, optionsWithoutStrict);
		this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
	}
	#clone() {
		const clone = new _Hono({
			router: this.router,
			getPath: this.getPath
		});
		clone.errorHandler = this.errorHandler;
		clone.#notFoundHandler = this.#notFoundHandler;
		clone.routes = this.routes;
		return clone;
	}
	#notFoundHandler = notFoundHandler;
	errorHandler = errorHandler;
	/**
	* `.route()` allows grouping other Hono instance in routes.
	*
	* @see {@link https://hono.dev/docs/api/routing#grouping}
	*
	* @param {string} path - base Path
	* @param {Hono} app - other Hono instance
	* @returns {Hono} routed Hono instance
	*
	* @example
	* ```ts
	* const app = new Hono()
	* const app2 = new Hono()
	*
	* app2.get("/user", (c) => c.text("user"))
	* app.route("/api", app2) // GET /api/user
	* ```
	*/
	route(path, app) {
		const subApp = this.basePath(path);
		app.routes.map((r) => {
			let handler;
			if (app.errorHandler === errorHandler) handler = r.handler;
			else {
				handler = async (c, next) => (await compose([], app.errorHandler)(c, () => r.handler(c, next))).res;
				handler[COMPOSED_HANDLER] = r.handler;
			}
			subApp.#addRoute(r.method, r.path, handler, r.basePath);
		});
		return this;
	}
	/**
	* `.basePath()` allows base paths to be specified.
	*
	* @see {@link https://hono.dev/docs/api/routing#base-path}
	*
	* @param {string} path - base Path
	* @returns {Hono} changed Hono instance
	*
	* @example
	* ```ts
	* const api = new Hono().basePath('/api')
	* ```
	*/
	basePath(path) {
		const subApp = this.#clone();
		subApp._basePath = mergePath(this._basePath, path);
		return subApp;
	}
	/**
	* `.onError()` handles an error and returns a customized Response.
	*
	* @see {@link https://hono.dev/docs/api/hono#error-handling}
	*
	* @param {ErrorHandler} handler - request Handler for error
	* @returns {Hono} changed Hono instance
	*
	* @example
	* ```ts
	* app.onError((err, c) => {
	*   console.error(`${err}`)
	*   return c.text('Custom Error Message', 500)
	* })
	* ```
	*/
	onError = (handler) => {
		this.errorHandler = handler;
		return this;
	};
	/**
	* `.notFound()` allows you to customize a Not Found Response.
	*
	* @see {@link https://hono.dev/docs/api/hono#not-found}
	*
	* @param {NotFoundHandler} handler - request handler for not-found
	* @returns {Hono} changed Hono instance
	*
	* @example
	* ```ts
	* app.notFound((c) => {
	*   return c.text('Custom 404 Message', 404)
	* })
	* ```
	*/
	notFound = (handler) => {
		this.#notFoundHandler = handler;
		return this;
	};
	/**
	* `.mount()` allows you to mount applications built with other frameworks into your Hono application.
	*
	* @see {@link https://hono.dev/docs/api/hono#mount}
	*
	* @param {string} path - base Path
	* @param {Function} applicationHandler - other Request Handler
	* @param {MountOptions} [options] - options of `.mount()`
	* @returns {Hono} mounted Hono instance
	*
	* @example
	* ```ts
	* import { Router as IttyRouter } from 'itty-router'
	* import { Hono } from 'hono'
	* // Create itty-router application
	* const ittyRouter = IttyRouter()
	* // GET /itty-router/hello
	* ittyRouter.get('/hello', () => new Response('Hello from itty-router'))
	*
	* const app = new Hono()
	* app.mount('/itty-router', ittyRouter.handle)
	* ```
	*
	* @example
	* ```ts
	* const app = new Hono()
	* // Send the request to another application without modification.
	* app.mount('/app', anotherApp, {
	*   replaceRequest: (req) => req,
	* })
	* ```
	*/
	mount(path, applicationHandler, options) {
		let replaceRequest;
		let optionHandler;
		if (options) {
			if (typeof options === "function") optionHandler = options;
			else {
				optionHandler = options.optionHandler;
				if (options.replaceRequest === false) replaceRequest = (request) => request;
				else replaceRequest = options.replaceRequest;
			}
		}
		const getOptions = optionHandler ? (c) => {
			const options2 = optionHandler(c);
			return Array.isArray(options2) ? options2 : [options2];
		} : (c) => {
			let executionContext = void 0;
			try {
				executionContext = c.executionCtx;
			} catch {}
			return [c.env, executionContext];
		};
		replaceRequest ||= (() => {
			const mergedPath = mergePath(this._basePath, path);
			const pathPrefixLength = mergedPath === "/" ? 0 : mergedPath.length;
			return (request) => {
				const url = new URL(request.url);
				url.pathname = this.getPath(request).slice(pathPrefixLength) || "/";
				return new Request(url, request);
			};
		})();
		const handler = async (c, next) => {
			const res = await applicationHandler(replaceRequest(c.req.raw), ...getOptions(c));
			if (res) return res;
			await next();
		};
		this.#addRoute("ALL", mergePath(path, "*"), handler);
		return this;
	}
	#addRoute(method, path, handler, baseRoutePath) {
		method = method.toUpperCase();
		path = mergePath(this._basePath, path);
		const r = {
			basePath: baseRoutePath !== void 0 ? mergePath(this._basePath, baseRoutePath) : this._basePath,
			path,
			method,
			handler
		};
		this.router.add(method, path, [handler, r]);
		this.routes.push(r);
	}
	#handleError(err, c) {
		if (err instanceof Error) return this.errorHandler(err, c);
		throw err;
	}
	#dispatch(request, executionCtx, env, method) {
		if (method === "HEAD") return (async () => new Response(null, await this.#dispatch(request, executionCtx, env, "GET")))();
		const path = this.getPath(request, { env });
		const matchResult = this.router.match(method, path);
		const c = new Context(request, {
			path,
			matchResult,
			env,
			executionCtx,
			notFoundHandler: this.#notFoundHandler
		});
		if (matchResult[0].length === 1) {
			let res;
			try {
				res = matchResult[0][0][0][0](c, async () => {
					c.res = await this.#notFoundHandler(c);
				});
			} catch (err) {
				return this.#handleError(err, c);
			}
			return res instanceof Promise ? res.then((resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
		}
		const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
		return (async () => {
			try {
				const context = await composed(c);
				if (!context.finalized) throw new Error("Context is not finalized. Did you forget to return a Response object or `await next()`?");
				return context.res;
			} catch (err) {
				return this.#handleError(err, c);
			}
		})();
	}
	/**
	* `.fetch()` will be entry point of your app.
	*
	* @see {@link https://hono.dev/docs/api/hono#fetch}
	*
	* @param {Request} request - request Object of request
	* @param {Env} env - env Object
	* @param {ExecutionContext} executionCtx - context of execution
	* @returns {Response | Promise<Response>} response of request
	*
	*/
	fetch = (request, ...rest) => {
		return this.#dispatch(request, rest[1], rest[0], request.method);
	};
	/**
	* `.request()` is a useful method for testing.
	* You can pass a URL or pathname to send a GET request.
	* app will return a Response object.
	* ```ts
	* test('GET /hello is ok', async () => {
	*   const res = await app.request('/hello')
	*   expect(res.status).toBe(200)
	* })
	* ```
	* @see https://hono.dev/docs/api/hono#request
	*/
	request = (input, requestInit, Env, executionCtx) => {
		if (input instanceof Request) return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
		input = input.toString();
		return this.fetch(new Request(/^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`, requestInit), Env, executionCtx);
	};
	/**
	* `.fire()` automatically adds a global fetch event listener.
	* This can be useful for environments that adhere to the Service Worker API, such as non-ES module Cloudflare Workers.
	* @deprecated
	* Use `fire` from `hono/service-worker` instead.
	* ```ts
	* import { Hono } from 'hono'
	* import { fire } from 'hono/service-worker'
	*
	* const app = new Hono()
	* // ...
	* fire(app)
	* ```
	* @see https://hono.dev/docs/api/hono#fire
	* @see https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
	* @see https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/
	*/
	fire = () => {
		addEventListener("fetch", (event) => {
			event.respondWith(this.#dispatch(event.request, event, void 0, event.request.method));
		});
	};
};
//#endregion
//#region node_modules/hono/dist/router/utils.js
var createNullObject = () => /* @__PURE__ */ Object.create(null);
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/matcher.js
var emptyParam = [];
function match(method, path) {
	const matchers = this.buildAllMatchers();
	const match2 = ((method2, path2) => {
		const matcher = matchers[method2] || matchers["ALL"];
		const staticMatch = matcher[2][path2];
		if (staticMatch) return staticMatch;
		const match3 = path2.match(matcher[0]);
		if (!match3) return [[], emptyParam];
		const index = match3.indexOf("", 1);
		return [matcher[1][index], match3];
	});
	this.match = match2;
	return match2(method, path);
}
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/.*)";
var PATH_ERROR = /* @__PURE__ */ Symbol();
var regExpMetaChars = /* @__PURE__ */ new Set(".\\+*[^]$()");
function compareKey(a, b) {
	if (a.length === 1) return b.length === 1 ? a < b ? -1 : 1 : -1;
	if (b.length === 1) return 1;
	if (a === ".*" || a === "(?:|/.*)") return b === "(?:|/.*)" ? -1 : 1;
	else if (b === ".*" || b === "(?:|/.*)") return -1;
	if (a === "[^/]+") return 1;
	else if (b === "[^/]+") return -1;
	return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
var Node$1 = class _Node {
	#index;
	#varIndex;
	#children = createNullObject();
	insert(tokens, index, paramMap, context, isStatic) {
		let node = this;
		for (let i = 0, len = tokens.length; i < len; i++) {
			const token = tokens[i];
			const pattern = token.length === 1 ? token === "*" ? i === len - 1 ? [
				"",
				"",
				".*"
			] : [
				"",
				"",
				LABEL_REG_EXP_STR
			] : null : token === "/*" ? [
				"",
				"",
				TAIL_WILDCARD_REG_EXP_STR
			] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
			let nextNode;
			if (pattern) {
				const name = pattern[1];
				let regexpStr = pattern[2] || "[^/]+";
				if (name && pattern[2]) {
					if (regexpStr === ".*") throw PATH_ERROR;
					regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
					if (/\((?!\?:)/.test(regexpStr)) throw PATH_ERROR;
					if (regexpStr.length === 1 && regExpMetaChars.has(regexpStr)) throw PATH_ERROR;
				}
				nextNode = node.#children[regexpStr];
				if (!nextNode) {
					if (regexpStr !== ".*" && regexpStr !== "(?:|/.*)") {
						for (const k in node.#children) if ((regexpStr.length > 1 || k.length > 1) && k !== ".*" && k !== "(?:|/.*)") throw PATH_ERROR;
					}
					nextNode = node.#children[regexpStr] = new _Node();
				}
				if (name !== "") {
					nextNode.#varIndex ??= context.varIndex++;
					paramMap.push([name, nextNode.#varIndex]);
				}
			} else {
				nextNode = node.#children[token];
				if (!nextNode) {
					for (const k in node.#children) if (k.length > 1 && k !== ".*" && k !== "(?:|/.*)") throw PATH_ERROR;
					nextNode = node.#children[token] = new _Node();
				}
			}
			node = nextNode;
		}
		if (node.#index !== void 0) throw PATH_ERROR;
		node.#index = isStatic ? -1 : index;
	}
	buildRegExpStr() {
		const strList = Object.keys(this.#children).sort(compareKey).map((k) => {
			const c = this.#children[k];
			const childStr = c.buildRegExpStr();
			return childStr === "" ? "" : (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + childStr;
		}).filter(Boolean);
		if (typeof this.#index === "number" && this.#index !== -1) strList.unshift(`#${this.#index}`);
		if (strList.length === 0) return "";
		if (strList.length === 1) return strList[0];
		return "(?:" + strList.join("|") + ")";
	}
};
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = class {
	#context = { varIndex: 0 };
	#root = new Node$1();
	#index = 0;
	paths = createNullObject();
	insert(path, isStatic) {
		if (isStatic) {
			this.#root.insert(path.split(""), 0, [], this.#context, true);
			return;
		}
		const paramAssoc = [];
		const groups = [];
		let markedPath = path;
		for (let i = 0;;) {
			let replaced = false;
			markedPath = markedPath.replace(/\{[^}]+\}/g, (m) => {
				const mark = `@\\${i}`;
				groups[i] = [mark, m];
				i++;
				replaced = true;
				return mark;
			});
			if (!replaced) break;
		}
		const tokens = markedPath.match(/(?::[^\/]+)|(?:\/\*$)|./g) || [];
		for (let i = groups.length - 1; i >= 0; i--) {
			const [mark] = groups[i];
			for (let j = tokens.length - 1; j >= 0; j--) if (tokens[j].indexOf(mark) !== -1) {
				tokens[j] = tokens[j].replace(mark, groups[i][1]);
				break;
			}
		}
		this.#root.insert(tokens, this.#index, paramAssoc, this.#context, false);
		this.paths[path] = [this.#index++, paramAssoc];
	}
	buildRegExp() {
		let regexp = this.#root.buildRegExpStr();
		if (regexp === "") return [
			/^$/,
			[],
			[]
		];
		let captureIndex = 0;
		const indexReplacementMap = [];
		const paramReplacementMap = [];
		regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
			if (handlerIndex !== void 0) {
				indexReplacementMap[++captureIndex] = Number(handlerIndex);
				return "$()";
			}
			if (paramIndex !== void 0) {
				paramReplacementMap[Number(paramIndex)] = ++captureIndex;
				return "";
			}
			return "";
		});
		return [
			new RegExp(`^${regexp}`),
			indexReplacementMap,
			paramReplacementMap
		];
	}
};
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/router.js
var wildcardRegExpCache = createNullObject();
function buildWildcardRegExp(path) {
	return wildcardRegExpCache[path] ??= new RegExp(`^${path.replace(/\/:[^/{}]+(?:\{\[\^\/]\+})?(?=[/{]|$)|\/?\*$|([.\\+*[^\]$()?{}|])/g, (match2, metaChar) => metaChar ? `\\${metaChar}` : match2 === "/*" ? TAIL_WILDCARD_REG_EXP_STR : match2 === "*" ? ".*" : `/:${LABEL_REG_EXP_STR}`)}$`);
}
function findMiddleware(middleware, path) {
	for (const k of Object.keys(middleware).sort((a, b) => b.length - a.length)) if (buildWildcardRegExp(k).test(path)) return [...middleware[k]];
}
var RegExpRouter = class {
	name = "RegExpRouter";
	#middleware;
	#routes;
	#tries;
	constructor() {
		this.#middleware = { ["ALL"]: createNullObject() };
		this.#routes = { ["ALL"]: createNullObject() };
		this.#tries = { ["ALL"]: new Trie() };
	}
	#insertPath(method, path) {
		try {
			this.#tries[method].insert(path, !/\*|\/:/.test(path));
		} catch (e) {
			throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
		}
	}
	add(method, path, handler) {
		const middleware = this.#middleware;
		const routes = this.#routes;
		if (!middleware) throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
		if (!middleware[method]) {
			this.#tries[method] = new Trie();
			for (const handlerMap of [middleware, routes]) {
				handlerMap[method] = createNullObject();
				for (const p in handlerMap["ALL"]) {
					handlerMap[method][p] = [...handlerMap["ALL"][p]];
					this.#insertPath(method, p);
				}
			}
		}
		if (path === "/*") path = "*";
		const methods = method === "ALL" ? Object.keys(middleware) : [method];
		if (/\*$/.test(path)) {
			const re = buildWildcardRegExp(path);
			for (const m of methods) if (!middleware[m][path]) {
				this.#insertPath(m, path);
				middleware[m][path] = findMiddleware(middleware[m], path) || findMiddleware(middleware["ALL"], path) || [];
			}
			for (const handlerMap of [middleware, routes]) for (const m of methods) for (const p in handlerMap[m]) re.test(p) && handlerMap[m][p].push([handler, path]);
			return;
		}
		const paths = checkOptionalParameter(path) || [path];
		for (const path2 of paths) for (const m of methods) {
			if (!routes[m][path2]) {
				this.#insertPath(m, path2);
				routes[m][path2] = findMiddleware(middleware[m], path2) || findMiddleware(middleware["ALL"], path2) || [];
			}
			routes[m][path2].push([handler, path2]);
		}
	}
	match = match;
	buildAllMatchers() {
		const matchers = createNullObject();
		for (const method of Object.keys(this.#routes)) matchers[method] = this.#buildMatcher(method);
		this.#middleware = this.#routes = this.#tries = void 0;
		wildcardRegExpCache = createNullObject();
		return matchers;
	}
	#buildMatcher(method) {
		const middleware = this.#middleware[method];
		const routes = this.#routes[method];
		const trie = this.#tries[method];
		const staticMap = createNullObject();
		const handlerData = [];
		const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
		for (const r of [middleware, routes]) for (const path in r) {
			const handlers = r[path];
			const pathData = trie.paths[path];
			if (!pathData) {
				staticMap[path] = [handlers.map(([h]) => [h, createNullObject()]), emptyParam];
				continue;
			}
			handlerData[pathData[0]] = handlers.map(([h, handlerPath]) => [h, trie.paths[handlerPath][1].reduceRight((map, [key], i) => {
				map[key] = paramReplacementMap[pathData[1][i][1]];
				return map;
			}, createNullObject())]);
		}
		return [
			regexp,
			indexReplacementMap.map((i) => handlerData[i]),
			staticMap
		];
	}
};
//#endregion
//#region node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = class {
	name = "SmartRouter";
	#routers = [];
	#routes = [];
	constructor(init) {
		this.#routers = init.routers;
	}
	add(method, path, handler) {
		if (!this.#routes) throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
		this.#routes.push([
			method,
			path,
			handler
		]);
	}
	match(method, path) {
		if (!this.#routes) throw new Error("Fatal error");
		const routers = this.#routers;
		const routes = this.#routes;
		const len = routers.length;
		let i = 0;
		let res;
		for (; i < len; i++) {
			const router = routers[i];
			try {
				for (let i2 = 0, len2 = routes.length; i2 < len2; i2++) router.add(...routes[i2]);
				res = router.match(method, path);
			} catch (e) {
				if (e instanceof UnsupportedPathError) continue;
				throw e;
			}
			this.match = router.match.bind(router);
			this.#routers = [router];
			this.#routes = void 0;
			break;
		}
		if (i === len) throw new Error("Fatal error");
		this.name = `SmartRouter + ${this.activeRouter.name}`;
		return res;
	}
	get activeRouter() {
		if (this.#routes || this.#routers.length !== 1) throw new Error("No active router has been determined yet.");
		return this.#routers[0];
	}
};
//#endregion
//#region node_modules/hono/dist/router/trie-router/node.js
var emptyParams = createNullObject();
var order = 0;
var Node = class _Node {
	#methods = [];
	#children = createNullObject();
	#patterns = [];
	#pattern;
	#params = emptyParams;
	insert(method, path, handler) {
		let curNode = this;
		const parts = splitRoutingPath(path);
		const possibleKeys = /* @__PURE__ */ new Set();
		let i = 0;
		for (const p of parts) {
			const nextP = parts[++i];
			const pattern = getPattern(p, nextP) || (nextP === void 0 && p && p.indexOf("*") === p.length - 1 ? p : null);
			const isParam = Array.isArray(pattern);
			const key = isParam ? pattern[0] : pattern || p;
			const child = curNode.#children[key] ||= new _Node();
			if (pattern && !child.#pattern) {
				child.#pattern = pattern;
				curNode.#patterns.push(child);
			}
			curNode = child;
			if (isParam) possibleKeys.add(pattern[1]);
		}
		curNode.#methods.push({ [method]: {
			handler,
			possibleKeys: [...possibleKeys],
			score: ++order
		} });
	}
	#pushHandlerSets(handlerSets, node, method, nodeParams, params) {
		for (let i = 0, len = node.#methods.length; i < len; i++) {
			const m = node.#methods[i];
			const handlerSet = m[method] || m["ALL"];
			if (handlerSet) {
				handlerSet.params = createNullObject();
				handlerSets.push(handlerSet);
				for (let i2 = 0, len2 = handlerSet.possibleKeys.length; i2 < len2; i2++) {
					const key = handlerSet.possibleKeys[i2];
					handlerSet.params[key] = params?.[key] && !i2 ? params[key] : nodeParams[key] ?? params?.[key];
				}
			}
		}
	}
	search(method, path) {
		const handlerSets = [];
		this.#params = emptyParams;
		let curNodes = [this];
		const parts = splitPath(path);
		const curNodesQueue = [];
		const len = parts.length;
		let partOffsets = null;
		for (let i = 0; i < len; i++) {
			const part = parts[i];
			const isLast = i === len - 1;
			const tempNodes = [];
			for (let j = 0, len2 = curNodes.length; j < len2; j++) {
				const node = curNodes[j];
				const nextNode = node.#children[part];
				if (nextNode) {
					nextNode.#params = node.#params;
					if (isLast) {
						if (nextNode.#children["*"]) this.#pushHandlerSets(handlerSets, nextNode.#children["*"], method, node.#params);
						this.#pushHandlerSets(handlerSets, nextNode, method, node.#params);
					} else tempNodes.push(nextNode);
				}
				for (const child of node.#patterns) {
					const pattern = child.#pattern;
					const params = node.#params === emptyParams ? {} : { ...node.#params };
					if (typeof pattern === "string") {
						if (pattern === "*" || part.startsWith(pattern.slice(0, -1))) {
							this.#pushHandlerSets(handlerSets, child, method, node.#params);
							if (pattern === "*") {
								child.#params = params;
								tempNodes.push(child);
							}
						}
						continue;
					}
					const [, name, matcher] = pattern;
					if (!part && matcher === true) continue;
					if (matcher !== true) {
						if (!partOffsets) {
							partOffsets = [];
							let offset = path[0] === "/" ? 1 : 0;
							for (let p = 0; p < len; p++) {
								partOffsets[p] = offset;
								offset += parts[p].length + 1;
							}
						}
						const restPathString = path.slice(partOffsets[i]);
						const m = matcher.exec(restPathString);
						if (m) {
							params[name] = m[0];
							this.#pushHandlerSets(handlerSets, child, method, node.#params, params);
							if (m[0].length === restPathString.length && child.#children["*"]) this.#pushHandlerSets(handlerSets, child.#children["*"], method, node.#params, params);
							for (const _ in child.#children) {
								child.#params = params;
								const componentCount = m[0].match(/\//g)?.length ?? 0;
								(curNodesQueue[componentCount] ||= []).push(child);
								break;
							}
							continue;
						}
					}
					if (matcher === true || matcher.test(part)) {
						params[name] = part;
						if (isLast) {
							this.#pushHandlerSets(handlerSets, child, method, params, node.#params);
							if (child.#children["*"]) this.#pushHandlerSets(handlerSets, child.#children["*"], method, params, node.#params);
						} else {
							child.#params = params;
							tempNodes.push(child);
						}
					}
				}
			}
			const shifted = curNodesQueue.shift();
			curNodes = shifted ? tempNodes.concat(shifted) : tempNodes;
		}
		if (handlerSets[1]) handlerSets.sort((a, b) => {
			return a.score - b.score;
		});
		return [handlerSets.map(({ handler, params }) => [handler, params])];
	}
};
//#endregion
//#region node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = class {
	name = "TrieRouter";
	#node = new Node();
	add(method, path, handler) {
		for (const result of checkOptionalParameter(path) || [path]) this.#node.insert(method, result, handler);
	}
	match(method, path) {
		return this.#node.search(method, path);
	}
};
//#endregion
//#region node_modules/hono/dist/hono.js
var Hono = class extends Hono$1 {
	/**
	* Creates an instance of the Hono class.
	*
	* @param options - Optional configuration options for the Hono instance.
	*/
	constructor(options = {}) {
		super(options);
		this.router = options.router ?? new SmartRouter({ routers: [new RegExpRouter(), new TrieRouter()] });
	}
};
//#endregion
//#region src/version.ts
var version_exports = /* @__PURE__ */ __exportAll({ version: () => version });
var version = "9.0.13";
//#endregion
//#region src/main/manager/protocol.ts
var protocol_exports = /* @__PURE__ */ __exportAll({
	GATEWAY_AUTH_HEADER: () => GATEWAY_AUTH_HEADER,
	GATEWAY_INSTANCE_HEADER: () => GATEWAY_INSTANCE_HEADER,
	GATEWAY_PREFIX_HEADER: () => GATEWAY_PREFIX_HEADER,
	GATEWAY_SECRET_ENV: () => GATEWAY_SECRET_ENV,
	GATEWAY_SECRET_HEADER: () => GATEWAY_SECRET_HEADER,
	MANAGED_ENV: () => MANAGED_ENV,
	isInstanceMessage: () => isInstanceMessage,
	isManaged: () => isManaged,
	isManagerMessage: () => isManagerMessage
});
/**
* What the instance manager (llbot-manager.js) and the instances it runs (llbot-core.js) agree on. No imports: the
* core reads this before anything else of the bot is loaded.
*/
/** Set in an instance's environment when the manager runs it */
var MANAGED_ENV = "LLBOT_MANAGED";
/**
* The secret the gateway sends with every request it forwards. An instance under the manager listens on 127.0.0.1
* only, but any local process could reach that port: without this header it answers nothing.
*/
var GATEWAY_SECRET_ENV = "LLBOT_GATEWAY_SECRET";
var GATEWAY_SECRET_HEADER = "x-llbot-gateway";
/** Set by the gateway on a forwarded request it has checked the WebUI login of */
var GATEWAY_AUTH_HEADER = "x-llbot-auth";
/** The instance a request was routed to, and the path prefix the gateway removed (`/i/<name>`) */
var GATEWAY_INSTANCE_HEADER = "x-llbot-instance";
var GATEWAY_PREFIX_HEADER = "x-forwarded-prefix";
var isManaged = (env = process.env) => env[MANAGED_ENV] === "1";
var isObject = (value) => !!value && typeof value === "object";
function isInstanceMessage(value) {
	if (!isObject(value)) return false;
	switch (value.type) {
		case "webui": return Number.isInteger(value.port);
		case "pkg:register": return typeof value.id === "string" && Array.isArray(value.roots) && value.roots.every((r) => typeof r === "string");
		case "pkg:unregister": return typeof value.id === "string";
		case "pkg:broadcast": return typeof value.reqId === "string" && typeof value.senderId === "string" && typeof value.root === "string" && (value.action === "prepare" || value.action === "finish") && isObject(value.change);
		case "pkg:rpc-result": return typeof value.reqId === "string";
		default: return false;
	}
}
function isManagerMessage(value) {
	if (!isObject(value)) return false;
	switch (value.type) {
		case "shutdown": return true;
		case "pkg:rpc": return typeof value.reqId === "string" && (value.action === "prepare" || value.action === "finish") && isObject(value.change);
		case "pkg:broadcast-result": return typeof value.reqId === "string";
		default: return false;
	}
}
//#endregion
//#region src/main/hostLifecycle.ts
var restart;
/** One host shutdown path: signals, the manager's request and the parent's death all await plugin disposal. */
function installHostLifecycle(dispose, log) {
	let stopping;
	let parentTimer;
	const stop = () => stopping ??= (async () => {
		if (parentTimer) clearInterval(parentTimer);
		process.off("SIGINT", requestStop);
		process.off("SIGTERM", requestStop);
		process.off("message", onMessage);
		await dispose();
	})();
	const exitAfterStop = (code) => {
		stop().then(() => process.exit(code), (error) => {
			log(error);
			process.exit(1);
		});
	};
	const requestStop = () => exitAfterStop(0);
	const onMessage = (message) => {
		if (isManagerMessage(message) && message.type === "shutdown") requestStop();
	};
	restart = () => exitAfterStop(75);
	process.once("SIGINT", requestStop);
	process.once("SIGTERM", requestStop);
	if (process.send && isManaged()) {
		process.on("message", onMessage);
		process.once("disconnect", requestStop);
	}
	const parent = parentPidOf(process.argv);
	if (!Number.isNaN(parent) && parent !== process.pid) {
		parentTimer = setInterval(() => {
			try {
				process.kill(parent, 0);
			} catch (error) {
				if (error.code === "ESRCH") requestStop();
			}
		}, 1e3);
		parentTimer.unref();
	}
	return stop;
}
/** Whether requestRestart() can bring the bot back: only a supervisor (llbot.js) starts it again. */
var canRestart = () => isSupervised() && restart !== void 0;
/**
* Shuts the bot down like a stop and has the supervisor start it again. False, doing nothing, when no supervisor
* runs it (`--no-supervisor`, or the source tree in development).
*/
function requestRestart() {
	if (!canRestart()) return false;
	restart();
	return true;
}
//#endregion
//#region src/main/instanceLock.ts
var InstanceLockedError = class extends Error {};
var MAX_SOCKET_PATH = 100;
/**
* Keeps a second process off an instance (config-storage §4). An OS endpoint rather than a pid file, since it
* goes away however the process ends: node as pid 1 in docker dies on SIGKILL without running exit handlers.
* Windows: a named pipe. Android: a Linux abstract namespace socket first (filesystem Unix sockets fail with
* EACCES under Android SELinux). Elsewhere a unix socket in data/state/, which also catches a second container
* on the same volume, or in the temp dir when that path is too long or the filesystem refuses sockets (with an
* abstract namespace socket as final fallback on Linux).
*/
async function lockInstance(name) {
	const dir = path.join(STATE_DIR, "instances");
	mkdirSync(dir, { recursive: true });
	const holderFile = path.join(dir, `${name}.json`);
	return acquire(name, holderFile, () => lockedMessage(name, holderFile));
}
/** Never an instance name: those start with a letter or digit */
var MANAGER_LOCK = "_manager";
/**
* One instance manager (llbot-manager.js) per data directory: a second one would start the same instances again and
* fight over the gateway. Same kind of OS endpoint as the instance locks, so a killed manager leaves nothing behind.
*/
async function lockManager() {
	mkdirSync(STATE_DIR, { recursive: true });
	const holderFile = path.join(STATE_DIR, "manager.json");
	return acquire(MANAGER_LOCK, holderFile, () => {
		return `已经有一个管理进程在使用这个数据目录${holderOf(holderFile)}：所有实例都由它统一管理，请在 WebUI 的实例管理中启动或停止实例`;
	});
}
async function acquire(name, holderFile, message) {
	for (const endpoint of endpointsFor(name)) {
		const server = await listen(endpoint);
		if (server === "held") throw new InstanceLockedError(message());
		if (server === "unsupported") continue;
		const holder = {
			pid: process.pid,
			host: hostname(),
			since: Date.now()
		};
		try {
			writeFileSync(holderFile, JSON.stringify(holder));
		} catch {}
		let released = false;
		const release = () => {
			if (released) return;
			released = true;
			process.off("exit", release);
			server.close();
			if (process.platform !== "win32" && !isAbstractSocket(endpoint)) removeFile(endpoint);
			removeFile(holderFile);
		};
		process.on("exit", release);
		return release;
	}
	throw new Error(`没法为 ${name === MANAGER_LOCK ? "管理进程" : `实例 ${name}`} 建立锁`);
}
/**
* The other instances of this data directory that some process runs right now: their lock still answers. A lock
* left behind by a killed process does not.
*/
async function runningInstances(except) {
	let names;
	try {
		names = readdirSync(path.join(STATE_DIR, "instances")).filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -5));
	} catch {
		return [];
	}
	const running = [];
	for (const name of names) {
		if (name === except) continue;
		for (const endpoint of endpointsFor(name)) if (await answers(endpoint)) {
			running.push(name);
			break;
		}
	}
	return running;
}
function isAbstractSocket(endpoint) {
	return endpoint.startsWith("\0");
}
function endpointsFor(name, platform = process.platform) {
	const id = createHash("sha1").update(platform === "win32" ? DATA_DIR.toLowerCase() : DATA_DIR).digest("hex").slice(0, 12);
	if (platform === "win32") return [`\\\\.\\pipe\\llbot-${id}-${name}`];
	const abstract = `\0llbot-${id}-${name}`;
	const local = path.join(STATE_DIR, "instances", `${name}.sock`);
	const fallback = path.join(writableTmpDir(process.env, platform), `llbot-${id}-${name}.sock`);
	const fsEndpoints = Buffer.byteLength(local) <= MAX_SOCKET_PATH ? [local, fallback] : [fallback];
	if (platform === "android") return [abstract, ...fsEndpoints];
	if (platform === "linux") return [...fsEndpoints, abstract];
	return fsEndpoints;
}
async function listen(endpoint, retried = false) {
	const server = net.createServer((socket) => socket.end());
	const error = await new Promise((resolve) => {
		server.once("error", resolve);
		server.listen(endpoint, () => resolve(void 0));
	});
	if (!error) {
		server.unref();
		return server;
	}
	if (error.code !== "EADDRINUSE") return "unsupported";
	if (process.platform === "win32" || isAbstractSocket(endpoint)) return "held";
	if (await answers(endpoint)) return "held";
	if (retried) return "held";
	removeFile(endpoint);
	return listen(endpoint, true);
}
function answers(endpoint) {
	return new Promise((resolve) => {
		const socket = net.connect(endpoint);
		socket.once("connect", () => {
			socket.destroy();
			resolve(true);
		});
		socket.once("error", () => resolve(false));
	});
}
function holderOf(holderFile) {
	try {
		const holder = JSON.parse(readFileSync(holderFile, "utf8"));
		return holder.host === hostname() ? `（pid ${holder.pid}）` : `（${holder.host} 上的 pid ${holder.pid}）`;
	} catch {
		return "";
	}
}
function lockedMessage(name, holderFile) {
	return `实例 ${name} 已经在运行${holderOf(holderFile)}：一个实例同一时间只能由一个进程使用。要同时再运行一个，请用 --instance <名字> 指定另一个实例`;
}
function removeFile(file) {
	if (isAbstractSocket(file)) return;
	try {
		unlinkSync(file);
	} catch {}
}
//#endregion
//#region src/plugin/internal/tool/market/registry.ts
var RegistryError = class extends Error {
	status;
	proxy;
	constructor(message, status, proxy) {
		super(message);
		this.status = status;
		this.proxy = proxy;
	}
};
/** An integrity failure must never silently switch to a different publication. */
var IntegrityError = class extends RegistryError {};
var proxyHint = (proxy) => proxy ? `（经代理 ${proxy}，请检查代理设置）` : "";
function proxyOf(error) {
	const proxy = error?.proxy;
	return typeof proxy === "string" && proxy ? proxy : void 0;
}
var ABBREVIATED = "application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8, */*";
var Registry = class {
	url;
	fetch;
	/** `fetch`: the market passes `ctx.http`'s, so that the builtin proxy applies */
	constructor(url, fetch = (url, init) => globalThis.fetch(url, init)) {
		this.url = url;
		this.fetch = fetch;
	}
	packument(name, full = false) {
		return this.json(`${base(this.url)}/${name.replace("/", "%2f")}`, full ? "application/json" : ABBREVIATED, `package ${name}`);
	}
	async tarball(version, maxBytes, onProgress) {
		try {
			const response = await this.fetch(version.dist.tarball, { signal: AbortSignal.timeout(12e4) });
			if (!response.ok) throw new RegistryError(`${version.name}@${version.version}: ${response.status} fetching ${version.dist.tarball}`, response.status);
			const data = maxBytes !== void 0 ? await boundedBody(response, maxBytes, onProgress) : onProgress ? await streamBody(response, onProgress) : Buffer.from(await response.arrayBuffer());
			verify(data, version);
			return data;
		} catch (e) {
			if (e instanceof IntegrityError) throw new IntegrityError(`${version.name}@${version.version}: cannot download ${version.dist.tarball}: ${e.message}`);
			if (e instanceof RegistryError) throw e;
			const proxy = proxyOf(e);
			throw new RegistryError(`${version.name}@${version.version}: cannot download ${version.dist.tarball}: ${reasonOf(e)}${proxyHint(proxy)}`, void 0, proxy);
		}
	}
	async json(url, accept, what) {
		let response;
		try {
			response = await this.fetch(url, {
				headers: { accept },
				signal: AbortSignal.timeout(3e4)
			});
		} catch (e) {
			const proxy = proxyOf(e);
			throw new RegistryError(`${what}: cannot reach ${new URL(url).origin}: ${reasonOf(e)}${proxyHint(proxy)}`, void 0, proxy);
		}
		if (response.status === 404) throw new RegistryError(`${what} not found on ${new URL(url).origin}`, 404);
		if (!response.ok) throw new RegistryError(`${what}: ${new URL(url).origin} answered ${response.status}`, response.status);
		try {
			return await response.json();
		} catch (e) {
			throw new RegistryError(`${what}: invalid response from ${new URL(url).origin}: ${reasonOf(e)}`);
		}
	}
};
var base = (url) => url.replace(/\/+$/, "");
/** How long a registry that could not be reached is tried only after the others. */
var RETRY_AFTER = 3e5;
/** No answer at all, or a server-side one: worth trying elsewhere first for a while, unlike a 404. */
var unreachable = (error) => error.status === void 0 || error.status === 429 || error.status >= 500;
/**
* The main registry (npm itself) and its mirrors. Which versions there are is asked of the main registry first:
* a mirror may lag behind it. What gets installed comes from the mirrors first: they are faster where npm is
* slow, and a version is the same file wherever it is. A registry that cannot be reached is tried last for a
* while, so a dead one does not cost a timeout on every request. Tarballs are checked against the integrity of
* the document they came from, so a mirror cannot substitute one.
*/
var Registries = class {
	/** The main registry first, then the mirrors */
	registries;
	down = /* @__PURE__ */ new Map();
	constructor(urls, fetch) {
		const unique = [...new Set(urls.map(base))];
		if (!unique.length) throw new Error("at least one npm registry is needed");
		this.registries = unique.map((url) => new Registry(url, fetch));
	}
	/** The order for a lookup, with the ones that recently could not be reached moved to the end */
	ordered(lookup = "latest") {
		const [main, ...mirrors] = this.registries;
		const preferred = lookup === "install" ? [...mirrors, main] : [main, ...mirrors];
		return [...preferred.filter((registry) => this.healthy(registry)), ...preferred.filter((registry) => !this.healthy(registry))];
	}
	healthy(registry) {
		return !((this.down.get(registry) ?? 0) > Date.now());
	}
	async packument(name, full = false, need, lookup = "latest") {
		if (lookup === "latest" && !need) return this.newest(name, full);
		const errors = [];
		let incomplete;
		for (const registry of this.ordered(lookup)) try {
			const document = await registry.packument(name, full);
			this.down.delete(registry);
			if (!need || need(document)) return document;
			incomplete ??= document;
		} catch (e) {
			if (e instanceof IntegrityError) throw e;
			errors.push(this.failed(registry, e));
		}
		if (incomplete) return incomplete;
		throw combine(errors);
	}
	/**
	* The main registry's document; when it cannot answer, the one with the newest `latest` of the mirrors, which are
	* asked together. Registries that recently could not be reached are only asked when the others cannot answer.
	*/
	async newest(name, full) {
		const [main, ...mirrors] = this.registries;
		const errors = [];
		const ask = async (registry) => {
			try {
				const document = await registry.packument(name, full);
				this.down.delete(registry);
				return document;
			} catch (e) {
				errors.push(this.failed(registry, e));
			}
		};
		const mainUp = this.healthy(main);
		if (mainUp) {
			const document = await ask(main);
			if (document) return document;
		}
		const later = [...mirrors.filter((registry) => !this.healthy(registry)), ...mainUp ? [] : [main]];
		for (const group of [mirrors.filter((registry) => this.healthy(registry)), later]) {
			let best;
			for (const document of await Promise.all(group.map(ask))) if (document && (!best || newerLatest(document, best))) best = document;
			if (best) return best;
		}
		throw combine(errors);
	}
	async tarball(version, maxBytes, onProgress) {
		const errors = [];
		for (const [url, registry] of this.tarballSources(version)) try {
			return await registry.tarball({
				...version,
				dist: {
					...version.dist,
					tarball: url
				}
			}, maxBytes, onProgress);
		} catch (e) {
			errors.push(this.failed(registry, e));
		}
		throw combine(errors);
	}
	/**
	* The same path on each registry, the mirrors first. A URL on another host (a CDN the document names) is tried
	* first, as that is where the file is
	*/
	tarballSources(version) {
		const original = version.dist.tarball;
		const owner = this.registries.find((registry) => original.startsWith(registry.url + "/"));
		const path = owner ? original.slice(owner.url.length) : `/${version.name}/-/${version.name.split("/").pop()}-${version.version}.tgz`;
		const order = this.ordered("install");
		const sources = new Map(owner ? [] : [[original, order[0]]]);
		for (const registry of order) if (!sources.has(registry.url + path)) sources.set(registry.url + path, registry);
		return [...sources];
	}
	failed(registry, e) {
		const error = e instanceof RegistryError ? e : new RegistryError(e instanceof Error ? e.message : String(e));
		if (unreachable(error)) this.down.set(registry, Date.now() + RETRY_AFTER);
		return error;
	}
};
/** Whether a's `latest` is newer than b's; an invalid one never is */
function newerLatest(a, b) {
	const left = a["dist-tags"]?.latest;
	const right = b["dist-tags"]?.latest;
	if (typeof left !== "string") return false;
	if (typeof right !== "string") return true;
	try {
		return compareVersions(left, right) > 0;
	} catch {
		return false;
	}
}
function combine(errors) {
	const integrity = errors.find((error) => error instanceof IntegrityError);
	if (integrity) return integrity;
	if (errors.length === 1) return errors[0];
	const status = errors.every((error) => error.status === 404) ? 404 : void 0;
	const firstProxy = errors[0]?.proxy;
	if (firstProxy && errors.every((error) => error.proxy === firstProxy)) {
		const suffix = proxyHint(firstProxy);
		return new RegistryError(`${errors.map((error) => error.message.endsWith(suffix) ? error.message.slice(0, -suffix.length) : error.message).join("; ")}${suffix}`, status, firstProxy);
	}
	return new RegistryError(errors.map((error) => error.message).join("; "), status);
}
/** Catalog downloads have a small limit, enforced before buffering the entire response. */
async function boundedBody(response, maxBytes, onProgress) {
	const totalHeader = Number(response.headers.get("content-length"));
	const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : void 0;
	if (total !== void 0 && total > maxBytes) {
		await response.body?.cancel();
		throw new RegistryError("目录包下载超过允许的大小");
	}
	const reader = response.body?.getReader();
	if (!reader) throw new RegistryError("目录包下载返回空响应");
	const chunks = [];
	let size = 0;
	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > maxBytes) {
				await reader.cancel();
				throw new RegistryError("目录包下载超过允许的大小");
			}
			chunks.push(value);
			onProgress?.(size, total);
		}
	} finally {
		reader.releaseLock();
	}
	return Buffer.concat(chunks, size);
}
async function streamBody(response, onProgress) {
	const totalHeader = Number(response.headers.get("content-length"));
	const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : void 0;
	const reader = response.body?.getReader();
	if (!reader) {
		const data = Buffer.from(await response.arrayBuffer());
		onProgress(data.byteLength, total ?? data.byteLength);
		return data;
	}
	const chunks = [];
	let size = 0;
	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.byteLength;
			chunks.push(value);
			onProgress(size, total);
		}
	} finally {
		reader.releaseLock();
	}
	return Buffer.concat(chunks, size);
}
var PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
var EXACT_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
function isPackageName(value) {
	return typeof value === "string" && value === value.trim() && value.length <= 214 && PACKAGE_NAME.test(value) && value !== "node_modules" && value !== "favicon.ico";
}
/** Match the directory publisher's strict SemVer pins, never ranges or dist-tags. */
function isExactVersion(value) {
	return typeof value === "string" && value === value.trim() && value.length <= 256 && EXACT_VERSION.test(value);
}
/** Down the cause chain: fetch() itself only says "fetch failed" */
function reasonOf(error) {
	let cause = error;
	while (cause?.cause) cause = cause.cause;
	return cause?.code ?? cause?.message ?? String(error);
}
var STRENGTH = [
	"sha1",
	"sha256",
	"sha384",
	"sha512"
];
/** Against the strongest hash of the SRI `dist.integrity`, else the sha1 `dist.shasum` */
function verify(data, version) {
	const label = `${version.name}@${version.version}`;
	const strongest = (version.dist.integrity ?? "").trim().split(/\s+/).flatMap((item) => {
		const dash = item.indexOf("-");
		const algorithm = item.slice(0, dash);
		return dash > 0 && STRENGTH.includes(algorithm) ? [{
			algorithm,
			digest: item.slice(dash + 1).split("?")[0]
		}] : [];
	}).sort((a, b) => STRENGTH.indexOf(b.algorithm) - STRENGTH.indexOf(a.algorithm))[0];
	if (strongest) {
		if (createHash(strongest.algorithm).update(data).digest("base64") !== strongest.digest) throw new IntegrityError(`${label}: tarball fails its ${strongest.algorithm} integrity check`);
		return;
	}
	if (!version.dist.shasum) throw new IntegrityError(`${label}: the registry gives no checksum for the tarball`);
	if (createHash("sha1").update(data).digest("hex") !== version.dist.shasum.toLowerCase()) throw new IntegrityError(`${label}: tarball fails its sha1 check`);
}
/**
* A dependency spec as the package to fetch and the range to pick from: `npm:<name>@<range>` aliases another
* package. Git, file, link and URL specs are not supported.
*/
function parseSpec(alias, spec) {
	if (spec.startsWith("npm:")) {
		const rest = spec.slice(4);
		const at = rest.lastIndexOf("@");
		return at > 0 ? {
			name: rest.slice(0, at),
			range: rest.slice(at + 1) || "latest"
		} : {
			name: rest,
			range: "latest"
		};
	}
	if (spec.includes(":") || spec.includes("/")) throw new Error(`${alias}@${spec}: only registry versions can be installed`);
	return {
		name: alias,
		range: spec.trim() || "latest"
	};
}
/** compare-versions takes neither `*` nor partial versions (`1`, `1.2`), which npm reads as `1.x`, `1.2.x` */
function normalizeRange(range) {
	const alternatives = range.split("||").map((part) => {
		if (part.includes(" - ")) return part.trim();
		return part.trim().replace(/([<>=]+)\s+/g, "$1").split(/\s+/).flatMap((comparator) => {
			if (!comparator || /^[*xX]$/.test(comparator)) return [];
			if (/^v?\d+$/.test(comparator)) return [`${comparator}.x`];
			if (/^v?\d+\.\d+$/.test(comparator)) return [`${comparator}.x`];
			return [comparator];
		}).join(" ");
	});
	if (alternatives.some((part) => !part)) return;
	return alternatives.join(" || ");
}
function matches(version, range) {
	const normalized = normalizeRange(range);
	if (normalized === void 0) return true;
	try {
		return satisfies(version, normalized);
	} catch {
		return false;
	}
}
function compare(a, b) {
	try {
		return compareVersions(a, b);
	} catch {
		return a.localeCompare(b);
	}
}
/**
* What npm installs for a range or dist-tag: the `latest` tag when it fits, else the highest version that does,
* prereleases only for a range naming one. `accept` narrows the choice, e.g. to versions that run on this bot;
* a range that is just `latest` then falls back to the newest accepted version below it.
*/
function pickVersion(document, range = "latest", accept = () => true) {
	const tags = document["dist-tags"] ?? {};
	if (range !== "latest" && tags[range] !== void 0) {
		const tagged = document.versions[tags[range]];
		return tagged && accept(tagged) ? tagged : void 0;
	}
	const any = range === "latest" || normalizeRange(range) === void 0;
	const latest = tags.latest === void 0 ? void 0 : document.versions[tags.latest];
	if (latest && accept(latest) && (any || matches(latest.version, range))) return latest;
	const prerelease = !any && range.includes("-");
	return Object.values(document.versions).filter((version) => (prerelease || !version.version.includes("-")) && (any ? !latest || compare(version.version, latest.version) <= 0 : matches(version.version, range)) && accept(version)).sort((a, b) => compare(a.version, b.version)).at(-1);
}
//#endregion
//#region src/plugin/internal/tool/market/github-source.ts
var DEFAULT_GITHUB_MIRRORS = [
	"https://gh-proxy.com/",
	"https://ghfast.top/",
	"https://eo.gh-proxy.cn/github/"
];
function isGitHubSource(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const source = value;
	const segment = (value) => typeof value === "string" && value.length > 0 && value.length <= 256 && value === value.trim() && !/[\\/\u0000-\u001f\u007f]/.test(value) && value !== "." && value !== "..";
	return Object.keys(source).every((key) => [
		"tag",
		"asset",
		"integrity"
	].includes(key)) && segment(source.tag) && segment(source.asset) && /\.(tgz|tar\.gz)$/.test(source.asset) && typeof source.integrity === "string" && /^sha512-[A-Za-z0-9+/]{86}==$/.test(source.integrity);
}
function isGitHubMirror(value) {
	if (typeof value !== "string" || value !== value.trim() || /[\s\\]/.test(value)) return false;
	try {
		const url = new URL(value);
		return url.protocol === "https:" && !!url.hostname && !url.username && !url.password && !url.search && !url.hash;
	} catch {
		return false;
	}
}
function githubAssetUrl(repository, source) {
	return `${repository}/releases/download/${encodeURIComponent(source.tag)}/${encodeURIComponent(source.asset)}`;
}
//#endregion
//#region node_modules/semver/internal/constants.js
var require_constants = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = {
		MAX_LENGTH: 256,
		MAX_SAFE_COMPONENT_LENGTH: 16,
		MAX_SAFE_BUILD_LENGTH: 250,
		MAX_SAFE_INTEGER: Number.MAX_SAFE_INTEGER || 
		/* istanbul ignore next */ 9007199254740991,
		RELEASE_TYPES: [
			"major",
			"premajor",
			"minor",
			"preminor",
			"patch",
			"prepatch",
			"prerelease"
		],
		SEMVER_SPEC_VERSION: "2.0.0",
		FLAG_INCLUDE_PRERELEASE: 1,
		FLAG_LOOSE: 2
	};
}));
//#endregion
//#region node_modules/semver/internal/debug.js
var require_debug = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = typeof process === "object" && process.env && process.env.NODE_DEBUG && /\bsemver\b/i.test(process.env.NODE_DEBUG) ? (...args) => console.error("SEMVER", ...args) : () => {};
}));
//#endregion
//#region node_modules/semver/internal/re.js
var require_re = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { MAX_SAFE_COMPONENT_LENGTH, MAX_SAFE_BUILD_LENGTH, MAX_LENGTH } = require_constants();
	var debug = require_debug();
	exports = module.exports = {};
	var re = exports.re = [];
	var safeRe = exports.safeRe = [];
	var src = exports.src = [];
	var safeSrc = exports.safeSrc = [];
	var t = exports.t = {};
	var R = 0;
	var LETTERDASHNUMBER = "[a-zA-Z0-9-]";
	var safeRegexReplacements = [
		["\\s", 1],
		["\\d", MAX_LENGTH],
		[LETTERDASHNUMBER, MAX_SAFE_BUILD_LENGTH]
	];
	var makeSafeRegex = (value) => {
		for (const [token, max] of safeRegexReplacements) value = value.split(`${token}*`).join(`${token}{0,${max}}`).split(`${token}+`).join(`${token}{1,${max}}`);
		return value;
	};
	var createToken = (name, value, isGlobal) => {
		const safe = makeSafeRegex(value);
		const index = R++;
		debug(name, index, value);
		t[name] = index;
		src[index] = value;
		safeSrc[index] = safe;
		re[index] = new RegExp(value, isGlobal ? "g" : void 0);
		safeRe[index] = new RegExp(safe, isGlobal ? "g" : void 0);
	};
	createToken("NUMERICIDENTIFIER", "0|[1-9]\\d*");
	createToken("NUMERICIDENTIFIERLOOSE", "\\d+");
	createToken("NONNUMERICIDENTIFIER", `\\d*[a-zA-Z-]${LETTERDASHNUMBER}*`);
	createToken("MAINVERSION", `(${src[t.NUMERICIDENTIFIER]})\\.(${src[t.NUMERICIDENTIFIER]})\\.(${src[t.NUMERICIDENTIFIER]})`);
	createToken("MAINVERSIONLOOSE", `(${src[t.NUMERICIDENTIFIERLOOSE]})\\.(${src[t.NUMERICIDENTIFIERLOOSE]})\\.(${src[t.NUMERICIDENTIFIERLOOSE]})`);
	createToken("PRERELEASEIDENTIFIER", `(?:${src[t.NONNUMERICIDENTIFIER]}|${src[t.NUMERICIDENTIFIER]})`);
	createToken("PRERELEASEIDENTIFIERLOOSE", `(?:${src[t.NONNUMERICIDENTIFIER]}|${src[t.NUMERICIDENTIFIERLOOSE]})`);
	createToken("PRERELEASE", `(?:-(${src[t.PRERELEASEIDENTIFIER]}(?:\\.${src[t.PRERELEASEIDENTIFIER]})*))`);
	createToken("PRERELEASELOOSE", `(?:-?(${src[t.PRERELEASEIDENTIFIERLOOSE]}(?:\\.${src[t.PRERELEASEIDENTIFIERLOOSE]})*))`);
	createToken("BUILDIDENTIFIER", `${LETTERDASHNUMBER}+`);
	createToken("BUILD", `(?:\\+(${src[t.BUILDIDENTIFIER]}(?:\\.${src[t.BUILDIDENTIFIER]})*))`);
	createToken("FULLPLAIN", `v?${src[t.MAINVERSION]}${src[t.PRERELEASE]}?${src[t.BUILD]}?`);
	createToken("FULL", `^${src[t.FULLPLAIN]}$`);
	createToken("LOOSEPLAIN", `[v=\\s]*${src[t.MAINVERSIONLOOSE]}${src[t.PRERELEASELOOSE]}?${src[t.BUILD]}?`);
	createToken("LOOSE", `^${src[t.LOOSEPLAIN]}$`);
	createToken("GTLT", "((?:<|>)?=?)");
	createToken("XRANGEIDENTIFIERLOOSE", `${src[t.NUMERICIDENTIFIERLOOSE]}|x|X|\\*`);
	createToken("XRANGEIDENTIFIER", `${src[t.NUMERICIDENTIFIER]}|x|X|\\*`);
	createToken("XRANGEPLAIN", `[v=\\s]*(${src[t.XRANGEIDENTIFIER]})(?:\\.(${src[t.XRANGEIDENTIFIER]})(?:\\.(${src[t.XRANGEIDENTIFIER]})(?:${src[t.PRERELEASE]})?${src[t.BUILD]}?)?)?`);
	createToken("XRANGEPLAINLOOSE", `[v=\\s]*(${src[t.XRANGEIDENTIFIERLOOSE]})(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})(?:\\.(${src[t.XRANGEIDENTIFIERLOOSE]})(?:${src[t.PRERELEASELOOSE]})?${src[t.BUILD]}?)?)?`);
	createToken("XRANGE", `^${src[t.GTLT]}\\s*${src[t.XRANGEPLAIN]}$`);
	createToken("XRANGELOOSE", `^${src[t.GTLT]}\\s*${src[t.XRANGEPLAINLOOSE]}$`);
	createToken("COERCEPLAIN", `(^|[^\\d])(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}})(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?`);
	createToken("COERCE", `${src[t.COERCEPLAIN]}(?:$|[^\\d])`);
	createToken("COERCEFULL", src[t.COERCEPLAIN] + `(?:${src[t.PRERELEASE]})?(?:${src[t.BUILD]})?(?:$|[^\\d])`);
	createToken("COERCERTL", src[t.COERCE], true);
	createToken("COERCERTLFULL", src[t.COERCEFULL], true);
	createToken("LONETILDE", "(?:~>?)");
	createToken("TILDETRIM", `(\\s*)${src[t.LONETILDE]}\\s+`, true);
	exports.tildeTrimReplace = "$1~";
	createToken("TILDE", `^${src[t.LONETILDE]}${src[t.XRANGEPLAIN]}$`);
	createToken("TILDELOOSE", `^${src[t.LONETILDE]}${src[t.XRANGEPLAINLOOSE]}$`);
	createToken("LONECARET", "(?:\\^)");
	createToken("CARETTRIM", `(\\s*)${src[t.LONECARET]}\\s+`, true);
	exports.caretTrimReplace = "$1^";
	createToken("CARET", `^${src[t.LONECARET]}${src[t.XRANGEPLAIN]}$`);
	createToken("CARETLOOSE", `^${src[t.LONECARET]}${src[t.XRANGEPLAINLOOSE]}$`);
	createToken("COMPARATORLOOSE", `^${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]})$|^$`);
	createToken("COMPARATOR", `^${src[t.GTLT]}\\s*(${src[t.FULLPLAIN]})$|^$`);
	createToken("COMPARATORTRIM", `(\\s*)${src[t.GTLT]}\\s*(${src[t.LOOSEPLAIN]}|${src[t.XRANGEPLAIN]})`, true);
	exports.comparatorTrimReplace = "$1$2$3";
	createToken("HYPHENRANGE", `^\\s*(${src[t.XRANGEPLAIN]})\\s+-\\s+(${src[t.XRANGEPLAIN]})\\s*$`);
	createToken("HYPHENRANGELOOSE", `^\\s*(${src[t.XRANGEPLAINLOOSE]})\\s+-\\s+(${src[t.XRANGEPLAINLOOSE]})\\s*$`);
	createToken("STAR", "(<|>)?=?\\s*\\*");
	createToken("GTE0", "^\\s*>=\\s*0\\.0\\.0\\s*$");
	createToken("GTE0PRE", "^\\s*>=\\s*0\\.0\\.0-0\\s*$");
}));
//#endregion
//#region node_modules/semver/internal/parse-options.js
var require_parse_options = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var looseOption = Object.freeze({ loose: true });
	var emptyOpts = Object.freeze({});
	var parseOptions = (options) => {
		if (!options) return emptyOpts;
		if (typeof options !== "object") return looseOption;
		return options;
	};
	module.exports = parseOptions;
}));
//#endregion
//#region node_modules/semver/internal/identifiers.js
var require_identifiers = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var numeric = /^[0-9]+$/;
	var compareIdentifiers = (a, b) => {
		if (typeof a === "number" && typeof b === "number") return a === b ? 0 : a < b ? -1 : 1;
		const anum = numeric.test(a);
		const bnum = numeric.test(b);
		if (anum && bnum) {
			a = +a;
			b = +b;
		}
		return a === b ? 0 : anum && !bnum ? -1 : bnum && !anum ? 1 : a < b ? -1 : 1;
	};
	var rcompareIdentifiers = (a, b) => compareIdentifiers(b, a);
	module.exports = {
		compareIdentifiers,
		rcompareIdentifiers
	};
}));
//#endregion
//#region node_modules/semver/classes/semver.js
var require_semver$1 = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var debug = require_debug();
	var { MAX_LENGTH, MAX_SAFE_INTEGER } = require_constants();
	var { safeRe: re, t } = require_re();
	var parseOptions = require_parse_options();
	var { compareIdentifiers } = require_identifiers();
	var isPrereleaseIdentifier = (prerelease, identifier) => {
		const identifiers = identifier.split(".");
		if (identifiers.length > prerelease.length) return false;
		for (let i = 0; i < identifiers.length; i++) if (compareIdentifiers(prerelease[i], identifiers[i]) !== 0) return false;
		return true;
	};
	module.exports = class SemVer {
		constructor(version, options) {
			options = parseOptions(options);
			if (version instanceof SemVer) {
				if (version.loose === !!options.loose && version.includePrerelease === !!options.includePrerelease) return version;
				else version = version.version;
			} else if (typeof version !== "string") throw new TypeError(`Invalid version. Must be a string. Got type "${typeof version}".`);
			if (version.length > MAX_LENGTH) throw new TypeError(`version is longer than ${MAX_LENGTH} characters`);
			debug("SemVer", version, options);
			this.options = options;
			this.loose = !!options.loose;
			this.includePrerelease = !!options.includePrerelease;
			const m = version.trim().match(options.loose ? re[t.LOOSE] : re[t.FULL]);
			if (!m) throw new TypeError(`Invalid Version: ${version}`);
			this.raw = version;
			this.major = +m[1];
			this.minor = +m[2];
			this.patch = +m[3];
			if (this.major > MAX_SAFE_INTEGER || this.major < 0) throw new TypeError("Invalid major version");
			if (this.minor > MAX_SAFE_INTEGER || this.minor < 0) throw new TypeError("Invalid minor version");
			if (this.patch > MAX_SAFE_INTEGER || this.patch < 0) throw new TypeError("Invalid patch version");
			if (!m[4]) this.prerelease = [];
			else this.prerelease = m[4].split(".").map((id) => {
				if (/^[0-9]+$/.test(id)) {
					const num = +id;
					if (num >= 0 && num < MAX_SAFE_INTEGER) return num;
				}
				return id;
			});
			this.build = m[5] ? m[5].split(".") : [];
			this.format();
		}
		format() {
			this.version = `${this.major}.${this.minor}.${this.patch}`;
			if (this.prerelease.length) this.version += `-${this.prerelease.join(".")}`;
			return this.version;
		}
		toString() {
			return this.version;
		}
		compare(other) {
			debug("SemVer.compare", this.version, this.options, other);
			if (!(other instanceof SemVer)) {
				if (typeof other === "string" && other === this.version) return 0;
				other = new SemVer(other, this.options);
			}
			if (other.version === this.version) return 0;
			return this.compareMain(other) || this.comparePre(other);
		}
		compareMain(other) {
			if (!(other instanceof SemVer)) other = new SemVer(other, this.options);
			if (this.major < other.major) return -1;
			if (this.major > other.major) return 1;
			if (this.minor < other.minor) return -1;
			if (this.minor > other.minor) return 1;
			if (this.patch < other.patch) return -1;
			if (this.patch > other.patch) return 1;
			return 0;
		}
		comparePre(other) {
			if (!(other instanceof SemVer)) other = new SemVer(other, this.options);
			if (this.prerelease.length && !other.prerelease.length) return -1;
			else if (!this.prerelease.length && other.prerelease.length) return 1;
			else if (!this.prerelease.length && !other.prerelease.length) return 0;
			let i = 0;
			do {
				const a = this.prerelease[i];
				const b = other.prerelease[i];
				debug("prerelease compare", i, a, b);
				if (a === void 0 && b === void 0) return 0;
				else if (b === void 0) return 1;
				else if (a === void 0) return -1;
				else if (a === b) continue;
				else return compareIdentifiers(a, b);
			} while (++i);
		}
		compareBuild(other) {
			if (!(other instanceof SemVer)) other = new SemVer(other, this.options);
			let i = 0;
			do {
				const a = this.build[i];
				const b = other.build[i];
				debug("build compare", i, a, b);
				if (a === void 0 && b === void 0) return 0;
				else if (b === void 0) return 1;
				else if (a === void 0) return -1;
				else if (a === b) continue;
				else return compareIdentifiers(a, b);
			} while (++i);
		}
		inc(release, identifier, identifierBase) {
			if (release.startsWith("pre")) {
				if (!identifier && identifierBase === false) throw new Error("invalid increment argument: identifier is empty");
				if (identifier) {
					const match = `-${identifier}`.match(this.options.loose ? re[t.PRERELEASELOOSE] : re[t.PRERELEASE]);
					if (!match || match[1] !== identifier) throw new Error(`invalid identifier: ${identifier}`);
				}
			}
			switch (release) {
				case "premajor":
					this.prerelease.length = 0;
					this.patch = 0;
					this.minor = 0;
					this.major++;
					this.inc("pre", identifier, identifierBase);
					break;
				case "preminor":
					this.prerelease.length = 0;
					this.patch = 0;
					this.minor++;
					this.inc("pre", identifier, identifierBase);
					break;
				case "prepatch":
					this.prerelease.length = 0;
					this.inc("patch", identifier, identifierBase);
					this.inc("pre", identifier, identifierBase);
					break;
				case "prerelease":
					if (this.prerelease.length === 0) this.inc("patch", identifier, identifierBase);
					this.inc("pre", identifier, identifierBase);
					break;
				case "release":
					if (this.prerelease.length === 0) throw new Error(`version ${this.raw} is not a prerelease`);
					this.prerelease.length = 0;
					break;
				case "major":
					if (this.minor !== 0 || this.patch !== 0 || this.prerelease.length === 0) this.major++;
					this.minor = 0;
					this.patch = 0;
					this.prerelease = [];
					break;
				case "minor":
					if (this.patch !== 0 || this.prerelease.length === 0) this.minor++;
					this.patch = 0;
					this.prerelease = [];
					break;
				case "patch":
					if (this.prerelease.length === 0) this.patch++;
					this.prerelease = [];
					break;
				case "pre": {
					const base = Number(identifierBase) ? 1 : 0;
					if (this.prerelease.length === 0) this.prerelease = [base];
					else {
						let i = this.prerelease.length;
						while (--i >= 0) if (typeof this.prerelease[i] === "number") {
							this.prerelease[i]++;
							i = -2;
						}
						if (i === -1) {
							if (identifier === this.prerelease.join(".") && identifierBase === false) throw new Error("invalid increment argument: identifier already exists");
							this.prerelease.push(base);
						}
					}
					if (identifier) {
						let prerelease = [identifier, base];
						if (identifierBase === false) prerelease = [identifier];
						if (isPrereleaseIdentifier(this.prerelease, identifier)) {
							const prereleaseBase = this.prerelease[identifier.split(".").length];
							if (isNaN(prereleaseBase)) this.prerelease = prerelease;
						} else this.prerelease = prerelease;
					}
					break;
				}
				default: throw new Error(`invalid increment argument: ${release}`);
			}
			this.raw = this.format();
			if (this.build.length) this.raw += `+${this.build.join(".")}`;
			return this;
		}
	};
}));
//#endregion
//#region node_modules/semver/functions/parse.js
var require_parse = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var parse = (version, options, throwErrors = false) => {
		if (version instanceof SemVer) return version;
		try {
			return new SemVer(version, options);
		} catch (er) {
			if (!throwErrors) return null;
			throw er;
		}
	};
	module.exports = parse;
}));
//#endregion
//#region node_modules/semver/functions/valid.js
var require_valid$1 = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var parse = require_parse();
	var valid = (version, options) => {
		const v = parse(version, options);
		return v ? v.version : null;
	};
	module.exports = valid;
}));
//#endregion
//#region node_modules/semver/functions/clean.js
var require_clean = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var parse = require_parse();
	var clean = (version, options) => {
		const s = parse(version.trim().replace(/^[=v]+/, ""), options);
		return s ? s.version : null;
	};
	module.exports = clean;
}));
//#endregion
//#region node_modules/semver/functions/inc.js
var require_inc = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var inc = (version, release, options, identifier, identifierBase) => {
		if (typeof options === "string") {
			identifierBase = identifier;
			identifier = options;
			options = void 0;
		}
		try {
			return new SemVer(version instanceof SemVer ? version.version : version, options).inc(release, identifier, identifierBase).version;
		} catch (er) {
			return null;
		}
	};
	module.exports = inc;
}));
//#endregion
//#region node_modules/semver/functions/diff.js
var require_diff = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var parse = require_parse();
	var diff = (version1, version2) => {
		const v1 = parse(version1, null, true);
		const v2 = parse(version2, null, true);
		const comparison = v1.compare(v2);
		if (comparison === 0) return null;
		const v1Higher = comparison > 0;
		const highVersion = v1Higher ? v1 : v2;
		const lowVersion = v1Higher ? v2 : v1;
		const highHasPre = !!highVersion.prerelease.length;
		if (!!lowVersion.prerelease.length && !highHasPre) {
			if (!lowVersion.patch && !lowVersion.minor) return "major";
			if (lowVersion.compareMain(highVersion) === 0) {
				if (lowVersion.minor && !lowVersion.patch) return "minor";
				return "patch";
			}
		}
		const prefix = highHasPre ? "pre" : "";
		if (v1.major !== v2.major) return prefix + "major";
		if (v1.minor !== v2.minor) return prefix + "minor";
		if (v1.patch !== v2.patch) return prefix + "patch";
		return "prerelease";
	};
	module.exports = diff;
}));
//#endregion
//#region node_modules/semver/functions/major.js
var require_major = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var major = (a, loose) => new SemVer(a, loose).major;
	module.exports = major;
}));
//#endregion
//#region node_modules/semver/functions/minor.js
var require_minor = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var minor = (a, loose) => new SemVer(a, loose).minor;
	module.exports = minor;
}));
//#endregion
//#region node_modules/semver/functions/patch.js
var require_patch = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var patch = (a, loose) => new SemVer(a, loose).patch;
	module.exports = patch;
}));
//#endregion
//#region node_modules/semver/functions/prerelease.js
var require_prerelease = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var parse = require_parse();
	var prerelease = (version, options) => {
		const parsed = parse(version, options);
		return parsed && parsed.prerelease.length ? parsed.prerelease : null;
	};
	module.exports = prerelease;
}));
//#endregion
//#region node_modules/semver/functions/compare.js
var require_compare = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var compare = (a, b, loose) => new SemVer(a, loose).compare(new SemVer(b, loose));
	module.exports = compare;
}));
//#endregion
//#region node_modules/semver/functions/rcompare.js
var require_rcompare = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var rcompare = (a, b, loose) => compare(b, a, loose);
	module.exports = rcompare;
}));
//#endregion
//#region node_modules/semver/functions/compare-loose.js
var require_compare_loose = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var compareLoose = (a, b) => compare(a, b, true);
	module.exports = compareLoose;
}));
//#endregion
//#region node_modules/semver/functions/compare-build.js
var require_compare_build = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var compareBuild = (a, b, loose) => {
		const versionA = new SemVer(a, loose);
		const versionB = new SemVer(b, loose);
		return versionA.compare(versionB) || versionA.compareBuild(versionB);
	};
	module.exports = compareBuild;
}));
//#endregion
//#region node_modules/semver/functions/sort.js
var require_sort = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compareBuild = require_compare_build();
	var sort = (list, loose) => list.sort((a, b) => compareBuild(a, b, loose));
	module.exports = sort;
}));
//#endregion
//#region node_modules/semver/functions/rsort.js
var require_rsort = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compareBuild = require_compare_build();
	var rsort = (list, loose) => list.sort((a, b) => compareBuild(b, a, loose));
	module.exports = rsort;
}));
//#endregion
//#region node_modules/semver/functions/gt.js
var require_gt = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var gt = (a, b, loose) => compare(a, b, loose) > 0;
	module.exports = gt;
}));
//#endregion
//#region node_modules/semver/functions/lt.js
var require_lt = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var lt = (a, b, loose) => compare(a, b, loose) < 0;
	module.exports = lt;
}));
//#endregion
//#region node_modules/semver/functions/eq.js
var require_eq = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var eq = (a, b, loose) => compare(a, b, loose) === 0;
	module.exports = eq;
}));
//#endregion
//#region node_modules/semver/functions/neq.js
var require_neq = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var neq = (a, b, loose) => compare(a, b, loose) !== 0;
	module.exports = neq;
}));
//#endregion
//#region node_modules/semver/functions/gte.js
var require_gte = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var gte = (a, b, loose) => compare(a, b, loose) >= 0;
	module.exports = gte;
}));
//#endregion
//#region node_modules/semver/functions/lte.js
var require_lte = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var compare = require_compare();
	var lte = (a, b, loose) => compare(a, b, loose) <= 0;
	module.exports = lte;
}));
//#endregion
//#region node_modules/semver/functions/cmp.js
var require_cmp = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var eq = require_eq();
	var neq = require_neq();
	var gt = require_gt();
	var gte = require_gte();
	var lt = require_lt();
	var lte = require_lte();
	var cmp = (a, op, b, loose) => {
		switch (op) {
			case "===":
				if (typeof a === "object") a = a.version;
				if (typeof b === "object") b = b.version;
				return a === b;
			case "!==":
				if (typeof a === "object") a = a.version;
				if (typeof b === "object") b = b.version;
				return a !== b;
			case "":
			case "=":
			case "==": return eq(a, b, loose);
			case "!=": return neq(a, b, loose);
			case ">": return gt(a, b, loose);
			case ">=": return gte(a, b, loose);
			case "<": return lt(a, b, loose);
			case "<=": return lte(a, b, loose);
			default: throw new TypeError(`Invalid operator: ${op}`);
		}
	};
	module.exports = cmp;
}));
//#endregion
//#region node_modules/semver/functions/coerce.js
var require_coerce = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var parse = require_parse();
	var { safeRe: re, t } = require_re();
	var coerce = (version, options) => {
		if (version instanceof SemVer) return version;
		if (typeof version === "number") version = String(version);
		if (typeof version !== "string") return null;
		options = options || {};
		let match = null;
		if (!options.rtl) match = version.match(options.includePrerelease ? re[t.COERCEFULL] : re[t.COERCE]);
		else {
			const coerceRtlRegex = options.includePrerelease ? re[t.COERCERTLFULL] : re[t.COERCERTL];
			let next;
			while ((next = coerceRtlRegex.exec(version)) && (!match || match.index + match[0].length !== version.length)) {
				if (!match || next.index + next[0].length !== match.index + match[0].length) match = next;
				coerceRtlRegex.lastIndex = next.index + next[1].length + next[2].length;
			}
			coerceRtlRegex.lastIndex = -1;
		}
		if (match === null) return null;
		const major = match[2];
		return parse(`${major}.${match[3] || "0"}.${match[4] || "0"}${options.includePrerelease && match[5] ? `-${match[5]}` : ""}${options.includePrerelease && match[6] ? `+${match[6]}` : ""}`, options);
	};
	module.exports = coerce;
}));
//#endregion
//#region node_modules/semver/functions/truncate.js
var require_truncate = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var parse = require_parse();
	var constants = require_constants();
	var SemVer = require_semver$1();
	var truncate = (version, truncation, options) => {
		if (!constants.RELEASE_TYPES.includes(truncation)) return null;
		const clonedVersion = cloneInputVersion(version, options);
		return clonedVersion && doTruncation(clonedVersion, truncation);
	};
	var cloneInputVersion = (version, options) => {
		return parse(version instanceof SemVer ? version.version : version, options);
	};
	var doTruncation = (version, truncation) => {
		if (isPrerelease(truncation)) return version.version;
		version.prerelease = [];
		switch (truncation) {
			case "major":
				version.minor = 0;
				version.patch = 0;
				break;
			case "minor": version.patch = 0;
		}
		return version.format();
	};
	var isPrerelease = (type) => {
		return type.startsWith("pre");
	};
	module.exports = truncate;
}));
//#endregion
//#region node_modules/semver/internal/lrucache.js
var require_lrucache = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var LRUCache = class {
		constructor() {
			this.max = 1e3;
			this.map = /* @__PURE__ */ new Map();
		}
		get(key) {
			const value = this.map.get(key);
			if (value === void 0) return;
			else {
				this.map.delete(key);
				this.map.set(key, value);
				return value;
			}
		}
		delete(key) {
			return this.map.delete(key);
		}
		set(key, value) {
			if (!this.delete(key) && value !== void 0) {
				if (this.map.size >= this.max) {
					const firstKey = this.map.keys().next().value;
					this.delete(firstKey);
				}
				this.map.set(key, value);
			}
			return this;
		}
	};
	module.exports = LRUCache;
}));
//#endregion
//#region node_modules/semver/classes/range.js
var require_range = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SPACE_CHARACTERS = /\s+/g;
	module.exports = class Range {
		constructor(range, options) {
			options = parseOptions(options);
			if (range instanceof Range) {
				if (range.loose === !!options.loose && range.includePrerelease === !!options.includePrerelease) return range;
				else return new Range(range.raw, options);
			}
			if (range instanceof Comparator) {
				this.raw = range.value;
				this.set = [[range]];
				this.formatted = void 0;
				return this;
			}
			this.options = options;
			this.loose = !!options.loose;
			this.includePrerelease = !!options.includePrerelease;
			this.raw = range.trim().replace(SPACE_CHARACTERS, " ");
			this.set = this.raw.split("||").map((r) => this.parseRange(r.trim())).filter((c) => c.length);
			if (!this.set.length) throw new TypeError(`Invalid SemVer Range: ${this.raw}`);
			if (this.set.length > 1) {
				const first = this.set[0];
				this.set = this.set.filter((c) => !isNullSet(c[0]));
				if (this.set.length === 0) this.set = [first];
				else if (this.set.length > 1) {
					for (const c of this.set) if (c.length === 1 && isAny(c[0])) {
						this.set = [c];
						break;
					}
				}
			}
			this.formatted = void 0;
		}
		get range() {
			if (this.formatted === void 0) {
				this.formatted = "";
				for (let i = 0; i < this.set.length; i++) {
					if (i > 0) this.formatted += "||";
					const comps = this.set[i];
					for (let k = 0; k < comps.length; k++) {
						if (k > 0) this.formatted += " ";
						this.formatted += comps[k].toString().trim();
					}
				}
			}
			return this.formatted;
		}
		format() {
			return this.range;
		}
		toString() {
			return this.range;
		}
		parseRange(range) {
			range = range.replace(BUILDSTRIPRE, "");
			const memoKey = ((this.options.includePrerelease && FLAG_INCLUDE_PRERELEASE) | (this.options.loose && FLAG_LOOSE)) + ":" + range;
			const cached = cache.get(memoKey);
			if (cached) return cached;
			const loose = this.options.loose;
			const hr = loose ? re[t.HYPHENRANGELOOSE] : re[t.HYPHENRANGE];
			range = range.replace(hr, hyphenReplace(this.options.includePrerelease));
			debug("hyphen replace", range);
			range = range.replace(re[t.COMPARATORTRIM], comparatorTrimReplace);
			debug("comparator trim", range);
			range = range.replace(re[t.TILDETRIM], tildeTrimReplace);
			debug("tilde trim", range);
			range = range.replace(re[t.CARETTRIM], caretTrimReplace);
			debug("caret trim", range);
			let rangeList = range.split(" ").map((comp) => parseComparator(comp, this.options)).join(" ").split(/\s+/).map((comp) => replaceGTE0(comp, this.options));
			if (loose) rangeList = rangeList.filter((comp) => {
				debug("loose invalid filter", comp, this.options);
				return !!comp.match(re[t.COMPARATORLOOSE]);
			});
			debug("range list", rangeList);
			const rangeMap = /* @__PURE__ */ new Map();
			const comparators = rangeList.map((comp) => new Comparator(comp, this.options));
			for (const comp of comparators) {
				if (isNullSet(comp)) return [comp];
				rangeMap.set(comp.value, comp);
			}
			if (rangeMap.size > 1 && rangeMap.has("")) rangeMap.delete("");
			const result = [...rangeMap.values()];
			cache.set(memoKey, result);
			return result;
		}
		intersects(range, options) {
			if (!(range instanceof Range)) throw new TypeError("a Range is required");
			return this.set.some((thisComparators) => {
				return isSatisfiable(thisComparators, options) && range.set.some((rangeComparators) => {
					return isSatisfiable(rangeComparators, options) && thisComparators.every((thisComparator) => {
						return rangeComparators.every((rangeComparator) => {
							return thisComparator.intersects(rangeComparator, options);
						});
					});
				});
			});
		}
		test(version) {
			if (!version) return false;
			if (typeof version === "string") try {
				version = new SemVer(version, this.options);
			} catch (er) {
				return false;
			}
			for (let i = 0; i < this.set.length; i++) if (testSet(this.set[i], version, this.options)) return true;
			return false;
		}
	};
	var cache = new (require_lrucache())();
	var parseOptions = require_parse_options();
	var Comparator = require_comparator();
	var debug = require_debug();
	var SemVer = require_semver$1();
	var { safeRe: re, src, t, comparatorTrimReplace, tildeTrimReplace, caretTrimReplace } = require_re();
	var { FLAG_INCLUDE_PRERELEASE, FLAG_LOOSE } = require_constants();
	var BUILDSTRIPRE = new RegExp(src[t.BUILD], "g");
	var isNullSet = (c) => c.value === "<0.0.0-0";
	var isAny = (c) => c.value === "";
	var isSatisfiable = (comparators, options) => {
		let result = true;
		const remainingComparators = comparators.slice();
		let testComparator = remainingComparators.pop();
		while (result && remainingComparators.length) {
			result = remainingComparators.every((otherComparator) => {
				return testComparator.intersects(otherComparator, options);
			});
			testComparator = remainingComparators.pop();
		}
		return result;
	};
	var parseComparator = (comp, options) => {
		comp = comp.replace(re[t.BUILD], "");
		debug("comp", comp, options);
		comp = replaceCarets(comp, options);
		debug("caret", comp);
		comp = replaceTildes(comp, options);
		debug("tildes", comp);
		comp = replaceXRanges(comp, options);
		debug("xrange", comp);
		comp = replaceStars(comp, options);
		debug("stars", comp);
		return comp;
	};
	var isX = (id) => !id || id.toLowerCase() === "x" || id === "*";
	var invalidXRangeOrder = (M, m, p) => isX(M) && !isX(m) || isX(m) && p && !isX(p);
	var replaceTildes = (comp, options) => {
		return comp.trim().split(/\s+/).map((c) => replaceTilde(c, options)).join(" ");
	};
	var replaceTilde = (comp, options) => {
		const r = options.loose ? re[t.TILDELOOSE] : re[t.TILDE];
		const z = options.includePrerelease ? "-0" : "";
		return comp.replace(r, (_, M, m, p, pr) => {
			debug("tilde", comp, _, M, m, p, pr);
			let ret;
			if (isX(M)) ret = "";
			else if (isX(m)) ret = `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
			else if (isX(p)) ret = `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0`;
			else if (pr) {
				debug("replaceTilde pr", pr);
				ret = `>=${M}.${m}.${p}-${pr} <${M}.${+m + 1}.0-0`;
			} else ret = `>=${M}.${m}.${p} <${M}.${+m + 1}.0-0`;
			debug("tilde return", ret);
			return ret;
		});
	};
	var replaceCarets = (comp, options) => {
		return comp.trim().split(/\s+/).map((c) => replaceCaret(c, options)).join(" ");
	};
	var replaceCaret = (comp, options) => {
		debug("caret", comp, options);
		const r = options.loose ? re[t.CARETLOOSE] : re[t.CARET];
		const z = options.includePrerelease ? "-0" : "";
		return comp.replace(r, (_, M, m, p, pr) => {
			debug("caret", comp, _, M, m, p, pr);
			let ret;
			if (isX(M)) ret = "";
			else if (isX(m)) ret = `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
			else if (isX(p)) {
				if (M === "0") ret = `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0`;
				else ret = `>=${M}.${m}.0${z} <${+M + 1}.0.0-0`;
			} else if (pr) {
				debug("replaceCaret pr", pr);
				if (M === "0") {
					if (m === "0") ret = `>=${M}.${m}.${p}-${pr} <${M}.${m}.${+p + 1}-0`;
					else ret = `>=${M}.${m}.${p}-${pr} <${M}.${+m + 1}.0-0`;
				} else ret = `>=${M}.${m}.${p}-${pr} <${+M + 1}.0.0-0`;
			} else {
				debug("no pr");
				if (M === "0") {
					if (m === "0") ret = `>=${M}.${m}.${p} <${M}.${m}.${+p + 1}-0`;
					else ret = `>=${M}.${m}.${p} <${M}.${+m + 1}.0-0`;
				} else ret = `>=${M}.${m}.${p} <${+M + 1}.0.0-0`;
			}
			debug("caret return", ret);
			return ret;
		});
	};
	var replaceXRanges = (comp, options) => {
		debug("replaceXRanges", comp, options);
		return comp.split(/\s+/).map((c) => replaceXRange(c, options)).join(" ");
	};
	var replaceXRange = (comp, options) => {
		comp = comp.trim();
		const r = options.loose ? re[t.XRANGELOOSE] : re[t.XRANGE];
		return comp.replace(r, (ret, gtlt, M, m, p, pr) => {
			debug("xRange", comp, ret, gtlt, M, m, p, pr);
			if (invalidXRangeOrder(M, m, p)) return comp;
			const xM = isX(M);
			const xm = xM || isX(m);
			const xp = xm || isX(p);
			const anyX = xp;
			if (gtlt === "=" && anyX) gtlt = "";
			pr = options.includePrerelease ? "-0" : "";
			if (xM) {
				if (gtlt === ">" || gtlt === "<") ret = "<0.0.0-0";
				else ret = "*";
			} else if (gtlt && anyX) {
				if (xm) m = 0;
				p = 0;
				if (gtlt === ">") {
					gtlt = ">=";
					if (xm) {
						M = +M + 1;
						m = 0;
						p = 0;
					} else {
						m = +m + 1;
						p = 0;
					}
				} else if (gtlt === "<=") {
					gtlt = "<";
					if (xm) M = +M + 1;
					else m = +m + 1;
				}
				if (gtlt === "<") pr = "-0";
				ret = `${gtlt + M}.${m}.${p}${pr}`;
			} else if (xm) ret = `>=${M}.0.0${pr} <${+M + 1}.0.0-0`;
			else if (xp) ret = `>=${M}.${m}.0${pr} <${M}.${+m + 1}.0-0`;
			debug("xRange return", ret);
			return ret;
		});
	};
	var replaceStars = (comp, options) => {
		debug("replaceStars", comp, options);
		return comp.trim().replace(re[t.STAR], "");
	};
	var replaceGTE0 = (comp, options) => {
		debug("replaceGTE0", comp, options);
		return comp.trim().replace(re[options.includePrerelease ? t.GTE0PRE : t.GTE0], "");
	};
	var hyphenReplace = (incPr) => ($0, from, fM, fm, fp, fpr, fb, to, tM, tm, tp, tpr) => {
		if (isX(fM)) from = "";
		else if (isX(fm)) from = `>=${fM}.0.0${incPr ? "-0" : ""}`;
		else if (isX(fp)) from = `>=${fM}.${fm}.0${incPr ? "-0" : ""}`;
		else if (fpr) from = `>=${from}`;
		else from = `>=${from}${incPr ? "-0" : ""}`;
		if (isX(tM)) to = "";
		else if (isX(tm)) to = `<${+tM + 1}.0.0-0`;
		else if (isX(tp)) to = `<${tM}.${+tm + 1}.0-0`;
		else if (tpr) to = `<=${tM}.${tm}.${tp}-${tpr}`;
		else if (incPr) to = `<${tM}.${tm}.${+tp + 1}-0`;
		else to = `<=${to}`;
		return `${from} ${to}`.trim();
	};
	var testSet = (set, version, options) => {
		for (let i = 0; i < set.length; i++) if (!set[i].test(version)) return false;
		if (version.prerelease.length && !options.includePrerelease) {
			for (let i = 0; i < set.length; i++) {
				debug(set[i].semver);
				if (set[i].semver === Comparator.ANY) continue;
				if (set[i].semver.prerelease.length > 0) {
					const allowed = set[i].semver;
					if (allowed.major === version.major && allowed.minor === version.minor && allowed.patch === version.patch) return true;
				}
			}
			return false;
		}
		return true;
	};
}));
//#endregion
//#region node_modules/semver/classes/comparator.js
var require_comparator = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var ANY = Symbol("SemVer ANY");
	module.exports = class Comparator {
		static get ANY() {
			return ANY;
		}
		constructor(comp, options) {
			options = parseOptions(options);
			if (comp instanceof Comparator) {
				if (comp.loose === !!options.loose) return comp;
				else comp = comp.value;
			}
			comp = comp.trim().split(/\s+/).join(" ");
			debug("comparator", comp, options);
			this.options = options;
			this.loose = !!options.loose;
			this.parse(comp);
			if (this.semver === ANY) this.value = "";
			else this.value = this.operator + this.semver.version;
			debug("comp", this);
		}
		parse(comp) {
			const r = this.options.loose ? re[t.COMPARATORLOOSE] : re[t.COMPARATOR];
			const m = comp.match(r);
			if (!m) throw new TypeError(`Invalid comparator: ${comp}`);
			this.operator = m[1] !== void 0 ? m[1] : "";
			if (this.operator === "=") this.operator = "";
			if (!m[2]) this.semver = ANY;
			else this.semver = new SemVer(m[2], this.options.loose);
		}
		toString() {
			return this.value;
		}
		test(version) {
			debug("Comparator.test", version, this.options.loose);
			if (this.semver === ANY || version === ANY) return true;
			if (typeof version === "string") try {
				version = new SemVer(version, this.options);
			} catch (er) {
				return false;
			}
			return cmp(version, this.operator, this.semver, this.options);
		}
		intersects(comp, options) {
			if (!(comp instanceof Comparator)) throw new TypeError("a Comparator is required");
			if (this.operator === "") {
				if (this.value === "") return true;
				return new Range(comp.value, options).test(this.value);
			} else if (comp.operator === "") {
				if (comp.value === "") return true;
				return new Range(this.value, options).test(comp.semver);
			}
			options = parseOptions(options);
			if (options.includePrerelease && (this.value === "<0.0.0-0" || comp.value === "<0.0.0-0")) return false;
			if (!options.includePrerelease && (this.value.startsWith("<0.0.0") || comp.value.startsWith("<0.0.0"))) return false;
			if (this.operator.startsWith(">") && comp.operator.startsWith(">")) return true;
			if (this.operator.startsWith("<") && comp.operator.startsWith("<")) return true;
			if (this.semver.version === comp.semver.version && this.operator.includes("=") && comp.operator.includes("=")) return true;
			if (cmp(this.semver, "<", comp.semver, options) && this.operator.startsWith(">") && comp.operator.startsWith("<")) return true;
			if (cmp(this.semver, ">", comp.semver, options) && this.operator.startsWith("<") && comp.operator.startsWith(">")) return true;
			return false;
		}
	};
	var parseOptions = require_parse_options();
	var { safeRe: re, t } = require_re();
	var cmp = require_cmp();
	var debug = require_debug();
	var SemVer = require_semver$1();
	var Range = require_range();
}));
//#endregion
//#region node_modules/semver/functions/satisfies.js
var require_satisfies = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Range = require_range();
	var satisfies = (version, range, options) => {
		try {
			range = new Range(range, options);
		} catch (er) {
			return false;
		}
		return range.test(version);
	};
	module.exports = satisfies;
}));
//#endregion
//#region node_modules/semver/ranges/to-comparators.js
var require_to_comparators = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Range = require_range();
	var toComparators = (range, options) => new Range(range, options).set.map((comp) => comp.map((c) => c.value).join(" ").trim().split(" "));
	module.exports = toComparators;
}));
//#endregion
//#region node_modules/semver/ranges/max-satisfying.js
var require_max_satisfying = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var Range = require_range();
	var maxSatisfying = (versions, range, options) => {
		let max = null;
		let maxSV = null;
		let rangeObj = null;
		try {
			rangeObj = new Range(range, options);
		} catch (er) {
			return null;
		}
		versions.forEach((v) => {
			if (rangeObj.test(v)) {
				if (!max || maxSV.compare(v) === -1) {
					max = v;
					maxSV = new SemVer(max, options);
				}
			}
		});
		return max;
	};
	module.exports = maxSatisfying;
}));
//#endregion
//#region node_modules/semver/ranges/min-satisfying.js
var require_min_satisfying = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var Range = require_range();
	var minSatisfying = (versions, range, options) => {
		let min = null;
		let minSV = null;
		let rangeObj = null;
		try {
			rangeObj = new Range(range, options);
		} catch (er) {
			return null;
		}
		versions.forEach((v) => {
			if (rangeObj.test(v)) {
				if (!min || minSV.compare(v) === 1) {
					min = v;
					minSV = new SemVer(min, options);
				}
			}
		});
		return min;
	};
	module.exports = minSatisfying;
}));
//#endregion
//#region node_modules/semver/ranges/min-version.js
var require_min_version = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var Range = require_range();
	var gt = require_gt();
	var minVersion = (range, loose) => {
		range = new Range(range, loose);
		let minver = new SemVer("0.0.0");
		if (range.test(minver)) return minver;
		minver = new SemVer("0.0.0-0");
		if (range.test(minver)) return minver;
		minver = null;
		for (let i = 0; i < range.set.length; ++i) {
			const comparators = range.set[i];
			let setMin = null;
			comparators.forEach((comparator) => {
				const compver = new SemVer(comparator.semver.version);
				switch (comparator.operator) {
					case ">":
						if (compver.prerelease.length === 0) compver.patch++;
						else compver.prerelease.push(0);
						compver.raw = compver.format();
					case "":
					case ">=":
						if (!setMin || gt(compver, setMin)) setMin = compver;
						break;
					case "<":
					case "<=": break;
					/* istanbul ignore next */
					default: throw new Error(`Unexpected operation: ${comparator.operator}`);
				}
			});
			if (setMin && (!minver || gt(minver, setMin))) minver = setMin;
		}
		if (minver && range.test(minver)) return minver;
		return null;
	};
	module.exports = minVersion;
}));
//#endregion
//#region node_modules/semver/ranges/valid.js
var require_valid = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Range = require_range();
	var validRange = (range, options) => {
		try {
			return new Range(range, options).range || "*";
		} catch (er) {
			return null;
		}
	};
	module.exports = validRange;
}));
//#endregion
//#region node_modules/semver/ranges/outside.js
var require_outside = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var SemVer = require_semver$1();
	var Comparator = require_comparator();
	var { ANY } = Comparator;
	var Range = require_range();
	var satisfies = require_satisfies();
	var gt = require_gt();
	var lt = require_lt();
	var lte = require_lte();
	var gte = require_gte();
	var outside = (version, range, hilo, options) => {
		version = new SemVer(version, options);
		range = new Range(range, options);
		let gtfn, ltefn, ltfn, comp, ecomp;
		switch (hilo) {
			case ">":
				gtfn = gt;
				ltefn = lte;
				ltfn = lt;
				comp = ">";
				ecomp = ">=";
				break;
			case "<":
				gtfn = lt;
				ltefn = gte;
				ltfn = gt;
				comp = "<";
				ecomp = "<=";
				break;
			default: throw new TypeError("Must provide a hilo val of \"<\" or \">\"");
		}
		if (satisfies(version, range, options)) return false;
		for (let i = 0; i < range.set.length; ++i) {
			const comparators = range.set[i];
			let high = null;
			let low = null;
			comparators.forEach((comparator) => {
				if (comparator.semver === ANY) comparator = new Comparator(">=0.0.0");
				high = high || comparator;
				low = low || comparator;
				if (gtfn(comparator.semver, high.semver, options)) high = comparator;
				else if (ltfn(comparator.semver, low.semver, options)) low = comparator;
			});
			if (high.operator === comp || high.operator === ecomp) return false;
			if ((!low.operator || low.operator === comp) && ltefn(version, low.semver)) return false;
			else if (low.operator === ecomp && ltfn(version, low.semver)) return false;
		}
		return true;
	};
	module.exports = outside;
}));
//#endregion
//#region node_modules/semver/ranges/gtr.js
var require_gtr = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var outside = require_outside();
	var gtr = (version, range, options) => outside(version, range, ">", options);
	module.exports = gtr;
}));
//#endregion
//#region node_modules/semver/ranges/ltr.js
var require_ltr = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var outside = require_outside();
	var ltr = (version, range, options) => outside(version, range, "<", options);
	module.exports = ltr;
}));
//#endregion
//#region node_modules/semver/ranges/intersects.js
var require_intersects = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Range = require_range();
	var intersects = (r1, r2, options) => {
		r1 = new Range(r1, options);
		r2 = new Range(r2, options);
		return r1.intersects(r2, options);
	};
	module.exports = intersects;
}));
//#endregion
//#region node_modules/semver/ranges/simplify.js
var require_simplify = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var satisfies = require_satisfies();
	var compare = require_compare();
	module.exports = (versions, range, options) => {
		const set = [];
		let first = null;
		let prev = null;
		const v = versions.sort((a, b) => compare(a, b, options));
		for (const version of v) if (satisfies(version, range, options)) {
			prev = version;
			if (!first) first = version;
		} else {
			if (prev) set.push([first, prev]);
			prev = null;
			first = null;
		}
		if (first) set.push([first, null]);
		const ranges = [];
		for (const [min, max] of set) if (min === max) ranges.push(min);
		else if (!max && min === v[0]) ranges.push("*");
		else if (!max) ranges.push(`>=${min}`);
		else if (min === v[0]) ranges.push(`<=${max}`);
		else ranges.push(`${min} - ${max}`);
		const simplified = ranges.join(" || ");
		const original = typeof range.raw === "string" ? range.raw : String(range);
		return simplified.length < original.length ? simplified : range;
	};
}));
//#endregion
//#region node_modules/semver/ranges/subset.js
var require_subset = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var Range = require_range();
	var Comparator = require_comparator();
	var { ANY } = Comparator;
	var satisfies = require_satisfies();
	var compare = require_compare();
	var subset = (sub, dom, options = {}) => {
		if (sub === dom) return true;
		sub = new Range(sub, options);
		dom = new Range(dom, options);
		let sawNonNull = false;
		OUTER: for (const simpleSub of sub.set) {
			for (const simpleDom of dom.set) {
				const isSub = simpleSubset(simpleSub, simpleDom, options);
				sawNonNull = sawNonNull || isSub !== null;
				if (isSub) continue OUTER;
			}
			if (sawNonNull) return false;
		}
		return true;
	};
	var minimumVersionWithPreRelease = [new Comparator(">=0.0.0-0")];
	var minimumVersion = [new Comparator(">=0.0.0")];
	var simpleSubset = (sub, dom, options) => {
		if (sub === dom) return true;
		if (sub.length === 1 && sub[0].semver === ANY) {
			if (dom.length === 1 && dom[0].semver === ANY) return true;
			else if (options.includePrerelease) sub = minimumVersionWithPreRelease;
			else sub = minimumVersion;
		}
		if (dom.length === 1 && dom[0].semver === ANY) {
			if (options.includePrerelease) return true;
			else dom = minimumVersion;
		}
		const eqSet = /* @__PURE__ */ new Set();
		let gt, lt;
		for (const c of sub) if (c.operator === ">" || c.operator === ">=") gt = higherGT(gt, c, options);
		else if (c.operator === "<" || c.operator === "<=") lt = lowerLT(lt, c, options);
		else eqSet.add(c.semver);
		if (eqSet.size > 1) return null;
		let gtltComp;
		if (gt && lt) {
			gtltComp = compare(gt.semver, lt.semver, options);
			if (gtltComp > 0) return null;
			else if (gtltComp === 0 && (gt.operator !== ">=" || lt.operator !== "<=")) return null;
		}
		for (const eq of eqSet) {
			if (gt && !satisfies(eq, String(gt), options)) return null;
			if (lt && !satisfies(eq, String(lt), options)) return null;
			for (const c of dom) if (!satisfies(eq, String(c), options)) return false;
			return true;
		}
		let higher, lower;
		let hasDomLT, hasDomGT;
		let needDomLTPre = lt && !options.includePrerelease && lt.semver.prerelease.length ? lt.semver : false;
		let needDomGTPre = gt && !options.includePrerelease && gt.semver.prerelease.length ? gt.semver : false;
		if (needDomLTPre && needDomLTPre.prerelease.length === 1 && lt.operator === "<" && needDomLTPre.prerelease[0] === 0) needDomLTPre = false;
		for (const c of dom) {
			hasDomGT = hasDomGT || c.operator === ">" || c.operator === ">=";
			hasDomLT = hasDomLT || c.operator === "<" || c.operator === "<=";
			if (gt) {
				if (needDomGTPre) {
					if (c.semver.prerelease && c.semver.prerelease.length && c.semver.major === needDomGTPre.major && c.semver.minor === needDomGTPre.minor && c.semver.patch === needDomGTPre.patch) needDomGTPre = false;
				}
				if (c.operator === ">" || c.operator === ">=") {
					higher = higherGT(gt, c, options);
					if (higher === c && higher !== gt) return false;
				} else if (gt.operator === ">=" && !c.test(gt.semver)) return false;
			}
			if (lt) {
				if (needDomLTPre) {
					if (c.semver.prerelease && c.semver.prerelease.length && c.semver.major === needDomLTPre.major && c.semver.minor === needDomLTPre.minor && c.semver.patch === needDomLTPre.patch) needDomLTPre = false;
				}
				if (c.operator === "<" || c.operator === "<=") {
					lower = lowerLT(lt, c, options);
					if (lower === c && lower !== lt) return false;
				} else if (lt.operator === "<=" && !c.test(lt.semver)) return false;
			}
			if (!c.operator && (lt || gt) && gtltComp !== 0) return false;
		}
		if (gt && hasDomLT && !lt && gtltComp !== 0) return false;
		if (lt && hasDomGT && !gt && gtltComp !== 0) return false;
		if (needDomGTPre || needDomLTPre) return false;
		return true;
	};
	var higherGT = (a, b, options) => {
		if (!a) return b;
		const comp = compare(a.semver, b.semver, options);
		return comp > 0 ? a : comp < 0 ? b : b.operator === ">" && a.operator === ">=" ? b : a;
	};
	var lowerLT = (a, b, options) => {
		if (!a) return b;
		const comp = compare(a.semver, b.semver, options);
		return comp < 0 ? a : comp > 0 ? b : b.operator === "<" && a.operator === "<=" ? b : a;
	};
	module.exports = subset;
}));
//#endregion
//#region node_modules/semver/index.js
var require_semver = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var internalRe = require_re();
	var constants = require_constants();
	var SemVer = require_semver$1();
	var identifiers = require_identifiers();
	module.exports = {
		parse: require_parse(),
		valid: require_valid$1(),
		clean: require_clean(),
		inc: require_inc(),
		diff: require_diff(),
		major: require_major(),
		minor: require_minor(),
		patch: require_patch(),
		prerelease: require_prerelease(),
		compare: require_compare(),
		rcompare: require_rcompare(),
		compareLoose: require_compare_loose(),
		compareBuild: require_compare_build(),
		sort: require_sort(),
		rsort: require_rsort(),
		gt: require_gt(),
		lt: require_lt(),
		eq: require_eq(),
		neq: require_neq(),
		gte: require_gte(),
		lte: require_lte(),
		cmp: require_cmp(),
		coerce: require_coerce(),
		truncate: require_truncate(),
		Comparator: require_comparator(),
		Range: require_range(),
		satisfies: require_satisfies(),
		toComparators: require_to_comparators(),
		maxSatisfying: require_max_satisfying(),
		minSatisfying: require_min_satisfying(),
		minVersion: require_min_version(),
		validRange: require_valid(),
		outside: require_outside(),
		gtr: require_gtr(),
		ltr: require_ltr(),
		intersects: require_intersects(),
		simplifyRange: require_simplify(),
		subset: require_subset(),
		SemVer,
		re: internalRe.re,
		src: internalRe.src,
		tokens: internalRe.t,
		SEMVER_SPEC_VERSION: constants.SEMVER_SPEC_VERSION,
		RELEASE_TYPES: constants.RELEASE_TYPES,
		compareIdentifiers: identifiers.compareIdentifiers,
		rcompareIdentifiers: identifiers.rcompareIdentifiers
	};
}));
//#endregion
//#region src/plugin/host/package-location.ts
var import_semver = require_semver();
function scannedPackagePath(root, directory) {
	const parts = directory.split("/");
	if (parts.length !== 1 && !(parts.length === 2 && parts[0].startsWith("@")) || parts.some((part) => !part || part.startsWith(".") || part === "node_modules" || /[\\:\x00-\x1f]/.test(part))) throw new Error("插件路径必须是扫描根目录中的插件目录");
	const target = path.resolve(root, ...parts);
	const relative = path.relative(root, target);
	if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("插件路径超出扫描根目录");
	return target;
}
/** A symlink in @scope cannot be removed on behalf of one of its child packages. */
async function inspectPackageLocation(root, candidate) {
	const directory = path.relative(path.resolve(root), path.resolve(candidate)).split(path.sep).join("/");
	const canonical = await realpath(root);
	const target = scannedPackagePath(canonical, directory);
	const parent = path.dirname(target);
	if (parent !== canonical && (await lstat(parent)).isSymbolicLink()) return;
	if (path.relative(parent, await realpath(parent)) !== "") return;
	const entry = await lstat(target);
	if (!entry.isDirectory() && !entry.isSymbolicLink()) return;
	return {
		root: canonical,
		directory,
		kind: entry.isSymbolicLink() ? "link" : "directory"
	};
}
/** Validate again under the root lock, never deleting a link's real target. */
async function removeScannedPackage(location, expectedRoot, expectedName) {
	const target = scannedPackagePath(location.root, location.directory);
	const current = await inspectPackageLocation(location.root, target);
	const manifest = JSON.parse(await readFile(path.join(target, "package.json"), "utf8"));
	if (!current || current.kind !== location.kind || path.relative(expectedRoot, await realpath(target)) !== "" || manifest.name !== expectedName) throw new Error("插件目录已变化，请重新扫描后再删除");
	if (current.kind === "link") {
		await unlink(target);
		return;
	}
	const away = path.join(location.root, `.llbot-removed-${randomUUID()}`);
	await rename(target, away);
	await rm(away, {
		recursive: true,
		force: true
	}).catch(() => {});
}
/** Retry incomplete cleanup only for this operation's direct, hidden scratch entries under a locked root. */
async function cleanupRemovedPackages(root) {
	for (const item of await readdir(root)) if (/^\.llbot-removed-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(item)) await rm(path.join(root, item), {
		recursive: true,
		force: true
	}).catch(() => {});
}
//#endregion
//#region src/plugin/host/manifest.ts
var manifest_exports = /* @__PURE__ */ __exportAll({
	IMAGE_EXTENSIONS: () => IMAGE_EXTENSIONS,
	PLUGIN_CATEGORIES: () => PLUGIN_CATEGORIES,
	SDK_PACKAGE: () => SDK_PACKAGE,
	currentPackageName: () => currentPackageName,
	isImagePath: () => isImagePath,
	isInside: () => isInside,
	matchesPluginVersion: () => matchesPluginVersion,
	normalizeCategory: () => normalizeCategory,
	normalizeScreenshots: () => normalizeScreenshots,
	normalizeService: () => normalizeService,
	parseAuthor: () => parseAuthor,
	parsePluginDependencies: () => parsePluginDependencies,
	parseRepository: () => parseRepository,
	previousPackageName: () => previousPackageName,
	readPluginPackage: () => readPluginPackage,
	resolveMain: () => resolveMain,
	scanPluginRoots: () => scanPluginRoots,
	sdkIncompatibility: () => sdkIncompatibility,
	sdkRangeOf: () => sdkRangeOf
});
var SDK_PACKAGE = "@luckylillia-dev/plugin-sdk";
/** The SDK range a package declares, under the SDK's name or its name before the move to @luckylillia-dev. */
function sdkRangeOf(peerDependencies) {
	return withCurrentNames(peerDependencies)?.[SDK_PACKAGE];
}
/** The values of `llbot.category`, in the order the plugin page lists them. */
var PLUGIN_CATEGORIES = [
	"protocol",
	"adapter",
	"chat",
	"tool",
	"service",
	"theme",
	"other"
];
/** Extensions of the images a package may show in the WebUI: its icon, screenshots and what its details show. */
var IMAGE_EXTENSIONS = [
	".png",
	".jpg",
	".jpeg",
	".gif",
	".webp",
	".svg"
];
var isImagePath = (file) => IMAGE_EXTENSIONS.includes(path.extname(file).toLowerCase());
/** Every child directory of a root (one extra level under `@scope/`) whose package.json has an `llbot` field. */
async function scanPluginRoots(roots) {
	const result = {
		packages: [],
		errors: []
	};
	for (const root of roots) for (const dir of await childDirs(root)) {
		const candidates = path.basename(dir).startsWith("@") ? await childDirs(dir) : [dir];
		for (const candidate of candidates) try {
			const pkg = await readPluginPackage(candidate);
			if (pkg) {
				pkg.location = await inspectPackageLocation(root, candidate).catch(() => void 0);
				result.packages.push(pkg);
			}
		} catch (e) {
			result.errors.push({
				path: candidate,
				error: e.message
			});
		}
	}
	return result;
}
/** Resolves to undefined when the directory is not a plugin package. */
async function readPluginPackage(dir) {
	const file = path.join(dir, "package.json");
	if (!existsSync(file)) return;
	const pkg = JSON.parse(await readFile(file, "utf8"));
	if (!pkg.llbot || typeof pkg.llbot !== "object") return;
	if (typeof pkg.name !== "string" || !pkg.name) throw new Error("package.json has no name");
	const root = await realpath(dir);
	const main = path.resolve(root, resolveMain(pkg, root));
	if (!existsSync(main)) throw new Error(`entry ${path.relative(root, main)} does not exist`);
	const warnings = [];
	if (pkg.type !== "module" && path.extname(main) === ".js") warnings.push("package.json lacks \"type\": \"module\", so .js files load as CommonJS");
	let webui;
	if (pkg.llbot.webui !== void 0) {
		const file = typeof pkg.llbot.webui === "string" ? path.resolve(root, pkg.llbot.webui) : void 0;
		if (!file || !isInside(root, file)) warnings.push("llbot.webui should be a path inside the package");
		else if (!existsSync(file)) warnings.push(`llbot.webui ${pkg.llbot.webui} does not exist`);
		else webui = file;
	}
	const { icon, details } = pkg.llbot;
	const name = currentPackageName(pkg.name);
	return {
		name,
		...name === pkg.name ? {} : { previousName: pkg.name },
		version: typeof pkg.version === "string" ? pkg.version : "0.0.0",
		root,
		main,
		manifest: {
			...pkg.llbot,
			dependencies: parsePluginDependencies(pkg.llbot.dependencies),
			service: normalizeService(pkg.llbot.service, warnings),
			category: normalizeCategory(pkg.llbot.category, warnings)
		},
		description: typeof pkg.description === "string" ? pkg.description : void 0,
		author: parseAuthor(pkg.author),
		repository: parseRepository(pkg.repository),
		sdkRange: sdkRangeOf(pkg.peerDependencies),
		webui,
		iconFile: typeof icon === "string" && isImagePath(icon) ? packageFile(root, icon, "llbot.icon", warnings) : void 0,
		detailsFile: details === void 0 ? void 0 : packageFile(root, details, "llbot.details", warnings, [".md", ".markdown"]),
		screenshots: normalizeScreenshots(root, pkg.llbot.screenshots, warnings),
		warnings
	};
}
/** package.json `author`: `Name <email> (url)`, or `{ name, email, url }` */
function parseAuthor(value) {
	let parts = {};
	if (typeof value === "string") {
		const match = /^([^<(]*?)\s*(?:<([^>]*)>)?\s*(?:\((.*)\))?\s*$/.exec(value.trim());
		if (match) parts = {
			name: match[1],
			email: match[2],
			url: match[3]
		};
	} else if (value && typeof value === "object") parts = value;
	const text = (field) => typeof field === "string" && field.trim() ? field.trim() : void 0;
	const name = text(parts.name);
	if (!name) return;
	const author = { name };
	const email = text(parts.email);
	if (email) author.email = email;
	const url = text(parts.url);
	if (url && /^https?:\/\//i.test(url)) author.url = url;
	return author;
}
/** npm repository metadata is a browser link here, never a Git transport URL. */
function parseRepository(value) {
	const field = value && typeof value === "object" && !Array.isArray(value) ? value.url : value;
	if (typeof field !== "string") return;
	let source = field.trim();
	if (!source || /[\u0000-\u001f\u007f\\]/.test(source)) return;
	source = source.replace(/^git\+(?=https?:\/\/)/i, "").replace(/^(?:github:|git@github\.com:)/i, "https://github.com/").replace(/^(?:git:\/\/|(?:git\+)?ssh:\/\/git@)github\.com\//i, "https://github.com/");
	try {
		const url = new URL(source);
		if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return;
		url.pathname = url.pathname.replace(/\.git\/?$/i, "");
		return url.href;
	} catch {
		return;
	}
}
/** `llbot.screenshots`: images, or `{ src, caption }`; what is not an image in the package is dropped with a warning */
function normalizeScreenshots(root, value, warnings = []) {
	if (value === void 0) return [];
	if (!Array.isArray(value)) {
		warnings.push("llbot.screenshots should be a list of images in the package");
		return [];
	}
	return value.flatMap((item, index) => {
		const record = item && typeof item === "object" ? item : void 0;
		const file = packageFile(root, record ? record.src : item, `llbot.screenshots[${index}]`, warnings);
		if (!file) return [];
		const caption = typeof record?.caption === "string" && record.caption.trim() ? record.caption.trim() : void 0;
		return [caption ? {
			file,
			caption
		} : { file }];
	});
}
/** A file a manifest field names, from the package root with forward slashes; undefined with a warning when it is not one */
function packageFile(root, value, field, warnings, extensions = IMAGE_EXTENSIONS) {
	const file = typeof value === "string" && value ? path.resolve(root, value) : void 0;
	if (!file || !isInside(root, file)) {
		warnings.push(`${field} should be a path inside the package`);
		return;
	}
	if (!extensions.includes(path.extname(file).toLowerCase())) {
		warnings.push(`${field} should be a ${extensions.join(" / ")} file`);
		return;
	}
	if (!existsSync(file)) {
		warnings.push(`${field} ${value} does not exist`);
		return;
	}
	return path.relative(root, file).split(path.sep).join("/");
}
function isInside(dir, file) {
	const relative = path.relative(dir, file);
	return !!relative && !relative.startsWith("..") && !path.isAbsolute(relative);
}
/** An unknown category is dropped with a warning: the plugin page lists the plugin under `other`. */
function normalizeCategory(value, warnings = []) {
	if (value === void 0) return;
	if (PLUGIN_CATEGORIES.includes(value)) return value;
	warnings.push(`llbot.category should be one of ${PLUGIN_CATEGORIES.join(" / ")}, got ${JSON.stringify(value)}`);
}
/** Plugin dependencies are installation requirements: malformed declarations must never be silently dropped. */
function parsePluginDependencies(value) {
	if (value === void 0) return {};
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("llbot.dependencies should map plugin package names to semver ranges");
	const dependencies = [];
	for (const [name, range] of Object.entries(value)) {
		if (name.length > 214 || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name) || name === "node_modules" || name === "favicon.ico") throw new Error(`llbot.dependencies has an invalid plugin package name ${JSON.stringify(name)}`);
		if (typeof range !== "string" || !range.trim() || (0, import_semver.validRange)(range) === null) throw new Error(`llbot.dependencies[${JSON.stringify(name)}] should be a semver range, got ${JSON.stringify(range)}`);
		dependencies.push([name, range.trim()]);
	}
	return withCurrentNames(Object.fromEntries(dependencies));
}
/** npm semver matching, shared by runtime package gates and the market's plugin dependency planner. */
function matchesPluginVersion(version, range) {
	return (0, import_semver.satisfies)(version, range);
}
/** Fills in the missing lists; a malformed field is dropped with a warning instead of failing the package. */
function normalizeService(value, warnings = []) {
	const result = {
		required: [],
		optional: [],
		implements: []
	};
	if (value === void 0) return result;
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		warnings.push("llbot.service should be an object with required / optional / implements lists");
		return result;
	}
	for (const key of [
		"required",
		"optional",
		"implements"
	]) {
		const list = value[key];
		if (list === void 0) continue;
		if (!Array.isArray(list) || list.some((item) => typeof item !== "string")) {
			warnings.push(`llbot.service.${key} should be a list of service names`);
			continue;
		}
		result[key] = [...new Set(list)];
	}
	const labels = value.labels;
	if (labels !== void 0) {
		if (!labels || typeof labels !== "object" || Array.isArray(labels) || Object.values(labels).some((label) => typeof label !== "string")) warnings.push("llbot.service.labels should map service names to what they stand for");
		else result.labels = labels;
	}
	return result;
}
/** Run from its TypeScript sources (tsx, vitest), not the release build */
var FROM_SOURCE = import.meta.url.endsWith(".ts");
/**
* The entry: `exports` (`import`, `default`, `node`), then `main`, then index.js. A host run from its sources takes
* the `development` export first, when that file is there: a plugin's own sources, so it runs unbuilt.
*/
function resolveMain(pkg, root, fromSource = FROM_SOURCE) {
	const source = fromSource ? developmentExport(pkg.exports) : void 0;
	if (source && (!root || existsSync(path.resolve(root, source)))) return source;
	return pickExport(pkg.exports) ?? (typeof pkg.main === "string" ? pkg.main : "index.js");
}
function developmentExport(exports) {
	if (!exports || typeof exports !== "object") return;
	const record = exports;
	const target = "." in record ? record["."] : record;
	const source = target && typeof target === "object" ? target.development : void 0;
	return typeof source === "string" ? source : void 0;
}
function pickExport(exports) {
	if (typeof exports === "string") return exports;
	if (!exports || typeof exports !== "object") return;
	const record = exports;
	const target = "." in record ? record["."] : record;
	if (typeof target === "string") return target;
	if (!target || typeof target !== "object") return;
	const conditions = target;
	return pickExport(conditions.import ?? conditions.default ?? conditions.node);
}
/** A plugin that declares no SDK range does not import the SDK, so any host version will do. */
function sdkIncompatibility(range, sdkVersion) {
	if (!range) return;
	if (!sdkVersion) return `requires ${SDK_PACKAGE} ${range}, but the host ships none`;
	try {
		if (satisfies(sdkVersion, range)) return;
	} catch {
		return `invalid ${SDK_PACKAGE} range ${JSON.stringify(range)}`;
	}
	return `requires ${SDK_PACKAGE} ${range}, host provides ${sdkVersion}`;
}
async function childDirs(dir) {
	if (!existsSync(dir)) return [];
	const dirs = [];
	for (const dirent of await readdir(dir, { withFileTypes: true })) {
		if (dirent.name.startsWith(".") || dirent.name === "node_modules") continue;
		const full = path.join(dir, dirent.name);
		if (dirent.isDirectory() || dirent.isSymbolicLink() && (await stat$1(full).catch(() => void 0))?.isDirectory()) dirs.push(full);
	}
	return dirs;
}
//#endregion
//#region src/plugin/internal/tool/market/tar.ts
var BLOCK = 512;
/**
* The files and directories of an uncompressed tarball (ustar, with pax and GNU long names). Links and devices are
* dropped: a package has no business pointing outside itself.
*/
function* readTar(tar) {
	let offset = 0;
	let longName;
	let paxSize;
	while (offset + BLOCK <= tar.length) {
		const header = tar.subarray(offset, offset + BLOCK);
		if (header.every((byte) => byte === 0)) return;
		if (checksum(header) !== octal(header, 148, 8)) throw new Error(`corrupt tarball: bad header at ${offset}`);
		const type = header[156] === 0 ? "0" : String.fromCharCode(header[156]);
		const size = paxSize ?? numeric(header, 124, 12);
		if (!Number.isSafeInteger(size) || size < 0) throw new Error("corrupt tarball: invalid entry size");
		const start = offset + BLOCK;
		if (start + Math.ceil(size / BLOCK) * BLOCK > tar.length) throw new Error("corrupt tarball: truncated entry");
		const data = tar.subarray(start, start + size);
		offset = start + Math.ceil(size / BLOCK) * BLOCK;
		if (type === "x") {
			const pax = parsePax(data);
			longName = pax.path ?? longName;
			paxSize = pax.size === void 0 ? void 0 : Number(pax.size);
			continue;
		}
		if (type === "L") {
			longName = text$1(data, 0, data.length);
			continue;
		}
		paxSize = void 0;
		if (type === "g" || type === "K") continue;
		const name = longName ?? joinName(header);
		longName = void 0;
		if (type === "0" || type === "7") yield {
			path: name,
			type: "file",
			data
		};
		else if (type === "5") yield {
			path: name,
			type: "directory",
			data
		};
	}
}
/** Incremental tar reader for local archives, including the end markers and trailing gzip integrity check. */
async function* readTarStream(stream) {
	const reader = new TarReader(stream);
	let longName;
	let paxSize;
	try {
		while (true) {
			const header = await reader.bytes(BLOCK);
			if (header.every((byte) => byte === 0)) {
				let padding = BLOCK;
				for await (const chunk of reader.rest()) {
					if (!chunk.every((byte) => byte === 0)) throw new Error("corrupt tarball: data after end marker");
					padding += chunk.length;
				}
				if (padding < 2 * BLOCK || padding % BLOCK) throw new Error("corrupt tarball: incomplete end markers");
				return;
			}
			if (checksum(header) !== octal(header, 148, 8)) throw new Error("corrupt tarball: bad header");
			const type = header[156] === 0 ? "0" : String.fromCharCode(header[156]);
			const metadata = [
				"x",
				"g",
				"L",
				"K"
			].includes(type);
			const size = (!metadata ? paxSize : void 0) ?? numeric(header, 124, 12);
			if (!Number.isSafeInteger(size) || size < 0) throw new Error("corrupt tarball: invalid entry size");
			const start = reader.offset;
			if (type === "x") {
				const pax = await readPaxStream(reader.take(size), size);
				longName = pax.path ?? longName;
				paxSize = pax.size === void 0 ? void 0 : Number(pax.size);
			} else if (type === "L") {
				const data = await reader.bytes(size);
				longName = text$1(data, 0, data.length);
			} else if (!metadata) {
				const name = longName ?? joinName(header);
				longName = void 0;
				paxSize = void 0;
				if (type === "0" || type === "7") yield {
					path: name,
					type: "file",
					data: reader.take(size)
				};
				else if (type === "5") yield {
					path: name,
					type: "directory",
					data: reader.take(size)
				};
			}
			await reader.skip(size - (reader.offset - start));
			await reader.skip((BLOCK - size % BLOCK) % BLOCK);
		}
	} finally {
		await reader.close();
	}
}
/** A single input chunk is retained; only headers and required path metadata are assembled. */
var TarReader = class {
	offset = 0;
	chunk = Buffer.alloc(0);
	iterator;
	constructor(stream) {
		this.iterator = stream[Symbol.asyncIterator]();
	}
	async more() {
		while (!this.chunk.length) {
			const next = await this.iterator.next();
			if (next.done) return false;
			this.chunk = next.value;
		}
		return true;
	}
	async *take(size) {
		while (size > 0) {
			if (!await this.more()) throw new Error("corrupt tarball: truncated entry or end markers");
			const length = Math.min(size, this.chunk.length);
			const data = this.chunk.subarray(0, length);
			this.chunk = this.chunk.subarray(length);
			this.offset += length;
			size -= length;
			yield data;
		}
	}
	async bytes(size) {
		const chunks = [];
		for await (const chunk of this.take(size)) chunks.push(chunk);
		return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, size);
	}
	async skip(size) {
		for await (const _ of this.take(size));
	}
	async *rest() {
		while (await this.more()) {
			const data = this.chunk;
			this.chunk = Buffer.alloc(0);
			this.offset += data.length;
			yield data;
		}
	}
	async close() {
		await this.iterator.return?.();
	}
};
/** Unknown pax values (such as extended attributes) are skipped without retaining them in memory. */
async function readPaxStream(data, size) {
	const reader = new TarReader(data);
	const values = {};
	while (reader.offset < size) {
		const start = reader.offset;
		let length = 0;
		while (true) {
			const byte = (await reader.bytes(1))[0];
			if (byte === 32) break;
			if (byte < 48 || byte > 57) throw new Error("corrupt tarball: invalid pax length");
			length = length * 10 + byte - 48;
			if (!Number.isSafeInteger(length) || length > size - start) throw new Error("corrupt tarball: invalid pax length");
		}
		const contentSize = length - (reader.offset - start) - 1;
		if (contentSize < 0 || start + length > size) throw new Error("corrupt tarball: invalid pax record");
		const prefix = await reader.bytes(Math.min(5, contentSize));
		const key = prefix.toString("ascii");
		if (key === "path=" || key === "size=") values[key === "path=" ? "path" : "size"] = (await reader.bytes(contentSize - prefix.length)).toString("utf8");
		else await reader.skip(contentSize - prefix.length);
		if ((await reader.bytes(1))[0] !== 10) throw new Error("corrupt tarball: invalid pax record");
	}
	return values;
}
/** Writes a package tarball's entries under `dest`, without the directory they are packed in (`package/`). */
async function extractPackage(tar, dest) {
	function* entries() {
		for (const entry of readTar(tar)) {
			const relative = entry.path.split("/").slice(1).join("/");
			if (relative) yield {
				...entry,
				path: relative
			};
		}
	}
	await extractEntries(entries(), dest);
}
/** Writes regular files and directories whose paths are already relative to the package root. */
async function extractEntries(entries, dest) {
	await mkdir(dest, { recursive: true });
	for (const entry of entries) {
		const target = path.resolve(dest, entry.path);
		if (!isInside(dest, target)) throw new Error(`unsafe path in tarball: ${entry.path}`);
		if (entry.type === "directory") await mkdir(target, { recursive: true });
		else {
			await mkdir(path.dirname(target), { recursive: true });
			await writeFile(target, entry.data);
		}
	}
}
function joinName(header) {
	const name = text$1(header, 0, 100);
	const prefix = header.toString("latin1", 257, 262) === "ustar" ? text$1(header, 345, 155) : "";
	return prefix ? `${prefix}/${name}` : name;
}
function text$1(buffer, start, length) {
	const end = buffer.indexOf(0, start);
	return buffer.toString("utf8", start, end < 0 || end > start + length ? start + length : end);
}
function octal(buffer, start, length) {
	const value = text$1(buffer, start, length).trim();
	return value ? parseInt(value, 8) : 0;
}
/** Octal, or base-256 for sizes past 8 GiB (first byte's top bit set) */
function numeric(buffer, start, length) {
	if (!(buffer[start] & 128)) return octal(buffer, start, length);
	let value = buffer[start] & 127;
	for (let i = start + 1; i < start + length; i++) value = value * 256 + buffer[i];
	return value;
}
function checksum(header) {
	let sum = 0;
	for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : header[i];
	return sum;
}
/** Records of `<length> <key>=<value>\n` */
function parsePax(data) {
	const records = {};
	let offset = 0;
	while (offset < data.length) {
		const space = data.indexOf(32, offset);
		if (space < 0) break;
		const length = parseInt(data.toString("latin1", offset, space), 10);
		if (!(length > 0)) break;
		const record = data.toString("utf8", space + 1, offset + length - 1);
		const equals = record.indexOf("=");
		if (equals > 0) records[record.slice(0, equals)] = record.slice(equals + 1);
		offset += length;
	}
	return records;
}
//#endregion
//#region src/plugin/internal/tool/market/images.ts
function imagePath(value) {
	return typeof value === "string" && value.length > 0 && value.length <= 2048 && value === value.trim() && !value.startsWith("/") && !/[:\\\u0000-\u001f\u007f]/.test(value) && !value.split("/").includes("..") && /\.(?:png|jpe?g|gif|webp|svg)$/i.test(value);
}
function imageWebUrl(value) {
	if (typeof value !== "string" || value.length > 2048 || !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) return false;
	try {
		const url = new URL(value);
		return ["https:", "http:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
	} catch {
		return false;
	}
}
function isImageSource(value) {
	return imagePath(value) || imageWebUrl(value);
}
function isScreenshot(value) {
	if (isImageSource(value)) return true;
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const item = value;
	if (!Object.keys(item).every((key) => ["src", "caption"].includes(key)) || !isImageSource(item.src)) return false;
	return !Object.hasOwn(item, "caption") || typeof item.caption === "string" && item.caption.length > 0 && item.caption.length <= 200 && item.caption === item.caption.trim() && !/[\u0000-\u001f\u007f]/.test(item.caption);
}
//#endregion
//#region src/plugin/internal/tool/market/catalog.ts
var MARKET_PACKAGE = "@luckylillia-dev/market";
var gunzipAsync$1 = promisify(gunzip);
var MAX_DOWNLOAD = 4194304;
var MAX_TAR$1 = 16777216;
var MAX_JSON = 4194304;
var MAX_ENTRIES = 1024;
var MAX_PLUGINS = 1e4;
var object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var only = (value, keys) => Object.keys(value).every((key) => keys.includes(key));
var text = (value, max) => typeof value === "string" && value.length > 0 && value.length <= max && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
function fail(message) {
	throw new RegistryError(`插件目录无效：${message}`);
}
function webUrl(value) {
	if (typeof value !== "string" || value.length > 2048 || /[\s\u0000-\u001f\u007f\\]/.test(value)) return false;
	try {
		const url = new URL(value);
		return /^https?:\/\//.test(value) && ["https:", "http:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
	} catch {
		return false;
	}
}
function repository(value) {
	return typeof value === "string" && value === value.trim() && /^https:\/\/github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]{1,100}$/.test(value) && !/(?:\/\.\.?|\.git)$/.test(value);
}
/** Read only the catalog JSON. No package code is imported or written to disk. */
function parseArchive(tar) {
	if (tar.length < 1024 || tar.length % 512 !== 0 || !tar.subarray(-1024).every((byte) => byte === 0)) fail("目录包 tar 文件不完整");
	const files = /* @__PURE__ */ new Map();
	const paths = /* @__PURE__ */ new Set();
	for (const entry of readTar(tar)) {
		if (paths.size >= MAX_ENTRIES) fail("目录包文件数超过限制");
		const path = entry.type === "directory" ? entry.path.replace(/\/$/, "") : entry.path;
		if (!path || /[\\\u0000-\u001f\u007f]/.test(path) || path.split("/").some((part) => !part || part === "." || part === "..") || path !== "package" && !path.startsWith("package/")) fail("目录包包含无效文件路径");
		if (paths.has(path)) fail(`目录包重复文件：${path}`);
		paths.add(path);
		if (path !== "package/plugins.json") continue;
		if (entry.type !== "file") fail(`${path} 必须是普通文件`);
		if (entry.data.length > MAX_JSON) fail(`${path} 超过允许的大小`);
		files.set(path, entry.data);
	}
	const json = (path) => {
		const data = files.get(path);
		if (!data) fail(`目录包缺少 ${path}`);
		try {
			return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
		} catch {
			fail(`${path} 不是有效的 UTF-8 JSON`);
		}
	};
	return parseCatalog(json("package/plugins.json"));
}
function parseCatalog(plugins) {
	if (!Array.isArray(plugins) || plugins.length > MAX_PLUGINS) fail("plugins.json 必须是大小合理的插件数组");
	const entries = /* @__PURE__ */ new Map();
	for (const plugin of plugins) {
		if (!object(plugin) || !only(plugin, [
			"name",
			"version",
			"category",
			"title",
			"description",
			"author",
			"repository",
			"icon",
			"screenshots",
			"examples",
			"github"
		])) fail("插件条目包含无效字段");
		if (Object.hasOwn(plugin, "github") && !isGitHubSource(plugin.github)) fail("插件 GitHub 来源必须包含有效的 tag、压缩包文件名和 SHA-512 integrity");
		if (!isPackageName(plugin.name)) fail("插件条目的 npm 包名无效");
		const name = plugin.name;
		if (entries.has(name)) fail(`插件重复登记：${name}`);
		if (Object.hasOwn(plugin, "category") && !PLUGIN_CATEGORIES.includes(plugin.category)) fail(`${name} 的插件分类无效`);
		if (!text(plugin.title, 200) || !text(plugin.description, 2e3)) fail(`${name} 的名称或简介无效`);
		if (!object(plugin.author) || !only(plugin.author, ["name", "url"]) || !text(plugin.author.name, 200)) fail(`${name} 的作者信息无效`);
		if (Object.hasOwn(plugin.author, "url") && !webUrl(plugin.author.url)) fail(`${name} 的作者链接必须是 HTTP(S) 地址`);
		if (!repository(plugin.repository)) fail(`${name} 的仓库链接必须是规范 GitHub 仓库地址`);
		if (Object.hasOwn(plugin, "icon") && plugin.icon !== "" && !isImageSource(plugin.icon)) fail(`${name} 的图标必须是包内图片相对路径、HTTP(S) 地址或空字符串`);
		let screenshots;
		if (Object.hasOwn(plugin, "screenshots")) {
			if (!Array.isArray(plugin.screenshots) || !plugin.screenshots.every(isScreenshot)) fail(`${name} 的截图必须是图片相对路径、HTTP(S) 地址或 { src, caption } 对象的数组`);
			screenshots = plugin.screenshots;
		}
		if (Object.hasOwn(plugin, "examples")) {
			if (!Array.isArray(plugin.examples) || !plugin.examples.every((source) => webUrl(source) && isImageSource(source))) fail(`${name} 的示例图片必须是 HTTP(S) 地址数组`);
			screenshots ??= plugin.examples;
		}
		const version = plugin.version;
		if (!isExactVersion(version)) fail(`${name} 缺少有效的精确版本号`);
		entries.set(name, Object.freeze({
			name,
			title: plugin.title,
			description: plugin.description,
			repository: plugin.repository,
			...plugin.category === void 0 ? {} : { category: plugin.category },
			author: Object.freeze({
				name: plugin.author.name,
				...plugin.author.url ? { url: plugin.author.url } : {}
			}),
			...plugin.icon ? { icon: plugin.icon } : {},
			...screenshots?.length ? { screenshots: Object.freeze(screenshots.map((item) => typeof item === "string" ? item : Object.freeze({ ...item }))) } : {},
			version,
			...plugin.github ? { github: Object.freeze({ ...plugin.github }) } : {}
		}));
	}
	return entries;
}
var Catalog = class {
	registry;
	name;
	pending;
	cache;
	constructor(registry, name = MARKET_PACKAGE) {
		this.registry = registry;
		this.name = name;
		if (!isPackageName(name)) fail("目录包名称必须是有效的 npm 包名");
	}
	/** Always refresh directory metadata; concurrent callers share one validated snapshot. */
	load() {
		return this.pending ??= this.read().finally(() => {
			this.pending = void 0;
		});
	}
	async read() {
		let name = this.name;
		let document;
		try {
			document = await this.registry.packument(name);
		} catch (e) {
			const previous = previousPackageName(name);
			if (!previous || e.status !== 404) throw e;
			name = previous;
			document = await this.registry.packument(name);
		}
		if (!object(document) || document.name !== name || !object(document["dist-tags"]) || !object(document.versions)) fail("npm 返回的目录包元数据不完整或包名不匹配");
		const latest = document["dist-tags"].latest;
		if (!isExactVersion(latest) || !Object.hasOwn(document.versions, latest)) fail("目录包没有有效的 latest 精确版本");
		const version = document.versions[latest];
		if (!object(version) || version.name !== name || version.version !== latest || !object(version.dist) || !webUrl(version.dist.tarball) || version.dist.integrity !== void 0 && typeof version.dist.integrity !== "string" || version.dist.shasum !== void 0 && typeof version.dist.shasum !== "string" || !version.dist.integrity && !version.dist.shasum) fail("目录包的版本或发布文件信息无效");
		const key = JSON.stringify([
			latest,
			version.dist.tarball,
			version.dist.integrity,
			version.dist.shasum
		]);
		if (this.cache?.key === key) return this.cache.snapshot;
		const compressed = await this.registry.tarball(version, MAX_DOWNLOAD);
		if (compressed.length > MAX_DOWNLOAD) fail("目录包下载超过允许的大小");
		let tar;
		try {
			tar = await gunzipAsync$1(compressed, { maxOutputLength: MAX_TAR$1 });
		} catch {
			fail("目录包无法解压或解压后超过允许的大小");
		}
		const snapshot = parseArchive(tar);
		this.cache = {
			key,
			snapshot
		};
		return snapshot;
	}
};
//#endregion
//#region src/plugin/internal/tool/market/settings.ts
var CNB_REGISTRY = "https://npm.cnb.cool/luckylillia/i/-/packages";
var LEGACY_MIRRORS = [
	"https://registry.npmmirror.com",
	"https://mirrors.huaweicloud.com/repository/npm",
	"https://mirrors.cloud.tencent.com/npm"
];
var DEFAULT_MIRRORS = [...LEGACY_MIRRORS, CNB_REGISTRY];
/** Some older configs saved the whole default list. Custom lists, including [], stay authoritative. */
function currentMirrors(mirrors) {
	return mirrors.length === LEGACY_MIRRORS.length && mirrors.every((url, index) => sameUrl(url, LEGACY_MIRRORS[index])) ? [...DEFAULT_MIRRORS] : mirrors;
}
var MarketSchema = Schema.object({
	registry: Schema.string().role("link").default("https://registry.npmjs.org").description("主源：查插件目录、检查更新时先问它，一般用 npm 官方源 https://registry.npmjs.org。连不上时改问镜像源，用版本最新的那个"),
	mirrors: Schema.array(Schema.string().role("link")).default(DEFAULT_MIRRORS).description("下载候选源：包含 npm 镜像及 LuckyLillia CNB 制品库。安装插件和依赖时按顺序查找所需版本，都没有再用主源；自定义列表需保留 CNB 才能安装仅在 CNB 发布的包"),
	catalog: Schema.string().default(MARKET_PACKAGE).description("提供插件列表和已审核版本的 npm 目录包，不清楚时保持默认即可"),
	githubMirrors: Schema.array(Schema.string().role("link")).default(DEFAULT_GITHUB_MIRRORS).description("GitHub 下载镜像前缀，按顺序尝试，最后直连 GitHub。支持 /github/ 等路径；留空仅直连")
});
/** Every registry to use: the main one first, then the mirrors (Registries orders them per lookup) */
var registriesOf = (settings) => [settings.registry, ...currentMirrors(settings.mirrors ?? [])];
var sameUrl = (a, b) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
var isWebUrl = (value) => {
	try {
		const url = new URL(value);
		return ["https:", "http:"].includes(url.protocol) && !!url.hostname;
	} catch {
		return false;
	}
};
var marketSettings = {
	normalize(value) {
		const registry = value.registry?.trim();
		let mirrors;
		if (Array.isArray(value.mirrors)) {
			mirrors = [];
			for (const raw of value.mirrors) {
				const mirror = typeof raw === "string" ? raw.trim() : raw;
				if (mirror === "") continue;
				if (typeof mirror === "string" && (registry && sameUrl(mirror, registry) || mirrors.some((other) => sameUrl(other, mirror)))) continue;
				mirrors.push(mirror);
			}
			if (mirrors.every((mirror) => typeof mirror === "string")) mirrors = currentMirrors(mirrors);
		}
		const githubMirrors = Array.isArray(value.githubMirrors) ? [...new Set(value.githubMirrors.map((raw) => typeof raw === "string" ? raw.trim().replace(/\/+$/, "") + "/" : raw).filter((raw) => raw !== "/"))] : void 0;
		return {
			registry,
			mirrors,
			catalog: value.catalog?.trim(),
			...githubMirrors === void 0 ? {} : { githubMirrors }
		};
	},
	check(value) {
		const issues = [];
		if (!isWebUrl(value.registry)) issues.push({
			path: ["registry"],
			message: "要填 http:// 或 https:// 开头的有效地址"
		});
		for (const [index, mirror] of (value.mirrors ?? []).entries()) if (!isWebUrl(mirror)) issues.push({
			path: ["mirrors", String(index)],
			message: "要填 http:// 或 https:// 开头的有效地址"
		});
		if (!isPackageName(value.catalog)) issues.push({
			path: ["catalog"],
			message: "要填有效的 npm 包名，不能包含版本、URL 或文件路径"
		});
		for (const [index, mirror] of (value.githubMirrors ?? []).entries()) if (!isGitHubMirror(mirror)) issues.push({
			path: ["githubMirrors", String(index)],
			message: "要填不含凭据、查询参数和片段的 HTTPS 镜像前缀，可包含路径"
		});
		return issues;
	}
};
//#endregion
//#region src/main/coreUpdate.ts
var coreUpdate_exports = /* @__PURE__ */ __exportAll({
	AUTO_CHECK_DELAY: () => AUTO_CHECK_DELAY,
	AUTO_CHECK_INTERVAL: () => AUTO_CHECK_INTERVAL,
	CORE_PACKAGE: () => CORE_PACKAGE,
	CoreUpdateError: () => CoreUpdateError,
	CoreUpdater: () => CoreUpdater,
	GITHUB_REPO: () => GITHUB_REPO,
	RELEASE_NOTES_CACHE_FILE: () => RELEASE_NOTES_CACHE_FILE,
	WORK_DIR: () => WORK_DIR,
	apply: () => apply,
	createCoreUpdateRoutes: () => createCoreUpdateRoutes,
	inject: () => inject,
	installDirOf: () => installDirOf,
	name: () => name,
	parseReleaseHtml: () => parseReleaseHtml,
	releaseNotesCachePath: () => releaseNotesCachePath,
	releasePageUrl: () => releasePageUrl,
	releaseTagPageUrl: () => releaseTagPageUrl,
	replaceInstall: () => replaceInstall,
	replaceRuntime: () => replaceRuntime,
	scheduleAutoCheck: () => scheduleAutoCheck,
	updateBlocker: () => updateBlocker
});
var gunzipAsync = promisify(gunzip);
/** The npm package releases of the bot itself are published as */
var CORE_PACKAGE = "@luckylillia-dev/luckylillia";
/** Where release notes live on GitHub */
var GITHUB_REPO = "LuckyLilliaDev/LuckyLilliaBot";
var releaseTagPageUrl = (tag) => `https://github.com/${GITHUB_REPO}/releases/tag/${encodeURIComponent(tag)}`;
var releasePageUrl = (version) => releaseTagPageUrl(`v${version}`);
/** Inside the installation: staged downloads and the files the last update replaced */
var WORK_DIR = ".llbot-update";
/** Background checks: shortly after startup, then every 6 hours */
var AUTO_CHECK_DELAY = 15e3;
var AUTO_CHECK_INTERVAL = 216e5;
/** Persistent release notes cache under data/state/, shared across restarts */
var RELEASE_NOTES_CACHE_FILE = "release-notes-cache.json";
var releaseNotesCachePath = (cwd = process.cwd(), env = process.env) => {
	const stateOverride = env.LLBOT_STATE_DIR?.trim();
	const stateDir = stateOverride ? path.resolve(cwd, stateOverride) : path.join(dataDirOf(cwd, env), "state");
	return path.join(stateDir, RELEASE_NOTES_CACHE_FILE);
};
var RELEASE_NOTES_CACHE_TTL = 864e5;
var EMPTY_RELEASE_NOTES_CACHE_TTL = 6e5;
var RELEASE_NOTES_CACHE_MAX = 20;
var RELEASE_NOTES_TIMEOUT = 15e3;
/** Never replaced, whatever a package carries: the user's data, and this updater's own work */
var PROTECTED = /* @__PURE__ */ new Set(["data", WORK_DIR]);
var INSTALLED_MANIFEST = "installed-files.json";
/** Release entries a previous version may have placed before INSTALLED_MANIFEST existed */
var KNOWN_RELEASE_ENTRIES = /* @__PURE__ */ new Set([
	"llbot.js",
	"llbot.js.map",
	"llbot-core.js",
	"llbot-core.js.map",
	"llbot-manager.js",
	"llbot-manager.js.map",
	"chunks",
	"webui",
	"node_modules",
	"package.json"
]);
var MAX_TAR = 1073741824;
var CoreUpdateError = class extends Error {
	status;
	constructor(message, status = 400) {
		super(message);
		this.status = status;
	}
};
/**
* Updates the installation the bot runs from to the newest release on npm, then restarts into it. Only the
* entries the package carries are replaced, each moved aside into a backup first and all moved back if one fails;
* data/ and anything else the package does not carry (a bundled node.exe, logs) stay as they are.
*
* In a container the program's files belong to the image and are lost when the container is recreated: there the
* whole release goes to data/llbot-runtime/ on the data volume, which the supervisor of the image starts instead
* of its own while it is newer. No backup is kept there: the image's own version is the one to fall back to.
*/
var CoreUpdater = class {
	options;
	state = "idle";
	latest;
	error;
	checkedAt;
	blocked;
	notesCache = /* @__PURE__ */ new Map();
	notesCacheLoaded = false;
	notesInFlight = /* @__PURE__ */ new Map();
	notesCacheWrite = Promise.resolve();
	current;
	constructor(options) {
		this.options = options;
		this.current = options.current ?? "9.0.13";
	}
	status() {
		const latest = this.latest;
		const incompatible = latest && this.incompatibility(latest);
		return {
			current: this.current,
			latest: latest?.version,
			available: !!latest && newer(latest.version, this.current) && !incompatible && !this.blocked,
			blocked: this.blocked,
			incompatible,
			state: this.state,
			error: this.error,
			checkedAt: this.checkedAt
		};
	}
	async check(options = {}) {
		if (this.state !== "idle") return this.status();
		this.state = "checking";
		if (!options.background) this.error = void 0;
		try {
			this.blocked = await this.options.blocker?.();
			const document = await this.options.registry().packument(CORE_PACKAGE);
			const tag = document["dist-tags"]?.latest;
			const latest = tag !== void 0 && Object.hasOwn(document.versions ?? {}, tag) ? document.versions[tag] : void 0;
			if (!latest || !isExactVersion(latest.version)) throw new CoreUpdateError("npm 上的版本信息不完整：没有有效的 latest 版本", 502);
			this.latest = latest;
			this.checkedAt = Date.now();
			this.error = void 0;
			if (newer(latest.version, this.current)) this.prefetchReleaseNotes(latest.version);
		} catch (e) {
			if (!options.background) this.error = describe(e);
		} finally {
			this.state = "idle";
		}
		return this.status();
	}
	notesCacheFile() {
		return releaseNotesCachePath(this.options.cwd);
	}
	isNotesCacheFresh(entry, now = Date.now()) {
		const ttl = entry.notes.body.trim() ? RELEASE_NOTES_CACHE_TTL : EMPTY_RELEASE_NOTES_CACHE_TTL;
		return now - entry.fetchedAt < ttl;
	}
	loadNotesCache() {
		if (this.notesCacheLoaded) return;
		this.notesCacheLoaded = true;
		let parsed;
		try {
			parsed = JSON.parse(readFileSync(this.notesCacheFile(), "utf8"));
		} catch {
			return;
		}
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
		const now = Date.now();
		for (const [version, value] of Object.entries(parsed)) {
			if (!isExactVersion(version) || !value || typeof value !== "object" || Array.isArray(value)) continue;
			const record = value;
			const notes = record.notes;
			if (!notes || typeof notes !== "object") continue;
			if (notes.version !== version || typeof notes.title !== "string" || typeof notes.body !== "string" || typeof notes.url !== "string") continue;
			if (typeof record.fetchedAt !== "number" || !Number.isFinite(record.fetchedAt) || typeof record.source !== "string") continue;
			const entry = {
				notes: {
					version: notes.version,
					title: notes.title,
					body: notes.body,
					url: notes.url,
					...typeof notes.publishedAt === "string" && !Number.isNaN(Date.parse(notes.publishedAt)) ? { publishedAt: notes.publishedAt } : {}
				},
				fetchedAt: record.fetchedAt,
				source: record.source
			};
			if (this.isNotesCacheFresh(entry, now)) this.notesCache.set(version, entry);
		}
	}
	cachedNotes(version) {
		this.loadNotesCache();
		const entry = this.notesCache.get(version);
		if (!entry) return void 0;
		if (!this.isNotesCacheFresh(entry)) {
			this.notesCache.delete(version);
			return;
		}
		return entry;
	}
	saveNotesCache() {
		const snapshot = [...this.notesCache.entries()].filter(([, entry]) => this.isNotesCacheFresh(entry)).sort((a, b) => b[1].fetchedAt - a[1].fetchedAt).slice(0, RELEASE_NOTES_CACHE_MAX);
		const content = JSON.stringify(Object.fromEntries(snapshot), null, 2) + "\n";
		const file = this.notesCacheFile();
		const write = async () => {
			const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
			try {
				await mkdir(path.dirname(file), { recursive: true });
				await writeFile(tmp, content, "utf8");
				await rename(tmp, file);
			} catch {
				await rm(tmp, { force: true }).catch(() => {});
			}
		};
		const next = this.notesCacheWrite.then(write, write);
		this.notesCacheWrite = next;
		return next;
	}
	prefetchReleaseNotes(version) {
		if (this.options.prefetchReleaseNotes === false) return;
		if (this.cachedNotes(version) || this.notesInFlight.has(version)) return;
		this.options.log?.info(`发现新版本 v${version}，开始后台预获取更新日志`);
		this.releaseNotes(version).catch(() => {});
	}
	/**
	* Fetches the GitHub release notes for `version` by scraping the public release HTML page (avoiding `api.github.com`'s
	* strict unauthenticated rate limit), trying configured GitHub mirrors in order before direct GitHub.
	* Results are cached in memory and persisted locally under `data/state/release-notes-cache.json`.
	*/
	async releaseNotes(version) {
		if (!isExactVersion(version)) throw new CoreUpdateError("要填写完整的版本号");
		const cached = this.cachedNotes(version);
		if (cached) {
			this.options.log?.info(`已从本地缓存返回 v${version} 更新日志（来源：${cached.source}）`);
			return cached.notes;
		}
		const pending = this.notesInFlight.get(version);
		if (pending) return pending;
		const task = this.fetchReleaseNotes(version).finally(() => {
			if (this.notesInFlight.get(version) === task) this.notesInFlight.delete(version);
		});
		this.notesInFlight.set(version, task);
		return task;
	}
	async fetchReleaseNotes(version) {
		const doFetch = this.options.fetch ?? ((url, init) => globalThis.fetch(url, init));
		const mirrors = [...new Set((this.options.githubMirrors?.() ?? []).filter(isGitHubMirror).map((url) => url.replace(/\/+$/, "") + "/"))];
		const headers = {
			accept: "text/html,application/xhtml+xml",
			"accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
			"user-agent": `LuckyLilliaBot/${this.current}`
		};
		let sawNotFound = false;
		let directNotFound = false;
		let sawRateLimited = false;
		let lastStatus;
		let lastError;
		for (const tag of [`v${version}`, version]) {
			const official = releaseTagPageUrl(tag);
			const candidates = [...mirrors.map((prefix) => ({
				url: prefix + official,
				direct: false,
				source: `镜像 ${prefix}`
			})), {
				url: official,
				direct: true,
				source: "GitHub 直连"
			}];
			for (const { url, direct, source } of candidates) {
				let response;
				try {
					response = await doFetch(url, {
						headers,
						redirect: "follow",
						signal: AbortSignal.timeout(RELEASE_NOTES_TIMEOUT)
					});
				} catch (e) {
					lastError = describe(e);
					this.options.log?.warn(`获取 v${version} 更新日志失败（${source}）：${lastError}`);
					continue;
				}
				if (response.status === 404) {
					sawNotFound = true;
					if (direct) directNotFound = true;
					this.options.log?.warn(`获取 v${version} 更新日志未找到（${source}，HTTP 404）：${url}`);
					continue;
				}
				if (response.status === 429 || response.status === 403) {
					sawRateLimited = true;
					this.options.log?.warn(`获取 v${version} 更新日志受限（${source}，HTTP ${response.status}）`);
					continue;
				}
				if (!response.ok) {
					lastStatus = response.status;
					this.options.log?.warn(`获取 v${version} 更新日志失败（${source}，HTTP ${response.status}）`);
					continue;
				}
				let html;
				try {
					html = await response.text();
				} catch (e) {
					lastError = describe(e);
					this.options.log?.warn(`读取 v${version} 更新日志响应失败（${source}）：${lastError}`);
					continue;
				}
				const parsed = parseReleaseHtml(html, version, official);
				if (parsed === "not-found") {
					sawNotFound = true;
					if (direct) directNotFound = true;
					this.options.log?.warn(`获取 v${version} 更新日志未找到发布说明（${source}）：${url}`);
					continue;
				}
				if (parsed === "invalid") {
					lastError = direct ? "GitHub 返回的发布页面格式无效" : "GitHub 镜像未返回有效的发布页面";
					this.options.log?.warn(`获取 v${version} 更新日志失败（${source}）：${lastError}`);
					continue;
				}
				this.options.log?.info(`已通过 ${source} 获取 v${version} 更新日志（${url}）`);
				this.notesCache.set(version, {
					notes: parsed,
					fetchedAt: Date.now(),
					source
				});
				await this.saveNotesCache();
				return parsed;
			}
		}
		if (directNotFound || sawNotFound && !sawRateLimited && lastStatus === void 0 && lastError === void 0) throw new CoreUpdateError(`GitHub 上还没有 v${version} 的发布说明`, 404);
		if (sawRateLimited) throw new CoreUpdateError("GitHub 访问受限，请稍后重试或在插件市场设置中配置 GitHub 镜像源", 502);
		if (lastStatus !== void 0) throw new CoreUpdateError(`无法读取更新日志（返回 ${lastStatus}）`, 502);
		throw new CoreUpdateError(`无法连接 GitHub：${lastError ?? "未知错误"}`, 502);
	}
	/** Installs `version`, the one a check reported as latest, and restarts into it */
	async update(version) {
		if (this.state !== "idle") throw new CoreUpdateError("正在检查或安装更新，请稍候", 409);
		if (!isExactVersion(version)) throw new CoreUpdateError("要填写完整的版本号");
		this.state = "checking";
		this.error = void 0;
		const container = this.options.container ?? inContainer();
		const runtime = runtimeDir(this.options.cwd);
		const work = path.join(this.options.installDir, WORK_DIR);
		const staged = container ? `${runtime}.staging-${version}` : path.join(work, `staging-${version}`);
		try {
			this.blocked = await this.options.blocker?.();
			if (this.blocked) throw new CoreUpdateError(this.blocked, 409);
			if (!newer(version, this.current)) throw new CoreUpdateError(`${version} 不比正在运行的 ${this.current} 新`, 409);
			const document = await this.options.registry().packument(CORE_PACKAGE, false, (doc) => Object.hasOwn(doc.versions ?? {}, version), "install");
			const release = Object.hasOwn(document.versions ?? {}, version) ? document.versions[version] : void 0;
			if (!release) throw new CoreUpdateError(`npm 上没有 ${CORE_PACKAGE}@${version}`, 404);
			if (release.name !== "@luckylillia-dev/luckylillia" || release.version !== version) throw new CoreUpdateError("npm 返回的包与请求的版本不符", 502);
			const incompatible = this.incompatibility(release);
			if (incompatible) throw new CoreUpdateError(incompatible, 409);
			this.state = "downloading";
			const compressed = await this.options.registry().tarball(release);
			this.state = "installing";
			let tar;
			try {
				tar = await gunzipAsync(compressed, { maxOutputLength: MAX_TAR });
			} catch {
				throw new CoreUpdateError("下载的更新包无法解压", 502);
			}
			await rm(staged, {
				recursive: true,
				force: true
			});
			await extractPackage(tar, staged);
			await checkStaged(staged, version);
			let stoppedForReplace = false;
			if (this.options.beforeReplace) {
				await this.options.beforeReplace();
				stoppedForReplace = true;
			}
			try {
				if (container) {
					await replaceRuntime(staged, runtime);
					this.options.log?.info(`已把 ${version} 安装到数据卷中的 ${runtime}；正在重启`);
				} else {
					const backup = path.join(work, `backup-${this.current}`);
					await rm(backup, {
						recursive: true,
						force: true
					});
					await mkdir(backup, { recursive: true });
					await replaceInstall(this.options.installDir, staged, backup);
					await rm(staged, {
						recursive: true,
						force: true
					});
					this.options.log?.info(`已更新到 ${version}，旧版本的文件在 ${backup}；正在重启`);
				}
			} catch (replaceError) {
				if (stoppedForReplace) await this.options.onReplaceFailed?.().catch(() => {});
				throw replaceError;
			}
			this.state = "restarting";
			setTimeout(() => {
				if (this.options.restart?.() ?? requestRestart()) return;
				this.state = "idle";
				this.error = `已更新到 ${version}，请手动重启 Bot`;
			}, this.options.restartDelay ?? 1e3);
			return this.status();
		} catch (e) {
			this.state = "idle";
			this.error = describe(e);
			await rm(staged, {
				recursive: true,
				force: true
			}).catch(() => {});
			throw e instanceof CoreUpdateError ? e : new CoreUpdateError(this.error, e instanceof RegistryError ? 502 : 400);
		}
	}
	/** Leftovers of interrupted updates, and backups but the newest */
	async cleanup() {
		const runtime = runtimeDir(this.options.cwd);
		for (const name of await readdir(path.dirname(runtime)).catch(() => [])) if (name.startsWith(`llbot-runtime.staging-`) || name === `llbot-runtime.old`) await rm(path.join(path.dirname(runtime), name), {
			recursive: true,
			force: true
		});
		const work = path.join(this.options.installDir, WORK_DIR);
		let names;
		try {
			names = await readdir(work);
		} catch {
			return;
		}
		const backups = [];
		for (const name of names) if (name.startsWith("staging-")) await rm(path.join(work, name), {
			recursive: true,
			force: true
		});
		else if (name.startsWith("backup-")) backups.push({
			name,
			time: (await lstat(path.join(work, name))).mtimeMs
		});
		backups.sort((a, b) => b.time - a.time);
		for (const { name } of backups.slice(1)) await rm(path.join(work, name), {
			recursive: true,
			force: true
		});
	}
	incompatibility(release) {
		const node = release.engines?.node;
		const running = this.options.nodeVersion ?? process.versions.node;
		if (node && !matches(running, node)) return `${release.version} 需要 Node.js ${node}，当前是 ${running}`;
	}
};
var newer = (version, than) => {
	try {
		return compareVersions(version, than) > 0;
	} catch {
		return false;
	}
};
var describe = (e) => e instanceof RegistryError && e.status === 404 ? `npm 上还没有 ${CORE_PACKAGE}` : e instanceof Error ? e.message : String(e);
/** The download must be a whole release of this very version, supervisor included */
async function checkStaged(staged, version) {
	let manifest;
	try {
		manifest = JSON.parse(await readFile(path.join(staged, "package.json"), "utf8"));
	} catch {
		throw new CoreUpdateError("更新包里没有有效的 package.json", 502);
	}
	if (!RELEASE_NAMES.includes(manifest.name) || manifest.version !== version) throw new CoreUpdateError("更新包的包名或版本与请求的不符", 502);
	for (const file of ["llbot.js", "llbot-core.js"]) if (!existsSync(path.join(staged, file))) throw new CoreUpdateError(`更新包里缺少 ${file}`, 502);
}
/**
* Moves a staged release into place as the data volume's runtime: the current one aside, the staged one in, the
* current one back if that fails. A release set aside after failing to start is moot then.
*/
async function replaceRuntime(staged, target) {
	const old = `${target}.old`;
	await rm(old, {
		recursive: true,
		force: true
	});
	const had = await exists(target);
	if (had) await rename(target, old);
	try {
		await rename(staged, target);
	} catch (error) {
		if (had) await rename(old, target).catch(() => {});
		throw new CoreUpdateError(`安装到 ${target} 失败：${error.message}`, 409);
	}
	await rm(old, {
		recursive: true,
		force: true
	}).catch(() => {});
	await rm(path.join(path.dirname(target), FAILED_RUNTIME_DIR_NAME), {
		recursive: true,
		force: true
	}).catch(() => {});
}
/**
* Moves each entry of `staged` into `installDir`, the entry it replaces into `backup` first, and moves away
* obsolete release entries that no longer exist in `staged` (never touching user files like `node.exe` or `data/`).
* When a move fails, every move made so far is undone in reverse, so the installation is the old one again.
*/
async function replaceInstall(installDir, staged, backup, ops = { rename }) {
	const names = (await readdir(staged)).filter((name) => !PROTECTED.has(name));
	const stagedSet = new Set(names);
	const manifestPath = path.join(installDir, WORK_DIR, INSTALLED_MANIFEST);
	const knownOld = new Set(KNOWN_RELEASE_ENTRIES);
	try {
		const previous = JSON.parse(await readFile(manifestPath, "utf8"));
		if (Array.isArray(previous)) {
			for (const entry of previous) if (typeof entry === "string" && !PROTECTED.has(entry)) knownOld.add(entry);
		}
	} catch {}
	const stale = (await readdir(installDir)).filter((name) => !PROTECTED.has(name) && !stagedSet.has(name) && knownOld.has(name));
	const done = [];
	try {
		for (const name of stale) {
			const target = path.join(installDir, name);
			await ops.rename(target, path.join(backup, name));
			done.push({
				name,
				replaced: true,
				placed: false
			});
		}
		for (const name of names) {
			const target = path.join(installDir, name);
			const step = {
				name,
				replaced: false,
				placed: false
			};
			if (await exists(target)) {
				await ops.rename(target, path.join(backup, name));
				step.replaced = true;
			}
			done.push(step);
			await ops.rename(path.join(staged, name), target);
			step.placed = true;
		}
	} catch (error) {
		const stuck = [];
		for (const step of done.reverse()) try {
			if (step.placed) await ops.rename(path.join(installDir, step.name), path.join(staged, step.name));
			if (step.replaced) await ops.rename(path.join(backup, step.name), path.join(installDir, step.name));
		} catch {
			stuck.push(step.name);
		}
		const reason = error.code === "EBUSY" || error.code === "EPERM" ? "有文件正被占用" : error.message;
		if (stuck.length) throw new CoreUpdateError(`替换文件失败（${reason}），且 ${stuck.join("、")} 没能还原：旧文件在 ${backup}`, 409);
		throw new CoreUpdateError(`替换文件失败（${reason}），已还原为原来的版本`, 409);
	}
	if (existsSync(path.join(installDir, ".llbot-update"))) await writeFile(manifestPath, JSON.stringify(names, null, 2) + "\n").catch(() => {});
}
async function exists(file) {
	try {
		await lstat(file);
		return true;
	} catch {
		return false;
	}
}
/** Extracts release notes from a GitHub `/releases/tag/<tag>` HTML document, converting `.markdown-body` HTML to Markdown */
function parseReleaseHtml(html, version, canonicalUrl) {
	const embedded = parseEmbeddedReleaseJson(html, version, canonicalUrl);
	if (embedded) return embedded;
	const bodyHtml = extractBalancedDiv(html, /<div\b[^>]*\bdata-test-selector=["']body-content["'][^>]*>/i) ?? extractBalancedDiv(html, /<div\b[^>]*\bclass=["'][^"']*\bmarkdown-body\b[^"']*["'][^>]*>/i);
	const hasReleaseAssets = /\/releases\/expanded_assets\//i.test(html);
	const hasTagUrl = /<meta\b[^>]*\bproperty=["']og:url["'][^>]*\bcontent=["'][^"']*\/releases\/tag\//i.test(html) || /<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["'][^"']*\/releases\/tag\//i.test(html);
	if (bodyHtml === void 0 && !hasReleaseAssets) return hasTagUrl ? "not-found" : "invalid";
	const title = extractReleaseTitle(html) || `v${version}`;
	const publishedAt = extractPublishedAt(html);
	const body = bodyHtml !== void 0 ? htmlToMarkdown(bodyHtml) : "";
	return {
		version,
		title,
		body: /^[_*]?No description provided\.?[_*]?$/i.test(body.trim()) ? "" : body,
		url: canonicalUrl,
		...publishedAt ? { publishedAt } : {}
	};
}
function parseEmbeddedReleaseJson(html, version, canonicalUrl) {
	const regex = /<script\b[^>]*\btype=["']application\/json["'][^>]*\bdata-target=["']react-app\.embeddedData["'][^>]*>([\s\S]*?)<\/script>/gi;
	let match;
	while ((match = regex.exec(html)) !== null) try {
		const release = JSON.parse(match[1])?.payload?.release;
		if (!release || typeof release !== "object") continue;
		const rawTitle = typeof release.name === "string" && release.name.trim() ? release.name.trim() : typeof release.tagName === "string" && release.tagName.trim() ? release.tagName.trim() : `v${version}`;
		const body = typeof release.body === "string" ? release.body.trim() : typeof release.bodyHtml === "string" ? htmlToMarkdown(release.bodyHtml) : "";
		const publishedRaw = typeof release.publishedAt === "string" ? release.publishedAt : void 0;
		return {
			version,
			title: rawTitle,
			body,
			url: canonicalUrl,
			...publishedRaw && !Number.isNaN(Date.parse(publishedRaw)) ? { publishedAt: publishedRaw } : {}
		};
	} catch {}
}
function extractBalancedDiv(html, openTagPattern) {
	const startMatch = openTagPattern.exec(html);
	if (!startMatch) return void 0;
	const contentStart = startMatch.index + startMatch[0].length;
	const tagScan = /<\/?div\b[^>]*>/gi;
	tagScan.lastIndex = contentStart;
	let depth = 1;
	let tag;
	while ((tag = tagScan.exec(html)) !== null) {
		const raw = tag[0];
		if (raw.startsWith("</")) {
			depth--;
			if (depth === 0) return html.slice(contentStart, tag.index);
		} else if (!raw.endsWith("/>")) depth++;
	}
}
function extractReleaseTitle(html) {
	const h1Match = /<h1\b[^>]*\bclass=["'][^"']*\bd-inline\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i.exec(html) ?? /<div\b[^>]*\bdata-hpc\b[\s\S]*?<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
	if (h1Match) {
		const text = decodeHtmlEntities(h1Match[1].replace(/<[^>]+>/g, "")).trim();
		if (text) return text;
	}
	const ogMatch = /<meta\b[^>]*\bproperty=["']og:title["'][^>]*\bcontent=["']([^"']*)["']/i.exec(html) ?? /<meta\b[^>]*\bcontent=["']([^"']*)["'][^>]*\bproperty=["']og:title["']/i.exec(html);
	if (ogMatch) {
		const cleaned = decodeHtmlEntities(ogMatch[1]).replace(/^Release\s+/i, "").replace(/\s+·\s+[\s\S]*$/, "").trim();
		if (cleaned) return cleaned;
	}
}
function extractPublishedAt(html) {
	const timeMatch = /<(?:relative-time|local-time|time)\b[^>]*\bdatetime=["']([^"']+)["']/i.exec(html);
	if (!timeMatch) return void 0;
	const value = decodeHtmlEntities(timeMatch[1]).trim();
	return !Number.isNaN(Date.parse(value)) ? value : void 0;
}
function htmlToMarkdown(rawHtml) {
	const tokens = [];
	const stash = (markdown) => `\u0000MDTOKEN_${tokens.push(markdown) - 1}_\u0000`;
	let text = rawHtml.replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "").replace(/<svg\b[\s\S]*?<\/svg>/gi, "").replace(/<a\b[^>]*\bclass=["'][^"']*\banchor\b[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, "").replace(/<div\b[^>]*\bclass=["'][^"']*\bmarkdown-heading\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, "$1");
	const fenceCode = (lang, inner) => {
		const code = decodeHtmlEntities(inner.replace(/<[^>]+>/g, "")).replace(/^\n+|\n+$/g, "");
		const backticks = (code.match(/`{3,}/g) ?? []).reduce((max, run) => Math.max(max, run.length + 1), 3);
		const fence = "`".repeat(backticks);
		return `\n\n${stash(`${fence}${lang}\n${code}\n${fence}`)}\n\n`;
	};
	text = text.replace(/<div\b[^>]*\bclass=["'][^"']*\bhighlight(?:-source-([a-z0-9_+-]+))?\b[^"']*["'][^>]*>\s*<pre\b[^>]*>([\s\S]*?)<\/pre>\s*<\/div>/gi, (_, lang, inner) => fenceCode(lang ?? "", inner));
	text = text.replace(/<pre\b[^>]*>(?:\s*<code\b([^>]*)>)?([\s\S]*?)(?:<\/code>\s*)?<\/pre>/gi, (_, codeAttrs, inner) => {
		const lang = /\blanguage-([a-z0-9_+-]+)/i.exec(codeAttrs ?? "")?.[1] ?? "";
		return fenceCode(lang, inner);
	});
	text = text.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) => {
		const code = decodeHtmlEntities(inner.replace(/<[^>]+>/g, "")).replace(/\n+/g, " ");
		const ticks = code.includes("`") ? "``" : "`";
		const pad = ticks.length > 1 && (code.startsWith("`") || code.endsWith("`")) ? " " : "";
		return stash(`${ticks}${pad}${code}${pad}${ticks}`);
	});
	text = text.replace(/<a\b[^>]*>\s*(<img\b[^>]*>)\s*<\/a>/gi, "$1");
	text = text.replace(/<img\b([^>]*)>/gi, (_, attrs) => {
		const src = resolveGitHubHref(attrOf(attrs, "src") ?? "");
		const alt = decodeHtmlEntities(attrOf(attrs, "alt") ?? "").replace(/[\[\]\n]/g, " ").trim();
		return src ? stash(`![${alt}](${src})`) : "";
	});
	text = text.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_, attrs, inner) => {
		const href = resolveGitHubHref(attrOf(attrs, "href") ?? "");
		const rawLabel = inlineToMarkdown(inner).replace(/\s*\n\s*/g, " ").trim();
		if (!href || href.startsWith("#")) return rawLabel;
		const label = decodeHtmlEntities(rawLabel);
		return stash(`[${label || href}](${href})`);
	});
	text = text.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_, tableInner) => {
		const rows = [];
		const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
		let rowMatch;
		while ((rowMatch = rowRe.exec(tableInner)) !== null) {
			const cells = [];
			const cellRe = /<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi;
			let cellMatch;
			while ((cellMatch = cellRe.exec(rowMatch[1])) !== null) cells.push(inlineToMarkdown(cellMatch[1]).replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|").trim());
			if (cells.length) rows.push(cells);
		}
		if (!rows.length) return "";
		const width = Math.max(...rows.map((r) => r.length));
		const padRow = (r) => `| ${Array.from({ length: width }, (_, idx) => r[idx] ?? "").join(" | ")} |`;
		return `\n\n${[
			padRow(rows[0]),
			`| ${Array.from({ length: width }, () => "---").join(" | ")} |`,
			...rows.slice(1).map(padRow)
		].join("\n")}\n\n`;
	});
	text = text.replace(/<div\b[^>]*\bclass=["'][^"']*\bmarkdown-alert\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, "<blockquote>$1</blockquote>");
	const listPattern = /<(ul|ol)\b([^>]*)>((?:(?!<\/?(?:ul|ol)\b)[\s\S])*?)<\/\1>/i;
	for (let guard = 0; guard < 20 && listPattern.test(text); guard++) text = text.replace(listPattern, (_, tag, attrs, listInner) => {
		const ordered = tag.toLowerCase() === "ol";
		let index = Number.parseInt(attrOf(attrs, "start") ?? "1", 10);
		if (!Number.isFinite(index) || index < 1) index = 1;
		const items = [];
		const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
		let liMatch;
		while ((liMatch = liRe.exec(listInner)) !== null) {
			const lines = blockFragmentToMarkdown(liMatch[1]).trim().split("\n");
			const head = `${ordered ? `${index++}. ` : "* "}${lines[0] ?? ""}`;
			const rest = lines.slice(1).map((line) => line.trim() ? `  ${line}` : "").join("\n");
			items.push(rest ? `${head}\n${rest}` : head);
		}
		return `\n\n${items.join("\n")}\n\n`;
	});
	const quotePattern = /<blockquote\b[^>]*>((?:(?!<\/?blockquote\b)[\s\S])*?)<\/blockquote>/i;
	for (let guard = 0; guard < 10 && quotePattern.test(text); guard++) text = text.replace(quotePattern, (_, quoteInner) => {
		return `\n\n${blockFragmentToMarkdown(quoteInner).trim().split("\n").map((line) => line.trim() ? `> ${line}` : ">").join("\n")}\n\n`;
	});
	text = decodeHtmlEntities(blockFragmentToMarkdown(text));
	for (let guard = 0; guard < 16 && /\u0000MDTOKEN_\d+_\u0000/.test(text); guard++) text = text.replace(/\u0000MDTOKEN_(\d+)_\u0000/g, (_, idx) => tokens[Number(idx)] ?? "");
	return text.split("\n").map((line) => line.replace(/[ \t]+$/g, "")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
function blockFragmentToMarkdown(fragment) {
	return inlineToMarkdown(fragment.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => `\n\n${"#".repeat(Number(level))} ${inlineToMarkdown(inner).trim()}\n\n`).replace(/<hr\b[^>]*\/?>/gi, "\n\n---\n\n").replace(/<br\b[^>]*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<p\b[^>]*>/gi, "\n\n").replace(/<\/div>/gi, "\n").replace(/<div\b[^>]*>/gi, "\n"));
}
function inlineToMarkdown(fragment) {
	return fragment.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, "**$1**").replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, "*$1*").replace(/<(?:del|s)\b[^>]*>([\s\S]*?)<\/(?:del|s)>/gi, "~~$1~~").replace(/<input\b[^>]*\btype=["']checkbox["'][^>]*\bchecked\b[^>]*\/?>/gi, "[x] ").replace(/<input\b[^>]*\btype=["']checkbox["'][^>]*\/?>/gi, "[ ] ").replace(/<[^>]+>/g, "");
}
function attrOf(attrs, name) {
	const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(attrs);
	return match ? match[1] ?? match[2] ?? match[3] : void 0;
}
function resolveGitHubHref(raw) {
	const href = decodeHtmlEntities(raw).trim();
	if (!href) return "";
	if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href) || href.startsWith("#")) return href;
	if (href.startsWith("/")) return `https://github.com${href}`;
	return href;
}
var NAMED_ENTITIES = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: "\"",
	apos: "'",
	"#39": "'",
	nbsp: " "
};
function decodeHtmlEntities(value) {
	return value.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z]+));/g, (full, dec, hex, named) => {
		if (dec !== void 0) {
			const code = Number.parseInt(dec, 10);
			return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : full;
		}
		if (hex !== void 0) {
			const code = Number.parseInt(hex, 16);
			return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : full;
		}
		if (named !== void 0) {
			const lower = named.toLowerCase();
			if (Object.hasOwn(NAMED_ENTITIES, lower)) return NAMED_ENTITIES[lower];
		}
		return full;
	});
}
/** Resolves dist/ even when this module is placed inside dist/chunks/ by the bundler */
function installDirOf(fromDir) {
	if (existsSync(path.join(fromDir, "llbot-core.js"))) return fromDir;
	const parent = path.dirname(fromDir);
	if (existsSync(path.join(parent, "llbot-core.js"))) return parent;
	return fromDir;
}
/** Why the installation in `installDir` cannot update itself, checked in order of what the user can change */
async function updateBlocker(installDir, options = {}) {
	let name;
	try {
		name = JSON.parse(readFileSync(path.join(installDir, "package.json"), "utf8")).name;
	} catch {}
	if (!RELEASE_NAMES.includes(name) || !existsSync(path.join(installDir, "llbot-core.js"))) return "从源码运行时不能自动更新";
	if (!(options.supervised ?? canRestart())) return "以 --no-supervisor 启动时不能自动更新";
	const ignored = new Set(options.ignoreInstances ?? [currentInstance().name]);
	const others = (await runningInstances()).filter((instance) => !ignored.has(instance));
	if (others.length) return `实例 ${others.join("、")} 也在用这份程序运行，请先停止它们再更新`;
}
/** Runs a background check shortly after startup and periodically after that; returns a disposer. */
function scheduleAutoCheck(updater, options = {}) {
	const delay = options.delay ?? 15e3;
	const interval = options.interval ?? 216e5;
	let announced;
	let stopped = false;
	const run = async (allowCached = false) => {
		if (stopped) return;
		const current = updater.status();
		const status = allowCached && current.checkedAt !== void 0 && Date.now() - current.checkedAt < interval ? current : await updater.check({ background: true });
		if (!stopped && status.available && status.latest && status.latest !== announced) {
			announced = status.latest;
			options.log?.info(`发现新版本 ${status.latest}（当前 ${status.current}），可在 WebUI 更新`);
		}
	};
	let periodic;
	const initial = setTimeout(() => {
		run(true);
		if (!stopped) {
			periodic = setInterval(() => {
				run(false);
			}, interval);
			periodic.unref?.();
		}
	}, delay);
	initial.unref?.();
	return () => {
		stopped = true;
		clearTimeout(initial);
		if (periodic) clearInterval(periodic);
	};
}
var name = "core-update";
var inject = ["plugins", "http"];
/** Mounts the updater: /api/core-update/status, /check, /update and /release-notes, behind the WebUI login */
function apply(ctx) {
	if (isManaged()) return;
	const installDir = installDirOf(import.meta.dirname);
	const log = ctx.logger("core-update");
	const readMarketSettings = () => {
		const raw = ctx.plugins.entrySettings("builtin:market")?.config;
		return new MarketSchema(raw ? marketSettings.normalize?.(raw) ?? raw : void 0);
	};
	const updater = new CoreUpdater({
		installDir,
		registry: () => new Registries(registriesOf(readMarketSettings()), (url, init) => ctx.http.fetch(url, init)),
		githubMirrors: () => readMarketSettings().githubMirrors ?? DEFAULT_GITHUB_MIRRORS,
		fetch: (url, init) => ctx.http.fetch(url, init),
		blocker: () => updateBlocker(installDir),
		log
	});
	updater.cleanup().catch((e) => log.warn(e));
	ctx.effect(() => scheduleAutoCheck(updater, { log }));
	ctx.inject(["webuiServer"], (ctx) => {
		ctx.webuiServer.route("/api/core-update", new Hono().route("/api/core-update", createCoreUpdateRoutes(updater)));
	});
}
function createCoreUpdateRoutes(updater) {
	const router = new Hono();
	const respond = async (c, task) => {
		try {
			return c.json({
				success: true,
				data: await task()
			});
		} catch (e) {
			const status = e instanceof CoreUpdateError ? e.status : 500;
			return c.json({
				success: false,
				message: e instanceof Error ? e.message : String(e)
			}, status);
		}
	};
	router.get("/status", (c) => respond(c, async () => updater.status()));
	router.post("/check", (c) => respond(c, () => updater.check()));
	router.post("/update", (c) => respond(c, async () => {
		const body = await c.req.json().catch(() => ({}));
		return updater.update(String(body.version ?? ""));
	}));
	router.get("/release-notes", (c) => respond(c, async () => {
		const version = c.req.query("version") ?? updater.status().latest ?? "";
		return updater.releaseNotes(version);
	}));
	return router;
}
//#endregion
//#region src/plugin/internal/service/proxy/settings.ts
var PROTOCOLS = [
	"http:",
	"https:",
	"socks5:",
	"socks:"
];
var ProxySchema = Schema.object({ proxyAgent: Schema.string().default("").description("代理地址，比如 http://127.0.0.1:7890（Clash、v2rayN 这类）或 socks5://127.0.0.1:1080；要账号密码就写成 http://用户名:密码@地址:端口。留空就是不走代理") });
/** What is wrong with an address as a proxy; undefined for a good one or none */
function proxyUrlProblem(url) {
	if (!url) return;
	const scheme = "要以 http://、https:// 或 socks5:// 开头";
	if (!url.includes("://")) return scheme;
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		return "这不是一个地址";
	}
	if (!PROTOCOLS.includes(parsed.protocol)) return scheme;
}
var proxySettings = {
	normalize: (value) => ({
		...value,
		proxyAgent: (value.proxyAgent ?? "").trim()
	}),
	check(value) {
		const problem = proxyUrlProblem(value.proxyAgent);
		return problem ? [{
			path: ["proxyAgent"],
			message: problem
		}] : [];
	}
};
//#endregion
export { GATEWAY_SECRET_HEADER as $, LOG_DIR as $t, removeScannedPackage as A, acceptsScope as At, isExactVersion as B, configPaths_exports as Bt, parsePluginDependencies as C, DEPRECATED_KEYS as Ct, sdkIncompatibility as D, PluginStore as Dt, scanPluginRoots as E, upgradeConfig as Et, isGitHubMirror as F, deepMerge as Ft, lockInstance as G, INVALID_INSTANCE_NAME as Gt, matches as H, instance_exports as Ht, IntegrityError as I, mergeNewProperties as It, installHostLifecycle as J, getPluginDirs as Jt, lockManager as K, isValidInstanceName as Kt, Registries as L, JsonFile as Lt, require_semver as M, normalizePlatform as Mt, DEFAULT_GITHUB_MIRRORS as N, normalizePlatformId as Nt, sdkRangeOf as O, newEntryId as Ot, githubAssetUrl as P, platform_exports as Pt, GATEWAY_SECRET_ENV as Q, DATA_DIR as Qt, Registry as R, require_dist as Rt, normalizeService as S, ADAPTER_KEYS as St, resolveMain as T, templateSection as Tt, parseSpec as U, resolveInstance as Ut, isPackageName as V, currentInstance as Vt, pickVersion as W, DEFAULT_INSTANCE as Wt, GATEWAY_INSTANCE_HEADER as X, isDockerEnvironment as Xt, GATEWAY_AUTH_HEADER as Y, isDevMode as Yt, GATEWAY_PREFIX_HEADER as Z, isPluginHmr as Zt, SDK_PACKAGE as _, RENAMED_PACKAGES as _t, CoreUpdater as a, __exportAll as an, version as at, manifest_exports as b, withCurrentNames as bt, scheduleAutoCheck as c, HtmlEscapedCallbackPhase as ct, marketSettings as d, migrateExtractedPlugins as dt, STATE_DIR as en, MANAGED_ENV as et, registriesOf as f, migrateNTQQMessaging as ft, PLUGIN_CATEGORIES as g, renameNativeQQSettings as gt, readTarStream as h, migrateWebuiToken as ht, CoreUpdateError as i, __commonJSMin as in, protocol_exports as it, scannedPackagePath as j, normalizeScope as jt, cleanupRemovedPackages as k, normalizeUi as kt, updateBlocker as l, resolveCallback as lt, extractPackage as m, migrateToInstances as mt, proxySettings as n, globalVars_exports as nn, isManaged as nt, coreUpdate_exports as o, __require as on, version_exports as ot, Catalog as p, migrateRenamedPackages as pt, runningInstances as q, environment_exports as qt, proxyUrlProblem as r, writableTmpDir as rn, isManagerMessage as rt, installDirOf as s, __toESM as sn, Hono as st, ProxySchema as t, TEMP_DIR as tn, isInstanceMessage as tt, MarketSchema as u, liftBuiltinSettings as ut, isImagePath as v, currentPackageName as vt, readPluginPackage as w, templateConfig as wt, matchesPluginVersion as x, ADAPTER_ENTRIES as xt, isInside as y, renamed_exports as yt, RegistryError as z, configPaths as zt };

//# sourceMappingURL=settings-C4LRYeod.js.map