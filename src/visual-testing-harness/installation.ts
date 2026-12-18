import { el, HotReloadHint, im, ImCache, ImCacheRerenderFn, imdom } from "imcf";
import { BLOCK, CENTER, COL, cssVars, imui, NA, NONE, PX, ROW, STRETCH, VH } from "imcf/im-ui";
import { imButtonIsClicked } from "imcf/im-ui/components/button";
import { imCodeViewer } from "im-code-viewer";
import { inverseLerp } from "imcf/im-ui/components/math-utils";
import { VisualTestHarnessState } from "./harness";

export const TEST_CENTERED = (1 << 0);
export const TEST_SCROLLABLE = (2 << 0);

export type VisualTestHarnessInstallationState = {
    test: ImCacheRerenderFn;
    code: string[];
    codeToDiffWith: string[] | undefined;
    hash: string;
    title: string;
};

function newVisualTestHarnessInstallationState(
    test: ImCacheRerenderFn,
    title: string,
    code: string | undefined,
    diff: string | undefined,
): VisualTestHarnessInstallationState {
    return {
        test: test,
        code: formatCode(code ?? test.toString(), code ? 4 : 2),
        codeToDiffWith: diff ? formatCode(diff, diff ? 4 : 2) : undefined,
        hash: title,
        title: "",
    };
}

export function imVisualTestInstallation(
    c: ImCache,
    title: string,
    harness: VisualTestHarnessState,
    test: ImCacheRerenderFn,
    flags = 0,
    code?: string,
    diff?: string,
) {
    const testChanged = im.Memo(c, test);
    const codeChanged = im.Memo(c, code);

    let s; s = im.GetInline(c, imVisualTestInstallation); 
    if (!s || testChanged || codeChanged) {
        s = im.Set(c, newVisualTestHarnessInstallationState(test, title, code, diff));
    }

    harness.installations.push(s);
    s.title = title;

    imui.Begin(c, COL); imui.Gap(c, 4, PX); {
        const visibility = imdom.TrackVisibility(c, 1);

        imui.Begin(c, ROW); imui.Align(c); imui.Justify(c); {
            if (im.Memo(c, s.hash)) {
                imdom.setAttr(c, "id", s.hash);
            }

            imdom.ElBegin(c, el.I); imdom.Str(c, title); imdom.ElEnd(c, el.I);
        } imui.End(c);

        if (!harness.currentVisibleInstallation && visibility.isVisible) {
            harness.currentVisibleInstallation = s;
        }

        const root = imui.Begin(c, ROW); imui.Align(c, STRETCH); {
            if (im.IsFirstRender(c)) {
                imdom.setStyle(c, "maxHeight", "80vh");
            }

            const center = !!(flags & TEST_CENTERED);

            const split = im.GetInline(c, imVisualTestInstallation) ?? 
                im.Set(c, { vSplit: 0.3, dragging: false });

            // Test Component
            imui.Begin(c, COL); imui.Flex(c, split.vSplit); imui.ScrollOverflow(c); {
                imui.Align(c, center ? CENTER : NONE);

                // This messes with the the scroll overflow for some reason.
                // I would have prefered the test be vertically centered, but I am prioritizing actually 
                // being able to scroll through the whole output over that.
                // imui.Justify(c, center ? CENTER : NONE);

                imRenderWithErrorBoundary2(c, test);
            } imui.End(c);

            // Middle draggable splitter thing
            imui.Begin(c, BLOCK); imui.Size(c, 10, PX, 0, NA); imui.Bg(c, (imdom.hasMouseOver(c) || split.dragging) ? cssVars.fg : ""); {
                const mouse = imdom.getMouse();
                if (imdom.hasMousePress(c) && mouse.leftMouseButton) split.dragging = true;
                if (!mouse.leftMouseButton) split.dragging = false;

                if (im.IsFirstRender(c)) imdom.setStyle(c, "transition", "background-color 0.1s ease-in");
                if (im.IsFirstRender(c)) imdom.setStyle(c, "cursor", "ew-resize");
                if (im.IsFirstRender(c)) imdom.setStyle(c, "userSelect", "none");

                if (im.Memo(c, mouse.x) && split.dragging) {
                    const rect = root.getBoundingClientRect();
                    split.vSplit = inverseLerp(mouse.x, rect.left, rect.right);
                }
            } imui.End(c);

            imui.Begin(c, BLOCK); imui.ScrollOverflow(c); imui.Flex(c, 1 - split.vSplit); {
                if (im.IsFirstRender(c)) imdom.setStyle(c, "maxHeight", "80vh");

                imCodeViewer(c, code ?? "", diff, 0);
            } imui.End(c);
        } imui.End(c);
    } imui.End(c);
}


function formatCode(fnSource: string, srcTabSize: number): string[] {
    // Can't be used for tooling, because it does not ignore comments and strings.
    // It's fine to reformat the example snippets to be more like the idiomatic format.
    // TODO: Typescript version? more curated examples?
    const lines = fnSource
        .trim()
        .replace(/im\.Switch\(c\);\s+for/g, "im.Switch(c); switch")
        .replace(/im\.For\(c\);\s+for/g, "im.For(c); for")
        .replace(/im\.Try\(c\);\s+try/g, "im.Try(c); try")
        .replace(/;\s+\{/g, "; {")
        .replace(/\}\s+im([0-9a-zA-Z\.]+)End/g, "} im$1End")
        // .replace(/( )?\/\* @__PURE__ \*\/( )?/g, "") // Whitespace is always off by one. I will just keep this in
        .split("\n")


    const countLeadingWhitespace = (line: string): number => {
        let i = 0;
        while (i < line.length && line[i] === ' ') {
            i++
        }
        return i;
    }

    let minWhitespaceLen = 0;
    for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const wsLen = countLeadingWhitespace(line);
        if (i === 1) {
            minWhitespaceLen = wsLen;
        } else {
            minWhitespaceLen = Math.min(minWhitespaceLen, wsLen);
        }
    }

    return lines.map((line, lineNumber) => {
        const lineStart = countLeadingWhitespace(line);
        const wantedWs = Math.max(0, lineStart - minWhitespaceLen);
        return '    '.repeat(wantedWs / srcTabSize) + line.substring(lineStart);
    })
}

function imRenderWithErrorBoundary2(
    c: ImCache,
    test: (c: ImCache) => void,
) {
    const state = im.GetInline(c, imRenderWithErrorBoundary2) ??
        im.Set(c, { prev: test });
    if (state.prev !== test) {
        // const e = im.getCurrentCacheEntries(c);
        // im.cacheEntriesOnDestroy(c, e);

        const prevLength = ("" + state.prev).length;
        state.prev = test;
        const currLength = ("" + test).length;

        const hotReloadHint = 
            currLength > prevLength ? im.HOT_RELOAD_ADDED : 
            currLength < prevLength ? im.HOT_RELOAD_REMOVED : im.HOT_RELOAD_UNKNOWN; 
        im.setHotReloadHint(hotReloadHint)
    }

    const tryState = im.Try(c); try {
        const { err, recover } = tryState;
        if (im.If(c) && !err) {
            test(c);
        } else {
            im.IfElse(c);

            imui.Begin(c, BLOCK); {
                imdom.Str(c, "An error occured while rendering your component: ");
                if (imButtonIsClicked(c, "Try again")) {
                    recover();
                }
            } imui.End(c);
            imui.Begin(c, BLOCK); {
                imdom.Str(c, err);
            } imui.End(c);
        } im.IfEnd(c);
    } catch (err) {
        im.Catch(c, tryState, err);
    } im.TryEnd(c, tryState);
}
