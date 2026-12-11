import { describe, expect, it } from 'vitest';
import { parsePlanned } from './planned.ts';

describe('parsePlanned', () => {
  it('reads groups, their notes and their items, in the file\'s order', () => {
    const text = [
      '# Planned — khaita',
      '',
      'What the human asked for that is not yet a story.',
      '',
      '## Next — the order (ids final)',
      '',
      'The human\'s feedback: the list must say',
      'who wrote last.',
      '',
      '- 041 app: unread entries are bold.',
      '  After 039 and 040. The drafted AC is in',
      '  .fleet/planned/041.md.',
      '  - a nested point,',
      '    wrapped.',
      '',
      '  A second paragraph.',
      '- 042 app: an allowlist of values.',
      '',
      '## Epic A — Pesatura',
      '* A1 bot: the round\'s lines.',
    ].join('\n');
    expect(parsePlanned(text)).toEqual([
      {
        title: 'Next — the order (ids final)',
        note: 'The human\'s feedback: the list must say who wrote last.',
        items: [
          { title: '041 app: unread entries are bold.', detail: 'After 039 and 040. The drafted AC is in .fleet/planned/041.md.\n- a nested point, wrapped.\nA second paragraph.' },
          { title: '042 app: an allowlist of values.', detail: '' },
        ],
      },
      { title: 'Epic A — Pesatura', note: '', items: [{ title: 'A1 bot: the round\'s lines.', detail: '' }] },
    ]);
  });

  it('a line at the margin ends the item before it and joins the group\'s note', () => {
    const g = parsePlanned('## G\n- one\n  its detail\nA note after the items.\n- two\n')[0];
    expect(g).toEqual({ title: 'G', note: 'A note after the items.', items: [{ title: 'one', detail: 'its detail' }, { title: 'two', detail: '' }] });
  });

  it('items before the first group are kept, in a group with no title; its prose is not', () => {
    expect(parsePlanned('# Title\nprose\n- an item\r\n  detail\r\n')).toEqual([{ title: '', note: '', items: [{ title: 'an item', detail: 'detail' }] }]);
  });

  it('an empty file has no groups', () => {
    expect(parsePlanned('')).toEqual([]);
    expect(parsePlanned('# Planned\n\nNothing yet.\n')).toEqual([]);
  });

  it('cuts a long title, note or detail', () => {
    const g = parsePlanned(`## G\n${'n'.repeat(5000)}\n- ${'t'.repeat(1000)}\n  ${'d'.repeat(5000)}\n`)[0];
    expect(g?.note.length).toBe(2000);
    expect(g?.note.endsWith('…')).toBe(true);
    expect(g?.items[0]?.title.length).toBe(300);
    expect(g?.items[0]?.detail.length).toBe(2000);
  });
});
