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

import { AppProjectKind, Role } from '../../models/AppProjectModel';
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
  getProjectRolesManagedColumns,
  PROJECT_ROLES_COLUMN_MANAGEMENT_ID,
} from '../shared/projectRolesColumns';

/**
 * Parses an Argo CD policy string and returns a formatted React element for tooltip
 * Policy format: p, <subject>, <resource>, <action>, <object>, <effect>
 * Example: "p, proj:myproject:myrole, applications, get, myproject/*, allow"
 */
const formatPolicyDescription = (policy: string, t: (key: string) => string): React.ReactNode => {
  const parts = policy.split(',').map((p) => p.trim());

  // If it doesn't follow the standard format, return as-is
  if (parts.length < 6 || parts[0] !== 'p') {
    return <div>{policy}</div>;
  }

  const [, subject, resource, action, object, effect] = parts;

  return (
    <div style={{ textAlign: 'left', maxWidth: '350px' }}>
      <div style={{ marginBottom: '4px' }}>
        <strong>{t('Policy Role')}:</strong> {subject}
      </div>
      <div style={{ marginBottom: '4px' }}>
        <strong>{t('Policy Resource Type')}:</strong> {resource}
      </div>
      <div style={{ marginBottom: '4px' }}>
        <strong>{t('Policy Permission')}:</strong> {action}
      </div>
      <div style={{ marginBottom: '4px' }}>
        <strong>{t('Policy Object')}:</strong> {object}
      </div>
      <div>
        <strong>{t('Policy Effect')}:</strong>{' '}
        {effect === 'allow' ? (
          <>
            <i
              className="fas fa-check-circle"
              style={{ color: 'var(--pf-t--global--icon--color--status--success--default)' }}
            />{' '}
            {t('Allow')}
          </>
        ) : (
          <>
            <i
              className="fas fa-times-circle"
              style={{ color: 'var(--pf-t--global--icon--color--status--danger--default)' }}
            />{' '}
            {t('Deny')}
          </>
        )}
      </div>
    </div>
  );
};

type ProjectRolesTabProps = RouteComponentProps<{ ns: string; name: string }> & {
  obj?: AppProjectKind;
};

const ProjectRolesTab: React.FC<ProjectRolesTabProps> = ({ obj }) => {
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

  const roles = React.useMemo(() => obj?.spec?.roles || [], [obj?.spec?.roles]);

  const managedColumns = React.useMemo(() => getProjectRolesManagedColumns(t), [t]);
  const columnSortConfig = React.useMemo(
    () => managedColumns.map((column) => ({ key: column.id })),
    [managedColumns],
  );

  const { searchParams, sortBy, direction, getSortParams } =
    useGitOpsDataViewSort(columnSortConfig);
  const columnsDV = useColumnsDV(managedColumns, getSortParams, columnSortConfig, t);
  const sortedRoles = React.useMemo(() => {
    return sortRolesData(roles, sortBy, direction);
  }, [roles, sortBy, direction]);

  const {
    pagination,
    pagedItems: pagedRoles,
    itemCount,
  } = useGitOpsListPagePagination({
    items: sortedRoles,
    namespace: obj?.metadata?.namespace,
    searchParams,
  });

  const rows = useRolesRowsDV(pagedRoles, t, managedColumns);
  const {
    columns,
    rows: visibleRows,
    columnManagement,
    tableID,
  } = useGitOpsManagedDataView({
    columnManagementID: PROJECT_ROLES_COLUMN_MANAGEMENT_ID,
    managedColumns,
    resourceType: t('Role'),
    columns: columnsDV,
    rows,
  });

  if (!obj) return null;

  const empty = (
    <Tbody>
      <Tr key="loading" ouiaId="table-tr-loading">
        <Td colSpan={columns.length}>
          <EmptyState headingLevel="h4" icon={CubesIcon} titleText={t('No roles configured')}>
            <EmptyStateBody>
              {t('This AppProject does not have any roles configured.')}
            </EmptyStateBody>
          </EmptyState>
        </Td>
      </Tr>
    </Tbody>
  );

  const projectName = obj?.metadata?.name;
  const argoCDUrl = argoServer.host
    ? `${argoServer.protocol}://${argoServer.host}/settings/projects/${projectName}?tab=roles`
    : '';

  return (
    <PageSection>
      <Title headingLevel="h2" className="co-section-heading">
        {t('Roles')}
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
        isEmpty={roles.length === 0}
        emptyState={empty}
        itemCount={itemCount}
        pagination={pagination}
        showTopPagination={false}
      />
    </PageSection>
  );
};

const sortRolesData = (
  data: Role[],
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
      case 'description':
        aValue = a.description || '';
        bValue = b.description || '';
        break;
      case 'groups':
        const aGroupsCount = a.groups?.length || 0;
        const bGroupsCount = b.groups?.length || 0;
        if (aGroupsCount !== bGroupsCount) {
          aValue = aGroupsCount;
          bValue = bGroupsCount;
        } else {
          aValue = a.groups?.slice().sort().join(', ') || '';
          bValue = b.groups?.slice().sort().join(', ') || '';
        }
        break;
      case 'policies':
        const aPoliciesCount = a.policies?.length || 0;
        const bPoliciesCount = b.policies?.length || 0;
        if (aPoliciesCount !== bPoliciesCount) {
          aValue = aPoliciesCount;
          bValue = bPoliciesCount;
        } else {
          aValue = a.policies?.slice().sort().join(', ') || '';
          bValue = b.policies?.slice().sort().join(', ') || '';
        }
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
      name: t('Name'),
      description: t('Description'),
      groups: t('Groups'),
      policies: t('Policies'),
    },
    getSortParams,
    columnSortConfig,
  );

const useRolesRowsDV = (
  roles: Role[],
  t: (key: string) => string,
  managedColumns: GitOpsManagedColumn[],
): DataViewTr[] => {
  const rows: DataViewTr[] = [];

  roles.forEach((role, index) => {
    const cellsById = {
      name: {
        cell: role.name || '-',
        id: `name-${index}`,
        dataLabel: t('Name'),
      },
      description: {
        cell: role.description || '-',
        id: `description-${index}`,
        dataLabel: t('Description'),
      },
      groups: {
        cell:
          role.groups && role.groups.length > 0 ? (
            <div>
              {role.groups.map((group, idx) => (
                <Badge key={idx} isRead color="blue" className="pf-v6-u-mr-sm pf-v6-u-mb-sm">
                  {group}
                </Badge>
              ))}
            </div>
          ) : (
            '-'
          ),
        id: `groups-${index}`,
        dataLabel: t('Groups'),
      },
      policies: {
        cell:
          role.policies && role.policies.length > 0 ? (
            <div>
              {role.policies.map((policy, idx) => {
                const formattedDescription = formatPolicyDescription(policy, t);
                return (
                  <Tooltip key={idx} content={formattedDescription}>
                    <Badge isRead color="grey" className="pf-v6-u-mr-sm pf-v6-u-mb-sm">
                      {policy}
                    </Badge>
                  </Tooltip>
                );
              })}
            </div>
          ) : (
            '-'
          ),
        id: `policies-${index}`,
        dataLabel: t('Policies'),
      },
    };

    rows.push(managedColumns.map((column) => cellsById[column.id]));
  });

  return rows;
};

export default ProjectRolesTab;
