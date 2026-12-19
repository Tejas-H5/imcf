# The end

Now that you've completed every tutorial, you're well on your way to becoming god 
    emperor of frontend UI web-dev. 
Time to start building!

## Future scope

#list[
- The global event system currently doesn't work well for mobile/touch interactions, need to fix that
- A static analysis tool (probably just an eslint rule) that matches imXBegin and imXEnd 
    and lets you know at compile time if these opening/closing pairs are matching or not.
    would be nice.
It turns out to be hard to solve this without making the code overly verbose, and this framework has 
    a LOT of assertions in place specifically to catch bugs relating to this.
]

## Out of scope

There are some things that I have specifically planned never work on:

#list[
- Suspense boundaries. You can implement them in userspace, probably.
- SSR. Doesn't make sense for the ethos of this framework.
    There's nothing stopping you from sending down a javascript function from an endpoint
- Making `c` an object. I designed the API the way I did because I am very much a functions+data 
    kind of programmer - thinking of problems that way has made a lot of things much easier for me.
    It also makes porting the framework to Odin, should I ever want to do this, much easier.
    (This is my favourite language since 2022. This UI framework has a similar goal of making 
    web programming enjoyable again).
- There will never be an IMCF dev-tools. 
    Most things can just be done using the existing browser devtools, and this is especially the case with this framework.
- I also plan to never introduce a mechanism by which you can manually render just a 
    subset of the UI tree.
    The subtle buggy feel of a DOM that is present but not being driven by anything
    is not worth it - just animate the entire page.
]
