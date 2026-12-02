import * as React from 'react';
import { RouteComponentProps } from 'react-router';

import { useK8sModel } from '@openshift-console/dynamic-plugin-sdk';
import {
  Badge,
  EmptyState,
  EmptyStateBody,
  PageSection,
  Title,
  Tooltip,
} from '@patternfly/react-core';
import { DataViewTr } from '@patternfly/react-data-view/dist/esm/DataViewTable';
import { CubesIcon } from '@patternfly/react-icons';
import { ThProps } from '@patternfly/react-table';
import { Tbody, Td, Tr } from '@patternfly/react-table';

import { AppProjectKind, SyncWindow } from '../../models/AppProjectModel';
import { ArgoServer, getArgoServerForProject } from '../../utils/gitops';
import { useGitOpsTranslation } from '../../utils/hooks/useGitOpsTranslation';
import { ArgoCDLink } from '../shared/ArgoCDLink/ArgoCDLink';
import {
  type GitOpsManagedColumn,
  buildManagedDataViewColumns,
  useGitOpsManagedDataView,
} from '../shared/ColumnManagement';
import {
  GitOpsDataViewTable,
  GitOpsListPagination,
  useGitOpsDataViewSort,
  useGitOpsListPagePagination,
} from '../shared/DataView';
import { GitOpsListPageToolbar } from '../shared/GitOpsListPageToolbar';
import {
  getProjectSyncWindowsManagedColumns,
  PROJECT_SYNC_WINDOWS_COLUMN_MANAGEMENT_ID,
} from '../shared/projectSyncWindowsColumns';

import {
  compareSyncWindowDurations,
  isValidSyncWindowDuration,
  MAX_SYNC_WINDOW_DURATION_LENGTH,
} from './parseDurationToMinutes';

type ProjectSyncWindowsTabProps = RouteComponentProps<{ ns: string; name: string }> & {
  obj?: AppProjectKind;
};

const ProjectSyncWindowsTab: React.FC<ProjectSyncWindowsTabProps> = ({ obj }) => {
  const { t } = useGitOpsTranslation();
  const [model] = useK8sModel({ group: 'route.openshift.io', version: 'v1', kind: 'Route' });
  const [argoServer, setArgoServer] = React.useState<ArgoServer>({ host: '', protocol: '' });

  React.useEffect(() => {
    if (!obj || !model) return;
    (async () => {
      try {
        const server = await getArgoServerForProject(model, obj);
        setArgoServer(server);
      } catch (err) {
        console.warn('Error while fetching Argo CD Server url:', err);
      }
    })();
  }, [model, obj]);

  const syncWindows = React.useMemo(() => obj?.spec?.syncWindows || [], [obj?.spec?.syncWindows]);

  const managedColumns = React.useMemo(() => getProjectSyncWindowsManagedColumns(t), [t]);
  const columnSortConfig = React.useMemo(
    () => managedColumns.map((column) => ({ key: column.id })),
    [managedColumns],
  );

  const { searchParams, sortBy, direction, getSortParams } =
    useGitOpsDataViewSort(columnSortConfig);
  const columnsDV = useColumnsDV(managedColumns, getSortParams, columnSortConfig, t);
  const sortedSyncWindows = React.useMemo(() => {
    return sortSyncWindowsData(syncWindows, sortBy, direction);
  }, [syncWindows, sortBy, direction]);

  const {
    pagination,
    pagedItems: pagedSyncWindows,
    itemCount,
  } = useGitOpsListPagePagination({
    items: sortedSyncWindows,
    namespace: obj?.metadata?.namespace,
    searchParams,
  });

  const rows = useSyncWindowsRowsDV(pagedSyncWindows, t, managedColumns);
  const {
    columns,
    rows: visibleRows,
    columnManagement,
    tableID,
  } = useGitOpsManagedDataView({
    columnManagementID: PROJECT_SYNC_WINDOWS_COLUMN_MANAGEMENT_ID,
    managedColumns,
    resourceType: t('Sync window'),
    columns: columnsDV,
    rows,
  });

  if (!obj) return null;

  const empty = (
    <Tbody>
      <Tr key="loading" ouiaId="table-tr-loading">
        <Td colSpan={columns.length}>
          <EmptyState
            headingLevel="h4"
            icon={CubesIcon}
            titleText={t('No sync windows configured')}
          >
            <EmptyStateBody>
              {t('This AppProject does not have any sync windows configured.')}
            </EmptyStateBody>
          </EmptyState>
        </Td>
      </Tr>
    </Tbody>
  );

  const projectName = obj?.metadata?.name;
  const argoCDUrl = argoServer.host
    ? `${argoServer.protocol}://${argoServer.host}/settings/projects/${projectName}?tab=windows`
    : '';

  return (
    <PageSection>
      <Title headingLevel="h2" className="co-section-heading">
        {t('Sync Windows')}
      </Title>
      <GitOpsListPageToolbar
        filters={argoCDUrl ? <ArgoCDLink href={argoCDUrl} /> : undefined}
        columnManagement={columnManagement}
        pagination={
          itemCount > 0 ? (
            <GitOpsListPagination itemCount={itemCount} pagination={pagination} />
          ) : undefined
        }
      />
      <GitOpsDataViewTable
        columns={columns}
        rows={visibleRows}
        tableID={tableID}
        isEmpty={syncWindows.length === 0}
        emptyState={empty}
        itemCount={itemCount}
        pagination={pagination}
        showTopPagination={false}
      />
    </PageSection>
  );
};

const normalizeScheduleForSort = (schedule: string): number => {
  if (!schedule) return 0;

  const parts = schedule.trim().split(/\s+/);

  if (parts.length >= 2) {
    const minute = parseInt(parts[0], 10) || 0;
    const hour = parseInt(parts[1], 10) || 0;
    return hour * 60 + minute;
  }

  return 0;
};

const sortSyncWindowsData = (
  data: SyncWindow[],
  sortBy: string | undefined,
  direction: 'asc' | 'desc' | undefined,
) => {
  if (!sortBy || !direction) return data;

  return [...data].sort((a, b) => {
    let aValue: any, bValue: any;

    switch (sortBy) {
      case 'kind':
        aValue = a.kind || '';
        bValue = b.kind || '';
        break;
      case 'schedule':
        aValue = normalizeScheduleForSort(a.schedule || '');
        bValue = normalizeScheduleForSort(b.schedule || '');
        if (aValue === 0 && bValue === 0) {
          aValue = a.schedule || '';
          bValue = b.schedule || '';
        }
        break;
      case 'duration': {
        const cmp = compareSyncWindowDurations(a.duration || '', b.duration || '');
        return direction === 'asc' ? cmp : -cmp;
      }
      case 'applications':
        const aAppsCount = a.applications?.length || 0;
        const bAppsCount = b.applications?.length || 0;
        if (aAppsCount !== bAppsCount) {
          aValue = aAppsCount;
          bValue = bAppsCount;
        } else {
          aValue = a.applications?.[0] || '';
          bValue = b.applications?.[0] || '';
        }
        break;
      case 'clusters':
        const aClustersCount = a.clusters?.length || 0;
        const bClustersCount = b.clusters?.length || 0;
        if (aClustersCount !== bClustersCount) {
          aValue = aClustersCount;
          bValue = bClustersCount;
        } else {
          aValue = a.clusters?.[0] || '';
          bValue = b.clusters?.[0] || '';
        }
        break;
      case 'namespaces':
        const aNamespacesCount = a.namespaces?.length || 0;
        const bNamespacesCount = b.namespaces?.length || 0;
        if (aNamespacesCount !== bNamespacesCount) {
          aValue = aNamespacesCount;
          bValue = bNamespacesCount;
        } else {
          aValue = a.namespaces?.[0] || '';
          bValue = b.namespaces?.[0] || '';
        }
        break;
      case 'manualSync':
        if (a.manualSync !== undefined) {
          aValue = a.manualSync ? 1 : 0;
        } else {
          aValue = -1;
        }
        if (b.manualSync !== undefined) {
          bValue = b.manualSync ? 1 : 0;
        } else {
          bValue = -1;
        }
        break;
      case 'timeZone':
        aValue = a.timeZone || '';
        bValue = b.timeZone || '';
        break;
      default:
        return 0;
    }

    if (direction === 'asc') {
      if (aValue < bValue) return -1;
      if (aValue > bValue) return 1;
      return 0;
    } else {
      if (aValue > bValue) return -1;
      if (aValue < bValue) return 1;
      return 0;
    }
  });
};

const useColumnsDV = (
  managedColumns: GitOpsManagedColumn[],
  getSortParams: (columnIndex: number) => ThProps['sort'],
  columnSortConfig: { key: string }[],
  t: (key: string) => string,
) =>
  buildManagedDataViewColumns(
    managedColumns,
    {
      kind: t('Kind'),
      schedule: t('Schedule'),
      duration: t('Duration'),
      applications: t('Applications'),
      clusters: t('Clusters'),
      namespaces: t('Namespaces'),
      manualSync: t('Manual Sync'),
      timeZone: t('Time Zone'),
    },
    getSortParams,
    columnSortConfig,
  );

const renderSyncWindowDurationCell = (
  duration: string | undefined,
  t: (key: string) => string,
): React.ReactNode => {
  if (!duration) {
    return '-';
  }
  if (isValidSyncWindowDuration(duration)) {
    return duration;
  }
  // Keep the original value available (truncated) without putting a huge string in the cell.
  const truncated =
    duration.length > MAX_SYNC_WINDOW_DURATION_LENGTH
      ? `${duration.slice(0, MAX_SYNC_WINDOW_DURATION_LENGTH)}…`
      : duration;
  return (
    <Tooltip content={truncated}>
      <span tabIndex={0}>{t('Invalid duration')}</span>
    </Tooltip>
  );
};

const useSyncWindowsRowsDV = (
  syncWindows: SyncWindow[],
  t: (key: string) => string,
  managedColumns: GitOpsManagedColumn[],
): DataViewTr[] => {
  const rows: DataViewTr[] = [];

  syncWindows.forEach((window, index) => {
    const cellsById = {
      kind: {
        cell: (
          <Badge isRead color="blue">
            {window.kind || '-'}
          </Badge>
        ),
        id: `kind-${index}`,
        dataLabel: t('Kind'),
      },
      schedule: {
        cell: window.schedule || '-',
        id: `schedule-${index}`,
        dataLabel: t('Schedule'),
      },
      duration: {
        cell: renderSyncWindowDurationCell(window.duration, t),
        id: `duration-${index}`,
        dataLabel: t('Duration'),
      },
      applications: {
        cell:
          window.applications && window.applications.length > 0 ? (
            <div>
              {window.applications.map((app, idx) => (
                <Badge key={idx} isRead color="grey" className="pf-v6-u-mr-sm pf-v6-u-mb-sm">
                  {app}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="pf-v6-u-text-color-subtle">{t('All')}</span>
          ),
        id: `applications-${index}`,
        dataLabel: t('Applications'),
      },
      clusters: {
        cell:
          window.clusters && window.clusters.length > 0 ? (
            <div>
              {window.clusters.map((cluster, idx) => (
                <Badge key={idx} isRead color="grey" className="pf-v6-u-mr-sm pf-v6-u-mb-sm">
                  {cluster}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="pf-v6-u-text-color-subtle">{t('All')}</span>
          ),
        id: `clusters-${index}`,
        dataLabel: t('Clusters'),
      },
      namespaces: {
        cell:
          window.namespaces && window.namespaces.length > 0 ? (
            <div>
              {window.namespaces.map((ns, idx) => (
                <Badge key={idx} isRead color="grey" className="pf-v6-u-mr-sm pf-v6-u-mb-sm">
                  {ns}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="pf-v6-u-text-color-subtle">{t('All')}</span>
          ),
        id: `namespaces-${index}`,
        dataLabel: t('Namespaces'),
      },
      manualSync: {
        cell:
          window.manualSync !== undefined ? (
            <Badge isRead color={window.manualSync ? 'green' : 'red'}>
              {window.manualSync ? t('Allowed') : t('Denied')}
            </Badge>
          ) : (
            '-'
          ),
        id: `manualSync-${index}`,
        dataLabel: t('Manual Sync'),
      },
      timeZone: {
        cell: window.timeZone || '-',
        id: `timeZone-${index}`,
        dataLabel: t('Time Zone'),
      },
    };

    rows.push(managedColumns.map((column) => cellsById[column.id]));
  });

  return rows;
};

export default ProjectSyncWindowsTab;
