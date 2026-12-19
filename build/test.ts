import * as esbuild from "esbuild"
import path from "node:path";
import vm from "node:vm";
import fs from "node:fs/promises";
import url from "node:url";
import { createRequire } from 'node:module';

const start = performance.now();

// An attempt at a custom testing harness.
// Usually, I'd just run all my tests via a HTML page, so that I can step through
// them with the browser's dev-tools. But I'm trying to move away from relying
// as heavily on the debugger. I suspect that the debugger may actually be slowing
// me down, and not actually be as useful as I had once imagined. 
// It's really handy in environments where I _can_ reach for them, but
// there may be other debugging methods that are simpler that I'm missing out on,
// which would take heavy advantage of the speed of recompilation.

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_DIR = path.join(__dirname, "../");
const SRC_DIR  = path.join(BASE_DIR, "src");

const config = process.argv[2];

// TODO: filter which test cases we run as needed.
// const filter = process.argv[3];

const testRunnerTemplate = await fs.readFile(path.join(BASE_DIR, "build", "test-runner.ts"), { encoding: "utf-8" });

let entrypoints: string[] = [];
for await (const file of fs.glob("**/*.test.ts", {
	cwd: SRC_DIR,
	exclude: filename => (filename === ".git" || filename === "node_modules")
})) {
	entrypoints.push(file);
}

const modules: Record<string, any> = {
	"node:path": path,
	"node:fs/promises": fs,
	"node:url": url,
};

const importedRequire = createRequire(import.meta.url);
function runTests(bundledJavaScript: string) {
	const context = vm.createContext({ 
		console,
		performance,
		setTimeout,
		clearTimeout,
		setInterval,
		setImmediate,
		clearInterval,
		clearImmediate,
		require: (moduleName: string) => {
			return importedRequire(moduleName);
		}
	});
	context.global = context;
	context.globalThis = context;

	try {
		vm.runInContext(bundledJavaScript, context);
	} catch(e) {
		console.error(e);
	}
}

function filePathToImportPath(filepath: string): string {
	return filepath.split(path.sep).join("/");
}

const options: esbuild.BuildOptions = {
	bundle: true,
	minify: false,
	write: false,
	platform: "node",
	tsconfig: "tsconfig.app.json",
	format: "cjs",
	stdin: {
		// Can't believe this works!
		// No reason why I can't put all the tests into a HTML file or something like that.
		contents: testRunnerTemplate
			.replace(/ALL_TESTS/g, entrypoints.map(e => `import "${filePathToImportPath(e)}";`).join("\n"))
			.replace(/IS_CI/g, config === "watch" ? "false" : "true")
		,
		resolveDir: BASE_DIR,
		loader: "ts",
	},
	plugins: [
		{
			name: "Put in some constants",
			setup(build) {
				build.onLoad({ filter: /\.test.ts$/ }, async (args) => {
					function escapedPath(path: string): string {
						return path.replace(/\\/g, "\\\\");
					}

					let contents = await fs.readFile(args.path, 'utf8');
					const filepath = escapedPath(args.path);
					const folder   = escapedPath(path.dirname(filepath));

					contents = contents.replace("__FILEPATH__", `"${filepath}"`);
					contents = contents.replace("__FOLDER__", `"${folder}"`);

					const extension = path.extname(args.path).slice(1);
					return {
						contents,
						loader: extension as esbuild.Loader,
					};
				});
			},
		},
		{
			name: "Run tests",
			setup(build) {
				build.onStart(() => {
					console.clear();
				})
				build.onEnd((result) => {
					if (!result.outputFiles) {
						return;
					}

					const t0 = performance.now();

					runTests(result.outputFiles[0].text);

					console.log("Reran all tests in " + Math.floor(performance.now() - t0) + "ms");
				});
			},
		}
	],
}

if (config === "watch") {
	const ctx = await esbuild.context(options);
	await ctx.watch();
} else {
	await esbuild.build(options);

	console.log("Completed in " + Math.floor(performance.now() - start) + "ms (excluding loading nodejs and whatnot)");
}
