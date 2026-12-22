import { Fragment, type ReactNode } from 'react';

/**
 * Small, safe markdown renderer for AI Assistant answers (no HTML injection, no extra npm package).
 * Supports: headings, paragraphs, bullet / numbered lists, pipe tables, **bold**, *italic*, `code`.
 */

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${i++}`;
    if (tok.startsWith('**')) out.push(<strong key={key} className="font-semibold text-ink-900">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) out.push(<code key={key} className="rounded bg-surface-muted px-1 py-0.5 text-[0.85em] text-brand-700">{tok.slice(1, -1)}</code>);
    else out.push(<em key={key}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isDivider = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const looksNumeric = (c: string) => /^[-+]?[A-Z]{0,4}\s?[\d,]+(\.\d+)?\s?[A-Z%]{0,4}$/.test(c.replace(/\*\*/g, ''));

export default function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    const key = `b${k++}`;

    if (!line.trim()) { i++; continue; }

    // Table
    if (isTableRow(line) && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      blocks.push(
        <div key={key} className="thin-scroll my-2 overflow-x-auto rounded-xl border border-ink-300/50">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-surface-muted text-ink-500">
              <tr>{head.map((h, j) => <th key={j} className="whitespace-nowrap px-3 py-2 font-semibold">{inline(h, `${key}h${j}`)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-ink-300/40">
              {rows.map((r, ri) => (
                <tr key={ri} className="hover:bg-brand-50/40">
                  {r.map((c, ci) => (
                    <td key={ci} className={`whitespace-nowrap px-3 py-2 text-ink-700 ${looksNumeric(c) ? 'text-right tabular-nums' : ''}`}>
                      {inline(c, `${key}r${ri}c${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Heading
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      blocks.push(<p key={key} className="mb-1 mt-3 font-semibold text-ink-900">{inline(h[2], key)}</p>);
      i++;
      continue;
    }

    // Lists
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, ''));
        i++;
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={key} className={`my-1 space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'}`}>
          {items.map((it, j) => <li key={j}>{inline(it, `${key}-${j}`)}</li>)}
        </List>,
      );
      continue;
    }

    // Paragraph (consecutive plain lines)
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !isTableRow(lines[i]) && !/^(#{1,4})\s+/.test(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) {
      para.push(lines[i++]);
    }
    blocks.push(
      <p key={key} className="my-1">
        {para.map((p, j) => <Fragment key={j}>{j > 0 && <br />}{inline(p, `${key}-${j}`)}</Fragment>)}
      </p>,
    );
  }

  return <div className="text-sm leading-relaxed text-ink-700">{blocks}</div>;
}
