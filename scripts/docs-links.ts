/**
 * Links between the Markdown files of the repository: every relative link must reach a file that exists
 * and, when it has one, a heading of that file. Pure functions; `check-docs.ts` runs them on the files.
 */

export interface Link {
  /** 1-based line of the link in its file. */
  line: number;
  target: string;
}

/** Links of a Markdown text, outside code blocks and inline code. Images count as links. */
export function markdownLinks(text: string): Link[] {
  const links: Link[] = [];
  let inFence = false;
  text.split(/\r?\n/).forEach((raw, index) => {
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const line = raw.replace(/`[^`]*`/g, '');
    for (const match of line.matchAll(/]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g)) {
      const target = match[1];
      if (target !== undefined) links.push({ line: index + 1, target });
    }
  });
  return links;
}

/** Whether a link leaves the repository (a web address, an e-mail) and is not checked here. */
export function isExternal(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(target);
}

/** The anchor GitHub gives a heading: lower case, punctuation dropped, spaces as hyphens. */
export function headingSlug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-');
}

/** Anchors of the headings of a Markdown text; repeated headings get -1, -2… as on GitHub. */
export function headingAnchors(text: string): Set<string> {
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)?.[1];
    if (heading === undefined) continue;
    const slug = headingSlug(heading);
    const count = seen.get(slug) ?? 0;
    anchors.add(count === 0 ? slug : `${slug}-${String(count)}`);
    seen.set(slug, count + 1);
  }
  return anchors;
}

/** What the link points to, from the folder of its file: a path (empty for the same file) and an anchor. */
export function splitTarget(target: string): { path: string; anchor: string | undefined } {
  const hash = target.indexOf('#');
  const path = decodeURIComponent(hash === -1 ? target : target.slice(0, hash));
  return { path, anchor: hash === -1 ? undefined : decodeURIComponent(target.slice(hash + 1)) };
}
