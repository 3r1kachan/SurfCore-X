import { c as chooseCore, f as setRuntimeAside, i as withoutParentPid, r as parentPidOf, t as SUPERVISED_ENV } from "./chunks/restart-Eq1NDyo6.js";
import { t as __vitePreload } from "./chunks/preload-helper-DxWiKyOd.js";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { constants } from "node:os";
//#region src/main/supervisor.ts
var RESTART_WINDOW = 6e4;
/** A data-volume release that exits on its own sooner than this after starting failed to start */
var STARTUP_WINDOW = 6e4;
/** Failed starts in a row of a data-volume release before the image's own version takes over */
var MAX_FAILED_STARTS = 3;
/**
* Runs the bot as a child and starts it again when it exits with RESTART_EXIT_CODE, e.g. after an update replaced
* its files. Whatever started llbot.js keeps this process: its pid, its console and the bot's exit code, so the CLI
* launcher, the desktop app and Docker see no difference.
*
* The bot gets this process as its --parent-pid and stops on its own when this one is gone; this process watches
* the --parent-pid it was given and leaves when that one is gone.
*
* A release a container installed into its data volume survives recreating the container, so one that cannot
* start would otherwise keep the container down for good: after failing to start three times in a row it is set
* aside and the image's own version starts instead.
*/
function supervise(options) {
	const log = options.log ?? ((message) => console.log(`[supervisor] ${message}`));
	const choose = options.choose ?? (() => ({ core: options.core }));
	const maxRestarts = options.maxRestarts ?? 5;
	const posix = process.platform !== "win32";
	const parent = parentPidOf(options.args);
	const restarts = [];
	let failedStarts = 0;
	let child;
	let stopping = false;
	const start = () => {
		const choice = choose();
		if (choice.note) log(choice.note);
		if (choice.runtime) log(`启动自动更新安装的 ${choice.runtime.version}`);
		const startedAt = Date.now();
		const current = spawn(process.execPath, [
			...options.execArgv ?? process.execArgv,
			choice.core,
			...withoutParentPid(options.args),
			`--parent-pid=${process.pid}`
		], {
			stdio: "inherit",
			env: {
				...process.env,
				[SUPERVISED_ENV]: "1"
			},
			detached: posix
		});
		child = current;
		current.once("error", (error) => {
			log(`无法启动 Bot：${error.message}`);
			process.exit(1);
		});
		current.once("exit", (code, signal) => {
			child = void 0;
			if (code === 75) {
				if (stopping) process.exit(0);
				failedStarts = 0;
				const now = Date.now();
				restarts.push(now);
				while (now - restarts[0] > RESTART_WINDOW) restarts.shift();
				if (restarts.length > maxRestarts) {
					log(`Bot 在一分钟内要求重启 ${restarts.length} 次，不再重启`);
					process.exit(1);
				}
				log("正在重启 Bot");
				start();
				return;
			}
			if (choice.runtime && !stopping && code !== 0 && Date.now() - startedAt < STARTUP_WINDOW) {
				failedStarts++;
				if (failedStarts < MAX_FAILED_STARTS) {
					log(`自动更新安装的 ${choice.runtime.version} 启动后很快退出（退出码 ${code ?? signal}），第 ${failedStarts} 次，稍后重试`);
					setTimeout(start, 1e3);
					return;
				}
				failedStarts = 0;
				let where = "";
				try {
					where = options.onRuntimeFailed?.(choice) ?? "";
				} catch (error) {
					log(`无法移走自动更新安装的版本：${error.message}`);
					process.exit(code ?? 1);
				}
				log(`自动更新安装的 ${choice.runtime.version} 连续 ${MAX_FAILED_STARTS} 次启动失败，已移到 ${where}，改用自带的版本。配置可能已被新版本迁移过；问题解决后可以在「关于」页重新更新`);
				start();
				return;
			}
			process.exit(code ?? 128 + (signal ? constants.signals[signal] ?? 0 : 0));
		});
	};
	const stop = (signal) => {
		stopping = true;
		if (posix) child?.kill(signal);
	};
	process.on("SIGINT", () => stop("SIGINT"));
	process.on("SIGTERM", () => stop("SIGTERM"));
	if (posix) process.on("SIGHUP", () => stop("SIGTERM"));
	if (!Number.isNaN(parent)) {
		const timer = setInterval(() => {
			try {
				process.kill(parent, 0);
			} catch (error) {
				if (error.code !== "ESRCH") return;
				clearInterval(timer);
				stopping = true;
				process.exit(0);
			}
		}, 1e3);
		timer.unref();
	}
	start();
}
//#endregion
//#region src/main/llbot.ts
/**
* llbot.js: what every launcher runs. A small supervisor that runs the instance manager (llbot-manager.js) as a
* child, which runs every instance (llbot-core.js) and serves their WebUIs on one address. The supervisor starts
* the manager again when it asks, e.g. after an update replaced its files. In a container it starts the release the
* bot installed into the data volume when that one is newer (see runtime.ts).
*
* `--no-manager` runs one instance (llbot-core.js) under this supervisor as before the manager, with its own WebUI;
* `--no-supervisor` runs that instance in this process, which then cannot restart itself. A release without the
* manager, installed into a data volume by an older version, also runs its instance directly.
*/
var args = process.argv.slice(2);
var choose = () => chooseCore({ installDir: import.meta.dirname });
/** The manager of the chosen release, if it has one and it is wanted */
function withManager(choice) {
	if (args.includes("--no-manager")) return choice;
	const manager = path.join(path.dirname(choice.core), "llbot-manager.js");
	return existsSync(manager) ? {
		...choice,
		core: manager
	} : choice;
}
if (args.includes("--no-supervisor")) {
	const choice = choose();
	if (choice.note) console.log(`[supervisor] ${choice.note}`);
	await __vitePreload(() => import(pathToFileURL(choice.core).href), []);
} else supervise({
	choose: () => withManager(choose()),
	onRuntimeFailed: () => setRuntimeAside(),
	args
});
//#endregion
export {};

//# sourceMappingURL=llbot.js.map