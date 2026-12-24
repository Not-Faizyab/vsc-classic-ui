"use strict";
// Adds our stylesheet and startup script to VS Code's workbench.html, and can take them out again byte for byte.
const fs = require("fs");
const path = require("path");

const START = "<!-- classic-ui:start -->";
const END = "<!-- classic-ui:end -->";
const ASSETS = [
	{ source: "classic.css", name: "classic-ui.css", tag: url => `<link rel="stylesheet" href="${url}">` },
	{ source: "classic.js", name: "classic-ui.js", tag: url => `<script src="${url}"></script>` },
];
const HTML_PATHS = [
	"out/vs/code/electron-browser/workbench/workbench.html",
	"out/vs/code/electron-sandbox/workbench/workbench.html",
];

const read = file => fs.readFileSync(file, "utf8");
const findHtml = appRoot => HTML_PATHS.map(p => path.join(appRoot, p)).find(p => fs.existsSync(p));

function strip(html) {
	const from = html.indexOf(START);
	const to = html.indexOf(END, from);
	return from < 0 || to < 0 ? html : html.slice(0, from) + html.slice(to + END.length);
}

function inject(html, version) {
	const clean = strip(html);
	const at = clean.indexOf("</head>");
	if (at < 0) { throw new Error("workbench.html has no </head>; this VS Code version is not supported yet."); }
	const tags = ASSETS.map(a => a.tag(`./${a.name}?v=${encodeURIComponent(version)}`)).join("");
	return clean.slice(0, at) + START + tags + END + clean.slice(at);
}

// Write next to the target, then rename, so a crash can never leave half a file behind.
function writeAtomic(file, text) {
	const tmp = `${file}.classic-ui-tmp`;
	try {
		fs.writeFileSync(tmp, text, { mode: fs.statSync(file, { throwIfNoEntry: false })?.mode });
		fs.renameSync(tmp, file);
	} finally {
		fs.rmSync(tmp, { force: true });
	}
}

/** `applied`: our tags are in place. `current`: and the files next to them match this version of the extension. */
function status(appRoot, media) {
	const html = findHtml(appRoot);
	if (!html) { return { supported: false, applied: false, current: false }; }
	const dir = path.dirname(html);
	const applied = read(html).includes(START);
	const current = applied && ASSETS.every(a => fs.existsSync(path.join(dir, a.name))
		&& read(path.join(dir, a.name)) === read(path.join(media, a.source)));
	return { supported: true, applied, current };
}

function apply(appRoot, media, version) {
	const html = findHtml(appRoot);
	if (!html) { throw new Error("Could not find workbench.html in this VS Code installation."); }
	const before = read(html);
	const after = inject(before, version); // throws before anything is written
	try {
		for (const a of ASSETS) { writeAtomic(path.join(path.dirname(html), a.name), read(path.join(media, a.source))); }
		if (after !== before) { writeAtomic(html, after); }
	} catch (err) {
		if (!before.includes(START)) { removeAssets(html); }
		throw err;
	}
}

function removeAssets(html) {
	for (const a of ASSETS) { fs.rmSync(path.join(path.dirname(html), a.name), { force: true }); }
}

function remove(appRoot) {
	const html = findHtml(appRoot);
	if (!html) { return; }
	const before = read(html);
	const after = strip(before);
	if (after !== before) { writeAtomic(html, after); }
	removeAssets(html);
}

module.exports = { apply, remove, status, inject, strip, findHtml, START, ASSETS };
