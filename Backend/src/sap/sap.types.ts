export interface ODataPage<T> {
  value: T[];
  '@odata.nextLink'?: string;
  'odata.nextLink'?: string;
  [key: string]: unknown;
}
export interface PagedResult<T> { items: T[]; pagesRead: number; truncated: boolean; }
export interface SapSessionStatus { authenticated: boolean; }