/*
 * Classic UI: hands VS Code its classic sizes while it starts.
 *
 * VS Code's layout code keeps the sizes of the new look in named constants, set
 * with plain assignments such as `static { this.FLOATING_ACTION_HEIGHT = 36 }`.
 * An accessor on Function.prototype sees that assignment and stores the classic
 * number instead. A constant that no longer exists is simply never assigned.
 * classic.css is told which sizes were handed over, so both always agree.
 */
(() => {
	"use strict";
	const always = value => () => value;
	const CLASSIC = {
		// Activity bar
		FLOATING_ACTIVITYBAR_WIDTH: always(48),
		FLOATING_COMPACT_ACTIVITYBAR_WIDTH: always(36),
		FLOATING_ACTION_HEIGHT: always(48),
		FLOATING_ACTION_GAP: always(0),
		FLOATING_COMPACT_ACTION_GAP: always(0),
		FLOATING_LANE: always(0),
		FLOATING_COMPACT_LANE: always(0),
		FLOATING_BORDER: always(0),
		// Status bar, view titles, tabs
		FLOATING_BOTTOM_PADDING: always(0),
		COMPACT_DENSITY_FLOATING_BOTTOM_PADDING: always(0),
		AREA_HEIGHT_MODERN_UI: always(35),
		MODERN_UI_COMPACT_PINNED_TAB_WIDTH: always(38),
		EDITOR_TAB_HEIGHT: tabs => ({ ...tabs, modernUI: tabs.normal, modernUICompact: tabs.normal, connected: tabs.normal, connectedCompact: tabs.normal }),
	};

	const tellCss = (name, px) => document.documentElement.style.setProperty(name, `${px}px`);
	const own = (target, key, value) => Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
	const onStaticSet = (key, handle) => Object.defineProperty(Function.prototype, key, {
		configurable: true,
		get: () => undefined,
		set(value) { own(this, key, value); handle(this, value); },
	});

	for (const [key, classic] of Object.entries(CLASSIC)) {
		onStaticSet(key, (owner, value) => {
			try { owner[key] = classic(value); } catch { return; /* keep VS Code's own value */ }
			if (key === "AREA_HEIGHT_MODERN_UI") { tellCss("--classic-title-height", 35); }
		});
	}

	// The part of VS Code that applies the new section header, scroll bar and notification sizes
	onStaticSet("ID", (owner, value) => {
		if (value !== "workbench.contrib.modernUI") { return; }
		delete Function.prototype.ID;
		for (const method of ["applyPaneHeaderSize", "applyScrollbarSize", "applyNotificationRowHeight"]) {
			const original = owner.prototype?.[method];
			if (typeof original === "function") { owner.prototype[method] = function () { return original.call(this, false); }; }
			if (method === "applyPaneHeaderSize" && original) { tellCss("--classic-header-height", 22); }
		}
	});
})();
