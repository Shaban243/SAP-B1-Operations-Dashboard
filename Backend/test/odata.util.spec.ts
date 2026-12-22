import { isoDate, quoteODataString, safeEntitySet, safeSelect } from '../src/sap/odata.util';
describe('OData safety helpers', () => {
  it('accepts date and escapes OData string apostrophes', () => {
    expect(isoDate('2026-01-31')).toBe('2026-01-31');
    expect(quoteODataString("O'Brien")).toBe("'O''Brien'");
  });
  it('rejects malformed dates and injected identifiers', () => {
    expect(() => isoDate('2026-02-31')).toThrow();
    expect(() => safeEntitySet('Items);$filter=x')).toThrow();
    expect(() => safeSelect('ItemCode,Name desc')).toThrow();
  });
});