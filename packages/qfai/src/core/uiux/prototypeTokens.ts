/**
 * The colour, font, radius and shadow values a prototype page writes that root `DESIGN.md` does
 * not state.
 *
 * A text scan of inert markup: the page is never rendered or run. It reads the bodies of
 * `style` elements outside any `@theme` block, `style` attributes and `class` attributes.
 * A Tailwind utility that names a token, such as `rounded-md`, resolves to the token only when
 * the page holds the `@theme` block `qfai catalog design` writes, so the scan is told whether
 * it does by comparing the page's block with that one.
 */

import type { DesignMd } from "../design/designMd.js";
import { hexOf, parseColor, renderTheme, tokenHexes, type Rgba } from "./designCatalog.js";

export type PrototypeTokenKind = "color" | "font" | "radius" | "shadow";

/** One value the page writes that no token states, as the page writes it. */
export type PrototypeTokenFinding = {
  kind: PrototypeTokenKind;
  found: string;
  /** A utility that names a token on a page that does not hold the generated theme block. */
  unthemed: boolean;
};

/**
 * Whether the page holds only the generated `@theme` block, holds one that differs or a
 * declaration that overrides one of its properties, or holds none.
 */
export type PrototypeThemeState = "generated" | "differs" | "absent";

export type PrototypeTokenScan = { theme: PrototypeThemeState; findings: PrototypeTokenFinding[] };

const CSS_NAMED_COLORS: ReadonlySet<string> = new Set(
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen".split(
    " ",
  ),
);

/** Values that carry no brand choice, in lower case. */
const SAFE_VALUES: ReadonlySet<string> = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "currentcolor",
  "transparent",
  "none",
  "0",
]);

/** The properties whose value may be a colour name. */
const COLOR_PROPERTIES: ReadonlySet<string> = new Set([
  "color",
  "background",
  "background-color",
  "border",
  "border-top",
  "border-right",
  "border-bottom",
  "border-left",
  "border-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "outline",
  "outline-color",
  "fill",
  "stroke",
  "caret-color",
  "accent-color",
  "text-decoration",
  "text-decoration-color",
  "column-rule",
  "column-rule-color",
]);

/** The Tailwind utility prefixes that take a colour. `shadow` takes one too, and a size. */
const COLOR_PREFIXES: ReadonlySet<string> = new Set([
  "bg",
  "text",
  "border",
  "border-t",
  "border-r",
  "border-b",
  "border-l",
  "border-x",
  "border-y",
  "border-s",
  "border-e",
  "from",
  "to",
  "via",
  "outline",
  "ring",
  "ring-offset",
  "inset-ring",
  "inset-shadow",
  "divide",
  "placeholder",
  "accent",
  "caret",
  "decoration",
  "fill",
  "stroke",
  "shadow",
  "drop-shadow",
]);

const PALETTE_NAMES: ReadonlySet<string> = new Set(
  "slate gray zinc neutral stone red orange amber yellow lime green emerald teal cyan sky blue indigo violet purple fuchsia pink rose".split(
    " ",
  ),
);
const PALETTE_SCALES: ReadonlySet<string> = new Set(
  "50 100 200 300 400 500 600 700 800 900 950".split(" "),
);

const RADIUS_SIDES: ReadonlySet<string> = new Set("t r b l tl tr bl br s e ss se es ee".split(" "));
const RADIUS_SIZES: ReadonlySet<string> = new Set("xs sm md lg xl 2xl 3xl 4xl full".split(" "));
const SHADOW_SIZES: ReadonlySet<string> = new Set("2xs xs sm md lg xl 2xl inner".split(" "));
const DROP_SHADOW_SIZES: ReadonlySet<string> = new Set("xs sm md lg xl 2xl 3xl".split(" "));

/** The family utilities the generated theme backs; `font-serif` is backed by no token. */
const THEME_FONT_UTILITIES: ReadonlySet<string> = new Set([
  "font-sans",
  "font-display",
  "font-mono",
]);
const FONT_WEIGHT_NAMES: ReadonlySet<string> = new Set(
  "thin extralight light normal medium semibold bold extrabold black bolder lighter".split(" "),
);

const HEX_RE = /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![\w-])/gi;
const COLOR_FUNCTION = String.raw`(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\((?:[^()]|\([^()]*\))*\)`;
const FUNCTION_COLOR_RE = new RegExp(String.raw`(?<![-\w])${COLOR_FUNCTION}`, "gi");
const WHOLE_COLOR_RE = new RegExp(
  String.raw`^(?:#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})|${COLOR_FUNCTION})$`,
  "i",
);
const SPACED_RGB_RE =
  /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*(\d*\.?\d+)(%?)\s*)?\)$/i;

const COMMENT_OR_SCRIPT_RE = /<!--[\s\S]*?-->|(<script\b[^>]*>)[\s\S]*?(<\/script\s*>)/gi;
const STYLE_ELEMENT_RE = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
const STYLE_ATTRIBUTE_RE = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const CLASS_ATTRIBUTE_RE = /\sclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const THEME_OPEN_RE = /@theme\b[^{};]*\{/g;
const CSS_COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const CSS_URL_RE = /\burl\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi;
const ARBITRARY_RE = /^([a-z][a-z-]*)-\[(.+)\](?:\/\S+)?$/;
const TYPE_HINT_RE = /^(?:color|family-name|generic-name):/;
const APPLY_RE = /@apply\s+([^;]+)/g;
const RADIUS_PROPERTY_RE = /^border-(?:[a-z]+-){0,2}radius$/;
const THEME_PROPERTY_RE = /^\s*(--[\w-]+)\s*:/gm;

type Declaration = { property: string; value: string };

/** What the page is compared with: the token values, in the forms the scan compares. */
type Tokens = {
  colorHexes: ReadonlySet<string>;
  colorsWritten: ReadonlySet<string>;
  fontFamilies: ReadonlySet<string>;
  radii: ReadonlySet<string>;
  radiusKeys: ReadonlySet<string>;
  shadows: ReadonlySet<string>;
  shadowKeys: ReadonlySet<string>;
};

/** The values of one page that `design` does not state, each once, and the page's theme state. */
export function scanPrototypeTokens(html: string, design: DesignMd): PrototypeTokenScan {
  const markup = html.replace(COMMENT_OR_SCRIPT_RE, (_whole, open?: string, close?: string) =>
    open && close ? `${open}${close}` : "",
  );
  const styleBodies: string[] = [];
  const themeBlocks: string[] = [];
  for (const match of markup.matchAll(STYLE_ELEMENT_RE)) {
    const css = (match[1] ?? "").replace(CSS_COMMENT_RE, "").replace(CSS_URL_RE, "");
    const split = splitThemeBlocks(css);
    styleBodies.push(split.rest);
    themeBlocks.push(...split.blocks);
  }
  const generated = generatedBlock(design);
  const themeProperties = new Set([...generated.matchAll(THEME_PROPERTY_RE)].map((m) => m[1]));
  let overridden = false;
  const tokens = tokensOf(design);
  const themed = themeBlocks.length > 0;
  const found = new Map<string, PrototypeTokenFinding>();
  const add: Add = (kind, value, unthemed = false) => {
    const key = `${kind}\0${value}`;
    if (!found.has(key)) found.set(key, { kind, found: value, unthemed });
  };

  const ruleBodies: string[] = [];
  for (const body of styleBodies) {
    ruleBodies.push(...ownBodies(body));
  }
  for (const match of markup.matchAll(STYLE_ATTRIBUTE_RE)) {
    ruleBodies.push(unescapeQuotes(match[1] ?? match[2] ?? ""));
  }
  const classLists = [...markup.matchAll(CLASS_ATTRIBUTE_RE)].map((m) => m[1] ?? m[2] ?? "");
  for (const body of ruleBodies) {
    for (const declaration of declarationsOf(body)) {
      if (themeProperties.has(declaration.property)) overridden = true;
      scanDeclaration(declaration, tokens, add);
    }
    for (const applied of body.matchAll(APPLY_RE)) classLists.push(applied[1] ?? "");
  }
  for (const classes of classLists) {
    for (const name of classes.split(/\s+/)) {
      if (name.length > 0) scanUtility(utilityOf(name), tokens, themed, add);
    }
  }
  const current = themeBlocks.every((block) => blockLines(block) === blockLines(generated));
  const theme = !themed ? "absent" : current && !overridden ? "generated" : "differs";
  return { theme, findings: [...found.values()] };
}

/** A style body without its `@theme` blocks, and those blocks from `@theme` to their brace. */
function splitThemeBlocks(css: string): { rest: string; blocks: string[] } {
  const blocks: string[] = [];
  let rest = "";
  let from = 0;
  for (const open of css.matchAll(THEME_OPEN_RE)) {
    if (open.index < from) continue;
    const end = closingBrace(css, open.index + open[0].length);
    rest += css.slice(from, open.index);
    blocks.push(css.slice(open.index, end));
    from = end;
  }
  return { rest: rest + css.slice(from), blocks };
}

/**
 * The text each block of a stylesheet holds itself, without the blocks nested in it, so a rule
 * that nests another keeps its own declarations.
 */
function ownBodies(css: string): string[] {
  const bodies: string[] = [];
  const open: string[] = [];
  let text = "";
  for (const char of css) {
    if (char === "{") {
      // What precedes a brace back to the last `;` is the nested rule's selector, not a declaration.
      open.push(text.slice(0, text.lastIndexOf(";") + 1));
      text = "";
    } else if (char === "}") {
      bodies.push(text);
      text = open.pop() ?? "";
    } else {
      text += char;
    }
  }
  return bodies;
}

/** The index after the brace that closes a block whose body starts at `start`. */
function closingBrace(css: string, start: number): number {
  let depth = 1;
  for (let index = start; index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    if (css[index] === "}") depth -= 1;
    if (depth === 0) return index + 1;
  }
  return css.length;
}

/** The `@theme` block `qfai catalog design` writes for a design, without the line above it. */
function generatedBlock(design: DesignMd): string {
  const theme = renderTheme(design);
  return theme.slice(theme.indexOf("@theme"));
}

/** A block's lines without their indentation, so a block pasted at any depth compares equal. */
function blockLines(block: string): string {
  return block
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

function tokensOf(design: DesignMd): Tokens {
  const { colors, typography, radius, shadow } = design.visual;
  const families = [typography.family_sans, typography.family_display, typography.family_mono];
  return {
    colorHexes: tokenHexes(design),
    colorsWritten: new Set(Object.values(colors).map(squash)),
    fontFamilies: new Set(families.map(firstFamily).filter((family) => family.length > 0)),
    radii: new Set(Object.values(radius).map(squash)),
    radiusKeys: new Set(Object.keys(radius)),
    shadows: new Set(Object.values(shadow).map(squash)),
    shadowKeys: new Set(Object.keys(shadow)),
  };
}

/** A value in lower case with no spaces, so spacing and case decide no comparison. */
function squash(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "");
}

function firstFamily(stack: string): string {
  const first = stack.split(",")[0] ?? "";
  return first
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim()
    .toLowerCase();
}

function unescapeQuotes(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
}

/** The declarations of one rule body or `style` attribute. */
function declarationsOf(body: string): Declaration[] {
  const declarations: Declaration[] = [];
  for (const part of body.replace(CSS_URL_RE, "").split(";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    const property = part.slice(0, colon).trim().toLowerCase();
    const value = part
      .slice(colon + 1)
      .replace(/!important\s*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
    if (/^[-\w]+$/.test(property) && value.length > 0) declarations.push({ property, value });
  }
  return declarations;
}

type Add = (kind: PrototypeTokenKind, value: string, unthemed?: boolean) => void;

function scanDeclaration({ property, value }: Declaration, tokens: Tokens, add: Add): void {
  if (property === "box-shadow") {
    if (!isExempt(value) && !tokens.shadows.has(squash(value))) add("shadow", value);
    return;
  }
  if (RADIUS_PROPERTY_RE.test(property)) {
    const parts = value.split(/[\s/]+/).filter((part) => part.length > 0);
    const known = (part: string): boolean => part === "0" || tokens.radii.has(squash(part));
    if (!isExempt(value) && !parts.every(known)) add("radius", value);
    return;
  }
  if (property === "font-family") {
    if (!isExempt(value) && !tokens.fontFamilies.has(firstFamily(value))) add("font", value);
    return;
  }
  for (const match of [...value.matchAll(HEX_RE), ...value.matchAll(FUNCTION_COLOR_RE)]) {
    // A colour built from a variable states no colour of its own.
    if (!match[0].includes("var(") && !isTokenColor(match[0], tokens)) add("color", match[0]);
  }
  if (!COLOR_PROPERTIES.has(property)) return;
  const words = value.replace(/\b[-\w]+\((?:[^()]|\([^()]*\))*\)/g, " ").split(/[\s,/]+/);
  for (const word of words) {
    if (isColorName(word) && !tokens.colorsWritten.has(word.toLowerCase())) add("color", word);
  }
}

/** A value that states no choice of its own: a CSS-wide keyword, or a reference to a variable. */
function isExempt(value: string): boolean {
  return SAFE_VALUES.has(value.toLowerCase()) || value.includes("var(");
}

function isColorName(word: string): boolean {
  const lower = word.toLowerCase();
  return CSS_NAMED_COLORS.has(lower) && !SAFE_VALUES.has(lower);
}

/**
 * Whether a colour literal is a token. A hex or `rgb()` literal is compared by the colour it
 * states; any other form only with a token written the same way.
 */
function isTokenColor(literal: string, tokens: Tokens): boolean {
  const rgba = parseColor(literal) ?? parseSpacedRgb(literal);
  if (rgba) return tokens.colorHexes.has(hexOf(rgba));
  return tokens.colorsWritten.has(squash(literal));
}

/** An `rgb()` value written with spaces or a slash, which the token reader does not take. */
function parseSpacedRgb(literal: string): Rgba | null {
  const match = SPACED_RGB_RE.exec(literal.trim());
  if (!match) return null;
  const [r, g, b] = [match[1], match[2], match[3]].map(Number);
  const alpha = match[4] === undefined ? 1 : Number(match[4]) / (match[5] === "%" ? 100 : 1);
  if (r === undefined || g === undefined || b === undefined) return null;
  if ([r, g, b].some((channel) => channel > 255) || alpha > 1) return null;
  return { r, g, b, a: alpha };
}

/** A class name without its variants, such as `hover:`, and without an importance mark. */
function utilityOf(name: string): string {
  let depth = 0;
  let start = 0;
  for (let index = 0; index < name.length; index += 1) {
    if (name[index] === "[") depth += 1;
    if (name[index] === "]") depth -= 1;
    if (name[index] === ":" && depth === 0) start = index + 1;
  }
  return name.slice(start).replace(/^!|!$/g, "");
}

function scanUtility(utility: string, tokens: Tokens, themed: boolean, add: Add): void {
  const arbitrary = ARBITRARY_RE.exec(utility);
  if (arbitrary) {
    const value = (arbitrary[2] ?? "").replace(/_/g, " ").replace(TYPE_HINT_RE, "").trim();
    const kind = arbitraryKind(arbitrary[1] ?? "", value, tokens);
    if (kind) add(kind, utility);
    return;
  }
  const kind =
    paletteKind(utility) ??
    fontKind(utility, themed) ??
    radiusKind(utility, tokens, themed) ??
    shadowKind(utility, tokens, themed);
  if (kind) add(kind, utility, namesToken(utility, tokens));
}

/** The kind of finding an arbitrary value `prefix-[value]` is, or null when it is none. */
function arbitraryKind(prefix: string, value: string, tokens: Tokens): PrototypeTokenKind | null {
  if (value.length === 0 || isExempt(value)) return null;
  const colorAlone = WHOLE_COLOR_RE.test(value) || isColorName(value);
  if (COLOR_PREFIXES.has(prefix) && colorAlone) {
    return isTokenColor(value, tokens) ? null : "color";
  }
  if (prefix === "shadow" || prefix === "drop-shadow") {
    return colorAlone || tokens.shadows.has(squash(value)) ? null : "shadow";
  }
  if (
    prefix === "rounded" ||
    (prefix.startsWith("rounded-") && RADIUS_SIDES.has(prefix.slice(8)))
  ) {
    return tokens.radii.has(squash(value)) ? null : "radius";
  }
  if (prefix === "font") {
    if (/^(?:\d+$|number:)/.test(value) || FONT_WEIGHT_NAMES.has(value.toLowerCase())) return null;
    return tokens.fontFamilies.has(firstFamily(value)) ? null : "font";
  }
  return null;
}

/** A Tailwind palette colour, such as `text-blue-500` or `bg-black`: no token backs one. */
function paletteKind(utility: string): PrototypeTokenKind | null {
  const name = utility.replace(/\/\S+$/, "");
  const scaled = /^(.+)-([a-z]+)-(\d{2,3})$/.exec(name);
  if (scaled) {
    const [, prefix = "", palette = "", scale = ""] = scaled;
    const known = PALETTE_NAMES.has(palette) && PALETTE_SCALES.has(scale);
    return COLOR_PREFIXES.has(prefix) && known ? "color" : null;
  }
  const plain = /^(.+)-(?:black|white)$/.exec(name);
  return plain && COLOR_PREFIXES.has(plain[1] ?? "") ? "color" : null;
}

/** Whether a utility names a token, so only a missing theme block makes it a finding. */
function namesToken(utility: string, tokens: Tokens): boolean {
  if (THEME_FONT_UTILITIES.has(utility)) return true;
  const size = utility.split("-").at(-1) ?? "";
  if (utility.startsWith("rounded-")) return tokens.radiusKeys.has(size);
  return utility.startsWith("shadow-") && tokens.shadowKeys.has(size);
}

function fontKind(utility: string, themed: boolean): PrototypeTokenKind | null {
  if (utility === "font-serif") return "font";
  return THEME_FONT_UTILITIES.has(utility) && !themed ? "font" : null;
}

function radiusKind(utility: string, tokens: Tokens, themed: boolean): PrototypeTokenKind | null {
  if (utility !== "rounded" && !utility.startsWith("rounded-")) return null;
  const parts = utility.split("-").slice(1);
  if (RADIUS_SIDES.has(parts[0] ?? "")) parts.shift();
  if (parts.length === 0) return "radius";
  const size = parts.join("-");
  if (!RADIUS_SIZES.has(size)) return null;
  return tokens.radiusKeys.has(size) && themed ? null : "radius";
}

function shadowKind(utility: string, tokens: Tokens, themed: boolean): PrototypeTokenKind | null {
  if (utility === "shadow" || utility === "drop-shadow") return "shadow";
  if (utility.startsWith("drop-shadow-")) {
    return DROP_SHADOW_SIZES.has(utility.slice("drop-shadow-".length)) ? "shadow" : null;
  }
  if (!utility.startsWith("shadow-")) return null;
  const size = utility.slice("shadow-".length);
  if (!SHADOW_SIZES.has(size)) return null;
  return tokens.shadowKeys.has(size) && themed ? null : "shadow";
}
