import * as React from 'react';
import { RouteComponentProps } from 'react-router';
import classNames from 'classnames';

import { useArgoServer } from '@gitops/hooks/useArgoServer';
import { OperationState } from '@gitops/Statuses/OperationState';
import SyncStatus from '@gitops/Statuses/SyncStatus';
import { getApplicationArgoUrl, getDuration } from '@gitops/utils/gitops';
import { t } from '@gitops/utils/hooks/useGitOpsTranslation';
import { ApplicationKind, ApplicationResourceStatus } from '@gitops-models/ApplicationModel';
import {
  K8sGroupVersionKind,
  ResourceLink,
  Timestamp,
} from '@openshift-console/dynamic-plugin-sdk';
import {
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTermHelpText,
  DescriptionListTermHelpTextButton,
  EmptyState,
  EmptyStateBody,
  Flex,
  FlexItem,
  PageSection,
  PageSectionVariants,
  Popover,
  Title,
} from '@patternfly/react-core';
import { DataViewState } from '@patternfly/react-data-view/dist/esm/DataView';
import { DataViewTr } from '@patternfly/react-data-view/dist/esm/DataViewTable';
import { CubesIcon } from '@patternfly/react-icons';
import { Tbody, Td, ThProps, Tr } from '@patternfly/react-table';

import {
  APPLICATION_SYNC_STATUS_RESOURCES_COLUMN_MANAGEMENT_ID,
  getApplicationSyncStatusResourcesManagedColumns,
} from '../shared/applicationSyncStatusResourcesColumns';
import { DetailsDescriptionGroup } from '../shared/BaseDetailsSummary/BaseDetailsSummary';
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

import { ConditionsPopover } from './Conditions/ConditionsPopover';

type ApplicationSyncStatusTabProps = RouteComponentProps<{
  ns: string;
  name: string;
}> & {
  obj?: ApplicationKind;
};

const ApplicationSyncStatusTab: React.FC<ApplicationSyncStatusTabProps> = ({ obj }) => {
  const argoServer = useArgoServer(obj);
  const argoUrl = getApplicationArgoUrl(argoServer, obj);

  let resources: ApplicationResourceStatus[];
  if (obj?.status?.operationState?.syncResult?.resources) {
    resources = obj.status.operationState.syncResult.resources;
  } else {
    resources = [];
  }

  const managedColumns = React.useMemo(
    () => getApplicationSyncStatusResourcesManagedColumns(t),
    [],
  );
  const columnSortConfig = React.useMemo(
    () =>
      managedColumns.filter((column) => !column.alwaysShown).map((column) => ({ key: column.id })),
    [managedColumns],
  );

  const { searchParams, sortBy, direction, getSortParams } =
    useGitOpsDataViewSort(columnSortConfig);
  const columnsDV = useResourceColumnsDV(managedColumns, getSortParams, columnSortConfig);
  const sortedResources = React.useMemo(() => {
    return sortData(resources, sortBy, direction);
  }, [resources, sortBy, direction]);

  const {
    pagination,
    pagedItems: pagedResources,
    itemCount,
  } = useGitOpsListPagePagination({
    items: sortedResources,
    namespace: obj?.metadata?.namespace,
    searchParams,
  });

  const rows = useResourceRowsDV(pagedResources, obj, argoUrl, managedColumns);
  const {
    columns,
    rows: visibleRows,
    columnManagement,
    tableID,
  } = useGitOpsManagedDataView({
    columnManagementID: APPLICATION_SYNC_STATUS_RESOURCES_COLUMN_MANAGEMENT_ID,
    managedColumns,
    resourceType: t('Resource'),
    columns: columnsDV,
    rows,
  });

  const empty = (
    <Tbody>
      <Tr key="loading" ouiaId="table-tr-loading">
        <Td colSpan={columns.length}>
          <EmptyState headingLevel="h4" icon={CubesIcon} titleText={t('No resources')}>
            <EmptyStateBody>
              {t('There are no resources associated with the application.')}
            </EmptyStateBody>
          </EmptyState>
        </Td>
      </Tr>
    </Tbody>
  );

  return (
    <div>
      <PageSection
        variant={PageSectionVariants.default}
        className={classNames('co-m-pane__body', { 'co-m-pane__body--section-heading': true })}
      >
        <Title headingLevel="h2" className="co-section-heading">
          {t('Sync status')}
        </Title>
        <Flex
          justifyContent={{ default: 'justifyContentSpaceEvenly' }}
          direction={{ default: 'column', lg: 'row' }}
        >
          <Flex flex={{ default: 'flex_2' }}>
            <FlexItem>
              <DescriptionList className="pf-v6-c-description-list">
                <DetailsDescriptionGroup
                  title={t('Operation')}
                  help={t('The operation that was performed.')}
                >
                  <Flex>
                    {obj?.status?.operationState && (
                      <FlexItem>
                        <OperationState app={obj} />
                      </FlexItem>
                    )}
                    {obj?.status?.conditions && (
                      <FlexItem>
                        <ConditionsPopover conditions={obj.status.conditions} />
                      </FlexItem>
                    )}
                    {!obj?.status?.operationState && !obj?.status?.conditions && '-'}
                  </Flex>
                </DetailsDescriptionGroup>
                <DescriptionListGroup className="pf-v6-c-description-list__group">
                  <DescriptionListTermHelpText className="pf-v6-c-description-list__term">
                    <Popover
                      headerContent={<div>{t('Phase')}</div>}
                      bodyContent={<div>{t('The operation phase.')}</div>}
                    >
                      <DescriptionListTermHelpTextButton>
                        {t('Phase')}
                      </DescriptionListTermHelpTextButton>
                    </Popover>
                  </DescriptionListTermHelpText>
                  <DescriptionListDescription>
                    {obj.status?.operationState?.phase ? obj.status?.operationState?.phase : '-'}
                  </DescriptionListDescription>
                </DescriptionListGroup>

                <DescriptionListGroup className="pf-v6-c-description-list__group">
                  <DescriptionListTermHelpText className="pf-v6-c-description-list__term">
                    <Popover
                      headerContent={<div>{t('Message')}</div>}
                      bodyContent={<div>{t('The message from the operation.')}</div>}
                    >
                      <DescriptionListTermHelpTextButton>
                        {t('Message')}
                      </DescriptionListTermHelpTextButton>
                    </Popover>
                  </DescriptionListTermHelpText>
                  <DescriptionListDescription>
                    {obj.status?.operationState?.message
                      ? obj.status?.operationState?.message
                      : '-'}
                  </DescriptionListDescription>
                </DescriptionListGroup>

                <DescriptionListGroup className="pf-v6-c-description-list__group">
                  <DescriptionListTermHelpText className="pf-v6-c-description-list__term">
                    <Popover
                      headerContent={<div>{t('Initiated By')}</div>}
                      bodyContent={<div>{t('Who initiated the operation.')}</div>}
                    >
                      <DescriptionListTermHelpTextButton>
                        {t('Initiated By')}
                      </DescriptionListTermHelpTextButton>
                    </Popover>
                  </DescriptionListTermHelpText>
                  <DescriptionListDescription>
                    {obj.status?.operationState?.operation?.initiatedBy?.automated
                      ? t('automated sync policy')
                      : obj.status?.operationState?.operation?.initiatedBy?.username || '-'}
                  </DescriptionListDescription>
                </DescriptionListGroup>
              </DescriptionList>
            </FlexItem>
          </Flex>
          <Flex flex={{ default: 'flex_2' }} direction={{ default: 'column' }}>
            <FlexItem>
              <DescriptionList className="pf-v6-c-description-list">
                <DescriptionListGroup className="pf-v6-c-description-list__group">
                  <DescriptionListTermHelpText className="pf-v6-c-description-list__term">
                    <Popover
                      headerContent={<div>{t('Started At')}</div>}
                      bodyContent={<div>{t('When the operation was started.')}</div>}
                    >
                      <DescriptionListTermHelpTextButton>
                        {t('Started At')}
                      </DescriptionListTermHelpTextButton>
                    </Popover>
                  </DescriptionListTermHelpText>
                  <DescriptionListDescription>
                    <Timestamp timestamp={obj.status?.operationState?.startedAt} />
                  </DescriptionListDescription>
                </DescriptionListGroup>

                <DescriptionListGroup className="pf-v6-c-description-list__group">
                  <DescriptionListTermHelpText className="pf-v6-c-description-list__term">
                    <Popover
                      headerContent={<div>{t('Duration')}</div>}
                      bodyContent={<div>{t('How long the operation took to complete.')}</div>}
                    >
                      <DescriptionListTermHelpTextButton>
                        {t('Duration')}
                      </DescriptionListTermHelpTextButton>
                    </Popover>
                  </DescriptionListTermHelpText>
                  <DescriptionListDescription>
                    {obj.status?.operationState?.finishedAt ? (
                      <span>
                        {getDuration(
                          obj.status.operationState.startedAt,
                          obj.status.operationState.finishedAt,
                        ) / 1000}{' '}
                        seconds
                      </span>
                    ) : (
                      '-'
                    )}
                  </DescriptionListDescription>
                </DescriptionListGroup>

                <DescriptionListGroup className="pf-v6-c-description-list__group">
                  <DescriptionListTermHelpText className="pf-v6-c-description-list__term">
                    <Popover
                      headerContent={<div>{t('Finished At')}</div>}
                      bodyContent={<div>{t('When the operation was finished.')}</div>}
                    >
                      <DescriptionListTermHelpTextButton>
                        {t('Finished At')}
                      </DescriptionListTermHelpTextButton>
                    </Popover>
                  </DescriptionListTermHelpText>
                  <DescriptionListDescription>
                    <Timestamp timestamp={obj.status?.operationState?.finishedAt} />
                  </DescriptionListDescription>
                </DescriptionListGroup>
              </DescriptionList>
            </FlexItem>
          </Flex>
        </Flex>
      </PageSection>
      <PageSection variant={PageSectionVariants.default}>
        <Title headingLevel="h2" className="co-section-heading">
          {t('Resources Last Synced')}
        </Title>
        <GitOpsListPageToolbar
          columnManagement={columnManagement}
          pagination={
            itemCount > 0 ? (
              <GitOpsListPagination itemCount={itemCount} pagination={pagination} />
            ) : undefined
          }
        />
        <GitOpsDataViewTable
          rows={visibleRows}
          columns={columns}
          tableID={tableID}
          emptyState={empty}
          isEmpty={sortedResources.length === 0}
          activeState={resources.length === 0 ? DataViewState.empty : null}
          itemCount={itemCount}
          pagination={pagination}
          showTopPagination={false}
        />
      </PageSection>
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
      case 'status':
        aValue = a.status || '';
        bValue = b.status || '';
        break;
      case 'hook':
        aValue = a.hookPhase || '';
        bValue = b.hookPhase || '';
        break;
      case 'message':
        aValue = a.message || '';
        bValue = b.message || '';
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
      name: t('plugin__gitops-plugin~Name'),
      namespace: t('Namespace'),
      status: t('Status'),
      hook: t('Hook'),
      message: t('Message'),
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
        dataLabel: 'Name',
      },
      namespace: {
        cell: resource.namespace,
        id: resource.namespace,
        dataLabel: 'Namespace',
      },
      status: {
        id: 'status-' + index,
        cell: <>{resource.status ? <SyncStatus status={resource.status} /> : '-'}</>,
        dataLabel: 'Status',
      },
      hook: {
        id: 'hook-' + index,
        cell: <>{resource.hookPhase}</>,
      },
      message: {
        id: 'message-' + index,
        cell: <>{resource.message}</>,
        dataLabel: 'Message',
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

export default ApplicationSyncStatusTab;
