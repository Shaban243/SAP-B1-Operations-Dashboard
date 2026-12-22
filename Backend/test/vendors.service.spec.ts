import { VendorsService, normaliseVendorBalances } from '../src/vendors/vendors.service';

function makeService(env: Record<string, string> = {}, getPaged = jest.fn()) {
  const config: any = { get: (k: string) => env[k] };
  const sap: any = { getPaged, serviceLayerVersion: 2 };
  return { svc: new VendorsService(sap, config), getPaged, sap };
}

describe('VendorsService', () => {
  it('asks SAP for supplier-type business partners only', async () => {
    const { svc, getPaged } = makeService({}, jest.fn().mockResolvedValue({ items: [], pagesRead: 1, truncated: false }));
    await svc.vendors(500);
    expect(getPaged).toHaveBeenCalledWith('BusinessPartners', {
      '$select': 'CardCode,CardName,CurrentAccountBalance', '$filter': "CardType eq 'cSupplier'", '$top': 500,
    });
  });

  it('shows credit (negative) vendor balances as positive amounts owed', async () => {
    const items = [
      { CardCode: 'V1', CardName: 'A', CurrentAccountBalance: -1500000 },
      { CardCode: 'V2', CardName: 'B', CurrentAccountBalance: -200 },
      { CardCode: 'V3', CardName: 'C', CurrentAccountBalance: 50 },
    ];
    const { svc } = makeService({}, jest.fn().mockResolvedValue({ items, pagesRead: 1, truncated: false }));
    const r = await svc.vendors(100);
    expect(r.items.map((i) => i.OpenBalance)).toEqual([1500000, 200, -50]);
    expect(r.balanceField).toBe('CurrentAccountBalance');
  });

  it('falls back to CardCode,CardName when SAP rejects the select list', async () => {
    const getPaged = jest.fn()
      .mockRejectedValueOnce(new Error('Property not found'))
      .mockResolvedValueOnce({ items: [{ CardCode: 'V1', CardName: 'A' }], pagesRead: 1, truncated: false });
    const { svc } = makeService({}, getPaged);
    const r = await svc.vendors(100);
    expect(getPaged.mock.calls[1][1]['$select']).toBe('CardCode,CardName');
    expect(r.items[0].OpenBalance).toBeNull();
    expect(r.balanceField).toBeNull();
  });

  it('uses unquoted v2 date literals for purchase invoices and fixes Canceled', async () => {
    const getPaged = jest.fn().mockResolvedValue({ items: [{ Cancelled: 'tNO' }], pagesRead: 1, truncated: false });
    const { svc } = makeService({ SAP_PURCHASE_INVOICES_SELECT: 'DocEntry,Canceled' }, getPaged);
    const r = await svc.purchaseInvoices('2026-01-01', '2026-12-14', 5000);
    expect(getPaged).toHaveBeenCalledWith('PurchaseInvoices', {
      '$select': 'DocEntry,Cancelled',
      '$filter': 'DocDate ge 2026-01-01 and DocDate le 2026-12-14',
      '$orderby': 'DocDate desc',
      '$top': 5000,
    });
    expect(r.items[0].Canceled).toBe('tNO');
  });

  it('rejects reversed date ranges', async () => {
    const { svc } = makeService();
    await expect(svc.purchaseInvoices('2026-12-01', '2026-01-01')).rejects.toThrow();
  });

  it('balance sign modes', () => {
    expect(normaliseVendorBalances([-5, 3, null], 'asis')).toEqual([-5, 3, null]);
    expect(normaliseVendorBalances([5, -3], 'invert')).toEqual([-5, 3]);
    expect(normaliseVendorBalances([5, 3, -1], 'auto')).toEqual([5, 3, -1]);
  });
});
