# Hot reloading

Make sure you've read #url[Tutorial 0, /?test=Tutorial+0+-+Immediate+Mode+Control+Flow+annotations], 
    where we learn the underpinnings of the entire framework.

Follow along to this tutorial with the scratchpad in the bottom left.
TODO(me): add the scratchpad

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
Most simple edits where you don't change the number of immediate-mode state items
    being rendered should be able to go through without breaking hot-reloading.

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

This will work fine in other frameworks, but not in this one due to some tradeoffs
    I made at a time when I wasn't very into hot-reloading.
I don't think I would have done much different though.
Long story short - unlike React, we don't have a good way of reconciling 
    whether an update to the dom was an insert, remove or you moving something
    from one place to another.
To get something kinda mostly like hot reloading but not really, you can do something
    like this:

```ts - Hot island #diff[-2]

function imMain(c: ImCache) {
    const state = im.GetInline(c, imMain) ??
        im.Set(c, { open: true });

    imdom.Hot(c, c => {
        if (im.If(c) && state.open) {
            imdom.ElBegin(c, el.DIV); {
                imdom.Str(c, "Hi !");
            } imdom.ElEnd(c, el.DIV);
            imdom.ElBegin(c, el.DIV); {
                imdom.Str(c, "Hi !");
            } imdom.ElEnd(c, el.DIV);
            imdom.ElBegin(c, el.DIV); {
                imdom.Str(c, "Hi !");
            } imdom.ElEnd(c, el.DIV);
        } im.IfEnd(c);
    });
}
```

You can mess around with the region inside `im.Hot` as much as you want.
Each time you break it, it's internal state gets wiped and the component rerenders
    from scratch, so it's useful to put state you want retain for prototyping
    outside the island.

