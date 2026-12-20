import { BLOCK, CENTER, DisplayType, imui, PX, ROW } from "imcf/im-ui";
import { im, imdom, el, ImCache } from "imcf";

export function imHeadingBegin(c: ImCache) {
    imdom.ElBegin(c, el.H1); imui.Layout(c, ROW); imui.Justify(c);
}

export function imHeadingEnd(c: ImCache) {
    return imdom.ElEnd(c, el.H1);
}

export function imParaBegin(c: ImCache) {
    imui.Begin(c, BLOCK);
    if (im.IsFirstRender(c)) imdom.setStyle(c, "paddingTop", "10px");
    if (im.IsFirstRender(c)) imdom.setStyle(c, "paddingBottom", "10px");
}
export function imParaEnd(c: ImCache) {
    return imui.End(c);
}

export function imSubheadingBegin(c: ImCache) {
    return imdom.ElBegin(c, el.H2);
}
export function imSubheadingEnd(c: ImCache) {
    return imdom.ElEnd(c, el.H2);
}

export function imBaseContainerBegin(c: ImCache) {
    imui.Begin(c, BLOCK); imui.Padding(c, 0, PX, 10, PX, 10, PX, 10, PX);
}
export function imBaseContainerEnd(c: ImCache) {
    imui.End(c);
}

export function imBlockBegin(
    c: ImCache,
    type: DisplayType,
    align = CENTER,
    justify = CENTER
) {
    const result = imui.Begin(c, type);
    imui.Align(c, align);
    imui.Justify(c, justify);
    return result;
}

export function imBlockEnd(c: ImCache) {
    imui.End(c);
}
