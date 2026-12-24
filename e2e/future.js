"use strict";
// Turns a real VS Code into the one we expect after Microsoft removes the classic option:
// the setting is gone, the new look is hard-wired, and every internal class name we could lean on is renamed.
const fs = require("fs"), path = require("path");
const bundle = root => ["js", "css"].map(e => path.join(root, `out/vs/workbench/workbench.desktop.main.${e}`));

module.exports = function removeClassicOption(root) {
	const [jsFile, cssFile] = bundle(root);
	let js = fs.readFileSync(jsFile, "utf8"), css = fs.readFileSync(cssFile, "utf8");
	const counts = {};
	const cut = (name, re, to) => { let n = 0; js = js.replace(re, () => { n++; return to; }); counts[name] = n; };
	cut("setting", /"workbench\.experimental\.modernUI":\{type:"boolean",default:!0,description:\w+\(\d+,null\)(?:,experiment:\{mode:"auto"\})?\},/g, "");
	cut("reads", /(?:this\._?configurationService|\b\w)\.getValue\("workbench\.experimental\.modernUI"\)===!0/g, "(!0)");
	for (const [from, to] of [["modern-ui", "newlook"], ["floating-panels", "flatcards"]]) {
		js = js.replace(new RegExp(`(?<![\\w/-])${from}(?=[\\w-]*["\\s.\`:,)\\]>{])`, "g"), to).replaceAll(`--${from}-`, `--${to}-`);
		css = css.replaceAll(`.${from}`, `.${to}`).replaceAll(`--${from}-`, `--${to}-`);
	}
	if (counts.setting !== 1 || counts.reads < 5) { throw new Error(`VS Code changed, update e2e/future.js: ${JSON.stringify(counts)}`); }
	fs.writeFileSync(jsFile, js);
	fs.writeFileSync(cssFile, css);
};
module.exports.bundle = bundle;
