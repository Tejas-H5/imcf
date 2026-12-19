import { el, ev, im, ImCache, imdom, key } from "imcf";
import { COL, cssVars, imui, NA, PX, ROW } from "imcf/im-ui";
import {
    imVisualTestHarness,
    newVisualTestFromBlogLang,
    VisualTest
} from "visual-testing-harness";

import overview from "./pages/overview.md";
import installing from "./pages/installing.md";
import theEnd from "./pages/the-end.md";
import hotReloading from "./pages/hot-reloading.md";
import tutorial0 from "./pages/tutorial-0.md";
import tutorial1 from "./pages/tutorial-1-todo-list.md";
import tutorial2 from "./pages/tutorial-2.md";
import tutorial3 from "./pages/tutorial-3.md";
import stillNotSure from "./pages/still-not-sure.md";
import benchmarks from "./pages/benchmarks.md";

import { assert } from "assert";
import { imFpsCounterSimple } from "imcf/im-ui/components/fps-counter";
import { imBenchmarkRunner } from "./benchmark-runner";

function imDivBegin(c: ImCache) {
    return imdom.ElBegin(c, el.DIV);
}

function imDivEnd(c: ImCache) {
    imdom.ElEnd(c, el.DIV);
}

const imStr = imdom.Str;

function imButtonIsClicked(c: ImCache, text: string): MouseEvent | null {
    let result: MouseEvent | null = null;
    imdom.ElBegin(c, el.BUTTON); {
        result = imdom.On(c, ev.MOUSEDOWN);
        imdom.Str(c, text);
    } imdom.ElEnd(c, el.BUTTON);
    return result;
}

const modules = [
    { namespace: "im",      env: im },
    { namespace: "imdom",   env: imdom },
    { namespace: "el",      env: el },
    { namespace: "ev",      env: ev },
    { namespace: "key",     env: key },
    { namespace: "imui",    env: imui },
    { namespace: "cssVars", env: cssVars },
    { env: {
        assert,
        imDivBegin, imDivEnd,
        imButtonIsClicked,
        imFpsCounterSimple,
        imStr,
        imBenchmarkRunner,
    }}
]

const tests: VisualTest[] = [
    newVisualTestFromBlogLang(overview, modules),
    newVisualTestFromBlogLang(installing, modules),
    newVisualTestFromBlogLang(hotReloading, modules),
    newVisualTestFromBlogLang(tutorial0, modules),
    newVisualTestFromBlogLang(tutorial1, modules),
    newVisualTestFromBlogLang(tutorial2, modules),
    newVisualTestFromBlogLang(tutorial3, modules),
    newVisualTestFromBlogLang(benchmarks, modules),
    newVisualTestFromBlogLang(stillNotSure, modules),
    newVisualTestFromBlogLang(theEnd, modules),
];

export function imMain(c: ImCache) {
    imui.LayoutBegin(c, COL); imui.Fixed(c, 0, PX, 0, PX, 0, PX, 0, PX); {
        if (im.IsFirstRender(c)) {
            imdom.setStyle(c, "color", "#0F0")
            const root = imdom.getElement(c)
            setTimeout(() => imdom.setStyle(c, "color", "", root), 200);
        }

        imVisualTestHarness(c, tests);

        imLiveEditScratchpad(c);
    } imui.LayoutEnd(c);
}

function imLiveEditScratchpad(c: ImCache) {
    const s = im.GetInline(c, imLiveEditScratchpad) ?? im.Set(c, {
        open: false,
        code: "",
        fn: (c: ImCache) => {},
    });

    imdom.Hot(c, c => {
        if (im.If(c) && s.open) {
            imui.Begin(c, COL); {
                imui.Fixed(c,
                    0, NA, 10, PX,
                    10, PX, 0, NA,
                );
                imui.Size(c, 1000, PX, 600, PX);
                imui.Bg(c, cssVars.bg);

                if (im.IsFirstRender(c)) {
                    imdom.setStyle(c, "border", "1px solid black")
                }

                imui.Begin(c, ROW); imui.Flex(c); {
                    imui.Begin(c, ROW); imui.Flex(c); {
                        imdom.Str(c, "Scratcpad")
                    } imui.End(c);
                    imui.Begin(c, ROW); imui.Flex(c); {
                        imdom.Str(c, "Scratcpad")
                    } imui.End(c);
                } imui.End(c);
            } imui.End(c);
        } im.IfEnd(c)
    });
}

