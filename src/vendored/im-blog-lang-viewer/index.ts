// im-blog-lang-viewer v0.0.10

import { assert } from "my-assert";
import * as bl from "blog-lang";
import { el, elsvg, im, ImCache, imdom } from "imcf";
import {
	BLOCK,
	CENTER,
	COL,
	cssVars,
	DisplayType,
	EM,
	imui,
	INLINE,
	LEFT,
	PX,
	VH
} from "imcf/im-ui";
import { imButtonStyle } from "imcf/im-ui/components/im-button";
import { imCodeViewer } from "im-code-viewer";

export type MarkupRendererState = {
	blogpost: bl.Blogpost | undefined;
};

export function newMarkupRendererState(): MarkupRendererState {
	return {
		blogpost: undefined,
	};
}

// TODO: style this purely with CSS.

// Make sure the options you pass are stable immutable object.
// The component won't work if this isn't the case.
export type BlogLangRenderOptions = {
	userPtr?: any;
	imRenderBlock: (c: ImCache, block: bl.Block, otherBlocks: bl.Block[], options: BlogLangRenderOptions) => void;
	imRenderInlineItem: (c: ImCache, block: bl.InlineItem, options: BlogLangRenderOptions) => void;
};

export function newBlogLangRenderOptions(): BlogLangRenderOptions {
	return {
		imRenderBlock: imRenderBlogLangBlock,
		imRenderInlineItem: imRenderBlogLangBlockItem,
	};
}

export function imRenderBlogLangMarkup(c: ImCache, markup: string, markupVersion: number, options = newBlogLangRenderOptions()) {
	const s = im.State(c, newMarkupRendererState);

	if (im.Memo(c, markupVersion) || !s.blogpost) {
		s.blogpost = bl.parse(markup);
	}

	imRenderBlogLangBlogpost(c, s.blogpost, options);
}

export function imRenderBlogLangBlogpost(c: ImCache, post: bl.Blogpost, options = newBlogLangRenderOptions()) {
	imBegin(c, COL, CENTER); imui.Padding(c, 15, PX, 15, PX, 50, VH, 15, PX); {
		imBegin(c); {
			imRenderBlocksInternal(c, post.blocks, options);
		} imEnd(c);
	} imEnd(c);
}

const BLOCK_GAP_EM = 0.5;

export function imRenderBlocksInternal(c: ImCache, blocks: bl.Block[], options: BlogLangRenderOptions) {
	imBegin(c, COL); imui.Gap(c, BLOCK_GAP_EM, EM); {
		im.For(c); for (let i = 0; i < blocks.length; i++) {
			const block = blocks[i];

			// This computation was a lot simpler than I thought it would have had to be ...
			let needsExtraSpace = false;
			if (i > 0) {
				if (block.type === bl.B_TEXT) {
					needsExtraSpace = true;
				}
			}

			options.imRenderBlock(c, block, blocks, options);
		} im.ForEnd(c);
	} imEnd(c);
}

export function imRenderBlogLangBlock(c: ImCache, block: bl.Block, otherBlocks: bl.Block[], options: BlogLangRenderOptions) {
	imBegin(c); {
		im.Switch(c, block.type); switch (block.type) {
			case bl.B_TEXT: {
				im.Switch(c, block.style); switch (block.style) {
					case bl.S_NORMAL: {
						imBegin(c); {
							imRenderBlogpostBlockItems(c, block.inlineItems, options);
						} imEnd(c);
					} break;
					case bl.S_HEADING1: {
						imdom.ElBegin(c, el.H1); {
							if (im.IsFirstRender(c)) imdom.setStyle(c, "textAlign", "center");
							imRenderBlogpostBlockItems(c, block.inlineItems, options);
						} imdom.ElEnd(c, el.H1);
					} break;
					case bl.S_HEADING2: {
						imdom.ElBegin(c, el.H2); {
							imRenderBlogpostBlockItems(c, block.inlineItems, options);
						} imdom.ElEnd(c, el.H2);
					} break;
					case bl.S_HEADING3: {
						imdom.ElBegin(c, el.H3); {
							imRenderBlogpostBlockItems(c, block.inlineItems, options);
						} imdom.ElEnd(c, el.H3);
					} break;
					case bl.S_QUOTE: {
					} break;
				} im.SwitchEnd(c)
			} break;
			case bl.B_CODE: {
				imCodeBlock(c, block, otherBlocks);
			} break;
			case bl.B_LIST: {
				im.Switch(c, block.style); {
					const listType = block.style === bl.LS_ORDERED ? el.OL : el.UL;
					imdom.ElBegin(c, listType); {
						imui.Layout(c, COL);
						imui.Gap(c, BLOCK_GAP_EM, EM);

						im.For(c); for (const item of block.items) {
							imdom.ElBegin(c, el.LI); {
								imRenderBlocksInternal(c, item.blocks, options);
							} imdom.ElEnd(c, el.LI);
						} im.ForEnd(c);
					} imdom.ElEnd(c, listType);
				} im.SwitchEnd(c);
			} break;
			case bl.B_TABLE: {
				const edgeWidth = 1;

				if (im.IsFirstRender(c)) {
					imdom.setStyle(c, "border", "1px solid " + cssVars.fg);
				}

				const tableState = im.GetInline(c, bl.parse) ??
					im.Set(c, { maxCols: 0, gridTemplateCols: "" });

				if (im.Memo(c, block)) {
					tableState.maxCols          = 0;
					tableState.gridTemplateCols = "";

					if (block.rows.length > 0) {
						for (const row of block.rows) {
							tableState.maxCols = Math.max(tableState.maxCols, row.cells.length);
						}

						const firstRow = block.rows[0];
						tableState.gridTemplateCols = firstRow.cells
							.map(c => {
								switch (c.style) {
									case bl.TCS_FR:      return "1fr";
									case bl.TCS_CONTENT: return "max-content";;
								}
								return "1fr";
							})
							.join(" ");

					}

					imdom.setStyle(c, "display", "grid");
					imdom.setStyle(c, "display", "grid");
					imdom.setStyle(c, "gridTemplateColumns", tableState.gridTemplateCols);
					imdom.setStyle(c, "backgroundColor", cssVars.fg);
					imdom.setStyle(c, "gap", "1px");
				}

				im.For(c); for (const row of block.rows) { for (let colIdx = 0; colIdx < row.cells.length; colIdx++) {
					imBegin(c, BLOCK); {
						if (im.IsFirstRender(c)) {
							imdom.setStyle(c, "padding", "5px");
							imdom.setStyle(c, "backgroundColor", cssVars.bg);
						}

						if (im.If(c) && colIdx < row.cells.length) {
							const cell = row.cells[colIdx];
							imRenderBlocksInternal(c, cell.contents, options);
						} im.IfEnd(c);
					} imEnd(c);
				}} im.ForEnd(c);
			} break;
		} im.SwitchEnd(c);
	} imEnd(c);
}

export function imRenderBlogpostBlockItems(c: ImCache, items: bl.InlineItem[], options: BlogLangRenderOptions) {
	if (im.IsFirstRender(c)) {
		imdom.setStyle(c, "lineHeight", "1.3");
	}
	
	im.For(c); for (const item of items) {

		options.imRenderInlineItem(c, item, options);
	} im.ForEnd(c);
}

export function imRenderBlogLangBlockItem(c: ImCache, item: bl.InlineItem, options: BlogLangRenderOptions) {
	im.Switch(c, item.type); switch (item.type) {
		case bl.T_TEXT: imRenderItemText(c, item, options); break;
		case bl.T_CODE: imRenderItemCode(c, item, options); break;
		case bl.T_URL:  imRenderItemUrl(c, item, options); break;
	} im.SwitchEnd(c);
}

export function imRenderItemText(c: ImCache, item: bl.InlineText, options: BlogLangRenderOptions) {
	imBegin(c, INLINE); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "fontStyle", (item.styleFlags & bl.V_ITALIC) ? "italic" : "");
			imdom.setStyle(c, "fontWeight", (item.styleFlags & bl.V_BOLD) ? "bold" : "");
			imdom.setStyle(c, "textDecoration", (item.styleFlags & bl.V_STRIKETHROUGH) ? "line-through" : "");
		}
		imStr(c, item.text);
	} imEnd(c);
}

export function imRenderItemCode(c: ImCache, item: bl.InlineCode, options: BlogLangRenderOptions) {
	imBegin(c, INLINE); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "backgroundColor", cssVars.bg2);
			imdom.setStyle(c, "color", cssVars.fg2);
			imdom.setStyle(c, "fontFamily", "monospace");
			imdom.setStyle(c, "padding", "2px 2px");
			imdom.setStyle(c, "borderRadius", "5px");
		}
		imStr(c, item.code);
	} imEnd(c);
}

function makeUrl(url: string): URL | undefined {
	try {
		return new URL(url);
	} catch (err) {
		try {
			const localPath = window.location.origin + window.location.pathname;
			return new URL(localPath + url);
		} catch (err2) {
			throw err;
		}
	}
}

export function imRenderItemUrl(c: ImCache, item: bl.InlineUrl, options: BlogLangRenderOptions) {
	imItemUrlBegin(c, item, options); {
		imStr(c, item.text);
	} imItemUrlEnd(c, true);
}

export function imItemUrlBegin(c: ImCache, item: bl.InlineUrl, options: BlogLangRenderOptions) {
	imBegin(c, INLINE); {
		imdom.ElBegin(c, el.A); {
			imButtonStyle(c, false);

			const url = item.url;
			const urlChanged = im.Memo(c, url);
			if (urlChanged) {
				imdom.setAttr(c, "href", url);
				imdom.setAttr(c, "target", "_blank");
				imdom.setAttr(c, "rel", "noopener noreferrer");
			}

		} // imdom.ElEnd(c, el.A);
	} // imEnd
}

export function imItemUrlEnd(c: ImCache, opensExternally: boolean) {
	// imBegin
	{
		// imdom.ElBegin(c, el.A); 
		{
			if (im.If(c) && imdom.hasMouseOver(c)) {
				if (im.If(c) && !opensExternally) {
					imStr(c, " -> ");
				} else {
					im.IfElse(c);

					// Google search box AI generated this icon btw, lets go. First AI code in the codebase.
					// This kinda means that the AI will do fine writing code in this framework.
					imdom.ElSvgBegin(c, elsvg.SVG); {
						if (im.IsFirstRender(c)) {
							imdom.setAttr(c, "width", "14");
							imdom.setAttr(c, "height", "14");
							imdom.setAttr(c, "viewBox", "0 0 24 24");
							imdom.setAttr(c, "fill", "none");
							imdom.setAttr(c, "stroke", "currentColor");
							imdom.setAttr(c, "stroke-width", "2");
							imdom.setAttr(c, "stroke-linecap", "round");
							imdom.setAttr(c, "stroke-linejoin", "round");
							imdom.setAttr(c, "style", "margin-left: 4px; vertical-align: middle;");
							imdom.setAttr(c, "aria-hidden", "true");
						}

						// <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
						imdom.ElSvgBegin(c, elsvg.PATH); {
							if (im.IsFirstRender(c)) {
								imdom.setAttr(c, "d", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6");
							}
						} imdom.ElSvgEnd(c, elsvg.PATH);

						// <polyline points="15 3 21 3 21 9"></polyline>
						imdom.ElSvgBegin(c, elsvg.POLYLINE); {
							if (im.IsFirstRender(c)) {
								imdom.setAttr(c, "points", "15 3 21 3 21 9");
							}
						} imdom.ElSvgEnd(c, elsvg.POLYLINE);

						// <line x1="10" y1="14" x2="21" y2="3"></line>
						imdom.ElSvgBegin(c, elsvg.LINE); {
							if (im.IsFirstRender(c)) {
								imdom.setAttr(c, "x1", "10");
								imdom.setAttr(c, "y1", "14");
								imdom.setAttr(c, "x2", "21");
								imdom.setAttr(c, "y2", "3");
							}
						} imdom.ElSvgEnd(c, elsvg.LINE);
					} imdom.ElSvgEnd(c, elsvg.SVG);
				} im.IfEnd(c);
			} im.IfEnd(c);
		} imdom.ElEnd(c, el.A);
	} imEnd(c);
}


export function imHeading(c: ImCache, text: string) {
	imdom.ElBegin(c, el.H2); {
		imStr(c, text);
	} imdom.ElEnd(c, el.H2);
}

export function imSubHeading(c: ImCache, text: string) {
	imdom.ElBegin(c, el.H4); {
		imStr(c, text);
	} imdom.ElEnd(c, el.H4);
}

export function imBegin(c: ImCache, type: DisplayType = BLOCK, align = LEFT, justify = LEFT) {
	const result = imui.Begin(c, type);
	imui.Align(c, align);
	imui.Justify(c, justify);
	return result;
}

export function imHSpace(c: ImCache, col: string = cssVars.bg) {
	imBegin(c, BLOCK); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "width", "10px")
			imdom.setStyle(c, "backgroundColor", col);
		}
	} imEnd(c);
}

export function imHSpaceSmall(c: ImCache, col: string = cssVars.bg) {
	imBegin(c, BLOCK); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "width", "4px")
			imdom.setStyle(c, "backgroundColor", col);
		}
	} imEnd(c);
}

export function imVSpace(c: ImCache, col: string = cssVars.bg) {
	imBegin(c, BLOCK); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "height", "10px")
			imdom.setStyle(c, "backgroundColor", col);
		}
	} imEnd(c);
}

export function imVSpaceSmall(c: ImCache, col: string = cssVars.bg) {
	imBegin(c, BLOCK); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "height", "4px")
			imdom.setStyle(c, "backgroundColor", col);
		}
	} imEnd(c);
}

export function imVDivider(c: ImCache) {
	imBegin(c, BLOCK); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "minHeight", "10px")
		}
	} imEnd(c);
}

export const imEnd = imui.End;
export const imFlex = imui.Flex;
export const imStr = imdom.Str;
export const imStrFmt = imdom.StrFmt;

export function imCodeBegin(c: ImCache) {
	const result = imBegin(c, BLOCK); // Prevent style leaking out
	if (im.IsFirstRender(c)) {
		imdom.setStyle(c, "fontFamily", "monospace")
		imdom.setStyle(c, "whiteSpace", "pre")
		imdom.setStyle(c, "tabSize", "4")
		imdom.setStyle(c, "backgroundColor", cssVars.bg2)
	}
	return result;
}

export function imCodeEnd(c: ImCache) {
	imEnd(c);
}

export function imCodeSpanBegin(c: ImCache) {
	const result = imBegin(c, INLINE); { // Prevent style leaking out
		imBegin(c, INLINE); {
			if (im.IsFirstRender(c)) {
				imdom.setStyle(c, "fontFamily", "monospace")
				imdom.setStyle(c, "whiteSpace", "pre")
				imdom.setStyle(c, "tabSize", "4")
				imdom.setStyle(c, "background", cssVars.bg2)
			}
		} // imEnd
	} // imEnd

	return result;
}

export function imPre(c: ImCache) {
	if (im.IsFirstRender(c)) {
		imdom.setStyle(c, "whiteSpace", "pre")
	}
}

export function imPreWrap(c: ImCache) {
	if (im.IsFirstRender(c)) {
		imdom.setStyle(c, "whiteSpace", "pre-wrap")
	}
}

export function imB(c: ImCache) {
	if (im.IsFirstRender(c)) imdom.setStyle(c, "fontWeight", "bold");
}

export function imCodeSpanEnd(c: ImCache) {
	imEnd(c);
	imEnd(c);
}

export const imGap = imui.Gap;

function imCodeBlock(c: ImCache, block: bl.CodeBlock, otherBlocks: bl.Block[]) {
	let codeToDiffWith: string | undefined;
	if (block.diffWithBlockIdx !== undefined) {
		const otherBlock = otherBlocks[block.diffWithBlockIdx];
		assert(otherBlock.type === bl.B_CODE);
		codeToDiffWith = otherBlock.code;
	}

	// Blocks are assumed to be immutable, and only regenerated
	// by re-parsing the entire blogpost's text. If this is 
	// no longer the case, we'll need to update how this works.
	const version = 0;
	imBegin(c); {
		if (im.IsFirstRender(c)) {
			imdom.setStyle(c, "position", "relative");
		}

		imCodeViewer(c, block.code, codeToDiffWith, version);

		imBegin(c); imui.Fg(c, cssVars.fg2); {
			if (im.IsFirstRender(c)) {
				imdom.setStyle(c, "position", "absolute");
				imdom.setStyle(c, "top", "0");
				imdom.setStyle(c, "right", "0");
				imdom.setStyle(c, "fontFamily", "monospace");
				imdom.setStyle(c, "fontStyle", "italic");
				imdom.setStyle(c, "fontSize", "0.7rem");
			}

			imdom.Str(c, block.language);
		} imEnd(c);
	} imEnd(c);
}
