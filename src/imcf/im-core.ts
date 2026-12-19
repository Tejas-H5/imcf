import { assert } from "./assert";

/**
 * Immediate Mode Control-Flow 
 */

/**
 * Conventions
 *  - An 'immediate mode' method or 'im' method is any method that eventually _writes_ to the `Cache`.
 *    These methods should ideally be prefixed with 'im'.
 *    Conversely, methods that don't touch the Cache, or that will only ever _read_ from the imCache, should NOT be prefixed with 'im'.
 *    This allows developers (and in the future, static analysis tools) to know that this method can't be rendered conditionally, or
 *    out of order, similar to how React hooks work. This is really the only convention I would recommend you actually follow.
 *    - If you want to expose these methods on a namespace, the im can be dropped from the alias, if the namespace itself starts with 'im'
 *
 *  - Methods that begin a scope and have a corresponding method to end that scope should be called `im<Name>Begin` and `im<Name>End`. 
 *    Some day, I plan on making an eslint rule that will make use of this convention to flag missing closing statements.
 *    Though I have significantly reduced the chance of this bug happening with typeIds and such,
 *    missing begin/end statements not being paired corectly can still not be caught, and it can 
 *    cause some strange behaviour or even silent data corruption in some cases.
 *
 *    NOTE: This framework still may have methods or utils that I called them so frequently that I omitted the `Begin` from them. 
 *    As discussed above, I'm in the process of renaming them to conform to `<Begin>/<End>`. There will be carve-outs for
 *    If, imSwitch, imFor and other basic control-flow stuff. I should probably just make this 
 *    static analysis tool - it would speed up the process...
 */


export type ImCache = {
    randomNumber: number;
    /** 
     * its pairs of [[typeId, value],...] but stored linearly.
     * this stack is orthogonal to the other imCacheEntries stack
     */
    parentStack: unknown[];
    rootEntries: ImCacheEntries;
    /**
     * We only need a new entry list whenever there's a dynamic bit in 
     * the parent stack i.e conditional rendering or list rendering.
     */
    stack: ImCacheEntries[];

    renderFn: ImCacheRerenderFn;
    animationTimeLast: number;
    animationDeltaTimeSeconds: number;
    isAnimationFrame: boolean;
    needsRerender: boolean;
    isRendering: boolean;
    currentlyWaitingForSet: boolean;
    renderCount: number;

    // Useful memory leak indicators.
    
    totalDestructors: number;
    totalMapEntries: number;
    totalMapEntriesLastFrame: number;
    itemsIterated: number;
    itemsIteratedLastFrame: number;
    fpsCounterState: FpsCounterState;
}

function stubRenderFn() {
}

function newCache(): ImCache {
    const rootEntries = newCacheEntries(INTERNAL_TYPE_CACHE);
    return {
        randomNumber: Math.random(),
        parentStack: [],
        stack: [],
        rootEntries: rootEntries,

        renderFn: stubRenderFn,
        animationTimeLast: 0,
        animationDeltaTimeSeconds: 0,
        isAnimationFrame: false,
        needsRerender: false,
        isRendering: false,
        currentlyWaitingForSet: false,

        totalDestructors: 0,
        totalMapEntries: 0,
        totalMapEntriesLastFrame: 0,
        itemsIterated: 0,
        itemsIteratedLastFrame: 0,
        renderCount: 0,
        fpsCounterState: newFpsCounterState(),
    };
}

export type ImCacheEntries = {
    /** An array of pairs [[typeId<T>, T]|...] */
    entries: unknown[];
    idxPrev: number;
    idx: number;

    startedRendering: boolean;
    isInConditionalPathway: boolean;
    startedConditionallyRendering: boolean;
    internalType: number;
    removeLevel: RemoveLevel;

    /** To support imIsFirstRender */
    firstRenderQueryCount: number;
    prevFirstRenderQueryCount: number;

    destructors: (() => void)[] | undefined;

    keyedMap: {
        map: Map<ValidKey, ListMapBlock>;
        removeLevel: RemoveLevel;
    } | undefined;
}


function getItemsIterated(c: ImCache): number {
    return c.itemsIteratedLastFrame;
}

function getTotalMapEntries(c: ImCache): number {
    return c.totalMapEntriesLastFrame;
}

function getTotalDestructors(c: ImCache): number {
    return c.totalDestructors;
}

function getCurrentCacheEntries(c: ImCache) {
    assert(c.stack.length > 0)
    return c.stack[c.stack.length - 1];
}

function getRootEntries(c: ImCache): ImCacheEntries {
    return c.rootEntries;
}

function getEntriesRemoveLevel(entries: ImCacheEntries) {
    return entries.removeLevel;
}

function getEntriesIsInConditionalPathway(entries: ImCacheEntries) {
    return entries.isInConditionalPathway;
}

function getStackLength(c: ImCache) {
    return c.stack.length;
}



export type FpsCounterState = {
    renderCount: number;
    lastRenderCount: number;
    renderStart: number;
    renderEnd: number;
    frameMs: number;
    renderMs: number;
}

function newFpsCounterState(): FpsCounterState {
    return {
        renderCount: 0,
        lastRenderCount: 0,
        renderStart: 0,
        renderEnd: 0,
        frameMs: 0,
        renderMs: 0,
    }
}

function fpsMarkRenderingStart(fps: FpsCounterState) {
    const t = performance.now();

    fps.renderMs = fps.renderEnd - fps.renderStart;
    fps.frameMs = t - fps.renderStart;
    fps.renderStart = t;
    fps.lastRenderCount = fps.renderCount;
    fps.renderCount = 0;
}

function fpsMarkRenderingEnd(fps: FpsCounterState) {
    fps.renderEnd = performance.now();
}

const REMOVE_LEVEL_NONE = 1;
/**
 * This is the default remove level for im-blocks, im-arrays, im-if/else conditionals, and im-switch.
 * The increase in performance far oughtweighs any memory problems.
 */
const REMOVE_LEVEL_DETATCHED = 2;
/**
 * This is the default for im-keyed map entries. This is because we can key components on arbitrary values. 
 * It is common (and intended behaviour) to use object references directly as keys.
 * However, if those objects are constantly created and destroyed, this can pose a problem for REMOVE_LEVEL_DETATCHED. 
 * Using REMOVE_LEVEL_DESTROYED instead allows the map to destroy and remove unused keys, so 
 * that the size of the map isn't constantly increasing.
 */
const REMOVE_LEVEL_DESTROYED = 3;

export type RemoveLevel
    = typeof REMOVE_LEVEL_NONE
    | typeof REMOVE_LEVEL_DETATCHED   
    | typeof REMOVE_LEVEL_DESTROYED;

/**
 * TypeIDs allow us to provide some basic sanity checks and protection
 * against the possiblity of data corruption that can happen when im-state is accessed 
 * conditionally or out of order. The idea is that rather than asking you to pass in 
 * some random number, or to save a bunch of type ID integers everywhere, you can 
 * just pass in a reference to a function to uniquely identify a piece of state.
 * You probably have a whole bunch of them lying around somewhere.
 * The function that you are creating the state from, or the one that the code is in, for example. 
 * The return value of the function can be used to infer the return value of
 * the {@link imGet} call, but it can also be a completely unrelated function
 * - in which case you can just use {@link imGetInline}. As long as a function
 * has been uniquely used within a particular entry list at a particular slot, the 
 * likelyhood of out-of-order rendering errors will reduce to almost 0.
 */
export type TypeId<T> = (...args: any[]) => T;

/**
 * Used when the return type of the typeId function has nothing to do with the contents of the state.
 * We still need some way to check for out-of-order rendering bugs, and you probably have a function or two nearby that you can use.
 * This is an alterantive to the prior implementation, which forced you to pollute your module scopes with named integers.
 *
 * ```ts
 * let pingPong; pingPong = Get(c, inlineTypeId(Math.sin));
 * if (!pingPong) pingPong = Set(c, { t: 0 });
 * ```
 * // NOTE: You probably just want {@link imGetInline}
 */
function inlineTypeId<T = undefined>(fn: Function) {
    return fn as TypeId<T>;
}

/** 
 * Can be any valid object reference or primitive. 
 * Rather than obj.id, just obj by itself is fine if you know it's stable. 
 */
export type ValidKey = string | number | Function | object | boolean | null | unknown;

/** Any immediate mode function that takes in the cache, and nothing else. */
export type ImCacheRerenderFn = (c: ImCache) => void;

/** 
 * Initiates the render loop. 
 *
 * NOTE: I used to have an option here to allow 'manual rerendering', but I've since removed it.
 * The main point of this framework is that rerendering your components as an animation eliminates and simplifies various problems, 
 * so it's pretty pointless if you have to start issuing manual rerenders.
 */
function imCacheBegin(c: ImCache, isAnimationFrame: boolean = true) {
    const fpsState = getFpsCounterState(c);

    c.isAnimationFrame = isAnimationFrame;
    if (isAnimationFrame) {
        fpsMarkRenderingStart(fpsState);
    }
    fpsState.renderCount += 1;

    c.stack.length = 0;
    c.needsRerender = false;
    c.isRendering = true; 
    c.itemsIteratedLastFrame = c.itemsIterated;
    c.itemsIterated = 0;
    c.totalMapEntriesLastFrame = c.totalMapEntries;
    c.totalMapEntries = 0;
    c.currentlyWaitingForSet = false;
    c.renderCount++;

    // Deltatime should naturally reach 0 on 'rerenders'. Not sure how it will work for manual rendering.
    const now = performance.now();
    c.animationDeltaTimeSeconds = (now - c.animationTimeLast) / 1000;
    c.animationTimeLast = now;

    imCacheEntriesBegin(c, c.rootEntries, INTERNAL_TYPE_CACHE);

    return c;
}

function getFpsCounterState(c: ImCache): FpsCounterState {
    assert(c.fpsCounterState != null);
    return c.fpsCounterState;
}

/**
 * Enqueues a cache rerender. Usually to process an event again after the 
 * current render without waiting for the next animation frame, or rerender once outside the animation frame.
 */
function rerenderCache(c: ImCache) {
    if (c.isRendering === true) {
        c.needsRerender = true;
    } else {
        c.needsRerender = false;
        c.renderFn(c);
    }
}

function imCacheEnd(c: ImCache) {
    imCacheEntriesEnd(c);

    if (c.stack.length > 0) {
        console.error("You've forgotten to pop some things: ", c.stack);
        throw new Error("You've forgotten to pop some things");
    }

    c.isRendering = false;

    /**
     * Some things may occur while we're rendering the framework that require is to immediately rerender
     * our components to not have a stale UI. Those events will set this flag to true, so that
     * We can eventually reach here, and do a full rerender.
     */
    const needsRerender = c.needsRerender;

    if (needsRerender === true) {
        c.needsRerender = false;

        // Other things need to rerender the cache long after we've done a render. Mainly, DOM UI events - 
        // once we get the event, we trigger a full rerender, and pull the event out of state and use it's result in the process.
        rerenderCache(c);
    }

    if (c.isAnimationFrame === true) {
        fpsMarkRenderingEnd(c.fpsCounterState);
    }
}

const INTERNAL_TYPE_NORMAL_BLOCK      = 1;
const INTERNAL_TYPE_CONDITIONAL_BLOCK = 2;
const INTERNAL_TYPE_ARRAY_BLOCK       = 3;
const INTERNAL_TYPE_KEYED_BLOCK       = 4;
const INTERNAL_TYPE_TRY_BLOCK         = 5;
const INTERNAL_TYPE_CACHE             = 6;
const INTERNAL_TYPE_SWITCH_BLOCK      = 7;

/** Some common errors will get their own dedicated throw Error insead of a simple assert + comment */
function internalTypeToString(internalType: number): string {
    switch (internalType) {
        case INTERNAL_TYPE_NORMAL_BLOCK:      return "INTERNAL_TYPE_NORMAL_BLOCK";
        case INTERNAL_TYPE_CONDITIONAL_BLOCK: return "INTERNAL_TYPE_CONDITIONAL_BLOCK";
        case INTERNAL_TYPE_ARRAY_BLOCK:       return "INTERNAL_TYPE_ARRAY_BLOCK";
        case INTERNAL_TYPE_KEYED_BLOCK:       return "INTERNAL_TYPE_KEYED_BLOCK";
        case INTERNAL_TYPE_TRY_BLOCK:         return "INTERNAL_TYPE_TRY_BLOCK";
        case INTERNAL_TYPE_CACHE:             return "INTERNAL_TYPE_CACHE";
        case INTERNAL_TYPE_SWITCH_BLOCK:      return "INTERNAL_TYPE_SWITCH_BLOCK";
    }

    return "Custom user type: " + internalType
}

function imCacheEntriesBegin<T>(
    c: ImCache,
    entries: ImCacheEntries,
    internalType: number,
) {
    assert(entries.internalType === internalType, CONDITIONAL_RENDERING_ERROR_MESSAGE);

    c.stack.push(entries);

    entries.idx = -2;
    entries.firstRenderQueryCount = 0;
    entries.startedRendering = false;

    const map = entries.keyedMap;
    if (map !== undefined) {
        // TODO: maintain a list of things we rendered last frame.
        // This map may become massive depending on how caching has been configured.
        for (const v of map.map.values()) {
            v.rendered = false;
        }
    }
}

function imCacheEntriesEnd(c: ImCache) {
    if (c.stack.length === 0) {
        throw new Error("You've popped too many things off the stack!!!!");
    }

    const entries = c.stack[c.stack.length - 1];
    let map = entries.keyedMap;
    if (map !== undefined) {
        c.totalMapEntries += map.map.size;

        const removeLevel = map.removeLevel;
        if (removeLevel === REMOVE_LEVEL_DETATCHED) {
            for (const v of map.map.values()) {
                if (v.rendered === false) {
                    cacheEntriesOnRemove(v.entries);
                }
            }
        } else if (removeLevel === REMOVE_LEVEL_DESTROYED) {
            // This is now the default for keyed elements. You will avoid memory leaks if they
            // get destroyed instead of detatched. 
            for (const [k, v] of map.map) {
                if (v.rendered === false) {
                    cacheEntriesOnDestroy(c, v.entries);
                    map.map.delete(k);
                }
            }
        } else {
            throw new Error("Unknown remove level");
        }
    }

    let idx = entries.idx;
    const lastIdx = entries.idxPrev;
    if (idx !== lastIdx) {
        if (lastIdx === -2) {
            // This was the first render. All g
            entries.idxPrev = idx;
        } else if (idx !== -2) {
            // This was not the first render...
            throw new Error("You should be rendering the same number of things in every render cycle");
        }
    }

    c.stack.pop();
    return entries;
}

function pushParent<T>(c: ImCache, type: TypeId<T>, val: T) {
    const parents = c.parentStack;
    parents.push(type);   // TypeId
    parents.push(val);    // Actual value.
}

function popParent<T>(c: ImCache, type: TypeId<T>) {
    const parents = c.parentStack;
    assert(parents[parents.length - 2] === type);

    // NOTE: this is apparently very slightly faster than parents.length - 2.
    parents.pop();
    parents.pop();
}

function getParent<T>(c: ImCache, type: TypeId<T>): T {
    const parents = c.parentStack;

    if (!checkOrPatchTypeId(parents, parents.length - 2, type)) {
        throw new Error("Make sure you're calling this immediate-mode function within the scope for " + type.name)
    }

    return parents[parents.length - 1] as T;
}

function getParentOrUndefined<T>(c: ImCache, type: TypeId<T>): T | undefined {
    const parents = c.parentStack;
    if (parents[parents.length - 2] === type) {
        return parents[parents.length - 1] as T;
    }
    return undefined;
}

function getNumParents(c: ImCache): number {
    const parents = c.parentStack;
    return parents.length;
}

function imIsFirstRender(c: ImCache): boolean {
    const e = getCurrentCacheEntries(c);

    let result = false;

    /**
     * NOTE: we can't just do
     * result = entries.isFirstRender;
     * entries.isFirstRender = false;
     *
     * Lots of other immediate-mode methods will call imIsFirstRender to initialize themselves,
     * and they shouldn't need to worry about whether imIsFirstRender has already been queried. 
     *
     * We also can't just do entries.isFirstRender = false; in the call to imCacheEntriesEnd -
     * If the component throws before calling this and then recovers, all the calls to imIsFirstRender
     * remain true - this can cause subtle bugs like setting the same style twice, to catastrophic bugs 
     * like double-subscribing event handlers. 
     * (For the longest time, that was the best I could do and this method was called imIsFirstishRender,
     * I've since realised that I could do better at around version 1.102 (internal version pre npm)).
     */

    /**
     * For performance reasons, we're just incrementing a number instead of inserting new entries.
     * If your immediate-mode code was written correctly, it will be identical to just doing
     * if (im.Memo(c, true)) {...}
     */

    e.firstRenderQueryCount += 1;
    if (e.prevFirstRenderQueryCount < e.firstRenderQueryCount) {
        e.prevFirstRenderQueryCount = e.firstRenderQueryCount;
        result = true;
    }

    onMaybeStartedRenderingEntries(c, e);

    return result;
}

/**
 * Allows you to get/set state inline without using lambdas, when used with {@link imSet}:
 * ```ts
 * const s = Get(c, someConstructorFn) ?? imSet(c, someConstructorFn());
 * ```
 *
 * It's typical for the {@link typeId} to be the same as the function that initialises the state itself,
 * but it doesn't have to be.
 *
 * The main reason why we need a typeId is because state is indexed by the order in which it was accessed.
 * If you access state conditionally, all accesses would be off by one, thus corrupting your state!
 * We need a mechanism to panic when this happens, and detecting that the typeIds aren't lining up correctly
 * is how we do that.
 * Also see {@link imGetInline} - it lets you use any function you have lying around and doesn't
 * connect the type of the typeId with the value of the state that it stores - that way you can just
 * define your state inline without extracting out a constructor, and still keep this runtime check.
 *
 * You might need to refresh the state more often:
 *
 * ```ts
 * const depChanged = Memo(c, dep);
 *
 * let s = Get(c, someConstructorFn);
 * if (!s || depChanged) {
 *      s = Set(c, someConstructorFn(dep));
 * };
 * ```
 *
 * All calls to `Get` must be followed by `imSet` the very first time, to populate the initial state.
 * An assertion will throw if this is not the case.
 * NOTE: This function is a fundamental primitive that most of the other methods in this framework are built with.
 */
function imGet<T>(
    c: ImCache,
    typeId: TypeId<T>,
    initialValue: T | undefined = undefined
): T | undefined {
    const e = getCurrentCacheEntries(c);
    c.itemsIterated++;

    if (c.currentlyWaitingForSet !== false) {
        throw new Error("The previous call to imGet was not paired with a call to imSet");
    }

    onMaybeStartedRenderingEntries(c, e);

    // [type, value][type,value],[typ....
    // ^----------->^
    e.idx += 2;

    const idx = e.idx;
    if (idx < e.entries.length) {
        if (!checkOrPatchTypeId(e.entries, idx, typeId)) {
            let failed = 1;
            const tUnknown = e.entries[idx]
            if ((tUnknown as TypeId<unknown>).name === imHot.name) {
                // im.Hot was removed - we can just inline those entries now,
                // removing the imHot state in the process
                const hotEntries = e.entries[idx + 1] as ImCacheEntries;
                const hotEntriesRendered = hotEntries.entries.slice(0, hotEntries.idx + 2);
                e.entries.splice(idx, 2, ...hotEntriesRendered);
                // We've added everything from hotEntriesRendered, and removed the imHot block
                e.idxPrev += hotEntriesRendered.length - 2;

                // Let's try patching that type again
                failed = 0;
                if (!checkOrPatchTypeId(e.entries, idx, typeId)) {
                    failed = 2;
                }
            } 

            if (failed !== 0) {
                const expectedName = (e.entries[idx] as TypeId<any>).name;
                let gotName = typeId.name;
                let errorMessage;

                errorMessage = `Expected to populate this cache entry with type=${expectedName}, but got ${gotName} . ${CONDITIONAL_RENDERING_ERROR_MESSAGE}`;
                console.error(errorMessage, e.entries[idx], typeId, 'failure-point=' + failed);
                throw new Error(errorMessage);
            }
        }

    } else if (idx === e.entries.length) {
        e.entries.push(typeId);
        e.entries.push(initialValue);
        c.currentlyWaitingForSet = true;
    } else {
        throw new Error("Shouldn't reach here");
    }

    return e.entries[idx + 1] as T | undefined;
}

const CONDITIONAL_RENDERING_ERROR_MESSAGE = `Either your begin/end pairs probably aren't lining up right, or you're conditionally rendering immediate-mode state.
If it's the latter, try using im.For/im.ForEnd, im.If/im.IfEnd, im.Switch/im.SwitchEnd or im.Try/im.Catch/im.TryEnd.`;

/**
 * Called whenever we need {@link __BlockConditionalEnd} to know that an
 * entries list shouldn't be removed that render.
 */
function onMaybeStartedRenderingEntries(c: ImCache, entries: ImCacheEntries) {
    if (entries.startedRendering === false) {
        entries.startedRendering = true;
        /**
         * Rendering 0 items is the signal to remove an immediate-mode block from the conditional pathway.
         * This means we can't know that an immediate mode block has re-entered the conditional pathway untill 
         * it has started rendering the first item, which is what this if-block is handling
         */

        if (entries.isInConditionalPathway === false) {
            entries.isInConditionalPathway = true;
            entries.startedConditionallyRendering = true;
            entries.removeLevel = REMOVE_LEVEL_NONE;
        } else if (entries.startedConditionallyRendering !== false) {
            /**
             * NOTE: if an error occured in the previous render, then
             * subsequent things that depended on `startedConditionallyRendering` being true won't run.
             * I think this is better than re-running all the things that ran successfully over and over again.
             */
            entries.startedConditionallyRendering = false;
        }
    }
}

/**
 * When you have code like this:
 * ```ts
 * if (!im.Get(c) || valueChanged) im.Set(c, value);
 * ```
 * When value could be undefined, it will trigger every frame. You can use im.isSetRequired instead.
 * This code will check "allocated or nah" instead of "is the value we have undefined?", which is more correct.
 * ```ts
 * if (im.isSetRequired(c) || valueChanged) im.Set(c, value);
 * ```
 */
function isSetRequired(c: ImCache): boolean {
    return c.currentlyWaitingForSet;
}

/**
 * Allows you to get/set state inline. Unlike {@link imGet},
 * the type returned by {@link typeIdInline} is not necessarily
 * the type being stored.
 *
 * ```ts
 * const state = im.GetInline(c, someRandomMethodYouHaveLyingAround) ?? im.Set(c, { blah });
 * ```
 *
 * See {@link im.Get} where I explain the typeId further.
 * The {@link im.GetInline} method is useful for prototyping, but consider if your state
 * can actually be created using a single method, in which 
 * case you may be able to just use {@link im.Get}.
 *
 * ```ts
 * // instead of this:
 * const state = im.GetInline(c, someFunctionYouHaveLyingAround) ?? 
 *               im.Set(c, newThing());
 * // You can just do this:
 * const state = im.State(c, newThing);
 *
 * // instead of this:
 * const state = im.GetInline(c, someFunctionYouHaveLyingAround) ?? 
 * if (im.Memo(c, arg1) | im.Memo(c, arg2)) {  * // TODO: make this work - it's totally doable.
 *      im.Set(c, newThing(a));
 * }
 * ```
 */
function imGetInline<T = undefined>(
    c: ImCache,
    typeIdInline: TypeId<unknown>,
    initialValue: T | undefined = undefined
): T | undefined {
    // NOTE: undefined return type is a lie! Will also return whatever you set with Set.
    // But we want typescript to infer the value of `x = Get(c) ?? imSet(c, val)` to always be the type of val.
    return imGet(c, inlineTypeId(typeIdInline), initialValue as T);
}


/**
 * A shorthand for a pattern that is very common.
 * NOTE: if your state gains dependencies, you can just use Get and imSet directly, as intended.
 */
function imState<T>(c: ImCache, fn: () => T): T {
    let val = imGet(c, fn);
    if (val === undefined) val = imSet(c, fn());
    return val;
}

function getEntryAt<T>(c: ImCache, typeId: TypeId<T>, idx: number): T {
    const e = getCurrentCacheEntries(c);
    const type = e.entries[idx]
    if (type !== typeId) {
        throw new Error("Didn't find <typeId::" + typeId.name + "> at " + idx);
    }

    const val = e.entries[idx + 1];
    return val as T;
}

function imSet<T>(c: ImCache, val: T): T {
    const e = getCurrentCacheEntries(c);
    const idx = e.idx;
    e.entries[idx + 1] = val;
    c.currentlyWaitingForSet = false;
    return val;
}

export type ListMapBlock = { rendered: boolean; entries: ImCacheEntries; };

/**
 * Creates an entry in the _Parent's_ keyed elements map.
 */
function __BlockKeyedBegin(c: ImCache, key: ValidKey, removeLevel: RemoveLevel) {
    const e = getCurrentCacheEntries(c);

    onMaybeStartedRenderingEntries(c, e);

    if (e.keyedMap === undefined) {
        e.keyedMap = {
            map: new Map(),
            removeLevel: REMOVE_LEVEL_NONE,
        }
    }
    e.keyedMap.removeLevel = removeLevel;

    let block = e.keyedMap.map.get(key);
    if (block === undefined) {
        block = { rendered: false, entries: newCacheEntries(INTERNAL_TYPE_KEYED_BLOCK) };
        e.keyedMap.map.set(key, block);
    }

    /**
     * You're rendering this list element twice. You may have duplicate keys in your dataset.
     * If that is not the case, a more common cause is that you are mutating collections while iterating them.
     * All sorts of bugs and performance issues tend to arise when I 'gracefully' handle this case, so I've just thrown an exception instead.
     *
     * If you're doing this in an infrequent event, here's a quick fix:
     * {
     *      let deferredAction: () => {} | undefined;
     *      CacheListItem(s);
     *      for (item of list) {
     *          if (event) deferredAction = () => literally same mutation
     *      }
     *      CacheListItemEnd(s);
     *      if (deferredAction) deferredAction();
     * }
     */
    if (block.rendered === true) {
        throw new Error("You have already rendered to this key");
    }
    assert(block.rendered === false);

    block.rendered = true;

    imCacheEntriesBegin(c, block.entries, INTERNAL_TYPE_KEYED_BLOCK);
}

/**
 * Allows you to reuse the same component for the same key.
 * This key is local to the current entry list, which means that multiple `KeyedBegin` calls all reuse the same entry list
 * pushed by `For` in this example:
 *
 * ```ts
 * For(c); for (const val of list) {
 *      if (!val) continue;
 *      KeyedBegin(c, val); { ... } imKeyedEnd(c);
 * } ForEnd(c);
 * ```
 */
function imKeyedBegin(c: ImCache, key: ValidKey) {
    // Since the key can be arbitrary object references,
    // it's better to destroy these rather than cache them.
    __BlockKeyedBegin(c, key, REMOVE_LEVEL_DESTROYED);
}

function imKeyedEnd(c: ImCache) {
    const e = getCurrentCacheEntries(c);
    imImmediateModeBlockEnd(c, e, INTERNAL_TYPE_KEYED_BLOCK);
}

/**
 * You probably don't need a destructor unless you're being forced to add/remove callbacks or 'clean up' something
 * By the underlying API itself that you are wrapping, like event listeners or resize observers etc.
 * Most of the time, it's better to decouple the lifecycle of the item from the specific position in the UI heriarchy.
 * For example - you don't need hundreds of components to independently subscribe to global mouse event handlers - this
 * can be done once at the global level by one system. 
 * Something similar can be said about making network requests, local storage requests, web sockets, and so on.
 */
function onImmediateModeBlockDestroyed(c: ImCache, destructor: () => void) {
    const e = getCurrentCacheEntries(c);
    let destructors = e.destructors;
    if (destructors === undefined) {
        destructors = [];
        e.destructors = destructors;
    }

    destructors.push(destructor);
    c.totalDestructors++;
}

function cacheEntriesOnRemove(entries: ImCacheEntries) {
    if (entries.isInConditionalPathway === true) {
        recursivelyEnumerateEntries(entries, cacheEntriesRemoveEnumerator);
    }
}

function recursivelyEnumerateEntries(e: ImCacheEntries, fn: (entries: ImCacheEntries) => boolean) {
    const shouldEnumerate = fn(e);
    if (shouldEnumerate) {
        for (let i = 0; i < e.entries.length; i += 2) {
            const t = e.entries[i];
            if (t === imImmediateModeBlockBegin) {
                const v = e.entries[i + 1];
                recursivelyEnumerateEntries(v as ImCacheEntries, fn);
            }
        }


        let map = e.keyedMap;
        if (map !== undefined) {
            for (const block of map.map.values()) {
                recursivelyEnumerateEntries(block.entries, fn);
            }
        }
    }
}

/**
 * Iterates every item in an entries list. You only need this if you're working on 
 * dev-tools for this framework. Doesn't iterate into child entries.
 */
function imForEachCacheEntryItem(e: ImCacheEntries, fn: (t: TypeId<unknown>, value: unknown) => void) {
    for (let i = 0; i < e.entries.length; i += 2) {
        const t = e.entries[i] as TypeId<unknown>;
        const v = e.entries[i + 1];
        fn(t, v);
    }

    let map = e.keyedMap;
    if (map !== undefined) {
        for (const block of map.map.values()) {
            imForEachCacheEntryItem(block.entries, fn);
        }
    }
}

function cacheEntriesRemoveEnumerator(entries: ImCacheEntries): boolean {
    // don't re-traverse these items.
    if (entries.isInConditionalPathway === true) {
        entries.isInConditionalPathway = false;
        return true;
    }

    return false;
}

function checkOrPatchTypeId<T>(entries: unknown[], index: number, t: TypeId<T>): boolean {
    const tUnknown = entries[index];
    if (t === tUnknown) {
        // This is what should get hit 99.999% of the time
        return true;
    }

    if ((tUnknown as TypeId<unknown>).name === t.name) {
        // slow path for hot-reload. If you're seeing this log and you aren't
        // doing hot-reloading right now, or you are and you're seeing it
        // every frame instead of once after the hot reload, then there's 
        // a bug somewhere
        entries[index] = t;
        console.log("Patched " + t.name + "!")
        return true;
    }

    return false;
}

/**
 * Hoist some code into a temporary block that you can append to,
 * then remove later.
 */
function imHot(c: ImCache, x: (c: ImCache) => void) {
    const e = getCurrentCacheEntries(c)
    /** {@link imGet} is similar */
    e.idx += 2;
    const idx = e.idx;
    let isNewHotBlock = false;
    if (!checkOrPatchTypeId(e.entries, idx, imHot)) {
        isNewHotBlock = true;
        const newEntries = newCacheEntries(INTERNAL_TYPE_ARRAY_BLOCK);
        // console.log("Entries before", e.entries.length)
        const currentNextEntries = e.entries.splice(
            idx,
            e.entries.length - idx,
            imHot, newEntries
        );
        // console.log("Entries after", e.entries.length)
        newEntries.entries.push(...currentNextEntries);
        // console.log("Extracted: ", currentNextEntries.length)
    }
    assert(e.entries[idx] === imHot);
    const tempEntries = e.entries[idx + 1] as ImCacheEntries;

    imCacheEntriesBegin(c, tempEntries, INTERNAL_TYPE_ARRAY_BLOCK); {
        // console.log("started", tempEntries.entries.length)
        x(c);
        // console.log("ended", tempEntries.entries.length)
    } __BlockArrayEnd(c, tempEntries);

    if (isNewHotBlock) {
        const e2 = getCurrentCacheEntries(c)
        assert(e === e2);

        const remainingEntriesIdx = tempEntries.idx + 2;
        const remainingEntries = tempEntries.entries.splice(
            remainingEntriesIdx,
            tempEntries.entries.length - remainingEntriesIdx,
        )
        // console.log("Entries before repatch", e.entries.length)
        // console.log("remaining:", remainingEntries.length)
        e.entries.push(...remainingEntries);
        // We removed tempEntries.entries from the main entry list, but also added the imHot, tempEntries themselves hence +2
        e.idxPrev += (-tempEntries.entries.length + 2)
    }
}

function cacheEntriesOnDestroy(c: ImCache, e: ImCacheEntries) {
    // don't re-traverse these items.
    if (e.removeLevel < REMOVE_LEVEL_DESTROYED) {
        e.removeLevel               = REMOVE_LEVEL_DESTROYED;
        e.isInConditionalPathway    = false;
        e.firstRenderQueryCount     = 0;
        e.prevFirstRenderQueryCount = 0;

        for (let i = 0; i < e.entries.length; i += 2) {
            if (checkOrPatchTypeId(e.entries, i, imImmediateModeBlockBegin)) {
                const v = e.entries[i + 1];
                cacheEntriesOnDestroy(c, v as ImCacheEntries);
            }
        }

        let map = e.keyedMap;
        if (map !== undefined) {
            for (const block of map.map.values()) {
                cacheEntriesOnDestroy(c, block.entries);
            }
        }

        const destructors = e.destructors;
        if (destructors !== undefined) {
            for (const d of destructors) {
                try {
                    d();
                    c.totalDestructors--;
                } catch (e) {
                    console.error("A destructor threw an error: ", e);
                }
            }
            e.destructors = undefined;
        }
    }
}

function newCacheEntries(internalType: number): ImCacheEntries {
    return {
        idx: -2,
        idxPrev: -2,
        removeLevel: REMOVE_LEVEL_DETATCHED,
        isInConditionalPathway: false,
        startedConditionallyRendering: false,
        startedRendering: false,
        internalType: internalType,
        firstRenderQueryCount: 0,
        prevFirstRenderQueryCount: 0,
        destructors: undefined,
        keyedMap: undefined,
        entries: [],
    }
}

/**
 * This is the typeId for a list of cache entries.
 */
function imImmediateModeBlockBegin(c: ImCache, internalType: number = INTERNAL_TYPE_NORMAL_BLOCK): ImCacheEntries {
    let entries; entries = imGet(c, imImmediateModeBlockBegin);
    if (entries === undefined) {
        entries = imSet(c, newCacheEntries(internalType));
    }

    imCacheEntriesBegin(c, entries, internalType);

    return entries;
}

function imImmediateModeBlockEnd(c: ImCache, e: ImCacheEntries, internalType: number = INTERNAL_TYPE_NORMAL_BLOCK) {
    if (e.internalType !== internalType) {
        const message = `Opening and closing blocks may not be lining up right. You may have missed or inserted some blocks by accident. `
            + "expected " + internalTypeToString(e.internalType) + ", got " + internalTypeToString(internalType);
        throw new Error(message)
    }

    imCacheEntriesEnd(c);
}

function isAnimationFrame(c: ImCache): boolean {
    return c.isAnimationFrame === true;
}


/**
 * Usage:
 * ```ts
 *
 * // Annotating the control flow is needed - otherwise it won't work
 *
 * if (If(c) && <condition>) {
 *      // <condition> will by adequately type-narrowed by typescript
 * } else if (ElseIf(c) && <condition2>){
 *      // <condition>'s negative will not by adequately type-narrowed here though, sadly.
 *      // I might raise an issue on their github soon.
 * } else {
 *      Else(c);
 *      // <condition>'s negative will not by adequately type-narrowed here though, sadly, same as above.
 * } IfEnd(c);
 *
 * ```
 *
 * It effectively converts a variable number of im-entries into a single if-entry,
 * that has a fixed number of entries within it, so it still abides by 
 * the immediate mode restrictions.
 * This thing works by detecting if 0 things were rendered, and 
 * then detatching the things we rendered last time if that was the case. 
 * Even though code like below will work, you should never write it:
 * ```ts
 * // technically correct but dont do it like this:
 * If(c); if (<condition>) {
 * } else {
 *      Else(c);
 * }IfEnd(c);
 * ```
 * Because it suggests that you can extend it like the following, which would
 * no longer be correct:
 * ```ts
 * If(c); if (<condition>) {
 * } else if (<condition2>) {
 *      // NOO this will throw or corrupt data :((
 *      ElseIf(c);
 * } else {
 *      Else(c);
 * } IfEnd(c);
 * ```
 *
 * The framework assumes that every conditional annotation will get called in order,
 * till one of the conditions passes, after which the next annotation is `IfEnd`. 
 * But now, it is no longer guaranteed that ElseIf will always be called if <condition> was false.
 * This means the framework has no way of telling the difference between the else-if block
 * and the else block (else blocks and else-if blocks are handled the same internally).
 */
function imIf(c: ImCache): true {
    __BlockArrayBegin(c);
    __BlockConditionalBegin(c);
    return true;
}

function imIfElse(c: ImCache): true {
    __BlockConditionalEnd(c);
    __BlockConditionalBegin(c);
    return true;
}

function imIfEnd(c: ImCache) {
    __BlockConditionalEnd(c);
    const e = getCurrentCacheEntries(c)
    __BlockArrayEnd(c, e);
}

/**
 * All roads lead to rome (TM) design pattern. not sure if good idea or shit idea
 */
const EndIf = imIfEnd;
const imElse = imIfElse;
const EndSwitch = imSwitchEnd;
const EndFor = imForEnd;

/**
 * Example usage:
 * ```ts
 * Switch(c, key) switch (key) {
 *      case a: { ... } break;
 *      case b: { ... } break;
 *      case c: { ... } break;
 * } SwitchEnd(c);
 * ```
 * NOTE: Be careful with fallthrough. It may not work as you would expect - for example:
 * ```ts
 *  Switch(c,key); switch(key) {
 *          case "A": { Component1(c); } // fallthrough
 *          case "B": { Component2(c); }
 *  } SwitchEnd(c);
 * ```
 * When the key is `b`, an instance of Component2 is rendered. However,
 * when the key is `a`, two completely separate instances of `Component1` and `imComponent2` are rendered.
 *      You would expect the `Component2` from both switch cases to be the same instance, but they are actually seperate instances
 *      that look the same but have different state! If that doesn't matter for your usecase, then you can ignore this.
 * 
 * NOTE: I picked `cached = im.NOT_CACHED` to avoid memory leaks by default. 
 * If you know for a fact that your key is a closed and stable set of strings, numbers, or object references,
 *     you can actually override this to `im.CACHED` for a performance boost when a key is re-used,
 *     at the expense of additional memory usage.
 * In the future, I may remove this option in favour of an LRU cache.
 */
function imSwitch(c: ImCache, key: ValidKey, cached = im.NOT_CACHED) {
    imImmediateModeBlockBegin(c, INTERNAL_TYPE_SWITCH_BLOCK);
    /**
     * I expect the keys to a switch statement to be constants that are known at 'compile time', 
     * so we don't need to worry about the usual memory leaks we would get with normal keyed blocks.
     * NOTE: However, switches can have massive components behind them.
     * This decision may be reverted in the future if we find it was a mistake.
     */
    __BlockKeyedBegin(c, key, cached ? REMOVE_LEVEL_DETATCHED : REMOVE_LEVEL_DESTROYED);
}

function imSwitchEnd(c: ImCache) {
    const keyedBlock = getCurrentCacheEntries(c);
    imImmediateModeBlockEnd(c, keyedBlock, INTERNAL_TYPE_KEYED_BLOCK);
    const switchBlock = getCurrentCacheEntries(c);
    imImmediateModeBlockEnd(c, switchBlock, INTERNAL_TYPE_SWITCH_BLOCK);
}

function __BlockArrayBegin(c: ImCache) {
    imImmediateModeBlockBegin(c, INTERNAL_TYPE_ARRAY_BLOCK);
}

function __BlockConditionalBegin(c: ImCache) {
    imImmediateModeBlockBegin(c, INTERNAL_TYPE_CONDITIONAL_BLOCK);
}

function __BlockConditionalEnd(c: ImCache) {
    const e = getCurrentCacheEntries(c);
    if (e.startedRendering === false) {
        // Not rendering to the cache entries is the signal to remove everything rendered under it last. 
        cacheEntriesOnRemove(e);
    }

    imImmediateModeBlockEnd(c, e, INTERNAL_TYPE_CONDITIONAL_BLOCK);
}

function imFor(c: ImCache) {
    __BlockArrayBegin(c);
}

function imForEnd(c: ImCache) {
    const e = getCurrentCacheEntries(c)
    __BlockArrayEnd(c, e);
}

function __BlockArrayEnd(c: ImCache, e: ImCacheEntries) {
    const idx = e.idx;
    const lastIdx = e.idxPrev;
    if (idx < lastIdx) {
        // These entries have left the conditional rendering pathway
        for (let i = idx + 2; i <= lastIdx; i += 2) {
            const t = e.entries[i];
            if (t === imImmediateModeBlockBegin) {
                const v = e.entries[i + 1];
                cacheEntriesOnRemove(v as ImCacheEntries);
            }
        }
    }

    // we allow growing or shrinking this kind of block in particular
    e.idxPrev = idx;

    imImmediateModeBlockEnd(c, e, INTERNAL_TYPE_ARRAY_BLOCK);
}

type WithMemoConstant = { IM_MEMO_FIRST_EVER?: object; }

/**
 * This is the initial value, so that anything, even `undefined`, can trigger Memo
 */
const IM_MEMO_FIRST_EVER = (globalThis as WithMemoConstant).IM_MEMO_FIRST_EVER ?? {};
(globalThis as WithMemoConstant).IM_MEMO_FIRST_EVER = IM_MEMO_FIRST_EVER;


const MEMO_NOT_CHANGED = 0;
/** returned by {@link imMemo} if the value changed */
const MEMO_CHANGED = 1;
/** 
 * returned by {@link imMemo} if this is simply the first render. 
 * Most of the time the distinction is not important, but sometimes,
 * you want to happen on a change but NOT the initial renderer.
 */
const MEMO_FIRST_RENDER = 2;

export type MemoResult
    = typeof MEMO_NOT_CHANGED
    | typeof MEMO_FIRST_RENDER
    | typeof MEMO_CHANGED
    ;

/**
 * Returns non-zero when either:
 *  1. val was different from the last value, 
 *  2. the component wasn't in the conditional rendering pathway before,
 *    but it is now
 *
 * 1 makes sense, but 2 only arises is because we want code like this to work
 * in any concievable context:
 *
 * ```ts
 * function uiComponent(focused: boolean) {
 *      if (Memo(c, focused)) {
 *          // recompute state
 *      }
 * }
 * ```
 *
 * With 1. alone, it won't work if the component leaves the conditional rendering pathway, 
 * and then re-enters it:
 *
 * ```ts
 * Switch(c); switch(currentComponent) {
 *      case "component 1": uiComponent(true); break;
 *      case "component 2": somethingElse(true); break;
 *  } SwitchEnd(c);
 * ```
 *
 * But with 2. as well, it should always work as expected.
 *
 * NOTE: NaN !== NaN. So your memo will fire every frame. 
 * I'm still diliberating on should my code be 'correct' and always handle this for every Memo, 
 * even when it doesn't really need to, or if you sohuld just handle it as needed. 
 * For now, you can handle it.
 *
 * NOTE: you can use the bitwise-or operator if you just want to check if multiple values have changed
 * without extracing value1Changed, value2Changed, etc. variables since this is not short-circuiting like the || operator.
 * 
 * ```ts
 * if (Memo(c, value1) | imMemo(c, value2) | imMemo(c, value3) | imMemo(c, value4)) {
 *      // Something
 * }
 * ```
 */
function imMemo(c: ImCache, val: unknown = true): MemoResult {
    /**
     * NOTE: I had previously implemented Memo() and imMemoEnd():
     *
     * ```ts
     * if (MemoBegin().val(x).objectVals(obj)) {
     *      <Memoized component>
     * } MemoEnd();
     * ```
     * It can be done, but I've found that it's a terrible idea in practice.
     * I had initially thought {@link imMemo} was bad too, but it has 
     * turned out to be very useful, more so even, than imMemo(c, ...manyArgs) - 
     * Rather than doing im.Memo(c, 50 million things), you end up
     * thinking about how to coalesce multiple signals into one, and
     * the code ends up a lot more readable and reuseable.
     */


    let result: MemoResult = MEMO_NOT_CHANGED;

    const e = getCurrentCacheEntries(c);

    let lastVal = imGet(c, inlineTypeId(imMemo), IM_MEMO_FIRST_EVER);
    if (lastVal !== val) {
        imSet(c, val);
        if (lastVal === IM_MEMO_FIRST_EVER) {
            result = MEMO_FIRST_RENDER;
        } else {
            result = MEMO_CHANGED;
        }
    } else if (e.startedConditionallyRendering === true) {
        result = MEMO_FIRST_RENDER;
    }

    return result;
}

export type TryState = {
    entries: ImCacheEntries;
    parentIdx: number;
    err: any | null;
    recover: () => void;
    unwoundThisFrame: boolean;
    // TODO: consider Map<Error, count: number>
};

/**
 * ```ts
 * const tryState = im.Try(c); try {
 *      const { err, recover }  tryState;
 *      if (im.If(c) && !err) {
 *          MainApp(c);
 *      } else {
 *          im.Else(c):
 *
 *          ErrorViewer(c, err, recover);
 *      } im.IfEnd(c);
 *      // render your component here
 * } catch(err) {
 *      TryCatch(c, tryState, err);
 *      // NOTE: you can't render components here. use the else part of an if-else in the try block instead.
 *      // NOTE: if your else block has an error as well, then you're cooked.
 * } TryEnd(c, tryState); 
 * ```
 */
function imTry(c: ImCache): TryState {
    if (c.renderFn === stubRenderFn) {
        throw new Error("Using imTry requires having set up a rerender method with im.setRenderFn - we need to rerender your state one more time at the very end if an error was thrown");
    }

    const entries = imImmediateModeBlockBegin(c, INTERNAL_TYPE_TRY_BLOCK);

    let tryState = imGet(c, imTry);
    if (tryState === undefined) {
        const val: TryState = {
            err: null,
            recover: () => {
                val.err = null;
                rerenderCache(c);
            },
            entries,
            parentIdx: getNumParents(c),
            unwoundThisFrame: false,
        };
        tryState = imSet(c, val);
    }

    tryState.unwoundThisFrame = false;

    return tryState;
}

function imCatch(c: ImCache, tryState: TryState, err: any) {
    console.error("An error was caught by an error boundary: ", err);

    tryState.unwoundThisFrame = true;

    if (tryState.err != null) {
        throw new Error("Your error boundary pathway also has an error in it, so we can't recover!");
    }

    c.needsRerender = true;
    tryState.err = err;

    const idx = c.stack.lastIndexOf(tryState.entries);
    if (idx === -1) {
        throw new Error("Couldn't find the entries in the stack to unwind to!");
    }

    const parents = c.parentStack;
    parents.length = tryState.parentIdx;

    c.stack.length = idx + 1;
    c.currentlyWaitingForSet = false;
}

function imTryEnd(c: ImCache, tryState: TryState) {
    if (tryState.unwoundThisFrame === true) {
        // nothing to end.
        assert(getCurrentCacheEntries(c) === tryState.entries);
        imCacheEntriesEnd(c);
    } else {
        const e = getCurrentCacheEntries(c);
        assert(e === tryState.entries);
        imImmediateModeBlockEnd(c, e, INTERNAL_TYPE_TRY_BLOCK);
    }
}

function getDeltaTimeSeconds(c: ImCache): number {
    return Math.min(0.05, c.animationDeltaTimeSeconds);
}

/**
 * Events can trigger rerenders in the same frame.
 * This is the only way you can detect that rn
 */
function getRenderCount(c: ImCache) {
    return c.renderCount;
}

function setRenderFn(c: ImCache, imRenderFn: ImCacheRerenderFn) {
    c.renderFn = imRenderFn;
}

const HOT_RELOAD_UNKNOWN = 0;
const HOT_RELOAD_ADDED   = 1;
const HOT_RELOAD_REMOVED = 2;

export type HotReloadHint = 
    | typeof HOT_RELOAD_UNKNOWN
    | typeof HOT_RELOAD_ADDED
    | typeof HOT_RELOAD_REMOVED;

type WithHotReloadHint = { imcfHotReloadHint?: HotReloadHint };
function setHotReloadHint(hint: HotReloadHint) {
    (globalThis as WithHotReloadHint).imcfHotReloadHint = hint;
}

function getHotReloadHint(): HotReloadHint {
    return (globalThis as WithHotReloadHint).imcfHotReloadHint ?? HOT_RELOAD_UNKNOWN;
}

export const im = {
    /** You'll need to call this once, and retain the state somewhere. So, technically speaking, this framework is retained-mode :nerd-emoji: */
    newCache,
    setRenderFn,

    /** Need to call these two for the immediate-mode cache to work */
    CacheBegin: imCacheBegin, CacheEnd: imCacheEnd,

    /** State management - all different flavours of im.Get/im.Set */
    Get: imGet, Set: imSet,
    GetInline: imGetInline,  
    isSetRequired,  // Useful for when you want to store `undefined` as a valid value
    State: imState,
    /**
     * Use this to add a destructor. Destructors should not be relied upon to execute business logic on entry-list exit, because
     * they may or may not run depending on the 'remove level' you've set, which is purely based on
     * the performance/memory tradeoff you want.
     * They should only be used to free memory/resources, like event listeners, various observers, etc.
     */
    onImmediateModeBlockDestroyed, 

    /** Conditional rendering, list rendering */

    KeyedBegin: imKeyedBegin, KeyedEnd: imKeyedEnd,
    If: imIf, ElseIf: imIfElse, IfElse: imIfElse, Else: imElse, IfEnd: imIfEnd,
    Switch: imSwitch, SwitchEnd: imSwitchEnd,
    CACHED: true, NOT_CACHED: false,
    For: imFor, ForEnd: imForEnd,
    Try: imTry, Catch: imCatch, TryEnd: imTryEnd, TryCatch: imCatch,

    /** Executing code when something else has changed */
    Memo: imMemo,
    MEMO_NOT_CHANGED, MEMO_CHANGED, MEMO_FIRST_RENDER,

    /** 
     * Executing code just once. Should behave identically to imMemo(c, true), but will be more performant since
     * under the hood, it just increments a number rather than pushes entries to the entry list
     */
    IsFirstRender: imIsFirstRender,

    /** Animation */
    getDeltaTimeSeconds, // Gets the _seconds_ elapsed between the previous frame and the current frame

    /** Performance optimization */

    // Is this rerender an animation frame? (as opposed to some other kind of rendering mechanism, like events).
    // Useful to avoid expensive canvas rendering when true.
    isAnimationFrame,

    /** State management - surprisingly useless method */
    getEntryAt,

    /** 
     * Parent scope management - You'll need to use this instead of your own global stack - 
     * otherwise, a try-catch will unwind the stack, and your own custom state will be out of sync.
     */
    pushParent, popParent, getParent, getParentOrUndefined, getNumParents,

    /**
     * You won't need these for your app, but you may need these to build a custom adapter 
     */

    getCurrentCacheEntries,   // Gets the current entry list
    getRootEntries,           // Gets whatever entries were in the call to {@link im.newCache}
    getEntriesRemoveLevel,    // When this entry list leaves the conditional pathway, to what extent should we remove it?
    REMOVE_LEVEL_NONE, REMOVE_LEVEL_DETATCHED, REMOVE_LEVEL_DESTROYED,
    getEntriesIsInConditionalPathway,   // Is this entry list currently in the conditional pathway?
    /**
     * Use this to rerender the cache in response to events.
     * If we're currently rendering, this schedules another render immediately after
     *      in the same event tick.
     * Else, it will request a new animation frame and render in that.
     * NOTE: You should never need to use this directly in application code. 
     */
    rerenderCache,               
    recursivelyEnumerateEntries, // Recursively enumerate your entries

    /**
     * Due to the way this framework is written, hot-reloading to a new app
     * with more or less immediate-mode state entries is ambiguous as to whether
     * entries are added or removed. (React doesn't have this issue for example, because
     * they just have two VDom objects that they can exhaustively diff. This 
     * introduces another set of problems that I was trying to avoid with my approach).
     * Here, you'll need to set a 'hot reload hint' to let the framework know if
     * the update added things or removed things. 
     * If your update added and removed things, then that isn't going to work
     * and the mechanism will fall back to reloading the page.
     * One way to tell if you added things or removed things is by checking
     * if the lines of code increased or decreased when compared to the previous bundle. 
     * This works well if you're saving extremely frequently, i.e after every new 
     * addition or removal to the code.
     */
    setHotReloadHint,
    HOT_RELOAD_UNKNOWN: HOT_RELOAD_UNKNOWN as HotReloadHint,
    HOT_RELOAD_ADDED:   HOT_RELOAD_ADDED as HotReloadHint,
    HOT_RELOAD_REMOVED: HOT_RELOAD_REMOVED as HotReloadHint,
    // Useful for implementing hot-reload in an adapter.
    // Destroy the root entries before running hot-reload - this allows 'resources' to be reused, 
    // While only destroying the prior stuff and instantiating new stuff.
    cacheEntriesOnDestroy,
    Hot: imHot,

    ImmediateModeBlockBegin: imImmediateModeBlockBegin, // This is the typeId of an ImCacheEntries object
    ImmediateModeBlockEnd: imImmediateModeBlockEnd,

    /** Internal diagnostics */
    getFpsCounterState,
    getItemsIterated,
    getTotalMapEntries,
    getTotalDestructors,
    getStackLength,
    getRenderCount,

    /** I made this literally for some demo that I canned, but might be useful idk */
    ForEachCacheEntryItem: imForEachCacheEntryItem,

    CONDITIONAL_RENDERING_ERROR_MESSAGE,
};
