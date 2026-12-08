import { describe, expect, it } from 'vitest';
import { documentToMarkdown, toLines, type TextRun } from '../src/pdf-markdown';

/** A page laid out top to bottom: [text, size, extra gap above]. */
function page(rows: Array<[string, number, number?]>): TextRun[] {
  let y = 800;
  return rows.map(([str, size, gap = 0]) => {
    y -= size * 1.2 + gap;
    return { str, x: 72, y, size, hasEOL: true };
  });
}

describe('PDF to Markdown', () => {
  it('rebuilds headings, paragraphs and lists', () => {
    const lines = toLines(
      page([
        ['Annual report', 24],
        ['This year we shipped a lot of', 11],
        ['things and fixed even more.', 11],
        ['Highlights', 16, 14],
        ['• Faster conversions', 11],
        ['• Fewer clicks', 11],
        ['1. First step', 11, 10],
        ['2. Second step', 11],
        ['A second paragraph starts after a gap and is exam-', 11, 14],
        ['ple text.', 11],
      ]),
    );
    expect(documentToMarkdown([lines], false)).toBe(
      ['# Annual report', '', 'This year we shipped a lot of things and fixed even more.', '', '## Highlights', '', '- Faster conversions', '- Fewer clicks', '', '1. First step', '2. Second step', '', 'A second paragraph starts after a gap and is example text.', ''].join('\n'),
    );
  });

  it('marks pages with invisible comments and escapes Markdown characters', () => {
    const a = toLines(page([['Price *not* final_v2', 11]]));
    const b = toLines(page([['# not a heading', 11]]));
    const md = documentToMarkdown([a, b], true);
    expect(md).toContain('<!-- Page 1 -->\n\nPrice \\*not\\* final\\_v2');
    expect(md).toContain('<!-- Page 2 -->\n\n\\# not a heading');
  });

  it('joins runs on the same baseline into one line', () => {
    const runs: TextRun[] = [
      { str: 'Hello ', x: 72, y: 700, size: 11 },
      { str: 'world', x: 110, y: 700.2, size: 11, hasEOL: true },
      { str: 'Next', x: 72, y: 686, size: 11 },
    ];
    expect(toLines(runs).map((l) => l.text)).toEqual(['Hello world', 'Next']);
  });
});
