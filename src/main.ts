import { imdom } from "imcf";
import { imMain } from "./examples/examples";
import { cssVars, imui, } from "./imcf/im-ui";
import { assert } from "imcf/assert";

imui.newCssBuilder().s(`
html {
	color: ${cssVars.fg};
	font-family: "Inter", sans-serif;
	font-optical-sizing: auto;
	font-style: normal;

	font-size: 1.25rem;
}

body {
	pading: 0;
	margin: 0;
}

h1, h2, h3, h4, p, ul {
	margin: 0;
}
`);

imui.init();

imdom.startAnimationLoop(document.body, imMain);

if (!import.meta.env.IS_PROD) {
	window.onHotReload = async () => {
		// Huge brain: A diff algorithm can't know if things were added or removed,
		// out of context. This hot reload algorithm will fall-back to reloading the 
		// entire page if it encounters any errors. However - we can infer if 
		// things were added or removed by checking whether the bundle increased
		// or decreased in size (!).
		// This means that when you're using hot-reload you need to only add or remove
		// things between saves, and hot-reload will work 100% of the time.
		const res = await fetch("/index.js")
		const text = await res.text();

		const NONE    = 0;
		const ADDED   = 1;
		const REMOVED = 2;
		if (window.scriptLength !== undefined) {
			window.hotReloadHint = NONE;
			if (text.length < window.scriptLength) {
				window.hotReloadHint = REMOVED;
			} else if (text.length > window.scriptLength) {
				window.hotReloadHint = ADDED;
			}
		}
		window.scriptLength = text.length;

		// Replace the script node *after* we figure out what the hot-reload hint needs to be.
		// The source-maps and breakpoints only work if the script gets swapped like this,
		// at least I can't find another way to get it to work.
		const script = document.querySelector(`script[src^="/index.js"]`);
		assert(!!script);
		script.remove();

		const newScript = document.createElement("script");
		newScript.src = "/index.js";
		document.head.appendChild(newScript);
	};
}
