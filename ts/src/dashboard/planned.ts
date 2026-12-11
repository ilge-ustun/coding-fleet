// planned.ts — a target's .fleet/planned.md: what the human asked for that is
// not yet a story, kept in git so that it outlives a session. The dashboard
// shows it in Backlog. Pure: the caller reads the file.
//
// The form: `## ` opens a group (an epic or a theme); `- ` (or `* `) at the
// start of a line opens an item, its first line the title; the indented
// lines under it are its details; a group's other lines are its note. The
// text before the first group is the file's own preamble and is not shown,
// but an item there is kept, in a group with no title. A wrapped line joins
// the one before it; a blank line or a nested `- ` starts a new line.

export const PLANNED_FILE = '.fleet/planned.md';

export interface PlannedItem {
  title: string;
  detail: string;
}

export interface PlannedGroup {
  title: string;
  note: string;
  items: PlannedItem[];
}

const TITLE_MAX = 300;
const TEXT_MAX = 2000;

const cut = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Lines as the page shows them: a wrapped line joined to the one before it. */
function blocks(lines: readonly string[]): string {
  const out: string[] = [];
  let open = false;
  for (const raw of lines) {
    const l = raw.trim();
    if (l === '') { open = false; continue; }
    if (open && !/^[-*] /.test(l)) out[out.length - 1] = `${out[out.length - 1]} ${l}`;
    else out.push(l);
    open = true;
  }
  return out.join('\n');
}

export function parsePlanned(text: string): PlannedGroup[] {
  const groups: { title: string; note: string[]; items: { title: string; detail: string[] }[] }[] = [];
  let item: { title: string; detail: string[] } | undefined;
  for (const line of text.split(/\r?\n/)) {
    const h = /^## +(.*)$/.exec(line);
    if (h !== null) {
      groups.push({ title: (h[1] ?? '').trim(), note: [], items: [] });
      item = undefined;
      continue;
    }
    const li = /^[-*] +(.*)$/.exec(line);
    if (li !== null) {
      if (groups.length === 0) groups.push({ title: '', note: [], items: [] });
      item = { title: (li[1] ?? '').trim(), detail: [] };
      groups[groups.length - 1]?.items.push(item);
      continue;
    }
    const g = groups[groups.length - 1];
    if (g === undefined) continue;
    if (item !== undefined && (line.trim() === '' || /^\s/.test(line))) { item.detail.push(line); continue; }
    if (item !== undefined) { g.note.push(''); item = undefined; }
    g.note.push(line.replace(/^#+\s+/, ''));
  }
  return groups.map((g) => ({
    title: cut(g.title, TITLE_MAX),
    note: cut(blocks(g.note), TEXT_MAX),
    items: g.items.map((i) => ({ title: cut(i.title, TITLE_MAX), detail: cut(blocks(i.detail), TEXT_MAX) })),
  }));
}
