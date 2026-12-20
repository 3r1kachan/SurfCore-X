import { existsSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
//#region node_modules/compare-versions/lib/esm/utils.js
var semver = /^[v^~<>=]*?(\d+)(?:\.([x*]|\d+)(?:\.([x*]|\d+)(?:\.([x*]|\d+))?(?:-([\da-z\-]+(?:\.[\da-z\-]+)*))?(?:\+[\da-z\-]+(?:\.[\da-z\-]+)*)?)?)?$/i;
var validateAndParse = (version) => {
	if (typeof version !== "string") throw new TypeError("Invalid argument expected string");
	const match = version.match(semver);
	if (!match) throw new Error(`Invalid argument not valid semver ('${version}' received)`);
	match.shift();
	return match;
};
var isWildcard = (s) => s === "*" || s === "x" || s === "X";
var tryParse = (v) => {
	const n = parseInt(v, 10);
	return isNaN(n) ? v : n;
};
var forceType = (a, b) => typeof a !== typeof b ? [String(a), String(b)] : [a, b];
var compareStrings = (a, b) => {
	if (isWildcard(a) || isWildcard(b)) return 0;
	const [ap, bp] = forceType(tryParse(a), tryParse(b));
	if (ap > bp) return 1;
	if (ap < bp) return -1;
	return 0;
};
var compareSegments = (a, b) => {
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		const r = compareStrings(a[i] || "0", b[i] || "0");
		if (r !== 0) return r;
	}
	return 0;
};
//#endregion
//#region node_modules/compare-versions/lib/esm/compareVersions.js
/**
* Compare [semver](https://semver.org/) version strings to find greater, equal or lesser.
* This library supports the full semver specification, including comparing versions with different number of digits like `1.0.0`, `1.0`, `1`, and pre-release versions like `1.0.0-alpha`.
* @param v1 - First version to compare
* @param v2 - Second version to compare
* @returns Numeric value compatible with the [Array.sort(fn) interface](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/sort#Parameters).
*/
var compareVersions = (v1, v2) => {
	const n1 = validateAndParse(v1);
	const n2 = validateAndParse(v2);
	const p1 = n1.pop();
	const p2 = n2.pop();
	const r = compareSegments(n1, n2);
	if (r !== 0) return r;
	if (p1 && p2) return compareSegments(p1.split("."), p2.split("."));
	else if (p1 || p2) return p1 ? -1 : 1;
	return 0;
};
//#endregion
//#region node_modules/compare-versions/lib/esm/compare.js
/**
* Compare [semver](https://semver.org/) version strings using the specified operator.
*
* @param v1 First version to compare
* @param v2 Second version to compare
* @param operator Allowed arithmetic operator to use
* @returns `true` if the comparison between the firstVersion and the secondVersion satisfies the operator, `false` otherwise.
*
* @example
* ```
* compare('10.1.8', '10.0.4', '>'); // return true
* compare('10.0.1', '10.0.1', '='); // return true
* compare('10.1.1', '10.2.2', '<'); // return true
* compare('10.1.1', '10.2.2', '<='); // return true
* compare('10.1.1', '10.2.2', '>='); // return false
* ```
*/
var compare = (v1, v2, operator) => {
	assertValidOperator(operator);
	const res = compareVersions(v1, v2);
	return operatorResMap[operator].includes(res);
};
var operatorResMap = {
	">": [1],
	">=": [0, 1],
	"=": [0],
	"<=": [-1, 0],
	"<": [-1],
	"!=": [-1, 1]
};
var allowedOperators = Object.keys(operatorResMap);
var assertValidOperator = (op) => {
	if (typeof op !== "string") throw new TypeError(`Invalid operator type, expected string but got ${typeof op}`);
	if (allowedOperators.indexOf(op) === -1) throw new Error(`Invalid operator, expected one of ${allowedOperators.join("|")}`);
};
//#endregion
//#region node_modules/compare-versions/lib/esm/satisfies.js
/**
* Match [npm semver](https://docs.npmjs.com/cli/v6/using-npm/semver) version range.
*
* @param version Version number to match
* @param range Range pattern for version
* @returns `true` if the version number is within the range, `false` otherwise.
*
* @example
* ```
* satisfies('1.1.0', '^1.0.0'); // return true
* satisfies('1.1.0', '~1.0.0'); // return false
* ```
*/
var satisfies = (version, range) => {
	range = range.replace(/([><=]+)\s+/g, "$1");
	if (range.includes("||")) return range.split("||").some((r) => satisfies(version, r));
	else if (range.includes(" - ")) {
		const [a, b] = range.split(" - ", 2);
		return satisfies(version, `>=${a} <=${b}`);
	} else if (range.includes(" ")) return range.trim().replace(/\s{2,}/g, " ").split(" ").every((r) => satisfies(version, r));
	const m = range.match(/^([<>=~^]+)/);
	const op = m ? m[1] : "=";
	if (op !== "^" && op !== "~") return compare(version, range, op);
	const [v1, v2, v3, , vp] = validateAndParse(version);
	const [r1, r2, r3, , rp] = validateAndParse(range);
	const v = [
		v1,
		v2,
		v3
	];
	const r = [
		r1,
		r2 !== null && r2 !== void 0 ? r2 : "x",
		r3 !== null && r3 !== void 0 ? r3 : "x"
	];
	if (rp) {
		if (!vp) return false;
		if (compareSegments(v, r) !== 0) return false;
		if (compareSegments(vp.split("."), rp.split(".")) === -1) return false;
	}
	const nonZero = r.findIndex((v) => v !== "0") + 1;
	const i = op === "~" ? 2 : nonZero > 1 ? nonZero : 1;
	if (compareSegments(v.slice(0, i), r.slice(0, i)) !== 0) return false;
	if (compareSegments(v.slice(i), r.slice(i)) === -1) return false;
	return true;
};
//#endregion
//#region src/main/runtime.ts
/**
* Where a container keeps a self-installed release, and which release starts. Shared by the supervisor
* (llbot.js) and the updater, so it imports nothing of the bot.
*
* A container's program files belong to its image and are gone when the container is recreated. A release the
* bot installs itself therefore goes to the data volume, data/llbot-runtime/, and the supervisor of the image
* starts it instead of the image's own when it is newer. A newer image wins again, and the leftover is removed.
*/
var RUNTIME_DIR_NAME = "llbot-runtime";
/** Where a release that kept crashing at startup is set aside, for a look or a manual rename back */
var FAILED_RUNTIME_DIR_NAME = "llbot-runtime.failed";
/** What the package.json of an installation may be called: the package releases are published as, or the name before */
var RELEASE_NAMES = ["@luckylillia-dev/luckylillia", "llonebot-dist"];
/** `LLBOT_DATA_DIR` if set, otherwise `data/` relative to the working directory (common/globalVars.ts) */
var dataDirOf = (cwd = process.cwd(), env = process.env) => {
	const override = env.LLBOT_DATA_DIR?.trim();
	return override ? path.resolve(cwd, override) : path.join(cwd, "data");
};
var runtimeDir = (cwd = process.cwd(), env = process.env) => path.join(dataDirOf(cwd, env), RUNTIME_DIR_NAME);
var failedRuntimeDir = (cwd = process.cwd(), env = process.env) => path.join(dataDirOf(cwd, env), FAILED_RUNTIME_DIR_NAME);
/**
* In a container: Docker's /.dockerenv, Podman's /run/.containerenv, or LLBOT_CONTAINER=1 (Kubernetes and other
* runtimes leave no marker; the official images set it). LLBOT_CONTAINER=0 says it is not one.
*/
function inContainer(env = process.env, exists = existsSync) {
	if (env.LLBOT_CONTAINER === "1") return true;
	if (env.LLBOT_CONTAINER === "0") return false;
	return exists("/.dockerenv") || exists("/run/.containerenv");
}
/** The release in `dir`, if it is a whole one: a known package with a version, and both entries */
function readRelease(dir) {
	try {
		const manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
		if (!RELEASE_NAMES.includes(manifest.name) || typeof manifest.version !== "string") return;
		if (!existsSync(path.join(dir, "llbot.js")) || !existsSync(path.join(dir, "llbot-core.js"))) return;
		return {
			dir,
			version: manifest.version,
			node: typeof manifest.engines?.node === "string" ? manifest.engines.node : void 0
		};
	} catch {
		return;
	}
}
function newer(version, than) {
	try {
		return compareVersions(version, than) > 0;
	} catch {
		return false;
	}
}
/** Whether `node` satisfies an engines range such as ">=22.15"; a range compare-versions cannot read does not block */
function nodeSatisfies(range, node = process.versions.node) {
	if (!range) return true;
	try {
		return satisfies(node, range);
	} catch {
		return true;
	}
}
/**
* The core to start now: the data volume's release when this is a container, it is a whole release newer than
* the program's own and it runs on this Node.js; the program's own otherwise. A release in the volume that is not
* newer is removed: a newer image superseded it.
*/
function chooseCore(options) {
	const own = { core: path.join(options.installDir, "llbot-core.js") };
	const env = options.env ?? process.env;
	if (!(options.container ?? inContainer(env))) return own;
	const dir = runtimeDir(options.cwd, env);
	if (!existsSync(dir)) return own;
	const runtime = readRelease(dir);
	if (!runtime) return {
		...own,
		note: `${dir} 不是完整的发布包，使用镜像自带的版本`
	};
	const image = readRelease(options.installDir);
	if (image && !newer(runtime.version, image.version)) try {
		rmSync(dir, {
			recursive: true,
			force: true
		});
		return {
			...own,
			note: `镜像自带的 ${image.version} 不比自动更新的 ${runtime.version} 旧，已删除 ${dir}`
		};
	} catch (error) {
		return {
			...own,
			note: `镜像自带的版本更新，但删除 ${dir} 失败：${error.message}`
		};
	}
	if (!nodeSatisfies(runtime.node, options.node)) return {
		...own,
		note: `自动更新的 ${runtime.version} 需要 Node.js ${runtime.node}，当前是 ${options.node ?? process.versions.node}，使用镜像自带的版本`
	};
	return {
		core: path.join(dir, "llbot-core.js"),
		runtime
	};
}
/** Sets a release that keeps crashing at startup aside, replacing one set aside before */
function setRuntimeAside(cwd = process.cwd(), env = process.env) {
	const failed = failedRuntimeDir(cwd, env);
	rmSync(failed, {
		recursive: true,
		force: true
	});
	renameSync(runtimeDir(cwd, env), failed);
	return failed;
}
//#endregion
//#region src/main/restart.ts
/** Set in the bot's environment when a supervisor runs it, so it may ask for a restart. */
var SUPERVISED_ENV = "LLBOT_SUPERVISED";
var isSupervised = (env = process.env) => env[SUPERVISED_ENV] === "1";
/** The first --parent-pid wins, as --parent-pid=<pid> or --parent-pid <pid>; NaN without a valid one. */
function parentPidOf(argv) {
	const index = argv.findIndex((arg) => arg === "--parent-pid" || arg.startsWith("--parent-pid="));
	const arg = argv[index];
	const value = arg === "--parent-pid" ? argv[index + 1] : arg?.slice(13);
	const pid = value && /^\d+$/.test(value) ? Number(value) : NaN;
	return Number.isSafeInteger(pid) && pid > 0 ? pid : NaN;
}
/** The arguments without any --parent-pid, in either form */
function withoutParentPid(argv) {
	const result = [];
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--parent-pid") {
			i++;
			continue;
		}
		if (argv[i].startsWith("--parent-pid=")) continue;
		result.push(argv[i]);
	}
	return result;
}
//#endregion
export { FAILED_RUNTIME_DIR_NAME as a, chooseCore as c, runtimeDir as d, setRuntimeAside as f, withoutParentPid as i, dataDirOf as l, compareVersions as m, isSupervised as n, RELEASE_NAMES as o, satisfies as p, parentPidOf as r, RUNTIME_DIR_NAME as s, SUPERVISED_ENV as t, inContainer as u };

//# sourceMappingURL=restart-Eq1NDyo6.js.map