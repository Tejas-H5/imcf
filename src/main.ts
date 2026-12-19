import { im, imdom } from "imcf";
import { imMain } from "./examples/examples";
import { cssVars, imui, } from "./imcf/im-ui";
import { assert } from "assert";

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
		// Replace the script node *after* we figure out what the hot-reload hint needs to be.
		// The source-maps and breakpoints only work if the script gets swapped like this,
		// at least I can't find another way to get it to work.
		const script = document.querySelector(`script[src^="/index.js"]`);
		assert(!!script);
		script.remove();

		const newScript = document.createElement("script");
		newScript.src = "/index.js";
		document.head.appendChild(newScript);

		// TODO: reload the page if hot-reload fails (maybe at the app level and not here?)
	};
}
