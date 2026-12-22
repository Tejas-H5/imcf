import { el, ev, im, ImCache, imdom, key } from "imcf";
import { BLOCK, CENTER, COL, cssVars, EM, imui, INLINE, INLINE_BLOCK, LEFT, NA, PX, ROW, STRETCH } from "imcf/im-ui";
import {
    imVisualTestHarness,
    newVisualTest,
    newVisualTestFromBlogLang,
    VisualTest
} from "visual-testing-harness";
import * as tsc from "minimal-tsc";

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
import { clamp, inverseLerp, lerp } from "imcf/im-ui/components/math-utils";
import { imTextInputBegin, imTextInputEnd } from "imcf/im-ui/components/text-input";
import { defaultEditableTextAreaConfig, EditableTextAreaConfig, imHandleTextAreaEvent, imTextAreaBegin, imTextAreaEnd } from "imcf/im-ui/components/editable-text-area";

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
    // An example of how you can mark something as a draft:
    // (!import.meta.env.IS_PROD ? newVisualTestFromBlogLang(hotReloading, modules) : null),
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
].filter(t => !!t);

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

const editorConfig: EditableTextAreaConfig = {
    ...defaultEditableTextAreaConfig,
    useSpacesInsteadOfTabs: true,
};

// TODO:
// Nice to have:
// - pop out into new window
function imLiveEditScratchpad(c: ImCache) {
    let s; s = im.GetInline(c, imLiveEditScratchpad);
    if (!s) {
        const code = `
function imMain(c: ImCache) {
    imdom.ElBegin(c, el.DIV); {
        imdom.Str(c, "Hello world!");
    } imdom.ElEnd(c, el.DIV);
}
`;
        s = im.Set(c, {
            open: false,
            version: 0,
            code: code,
            visualTest: inlineTestFromCodeBlock(code, "ts - user code", modules),
        });
    }

    imdom.Hot(c, c => {
        const s2 = im.GetInline(c, imLiveEditScratchpad) ?? im.Set(c, {
            width: 900,
            height: 600,
            x: 0, y: 0,

            openT: 0,
            opaciT: 0,
            dragging: false,
            anim: 0,
        });

        const mouse = imdom.getMouse();

        imBlockBegin(c, BLOCK); imui.Fixed(c, 0, PX, 0, NA, 0, NA, 0, PX); {
            // Dictates where a fresh (0, 0) window will open on the screen.
            const originOffsetX = window.innerWidth;
            const originOffsetY = window.innerHeight / 4;

            const root = imBlockBegin(c, COL, STRETCH); {
                const rect = root.getBoundingClientRect();
                const centerX = rect.x + 0.5 * rect.width;
                const centerY = rect.y + 0.5 * rect.height;
                const x = lerp((window.innerWidth-originOffsetX)-rect.width, s2.x, s2.openT) + originOffsetX;
                const y = lerp((window.innerHeight-originOffsetY)-rect.height, s2.y, s2.openT) + originOffsetY;
                imui.AbsoluteXY(c, x, PX, y, PX);

                if (im.IsFirstRender(c)) {
                    imdom.setStyle(c, "maxHeight", "50vh");
                }

                if (s.open && s2.openT < 1) {
                    s2.openT = lerp(s2.openT, 1, 15 * im.getDeltaTimeSeconds(c));
                } else if (!s.open && s2.openT > 0) {
                    s2.openT = lerp(s2.openT, 0, 15 * im.getDeltaTimeSeconds(c));
                }

                // Maximising/minimizing animation logic
                const width = lerp(0, s2.width, s2.openT);
                const height = lerp(0, s2.height, s2.openT);
                if (im.Memo(c, width))  { imdom.setStyle(c, "minWidth", width + "px"); }
                if (im.Memo(c, height)) { imdom.setStyle(c, "minHeight", height + "px"); }

                imui.Begin(c, BLOCK); {
                    imui.Absolute(c, 
                        -15, PX, -15, PX,
                        -15, PX, -15, PX,
                    );
                    imui.ZIndex(c, -1);

                    const scaleState = im.GetInline(c, imLiveEditScratchpad) ?? im.Set(c, {
                        dragging: false,
                        xDir: 0, yDir: 0,
                    });

                    if (im.IsFirstRender(c)) {
                        imdom.setStyle(c, "userSelect", "none");
                    }

                    if (imdom.hasMousePress(c) && mouse.leftMouseButton) {
                        scaleState.dragging = true;
                    } else if (!mouse.leftMouseButton) {
                        scaleState.dragging = false;
                    }
                    if (scaleState.dragging) {
                        if (scaleState.xDir !== 0) {
                            if (scaleState.xDir < 0) {
                                s2.x += mouse.dx;
                            }
                            s2.width += scaleState.xDir * mouse.dx;
                        }
                        if (scaleState.yDir !== 0) {
                            if (scaleState.yDir < 0) {
                                s2.y += mouse.dy;
                            }
                            s2.height += scaleState.yDir * mouse.dy;
                        }
                    }

                    // Scale crosshairs code
                    let wantedCursor = "";
                    if (!scaleState.dragging) {
                        let xDir = 0, yDir = 0;
                        if (s.open) {
                            const halfWidth = (s2.width / 2) - 10;
                            const halfHeight = (s2.height / 2) - 10;
                            if (mouse.x < centerX - halfWidth) {
                                xDir = -1;
                            } else if (mouse.x > centerX + halfWidth) {
                                xDir = 1;
                            }
                            if (mouse.y < centerY - halfHeight) {
                                yDir = -1;
                            } else if (mouse.y > centerY + halfHeight) {
                                yDir = 1;
                            }

                            if (xDir < 0 && yDir < 0 || xDir > 0 && yDir > 0) {
                                wantedCursor = "nwse-resize";
                            } else if (xDir > 0 && yDir < 0 || xDir < 0 && yDir > 0) {
                                wantedCursor = "nesw-resize";
                            } else if (xDir !== 0) {
                                wantedCursor = "ew-resize";
                            } else if (yDir !== 0) {
                                wantedCursor = "ns-resize";
                            }
                        }
                        scaleState.xDir = xDir;
                        scaleState.yDir = yDir;
                    }

                    if (im.Memo(c, wantedCursor)) imdom.setStyle(c, "cursor", wantedCursor);
                } imui.End(c);

                // Top bar
                imBlockBegin(c, ROW, CENTER, LEFT); {
                    if (im.IsFirstRender(c)) {
                        imdom.setStyle(c, "border", "1px solid " + cssVars.fg);
                        imdom.setStyle(c, "paddingLeft", "10px");
                        imdom.setStyle(c, "cursor", "move");
                        imdom.setStyle(c, "userSelect", "none");
                    }

                    imui.Bg(c, cssVars.bg2);

                    if (imdom.hasMousePress(c) && mouse.leftMouseButton) {
                        s2.dragging = true;
                    } else if (!mouse.leftMouseButton) {
                        s2.dragging = false;
                    }
                    if (s2.dragging) {
                        const updateImmediately = Math.abs(s2.x - s2.x) < 0.001;

                        s2.x += mouse.dx;
                        s2.y += mouse.dy;

                        // Need this so that un-minimizing animates smoothly, but
                        // actually dragging the window is instant
                        if (updateImmediately) {
                            s2.x = s2.x;
                            s2.y = s2.y;
                        }
                    }

                    // This code prevents the draggable area from leaving view
                    const { size: topBarSize } = imdom.TrackSize(c);
                    const topBarWidth = topBarSize.width;
                    const topBarHeight = topBarSize.height;
                    s2.x = clamp(s2.x, -originOffsetX, window.innerWidth - topBarWidth - originOffsetX);
                    s2.y = clamp(s2.y, -originOffsetY, window.innerHeight - topBarHeight - originOffsetY);

                    imdom.Str(c, "Scratchpad");

                    imui.Flex1(c);
                    if (imButtonIsClicked(c, s.open ? "-" : "+", s.open)) {
                        s.open = !s.open
                    }
                } imBlockEnd(c);

                const windowFadeTime = 0.1;
                let mouseOver = false;
                if (imdom.hasMouseOver(c) && s2.opaciT < 1) {
                    s2.opaciT += im.getDeltaTimeSeconds(c) / windowFadeTime
                    mouseOver = true;
                } else if (!imdom.hasMouseOver(c) && s2.opaciT > 0) {
                    s2.opaciT -= im.getDeltaTimeSeconds(c) / windowFadeTime
                }
                const windowOpacity = lerp(0.5, 1, s2.opaciT);

                if (im.Memo(c, mouseOver)) {
                    imdom.setStyle(c, "userSelect", mouseOver ? "" : "none");
                }

                // Window
                if (im.If(c) && s.open) {
                    imBlockBegin(c, ROW, STRETCH); imui.Flex(c); {
                        imui.Opacity(c, windowOpacity);
                        imui.Bg(c, cssVars.bg);

                        const split = im.GetInline(c, imLiveEditScratchpad) ??
                            im.Set(c, { vSplit: 0.5, dragging: false });

                        // TODO: the code we wrote
                        imui.Begin(c, COL); imui.Flex(c, split.vSplit); imui.ScrollOverflow(c); {
                            im.KeyedBegin(c, s.visualTest); {
                                imRenderWithErrorBoundary(c, s.visualTest.renderFn);
                            } im.KeyedEnd(c);
                        } imui.End(c);

                        // Middle draggable splitter thing
                        imui.Begin(c, BLOCK); imui.Size(c, 10, PX, 0, NA); {
                            const mouse = imdom.getMouse();
                            if (imdom.hasMousePress(c) && mouse.leftMouseButton) split.dragging = true;
                            if (!mouse.leftMouseButton) split.dragging = false;

                            if (im.IsFirstRender(c)) imdom.setStyle(c, "transition", "background-color 0.1s ease-in");
                            if (im.IsFirstRender(c)) imdom.setStyle(c, "cursor", "ew-resize");
                            if (im.IsFirstRender(c)) imdom.setStyle(c, "userSelect", "none");

                            imui.Bg(c, (imdom.hasMouseOver(c) || split.dragging) ? cssVars.fg : "");

                            if (im.Memo(c, mouse.x) && split.dragging) {
                                const rect = root.getBoundingClientRect();
                                split.vSplit = inverseLerp(mouse.x, rect.left, rect.right);
                            }
                        } imui.End(c);

                        imui.Begin(c, BLOCK); imui.Flex(c, 1 - split.vSplit); imui.ScrollOverflow(c); {
                            if (im.IsFirstRender(c)) {
                                imdom.setStyle(c, "fontFamily", "monospace");
                                imdom.setStyle(c, "fontSize", "0.9rem");
                            }

                            const [, textArea] = imTextAreaBegin(c, {
                                value: s.code,
                                version: s.version,
                            }); {
                                if (im.IsFirstRender(c)) {
                                    imdom.setAttr(c, "spellcheck", "false");
                                }

                                const ev = imHandleTextAreaEvent(c, textArea, editorConfig);
                                if (ev) {
                                    if (ev.newText !== undefined) {
                                        try {
                                            s.code = ev.newText;
                                            s.version += 1;
                                            const newVisualTest = inlineTestFromCodeBlock(s.code, "ts - user code", modules)
                                            s.visualTest = newVisualTest;
                                            const fn = newVisualTest.renderFn; 
                                            s.visualTest.renderFn = (c: ImCache) => {
                                                imdom.Hot(c, fn);
                                            }
                                        } catch (e) {
                                            console.error(e)
                                        }
                                    }
                                }
                            } imTextAreaEnd(c);
                        } imui.End(c);
                    } imBlockEnd(c);
                } im.IfEnd(c);
            } imBlockEnd(c);
        } imBlockEnd(c);
    });
}

function imRenderWithErrorBoundary(
    c: ImCache,
    test: (c: ImCache) => void,
) {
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

function newInlineTestState(): InlineTestState {
    return {
        logs:   [],
        warns:  [],
        errors: [],
    };
}
type InlineTestState = {
    logs:   unknown[][];
    warns:  unknown[][];
    errors: unknown[][];
};
function pushLog(logs: any[], vals: any) {
    logs.push(vals);
    if (logs.length > 10) {
        logs.shift();
    }
    console.log(...vals);
}

function inlineTestFromCodeBlock(
    code: string,
    language: string,
    userModules: tsc.Module[],
    diff?: string
) {
    const testState = newInlineTestState();
    const consoleStub = {
        log: (...vals: unknown[]) =>   pushLog(testState.logs, vals),
        warn: (...vals: unknown[]) =>  pushLog(testState.warns, vals),
        error: (...vals: unknown[]) => pushLog(testState.errors, vals),
    };

    const modules: tsc.Module[] = [
        ...userModules,
        { namespace: "console", env: consoleStub },
    ];

    const transformResult = tsc.transform(code, modules);

    const firstMethod = Object.values(transformResult.values)
            .filter(m => m.name.startsWith("im"))[0] ?? undefined;

    return {
        typescriptOriginal: code,
        typescriptToDiffAgainst: diff,
        compiledJavascript: transformResult.javaScript,
        renderFn: (c: ImCache) => {
            if (im.If(c) && transformResult.error) {
                imui.Begin(c, BLOCK); {
                    imdom.Str(c, "An error has occured during compilation");
                } imui.End(c);
                imui.Begin(c, BLOCK); {
                    imdom.Str(c, transformResult.error);
                } imui.End(c);
                imdom.Str(c, transformResult.codeGenCode);
            } else { 
                im.Else(c)
                
                const tryState = im.Try(c); try {
                    if (im.If(c) && tryState.err) {
                        imui.Begin(c, BLOCK); {
                            imdom.Str(c, "An error has occured at runtime:");
                        } imui.End(c);
                        imui.Begin(c, BLOCK); {
                            imdom.Str(c, tryState.err);
                        } imui.End(c);

                        const state = im.GetInline(c, inlineTestFromCodeBlock) ??
                                im.Set(c, { isUndefinedError: false });

                        if (im.Memo(c, tryState.err)) {
                            state.isUndefinedError = false;
                            if (tryState.err instanceof Error) {
                                if (tryState.err.message.endsWith("is not defined")) {
                                    state.isUndefinedError = true;
                                }
                            }
                        }

                        if (im.If(c) && state.isUndefinedError) {
                            imui.Begin(c, BLOCK); {
                                imdom.Str(c, transformResult.javaScript);
                            } imui.End(c);
                        } im.IfEnd(c);
                    } else { 
                        im.Else(c);

                        imdom.Hot(c, c => {
                            if (im.IsFirstRender(c)) {
                                testState.logs.length = 0;
                                testState.warns.length = 0;
                                testState.errors.length = 0;
                            }

                            firstMethod?.(c);
                            if (im.If(c) && testState.logs.length > 0) {
                                imui.Begin(c, BLOCK); {
                                    imdom.Str(c, "Logs");
                                } imui.End(c);
                                imui.Begin(c, BLOCK); {
                                    im.For(c); for (const logLine of testState.logs) {
                                        imui.Begin(c, BLOCK); {
                                            im.For(c); for (const val of logLine) {
                                                imdom.StrFmt(c, val, JSON.stringify);
                                                imdom.Str(c, " ");
                                            } im.ForEnd(c);
                                        } imui.End(c);
                                    } im.ForEnd(c);
                                } imui.End(c);
                            } im.IfEnd(c);
                        })
                    } im.IfEnd(c);
                } catch(err) {
                    im.Catch(c, tryState, err);
                } im.TryEnd(c, tryState);
            } im.IfEnd(c);
        }
    };
}
