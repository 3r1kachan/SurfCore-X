import { $ as GATEWAY_SECRET_HEADER, $t as LOG_DIR, Gt as INVALID_INSTANCE_NAME, K as lockManager, Kt as isValidInstanceName, L as Registries, N as DEFAULT_GITHUB_MIRRORS, Q as GATEWAY_SECRET_ENV, Qt as DATA_DIR, Rt as require_dist, Ut as resolveInstance, Wt as DEFAULT_INSTANCE, X as GATEWAY_INSTANCE_HEADER, Xt as isDockerEnvironment, Y as GATEWAY_AUTH_HEADER, Z as GATEWAY_PREFIX_HEADER, a as CoreUpdater, c as scheduleAutoCheck, d as marketSettings, en as STATE_DIR, et as MANAGED_ENV, f as registriesOf, ht as migrateWebuiToken, i as CoreUpdateError, l as updateBlocker, mt as migrateToInstances, n as proxySettings, q as runningInstances, r as proxyUrlProblem, s as installDirOf, sn as __toESM, tt as isInstanceMessage, u as MarketSchema, zt as configPaths } from "./chunks/settings-C4LRYeod.js";
import { n as isSupervised, r as parentPidOf, t as SUPERVISED_ENV } from "./chunks/restart-Eq1NDyo6.js";
import { appendFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fork } from "node:child_process";
import { networkInterfaces } from "node:os";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { ProxyAgent } from "undici";
//#region src/main/manager/gateway.ts
/** The cookie that remembers which instance a tab last opened, for requests that name none */
var INSTANCE_COOKIE = "llbot_instance";
var HOP_BY_HOP = /* @__PURE__ */ new Set([
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"proxy-connection",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade"
]);
var MAX_JSON_BODY = 65536;
/** `/i/<instance>/...` */
var PREFIXED = /^\/i\/([^/]+)(\/.*)?$/;
/**
* Which instance a request is for: the one its path names (`/i/<name>/...`), else the one of the page that made it
* (Referer: a plugin module importing or fetching a root path), else the one the tab last opened, else the default.
*/
function routeOf(pathname, headers, fallback) {
	const match = PREFIXED.exec(pathname);
	if (match) {
		let name;
		try {
			name = decodeURIComponent(match[1]);
		} catch {
			return;
		}
		if (!isValidInstanceName(name)) return void 0;
		if (match[2] === void 0) return "redirect";
		return {
			instance: name,
			prefix: `/i/${match[1]}`,
			path: match[2]
		};
	}
	const referer = headers.referer;
	if (referer) try {
		const fromReferer = PREFIXED.exec(new URL(referer).pathname);
		const name = fromReferer && decodeURIComponent(fromReferer[1]);
		if (name && isValidInstanceName(name) && fromReferer[2] !== void 0) return {
			instance: name,
			prefix: "",
			path: pathname
		};
	} catch {}
	const remembered = cookieOf(headers, INSTANCE_COOKIE);
	if (remembered && isValidInstanceName(remembered)) return {
		instance: remembered,
		prefix: "",
		path: pathname
	};
	return {
		instance: fallback,
		prefix: "",
		path: pathname
	};
}
function cookieOf(headers, name) {
	for (const part of (headers.cookie ?? "").split(";")) {
		const index = part.indexOf("=");
		if (index < 0) continue;
		if (part.slice(0, index).trim() === name) try {
			return decodeURIComponent(part.slice(index + 1).trim());
		} catch {
			return part.slice(index + 1).trim();
		}
	}
}
/** The login cookie the WebUI keeps: named after the port the browser used (FE/utils/api.ts tokenCookieName) */
function loginCookieName(headers, secure) {
	return `webui_token_${/:(\d+)$/.exec(headers.host ?? "")?.[1] ?? (secure ? "443" : "80")}`;
}
/**
* The one WebUI address of all instances: checks the login once and forwards each request to the instance it is
* for, on 127.0.0.1, with the gateway's secret. Streams both ways, so server-sent events and large uploads pass as
* they are.
*/
var Gateway = class {
	options;
	server;
	agent = new http.Agent({ keepAlive: true });
	sockets = /* @__PURE__ */ new Set();
	constructor(options) {
		this.options = options;
		this.server = http.createServer((request, response) => {
			this.handle(request, response).catch((error) => {
				this.options.log?.warn(`网关处理 ${request.method} ${request.url} 出错：${error.message}`);
				if (!response.headersSent) json(response, 500, {
					success: false,
					message: "网关内部错误"
				});
				else response.destroy();
			});
		});
		this.server.requestTimeout = 0;
		this.server.on("connection", (socket) => {
			this.sockets.add(socket);
			socket.once("close", () => this.sockets.delete(socket));
		});
	}
	/** Listens on `port`, else the next free one of the 100 after it; resolves to the port */
	async listen(host, port) {
		for (let candidate = port; candidate < port + 100 && candidate <= 65535; candidate++) {
			const error = await new Promise((resolve) => {
				const onError = (error) => resolve(error);
				this.server.once("error", onError);
				this.server.listen(candidate, host || void 0, () => {
					this.server.off("error", onError);
					resolve(void 0);
				});
			});
			if (!error) {
				const address = this.server.address();
				return typeof address === "object" && address ? address.port : candidate;
			}
			if (error.code !== "EADDRINUSE") throw error;
			if (candidate === port) this.options.log?.warn(`端口 ${port} 已被占用，尝试后面的端口`);
		}
		throw new Error(`端口 ${port} 到 ${port + 99} 都被占用了`);
	}
	async close() {
		await this.closeServer();
		this.agent.destroy();
	}
	/** Moves the listener to a new host / port while keeping the gateway and upstream pool alive */
	async rebind(host, port) {
		await this.closeServer();
		return await this.listen(host, port);
	}
	async closeServer() {
		if (!this.server.listening) return;
		await new Promise((resolve) => {
			this.server.close(() => resolve());
			for (const socket of this.sockets) socket.destroy();
		});
	}
	async handle(request, response) {
		const url = new URL(request.url ?? "/", "http://gateway");
		const route = routeOf(url.pathname, request.headers, this.options.defaultInstance());
		if (route === "redirect") {
			response.writeHead(302, { location: `${url.pathname}/${url.search}` });
			response.end();
			return;
		}
		if (!route) {
			text(response, 404, "没有这个实例");
			return;
		}
		const ip = request.socket.remoteAddress ?? "";
		const method = request.method ?? "GET";
		const presented = headerOf(request, "x-webui-token") || url.searchParams.get("token") || void 0;
		if (route.path === "/api/set-token") {
			await this.setToken(request, response, presented, ip, url.pathname);
			return;
		}
		if (route.path === "/api/manager" || route.path.startsWith("/api/manager/")) {
			const refusal = this.options.auth.check(presented, ip, method, url.pathname);
			if (refusal) return refuse(response, refusal);
			if (!await this.options.manager?.(request, response, route.path)) json(response, 404, {
				success: false,
				message: "接口不存在"
			});
			return;
		}
		if (this.options.coreUpdate && (route.path === "/api/core-update" || route.path.startsWith("/api/core-update/"))) {
			const refusal = this.options.auth.check(presented, ip, method, url.pathname);
			if (refusal) return refuse(response, refusal);
			if (!await this.options.coreUpdate(request, response, route.path, url.searchParams)) json(response, 404, {
				success: false,
				message: "接口不存在"
			});
			return;
		}
		if (this.options.webuiDir && (method === "GET" || method === "HEAD")) {
			const staticPath = route.prefix ? route.path : url.pathname;
			const extraHeaders = {};
			if (route.prefix && isDocument(request) && this.options.lookup(route.instance)) extraHeaders["set-cookie"] = `${INSTANCE_COOKIE}=${encodeURIComponent(route.instance)}; Path=/; SameSite=Lax`;
			if (this.serveStatic(response, staticPath, method === "HEAD", extraHeaders)) return;
		}
		let authenticated = false;
		if (route.path.startsWith("/api/")) {
			const refusal = this.options.auth.check(presented, ip, method, url.pathname);
			if (refusal) return refuse(response, refusal);
			authenticated = true;
		} else if (route.path.startsWith("/plugin-webui/") || route.path.startsWith("/plugin-assets/")) {
			const secure = request.headers["x-forwarded-proto"] === "https";
			if (this.options.auth.check(cookieOf(request.headers, loginCookieName(request.headers, secure)), ip, method, url.pathname)) {
				response.writeHead(401);
				response.end();
				return;
			}
			authenticated = true;
		} else {
			const secure = request.headers["x-forwarded-proto"] === "https";
			authenticated = this.options.auth.matches(presented ?? cookieOf(request.headers, loginCookieName(request.headers, secure)));
		}
		const target = this.options.lookup(route.instance);
		if (!target) {
			if (route.path.startsWith("/api/")) json(response, 404, {
				success: false,
				message: `没有实例 ${route.instance}`
			});
			else text(response, 404, `没有实例 ${route.instance}`);
			return;
		}
		if (!target.port) {
			unavailable(response, target, route.path);
			return;
		}
		this.forward(request, response, url, route, target.port, authenticated);
	}
	forward(request, response, url, route, port, authenticated) {
		url.searchParams.delete("token");
		const headers = {};
		for (const [name, value] of Object.entries(request.headers)) {
			if (value === void 0 || HOP_BY_HOP.has(name) || name.startsWith("x-llbot-") || name === "x-webui-token") continue;
			if (name === "x-forwarded-for" || name === "x-forwarded-proto" || name === "x-forwarded-host" || name === "x-forwarded-prefix") continue;
			headers[name] = value;
		}
		const cookie = (request.headers.cookie ?? "").split(";").filter((part) => !part.trim().startsWith("webui_token_")).join(";").trim();
		if (cookie) headers.cookie = cookie;
		else delete headers.cookie;
		headers["x-forwarded-for"] = [request.headers["x-forwarded-for"], request.socket.remoteAddress].flat().filter(Boolean).join(", ");
		headers["x-forwarded-proto"] = headerOf(request, "x-forwarded-proto") || "http";
		if (request.headers.host) headers["x-forwarded-host"] = request.headers.host;
		headers[GATEWAY_PREFIX_HEADER] = route.prefix;
		headers[GATEWAY_INSTANCE_HEADER] = route.instance;
		headers[GATEWAY_SECRET_HEADER] = this.options.secret;
		if (authenticated) headers[GATEWAY_AUTH_HEADER] = "ok";
		const upstream = http.request({
			host: "127.0.0.1",
			port,
			method: request.method,
			path: route.path + url.search,
			headers,
			agent: this.agent
		}, (upstreamResponse) => {
			const out = {};
			for (const [name, value] of Object.entries(upstreamResponse.headers)) {
				if (value === void 0 || HOP_BY_HOP.has(name)) continue;
				out[name] = value;
			}
			if (route.prefix && isDocument(request)) {
				const remember = `${INSTANCE_COOKIE}=${encodeURIComponent(route.instance)}; Path=/; SameSite=Lax`;
				const existing = out["set-cookie"];
				out["set-cookie"] = [...Array.isArray(existing) ? existing : existing ? [String(existing)] : [], remember];
				out["cache-control"] = "no-store";
				delete out["last-modified"];
				delete out.etag;
			}
			response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.statusMessage, out);
			if (String(upstreamResponse.headers["content-type"] ?? "").startsWith("text/event-stream")) response.flushHeaders();
			upstreamResponse.pipe(response);
		});
		upstream.on("error", (error) => {
			if (!response.headersSent) {
				if (route.path.startsWith("/api/")) json(response, 502, {
					success: false,
					message: `实例 ${route.instance} 没有响应：${error.message}`
				});
				else text(response, 502, `实例 ${route.instance} 没有响应：${error.message}`);
			} else response.destroy();
		});
		response.once("close", () => {
			if (!response.writableFinished) upstream.destroy();
		});
		request.pipe(upstream);
	}
	async setToken(request, response, presented, ip, url) {
		if (request.method !== "POST") return json(response, 405, {
			success: false,
			message: "只接受 POST"
		});
		if (this.options.auth.getToken()) {
			const refusal = this.options.auth.check(presented, ip, "POST", url);
			if (refusal) return refuse(response, refusal);
		}
		let token;
		try {
			token = JSON.parse(await readBody(request)).token;
		} catch {
			return json(response, 400, {
				success: false,
				message: "请求格式不对"
			});
		}
		if (typeof token !== "string" || !token.trim()) return json(response, 400, {
			success: false,
			message: "Token不能为空"
		});
		this.options.auth.setToken(token);
		json(response, 200, {
			success: true,
			message: "Token设置成功"
		});
	}
	serveStatic(response, pathname, headOnly, extraHeaders = {}) {
		if (pathname.startsWith("/api/") || pathname.startsWith("/plugin-webui/") || pathname.startsWith("/plugin-assets/")) return false;
		const root = path.resolve(this.options.webuiDir);
		let decoded;
		try {
			decoded = decodeURIComponent(pathname);
		} catch {
			return false;
		}
		if (decoded.includes("\0")) return false;
		const relative = decoded === "/" ? "/index.html" : decoded;
		const file = path.resolve(root, "." + relative);
		if (file !== root && !file.startsWith(root + path.sep)) return false;
		let stat;
		try {
			stat = statSync(file);
		} catch {
			return false;
		}
		if (!stat.isFile()) return false;
		const ext = path.extname(file).toLowerCase();
		const isHtml = ext === ".html";
		const isHashedAsset = relative.startsWith("/assets/");
		response.writeHead(200, {
			...extraHeaders,
			"content-type": MIME_TYPES[ext] ?? "application/octet-stream",
			"content-length": stat.size,
			"cache-control": isHtml ? "no-store" : isHashedAsset ? "public, max-age=31536000, immutable" : "public, max-age=3600"
		});
		if (headOnly) {
			response.end();
			return true;
		}
		const stream = createReadStream(file);
		stream.on("error", () => {
			if (!response.headersSent) response.writeHead(500);
			response.destroy();
		});
		stream.pipe(response);
		return true;
	}
};
var MIME_TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".gif": "image/gif",
	".ico": "image/x-icon",
	".woff": "font/woff",
	".woff2": "font/woff2",
	".ttf": "font/ttf",
	".txt": "text/plain; charset=utf-8",
	".map": "application/json; charset=utf-8"
};
function headerOf(request, name) {
	const value = request.headers[name];
	return Array.isArray(value) ? value[0] : value;
}
function isDocument(request) {
	const destination = request.headers["sec-fetch-dest"];
	if (destination) return destination === "document" || destination === "iframe";
	return request.method === "GET" && String(request.headers.accept ?? "").includes("text/html");
}
function refuse(response, refusal) {
	json(response, refusal.status, refusal.body, { "x-webui-auth": refusal.reason });
}
function json(response, status, body, headers = {}) {
	const data = JSON.stringify(body);
	response.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"content-length": Buffer.byteLength(data),
		...headers
	});
	response.end(data);
}
function text(response, status, message) {
	response.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
	response.end(message);
}
var PHASE_TEXT = {
	stopped: "已停止",
	starting: "正在启动",
	running: "正在启动",
	stopping: "正在停止",
	failed: "启动失败"
};
function unavailable(response, target, path) {
	const state = PHASE_TEXT[target.phase];
	if (path.startsWith("/api/")) {
		json(response, 503, {
			success: false,
			message: `实例 ${target.name} ${state}`,
			data: {
				instance: target.name,
				phase: target.phase
			}
		});
		return;
	}
	const waiting = target.phase === "starting" || target.phase === "running";
	const name = escapeHtml(target.name);
	response.writeHead(503, {
		"content-type": "text/html; charset=utf-8",
		"cache-control": "no-store",
		...waiting ? { refresh: "2" } : {}
	});
	response.end(`<!doctype html><meta charset="utf-8"><title>LuckyLillia</title>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;color:#555">
<div style="text-align:center"><h2>实例 ${name} ${state}</h2>
<p>${waiting ? "页面会在实例启动后自动打开" : "请在实例管理中启动它"}</p>
<p style="margin-top:16px"><a href="/" style="color:#ec4899;text-decoration:none;font-weight:500">返回实例管理</a></p></div></body>`);
}
function escapeHtml(value) {
	return value.replace(/[&<>"']/g, (c) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	})[c]);
}
function readBody(request, limit = MAX_JSON_BODY) {
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		request.on("data", (chunk) => {
			size += chunk.length;
			if (size > limit) {
				reject(/* @__PURE__ */ new Error("请求体太大"));
				request.destroy();
				return;
			}
			chunks.push(chunk);
		});
		request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		request.on("error", reject);
	});
}
//#endregion
//#region src/main/manager/registry.ts
var DEFAULT_GATEWAY_HOST = "127.0.0.1";
var DEFAULT_GATEWAY_PORT = 3080;
/**
* The instances of a data directory and the manager's settings. An instance is a directory under
* data/instances/; data/manager.json only adds what the manager needs to know about it.
*/
var Registry = class {
	dataDir;
	log;
	file;
	instancesDir;
	config;
	constructor(dataDir, log) {
		this.dataDir = dataDir;
		this.log = log;
		this.file = path.join(dataDir, "manager.json");
		this.instancesDir = path.join(dataDir, "instances");
	}
	/**
	* Reads data/manager.json, writing it on the first start: the gateway takes the address the default instance's
	* WebUI had, so the WebUI keeps its URL. On a brand-new directory with no instances yet, seeds `default`.
	*/
	load() {
		if (this.config) return this.config;
		let saved;
		const hasFile = existsSync(this.file);
		if (hasFile) try {
			saved = JSON.parse(readFileSync(this.file, "utf8"));
		} catch (error) {
			this.log.warn(`${this.file} 不是有效的 JSON，本次使用默认设置：${error.message}`);
			const disk = this.diskInstances();
			this.config = normalize(void 0, disk, this.legacyGateway());
			return this.config;
		}
		let disk = this.diskInstances();
		if (!hasFile && disk.length === 0) {
			mkdirSync(path.join(this.instancesDir, DEFAULT_INSTANCE), { recursive: true });
			disk = [DEFAULT_INSTANCE];
		}
		this.config = normalize(saved, disk, saved ? void 0 : this.legacyGateway());
		if (!hasFile) {
			this.save();
			this.log.info(`已创建 ${this.file}，WebUI 地址 ${this.config.gateway.host || "0.0.0.0"}:${this.config.gateway.port}`);
		}
		return this.config;
	}
	save() {
		const config = this.load();
		mkdirSync(this.dataDir, { recursive: true });
		const temp = `${this.file}.${process.pid}.tmp`;
		writeFileSync(temp, JSON.stringify(config, null, 2) + "\n");
		try {
			renameSync(temp, this.file);
		} catch (error) {
			rmSync(temp, { force: true });
			throw error;
		}
	}
	/** The default instance name if at least one instance exists, else undefined */
	defaultInstance() {
		const config = this.load();
		const disk = this.diskInstances();
		if (config.defaultInstance && disk.includes(config.defaultInstance)) return config.defaultInstance;
		return disk[0];
	}
	/** Every instance directory on disk: the default instance first, then the rest in name order */
	list() {
		const config = this.load();
		const names = this.diskInstances();
		const primary = config.defaultInstance;
		if (primary && names.includes(primary)) return [primary, ...names.filter((name) => name !== primary)];
		return names;
	}
	exists(name) {
		if (!isValidInstanceName(name)) return false;
		this.load();
		return existsSync(path.join(this.instancesDir, name));
	}
	settings(name) {
		return this.load().instances[name] ?? { autostart: false };
	}
	/** The instances to start with the manager */
	autostart() {
		const known = new Set(this.list());
		return Object.entries(this.load().instances).filter(([name, settings]) => settings.autostart && known.has(name)).map(([name]) => name);
	}
	setAutostart(name, autostart) {
		const config = this.load();
		config.instances[name] = {
			...config.instances[name],
			autostart
		};
		this.save();
	}
	create(name, options = {}) {
		if (!isValidInstanceName(name)) throw new RegistryError(400, INVALID_INSTANCE_NAME);
		if (this.exists(name)) throw new RegistryError(409, `实例 ${name} 已存在`);
		mkdirSync(path.join(this.instancesDir, name), { recursive: true });
		const config = this.load();
		config.instances[name] = { autostart: options.autostart === true };
		if (!config.defaultInstance || !existsSync(path.join(this.instancesDir, config.defaultInstance))) config.defaultInstance = name;
		this.save();
	}
	rename(from, to) {
		if (!isValidInstanceName(from) || !isValidInstanceName(to)) throw new RegistryError(400, INVALID_INSTANCE_NAME);
		if (!this.exists(from)) throw new RegistryError(404, `没有实例 ${from}`);
		if (from === to) return;
		if (this.exists(to)) throw new RegistryError(409, `实例 ${to} 已存在`);
		renameSync(path.join(this.instancesDir, from), path.join(this.instancesDir, to));
		this.cleanStateFiles(from);
		const config = this.load();
		let dirty = false;
		const current = config.instances[from];
		if (current) {
			config.instances[to] = current;
			delete config.instances[from];
			dirty = true;
		}
		if (config.defaultInstance === from) {
			config.defaultInstance = to;
			dirty = true;
		}
		if (dirty) this.save();
	}
	remove(name) {
		if (!isValidInstanceName(name)) throw new RegistryError(400, INVALID_INSTANCE_NAME);
		if (!this.exists(name)) throw new RegistryError(404, `没有实例 ${name}`);
		rmSync(path.join(this.instancesDir, name), {
			recursive: true,
			force: true
		});
		this.cleanStateFiles(name);
		const config = this.load();
		let dirty = false;
		if (name in config.instances) {
			delete config.instances[name];
			dirty = true;
		}
		if (config.defaultInstance === name) {
			config.defaultInstance = this.diskInstances()[0] ?? null;
			dirty = true;
		}
		if (dirty) this.save();
	}
	setGateway(patch) {
		const config = this.load();
		if (patch.host !== void 0) {
			if (typeof patch.host !== "string") throw new RegistryError(400, "监听地址格式不正确");
			config.gateway.host = patch.host.trim();
		}
		if (patch.port !== void 0) {
			if (!isPort(patch.port)) throw new RegistryError(400, "端口必须是 1 到 65535 之间的整数");
			config.gateway.port = patch.port;
		}
		this.save();
		return { ...config.gateway };
	}
	diskInstances() {
		try {
			return readdirSync(this.instancesDir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && isValidInstanceName(entry.name)).map((entry) => entry.name).sort((a, b) => a.localeCompare(b));
		} catch {
			return [];
		}
	}
	cleanStateFiles(name) {
		const stateDir = path.join(this.dataDir, "state", "instances");
		rmSync(path.join(stateDir, `${name}.json`), { force: true });
		rmSync(path.join(stateDir, `${name}.sock`), { force: true });
	}
	/** The address the default instance's WebUI had before the manager, if it had its own settings for it */
	legacyGateway() {
		try {
			const webui = JSON.parse(readFileSync(path.join(this.instancesDir, DEFAULT_INSTANCE, "settings.json"), "utf8"))?.webui;
			if (!webui || typeof webui !== "object") return;
			return {
				...typeof webui.host === "string" ? { host: webui.host } : {},
				...isPort(webui.port) ? { port: webui.port } : {}
			};
		} catch {
			return;
		}
	}
};
var RegistryError = class extends Error {
	status;
	constructor(status, message) {
		super(message);
		this.status = status;
	}
};
function isPort(value) {
	return Number.isInteger(value) && value > 0 && value <= 65535;
}
function normalize(saved, disk, legacy) {
	const gateway = saved?.gateway && typeof saved.gateway === "object" ? saved.gateway : legacy ?? {};
	const instances = {};
	if (saved?.instances && typeof saved.instances === "object") for (const [name, settings] of Object.entries(saved.instances)) {
		if (!isValidInstanceName(name) || !settings || typeof settings !== "object") continue;
		instances[name] = { autostart: settings.autostart === true };
	}
	else {
		const initial = disk.includes("default") ? DEFAULT_INSTANCE : disk[0];
		if (initial) instances[initial] = { autostart: true };
	}
	let defaultInstance;
	if (saved && "defaultInstance" in saved) defaultInstance = typeof saved.defaultInstance === "string" && isValidInstanceName(saved.defaultInstance) ? saved.defaultInstance : null;
	else defaultInstance = disk.includes("default") ? DEFAULT_INSTANCE : disk[0] ?? ("default" in instances ? "default" : null);
	return {
		gateway: {
			host: typeof gateway.host === "string" ? gateway.host : DEFAULT_GATEWAY_HOST,
			port: isPort(gateway.port) ? gateway.port : DEFAULT_GATEWAY_PORT
		},
		defaultInstance,
		instances
	};
}
//#endregion
//#region src/main/manager/api.ts
var INSTANCE_ACTION = /^\/api\/manager\/instances\/([^/]+)\/(start|stop|restart)$/;
var INSTANCE_LOGS = /^\/api\/manager\/instances\/([^/]+)\/logs$/;
var INSTANCE_ITEM = /^\/api\/manager\/instances\/([^/]+)$/;
function isActive(phase) {
	return phase === "starting" || phase === "running" || phase === "stopping";
}
function decodeSegment(raw) {
	try {
		return decodeURIComponent(raw);
	} catch {
		return;
	}
}
async function readJson(request, response) {
	let raw;
	try {
		raw = await readBody(request);
	} catch (error) {
		json(response, 413, {
			success: false,
			message: error.message
		});
		return;
	}
	if (!raw.trim()) return {};
	try {
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			json(response, 400, {
				success: false,
				message: "请求格式不对"
			});
			return;
		}
		return parsed;
	} catch {
		json(response, 400, {
			success: false,
			message: "请求格式不对"
		});
		return;
	}
}
function respondError(response, error) {
	if (error instanceof RegistryError) {
		json(response, error.status, {
			success: false,
			message: error.message
		});
		return;
	}
	json(response, 500, {
		success: false,
		message: error instanceof Error ? error.message : String(error)
	});
}
function createManagerApi(options) {
	const { registry } = options;
	const infoOf = (name) => ({
		...options.statusOf(name),
		autostart: registry.settings(name).autostart,
		isDefault: name === registry.defaultInstance()
	});
	return async (request, response, route) => {
		const method = request.method ?? "GET";
		if (route === "/api/manager/instances" && method === "GET") {
			json(response, 200, {
				success: true,
				data: {
					selected: options.selected(),
					instances: registry.list().map(infoOf)
				}
			});
			return true;
		}
		if (route === "/api/manager/instances" && method === "POST") {
			const body = await readJson(request, response);
			if (!body) return true;
			const name = typeof body.name === "string" ? body.name.trim() : "";
			if (!name) {
				json(response, 400, {
					success: false,
					message: "实例名不能为空"
				});
				return true;
			}
			try {
				registry.create(name, { autostart: body.autostart === true });
			} catch (error) {
				respondError(response, error);
				return true;
			}
			if (body.start === true) options.instance(name).start();
			json(response, 200, {
				success: true,
				data: infoOf(name)
			});
			return true;
		}
		const actionMatch = INSTANCE_ACTION.exec(route);
		if (actionMatch && method === "POST") {
			const name = decodeSegment(actionMatch[1]);
			if (!name || !registry.exists(name)) {
				json(response, 404, {
					success: false,
					message: `没有实例 ${name ?? actionMatch[1]}`
				});
				return true;
			}
			const child = options.instance(name);
			if (actionMatch[2] === "start") child.start();
			else if (actionMatch[2] === "stop") await child.stop();
			else await child.restart();
			json(response, 200, {
				success: true,
				data: infoOf(name)
			});
			return true;
		}
		const logsMatch = INSTANCE_LOGS.exec(route);
		if (logsMatch && method === "GET") {
			const name = decodeSegment(logsMatch[1]);
			if (!name || !registry.exists(name)) {
				json(response, 404, {
					success: false,
					message: `没有实例 ${name ?? logsMatch[1]}`
				});
				return true;
			}
			json(response, 200, {
				success: true,
				data: {
					name,
					lines: options.recentOutput(name)
				}
			});
			return true;
		}
		const itemMatch = INSTANCE_ITEM.exec(route);
		if (itemMatch && (method === "PATCH" || method === "DELETE")) {
			const name = decodeSegment(itemMatch[1]);
			if (!name || !registry.exists(name)) {
				json(response, 404, {
					success: false,
					message: `没有实例 ${name ?? itemMatch[1]}`
				});
				return true;
			}
			if (method === "DELETE") {
				if (await options.isLockedExternal?.(name)) {
					json(response, 409, {
						success: false,
						message: "实例正在其他进程中运行，请先停止后再删除"
					});
					return true;
				}
				if (isActive(options.statusOf(name).phase)) await options.instance(name).stop();
				try {
					registry.remove(name);
					options.onRemoved?.(name);
				} catch (error) {
					respondError(response, error);
					return true;
				}
				json(response, 200, { success: true });
				return true;
			}
			const body = await readJson(request, response);
			if (!body) return true;
			let currentName = name;
			if (body.renameTo !== void 0) {
				if (typeof body.renameTo !== "string") {
					json(response, 400, {
						success: false,
						message: "新实例名格式不对"
					});
					return true;
				}
				const nextName = body.renameTo.trim();
				if (!isValidInstanceName(nextName)) {
					json(response, 400, {
						success: false,
						message: INVALID_INSTANCE_NAME
					});
					return true;
				}
				if (nextName !== name) {
					if (registry.exists(nextName)) {
						json(response, 409, {
							success: false,
							message: `实例 ${nextName} 已存在`
						});
						return true;
					}
					if (await options.isLockedExternal?.(name)) {
						json(response, 409, {
							success: false,
							message: "实例正在其他进程中运行，请先停止后再重命名"
						});
						return true;
					}
					const phase = options.statusOf(name).phase;
					const wasActive = isActive(phase);
					const shouldRestart = phase === "running" || phase === "starting";
					if (wasActive) await options.instance(name).stop();
					try {
						registry.rename(name, nextName);
						options.onRenamed?.(name, nextName);
					} catch (error) {
						if (shouldRestart) options.instance(name).start();
						respondError(response, error);
						return true;
					}
					currentName = nextName;
					if (shouldRestart) options.instance(currentName).start();
				}
			}
			if (body.autostart !== void 0) {
				if (typeof body.autostart !== "boolean") {
					json(response, 400, {
						success: false,
						message: "autostart 必须是布尔值"
					});
					return true;
				}
				registry.setAutostart(currentName, body.autostart);
			}
			json(response, 200, {
				success: true,
				data: infoOf(currentName)
			});
			return true;
		}
		if (route === "/api/manager/gateway" && method === "GET") {
			json(response, 200, {
				success: true,
				data: options.gatewayState()
			});
			return true;
		}
		if (route === "/api/manager/gateway" && (method === "PATCH" || method === "POST")) {
			const body = await readJson(request, response);
			if (!body) return true;
			const before = options.gatewayState();
			const locked = new Set(before.envLocked.map((item) => item.path));
			const patch = {};
			if (body.host !== void 0 && !locked.has("webui.host")) {
				if (typeof body.host !== "string") {
					json(response, 400, {
						success: false,
						message: "监听地址格式不正确"
					});
					return true;
				}
				patch.host = body.host.trim();
			}
			if (body.port !== void 0 && !locked.has("webui.port")) {
				if (typeof body.port !== "number" || !Number.isInteger(body.port) || body.port < 1 || body.port > 65535) {
					json(response, 400, {
						success: false,
						message: "端口必须是 1 到 65535 之间的整数"
					});
					return true;
				}
				patch.port = body.port;
			}
			try {
				if (patch.host !== void 0 || patch.port !== void 0) registry.setGateway(patch);
			} catch (error) {
				respondError(response, error);
				return true;
			}
			const after = options.gatewayState();
			const changed = after.host !== before.host || after.port !== before.port;
			json(response, 200, {
				success: true,
				data: {
					...after,
					restarted: changed
				}
			});
			if (changed) setTimeout(() => options.onGatewayChanged?.(after.host, after.port), 150);
			return true;
		}
		if (route === "/api/manager/network-interfaces" && method === "GET") {
			const isDocker = isDockerEnvironment();
			const addresses = [];
			if (!isDocker) try {
				const interfaces = networkInterfaces();
				for (const name of Object.keys(interfaces)) for (const iface of interfaces[name] ?? []) if (iface.family === "IPv4" && !iface.internal) addresses.push(iface.address);
			} catch {}
			json(response, 200, {
				success: true,
				data: addresses,
				isDocker
			});
			return true;
		}
		return false;
	};
}
//#endregion
//#region src/main/manager/args.ts
/**
* How the arguments llbot.js was given are split between the manager and the instances it runs. The launchers
* (desktop app, CLI, Docker) keep passing what they passed when each process was one instance.
*
* Only the bot's own arguments are known here. Anything else belongs to the plugins (a protocol plugin's login
* mode, `--plugin` to install one) and goes to the instance the launch names, as it did when that was the only one.
*/
/** The manager's own: the WebUI port is the gateway's, the parent is the manager's */
var MANAGER_VALUE = /* @__PURE__ */ new Set([
	"--webui-port",
	"--parent-pid",
	"--instance"
]);
/** The bot's own settings for every instance; `--plugin-dir` takes a value */
var SHARED_VALUE = /* @__PURE__ */ new Set(["--plugin-dir"]);
var SHARED_FLAG = /* @__PURE__ */ new Set([
	"--plugin-hmr",
	"--dev",
	"--debug"
]);
var nameOf = (arg) => arg.startsWith("-") && arg.includes("=") ? arg.slice(0, arg.indexOf("=")) : arg;
/** Whether `arg` at `index` is followed by its value as a separate argument */
var takesNext = (argv, index) => argv[index + 1] !== void 0 && !argv[index + 1].startsWith("-");
function splitArgs(argv) {
	const result = {
		target: [],
		shared: []
	};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === "--") continue;
		const name = nameOf(arg);
		const inline = arg !== name;
		if (MANAGER_VALUE.has(name)) {
			const value = inline ? arg.slice(name.length + 1) : takesNext(argv, i) ? argv[++i] : void 0;
			if (name === "--webui-port" && value !== void 0 && /^\d+$/.test(value) && +value > 0 && +value <= 65535) result.webuiPort = +value;
			continue;
		}
		if (SHARED_FLAG.has(name)) {
			result.shared.push(arg);
			continue;
		}
		if (SHARED_VALUE.has(name)) {
			result.shared.push(arg);
			if (!inline && takesNext(argv, i)) result.shared.push(argv[++i]);
			continue;
		}
		result.target.push(arg);
		if (!inline && takesNext(argv, i)) result.target.push(argv[++i]);
	}
	return result;
}
//#endregion
//#region src/main/manager/auth.ts
var hashPassword = (password) => createHash("sha256").update(password).digest("hex");
var FAILURES_BEFORE_LOCK = 4;
var LOCK_TIME = 36e5;
/**
* The WebUI login of all instances, checked once in the gateway. Same protocol as an instance's own login had
* (BE/auth.ts): the browser presents sha256(password); refusals carry X-Webui-Auth; four wrong passwords in a row
* lock it for an hour, whatever the address.
*/
var GatewayAuth = class {
	options;
	token = "";
	mtimeMs = -1;
	failures = 0;
	lockedUntil = 0;
	constructor(options) {
		this.options = options;
	}
	/** The password; re-read when the file changed (the desktop app or a hand edit may reset it) */
	getToken() {
		let mtimeMs;
		try {
			mtimeMs = statSync(this.options.file).mtimeMs;
		} catch {
			return this.token;
		}
		if (mtimeMs !== this.mtimeMs) {
			this.token = readFileSync(this.options.file, "utf8").trim();
			this.mtimeMs = mtimeMs;
		}
		return this.token;
	}
	setToken(token) {
		mkdirSync(path.dirname(this.options.file), { recursive: true });
		writeFileSync(this.options.file, token.trim(), "utf8");
		this.token = token.trim();
		this.mtimeMs = statSync(this.options.file).mtimeMs;
	}
	/** Whether `presented` is the password, without counting a wrong one: for requests that only pass it along */
	matches(presented) {
		const token = this.getToken();
		return !!token && !!presented && safeEqual(presented, hashPassword(token));
	}
	/** Checks a request's password, a wrong one counting towards the lock; undefined when it may pass */
	check(presented, ip, method, url) {
		const token = this.getToken();
		if (!token) {
			this.access(ip, method, url, 401, "未设置密码");
			return {
				status: 401,
				reason: "unset",
				body: {
					success: false,
					message: "请先设置WebUI密码"
				}
			};
		}
		const now = this.options.now?.() ?? Date.now();
		if (this.lockedUntil) {
			if (now < this.lockedUntil) {
				const remainingMinutes = Math.ceil((this.lockedUntil - now) / 6e4);
				this.access(ip, method, url, 403, `账户锁定中，剩余${remainingMinutes}分钟`);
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
			this.failures = 0;
			this.lockedUntil = 0;
		}
		if (!presented) return {
			status: 403,
			reason: "required",
			body: {
				success: false,
				message: "请输入密码"
			}
		};
		if (!safeEqual(presented, hashPassword(token))) {
			this.failures++;
			if (this.failures >= FAILURES_BEFORE_LOCK) {
				this.lockedUntil = now + LOCK_TIME;
				this.access(ip, method, url, 403, `密码连续错误${FAILURES_BEFORE_LOCK}次，账户锁定1小时`);
				return {
					status: 403,
					reason: "locked",
					body: {
						success: false,
						message: `密码连续错误${FAILURES_BEFORE_LOCK}次，账户已被锁定1小时`,
						locked: true,
						remainingMinutes: 60
					}
				};
			}
			const remainingAttempts = FAILURES_BEFORE_LOCK - this.failures;
			this.access(ip, method, url, 403, `Token验证失败，剩余${remainingAttempts}次尝试`);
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
		if (this.failures > 0) {
			this.access(ip, method, url, 200, "登录成功，重置失败计数");
			this.failures = 0;
			this.lockedUntil = 0;
		}
		this.access(ip, method, url, 200);
	}
	access(ip, method, url, status, message) {
		if (!this.options.accessLog) return;
		try {
			appendFileSync(this.options.accessLog, `${(/* @__PURE__ */ new Date()).toISOString()} | IP: ${ip} | ${method} ${url} | Status: ${status}${message ? ` | ${message}` : ""}\n`);
		} catch (error) {
			this.options.log?.warn(`写入访问日志失败：${error.message}`);
		}
	}
};
function safeEqual(a, b) {
	const left = Buffer.from(a);
	const right = Buffer.from(b);
	return left.length === right.length && timingSafeEqual(left, right);
}
//#endregion
//#region src/main/manager/coreUpdateHandler.ts
var import_dist = /* @__PURE__ */ __toESM(require_dist(), 1);
var RESUME_FILE = "resume-instances.json";
function readPluginsEntries(instancesDir, preferred) {
	const result = [];
	for (const name of [...new Set(preferred)]) {
		const file = path.join(instancesDir, name, "plugins.json");
		if (!existsSync(file)) continue;
		try {
			const parsed = import_dist.default.parse(readFileSync(file, "utf8"));
			if (Array.isArray(parsed?.entries)) return parsed.entries;
		} catch {}
	}
	return result;
}
/** Reads `builtin:market` settings configured in the selected or default instance, normalized with defaults */
function managerMarketSettings(instancesDir, preferred) {
	const entry = readPluginsEntries(instancesDir, preferred).find((item) => item?.id === "builtin:market" || item?.name === "builtin:market");
	if (entry?.config && typeof entry.config === "object") try {
		const raw = entry.config;
		return new MarketSchema(marketSettings.normalize?.(raw) ?? raw);
	} catch {}
	return new MarketSchema(void 0);
}
/** Reads configured `githubMirrors` on `builtin:market` in the selected or default instance */
function managerGithubMirrors(instancesDir, preferred) {
	return managerMarketSettings(instancesDir, preferred).githubMirrors ?? DEFAULT_GITHUB_MIRRORS;
}
/** Builds a fetch function honoring `builtin:proxy` if enabled in the selected or default instance */
function createManagerFetch(instancesDir, preferred) {
	const agents = /* @__PURE__ */ new Map();
	const proxyAddress = () => {
		const entry = readPluginsEntries(instancesDir, preferred()).find((item) => item?.id === "builtin:proxy" || item?.name === "builtin:proxy");
		if (!entry || entry.disabled || !entry.config || typeof entry.config !== "object") return "";
		const addr = (proxySettings.normalize?.(entry.config) ?? entry.config).proxyAgent ?? "";
		if (!addr || proxyUrlProblem(addr)) return "";
		try {
			const parsed = new URL(addr);
			if (!parsed.hostname) return "";
			decodeURIComponent(parsed.username);
			decodeURIComponent(parsed.password);
			return addr;
		} catch {
			return "";
		}
	};
	return {
		fetch: (url, init) => {
			const address = proxyAddress();
			if (!address) return globalThis.fetch(url, init);
			let agent = agents.get(address);
			if (!agent) agents.set(address, agent = new ProxyAgent(address));
			return globalThis.fetch(url, {
				...init,
				dispatcher: agent
			});
		},
		close() {
			for (const agent of agents.values()) agent.close().catch(() => {});
			agents.clear();
		}
	};
}
/** Reads custom npm registries configured on `builtin:market` in the selected or default instance, if any */
function managerRegistries(instancesDir, preferred, fetch) {
	return new Registries(registriesOf(managerMarketSettings(instancesDir, preferred)), fetch);
}
/** Saves the instances running before a core-update restart so the new manager brings them right back */
function saveResumeInstances(stateDir, names) {
	const valid = [...new Set(names)].filter(isValidInstanceName);
	if (!valid.length) return;
	try {
		mkdirSync(stateDir, { recursive: true });
		writeFileSync(path.join(stateDir, RESUME_FILE), JSON.stringify(valid));
	} catch {}
}
/** Reads and deletes the one-shot resume list written before a core-update restart */
function consumeResumeInstances(stateDir) {
	const file = path.join(stateDir, RESUME_FILE);
	if (!existsSync(file)) return [];
	try {
		const parsed = JSON.parse(readFileSync(file, "utf8"));
		return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string" && isValidInstanceName(v)) : [];
	} catch {
		return [];
	} finally {
		rmSync(file, { force: true });
	}
}
/** Serves `/api/core-update/*` directly from the manager gateway with the same contract as coreUpdate.ts */
function createCoreUpdateHandler(updater) {
	const respond = async (response, task) => {
		try {
			json(response, 200, {
				success: true,
				data: await task()
			});
		} catch (error) {
			json(response, error instanceof CoreUpdateError ? error.status : 500, {
				success: false,
				message: error instanceof Error ? error.message : String(error)
			});
		}
	};
	return async (request, response, route, query) => {
		const method = request.method ?? "GET";
		if (route === "/api/core-update/status" && method === "GET") {
			await respond(response, async () => updater.status());
			return true;
		}
		if (route === "/api/core-update/check" && method === "POST") {
			await respond(response, () => updater.check());
			return true;
		}
		if (route === "/api/core-update/update" && method === "POST") {
			let version = "";
			try {
				const raw = await readBody(request);
				if (raw.trim()) {
					const body = JSON.parse(raw);
					version = String(body?.version ?? "");
				}
			} catch {
				json(response, 400, {
					success: false,
					message: "请求格式不对"
				});
				return true;
			}
			await respond(response, () => updater.update(version));
			return true;
		}
		if (route === "/api/core-update/release-notes" && method === "GET") {
			const version = query.get("version") ?? updater.status().latest ?? "";
			await respond(response, () => updater.releaseNotes(version));
			return true;
		}
		return false;
	};
}
//#endregion
//#region src/main/manager/instance.ts
var RESTART_WINDOW = 6e4;
var MAX_BACKOFF = 3e4;
var LOG_LINES = 300;
/**
* One instance: llbot-core.js forked with an IPC channel. Started again when it asks for a restart (after an update
* of its plugins) or crashes, with backoff; marked failed when it keeps crashing.
*/
var InstanceProcess = class {
	name;
	options;
	child;
	phase = "stopped";
	webuiPort;
	exitCode;
	error;
	startedAt;
	crashes = [];
	retry;
	exited;
	lines = [];
	constructor(name, options) {
		this.name = name;
		this.options = options;
	}
	status() {
		return {
			name: this.name,
			phase: this.phase,
			...this.child?.pid ? { pid: this.child.pid } : {},
			...this.webuiPort ? { webuiPort: this.webuiPort } : {},
			...this.exitCode !== void 0 ? { exitCode: this.exitCode } : {},
			...this.error ? { error: this.error } : {},
			...this.startedAt ? { startedAt: this.startedAt } : {}
		};
	}
	/** The last lines of its output, for the WebUI when it failed to start */
	recentOutput() {
		return [...this.lines];
	}
	get running() {
		return this.phase === "starting" || this.phase === "running";
	}
	start() {
		if (this.child || this.phase === "stopping") return;
		clearTimeout(this.retry);
		this.retry = void 0;
		this.error = void 0;
		this.crashes = this.phase === "failed" ? [] : this.crashes;
		this.spawn();
	}
	/** Asks it to shut down cleanly; kills it when it has not exited after the stop timeout */
	async stop(timeout = this.options.stopTimeout ?? 25e3) {
		clearTimeout(this.retry);
		this.retry = void 0;
		const child = this.child;
		if (!child) {
			if (this.phase !== "stopped") this.set("stopped");
			return;
		}
		if (this.phase !== "stopping") {
			this.set("stopping");
			this.send({ type: "shutdown" });
		}
		const timer = setTimeout(() => {
			this.options.log?.(`实例 ${this.name} 在 ${Math.round(timeout / 1e3)} 秒内没有退出，强制结束`);
			child.kill("SIGKILL");
		}, timeout);
		try {
			await this.exited;
		} finally {
			clearTimeout(timer);
		}
	}
	async restart() {
		await this.stop();
		this.start();
	}
	/** Sends an IPC message to the running child; returns false if no connected child exists */
	sendMessage(message) {
		const child = this.child;
		if (!child?.connected) return false;
		child.send(message, () => {});
		return true;
	}
	spawn() {
		this.webuiPort = void 0;
		this.exitCode = void 0;
		this.startedAt = Date.now();
		const env = {
			...this.options.env ?? process.env,
			[MANAGED_ENV]: "1",
			[SUPERVISED_ENV]: "1",
			[GATEWAY_SECRET_ENV]: this.options.secret,
			LLBOT_WEBUI_HOST: "127.0.0.1",
			LLBOT_WEBUI_PORT: "0"
		};
		delete env.LLBOT_INSTANCE;
		if (env.FORCE_COLOR === void 0 && process.stdout.isTTY) env.FORCE_COLOR = "1";
		const child = fork(this.options.core, [
			...this.options.args(),
			"--instance",
			this.name,
			`--parent-pid=${process.pid}`
		], {
			execArgv: [...this.options.execArgv ?? process.execArgv],
			env,
			stdio: [
				"ignore",
				"pipe",
				"pipe",
				"ipc"
			]
		});
		this.child = child;
		this.set("starting");
		this.pipe(child.stdout, "stdout");
		this.pipe(child.stderr, "stderr");
		child.on("message", (message) => {
			if (!isInstanceMessage(message) || child !== this.child) return;
			if (message.type === "webui") {
				this.webuiPort = message.port;
				if (this.phase === "starting") this.set("running");
				else this.options.onChange?.(this.status());
			} else this.options.onMessage?.(this.name, message);
		});
		let resolveExit;
		this.exited = new Promise((resolve) => {
			resolveExit = resolve;
		});
		child.once("error", (error) => {
			this.options.log?.(`无法启动实例 ${this.name}：${error.message}`);
		});
		child.once("exit", (code, signal) => {
			this.child = void 0;
			this.webuiPort = void 0;
			this.exitCode = code;
			this.options.onExit?.(this.name);
			resolveExit();
			this.exitedWith(code, signal);
		});
	}
	exitedWith(code, signal) {
		if (this.phase === "stopping") {
			this.set("stopped");
			return;
		}
		if (code === 75) {
			if (this.countCrash()) this.spawn();
			return;
		}
		if (code === 0) {
			this.set("stopped");
			return;
		}
		if (!this.countCrash()) return;
		const attempt = this.crashes.length;
		const delay = Math.min(1e3 * 2 ** (attempt - 1), MAX_BACKOFF);
		this.options.log?.(`实例 ${this.name} 意外退出（${code ?? signal}），${Math.round(delay / 1e3)} 秒后重启`);
		this.set("starting");
		this.retry = setTimeout(() => {
			this.retry = void 0;
			if (this.phase === "starting" && !this.child) this.spawn();
		}, delay);
	}
	/** Counts a restart; false, marking it failed, when there were too many within a minute */
	countCrash() {
		const now = Date.now();
		this.crashes = this.crashes.filter((time) => now - time < RESTART_WINDOW);
		this.crashes.push(now);
		if (this.crashes.length > (this.options.maxRestarts ?? 5)) {
			this.error = `一分钟内退出了 ${this.crashes.length} 次，已停止自动重启`;
			this.options.log?.(`实例 ${this.name} ${this.error}`);
			this.set("failed");
			return false;
		}
		return true;
	}
	send(message) {
		const child = this.child;
		if (!child?.connected) {
			child?.kill("SIGTERM");
			return;
		}
		child.send(message, (error) => {
			if (error) child.kill("SIGTERM");
		});
	}
	set(phase) {
		this.phase = phase;
		this.options.onChange?.(this.status());
	}
	pipe(stream, kind) {
		if (!stream) return;
		let rest = "";
		const emit = (line) => {
			this.lines.push(line);
			if (this.lines.length > LOG_LINES) this.lines.splice(0, this.lines.length - LOG_LINES);
			this.options.output?.(this.name, line, kind);
		};
		stream.setEncoding?.("utf8");
		stream.on("data", (chunk) => {
			const parts = (rest + chunk).split("\n");
			rest = parts.pop() ?? "";
			for (const part of parts) emit(part.endsWith("\r") ? part.slice(0, -1) : part);
		});
		stream.on("end", () => {
			if (rest) emit(rest);
			rest = "";
		});
	}
};
//#endregion
//#region src/main/manager/packageCoordinator.ts
var DEFAULT_TIMEOUT = 3e4;
/**
* Coordinates shared plugin directory changes across all managed child instances directly over Node IPC,
* replacing tmp peer files and loopback TCP discovery for managed processes.
*/
var PackageCoordinator = class {
	options;
	peers = /* @__PURE__ */ new Map();
	pending = /* @__PURE__ */ new Map();
	timeoutMs;
	constructor(options) {
		this.options = options;
		this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT;
	}
	onMessage(instance, message) {
		switch (message.type) {
			case "pkg:register":
				this.peers.set(instance, {
					instance,
					peerId: message.id,
					roots: new Set(message.roots)
				});
				return;
			case "pkg:unregister": {
				const current = this.peers.get(instance);
				if (current && current.peerId === message.id) {
					this.peers.delete(instance);
					this.failPendingFor(instance, `${instance} 已注销插件协调`);
				}
				return;
			}
			case "pkg:rpc-result": {
				const call = this.pending.get(message.reqId);
				if (!call) return;
				this.pending.delete(message.reqId);
				clearTimeout(call.timer);
				if (message.error !== void 0) call.reject(new Error(message.error));
				else call.resolve(message.value);
				return;
			}
			case "pkg:broadcast":
				this.broadcast(instance, message);
				return;
		}
	}
	/** Called when a managed child process exits or disconnects */
	onExit(instance) {
		this.peers.delete(instance);
		this.failPendingFor(instance, `${instance} 在插件协调期间断开连接`);
	}
	/** Snapshot of registered peer instances sharing a canonical root (for diagnostics/tests) */
	registeredFor(root) {
		return [...this.peers.values()].filter((peer) => peer.roots.has(root)).map((peer) => peer.instance);
	}
	async broadcast(sender, message) {
		const targets = [...this.peers.values()].filter((peer) => peer.instance !== sender && peer.peerId !== message.senderId && peer.roots.has(message.root));
		if (targets.length === 0) {
			this.options.send(sender, {
				type: "pkg:broadcast-result",
				reqId: message.reqId,
				results: []
			});
			return;
		}
		if (message.action === "prepare") {
			const failed = (await Promise.allSettled(targets.map((target) => this.call(target.instance, "prepare", message.change)))).find((result) => result.status === "rejected");
			if (failed) this.options.send(sender, {
				type: "pkg:broadcast-result",
				reqId: message.reqId,
				error: failed.reason instanceof Error ? failed.reason.message : String(failed.reason)
			});
			else this.options.send(sender, {
				type: "pkg:broadcast-result",
				reqId: message.reqId,
				results: []
			});
			return;
		}
		const results = await Promise.all(targets.map(async (target) => {
			try {
				return await this.call(target.instance, "finish", message.change, message.applied);
			} catch (error) {
				return {
					instance: target.instance,
					pid: this.options.pidOf?.(target.instance) ?? 0,
					status: "failed",
					reason: error instanceof Error ? error.message : String(error)
				};
			}
		}));
		this.options.send(sender, {
			type: "pkg:broadcast-result",
			reqId: message.reqId,
			results
		});
	}
	call(target, action, change, applied) {
		const reqId = randomUUID();
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(reqId);
				reject(/* @__PURE__ */ new Error(`${target} 未响应插件协调请求`));
			}, this.timeoutMs);
			timer.unref?.();
			this.pending.set(reqId, {
				target,
				timer,
				resolve,
				reject
			});
			if (!this.options.send(target, {
				type: "pkg:rpc",
				reqId,
				action,
				change,
				applied
			})) {
				this.pending.delete(reqId);
				clearTimeout(timer);
				reject(/* @__PURE__ */ new Error(`${target} 在插件协调期间断开连接`));
			}
		});
	}
	failPendingFor(instance, reason) {
		for (const [reqId, call] of this.pending) {
			if (call.target !== instance) continue;
			this.pending.delete(reqId);
			clearTimeout(call.timer);
			call.reject(new Error(reason));
		}
	}
};
//#endregion
//#region src/main/manager/index.ts
/**
* llbot-manager.js: runs every instance of this data directory as a child (llbot-core.js --instance <name>) and
* serves their WebUIs on one address with one login. llbot.js, the supervisor every launcher runs, starts this and
* starts it again when it asks for a restart.
*/
var time = () => (/* @__PURE__ */ new Date()).toLocaleTimeString("zh-CN", { hour12: false });
var log = {
	info: (message) => console.log(`${time()} [manager] ${message}`),
	warn: (message) => console.warn(`${time()} [manager] ${message}`),
	error: (message) => console.error(`${time()} [manager] ${message}`)
};
/** llbot-core.js next to this bundle; the source entry when run from the source tree with tsx */
function coreEntry() {
	const bundled = path.join(import.meta.dirname, "llbot-core.js");
	return existsSync(bundled) ? bundled : path.join(import.meta.dirname, "..", "main.ts");
}
/** Built WebUI assets next to this bundle, or in dist/webui when run from the source tree */
function webuiDistDir() {
	for (const candidate of [path.join(import.meta.dirname, "webui"), path.join(import.meta.dirname, "../../../dist/webui")]) if (existsSync(path.join(candidate, "index.html"))) return candidate;
}
function displayUrl(host, port) {
	return `http://${!host || host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host}:${port}/`;
}
async function main() {
	const argv = process.argv.slice(2);
	const args = splitArgs(argv);
	let release;
	try {
		release = await lockManager();
	} catch (error) {
		log.error(error.message);
		process.exit(1);
	}
	for (const dir of [LOG_DIR]) mkdirSync(dir, { recursive: true });
	migrateToInstances({
		info: (...parts) => log.info(parts.join(" ")),
		warn: (...parts) => log.warn(parts.join(" "))
	});
	const registry = new Registry(DATA_DIR, log);
	registry.load();
	let explicitTarget;
	try {
		const choice = resolveInstance(argv, process.env);
		if (choice.reason !== "默认实例") explicitTarget = choice.name;
	} catch (error) {
		log.error(error.message);
		process.exit(1);
	}
	let target = explicitTarget ?? registry.defaultInstance();
	const secret = randomBytes(32).toString("hex");
	const core = coreEntry();
	const instances = /* @__PURE__ */ new Map();
	const running = () => [...instances.values()].filter((instance) => instance.running).length;
	const statusOf = (name) => instances.get(name)?.status() ?? {
		name,
		phase: "stopped"
	};
	const coordinator = new PackageCoordinator({
		send: (name, message) => instances.get(name)?.sendMessage(message) ?? false,
		pidOf: (name) => instances.get(name)?.status().pid
	});
	const instance = (name) => {
		let existing = instances.get(name);
		if (existing) return existing;
		existing = new InstanceProcess(name, {
			core,
			args: () => name === target ? [...args.shared, ...args.target] : args.shared,
			secret,
			output: (from, line, stream) => {
				const out = running() > 1 ? `[${from}] ${line}` : line;
				(stream === "stderr" ? process.stderr : process.stdout).write(out + "\n");
			},
			onChange: (status) => {
				if (status.phase === "running") log.info(`实例 ${name} 已就绪`);
				else if (status.phase === "stopped") log.info(`实例 ${name} 已停止`);
			},
			onMessage: (from, message) => coordinator.onMessage(from, message),
			onExit: (from) => coordinator.onExit(from),
			log: log.info
		});
		instances.set(name, existing);
		return existing;
	};
	migrateWebuiToken({
		info: (...parts) => log.info(parts.join(" ")),
		warn: (...parts) => log.warn(parts.join(" "))
	}, target);
	const auth = new GatewayAuth({
		file: configPaths.webuiToken(),
		accessLog: path.join(LOG_DIR, "webui_access.log"),
		log
	});
	const envHost = process.env.LLBOT_WEBUI_HOST;
	const rawEnvPort = Number(process.env.LLBOT_WEBUI_PORT);
	const envPort = Number.isInteger(rawEnvPort) && rawEnvPort > 0 && rawEnvPort <= 65535 ? rawEnvPort : void 0;
	const envLocked = [...envHost !== void 0 ? [{
		path: "webui.host",
		by: "LLBOT_WEBUI_HOST"
	}] : [], ...args.webuiPort !== void 0 ? [{
		path: "webui.port",
		by: "--webui-port"
	}] : envPort !== void 0 ? [{
		path: "webui.port",
		by: "LLBOT_WEBUI_PORT"
	}] : []];
	const effectiveHost = () => envHost ?? registry.load().gateway.host;
	const effectivePort = () => args.webuiPort ?? envPort ?? registry.load().gateway.port;
	let listening = effectivePort();
	let boundHost = effectiveHost();
	let rebinding = Promise.resolve();
	const gatewayState = () => ({
		host: effectiveHost(),
		port: effectivePort(),
		listening,
		envLocked
	});
	const managedRunningNames = () => [...instances.values()].filter((child) => child.running).map((child) => child.name);
	let stopping = false;
	let stopAutoCheck;
	let stoppedForUpdate = [];
	const shutdown = async (code = 0) => {
		if (stopping) {
			for (const child of instances.values()) child.stop(0);
			process.exit(code);
		}
		stopping = true;
		stopAutoCheck?.();
		if (running()) log.info("正在停止所有实例");
		await Promise.allSettled([...instances.values()].map((child) => child.stop(25e3)));
		await gateway.close().catch(() => {});
		outbound.close();
		release();
		process.exit(code);
	};
	const preferredInstances = () => [target, registry.defaultInstance()].filter((x) => Boolean(x));
	const outbound = createManagerFetch(registry.instancesDir, preferredInstances);
	const installDir = installDirOf(import.meta.dirname);
	const updater = new CoreUpdater({
		installDir,
		registry: () => managerRegistries(registry.instancesDir, preferredInstances(), outbound.fetch),
		githubMirrors: () => managerGithubMirrors(registry.instancesDir, preferredInstances()),
		fetch: outbound.fetch,
		blocker: () => updateBlocker(installDir, {
			supervised: isSupervised(),
			ignoreInstances: managedRunningNames()
		}),
		beforeReplace: async () => {
			stoppedForUpdate = managedRunningNames();
			if (stoppedForUpdate.length) {
				log.info(`正在停止所有实例以安装更新：${stoppedForUpdate.join("、")}`);
				await Promise.allSettled(stoppedForUpdate.map((name) => instances.get(name)?.stop(25e3)));
			}
		},
		onReplaceFailed: async () => {
			for (const name of stoppedForUpdate) if (registry.exists(name)) instance(name).start();
			stoppedForUpdate = [];
		},
		restart: () => {
			if (!isSupervised()) return false;
			saveResumeInstances(STATE_DIR, stoppedForUpdate);
			shutdown(75);
			return true;
		},
		log
	});
	const gateway = new Gateway({
		auth,
		secret,
		lookup: (name) => {
			if (!instances.has(name) && !registry.exists(name)) return void 0;
			const status = statusOf(name);
			return {
				name,
				phase: status.phase,
				port: status.webuiPort
			};
		},
		defaultInstance: () => target ?? registry.defaultInstance() ?? "",
		manager: createManagerApi({
			registry,
			selected: () => target ?? registry.defaultInstance() ?? "",
			statusOf,
			recentOutput: (name) => instances.get(name)?.recentOutput() ?? [],
			instance,
			isLockedExternal: async (name) => !instances.get(name)?.running && (await runningInstances()).includes(name),
			onRenamed: (from, to) => {
				instances.delete(from);
				if (target === from) target = to;
			},
			onRemoved: (name) => {
				instances.delete(name);
				if (target === name) target = registry.defaultInstance();
			},
			gatewayState,
			onGatewayChanged: (nextHost, nextPort) => {
				rebinding = rebinding.then(async () => {
					const previousHost = boundHost;
					const previousPort = listening;
					try {
						listening = await gateway.rebind(nextHost, nextPort);
						boundHost = nextHost;
						log.info(`Webui 服务器已重启 ${nextHost || "0.0.0.0"}:${listening}`);
						log.info(`所有实例共用这个 WebUI 地址：${displayUrl(nextHost, listening)}`);
					} catch (error) {
						log.error(`WebUI 无法改到 ${nextHost || "0.0.0.0"}:${nextPort}：${error.message}，恢复原监听地址`);
						try {
							listening = await gateway.rebind(previousHost, previousPort);
							boundHost = previousHost;
						} catch (recoverError) {
							log.error(`恢复原监听地址失败：${recoverError.message}`);
						}
					}
				});
			}
		}),
		coreUpdate: createCoreUpdateHandler(updater),
		webuiDir: webuiDistDir(),
		log
	});
	try {
		listening = await gateway.listen(boundHost, effectivePort());
	} catch (error) {
		log.error(`WebUI 无法监听 ${boundHost || "0.0.0.0"}:${effectivePort()}：${error.message}`);
		release();
		process.exit(1);
	}
	log.info(`Webui 服务器已启动 ${boundHost || "0.0.0.0"}:${listening}`);
	log.info(`所有实例共用这个 WebUI 地址：${displayUrl(boundHost, listening)}`);
	updater.cleanup().catch((error) => log.warn(error instanceof Error ? error.message : String(error)));
	stopAutoCheck = scheduleAutoCheck(updater, { log });
	const resumed = consumeResumeInstances(STATE_DIR).filter((name) => registry.exists(name));
	const autostart = [.../* @__PURE__ */ new Set([
		...explicitTarget ? [explicitTarget] : [],
		...registry.autostart(),
		...resumed
	])];
	for (const name of autostart) instance(name).start();
	if (autostart.length === 0) log.info(registry.list().length === 0 ? "当前还没有实例，请在 WebUI 的「实例管理」中新建实例" : "没有设为自启的实例，可在 WebUI 的「实例管理」中手动启动");
	process.on("SIGINT", () => void shutdown());
	process.on("SIGTERM", () => void shutdown());
	if (process.platform !== "win32") process.on("SIGHUP", () => void shutdown());
	const parent = parentPidOf(argv);
	if (!Number.isNaN(parent) && parent !== process.pid) {
		const timer = setInterval(() => {
			try {
				process.kill(parent, 0);
			} catch (error) {
				if (error.code !== "ESRCH") return;
				clearInterval(timer);
				shutdown();
			}
		}, 1e3);
		timer.unref();
	}
}
main().catch((error) => {
	log.error(error instanceof Error ? error.stack ?? error.message : String(error));
	process.exit(1);
});
//#endregion
export {};

//# sourceMappingURL=llbot-manager.js.map