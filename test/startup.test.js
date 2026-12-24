"use strict";
// Runs media/classic.js the way VS Code's window does, then loads classes shaped like VS Code's own.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), vm = require("vm");

function start(program) {
	const told = {};
	const context = vm.createContext({ told, document: { documentElement: { style: { setProperty: (k, v) => { told[k] = v; } } } } });
	vm.runInContext(fs.readFileSync(path.join(__dirname, "../media/classic.js"), "utf8"), context);
	return { told, result: vm.runInContext(program, context) };
}

test("the layout code gets the classic sizes, and the stylesheet is told", () => {
	const { told, result } = start(`
		class Part { static { this.TITLE_HEIGHT = 35 } static { this.AREA_HEIGHT_MODERN_UI = 32 } }
		class Bar extends Part { static { this.FLOATING_ACTION_HEIGHT = 36 } static { this.ACTION_HEIGHT = 48 } }
		class Tabs { static { this.EDITOR_TAB_HEIGHT = { normal: 35, compact: 22, modernUI: 32, connected: 28 } } }
		[Part.AREA_HEIGHT_MODERN_UI, Part.TITLE_HEIGHT, Bar.FLOATING_ACTION_HEIGHT, Bar.ACTION_HEIGHT, Tabs.EDITOR_TAB_HEIGHT.connected, Tabs.EDITOR_TAB_HEIGHT.compact]`);
	assert.deepEqual([...result], [35, 35, 48, 48, 35, 22]);
	assert.equal(told["--classic-title-height"], "35px");
});
test("without those constants nothing breaks and the stylesheet keeps its fallbacks", () => {
	const { told, result } = start(`class A { static { this.SOMETHING = 1 } } A.SOMETHING`);
	assert.equal(result, 1);
	assert.deepEqual(told, {});
});
test("section headers are switched to classic; other features with an ID are left alone", () => {
	const { told, result } = start(`
		const calls = [];
		class Other { static { this.ID = "workbench.contrib.other" } applyPaneHeaderSize(e) { calls.push(["other", e]) } }
		class Look { static { this.ID = "workbench.contrib.modernUI" } applyPaneHeaderSize(e) { calls.push(["look", e]) } }
		class Later { static { this.ID = "later" } }
		new Other().applyPaneHeaderSize(true); new Look().applyPaneHeaderSize(true);
		JSON.stringify([calls, Other.ID, Look.ID, Later.ID])`);
	assert.deepEqual(JSON.parse(result), [[["other", true], ["look", false]], "workbench.contrib.other", "workbench.contrib.modernUI", "later"]);
	assert.equal(told["--classic-header-height"], "22px");
});
test("a constant with an unexpected shape keeps VS Code's own value", () => {
	assert.equal(start(`class T { static { this.EDITOR_TAB_HEIGHT = null } } T.EDITOR_TAB_HEIGHT`).result, null);
});
