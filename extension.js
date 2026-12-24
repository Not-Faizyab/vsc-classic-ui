"use strict";
const vscode = require("vscode");
const path = require("path");
const patch = require("./lib/patch");

const NATIVE = "workbench.experimental.modernUI";
// VS Code's own settings that remove the gaps and rounded corners. Used together with the rebuilt look.
const HELPERS = {
	"window.density.layout": () => "compact",
	"workbench.sizeCustomizations": mine => ({ ...mine, "panels.cornerRadius": 0, "panels.spacing": 0 }),
};
const { Global } = vscode.ConfigurationTarget;

const config = () => vscode.workspace.getConfiguration();
const has = key => config().inspect(key)?.defaultValue !== undefined;
const mine = key => config().inspect(key)?.globalValue;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** "native" while VS Code still ships its own switch, "rebuild" once it is gone. */
function pickMode() {
	const wanted = config().get("classicUI.mode", "auto");
	return wanted === "auto" ? (has(NATIVE) ? "native" : "rebuild") : wanted;
}

function explain(err) {
	if (["EACCES", "EPERM", "EROFS", "EBUSY"].includes(err.code)) {
		return "Classic UI can't change VS Code's files, because they are read-only or belong to another user. "
			+ "Use a per-user install of VS Code, or start it once with permission to write to its own folder. "
			+ "Snap, Flatpak and Nix installs are always read-only. On a Mac, move VS Code to the Applications folder first.";
	}
	return `Classic UI: ${err.message}`;
}

async function offerRestart(message) {
	if (await vscode.window.showInformationMessage(message, "Restart Now") === "Restart Now") {
		await vscode.commands.executeCommand("workbench.action.reloadWindow");
	}
}

function activate(context) {
	const media = path.join(context.extensionPath, "media");
	const root = vscode.env.appRoot;
	const { version } = context.extension.packageJSON;
	const state = context.globalState;

	async function setHelpers() {
		const saved = { ...state.get("helpers") };
		for (const [key, wanted] of Object.entries(HELPERS)) {
			if (!has(key)) { continue; }
			const before = mine(key), after = wanted(before);
			if (same(before, after)) { continue; }
			saved[key] ??= { before, after };
			await config().update(key, after, Global);
		}
		await state.update("helpers", saved);
	}

	async function restoreHelpers() {
		for (const [key, { before, after }] of Object.entries(state.get("helpers") ?? {})) {
			// Leave it alone if the user has changed it since
			if (has(key) && same(mine(key), after)) { await config().update(key, before, Global); }
		}
		await state.update("helpers", undefined);
	}

	// Also works once VS Code no longer knows the setting: removing an unknown key is allowed
	const clearNative = () => config().update(NATIVE, undefined, Global);

	async function enable() {
		if (pickMode() === "native") {
			if (patch.status(root, media).applied) { patch.remove(root); }
			await restoreHelpers();
			await config().update(NATIVE, false, Global);
			await state.update("enabled", "native");
			vscode.window.showInformationMessage("Classic UI is on, using VS Code's own setting. If Microsoft removes that setting, Classic UI will offer to rebuild the look.");
			return;
		}
		patch.apply(root, media, version);
		if (state.get("enabled") === "native") { await clearNative(); }
		await setHelpers();
		await state.update("enabled", "rebuild");
		await offerRestart("Classic UI is ready. VS Code will say its installation \"appears to be corrupt\": that is this extension's one-line change, and Classic UI: Turn Off reverses it.");
	}

	async function disable() {
		const was = state.get("enabled");
		const patched = patch.status(root, media).applied;
		if (patched) { patch.remove(root); }
		if (was === "native" && mine(NATIVE) !== true) { await clearNative(); }
		await restoreHelpers();
		await state.update("enabled", undefined);
		if (patched) { await offerRestart("Classic UI is off and VS Code's files are back to normal."); }
		else { vscode.window.showInformationMessage("Classic UI is off."); }
	}

	// A VS Code update replaces its files, and one day removes the setting. Notice both.
	async function checkOnStart() {
		const was = state.get("enabled");
		if (was === "native" && pickMode() === "rebuild") {
			// First time VS Code's files would be touched, so ask
			const yes = "Bring It Back";
			if (await vscode.window.showInformationMessage("This version of VS Code no longer has a classic UI setting. Classic UI can rebuild the look by adding to VS Code's files.", yes) === yes) { await enable(); }
		} else if (was === "rebuild" && !patch.status(root, media).current) {
			patch.apply(root, media, version);
			await offerRestart("An update reset the classic look. It is back after a restart.");
		}
	}

	const run = fn => fn().catch(err => { vscode.window.showErrorMessage(explain(err)); });
	context.subscriptions.push(
		vscode.commands.registerCommand("classicUI.enable", () => run(enable)),
		vscode.commands.registerCommand("classicUI.disable", () => run(disable)),
	);
	run(checkOnStart);
}

module.exports = { activate };
