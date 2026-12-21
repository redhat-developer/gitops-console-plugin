import { RowFilter } from '@openshift-console/dynamic-plugin-sdk';

import { ArgoCDKind } from '../../models/ArgoCDModel';

export const ARGOCD_STATUS_FILTER_TYPE = 'argocd-status';
export const ARGOCD_STATUS_FILTER_PARAM = `rowFilter-${ARGOCD_STATUS_FILTER_TYPE}`;

export enum ArgoCDStatus {
  HEALTHY = 'Healthy',
  DEGRADED = 'Degraded',
  PROGRESSING = 'Progressing',
  UNKNOWN = 'Unknown',
}

const CONTROLLER_STATUS_TO_ARGOCD_STATUS: Record<string, ArgoCDStatus> = {
  Running: ArgoCDStatus.HEALTHY,
  Failed: ArgoCDStatus.DEGRADED,
  Pending: ArgoCDStatus.PROGRESSING,
  Unknown: ArgoCDStatus.UNKNOWN,
};

export const toArgoCDStatus = (controllerStatus: string | undefined): ArgoCDStatus =>
  (controllerStatus && CONTROLLER_STATUS_TO_ARGOCD_STATUS[controllerStatus]) ||
  ArgoCDStatus.UNKNOWN;

const PHASE_TO_ARGOCD_STATUS: Record<string, ArgoCDStatus> = {
  Available: ArgoCDStatus.HEALTHY,
  Failed: ArgoCDStatus.DEGRADED,
  Pending: ArgoCDStatus.PROGRESSING,
  Unknown: ArgoCDStatus.UNKNOWN,
};

// Phase is the operator's own lifecycle summary, so it stays accurate even if new
// managed components are added without this plugin knowing about them.
export const getArgoCDStatus = (ArgoCD: Pick<ArgoCDKind, 'status'> | undefined): ArgoCDStatus => {
  const phase = ArgoCD?.status?.phase;
  return (phase && PHASE_TO_ARGOCD_STATUS[phase]) || ArgoCDStatus.UNKNOWN;
};

export const matchesArgoCDStatusFilter = (
  selected: string[] | undefined,
  ArgoCD: Pick<ArgoCDKind, 'status'> | undefined,
): boolean => {
  if (!selected?.length) {
    return true;
  }
  return selected.includes(getArgoCDStatus(ArgoCD));
};

export const filterArgoCDsByStatus = (
  ArgoCDs: ArgoCDKind[] | undefined,
  statusSelected: string[],
): ArgoCDKind[] =>
  (ArgoCDs ?? []).filter((ArgoCD) => matchesArgoCDStatusFilter(statusSelected, ArgoCD));

export const getArgoCDRowFilters = (t: (key: string) => string): RowFilter[] => [
  {
    filterGroupName: t('Status'),
    type: ARGOCD_STATUS_FILTER_TYPE,
    reducer: (ArgoCD) => getArgoCDStatus(ArgoCD),
    filter: (input, ArgoCD) => matchesArgoCDStatusFilter(input.selected, ArgoCD),
    items: [
      { id: ArgoCDStatus.HEALTHY, title: ArgoCDStatus.HEALTHY },
      { id: ArgoCDStatus.PROGRESSING, title: ArgoCDStatus.PROGRESSING },
      { id: ArgoCDStatus.DEGRADED, title: ArgoCDStatus.DEGRADED },
      { id: ArgoCDStatus.UNKNOWN, title: ArgoCDStatus.UNKNOWN },
    ],
  },
];
