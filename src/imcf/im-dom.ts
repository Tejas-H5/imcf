import { imMain } from "examples/examples";
import { assert } from "./assert";
import { EL } from "./el";
import { EL_SVG } from "./elsvg";
import { EV } from "./ev";
import { im, ImCache, ImCacheEntries, ImCacheRerenderFn } from "./im-core";
import { KEY } from "./key";

///////////////////////////
// Global state !!!

let win = (typeof window === "undefined" ? undefined : window) as Window;
let doc = (typeof document === "undefined" ? undefined : document) as Document;

/**
 * For testing reasons only
 */
function setWindow(window: Window) {
    win = window;
    doc = win.document;
}

///////////////////////////
// DOM-node management

export type ValidElement = HTMLElement | SVGElement;
export type AppendableElement = (ValidElement | Text);

/**
 * The children of this dom node get diffed and inserted as soon as you call `EndEl`
 */
const FINALIZE_IMMEDIATELY = 0;
/**
 * The diffing and inserting will be deferred to when we do `DomRootEnd` instead. Useful for portal-like rendering.
 * BTW. wouldn't deferring a region just break all finalize_immediately code anyway though? We should just remove this and
 * defer everything. Some code migration will be required.
 */
const FINALIZE_DEFERRED = 1; // TOOD: finalize_manually

export type FinalizationType
    = typeof FINALIZE_IMMEDIATELY
    | typeof FINALIZE_DEFERRED;

/**
 * NOTE: This dom appender is true immediate mode. No control-flow annotations are required for the elements to show up at the right place.
 * However, you do need to store your dom appender children somewhere beforehand for stable references. 
 * That is what the im.Cache helps with - but the im.Cache does need control-flow annotations to work. eh, It is what it is
 */
export type DomAppender<E extends AppendableElement = AppendableElement> = {
    label?: string; // purely for debug

    root: E;
    keyRef: KeyRef<string>; // Could be a key, or a dom element. Used to check pairs are linining up corectly.

    /**
     * Set this to true manually when you want to manage the DOM children yourself.
     * Hopefully that isn't all the time. If it is, then the framework isn't doing you too many favours.
     * Good use case: You have to manage hundreds of thousands of DOM nodes. 
     * From my experimentation, it is etiher MUCH faster to do this yourself instead of relying on the framework, or about the same,
     * depending on how the browser has implemented DOM node rendering.
     * Also will be needed for 3rd party lib integrations.
     */
    manualDom: boolean;
    // Text nodes, for example, cannot be appended to.
    isAppendable: boolean; 

    /* This is the very root of this dom tree (not the parent or the root of this appender) */
    domRoot: DomAppender<ValidElement> | null;

    cursor: DomAppender<ValidElement> | null;
    parent: DomAppender<ValidElement> | null;
    firstChild: DomAppender<ValidElement> | null;
    lastChild: DomAppender<ValidElement> | null;
    nextSibling: DomAppender<ValidElement> | null;
    previousSibling: DomAppender<ValidElement> | null;

    /* if FINALIZE_IMMEDIATELY, the final pass can ignore this. */
    finalizeType: FinalizationType; 

    /**
     * Dedicated finalization list instead of recursing through every element at the end.
     * This is because deferring the finalization of an element is very uncommon, so I don't
     * want to eat the performance penalty of the recursion just to finalize 2 things
     */
    deferList: DomAppender<ValidElement>[] | undefined;
};

function newDomAppender<E extends AppendableElement>(
    root: E,
    domRoot: DomAppender<ValidElement> | null,
    appendable: boolean,
    keyRef: KeyRef<string>,
): DomAppender<E> {
    return {
        root,
        keyRef: keyRef,
        isAppendable: appendable,
        parent: null,
        cursor: null,
        firstChild: null,
        lastChild: null,
        nextSibling: null,
        previousSibling: null,
        manualDom: false,
        finalizeType: FINALIZE_IMMEDIATELY,

        // If null, it will get set to itself later.
        domRoot: domRoot,
        deferList: domRoot === null ? [] : undefined,
    };
}


/**
 * This method attempts to diff the dom while we walk it. 
 * it's useful for the dom node to be inserted into the right position in the tree immediately.
 * (TODO: when moveBefore becomes Generally Available, we can just use that and this won't matter
 * so much)
 */
function appendToDomRoot(a: DomAppender<ValidElement>, child: DomAppender<any>) {
    if (a.cursor === child) {
        a.cursor = a.cursor.nextSibling;
    } else if (child.parent !== a) {
        removeDomAppender(child);
        child.parent = a;

        if (a.cursor === null) {
            // console.log("appended");
            // no cursor; insert new children at the end
            a.root.appendChild(child.root)
            if (a.firstChild === null) {
                assert(a.lastChild === null);
                a.firstChild = child;
                a.lastChild = child;
                assert(child.previousSibling === null)
                assert(child.nextSibling === null)
            } else {
                assert(a.lastChild !== null);
                a.lastChild.nextSibling = child;
                child.previousSibling = a.lastChild;
                a.lastChild = child;
                assert(child.nextSibling === null)
            }
        } else {
            // console.log("Inserted before");

            // insert new children before the cursor
            a.root.insertBefore(child.root, a.cursor.root)

            if (a.firstChild === a.cursor) {
                a.firstChild = child;
            }
            child.nextSibling = a.cursor;
            child.previousSibling = a.cursor.previousSibling;
            if (child.previousSibling !== null) {
                child.previousSibling.nextSibling = child;
            }
            child.nextSibling.previousSibling = child;
        }
    } else {
        // child is already under a, so doesn't need insertion. 
        // We still need to detach dom nodes between `nextChild` and `child`.
        while (a.cursor !== null && a.cursor !== child) {
            // console.log("removed", a.cursor.root.textContent);
            const nextChild = a.cursor.nextSibling;
            a.cursor.root.remove();
            removeDomAppender(a.cursor);
            a.cursor = nextChild;
        }

        // Iterate our cursor
        if (a.cursor !== null) {
            a.cursor = a.cursor.nextSibling;
        }

        /**
         * Due to how im-core works, we'll mainly try to handle insertion/removal properly
         * We could write code to make it so that only the smallest # of elements get shuffled around, 
         * but this means that the choice for which dom element loses it's internal state i.e scroll 
         * position (this happens when you remove and re-insert a dom node) is dependent on # of children being 
         * moved and not really deterministic/ understandable in practice.
         */
    }

    // assert invariants
    /*
    {
        {
            let item = a.firstChild;
            let i = 0;
            while (item !== null) {
                i++;
                if (i > 10000) throw new Error("BRUH")
                assert(item.parent === a);
                item = item.nextSibling;
            }
        }

        {
            let item = a.lastChild;
            let i = 0;
            while (item !== null) {
                i++;
                if (i > 10000) throw new Error("BRUH2")
                assert(item.parent === a);
                item = item.previousSibling;
            }
        }
    } // */
}

/**
 * NOTE: when child.parent.cursor === child, `a.cursor` will be cleared to null.
 */
function removeDomAppender(child: DomAppender<AppendableElement>) {
    if (child.parent !== null) {
        if (child.parent.firstChild === child) { child.parent.firstChild = child.nextSibling; }
        if (child.parent.cursor === child)     { child.parent.cursor = child.nextSibling; }
        if (child.parent.lastChild === child)  { child.parent.lastChild = child.previousSibling; }
        if (child.nextSibling !== null)        { child.nextSibling.previousSibling = child.previousSibling; }
        if (child.previousSibling !== null)    { child.previousSibling.nextSibling = child.nextSibling }
        child.parent          = null;
        child.nextSibling     = null;
        child.previousSibling = null;
    }
}

function finalizeDomAppender(a: DomAppender<ValidElement>) {
    if (a.manualDom === true) return;

    /**
     * by the time we get here, the dom nodes we want have already been appended in the right order, and
     * `a.children` should be pretty much identical to what is in the DOM. 
     * We just need to remove the children we didn't render this time
     */
    while (a.cursor !== null) {
        const nextCursor = a.cursor.nextSibling;
        a.cursor.root.remove();
        assert(a.cursor.parent !== null)
        removeDomAppender(a.cursor);
        a.cursor = nextCursor;
    }
}

/**
 * NOTE: SVG elements are actually different from normal HTML elements, and 
 * will need to be created wtih {@link imElSvgBegin}
 */
function imElBegin<K extends keyof HTMLElementTagNameMap>(
    c: ImCache,
    r: KeyRef<K>,
): DomAppender<HTMLElementTagNameMap[K]> {
    const parent = getCurrentAppender(c);
    const childAppender = imElCreate(c, r);
    im.pushParent(c, newDomAppender, childAppender);
    appendToDomRoot(parent, childAppender);
    beginDomAppender(childAppender);
    return childAppender;
}

// TODO: audit usefulness. I haven't used it once.
function imElBeginOffscreen<K extends keyof HTMLElementTagNameMap>(
    c: ImCache,
    r: KeyRef<K>,
): DomAppender<HTMLElementTagNameMap[K]> {
    const childAppender = imElCreate(c, r);
    im.pushParent(c, newDomAppender, childAppender);
    beginDomAppender(childAppender);
    return childAppender;
}

function beginDomAppender(childAppender: DomAppender<ValidElement>) {
    if (childAppender.isAppendable === true) {
        childAppender.cursor = childAppender.firstChild as DomAppender<ValidElement> | null;
        if (childAppender.firstChild) {
            assert(childAppender.firstChild.previousSibling === null);
        }
        if (childAppender.lastChild) {
            assert(childAppender.lastChild.nextSibling === null);
        }
    }
}

function endDomAppender(c: ImCache, _appender: DomAppender<ValidElement>) {
    im.popParent(c, newDomAppender);
}

/** Svg version of {@link imElCreate} */
function imElSvgCreate<K extends keyof SVGElementTagNameMap>(
    c: ImCache,
    r: KeyRef<K>,
): DomAppender<SVGElementTagNameMap[K]> {
    // Make this entry in the current entry list, so we can delete it easily
    const appender = getCurrentAppender(c);

    let childAppender: DomAppender<SVGElementTagNameMap[K]> | undefined = im.Get(c, newDomAppender);
    if (childAppender === undefined) {
        const svgElement = doc.createElementNS("http://www.w3.org/2000/svg", r.val);
        // Seems unnecessary. 
        // svgElement.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:xlink", "http://www.w3.org/1999/xlink");
        childAppender = im.Set(c, newDomAppender(svgElement, appender.domRoot, true, r));
    }

    // make sure we're beginning the right thing
    if (childAppender.keyRef !== r) {
        throw new Error(`Expected ${r.val} here, but got ${childAppender.keyRef?.val} instead - ${im.CONDITIONAL_RENDERING_ERROR_MESSAGE}`);
    }

    return childAppender;
}

/**
 * SVG version of {@link imElBegin}
 * SVG nodes are created differently from normal DOM nodes, so we have a different method for this. 
 * Other operations should be mostly the same though (?)
 */
function imElSvgBegin<K extends keyof SVGElementTagNameMap>(
    c: ImCache,
    r: KeyRef<K>,
): DomAppender<SVGElementTagNameMap[K]> {
    const childAppender = imElSvgCreate(c, r);
    const parent = getCurrentAppender(c);
    im.pushParent(c, newDomAppender, childAppender);
    appendToDomRoot(parent, childAppender);
    beginDomAppender(childAppender);
    return childAppender;
}

/**
 * SVG version of {@link imElBeginOffscreen}
 */
function imElSvgBeginOffscreen<K extends keyof SVGElementTagNameMap>(
    c: ImCache,
    r: KeyRef<K>,
): DomAppender<SVGElementTagNameMap[K]> {
    const childAppender = imElSvgCreate(c, r);
    im.pushParent(c, newDomAppender, childAppender);
    beginDomAppender(childAppender);
    return childAppender;
}

/**
 * Creates a DOM appender without appending it or making it the current immediate-mode scope's parent item
 */
function imElCreate<K extends keyof HTMLElementTagNameMap>(
    c: ImCache,
    r: KeyRef<K>,
): DomAppender<HTMLElementTagNameMap[K]> {
    let childAppender: DomAppender<HTMLElementTagNameMap[K]> | undefined = im.Get(c, newDomAppender);
    if (childAppender === undefined) {
        const appender = getCurrentAppender(c);
        const element = doc.createElement(r.val);
        childAppender = im.Set(c, newDomAppender(element, appender.domRoot, true, r));
    }

    // TODO: support changing the type
    if (childAppender.keyRef !== r) {
        if (childAppender.keyRef.val === r.val) {
            // Slow path for hot-reload
            childAppender.keyRef = r;
        } else {
            throw new Error(`Expected ${r.val} here, but got ${childAppender.keyRef?.val} instead - ${im.CONDITIONAL_RENDERING_ERROR_MESSAGE}`);
        }
    }

    return childAppender;
}

function imElEnd(
    c: ImCache,
    r: KeyRef<keyof HTMLElementTagNameMap | keyof SVGElementTagNameMap>,
) {
    const appender = getCurrentAppender(c);
    assert(appender.keyRef === r) // make sure we're popping the right thing

    if (appender.finalizeType === FINALIZE_IMMEDIATELY) {
        finalizeDomAppender(appender);
    } else if (appender.finalizeType === FINALIZE_DEFERRED) {
        const deferList = appender.domRoot!.deferList;
        assert(!!deferList);
        deferList.push(appender);
    }

    endDomAppender(c, appender);
}

const imElSvgEnd = imElEnd;

function imRootBegin(c: ImCache, root: ValidElement) {
    let appender = im.Get(c, newDomAppender);
    if (appender === undefined) {
        appender = im.Set(c, newDomAppender(root, null, true, el.NONE));
        appender.domRoot = appender;
    }

    let depth = im.GetInline(c, imRootBegin) ?? im.Set(c, im.getNumParents(c));
    if (depth !== im.getNumParents(c)) {
        throw new Error("You may have forgotten to pop an element somewhere")
    }

    im.pushParent(c, newDomAppender, appender);
    beginDomAppender(appender);

    // well we kinda have to. DomRootEnd will only finalize things with finalizeType === FINALIZE_DEFERRED
    imFinalizeDeferred(c);

    assert(!!appender.deferList);
    appender.deferList.length = 0;

    return appender;
}

function imRootEnd(c: ImCache, root: ValidElement) {
    const appender = getCurrentAppender(c);
    assert(appender.root === root);

    /**
     * By finalizing at the very end, we can allow existing dom appenders to be re-pushed onto the stack, and appended to. 
     * This is useful for creating 'layers' that exist in another part of the DOM tree that other components might want to render to.
     * For example, if I am making a node editor with SVG paths as edges, it is best to just have a single SVG layer to render everything into
     * but then organising the components becomes a bit annoying.
     *
     * However - in such cases, it's better to just have imLayerBegin/End and manually finalize in imLayerEnd, and
     * I actually don't have a good second usecase, so I'm probably going to remove this deferred finalization ability soon.
     */

    // deferred finalization.
    const deferList = appender.domRoot!.deferList;
    assert(!!deferList);
    for (let i = 0; i < deferList.length; i++) {
        const item = deferList[i];
        finalizeDomAppender(item);
    }

    // Finally, finalize the root
    finalizeDomAppender(appender);

    endDomAppender(c, appender);
}

/**
 * If you will only ever have a single root (majority of usecases), this is the one to use.
 * If you need multiple roots for some reason, then you want a call to {@link imRootBegin}/{@link imRootEnd}
 * per-root, and just a single call to {@link imGlobalEventSystemPoll}
 */
function imDomBegin(c: ImCache, singleRoot: HTMLElement) {
    imGlobalEventSystemBegin(c);
    imRootBegin(c, singleRoot);
}

function imDomEnd(c: ImCache, singleRoot: HTMLElement) {
    imRootEnd(c, singleRoot);
    imGlobalEventSystemEnd(c);
}

function addDebugLabelToAppender(c: ImCache, str: string | undefined) {
    const appender = getCurrentAppender(c);
    appender.label = str;
}

/**
 * Use this whenever you expect to appender to an existing dom node from inside some other UI. 
 * For example - you have a graph component where all the nodes are absolute positioned divs, but 
 * you may want to render some lines/other stuff on a background SVG layer:
 *
 * ```ts
 * function imNode(c, ctx) {
 *      // Render the node here
 *
 *      im.AppenderBeginAppending(c, ctx.svgLayer); {
 *          // SVG code here
 *      } im.AppenderEnd(c, ctx.svgLayer);
 * }
 * ```
 *
 * You should assume that many components have already appened to `existing` to and will append to `existing` later.
 */
function imAppenderBegin(c: ImCache, existing: DomAppender<any>) {
    /**
     * If you want to re-push this DOM node to the immediate mode stack, use imdom.FinalizeDeferred(c).
     * I.e ElBegin(c, EL_BLAH); imFinalizeDeferred(c); {
     * This allows the 'diff' to happen at the _end_ of the render pass instead of immediately after we close the element.
     * This isn't the default, because it breaks some code that expects the node to have been inserted - 
     * calls to textInput.focus() for example, won't work till the next frame, for example.
     */
    assert(existing.finalizeType === FINALIZE_DEFERRED);

    im.pushParent(c, newDomAppender, existing);
}

/**
 * Appends an existing dom node that you've already created and rendered to elsewhere.
 * You would only need this if you have some cool memory optimization/DOM node reuse thing you wanted to do.
 */
function imAppendHere(c: ImCache, existing: DomAppender<any>) {
    const appender = getCurrentAppender(c);
    appendToDomRoot(appender, existing);
}

function imAppenderEnd(c: ImCache, existing: DomAppender<any>) {
    const appender = getCurrentAppender(c);
    assert(appender === existing);
    endDomAppender(c, appender);
}

/**
 * Use this if you need the framework to automatically finalize it at the very end of the render pass. 
 * Most of the time this is undesireable, because code that relies on measuring the dimensions of your
 * UI at that point in time won't work consistently - your UI will contain DOM nodes that have yet to be removed.
 */
function imFinalizeDeferred(c: ImCache) {
    getCurrentAppender(c).finalizeType = FINALIZE_DEFERRED;
}


export interface Stringifyable {
    // Allows you to memoize the text on the object reference, and not the literal string itself, as needed.
    // Also, most objects in JavaScript already implement this.
    toString(): string;
}

/**
 * This method manages a HTML Text node. So of course, I named it
 * `Str`. 
 */
function imStr(c: ImCache, value: Stringifyable): Text {
    const appender = getCurrentAppender(c);

    // imStr for typeId safety
    let textNodeLeafAppender; textNodeLeafAppender = im.GetInline(c, imStr);
    if (textNodeLeafAppender === undefined) textNodeLeafAppender = im.Set(c, newDomAppender(
        doc.createTextNode(""),
        appender,
        false,
        el.NONE,
    ));

    // The user can't select this text node if we're constantly setting it, so it's behind a cache
    let lastValue = im.GetInline(c, doc.createTextNode);
    if (im.isSetRequired(c) === true || lastValue !== value) {
        im.Set(c, value);
        textNodeLeafAppender.root.nodeValue = (value != null && value.toString) ? value.toString() : "<couldn't stringify>";
    }

    appendToDomRoot(appender, textNodeLeafAppender);

    return textNodeLeafAppender.root;
}

/**
 * TODO: not scaleable for the same reason State isn't scaleable. we gotta think of something better that lets us have more dependencies/arguments to the formatter
 */
function imStrFmt<T>(c: ImCache, value: T, formatter: (val: T) => string): Text {
    const appender = getCurrentAppender(c);

    let textNodeLeafAppender; textNodeLeafAppender = im.GetInline(c, imStr);
    if (textNodeLeafAppender === undefined) textNodeLeafAppender = im.Set(c, newDomAppender(
        doc.createTextNode(""),
        appender.domRoot,
        false,
        el.NONE
    ));

    const formatterChanged = im.Memo(c, formatter);

    // The user can't select this text node if we're constantly setting it, so it's behind a cache
    let lastValue = im.GetInline(c, doc.createTextNode);
    if (lastValue !== value || formatterChanged !== 0) {
        im.Set(c, value);
        textNodeLeafAppender.root.nodeValue = formatter(value);
    }

    appendToDomRoot(appender, textNodeLeafAppender);

    return textNodeLeafAppender.root;
}

function setStyle<K extends (keyof ValidElement["style"])>(
    c: ImCache,
    key: K,
    value: string,
    root = getCurrentElement(c),
) {
    // @ts-expect-error its fine tho
    root.style[key] = value;
}

function setStyleRed(c: ImCache) {
    setStyle(c, "backgroundColor", "red");
}

function setTextContent(c: ImCache, val: string) {
    let el = getCurrentElement(c);
    el.textContent = val;
}

function setStyleProperty(
    c: ImCache,
    key: string,
    value: string,
    root = getCurrentElement(c),
) {
    if (!value) {
        root.style.removeProperty(key);
    } else {
        root.style.setProperty(key, value);
    }
}


function setClass(
    c: ImCache,
    className: string,
    enabled: boolean | number = true,
    el = getCurrentElement(c)
): boolean {
    if (enabled !== false && enabled !== 0) {
        el.classList.add(className);
    } else {
        el.classList.remove(className);
    }

    return !!enabled;
}

function setAttr(
    c: ImCache,
    attr: string,
    val: string | null,
    root = getCurrentElement(c),
) {
    if (val !== null) {
        root.setAttribute(attr, val);
    } else {
        root.removeAttribute(attr);
    }
}

function getCurrentAppender(c: ImCache): DomAppender<ValidElement> {
    return im.getParent(c, newDomAppender);
}

function getCurrentElement(c: ImCache) {
    return getCurrentAppender(c).root;
}

/**
 * NOTE: you should only use this if you don't already have some form of global event handling set up,
 * or in cases where you can't use global event handling.
 */
function imOn<K extends keyof HTMLElementEventMap>(
    c: ImCache,
    type: KeyRef<K>,
): HTMLElementEventMap[K] | null {
    let state; state = im.GetInline(c, imOn);
    if (state === undefined) {
        const val: {
            el: ValidElement;
            eventType: KeyRef<keyof HTMLElementEventMap> | null;
            eventValue: Event | null;
            eventListener: (e: HTMLElementEventMap[K]) => void;
        } = {
            el: getCurrentElement(c),
            eventType: null,
            eventValue: null,
            eventListener: (e: HTMLElementEventMap[K]) => {
                /**
                 * NOTE: Some of you coming from a non-web background may be puzzled as to why
                 * we are re-rendering the entire app for EVERY event. This is because we always want
                 * the ability to call e.preventDefault() while the event is occuring for any event.
                 * Buffering the events means that we will miss the opportunity to prevent the default event.
                 */

                val.eventValue = e;
                im.rerenderCache(c);
            },
        };
        state = im.Set(c, val);
    }

    let result: HTMLElementEventMap[K] | null = null;

    if (state.eventValue !== null) {
        result = state.eventValue as HTMLElementEventMap[K];
        state.eventValue = null;
    }

    if (state.eventType !== type) {
        const el = getCurrentElement(c);
        if (state.eventType !== null) {
            el.removeEventListener(state.eventType.val, state.eventListener as EventListener);
        }

        state.eventType = type;
        el.addEventListener(state.eventType.val, state.eventListener as EventListener);
    }

    return result;
}

///////////////////////////
// Global event system

function getMouse(): MouseState {
    // You need to initialize a global event system before you go getting it
    return getGlobalEventSystem().mouse;
}

function getKeyboard(): KeyboardState {
    return getGlobalEventSystem().keyboard;
}

function getBlur(): boolean {
    return getGlobalEventSystem().blur;
}

function hasMousePress(c: ImCache, el = getCurrentElement(c)): boolean {
    const mouse = getMouse();
    return elIsInSetThisFrame(el, mouse.mouseDownElements)
}

function hasMouseUp(c: ImCache, el = getCurrentElement(c)): boolean {
    const mouse = getMouse();
    return elIsInSetThisFrame(el, mouse.mouseUpElements)
}

function hasMouseClick(c: ImCache, el = getCurrentElement(c)): boolean {
    const mouse = getMouse();
    return elIsInSetThisFrame(el, mouse.mouseClickElements)
}

function hasMouseDoubleClick(c: ImCache, el = getCurrentElement(c)): boolean {
    const mouse = getMouse();
    return elIsInSetThisFrame(el, mouse.mouseDoubleClickElements)
}

function hasMouseOver(c: ImCache, el = getCurrentElement(c)): boolean {
    const mouse = getMouse();
    return mouse.mouseOverElements.has(el);
}

function elIsInSetThisFrame(el: ValidElement, set: Set<ValidElement>) {
    return set.has(el);
}

export type SizeState = {
    width: number;
    height: number;
}

export type KeyboardState = {
    /**
     * We need to use this approach instead of a buffered approach like `keysPressed: string[]`, so that a user
     * may call `preventDefault` on the html event as needed.
     * NOTE: another idea is to do `keys.keyDown = null` to prevent other handlers in this framework
     * from knowing about this event.
     */
    keyDown: KeyboardEvent | null;
    keyUp: KeyboardEvent | null;

    keys: KeysState;
};


export type MouseState = {
    ev: MouseEvent | null;

    leftMouseButton: boolean;
    middleMouseButton: boolean;
    rightMouseButton: boolean;

    dx: number;
    dy: number;
    x: number;
    y: number;
    xLast: number;
    yLast: number;

    /**
     * NOTE: if you want to use this, you'll have to prevent scroll event propagation.
     * See {@link imPreventScrollEventPropagation}
     */
    scrollWheel: number;

    mouseDownElements: Set<ValidElement>;
    mouseUpElements: Set<ValidElement>;
    mouseClickElements: Set<ValidElement>;
    mouseDoubleClickElements: Set<ValidElement>;
    mouseOverElements: Set<ValidElement>;
    lastMouseOverElement: ValidElement | null;
};

export type GlobalEventSystem = {
    rerender:      () => void;
    isRerendering: boolean;
    keyboard:      KeyboardState;
    mouse:         MouseState;
    blur:          boolean;
    dontClear:     boolean;
    globalEventHandlers: {
        mousedown:  (e: MouseEvent) => void;
        mousemove:  (e: MouseEvent) => void;
        mouseenter: (e: MouseEvent) => void;
        mouseup:    (e: MouseEvent) => void;
        mouseclick: (e: MouseEvent) => void;
        mousedblclick: (e: MouseEvent) => void;
        wheel:      (e: WheelEvent) => void;
        keydown:    (e: KeyboardEvent) => void;
        keyup:      (e: KeyboardEvent) => void;
        blur:       () => void;
    };
}


function findAndAddParentsToSet(el: ValidElement, elements: Set<ValidElement>) {
    elements.clear();
    let current: ValidElement | null = el;
    while (current !== null) {
        elements.add(current);
        current = current.parentElement;
    }
}

function resetImKeyboardState(keyboard: KeyboardState) {
    keyboard.keyDown = null
    keyboard.keyUp = null

    const keys = keyboard.keys;
    updateKeysState(keys, null, null, true);
}

type WithEventSystem = { imcfGlobalEventSystem?: GlobalEventSystem };
function getGlobalEventSystem(): GlobalEventSystem {
    let eventSystem = (globalThis as WithEventSystem).imcfGlobalEventSystem;
    assert(!!eventSystem);
    return eventSystem;
}

function imGlobalEventSystemBegin(c: ImCache): GlobalEventSystem {
    let eventSystem = (globalThis as WithEventSystem).imcfGlobalEventSystem;
    if (!eventSystem) {
        const keyboard: KeyboardState = {
            keyDown: null,
            keyUp: null,
            keys: newKeysState(),
        };

        const mouse: MouseState = {
            ev: null,

            leftMouseButton: false,
            middleMouseButton: false,
            rightMouseButton: false,

            dx: 0,
            dy: 0,
            // By making the initial position offscreen, the mouse 
            // doesn't hover any UI element on page-load
            x: -1,
            y: -1,
            xLast: -1,
            yLast: -1,

            scrollWheel: 0,

            mouseDownElements: new Set<ValidElement>(),
            mouseUpElements: new Set<ValidElement>(),
            mouseClickElements: new Set<ValidElement>(),
            mouseDoubleClickElements: new Set<ValidElement>(),
            mouseOverElements: new Set<ValidElement>(),
            lastMouseOverElement: null,
        };

        function handleMouseMove(e: MouseEvent) {
            mouse.ev = e;
            mouse.x = e.clientX;
            mouse.y = e.clientY;
            mouse.dx += mouse.x - mouse.xLast;
            mouse.dy += mouse.y - mouse.yLast;
            mouse.xLast = mouse.x;
            mouse.yLast = mouse.y;

            if (mouse.lastMouseOverElement !== e.target) {
                mouse.lastMouseOverElement = e.target as ValidElement;
                findAndAddParentsToSet(e.target as ValidElement, mouse.mouseOverElements);
                return true;
            }

            return false
        };

        function updateMouseButtons(e: MouseEvent) {
            mouse.leftMouseButton = Boolean(e.buttons & (1 << 0));
            mouse.rightMouseButton = Boolean(e.buttons & (2 << 0));
            mouse.middleMouseButton = Boolean(e.buttons & (3 << 0));
        }

        const newEventSystem: GlobalEventSystem = {
            rerender: () => {
                newEventSystem.isRerendering = true;
                try {
                    newEventSystem.dontClear = true;
                    im.rerenderCache(c)
                } finally {
                    newEventSystem.isRerendering = false;
                }
            },
            isRerendering: false,
            keyboard,
            mouse,
            blur: false,
            dontClear: false,
            // stored, so we can dispose them later if needed.
            globalEventHandlers: {
                mousedown: (e: MouseEvent) => {
                    updateMouseButtons(e);

                    findAndAddParentsToSet(e.target as ValidElement, mouse.mouseDownElements);
                    try {
                        mouse.ev = e;
                        newEventSystem.rerender();
                    } finally {
                        mouse.mouseDownElements.clear();
                        mouse.ev = null;
                    }
                },
                mouseclick: (e) => {
                    findAndAddParentsToSet(e.target as ValidElement, mouse.mouseClickElements);
                    try {
                        mouse.ev = e;
                        newEventSystem.rerender();
                    } finally {
                        mouse.mouseClickElements.clear();
                        mouse.ev = null;
                    }
                },
                mousedblclick: (e) => {
                    findAndAddParentsToSet(e.target as ValidElement, mouse.mouseDoubleClickElements);
                    try {
                        mouse.ev = e;
                        newEventSystem.rerender();
                    } finally {
                        mouse.mouseDoubleClickElements.clear();
                        mouse.ev = null;
                    }
                },
                mousemove: (e) => {
                    updateMouseButtons(e);

                    if (handleMouseMove(e) === true) {
                        newEventSystem.rerender();
                        mouse.ev = null;
                    }
                },
                mouseenter: (e) => {
                    if (handleMouseMove(e) === true) {
                        newEventSystem.rerender();
                        mouse.ev = null;
                    }
                },
                mouseup: (e: MouseEvent) => {
                    updateMouseButtons(e);

                    findAndAddParentsToSet(e.target as ValidElement, mouse.mouseUpElements);
                    try {
                        mouse.ev = e;
                        newEventSystem.rerender();
                    } finally {
                        mouse.mouseUpElements.clear();
                        mouse.ev = null;
                    }
                },
                wheel: (e: WheelEvent) => {
                    mouse.scrollWheel += e.deltaX + e.deltaY + e.deltaZ;
                    e.preventDefault();
                    if (!handleMouseMove(e) === true) {
                        // rerender anwyway
                        newEventSystem.rerender();
                    }
                },
                keydown: (e: KeyboardEvent) => {
                    keyboard.keyDown = e;
                    updateKeysState(keyboard.keys, e, null, false);
                    newEventSystem.rerender();
                },
                keyup: (e: KeyboardEvent) => {
                    keyboard.keyUp = e;
                    updateKeysState(keyboard.keys, null, e, false);
                    newEventSystem.rerender();
                },
                blur: () => {
                    resetImMouseState(mouse);
                    resetImKeyboardState(keyboard);
                    newEventSystem.blur = true;
                    updateKeysState(keyboard.keys, null, null, true);
                    newEventSystem.rerender();
                }
            },
        };
        (globalThis as WithEventSystem).imcfGlobalEventSystem = newEventSystem;
        eventSystem = newEventSystem;
        adddocAndWindowEventListeners(eventSystem);
    }

    return eventSystem;
}

function imGlobalEventSystemEnd(_c: ImCache) {
    const globalEventSystem = getGlobalEventSystem();

    updateMouseState(globalEventSystem.mouse);
    updateKeysState(globalEventSystem.keyboard.keys, null, null, false);

    globalEventSystem.keyboard.keyDown = null
    globalEventSystem.keyboard.keyUp = null
    globalEventSystem.blur = false;
}

function imTrackSize(c: ImCache, rerender = false) {
    let state; state = im.GetInline(c, imTrackSize);
    if (state === undefined) {
        const root = getCurrentElement(c);

        const self = {
            size: { width: 0, height: 0, },
            resized: false,
            shouldRerender: false,
            observer: new ResizeObserver((entries) => {
                for (const entry of entries) {
                    // NOTE: resize-observer cannot track the top, right, left, bottom of a rect. Sad.
                    self.size.width = entry.contentRect.width;
                    self.size.height = entry.contentRect.height;
                    self.resized = true;
                    break;
                }

                if (self.resized === true) {
                    if (self.shouldRerender) im.rerenderCache(c);
                    self.resized = false;
                }
            })
        };

        self.observer.observe(root);
        im.onImmediateModeBlockDestroyed(c, () => {
            self.observer.disconnect()
        });

        state = im.Set(c, self);
    }

    state.shouldRerender = rerender;

    return state;
}

function imTrackVisibility(c: ImCache, threshold: number) {
    let state; state = im.GetInline(c, imTrackVisibility);
    if (state === undefined) {
        const root = getCurrentElement(c);

        const self = {
            isVisible: false,
            initialThreshold: threshold,
            // TODO: add properties as we discover they are actually useful

            observer: new IntersectionObserver((entries) => {
                let isIntersecting = false;

                self.isVisible = false;
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        isIntersecting = true;
                    }
                }

                if (self.isVisible !== isIntersecting) {
                    self.isVisible = isIntersecting;
                    im.rerenderCache(c);
                }
            }, {
                threshold: threshold,
            })
        };

        self.observer.observe(root);
        im.onImmediateModeBlockDestroyed(c, () => {
            self.observer.disconnect()
        });

        state = im.Set(c, self);
    }


    if (state.initialThreshold !== threshold) {
        throw new Error("Can't change the threhsold after the fact");
    }

    return state;
}

function newPreventScrollEventPropagationState() {
    return {
        isBlocking: true,
        scrollY: 0,
    };
}

function imPreventScrollEventPropagation(c: ImCache, isBlocking = true): number {
    const wheel = imOn(c, ev.WHEEL);
    if (wheel && isBlocking) {
        wheel.preventDefault();
    }

    let result = 0;

    const mouse = getMouse();
    if (isBlocking === true && hasMouseOver(c) && mouse.scrollWheel !== 0) {
        result += mouse.scrollWheel;
        mouse.scrollWheel = 0;
    } 

    return result;
}

function updateMouseState(mouse: MouseState) {
    mouse.dx = 0;
    mouse.dy = 0;
    mouse.xLast = mouse.x;
    mouse.yLast = mouse.y;

    mouse.scrollWheel = 0;
}

function resetImMouseState(mouse: MouseState) {
    mouse.dx = 0;
    mouse.dy = 0;
    mouse.xLast = mouse.x;
    mouse.yLast = mouse.y;

    mouse.scrollWheel = 0;

    mouse.leftMouseButton = false;
    mouse.middleMouseButton = false;
    mouse.rightMouseButton = false;
}

function adddocAndWindowEventListeners(eventSystem: GlobalEventSystem) {
    doc.addEventListener("mousedown", eventSystem.globalEventHandlers.mousedown);
    doc.addEventListener("mousemove", eventSystem.globalEventHandlers.mousemove);
    doc.addEventListener("mouseenter", eventSystem.globalEventHandlers.mouseenter);
    doc.addEventListener("mouseup", eventSystem.globalEventHandlers.mouseup);
    doc.addEventListener("click", eventSystem.globalEventHandlers.mouseclick);
    doc.addEventListener("dblclick", eventSystem.globalEventHandlers.mousedblclick);
    doc.addEventListener("wheel", eventSystem.globalEventHandlers.wheel);
    doc.addEventListener("keydown", eventSystem.globalEventHandlers.keydown);
    doc.addEventListener("keyup", eventSystem.globalEventHandlers.keyup);
    win.addEventListener("blur", eventSystem.globalEventHandlers.blur);
}

function removedocAndWindowEventListeners(eventSystem: GlobalEventSystem) {
    doc.removeEventListener("mousedown", eventSystem.globalEventHandlers.mousedown);
    doc.removeEventListener("mousemove", eventSystem.globalEventHandlers.mousemove);
    doc.removeEventListener("mouseenter", eventSystem.globalEventHandlers.mouseenter);
    doc.removeEventListener("mouseup", eventSystem.globalEventHandlers.mouseup);
    doc.removeEventListener("click", eventSystem.globalEventHandlers.mouseclick);
    doc.addEventListener("dblclick", eventSystem.globalEventHandlers.mousedblclick);
    doc.removeEventListener("wheel", eventSystem.globalEventHandlers.wheel);
    doc.removeEventListener("keydown", eventSystem.globalEventHandlers.keydown);
    doc.removeEventListener("keyup", eventSystem.globalEventHandlers.keyup);
    win.removeEventListener("blur", eventSystem.globalEventHandlers.blur);
}

///////////////////////////
// Various KeyRef entries

/**
 * Functions that need string keys, like {@link imdom.ElBegin} or {@link imdom.On}, 
 * can now memoize on an object reference instead of a string. This improves performance.
 * You shouldn't be creating these every frame - just reusing these constants below. 
 * The framework then reads `keyRef.val` to get the actual string.
 * It may not matter a lot for event listeners, but it would matter a lot for
 * DOM elements, of which there can be thousands on any page.
 * But if you put one kind of enum key behind a KeyRef, I as the API user will expect
 * the same for every other thing as well.
 */
export type KeyRef<K> = { val: K };

///////////////////////////
// Keyboard input tracking

function filterInPlace<T>(arr: T[], predicate: (v: T, i: number) => boolean) {
    let i2 = 0;
    for (let i = 0; i < arr.length; i++) {
        if (predicate(arr[i], i)) arr[i2++] = arr[i];
    }
    arr.length = i2;
}

/**
 * TODO: use keycode if supported
 */

type PressedSymbols<T extends string> = {
    pressed: T[];
    held: T[];
    repeated: T[];
    released: T[];
};

export type KeysState = {
    keys: PressedSymbols<NormalizedKey>;
    letters: PressedSymbols<string>;
};

function newKeysState(): KeysState {
    return {
        keys: {
            pressed: [],
            held: [],
            released: [],
            repeated: [],
        },
        letters: {
            pressed: [],
            held: [],
            released: [],
            repeated: [],
        }
    };
}

const KEY_EVENT_NOTHING = 0;
const KEY_EVENT_PRESSED = 1;
const KEY_EVENT_RELEASED = 2;
const KEY_EVENT_REPEATED = 3;
const KEY_EVENT_BLUR = 4;


/**
 * https://developer.mozilla.org/en-US/docs/Web/API/UI_Events/Keyboard_event_key_values
 * There are a LOT of them. So I won't bother holding state for every possible key like usual
 * TODO: try using keyCode if available, then fall back on key
 */
export type NormalizedKey = string & { __Key: void };

export function getNormalizedKey(key: string): NormalizedKey {
    if (key.length === 1) {
        key = key.toUpperCase();

        switch (key) {
            case "!": key = "1"; break;
            case "@": key = "2"; break;
            case "#": key = "3"; break;
            case "$": key = "4"; break;
            case "%": key = "5"; break;
            case "^": key = "6"; break;
            case "&": key = "7"; break;
            case "*": key = "8"; break;
            case "(": key = "9"; break;
            case ")": key = "0"; break;
            case "_": key = "-"; break;
            case "+": key = "+"; break;
            case "{": key = "["; break;
            case "}": key = "]"; break;
            case "|": key = "\\"; break;
            case ":": key = ";"; break;
            case "\"": key = "'"; break;
            case "<": key = ","; break;
            case ">": key = "."; break;
            case "?": key = "/"; break;
            case "~": key = "`"; break;
        }
    }

    return key as NormalizedKey;
}

function updatePressedSymbols<T extends string>(
    s: PressedSymbols<T>,
    ev: number,
    key: T,
) {
    for (let i = 0; i < s.pressed.length; i++) {
        s.held.push(s.pressed[i]);
    }
    s.pressed.length = 0;
    s.repeated.length = 0;
    s.released.length = 0;

    switch (ev) {
        case KEY_EVENT_PRESSED: {
            /**
             * NOTE: the main issue with this input mechanism, is that 
             * Shift + Click on some browsers will open a context menu that can't be detected. (or at least, I don't know how to detect it).
             * This can result in KEY_EVENT_RELEASED never being sent. 
             * The compromise made here is that we only ever have one of any key in these arrays.
             * The keys _may_ get stuck down, but if the user does the natural thing, press this key again,
             * it will get released, and all is good.
             */

            if (s.pressed.indexOf(key) === -1) {
                s.pressed.push(key);
            }
        } break;
        case KEY_EVENT_REPEATED: {
            if (s.repeated.indexOf(key) === -1) {
                s.repeated.push(key);
            }
        } break;
        case KEY_EVENT_RELEASED: {
            filterInPlace(s.held, heldKey => heldKey !== key);
            if (s.released.indexOf(key) !== -1) {
                s.released.push(key);
            }
        } break;
        case KEY_EVENT_BLUR: {
            s.pressed.length = 0;
            s.released.length = 0;
            s.repeated.length = 0;
            s.held.length = 0;
        } break;
        case KEY_EVENT_NOTHING: {
        } break;
    }
}

function updateKeysStateInternal(
    keysState: KeysState,
    ev: number,
    key: string,
) {
    updatePressedSymbols(keysState.keys, ev, getNormalizedKey(key));
    updatePressedSymbols(keysState.letters, ev, key);
}

function updateKeysState(
    keysState: KeysState,
    keyDown: KeyboardEvent | null,
    keyUp: KeyboardEvent | null,
    blur: boolean,
) {
    let key = "";
    let ev = KEY_EVENT_NOTHING
    if (keyDown !== null) {
        key = keyDown.key;
        if (keyDown.repeat === true) {
            ev = KEY_EVENT_REPEATED;
        } else {
            ev = KEY_EVENT_PRESSED;
        }
    } else if (keyUp !== null) {
        key = keyUp.key;
        ev = KEY_EVENT_RELEASED;
    } else if (blur === true) {
        ev = KEY_EVENT_BLUR;
        key = "";
    } else {
        ev = KEY_EVENT_NOTHING;
        key = "";
    }

    updateKeysStateInternal(keysState, ev, key);

    if (key === "Control" || key === "Meta") {
        updateKeysStateInternal(keysState, ev, "Modifier");
    }
}

function isKeyPressed(key: NormalizedKey, keysState = getKeyboard()): boolean {
    const keys = keysState.keys.keys;
    for (let i = 0; i < keys.pressed.length; i++) {
        if (keys.pressed[i] === key) return true;
    }
    return false;
}

function isKeyRepeated(key: NormalizedKey, keysState = getKeyboard()): boolean {
    const keys = keysState.keys.keys;
    for (let i = 0; i < keys.repeated.length; i++) {
        if (keys.repeated[i] === key) return true;
    }
    return false;
}

function isKeyPressedOrRepeated(key: NormalizedKey, keysState = getKeyboard()): boolean {
    if (isKeyPressed(key, keysState)) return true;
    if (isKeyRepeated(key, keysState)) return true;
    return false;
}

function isKeyReleased(key: NormalizedKey, keysState = getKeyboard()): boolean {
    const keys = keysState.keys.keys;
    for (let i = 0; i < keys.released.length; i++) {
        if (keys.released[i] === key) return true;
    }
    return false;
}

function isKeyHeld(key: NormalizedKey, keysState = getKeyboard()): boolean {
    if (isKeyPressed(key, keysState)) {
        return true;
    }

    const keys = keysState.keys.keys;
    for (let i = 0; i < keys.held.length; i++) {
        if (keys.held[i] === key) return true;
    }
    return false;
}


function isLetterPressed(letter: string, keysState = getKeyboard()): boolean {
    const letters = keysState.keys.letters;
    for (let i = 0; i < letters.pressed.length; i++) {
        if (letters.pressed[i] === letter) return true;
    }
    return false;
}

function isLetterRepeated(letter: string, keysState = getKeyboard()): boolean {
    const letters = keysState.keys.letters;
    for (let i = 0; i < letters.repeated.length; i++) {
        if (letters.repeated[i] === letter) return true;
    }
    return false;
}

function isLetterPressedOrRepeated(letter: string, keysState = getKeyboard()): boolean {
    if (isLetterPressed(letter, keysState)) return true;
    if (isLetterRepeated(letter, keysState)) return true;
    return false;
}

function isLetterReleased(letter: string, keysState = getKeyboard()): boolean {
    const letters = keysState.keys.letters;
    for (let i = 0; i < letters.released.length; i++) {
        if (letters.released[i] === letter) return true;
    }
    return false;
}

function isLetterHeld(letter: string, keysState = getKeyboard()): boolean {
    const letters = keysState.keys.letters;
    for (let i = 0; i < letters.held.length; i++) {
        if (letters.held[i] === letter) return true;
    }
    return false;
}

type AnimationLoop = {
    imMain: (c: ImCache, isFrame: boolean) => void;
    isRendering: boolean;
    stopRendering: boolean;
    c: ImCache;
};

function createOrUpdateAnimationLoop(c: ImCache, root: HTMLElement, imNewRenderFunction: ImCacheRerenderFn): [AnimationLoop, boolean] {
    let shouldStartAnimationLoop = false;

    type WindowWithLoop = { imcfAnimationLoop?: AnimationLoop };
    let anim = (globalThis as WindowWithLoop).imcfAnimationLoop;
    if (anim) {
        // Clean up after the last state. Run them destructors.
        im.cacheEntriesOnDestroy(anim.c, anim.c.rootEntries);
    } else {
        const newAnim: AnimationLoop = {
            isRendering: false,
            stopRendering: false,
            imMain: () => {},
            c,
        };
        (globalThis as WindowWithLoop).imcfAnimationLoop = newAnim;
        anim = newAnim;

        function eventRerenderFn(c: ImCache) {
            newAnim.imMain(c, false);
        }
        const immediateModeCache = newAnim.c;
        im.setRenderFn(immediateModeCache, eventRerenderFn);

        shouldStartAnimationLoop = true;
    }

    anim.imMain = (c: ImCache, isFrame = false) => {
        if (anim.stopRendering === true) {
            return;
        }

        if (anim.isRendering === true) {
            /**
             * This will make debugging a lot easier. 
             * Otherwise the animation will play while we're breakpointed. 
             * Firefox moment. xD
             */
            return;
        }

        anim.isRendering = true;

        try {
            im.CacheBegin(c, isFrame); {
                imdom.Begin(c, root); {
                    imNewRenderFunction(c);
                } imdom.End(c, root);
            } im.CacheEnd(c);

            anim.isRendering = false;
        } catch (e) {
            /**
             * Without doing this, errors become mostly invisible.
             * I could put a little error page here saying what the error
             * is, but I think this is just confusing to customers and
             * not as good as the dev console for developers.
             */
            root.replaceChildren();

            anim.isRendering = false;
            throw e;
        }
    };

    return [anim, shouldStartAnimationLoop];
}

type HotState = {
    recovers: number;
    entries: ImCacheEntries;
}

/**
 * Creates an island where rendering errors that would otherwise brick the page
 * get instantly retried with fresh state.
 * I recommend you only use these while prototyping, and never leave them in the final app. 
 * Bugs and data corruption won't be caught.
 */
function imHot(
    c: ImCache,
    x: (c: ImCache) => void,
): HotState {
    const hotState = im.Get(c, imHot) ??
        im.Set(c, { recovers: 0, entries: im.newCacheEntriesForHotReload(), });

    if (im.IsFirstRender(c)) {
        // The framework can't destroy these entries otherwise. 
        // They need destroying for the next code to work
        im.cacheEntriesOnDestroy(c, hotState.entries);
    }

    const tryState = im.Try(c); try {
        if (im.If(c) && tryState.err) {
            if (im.IsFirstRender(c)) {
                tryState.recover();
            }

            imStr(c, "An error occured: ");
            imStr(c, "" + tryState.err);
            imElBegin(c, el.DIV); {
                imStr(c, "" + tryState.err);
            } imElEnd(c, el.DIV);
            imElBegin(c, el.BUTTON); {
                imStr(c, "retry");
                if (hasMouseClick(c)) {
                    tryState.recover();
                }
            } imElEnd(c, el.BUTTON);
        } else {
            im.IfElse(c);

            im.HotReloadBlockBegin(c, hotState.entries); {
                // Prevents user code popping off the hot-reload container from the UI stack
                im.pushParent(c, imHot, hotState); {
                    const parentCount = c.parentStack.length;
                    x(c);
                    assert(parentCount === c.parentStack.length, "Stack pushes and stack pops don't match");
                } im.popParent(c, imHot);
            } im.HotReloadBlockEnd(c, hotState.entries);

            hotState.recovers = 0;
        } im.IfEnd(c);
    } catch(err) {
        im.Catch(c, tryState, err);

        if (hotState.recovers === 0) {
            // Its probably a out-of-order rendering error,
            // which is very easy to happen in this framework.
            // As long as it doesnt leave this little hot-reload
            // island, its not a big deal.
            hotState.recovers += 1;
            hotState.entries = im.newCacheEntriesForHotReload();
            tryState.recover();
        } else {
            // This was a real error, and we just ran it twice.
            // This is the kind of thing that would not be ideal in a production
            // UI, so def. avoid using imHot in a production app unless 
            // you know what you're doing
        }
    } im.TryEnd(c, tryState);

    return hotState;
}


 
function startAnimationLoop(root: HTMLElement, imNewRenderFunction: ImCacheRerenderFn): AnimationLoop {
    const c = im.newCache();
    const [animationLoop, shouldStartAnimationLoop] = createOrUpdateAnimationLoop(c, root, imNewRenderFunction);
    if (shouldStartAnimationLoop) {
        /**
         * It's pretty important that no-one else calls rerenderFn anywhere else.
         * If they did, we would get two concurrent renderings happening at once,
         * which would continue splitting infinitely.
         */
        const rerenderFn = () => {
            animationLoop.imMain(animationLoop.c, true);
            requestAnimationFrame(rerenderFn);
        }
        console.log("Starting new animation loop");
        requestAnimationFrame(rerenderFn);
    }

    return animationLoop;
}




export const ev = EV;
export const el = EL;
export const elsvg = EL_SVG;
export const key = KEY;

export const imdom = {
    /** 
     * Main entrypoint into the framework:
     *
     * ```ts
     * function imMain(c: ImCache) {
     *      // Your code here
     * }
     *
     * imdom.startAnimationLoop(document.body, imMain);
     *
     * // Generally you'll only ever call it once, but if you call this 
     * // method a second time, we'll attempt to hot-update the 
     * // animation loop with your new render method. For example:
     *  if (!IS_PROD) {
	 *      window.onHotReload = async () => {
	 *          const script = document.querySelector(`script[src^="/index.js"]`);
	 *          assert(!!script);
	 *          script.remove();
     *
	 *          const newScript = document.createElement("script");
	 *          newScript.src = "/index.js";
     *          // Recursion - this adds a copy of the entire app as a second script.
     *          // The call to imdom.startAnimationLoop above (and everything else) 
     *          // effectivley get re-ran
	 *          document.head.appendChild(newScript);
     *      }
     *  }
     * ```
     **/
    startAnimationLoop,
    // Useful for testing
    createOrUpdateAnimationLoop: createOrUpdateAnimationLoop,

    /** Internal methods */
    setWindow,       // Required for testing purposes

    getAppender: getCurrentAppender,  // Gets the current DOM appender. Very useful for utils
    getElement: getCurrentElement,    // Short for getAppender().root

    /** DOM-node creation/reuse */
    Begin: imDomBegin, End: imDomEnd,
    RootBegin: imRootBegin, RootEnd: imRootEnd,
    ElBeginOffscreen:    imElBeginOffscreen,    ElBegin:    imElBegin,    ElEnd:    imElEnd,    // DOM nodes
    ElSvgBeginOffscreen: imElSvgBeginOffscreen, ElSvgBegin: imElSvgBegin, ElSvgEnd: imElSvgEnd, // SVG Dom nodes (technically different :nerd-emoji: :up-finger-emoji:)
    Str:    imStr,       // Text node
    StrFmt: imStrFmt,    // Text node, custom formatter for arbitrary object. Try to make formatter a constant! Otherwise, expect terrible performance
    Text:   imStr,
    TextFmt: imStrFmt,
    AppenderBegin: imAppenderBegin, AppenderEnd:   imAppenderEnd,
    AppendHere: imAppendHere,
    FinalizeDeferred:       imFinalizeDeferred,
    FINALIZE_IMMEDIATELY,
    FINALIZE_DEFERRED,

    /** Setting properties on DOM node */
    setStyle,
    setStyleRed, // useful for debugging
    setStyleProperty,
    setClass,
    setAttr,
    /**
     * Can be more performant that imdom.Str, since we don't need to do if (prevStr !== str) { updateStr } every frame.
     * Don't call this on an element that has non-text children! You'll delete them.
     */
    setTextUnsafe: setTextContent, 

    /** Utility hooks */
    On:                            imOn, // Wrapper for .addEventListener. No, there is no corresponding Off - it doesn't make sense here
    TrackSize:                     imTrackSize,          // Wrapper for ResizeObserver. Not comprehensive
    TrackVisibility:               imTrackVisibility,    // Wrapper for IntersectionObserver. Not comprehensive
    PreventScrollEventPropagation: imPreventScrollEventPropagation, // Allows you to block the default scrolling action, and use the scroll delta for yourself. Probably didn't need to write this method actually

    /** Global event system */

    /** Already called by {@link imdom.Begin}/{@link imdom.End}, so you don't need to use it yourself */
    GlobalEventSystemBegin: imGlobalEventSystemBegin, GlobalEventSystemEnd: imGlobalEventSystemEnd,

    getMouse,
    getKeyboard,
    getBlur,
    hasMousePress,
    hasMouseUp,
    hasMouseClick,
    hasMouseDoubleClick,
    hasMouseOver,
    isKeyPressed, isKeyRepeated, isKeyPressedOrRepeated, isKeyReleased, isKeyHeld,
    isLetterPressed, isLetterRepeated, isLetterPressedOrRepeated, isLetterReleased, isLetterHeld,

    newKeysState,
    getNormalizedKey,

    // Sorta kinda like hot reloading but not really.
    // If the component errors, it will automatically retry that component with fresh state.
    // This is useful for prototyping alongside hot-reloading, which  
    // is something you add seperately depending on your frontend build setup.
    Hot: imHot
} as const;
