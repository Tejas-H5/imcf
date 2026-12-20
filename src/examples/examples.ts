import { el, ev, im, ImCache, imdom, key } from "imcf";
import { BLOCK, CENTER, COL, cssVars, EM, imui, INLINE, INLINE_BLOCK, LEFT, NA, PX, ROW, STRETCH } from "imcf/im-ui";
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
import { imBlockBegin, imBlockEnd } from "./common";
import { imButtonIsClicked } from "imcf/im-ui/components/button";
import { lerp } from "imcf/im-ui/components/math-utils";

function imDivBegin(c: ImCache) {
    return imdom.ElBegin(c, el.DIV);
}

function imDivEnd(c: ImCache) {
    imdom.ElEnd(c, el.DIV);
}

const imStr = imdom.Str;

function imButtonIsClickedExample(c: ImCache, text: string): MouseEvent | null {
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
        imButtonIsClicked: imButtonIsClickedExample,
        imFpsCounterSimple,
        imStr,
        imBenchmarkRunner,
    }}
]

const tests: VisualTest[] = [
    newVisualTestFromBlogLang(overview, modules),
    newVisualTestFromBlogLang(installing, modules),
    newVisualTestFromBlogLang(tutorial0, modules),
    newVisualTestFromBlogLang(hotReloading, modules),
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
        const s2 = im.GetInline(c, imLiveEditScratchpad) ?? im.Set(c, {
            openWidth: 800,
            openHeight: 600,
            openX: 0, openY: 0,

            dragging: false,
            x: 0, y: 0,
            width: 0,
            height: 0,
        });

        const mouse = imdom.getMouse();

        let wy;
        const root = imBlockBegin(c, COL, STRETCH); {
            imui.Fixed(c, 0, NA, -s2.x, PX, -s2.y, PX, 0, NA);
            imui.Padding(c, 
                10, PX,
                10, PX,
                10, PX,
                10, PX,
            )

            let wantedWidth = 0, wantedHeight = 0, wantedX = 0, wantedY = 0;
            if (s.open) {
                wantedWidth = s2.openWidth;
                wantedHeight = s2.openHeight;
                wantedX = s2.openX;
                wantedY = s2.openY;
            }
            wy = wantedY;

            // Maximising/minimizing animation logic
            const sens = 20;
            s2.width = lerp(s2.width, wantedWidth, sens * im.getDeltaTimeSeconds(c));
            s2.height = lerp(s2.height, wantedHeight, sens * im.getDeltaTimeSeconds(c));
            s2.x = lerp(s2.x, wantedX, sens * im.getDeltaTimeSeconds(c));
            s2.y = lerp(s2.y, wantedY, sens * im.getDeltaTimeSeconds(c));
            if (im.Memo(c, s2.width))  { imdom.setStyle(c, "minWidth", s2.width + "px"); }
            if (im.Memo(c, s2.height)) { imdom.setStyle(c, "minHeight", s2.height + "px"); }

            // Scale crosshairs code
            {
                const centerX = window.innerWidth + s2.openX - s2.width / 2;
                const centerY = window.innerHeight + s2.openY - s2.height / 2;

                let xDir = 0, yDir = 0;
                if (mouse.x < centerX - s2.width / 4) {
                    xDir = -1;
                } else if (mouse.x > centerX + s2.width / 4) {
                    xDir = 1;
                }
                if (mouse.y < centerY - s2.height / 4) {
                    yDir = -1;
                } else if (mouse.y > centerY + s2.height / 4) {
                    yDir = 1;
                }

                let wantedCursor = "move"
                if (xDir < 0 && yDir < 0 || xDir > 0 && yDir > 0) {
                    wantedCursor = "nwse-resize";
                } else if (xDir > 0 && yDir < 0 || xDir < 0 && yDir > 0) {
                    wantedCursor = "nesw-resize";
                } else if (xDir !== 0) {
                    wantedCursor = "ew-resize";
                } else {
                    wantedCursor = "ns-resize";
                }

                if (im.Memo(c, wantedCursor)) imdom.setStyle(c, "cursor", wantedCursor);
                if (im.IsFirstRender(c)) {
                    imdom.setStyle(c, "userSelect", "none");
                }
            }

            // Top bar
            imBlockBegin(c, ROW, CENTER, LEFT); {
                imui.Bg(c, cssVars.bg2);

                if (im.IsFirstRender(c)) {
                    imdom.setStyle(c, "cursor", "move");
                    imdom.setStyle(c, "userSelect", "none");
                }

                if (imdom.hasMousePress(c) && mouse.leftMouseButton) {
                    s2.dragging = true;
                } else if (!mouse.leftMouseButton) {
                    s2.dragging = false;
                }
                if (s2.dragging) {
                    const updateImmediately = Math.abs(s2.openX - s2.x) < 0.001;

                    s2.openX += mouse.dx;
                    s2.openY += mouse.dy;

                    // Need this so that un-minimizing animates smoothly, but
                    // actually dragging the window is instant
                    if (updateImmediately) {
                        s2.x = s2.openX;
                        s2.y = s2.openY;
                    }

                    if (s2.openX < -window.innerWidth + s2.width)   { s2.openX = -window.innerWidth + s2.width; }
                    if (s2.openY < -window.innerHeight + s2.height) { s2.openY = -window.innerHeight + s2.height; }
                    if (s2.openX > 0) { s2.openX = 0 }
                    if (s2.openY > 0) { s2.openY = 0; }
                }

                imdom.Str(c, "Scratchpad");

                imui.Flex1(c);
                if (imButtonIsClicked(c, s.open ? "-" : "+", s.open)) {
                    s.open = !s.open
                }
            } imBlockEnd(c);

            // Window
            imBlockBegin(c, COL, CENTER, LEFT); imui.Flex(c); {
                imui.Bg(c, cssVars.bg);
                if (im.IsFirstRender(c)) {
                    imdom.setStyle(c, "cursor", "default")
                }
            } imBlockEnd(c);
        } imBlockEnd(c);
        imdom.Str(c, wy);
        imdom.Str(c, s2.y);
    });
}
