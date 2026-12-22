import { ProductionService, openFlag, productionStatus } from '../src/production/production.service';

function makeService(getPaged: jest.Mock, version: 1 | 2 = 2, env: Record<string, string> = {}) {
  const config: any = { get: (k: string) => env[k] };
  return new ProductionService({ getPaged, serviceLayerVersion: version } as any, config);
}
const page = (items: any[]) => ({ items, pagesRead: 1, truncated: false });

describe('ProductionService', () => {
  it('reads ProductionOrders by PostingDate, newest first, and values them from item cost', async () => {
    const getPaged = jest.fn()
      .mockResolvedValueOnce(page([
        { DocumentNumber: 2, ItemNo: 'FG1', ProductionOrderStatus: 'boposReleased', PlannedQuantity: 10, CompletedQuantity: 4 },
        { DocumentNumber: 1, ItemNo: "O'K", ProductionOrderStatus: 'boposPlanned', PlannedQuantity: 5, CompletedQuantity: 0 },
      ]))
      .mockResolvedValueOnce(page([{ ItemCode: 'FG1', ItemName: 'Jacket', AvgStdPrice: 100 }, { ItemCode: "O'K", AvgStdPrice: 2 }]));
    const svc = makeService(getPaged);
    const r = await svc.orders('2026-01-01', '2026-12-21');
    expect(getPaged.mock.calls[0][0]).toBe('ProductionOrders');
    expect(getPaged.mock.calls[0][1]['$filter']).toBe('PostingDate ge 2026-01-01 and PostingDate le 2026-12-21');
    expect(getPaged.mock.calls[0][1]['$orderby']).toBe('PostingDate desc,DocumentNumber desc');
    expect(getPaged.mock.calls[1][0]).toBe('Items');
    expect(getPaged.mock.calls[1][1]['$filter']).toBe("ItemCode eq 'FG1' or ItemCode eq 'O''K'");
    expect(r.items[0]).toMatchObject({ Status: 'In Process', Value: 1000, CompletedValue: 400, OpenQuantity: 6, ProductDescription: 'Jacket' });
    expect(r.items[1]).toMatchObject({ Status: 'Planned', Value: 10 });
  });

  it('quotes dates on Service Layer v1 and caches item costs', async () => {
    const getPaged = jest.fn()
      .mockResolvedValueOnce(page([{ ItemNo: 'A', PlannedQuantity: 1 }]))
      .mockResolvedValueOnce(page([{ ItemCode: 'A', AvgStdPrice: 3 }]))
      .mockResolvedValueOnce(page([{ ItemNo: 'A', PlannedQuantity: 2 }]));
    const svc = makeService(getPaged, 1);
    await svc.orders('2026-01-01', '2026-02-01');
    expect(getPaged.mock.calls[0][1]['$filter']).toBe("PostingDate ge '2026-01-01' and PostingDate le '2026-02-01'");
    const r = await svc.orders('2026-01-01', '2026-02-01');
    expect(getPaged).toHaveBeenCalledTimes(3);
    expect(r.items[0].Value).toBe(6);
  });

  it('still returns orders when item costs cannot be read', async () => {
    const getPaged = jest.fn()
      .mockResolvedValueOnce(page([{ ItemNo: 'A', PlannedQuantity: 1, ProductionOrderStatus: 'boposClosed' }]))
      .mockRejectedValueOnce(new Error('no'));
    const r = await makeService(getPaged).orders('2026-01-01', '2026-02-01');
    expect(r.items[0]).toMatchObject({ Status: 'Closed', Value: 0 });
  });

  it('retries with standard fields when the select list is rejected', async () => {
    const getPaged = jest.fn()
      .mockRejectedValueOnce(new Error('Property not found'))
      .mockResolvedValueOnce(page([]));
    await makeService(getPaged).orders('2026-01-01', '2026-02-01');
    expect(getPaged.mock.calls[1][1]['$select']).toContain('ProductionOrderStatus');
  });

  it('rejects reversed date ranges', async () => {
    await expect(makeService(jest.fn()).orders('2026-12-01', '2026-01-01')).rejects.toThrow();
  });

  it('reads open orders (planned or released) and flags them', async () => {
    const getPaged = jest.fn()
      .mockResolvedValueOnce(page([
        { ItemNo: 'A', ProductionOrderStatus: 'boposReleased', PlannedQuantity: 5, CompletedQuantity: 5, DueDate: '2999-01-01' },
        { ItemNo: 'A', ProductionOrderStatus: 'boposReleased', PlannedQuantity: 5, CompletedQuantity: 1, DueDate: '2000-01-01' },
      ]))
      .mockResolvedValueOnce(page([]));
    const r = await makeService(getPaged).openOrders();
    expect(getPaged.mock.calls[0][1]['$filter']).toBe("ProductionOrderStatus eq 'boposPlanned' or ProductionOrderStatus eq 'boposReleased'");
    expect(r.items[0].OpenFlag).toBe('Completed - Not Closed');
    expect(r.items[1].OpenFlag).toBe('Overdue');
    expect(r.items[1].DaysOverdue).toBeGreaterThan(0);
  });

  it('falls back to filtering in the backend when SAP rejects the status filter', async () => {
    const getPaged = jest.fn()
      .mockRejectedValueOnce(new Error('bad enum'))
      .mockRejectedValueOnce(new Error('bad enum'))
      .mockResolvedValueOnce(page([{ ProductionOrderStatus: 'boposClosed' }, { ProductionOrderStatus: 'boposPlanned' }]));
    const r = await makeService(getPaged).openOrders();
    expect(r.items).toHaveLength(1);
    expect(r.items[0].OpenFlag).toBe('Planned');
  });

  it('works out status and open flag', () => {
    expect(productionStatus({ ProductionOrderStatus: 'boposCancelled' })).toBe('Cancelled');
    expect(productionStatus({ ProductionOrderStatus: 'boposReleased', CompletedQuantity: 0 })).toBe('Released');
    expect(productionStatus({ ProductionOrderStatus: 'boposReleased', RejectedQuantity: 1 })).toBe('In Process');
    expect(openFlag({ ProductionOrderStatus: 'boposReleased', PlannedQuantity: 3, CompletedQuantity: 1, DueDate: '2026-12-30' }, '2026-12-21')).toBe('In Process');
  });

  it('stops at once with a clear message when the SAP user may not read ProductionOrders', async () => {
    const denied = new Error('SAP error: The current user is not permitted to query the object: ProductionOrders (SAP code -3000) [HTTP 403]');
    const getPaged = jest.fn().mockRejectedValue(denied);
    const svc = makeService(getPaged, 2, { SAP_USERNAME: 'manager' });
    await expect(svc.orders('2026-01-01', '2026-12-21')).rejects.toThrow(/SAP user 'manager' is not permitted to read Production Orders/);
    expect(getPaged).toHaveBeenCalledTimes(1);
    getPaged.mockClear();
    await expect(svc.openOrders()).rejects.toThrow(/General Authorizations/);
    expect(getPaged).toHaveBeenCalledTimes(1);
  });
});
