import type { GuideDraftInput } from "./schema";

export function normalizeTypography(text: string): string {
  const prose = (value: string) => value.replace(/[⮂⇄⇌⟷]/g, "↔").replace(/[➔➜➝➞⟶⟹]/g, "→");
  // Inline destinations, reference definitions (including relative paths), and web URLs in prose.
  const links = /\]\([ \t]*(?:\r?\n[ \t]*)?|^ {0,3}\[(?:\\[^\r\n]|[^\]\\\r\n])+\]:[ \t]*(?:\r?\n[ \t]*)?|<?https?:\/\//gim;
  const angleEnd = /(?:\\[^\r\n]|[^\\<>\r\n])*>/y;
  let result = "", start = 0;
  for (let link; (link = links.exec(text));) {
    const from = links.lastIndex;
    let end = from;
    if (text[from] === "<" || link[0].startsWith("<")) {
      angleEnd.lastIndex = text[from] === "<" ? from + 1 : from;
      if (!angleEnd.test(text)) continue; // An unclosed angle destination isn't a link.
      end = angleEnd.lastIndex;
    } else {
      let depth = 0;
      while (end < text.length) {
        const c = text[end];
        if (c === "\\") { end += 2; continue; }
        if (/\s/.test(c) || (c === ")" && !depth) || (link[0].endsWith("//") && /[<>]/.test(c))) break;
        if (c === "(") depth++;
        if (c === ")") depth--;
        end++;
      }
    }
    result += prose(text.slice(start, from)) + text.slice(from, end);
    links.lastIndex = start = end;
  }
  return (result + prose(text.slice(start))).replace(/\r\n?/g, "\n").replace(/[^\S\n]+$/gm, "").replace(/\n{3,}/g, "\n\n");
}

// Only traverse supplied prose fields; omitted patch keys and URL-bearing records pass through.
export function normalizeGuideText<T extends Partial<GuideDraftInput>>(fields: T) {
  return {
    ...fields,
    ...(fields.title !== undefined && { title: normalizeTypography(fields.title) }),
    ...(fields.excerpt !== undefined && { excerpt: normalizeTypography(fields.excerpt) }),
    ...(fields.itinerary && { itinerary: fields.itinerary.map(day => ({
      ...day, title: normalizeTypography(day.title),
      ...(day.dayIntro && { dayIntro: normalizeTypography(day.dayIntro) }),
      items: day.items.map(item => ({
        ...item, place: normalizeTypography(item.place), description: normalizeTypography(item.description),
        ...(item.tips && { tips: normalizeTypography(item.tips) }),
      })),
    })) }),
    ...(fields.sections && { sections: fields.sections.map(section => ({
      ...section, title: normalizeTypography(section.title), body: normalizeTypography(section.body),
    })) }),
  };
}
