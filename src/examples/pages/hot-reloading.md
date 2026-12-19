# Hot reloading

Make sure you've read #url[Tutorial 0, /?test=Tutorial+0+-+Immediate+Mode+Control+Flow+annotations], 
    where we learn the underpinnings of the entire framework.

In the AI age, there are very few things that come close to using an AI agent 
    to iterate on an idea. 

One of these things is 'hot reloading'.
For a long time, I did NOT include it in my framework, as I thought it would simply
    be too difficult to implement, and that I didn't really need it anyway.
However, now that I have experienced AI coding, I am of the opinion that the
    only way for manual coding to be worthwhile is if you can see the impact of your
    changes pretty much instantly.

Hot-reloading won't work for every kind of change to your program - 
    and when it fails, we will gracefully degrade to showing you an error, so that
    you can revert your change and go back to what you had before.
In some cases that is impossible - you'll have to just reload the page.

## Simple hot-reloading

The simple case of hot-reloading is editing a colour. 
Put this example into your scratchpad, and try changing the colour of the text:

```ts - Colour

function imMain(c: ImCache) {
    imdom.ElBegin(c, el.DIV); {
        if (im.IsFirstRender(c)) {
            imdom.setStyle(c, "color", "blue")
        }
        imdom.Str(c, "Hi");
    } imdom.ElEnd(c, el.DIV);
}
```

This works, because hot-reloading will run destructors on everything,
    reset all `IsFirstRender` calls, then change the render function.
This is fine to do, because destructors are the correct way to clean up after things
    you've acquired within `if (im.IsFirstRender(c)) {...}`.

## Inserting/removing new immediate-mode state:

The following however, won't work:

```ts - Inserting a new element #diff[-1]

function imMain(c: ImCache) {
    imdom.ElBegin(c, el.DIV); {
        if (im.IsFirstRender(c)) {
            imdom.setStyle(c, "color", "blue")
        }
        imdom.Str(c, "Hi");

        imdom.ElBegin(c, el.DIV); {
            imdom.Str(c, "I've started rendering one more thing than usual");
        } imdom.ElEnd(c, el.DIV);
    } imdom.ElEnd(c, el.DIV);
}
```

This will work fine in other frameworks, but not in this one.
We don't have a virtual DOM that we diff with the previous virtual DOM.
Instead, we do a reference based diff where we patch the DOM imperatively. 
This is a lot more performant, requires less memory usage, and is simpler, since
    we aren't doing a deep-comparison of the virtual dom to correctly reconcile
    which DOM node is which by using all the properties being set to properly infer 
    which div maps to which.
However - this means that if you have 10 adjacent divs in one render and 11 in the next, 
    the framework can't know exactly where you inserted the 11th div. 

To make it work, you can explicitly tell the framework about your hot-reloading shenanigans,
    then hit save:

```ts - Hot insert part 1#diff[-2]

function imMain(c: ImCache) {
    imdom.ElBegin(c, el.DIV); {
        if (im.IsFirstRender(c)) {
            imdom.setStyle(c, "color", "blue")
        }
        imdom.Str(c, "Hi");

        im.Hot(c, c => {
        imdom.ElBegin(c, el.DIV); {
            imdom.Str(c, "I've started rendering one more thing than usual");
        } imdom.ElEnd(c, el.DIV);
        })
    } imdom.ElEnd(c, el.DIV);
}
```

This creates a placeholder where the framework can start inserting things.
It's the only closure API, because we don't care about performance right 
    at this moment, it's useful to have it error when you're missing the 
    begining and end, and to prevent abstracting over it.

Remove `im.Hot` and save, and the framework will solidify that state:

```ts - Hot insert part 2 #diff[-1]

function imMain(c: ImCache) {
    imdom.ElBegin(c, el.DIV); {
        if (im.IsFirstRender(c)) {
            imdom.setStyle(c, "color", "blue")
        }
        imdom.Str(c, "Hi");

        imdom.ElBegin(c, el.DIV); {
            imdom.Str(c, "I've started rendering one more thing than usual");
        } imdom.ElEnd(c, el.DIV);
    } imdom.ElEnd(c, el.DIV);
}
```

If you want to remove stuff, you'll need to do the same:


```ts - Hot remove part 1 #diff[-1]

function imMain(c: ImCache) {
    imdom.ElBegin(c, el.DIV); {
        if (im.IsFirstRender(c)) {
            imdom.setStyle(c, "color", "blue")
        }
        imdom.Str(c, "Hi");

        im.Hot(c, c => {
        imdom.ElBegin(c, el.DIV); {
            imdom.Str(c, "I've started rendering one more thing than usual");
        } imdom.ElEnd(c, el.DIV);
        })
    } imdom.ElEnd(c, el.DIV);
}
```

Then:

```ts - Hot remove part 2 #diff[-1]

function imMain(c: ImCache) {
    imdom.ElBegin(c, el.DIV); {
        if (im.IsFirstRender(c)) {
            imdom.setStyle(c, "color", "blue")
        }
        imdom.Str(c, "Hi");
    } imdom.ElEnd(c, el.DIV);
}
```
