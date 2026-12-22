import { PurchaseService, daysOverdue, purchaseOrderStatus } from '../src/purchase/purchase.service';
 
function makeService(env: Record<string, string> = {}, getPaged = jest.fn()) {
  const config: any = { get: (k: string) => env[k] };
  const sap: any = { getPaged, serviceLayerVersion: 2 };
  return { svc: new PurchaseService(sap, config), getPaged };
}
 
describe('PurchaseService', () => {
  it('reads PurchaseOrders with unquoted v2 date literals, newest first', async () => {
    const getPaged = jest.fn().mockResolvedValue({ items: [], pagesRead: 1, truncated: false });
    const { svc } = makeService({}, getPaged);
    await svc.purchaseOrders('2026-01-01', '2026-12-15', 5000);
    expect(getPaged).toHaveBeenCalledWith('PurchaseOrders', {
      '$select': 'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,VatSum,DocCurrency,DocumentStatus,Cancelled,Comments',
      '$filter': 'DocDate ge 2026-01-01 and DocDate le 2026-12-15',
      '$orderby': 'DocDate desc',
      '$top': 5000,
    });
  });
 
  it('quotes dates on Service Layer v1 and fixes Canceled in the select', async () => {
    const getPaged = jest.fn().mockResolvedValue({ items: [], pagesRead: 1, truncated: false });
    const config: any = { get: (k: string) => ({ SAP_PURCHASE_ORDERS_SELECT: 'DocEntry,Canceled' } as any)[k] };
    const svc = new PurchaseService({ getPaged, serviceLayerVersion: 1 } as any, config);
    await svc.purchaseOrders('2026-01-01', '2026-02-01');
    expect(getPaged.mock.calls[0][1]['$select']).toBe('DocEntry,Cancelled');
    expect(getPaged.mock.calls[0][1]['$filter']).toBe("DocDate ge '2026-01-01' and DocDate le '2026-02-01'");
  });
 
  it('retries with the standard fields when SAP rejects the select list', async () => {
    const getPaged = jest.fn()
      .mockRejectedValueOnce(new Error('Property not found'))
      .mockResolvedValueOnce({ items: [{ DocNum: 1, DocumentStatus: 'bost_Open', Cancelled: 'tNO', DocDueDate: '2999-01-01' }], pagesRead: 1, truncated: false });
    const { svc } = makeService({}, getPaged);
    const r = await svc.purchaseOrders('2026-01-01', '2026-12-15');
    expect(getPaged.mock.calls[1][1]['$select']).toContain('DocumentStatus');
    expect(r.items[0].Status).toBe('Open');
    expect(r.items[0].Canceled).toBe('tNO');
  });
 
  it('rejects reversed date ranges', async () => {
    const { svc } = makeService();
    await expect(svc.purchaseOrders('2026-12-01', '2026-01-01')).rejects.toThrow();
  });
 
  it('works out the dashboard status', () => {
    const today = '2026-12-15';
    expect(purchaseOrderStatus({ Cancelled: 'tYES', DocumentStatus: 'bost_Close' }, today)).toBe('Cancelled');
    expect(purchaseOrderStatus({ Cancelled: 'tNO', DocumentStatus: 'bost_Close' }, today)).toBe('Closed');
    expect(purchaseOrderStatus({ Cancelled: 'tNO', DocumentStatus: 'bost_Open', DocDueDate: '2026-12-01' }, today)).toBe('Overdue');
    expect(purchaseOrderStatus({ Cancelled: 'tNO', DocumentStatus: 'bost_Open', DocDueDate: '2026-12-20' }, today)).toBe('Open');
  });
 
  it('reads open, uncancelled GRPOs and flags overdue ones', async () => {
    const past = '2000-01-01', future = '2999-01-01';
    const getPaged = jest.fn().mockResolvedValue({
      items: [{ DocNum: 1, DocDueDate: past }, { DocNum: 2, DocDueDate: future }], pagesRead: 1, truncated: false,
    });
    const { svc } = makeService({}, getPaged);
    const r = await svc.openGrpos(5000);
    expect(getPaged).toHaveBeenCalledWith('PurchaseDeliveryNotes', {
      '$select': 'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,VatSum,DocCurrency,DocumentStatus,Comments',
      '$filter': "DocumentStatus eq 'bost_Open' and Cancelled eq 'tNO'",
      '$orderby': 'DocDueDate asc',
      '$top': 5000,
    });
    expect(r.items[0].Status).toBe('Overdue');
    expect(r.items[0].DaysOverdue).toBeGreaterThan(0);
    expect(r.items[1].Status).toBe('Not Invoiced');
    expect(r.items[1].DaysOverdue).toBe(0);
  });
 
  it('retries GRPOs with standard fields when SAP rejects the select list', async () => {
    const getPaged = jest.fn()
      .mockRejectedValueOnce(new Error('Property not found'))
      .mockResolvedValueOnce({ items: [], pagesRead: 1, truncated: false });
    const { svc } = makeService({}, getPaged);
    await svc.openGrpos();
    expect(getPaged.mock.calls[1][1]['$select']).toBe('DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,DocCurrency,DocumentStatus');
  });
 
  it('counts days overdue', () => {
    expect(daysOverdue('2026-12-10', '2026-12-15')).toBe(5);
    expect(daysOverdue('2026-12-20', '2026-12-15')).toBe(-5);
    expect(daysOverdue(null, '2026-12-15')).toBeNull();
  });
});
 