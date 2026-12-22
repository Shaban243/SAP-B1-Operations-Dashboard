/**
 * A small in-memory version of the OData v4 options this backend sends to SAP Service Layer:
 * $filter (eq, ne, ge, gt, le, lt, contains, and, or, brackets), $orderby, $top and $select.
 * It lets every real service run unchanged on the sample data.
 */
export type SampleRow = Record<string, unknown>;
type Predicate = (row: SampleRow) => boolean;

const TOKEN = /\s*(?:(\()|(\))|(,)|'((?:[^']|'')*)'|(\d{4}-\d{2}-\d{2})(?![\w-])|(-?\d+(?:\.\d+)?)|([A-Za-z_]\w*))/y;

interface Token { kind: '(' | ')' | ',' | 'string' | 'number' | 'word'; value: string }

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  const input = text.trimEnd();
  while (TOKEN.lastIndex < input.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(input);
    if (!m) throw new Error(`Sample data: cannot read the filter near "${input.slice(at, at + 20)}".`);
    if (m[1]) tokens.push({ kind: '(', value: '(' });
    else if (m[2]) tokens.push({ kind: ')', value: ')' });
    else if (m[3]) tokens.push({ kind: ',', value: ',' });
    else if (m[4] !== undefined) tokens.push({ kind: 'string', value: m[4].replace(/''/g, "'") });
    else if (m[5]) tokens.push({ kind: 'string', value: m[5] }); // dates compare correctly as text
    else if (m[6]) tokens.push({ kind: 'number', value: m[6] });
    else tokens.push({ kind: 'word', value: m[7] });
  }
  return tokens;
}

function compare(a: unknown, b: string | number): number {
  if (typeof b === 'number') return Number(a) - b;
  const s = String(a ?? '');
  return s < b ? -1 : s > b ? 1 : 0;
}

export function parseFilter(text: string): Predicate {
  const tokens = tokenize(text);
  let i = 0;
  const next = (kind?: Token['kind']) => {
    const t = tokens[i++];
    if (!t || (kind && t.kind !== kind)) throw new Error('Sample data: unsupported filter.');
    return t;
  };
  const isWord = (w: string) => tokens[i]?.kind === 'word' && tokens[i].value === w;

  const primary = (): Predicate => {
    if (tokens[i]?.kind === '(') {
      next('(');
      const inner = or();
      next(')');
      return inner;
    }
    const name = next('word').value;
    if (name === 'contains') {
      next('(');
      const field = next('word').value;
      next(',');
      const needle = next('string').value.toLowerCase();
      next(')');
      return (row) => String(row[field] ?? '').toLowerCase().includes(needle);
    }
    const op = next('word').value;
    const literal = next();
    const value = literal.kind === 'number' ? Number(literal.value) : literal.value;
    switch (op) {
      case 'eq': return (row) => compare(row[name], value) === 0;
      case 'ne': return (row) => compare(row[name], value) !== 0;
      case 'ge': return (row) => compare(row[name], value) >= 0;
      case 'gt': return (row) => compare(row[name], value) > 0;
      case 'le': return (row) => compare(row[name], value) <= 0;
      case 'lt': return (row) => compare(row[name], value) < 0;
      default: throw new Error(`Sample data: unsupported operator "${op}".`);
    }
  };
  const and = (): Predicate => {
    let left = primary();
    while (isWord('and')) { i++; const l = left, r = primary(); left = (row) => l(row) && r(row); }
    return left;
  };
  const or = (): Predicate => {
    let left = and();
    while (isWord('or')) { i++; const l = left, r = and(); left = (row) => l(row) || r(row); }
    return left;
  };

  const result = or();
  if (i !== tokens.length) throw new Error('Sample data: unsupported filter.');
  return result;
}

export function queryRows(rows: SampleRow[], params: Record<string, string | number> = {}): SampleRow[] {
  let out = rows;
  if (params['$filter']) out = out.filter(parseFilter(String(params['$filter'])));
  if (params['$orderby']) {
    const keys = String(params['$orderby']).split(',').map((part) => {
      const [field, direction] = part.trim().split(/\s+/);
      return { field, sign: direction === 'desc' ? -1 : 1 };
    });
    out = [...out].sort((a, b) => {
      for (const { field, sign } of keys) {
        const x = a[field], y = b[field];
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : compare(x, String(y ?? ''));
        if (c) return c * sign;
      }
      return 0;
    });
  }
  if (params['$top']) out = out.slice(0, Number(params['$top']));
  const fields = params['$select'] ? String(params['$select']).split(',').map((f) => f.trim()) : null;
  // Always return copies: the services add their own fields to the rows they receive.
  return out.map((row) => (fields ? Object.fromEntries(fields.filter((f) => f in row).map((f) => [f, row[f]])) : { ...row }));
}
