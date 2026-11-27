import { ArgoCDKind } from '../../models/ArgoCDModel';

import {
  ARGOCD_STATUS_FILTER_PARAM,
  ARGOCD_STATUS_FILTER_TYPE,
  ArgoCDStatus,
  filterArgoCDsByStatus,
  getArgoCDRowFilters,
  getArgoCDStatus,
  matchesArgoCDStatusFilter,
  toArgoCDStatus,
} from './argoCDListFilters';

const t = (key: string) => key;

const argocd = (name: string, controllers?: Record<string, string>) =>
  ({
    metadata: { name },
    status: controllers
      ? {
          applicationController: controllers.applicationController,
          applicationSetController: controllers.applicationSetController,
          sso: controllers.sso,
          repo: controllers.repo,
          server: controllers.server,
          redis: controllers.redis,
          notificationsController: controllers.notificationsController,
          commitServer: controllers.commitServer,
        }
      : undefined,
  } as unknown as ArgoCDKind);

describe('ARGOCD_STATUS_FILTER_TYPE / ARGOCD_STATUS_FILTER_PARAM', () => {
  it('uses stable filter identifiers', () => {
    expect(ARGOCD_STATUS_FILTER_TYPE).toBe('argocd-status');
    expect(ARGOCD_STATUS_FILTER_PARAM).toBe('rowFilter-argocd-status');
  });
});

describe('toArgoCDStatus', () => {
  it('maps controller statuses to ArgoCD statuses', () => {
    expect(toArgoCDStatus('Running')).toBe(ArgoCDStatus.HEALTHY);
    expect(toArgoCDStatus('Failed')).toBe(ArgoCDStatus.DEGRADED);
    expect(toArgoCDStatus('Pending')).toBe(ArgoCDStatus.PROGRESSING);
    expect(toArgoCDStatus('Unknown')).toBe(ArgoCDStatus.UNKNOWN);
  });

  it('treats unrecognized or missing values as Unknown', () => {
    expect(toArgoCDStatus('SomethingElse')).toBe(ArgoCDStatus.UNKNOWN);
    expect(toArgoCDStatus(undefined)).toBe(ArgoCDStatus.UNKNOWN);
  });
});

describe('getArgoCDStatus', () => {
  it('returns Unknown when status or all controllers are missing', () => {
    expect(getArgoCDStatus(undefined)).toBe(ArgoCDStatus.UNKNOWN);
    expect(getArgoCDStatus(argocd('none'))).toBe(ArgoCDStatus.UNKNOWN);
  });

  it('is Healthy only when every reported controller is Running', () => {
    expect(
      getArgoCDStatus(argocd('ok', { applicationController: 'Running', server: 'Running' })),
    ).toBe(ArgoCDStatus.HEALTHY);
  });

  it('is Degraded when any controller has Failed, even if others are Running', () => {
    expect(
      getArgoCDStatus(argocd('bad', { applicationController: 'Failed', server: 'Running' })),
    ).toBe(ArgoCDStatus.DEGRADED);
  });

  it('is Unknown when any controller is Unknown and none have Failed', () => {
    expect(
      getArgoCDStatus(argocd('unk', { applicationController: 'Unknown', server: 'Running' })),
    ).toBe(ArgoCDStatus.UNKNOWN);
  });

  it('is Progressing when any controller is Pending and none Failed or Unknown', () => {
    expect(
      getArgoCDStatus(argocd('wait', { applicationController: 'Pending', server: 'Running' })),
    ).toBe(ArgoCDStatus.PROGRESSING);
  });

  it('prioritizes Failed over Unknown and Pending', () => {
    expect(
      getArgoCDStatus(
        argocd('mixed', {
          applicationController: 'Failed',
          server: 'Unknown',
          redis: 'Pending',
        }),
      ),
    ).toBe(ArgoCDStatus.DEGRADED);
  });
});

describe('matchesArgoCDStatusFilter', () => {
  it('passes everything when nothing is selected', () => {
    expect(matchesArgoCDStatusFilter(undefined, argocd('none'))).toBe(true);
    expect(matchesArgoCDStatusFilter([], argocd('none'))).toBe(true);
  });

  it('only keeps ArgoCDs matching one of the selected statuses', () => {
    const healthy = argocd('ok', { applicationController: 'Running', server: 'Running' });
    const degraded = argocd('bad', { applicationController: 'Failed', server: 'Running' });

    expect(matchesArgoCDStatusFilter([ArgoCDStatus.HEALTHY], healthy)).toBe(true);
    expect(matchesArgoCDStatusFilter([ArgoCDStatus.HEALTHY], degraded)).toBe(false);
  });
});

describe('filterArgoCDsByStatus', () => {
  const healthy = argocd('healthy-one', { applicationController: 'Running', server: 'Running' });
  const degraded = argocd('degraded-one', { applicationController: 'Failed', server: 'Running' });
  const progressing = argocd('progressing-one', {
    applicationController: 'Pending',
    server: 'Running',
  });

  it('returns all items when no statuses are selected', () => {
    expect(filterArgoCDsByStatus([healthy, degraded], [])).toEqual([healthy, degraded]);
  });

  it('returns an empty array when the input list is undefined', () => {
    expect(filterArgoCDsByStatus(undefined, [ArgoCDStatus.HEALTHY])).toEqual([]);
  });

  it('filters to the selected statuses', () => {
    const result = filterArgoCDsByStatus(
      [healthy, degraded, progressing],
      [ArgoCDStatus.HEALTHY, ArgoCDStatus.DEGRADED],
    );
    expect(result.map((item) => item.metadata.name)).toEqual(['healthy-one', 'degraded-one']);
  });
});

describe('getArgoCDRowFilters', () => {
  it('builds a single Status filter group covering all statuses', () => {
    const [statusFilter] = getArgoCDRowFilters(t);

    expect(statusFilter.filterGroupName).toBe('Status');
    expect(statusFilter.type).toBe(ARGOCD_STATUS_FILTER_TYPE);
    expect(statusFilter.items.map((item) => item.id)).toEqual([
      ArgoCDStatus.HEALTHY,
      ArgoCDStatus.PROGRESSING,
      ArgoCDStatus.DEGRADED,
      ArgoCDStatus.UNKNOWN,
    ]);
  });

  it('wires the reducer and filter to the shared status helpers', () => {
    const [statusFilter] = getArgoCDRowFilters(t) as any[];
    const healthy = argocd('ok', { applicationController: 'Running', server: 'Running' });

    expect(statusFilter.reducer(healthy)).toBe(ArgoCDStatus.HEALTHY);
    expect(statusFilter.filter({ selected: [ArgoCDStatus.HEALTHY] }, healthy)).toBe(true);
    expect(statusFilter.filter({ selected: [ArgoCDStatus.DEGRADED] }, healthy)).toBe(false);
  });
});
