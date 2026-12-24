"use strict";
// The whole story in a real VS Code, on Linux, Windows or macOS:
//   node e2e/run.js <folder with an unpacked VS Code> <classic-ui.vsix> <folder for screenshots>
// It changes the VS Code you point it at (and puts it back), so give it a throwaway copy.
const { _electron } = require("playwright-core");
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process"), crypto = require("crypto");
const removeClassicOption = require("./future");
const { findHtml, START } = require("../lib/patch");

const [dir, vsix, shots] = process.argv.slice(2).map(p => path.resolve(p));
const app = process.platform === "darwin" ? path.join(dir, fs.readdirSync(dir).find(f => f.endsWith(".app")), "Contents") : dir;
const firstThat = list => list.find(p => p && fs.existsSync(p));
const exe = firstThat(process.platform === "darwin"
	? fs.readdirSync(path.join(app, "MacOS")).map(f => path.join(app, "MacOS", f))
	: ["Code.exe", "Code - Insiders.exe", "code", "code-insiders"].map(f => path.join(app, f)));
const root = firstThat([path.join(app, "Resources/app"), path.join(app, "resources/app"), ...fs.readdirSync(app).map(d => path.join(app, d, "resources/app"))]);
const html = findHtml(root), files = [html, ...removeClassicOption.bundle(root)];

let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`); if (!ok) { failed++; } };
const hash = () => files.map(f => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex")).join() + fs.readdirSync(path.dirname(html)).join();
const patched = () => fs.readFileSync(html, "utf8").includes(START);

const home = fs.mkdtempSync(path.join(os.tmpdir(), "classic ui "));
const user = path.join(home, "user"), extensions = path.join(home, "ext"), backup = path.join(home, "backup"), ws = path.join(home, "demo");
for (const d of [path.join(user, "User"), backup, path.join(ws, "src"), shots]) { fs.mkdirSync(d, { recursive: true }); }
files.forEach((f, i) => fs.copyFileSync(f, path.join(backup, String(i))));
const restore = () => files.forEach((f, i) => fs.copyFileSync(path.join(backup, String(i)), f));
fs.writeFileSync(path.join(ws, "src/server.js"), "const http = require(\"http\");\n\n// Serve one greeting per visitor\nconst server = http.createServer((req, res) => {\n\tres.end(\"Hello!\");\n});\n\nserver.listen(3000);\n");
fs.writeFileSync(path.join(ws, "README.md"), "# Demo\n");
const settingsFile = path.join(user, "User/settings.json");
const SETTINGS = {
	"telemetry.telemetryLevel": "off", "update.mode": "none", "workbench.startupEditor": "none", "security.workspace.trust.enabled": false,
	"chat.disableAIFeatures": true, "workbench.enableExperiments": false, "extensions.ignoreRecommendations": true, "extensions.autoUpdate": "off",
	"window.titleBarStyle": "custom", "window.restoreWindows": "none", "workbench.reduceMotion": "on",
};
fs.writeFileSync(settingsFile, JSON.stringify(SETTINGS));
const profile = [`--user-data-dir=${user}`, `--extensions-dir=${extensions}`];
const sandbox = process.platform === "linux" ? ["--no-sandbox"] : [];

async function open() {
	const code = await _electron.launch({ executablePath: exe, timeout: 60000, args: [...sandbox, "--disable-gpu", "--skip-welcome", "--skip-release-notes", ...profile, ws, path.join(ws, "README.md"), path.join(ws, "src/server.js")] });
	const w = await code.firstWindow({ timeout: 60000 });
	await code.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows()[0]; b.unmaximize(); b.setContentSize(1200, 740); });
	await ready(w);
	return { code, w };
}
async function ready(w) { await w.waitForSelector(".editor-instance .view-line", { timeout: 60000 }); await w.waitForTimeout(3000); }
async function command(w, text) {
	await w.keyboard.press("F1");
	await w.waitForSelector(".quick-input-widget input", { timeout: 10000 });
	await w.keyboard.type(text, { delay: 8 });
	await w.locator(".quick-input-list .monaco-list-row", { hasText: text }).first().click({ timeout: 15000 });
	await w.waitForTimeout(1500);
}
const click = (w, label) => w.locator(".monaco-button", { hasText: label }).first().click({ timeout: 20000 });
async function until(test) { // slow machines need longer; nothing waits longer than it has to
	for (const end = Date.now() + 30000; Date.now() < end;) { if (await test()) { return true; } await new Promise(r => setTimeout(r, 250)); }
	return false;
}
const messages = w => w.$$eval(".notification-list-item-message", e => e.map(x => x.textContent));
async function measure(w, name) {
	await command(w, "Notifications: Clear All Notifications");
	await command(w, "Problems: Focus on Problems View");
	await w.locator(".tab", { hasText: "server.js" }).first().click();
	await w.waitForTimeout(1200);
	await w.screenshot({ path: path.join(shots, `${process.platform}-${name}.png`) });
	return w.evaluate(() => {
		const out = {}, rect = s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); };
		for (const [k, s] of Object.entries({
			activityBar: ".part.activitybar", icon: ".activitybar .action-item", sideBar: ".part.sidebar", sideBarTitle: ".sidebar > .title", sectionHeader: ".sidebar .pane-header", fileRow: ".explorer-folders-view .monaco-list-row",
			editor: ".part.editor", tab: ".part.editor .tab", breadcrumbs: ".breadcrumbs-control", panel: ".part.panel", panelTitle: ".part.panel > .title", statusBar: ".part.statusbar",
		})) { out[k] = rect(s); }
		const style = (s, p) => getComputedStyle(document.querySelector(s))[p];
		out.look = [style(".sidebar .title-label h2", "textTransform"), style(".part.editor > .content", "borderRadius"), style(".part.sidebar", "borderRadius"), style(".part.editor .tab", "borderRadius")];
		return out;
	});
}

(async () => {
	console.log(`${process.platform} ${os.release()} ${JSON.parse(fs.readFileSync(path.join(root, "package.json"))).version}  app root: ${path.relative(dir, root)}`);
	cp.execFileSync(exe, [path.join(root, "out/cli.js"), ...profile, "--install-extension", vsix], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, stdio: "pipe" });
	const original = hash();

	let { code, w } = await open();
	const modern = await measure(w, "1-new-look");
	check("starts in the new look", modern.look[0] !== "uppercase");
	await command(w, "Classic UI: Turn On");
	const real = await measure(w, "2-real-classic");
	check("today: classic at once, through VS Code's own setting", real.look[0] === "uppercase" && hash() === original);
	await code.close();

	removeClassicOption(root);
	const future = hash();
	({ code, w } = await open());
	check("option removed: the extension notices and asks", await until(async () => (await messages(w)).some(m => /no longer has a classic UI setting/.test(m))) && hash() === future);
	await click(w, "Bring It Back");
	check("one click rebuilds it", await until(patched));
	await click(w, "Restart Now");
	await w.waitForTimeout(4000);
	await ready(w);
	const ours = await measure(w, "3-rebuilt");
	for (const k of Object.keys(real)) {
		if (k === "look") { check("rebuilt: same square, uppercase style", JSON.stringify(ours.look) === JSON.stringify(real.look), ours.look.join(" | ")); continue; }
		const off = Math.max(...real[k].map((v, i) => Math.abs(v - ours[k][i])));
		check(`rebuilt: ${k} is where it should be`, off <= 2, off ? `classic ${real[k]}  ours ${ours[k]}` : "exact");
	}

	for (const view of ["Search", "Extensions", "Explorer"]) {
		await w.locator(`.activitybar .action-item a[aria-label^="${view}"]`).first().click();
		await w.waitForTimeout(700);
		check(`icon opens ${view}`, (await w.locator(".sidebar .title-label h2").first().textContent()).toLowerCase().startsWith(view.toLowerCase()));
	}
	const edge = await w.$eval(".part.sidebar", e => e.getBoundingClientRect().right);
	await w.mouse.move(edge, 300); await w.mouse.down(); await w.mouse.move(edge + 80, 300, { steps: 8 }); await w.mouse.up();
	await w.waitForTimeout(400);
	const moved = await w.$eval(".part.sidebar", e => e.getBoundingClientRect().right) - edge;
	check("side bar can be dragged wider", Math.abs(moved - 80) < 8, `${Math.round(moved)} px`);
	const tabs = await w.locator(".part.editor .tab").count();
	await w.locator(".tab.active .tab-actions .action-label").click();
	await w.waitForTimeout(500);
	check("tab closes with its button", await w.locator(".part.editor .tab").count() === tabs - 1);
	await code.close();

	restore(); removeClassicOption(root); // what the next ordinary VS Code update does
	({ code, w } = await open());
	check("after an ordinary update: reapplied without asking", await until(patched));
	await command(w, "Classic UI: Turn Off");
	await code.close();
	check("Turn Off: VS Code's files byte for byte as before", hash() === future);
	const after = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
	check("Turn Off: settings as before", JSON.stringify(after) === JSON.stringify(SETTINGS), Object.keys(after).filter(k => JSON.stringify(after[k]) !== JSON.stringify(SETTINGS[k])).map(k => `${k}: ${JSON.stringify(after[k])}`).join());
	({ code, w } = await open());
	check("new look is back after a restart", (await measure(w, "4-turned-off")).look[0] !== "uppercase");
	await code.close();
})().catch(err => { failed++; console.log(`FAIL stopped early: ${err.stack.slice(0, 900)}`); })
	.finally(() => { restore(); for (const a of ["classic-ui.css", "classic-ui.js"]) { fs.rmSync(path.join(path.dirname(html), a), { force: true }); }
		try { fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* still in use */ }
		console.log(failed ? `${failed} failed` : "ALL PASSED"); process.exit(failed ? 1 : 0); });
