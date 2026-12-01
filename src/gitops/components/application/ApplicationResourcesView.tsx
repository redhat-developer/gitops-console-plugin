import * as React from 'react';

import HealthStatus from '@gitops/Statuses/HealthStatus';
import SyncStatus from '@gitops/Statuses/SyncStatus';
import { t } from '@gitops/utils/hooks/useGitOpsTranslation';
import { ApplicationKind, ApplicationResourceStatus } from '@gitops-models/ApplicationModel';
import {
  K8sGroupVersionKind,
  ListPageFilter,
  ResourceLink,
  RowFilter,
  RowFilterItem,
  useListPageFilter,
} from '@openshift-console/dynamic-plugin-sdk';
import { EmptyState, EmptyStateBody, Stack, StackItem } from '@patternfly/react-core';
import { DataViewState } from '@patternfly/react-data-view/dist/esm/DataView';
import { DataViewTr } from '@patternfly/react-data-view/dist/esm/DataViewTable';
import { CubesIcon } from '@patternfly/react-icons';
import { Tbody, Td, ThProps, Tr } from '@patternfly/react-table';

import {
  APPLICATION_RESOURCES_COLUMN_MANAGEMENT_ID,
  getApplicationResourcesManagedColumns,
} from '../shared/applicationResourcesColumns';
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
import ResourceActionsCell from '../shared/ResourceActionsCell/ResourceActionsCell';

import { ApplicationGraphView } from './graph/ApplicationGraphView';
import ApplicationResourcesToolbar from './ApplicationResourcesToolbar';
import { ApplicationResourcesViewType } from './ApplicationResourcesViewType';

import '../shared/GitOpsGraphListView.scss';

type ApplicationResourcesViewProps = {
  application: ApplicationKind;
  resources: ApplicationResourceStatus[];
  viewType: ApplicationResourcesViewType;
  onViewChange: (view: ApplicationResourcesViewType) => void;
  argoBaseURL: string;
};

const ApplicationResourcesView: React.FC<ApplicationResourcesViewProps> = ({
  application,
  resources,
  viewType,
  onViewChange,
  argoBaseURL,
}) => {
  const managedColumns = React.useMemo(() => getApplicationResourcesManagedColumns(t), []);
  const columnSortConfig = React.useMemo(
    () =>
      managedColumns.filter((column) => !column.alwaysShown).map((column) => ({ key: column.id })),
    [managedColumns],
  );

  const { searchParams, sortBy, direction, getSortParams } =
    useGitOpsDataViewSort(columnSortConfig);
  const columnsDV = useResourceColumnsDV(managedColumns, getSortParams, columnSortConfig);
  const sortedResources = React.useMemo(
    () => sortData(resources, sortBy, direction),
    [resources, sortBy, direction],
  );

  const filterableResources = React.useMemo(
    () =>
      sortedResources.map((resource) => ({
        ...resource,
        metadata: { name: resource.name },
      })),
    [sortedResources],
  );

  const resourceFilters = React.useMemo(() => filters(filterableResources), [filterableResources]);
  const [data, filteredResources, onFilterChange] = useListPageFilter(
    filterableResources,
    resourceFilters,
  );

  const {
    pagination,
    pagedItems: pagedResources,
    itemCount,
  } = useGitOpsListPagePagination({
    items: filteredResources,
    namespace: application?.metadata?.namespace,
    searchParams,
  });

  const isEmptyResources = filteredResources.length === 0;
  const rows = useResourceRowsDV(pagedResources, application, argoBaseURL, managedColumns);
  const {
    columns,
    rows: visibleRows,
    columnManagement,
    tableID,
  } = useGitOpsManagedDataView({
    columnManagementID: APPLICATION_RESOURCES_COLUMN_MANAGEMENT_ID,
    managedColumns,
    resourceType: t('Resource'),
    columns: columnsDV,
    rows,
  });
  const isListView = viewType === ApplicationResourcesViewType.list;

  const empty = (
    <Tbody>
      <Tr key="loading" ouiaId="table-tr-loading">
        <Td colSpan={columns.length}>
          <EmptyState headingLevel="h4" icon={CubesIcon} titleText={t('No resources')}>
            <EmptyStateBody>
              {resources.length === 0
                ? t('There are no resources associated with the application.')
                : t(
                    'There are no resources based on the applied filters. Adjust the filters to see more resources.',
                  )}
            </EmptyStateBody>
          </EmptyState>
        </Td>
      </Tr>
    </Tbody>
  );

  return (
    <div
      className="gitops-graph-list-view"
      data-test-id={
        viewType === ApplicationResourcesViewType.graph
          ? 'application-resources-graph-view'
          : 'application-resources-list-view'
      }
    >
      <Stack>
        <StackItem isFilled={false} className="gitops-graph-list-view__toolbar-row">
          <GitOpsListPageToolbar
            filters={
              <ListPageFilter
                data={data}
                loaded={true}
                rowFilters={resourceFilters}
                onFilterChange={onFilterChange}
                nameFilterPlaceholder={t('plugin__gitops-plugin~Search by name...')}
                hideLabelFilter
              />
            }
            columnManagement={isListView ? columnManagement : undefined}
            actions={
              <ApplicationResourcesToolbar viewType={viewType} onViewChange={onViewChange} />
            }
            pagination={
              isListView && itemCount > 0 ? (
                <GitOpsListPagination itemCount={itemCount} pagination={pagination} />
              ) : undefined
            }
          />
        </StackItem>
        <StackItem isFilled className="gitops-graph-list-view__content">
          <div
            className={
              isListView ? 'gitops-graph-list-view__list-panel' : 'gitops-graph-list-view__panel'
            }
          >
            {isListView ? (
              <GitOpsDataViewTable
                rows={visibleRows}
                columns={columns}
                tableID={tableID}
                emptyState={empty}
                isEmpty={isEmptyResources}
                activeState={isEmptyResources ? DataViewState.empty : null}
                itemCount={itemCount}
                pagination={pagination}
                showTopPagination={false}
              />
            ) : (
              <div className="gitops-graph-list-view__graph">
                <ApplicationGraphView application={application} resources={filteredResources} />
              </div>
            )}
          </div>
        </StackItem>
      </Stack>
    </div>
  );
};

const sortData = (
  data: ApplicationResourceStatus[],
  sortBy: string | undefined,
  direction: 'asc' | 'desc' | undefined,
) => {
  if (!sortBy || !direction) return data;

  return [...data].sort((a, b) => {
    let aValue: any, bValue: any;

    switch (sortBy) {
      case 'name':
        aValue = a.name || '';
        bValue = b.name || '';
        break;
      case 'namespace':
        aValue = a.namespace || '';
        bValue = b.namespace || '';
        break;
      case 'sync-wave':
        aValue = a.syncWave ?? '';
        bValue = b.syncWave ?? '';
        break;
      case 'sync-status':
        aValue = a.status || '';
        bValue = b.status || '';
        break;
      case 'health-status':
        aValue = a.health?.status || '';
        bValue = b.health?.status || '';
        break;
      default:
        return 0;
    }

    if (direction === 'asc') {
      // eslint-disable-next-line no-nested-ternary
      return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
    } else {
      // eslint-disable-next-line no-nested-ternary
      return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
    }
  });
};

const useResourceColumnsDV = (
  managedColumns: GitOpsManagedColumn[],
  getSortParams: (columnIndex: number) => ThProps['sort'],
  columnSortConfig: { key: string }[],
) =>
  buildManagedDataViewColumns(
    managedColumns,
    {
      name: t('Name'),
      namespace: t('Namespace'),
      'sync-wave': t('Sync Wave'),
      'sync-status': t('Sync Status'),
      'health-status': t('Health Status'),
      actions: '',
    },
    getSortParams,
    columnSortConfig,
  );

const useResourceRowsDV = (
  resources: ApplicationResourceStatus[],
  obj: ApplicationKind,
  argoBaseURL: string,
  managedColumns: GitOpsManagedColumn[],
): DataViewTr[] => {
  const rows: DataViewTr[] = [];

  resources.forEach((resource, index) => {
    const gvk: K8sGroupVersionKind = {
      version: resource.version,
      group: resource.group,
      kind: resource.kind,
    };

    const cellsById = {
      name: {
        cell: (
          <div>
            <ResourceLink
              groupVersionKind={gvk}
              name={resource.name}
              namespace={resource.namespace}
            />
          </div>
        ),
        id: resource.name + '-' + index,
        dataLabel: t('Name'),
      },
      namespace: {
        cell: resource.namespace ? resource.namespace : '-',
        id: resource.namespace,
        dataLabel: t('Namespace'),
      },
      'sync-wave': {
        id: 'sync-wave-' + index,
        cell: <>{resource.syncWave ?? '-'}</>,
        dataLabel: t('Sync Wave'),
      },
      'sync-status': {
        id: 'sync-status-' + index,
        cell: <>{resource.status ? <SyncStatus status={resource.status} /> : '-'}</>,
      },
      'health-status': {
        id: 'health-status-' + index,
        cell: (
          <>
            {resource.health?.status && (
              <HealthStatus status={resource.health.status} message={resource.health.message} />
            )}
            {!resource.health?.status && '-'}
          </>
        ),
      },
      actions: {
        id: 'actions-' + index,
        cell: (
          <ResourceActionsCell
            resource={resource}
            app={obj}
            argoBaseURL={argoBaseURL}
            index={index}
          />
        ),
      },
    };

    rows.push(managedColumns.map((column) => cellsById[column.id]));
  });
  return rows;
};

const filters = (resources: ApplicationResourceStatus[]): RowFilter[] => {
  return [
    {
      filterGroupName: t('Sync Status'),
      type: 'resource-sync',
      reducer: (resource) => (resource.status ? resource.status : t('No Sync Status')),
      filter: (input, resource) => {
        if (input.selected?.length) {
          if (resource?.status) {
            return input.selected.includes(resource.status);
          } else {
            return input.selected.includes(t('No Sync Status'));
          }
        }
        return true;
      },
      items: resources
        .map((resource) => {
          return {
            id: resource.status ? resource.status : t('No Sync Status'),
            title: resource.status ? resource.status : t('No Sync Status'),
          };
        })
        .reduce<RowFilterItem[]>(function (result: RowFilterItem[], resource: RowFilterItem) {
          if (!result.some((item) => item.id === resource.id)) {
            result.push(resource);
          }
          return result;
        }, []),
    },
    {
      filterGroupName: t('Health Status'),
      type: 'resource-health',
      reducer: (resource) => (resource.health ? resource.health.status : t('None')),
      filter: (input, resource) => {
        if (input.selected?.length) {
          if (resource?.health?.status) {
            return input.selected.includes(resource.health.status);
          } else if (input.selected.includes(t('None'))) {
            return true;
          }
          return false;
        }
        return true;
      },
      items: resources
        .map((resource) => {
          return {
            id: resource.health && resource.health.status ? resource.health.status : t('None'),
            title: resource.health && resource.health.status ? resource.health.status : t('None'),
          };
        })
        .reduce<RowFilterItem[]>(function (result: RowFilterItem[], resource: RowFilterItem) {
          if (!result.some((item) => item.id === resource.id)) {
            result.push(resource);
          }
          return result;
        }, []),
    },
    {
      filterGroupName: t('Kind'),
      type: 'resource-kind',
      reducer: (resource) => resource.kind,
      filter: (input, resource) => {
        if (input.selected?.length) {
          return input.selected.includes(resource.kind);
        } else {
          return true;
        }
      },
      items: resources
        .map((resource) => {
          return { id: resource.kind, title: resource.kind };
        })
        .reduce<RowFilterItem[]>(function (result: RowFilterItem[], resource: RowFilterItem) {
          if (!result.some((item) => item.id === resource.id)) {
            result.push(resource);
          }
          return result;
        }, []),
    },
  ];
};

export default ApplicationResourcesView;
