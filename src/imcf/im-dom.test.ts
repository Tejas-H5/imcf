import * as test from "testing";
import * as domino from "domino";
import { im, ImCache, DomAppender, el, imdom } from "imcf";

const filename = __FILEPATH__;
test.file(filename);
// NOTE: im is assumed correct here.

type TestState = {
    c: ImCache;
    root: HTMLElement;
}

const window = domino.createWindow("<html><body></body></html>");
const document = window.document;
imdom.setWindow(window);

function newTestState(): TestState {
    const c = im.newCache();

    // @ts-expect-error domino doesn't have a replaceChildren method.
    // TODO: contribute this upstream
    document.body.removeChildren();

    const root = document.body;

    root.replaceChildren = (...nodes: Node[]) => {
        console.log("Replacing")
        for (let i = 0; i < root.children.length; i++) {
            root.children[i].remove();
        }
        for (const child of nodes) {
            root.appendChild(child)
        }
    }

    return {c, root: root as unknown as HTMLElement };
}

function imTestBegin(r: test.Result, c: ImCache, root: HTMLElement): TestState {
    im.CacheBegin(c);
    imdom.Begin(c, root);

    return {
        c,
        root,
    };
}

function imTestEnd(c: ImCache, root: HTMLElement, r: test.Result) {
    imdom.End(c, root);
    im.CacheEnd(c);
}

function testChildAt(r: test.Result, el: HTMLElement, idx: number, type: string): HTMLElement {
    const child = el.children[idx];
    test.assert(r, child.tagName === type);
    return el.children[idx] as HTMLElement;
}

function testChildTextAt(r: test.Result, el: HTMLElement, idx: number, text: string): HTMLElement {
    // el.children is inconsistent with el.childNodes for some reason, idk why.
    // Could be some other hidden issue in the tests also.
    const child = el.childNodes[idx] as HTMLElement;
    test.assert(r, child.tagName === "DIV");
    test.assert(r, child.textContent === text);
    return child;
}

function imTextEl(r: test.Result, c: ImCache, text: string) {
    const root = imDivBegin(r, c); {
        imdom.Str(c, text);
    } imDivEnd(r, c);
    return root;
}

function imDivBegin(r: test.Result, c: ImCache): DomAppender<HTMLDivElement> {
    return imdom.ElBegin(c, el.DIV);
}
function imDivEnd(r: test.Result, c: ImCache) {
    imdom.ElEnd(c, el.DIV);
}

function testChildCount(r: test.Result, el: HTMLElement, count: number) {
    test.assertEqual(r, el.children.length, count);
}

test.group("Dom trivial building logic", [], () => {
    test.add("One item", r => {
        const { c, root } = newTestState();

        imTestBegin(r, c, root); {
            imTextEl(r, c, "A");
        } imTestEnd(c, root, r);

        testChildCount(r, root, 1);
        testChildAt(r, root, 0, "DIV");
    });

    test.add("Multiple items", r => {
        const { c, root } = newTestState();
        imTestBegin(r, c, root); {
            imTextEl(r, c, "A");
            imTextEl(r, c, "B");
        } imTestEnd(c, root, r);

        testChildCount(r, root, 2);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
    });

    test.add("Nested items", r => {
        const { c, root } = newTestState();

        imTestBegin(r, c, root); {
            imDivBegin(r, c); {
                imTextEl(r, c, "A");
            } imDivEnd(r, c);
            imDivBegin(r, c); {
                imTextEl(r, c, "B");
                imTextEl(r, c, "C");
            } imDivEnd(r, c);
        } imTestEnd(c, root, r);

        testChildCount(r, root, 2);

        const div1 = testChildAt(r, root, 0, "DIV");
        testChildCount(r, div1, 1);
        testChildTextAt(r, div1, 0, "A");

        const div2 = testChildAt(r, root, 1, "DIV");
        testChildTextAt(r, div2, 0, "B");
        testChildTextAt(r, div2, 1, "C");
    });

    test.add("Same item in multiple places", r => {
        const { c, root } = newTestState();

        function imRender(a: boolean): [HTMLElement, HTMLElement] {
            let dstA, dstB;

            imTestBegin(r, c, root); {
                const div = imdom.ElBeginOffscreen(c, el.DIV); {
                    imdom.Str(c, "*");
                } imdom.ElEnd(c, el.DIV);

                dstA = imDivBegin(r, c); {
                    imTextEl(r, c, "=======");
                    if (im.If(c) && a) {
                        imdom.AppendHere(c, div);
                    } im.IfEnd(c);
                    imTextEl(r, c, "=======");
                } imDivEnd(r, c);

                dstB = imDivBegin(r, c); {
                    imTextEl(r, c, "=======");
                    if (im.If(c) && !a) {
                        imdom.AppendHere(c, div);
                    } im.IfEnd(c);
                    imTextEl(r, c, "=======");
                } imDivEnd(r, c);
            } imTestEnd(c, root, r);

            return [dstA.root, dstB.root];
        }

        for (let i = 0; i < 4; i++) {
            const isA = i % 2 === 0;
            const [dstA, dstB] = imRender(isA);

            let target, other;
            if (isA) {
                target = dstA;
                other = dstB;
            } else {
                target = dstB;
                other = dstA;
            }

            testChildCount(r, target, 3);
            testChildTextAt(r, target, 0, "=======");
            testChildTextAt(r, target, 1, "*");
            testChildTextAt(r, target, 2, "=======");

            testChildCount(r, other, 2);
        }
    });

    test.add("Multiple items under the same dom node", r => {
        const { c, root } = newTestState();

        let commandLayer: DomAppender<HTMLElement>;

        imTestBegin(r, c, root); {
            commandLayer = imdom.ElBegin(c, el.DIV); imdom.FinalizeDeferred(c); {
            } imdom.ElEnd(c, el.DIV);

            function imKeyboardShortcut(c: ImCache, name: string, keys: string) {
                imTextEl(r, c, name);

                imdom.AppenderBegin(c, commandLayer); {
                    imTextEl(r, c, "[" + keys + "]");
                } imdom.AppenderEnd(c, commandLayer);
            }

            imKeyboardShortcut(c, "Cut", "Ctrl+X");
            imKeyboardShortcut(c, "Copy", "Ctrl+C");
            imKeyboardShortcut(c, "Paste", "Ctrl+V");
        } imTestEnd(c, root, r);

        testChildCount(r, root, 4);
        testChildCount(r, commandLayer.root, 3);
        testChildTextAt(r, commandLayer.root, 0, "[Ctrl+X]");
        testChildTextAt(r, commandLayer.root, 1, "[Ctrl+C]");
        testChildTextAt(r, commandLayer.root, 2, "[Ctrl+V]");
    });
});

test.group("Dom in-place diffing logic", [], () => {
    test.add("One item", r => {
        function render(c: ImCache, root: HTMLElement, renderA: boolean) {
            imTestBegin(r, c, root); {
                if (im.If(c) && renderA) {
                    imTextEl(r, c, "A");
                } im.IfEnd(c);
            } imTestEnd(c, root, r);
        }

        const { c, root } = newTestState();

        for (let i = 0; i < 4; i++) {
            if (i % 2 === 0) {
                render(c, root, false);
                testChildCount(r, root, 0);
            } else {
                render(c, root, true);
                testChildCount(r, root, 1);
                testChildTextAt(r, root, 0, "A");
            }
        }
    });

    test.add("One item - Insert before", r => {
        function render(c: ImCache, root: HTMLElement, renderA: boolean) {
            imTestBegin(r, c, root); {
                if (im.If(c) && renderA) {
                    imTextEl(r, c, "A");
                } im.IfEnd(c);
                imTextEl(r, c, "B");
            } imTestEnd(c, root, r);
        }

        const { c, root } = newTestState();

        for (let i = 0; i < 4; i++) {
            if (i % 2 === 0) {
                render(c, root, false);
                testChildCount(r, root, 1);
                testChildTextAt(r, root, 0, "B");
            } else {
                render(c, root, true);
                testChildCount(r, root, 2);
                testChildTextAt(r, root, 0, "A");
                testChildTextAt(r, root, 1, "B");
            }
        }
    });

    test.add("One item - Insert after", r => {
        function render(c: ImCache, root: HTMLElement, renderA: boolean) {
            imTestBegin(r, c, root); {
                imTextEl(r, c, "B");
                if (im.If(c) && renderA) {
                    imTextEl(r, c, "A");
                } im.IfEnd(c);
            } imTestEnd(c, root, r);
        }

        const { c, root } = newTestState();

        for (let i = 0; i < 4; i++) {
            if (i % 2 === 0) {
                render(c, root, false);
                testChildCount(r, root, 1);
                testChildTextAt(r, root, 0, "B");
            } else {
                render(c, root, true);
                testChildCount(r, root, 2);
                testChildTextAt(r, root, 0, "B");
                testChildTextAt(r, root, 1, "A");
            }
        }
    });

    test.add("One item - Before and after", r => {
        function render(c: ImCache, root: HTMLElement, renderAAndC: boolean) {
            imTestBegin(r, c, root); {
                if (im.If(c) && renderAAndC) {
                    imTextEl(r, c, "A");
                } im.IfEnd(c);
                imTextEl(r, c, "B");
                if (im.If(c) && renderAAndC) {
                    imTextEl(r, c, "C");
                } im.IfEnd(c);
            } imTestEnd(c, root, r);
        }

        const { c, root } = newTestState();

        for (let i = 0; i < 4; i++) {
            if (i % 2 === 0) {
                render(c, root, false);
                testChildCount(r, root, 1);
                testChildTextAt(r, root, 0, "B");
            } else {
                render(c, root, true);
                testChildCount(r, root, 3);
                testChildTextAt(r, root, 0, "A");
                testChildTextAt(r, root, 1, "B");
                testChildTextAt(r, root, 2, "C");
            }
        }
    });

    test.add("One item - Between", r => {
        function render(c: ImCache, root: HTMLElement, renderB: boolean) {
            imTestBegin(r, c, root); {
                imTextEl(r, c, "A");
                let n = renderB ? 1 : 0;
                im.For(c); for(let i = 0; i < n; i++) {
                    imTextEl(r, c, "B");
                } im.ForEnd(c);
                imTextEl(r, c, "C");
            } imTestEnd(c, root, r);
        }

        const { c, root } = newTestState();

        for (let i = 0; i < 4; i++) {
            if (i % 2 === 0) {
                render(c, root, false);
                testChildCount(r, root, 2);
                testChildTextAt(r, root, 0, "A");
                testChildTextAt(r, root, 1, "C");
            } else {
                render(c, root, true);
                testChildCount(r, root, 3);
                testChildTextAt(r, root, 0, "A");
                testChildTextAt(r, root, 1, "B");
                testChildTextAt(r, root, 2, "C");
            }
        }
    });

    test.add("Replacement - one item", r => {
        function render(c: ImCache, root: HTMLElement, renderA: boolean) {
            imTestBegin(r, c, root); {
                if (im.If(c) && renderA) {
                    imTextEl(r, c, "A");
                } else {
                    im.Else(c);
                    imTextEl(r, c, "B");
                } im.IfEnd(c);
            } imTestEnd(c, root, r);
        }

        const { c, root } = newTestState();

        for (let i = 0; i < 4; i++) {
            if (i % 2 === 0) {
                render(c, root, false);
                testChildCount(r, root, 1);
                testChildTextAt(r, root, 0, "B");
            } else {
                render(c, root, true);
                testChildCount(r, root, 1);
                testChildTextAt(r, root, 0, "A");
            }
        }
    });

    test.add("Replacement - two items", r => {
        function render(c: ImCache, root: HTMLElement, renderA: boolean) {
            imTestBegin(r, c, root); {
                if (im.If(c) && renderA) {
                    imTextEl(r, c, "A");
                } else {
                    im.Else(c);
                    imTextEl(r, c, "B");
                    imTextEl(r, c, "C");
                } im.IfEnd(c);
            } imTestEnd(c, root, r);
        }

        const { c, root } = newTestState();

        for (let i = 0; i < 4; i++) {
            if (i % 2 === 0) {
                render(c, root, true);
                testChildCount(r, root, 1);
                testChildTextAt(r, root, 0, "A");
            } else {
                render(c, root, false);
                testChildCount(r, root, 2);
                testChildTextAt(r, root, 0, "B");
                testChildTextAt(r, root, 1, "C");
            }
        }
    });

    test.group("Nesting conditionals", [], () => {
        function renderIfIf( 
            r: test.Result,
            c: ImCache,
            root: HTMLElement,
            bit1: boolean,
            bit2: boolean,
        ) {
            imTestBegin(r, c, root); {
                if (im.If(c) && !bit1) {
                    if (im.If(c) && !bit2) {
                        imTextEl(r, c, "A");
                    } else {
                        im.Else(c);
                        imTextEl(r, c, "B");
                    } im.IfEnd(c);
                } else {
                    im.Else(c);
                    if (im.If(c) && !bit2) {
                        imTextEl(r, c, "C");
                    } else {
                        im.Else(c);
                        imTextEl(r, c, "D");
                    } im.IfEnd(c);
                } im.IfEnd(c);
            } imTestEnd(c, root, r);
        }

        const values = [
            { bits: [false, false], text: "A" },
            { bits: [false, true],  text: "B" },
            { bits: [true, false], text: "C" },
            { bits: [true, true],  text: "D" },
        ];

        for (const startVal of values) {
            for (const endVal of values) {
                test.add(`Nested - ${startVal.text} -> ${endVal.text}`, r => {
                    const { c, root } = newTestState();

                    renderIfIf(r, c, root, startVal.bits[0], startVal.bits[1]); {
                        testChildCount(r, root, 1);
                        testChildTextAt(r, root, 0, startVal.text);
                    }

                    renderIfIf(r, c, root, endVal.bits[0], endVal.bits[1]); {
                        testChildCount(r, root, 1);
                        testChildTextAt(r, root, 0, endVal.text);
                    }
                });
            }
        }
    });
});


test.group("Hot reloading", [] , () => {
    test.add("im.IsFirstRender needs to re-trigger for hot-reloading", r => {
        const messages: string[] = [];
            const { c, root } = newTestState();
            const [anim, shouldStart] = imdom.createOrUpdateAnimationLoop(c, root, c => {
            if (im.IsFirstRender(c)) {
                messages.push("Started rendering");
            }
                imTextEl(r, c, "A");
        });
            // Nothing rendered
        test.checkEqual(r, shouldStart, true);
        test.checkDeepEqual(r, messages, []);
        testChildCount(r, root, 0);
            // First render
        anim.imMain(anim.c, true);
        test.checkDeepEqual(r, messages, ["Started rendering"]);
        testChildCount(r, root, 1);
        testChildTextAt(r, root, 0, "A");
            // Second render
        anim.imMain(anim.c, true);
        test.checkDeepEqual(r, messages, ["Started rendering"]);
            // First hot-reload
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            if (im.IsFirstRender(c)) {
                messages.push("Started rendering a second thing");
            }
                imTextEl(r, c, "A");
        });
        anim.imMain(anim.c, true);
        test.checkDeepEqual(r, messages, [
            "Started rendering",
            "Started rendering a second thing",
        ]);
    });

    test.add("Hot-reload - should be able to change text", r => {
        const { c, root } = newTestState();
            const [anim] = imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
        });
        anim.imMain(anim.c, true);
        testChildCount(r, root, 1);
        testChildTextAt(r, root, 0, "A");
            imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "B");
        });
        anim.imMain(anim.c, true);
        testChildCount(r, root, 1);
        testChildTextAt(r, root, 0, "B");
    });
    
    test.add("im.Hot - state extraction", r => {
        const { c, root } = newTestState();
            test.section(r, "Initial")
        const [anim] = imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            imTextEl(r, c, "B");
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildCount(r, root, 3);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");
            test.section(r, "State extraction")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            im.Hot(c, c => {
            imTextEl(r, c, "B");
            })
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");
    })

    test.add("im.Hot - state consolidation", r => {
        const { c, root } = newTestState();

        test.section(r, "Initial")
        const [anim] = imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            imTextEl(r, c, "B");
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildCount(r, root, 3);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");

        test.section(r, "State extraction")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            im.Hot(c, c => {
            imTextEl(r, c, "B");
            })
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");

        test.section(r, "consolidate")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            imTextEl(r, c, "B");
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");
    })

    test.add("im.Hot - state extraction and remove", r => {
        const { c, root } = newTestState();

        test.section(r, "Initial")
        const [anim] = imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            imTextEl(r, c, "B");
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildCount(r, root, 3);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");

        test.section(r, "State extraction")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            im.Hot(c, c => {
            imTextEl(r, c, "B");
            })
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");

        test.section(r, "remove")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            im.Hot(c, c => {
            })
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "C")

        test.section(r, "consolidate")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "C")
    })

    test.add("im.Hot - state extraction and append", r => {
        const { c, root } = newTestState();

        test.section(r, "Initial")
        const [anim] = imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            imTextEl(r, c, "B");
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildCount(r, root, 3);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");

        test.section(r, "State extraction")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            im.Hot(c, c => {
            imTextEl(r, c, "B");
            })
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B");
        testChildTextAt(r, root, 2, "C");

        test.section(r, "append")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            im.Hot(c, c => {
            imTextEl(r, c, "B");
            imTextEl(r, c, "B2");
            })
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B")
        testChildTextAt(r, root, 2, "B2")
        testChildTextAt(r, root, 3, "C");

        test.section(r, "consolidate")
        imdom.createOrUpdateAnimationLoop(c, root, c => {
            imTextEl(r, c, "A");
            imTextEl(r, c, "B");
            imTextEl(r, c, "B2");
            imTextEl(r, c, "C");
        });
        anim.imMain(anim.c, true);
        testChildTextAt(r, root, 0, "A");
        testChildTextAt(r, root, 1, "B")
        testChildTextAt(r, root, 2, "B2")
        testChildTextAt(r, root, 3, "C");
    })
})
