"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path");
const patch = require("../lib/patch");

const HTML = "<!DOCTYPE html>\r\n<html>\n\t<head>\n\t\t<link rel=\"stylesheet\" href=\"main.css\">\n\t</head>\n\t<body></body>\n\t<script src=\"./workbench.js\" type=\"module\"></script>\n</html>\n";
function fakeApp(html = HTML) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "classic ui é "));
	const dir = path.join(root, "out/vs/code/electron-browser/workbench"), media = path.join(root, "media");
	fs.mkdirSync(dir, { recursive: true });
	fs.mkdirSync(media);
	fs.writeFileSync(path.join(dir, "workbench.html"), html);
	for (const a of patch.ASSETS) { fs.writeFileSync(path.join(media, a.source), `/* ${a.source} */`); }
	return { root, dir, media, file: path.join(dir, "workbench.html") };
}
const read = f => fs.readFileSync(f, "utf8");

test("apply then remove restores the folder byte for byte", () => {
	const a = fakeApp();
	patch.apply(a.root, a.media, "1.0.0");
	assert.notEqual(read(a.file), HTML);
	assert.deepEqual(patch.status(a.root, a.media), { supported: true, applied: true, current: true });
	patch.remove(a.root);
	assert.equal(read(a.file), HTML);
	assert.deepEqual(fs.readdirSync(a.dir), ["workbench.html"]);
});
test("applying again, or over an older version, never stacks up", () => {
	const a = fakeApp();
	for (const v of ["1.0.0", "1.0.0", "2.0.0"]) { patch.apply(a.root, a.media, v); }
	assert.equal(read(a.file).split(patch.START).length - 1, 1);
	assert.match(read(a.file), /v=2\.0\.0/);
	patch.remove(a.root);
	assert.equal(read(a.file), HTML);
});
test("loads after VS Code's stylesheet and before its program", () => {
	const out = patch.inject(HTML, "1");
	assert.ok(out.indexOf("main.css") < out.indexOf("classic-ui.css"));
	assert.ok(out.indexOf("classic-ui.js") < out.indexOf("workbench.js"));
});
test("an unknown page layout is refused and nothing is written", () => {
	const a = fakeApp("<html></html>");
	assert.throws(() => patch.apply(a.root, a.media, "1"), /not supported/);
	assert.deepEqual(fs.readdirSync(a.dir), ["workbench.html"]);
});
test("a failed write leaves VS Code untouched", () => {
	const a = fakeApp(), rename = fs.renameSync;
	fs.renameSync = (from, to) => { if (to === a.file) { throw Object.assign(new Error("denied"), { code: "EPERM" }); } rename(from, to); };
	try { assert.throws(() => patch.apply(a.root, a.media, "1"), { code: "EPERM" }); } finally { fs.renameSync = rename; }
	assert.equal(read(a.file), HTML);
	assert.deepEqual(fs.readdirSync(a.dir), ["workbench.html"]);
});
test("notices a VS Code update and an extension update", () => {
	const a = fakeApp();
	patch.apply(a.root, a.media, "1");
	fs.writeFileSync(a.file, HTML);
	assert.deepEqual(patch.status(a.root, a.media), { supported: true, applied: false, current: false });
	patch.apply(a.root, a.media, "1");
	fs.writeFileSync(path.join(a.media, "classic.css"), "changed");
	assert.deepEqual(patch.status(a.root, a.media), { supported: true, applied: true, current: false });
});
test("removing when nothing was applied is harmless", () => {
	const a = fakeApp();
	patch.remove(a.root);
	assert.equal(read(a.file), HTML);
	patch.remove(path.join(a.root, "missing"));
});
