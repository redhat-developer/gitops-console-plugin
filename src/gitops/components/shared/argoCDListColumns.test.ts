import { getDefaultActiveColumnIds } from './ColumnManagement';
import { ARGOCD_LIST_COLUMN_MANAGEMENT_ID, getArgoCDManagedColumns } from './argoCDListColumns';

const t = (key: string) => key;

describe('ARGOCD_LIST_COLUMN_MANAGEMENT_ID', () => {
  it('uses a stable user-settings key', () => {
    expect(ARGOCD_LIST_COLUMN_MANAGEMENT_ID).toBe('gitops.argocd');
  });
});

describe('getArgoCDManagedColumns', () => {
  it('locks Name and always shows actions', () => {
    const columns = getArgoCDManagedColumns(true, t);
    const byId = Object.fromEntries(columns.map((column) => [column.id, column]));

    expect(byId.name.isUntoggleable).toBe(true);
    expect(byId.actions.alwaysShown).toBe(true);
  });

  it('has no Additional columns', () => {
    const columns = getArgoCDManagedColumns(true, t);
    expect(columns.filter((column) => column.additional)).toEqual([]);
  });

  it('includes Namespace only for All projects', () => {
    expect(getArgoCDManagedColumns(true, t).map((column) => column.id)).toEqual([
      'name',
      'namespace',
      'status',
      'version',
      'age',
      'actions',
    ]);
    expect(getArgoCDManagedColumns(false, t).map((column) => column.id)).toEqual([
      'name',
      'status',
      'version',
      'age',
      'actions',
    ]);
  });

  it('defaults to all columns active', () => {
    const columns = getArgoCDManagedColumns(true, t);
    expect(getDefaultActiveColumnIds(columns)).toEqual([
      'name',
      'namespace',
      'status',
      'version',
      'age',
      'actions',
    ]);
  });
});
