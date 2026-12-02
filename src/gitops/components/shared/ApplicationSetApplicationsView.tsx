import * as React from 'react';

import { ApplicationKind } from '@gitops/models/ApplicationModel';
import { ApplicationSetKind } from '@gitops/models/ApplicationSetModel';
import { ListPageFilter, RowFilter, useUserSettings } from '@openshift-console/dynamic-plugin-sdk';
import { Stack, StackItem } from '@patternfly/react-core';
import { DataViewState } from '@patternfly/react-data-view/dist/esm/DataView';
import { DataViewTh, DataViewTr } from '@patternfly/react-data-view/dist/esm/DataViewTable';

import { ApplicationSetGraphView } from '../appset/graph/ApplicationSetGraphView';

import {
  type GitOpsDataViewPagination,
  GitOpsDataViewTable,
  GitOpsListPagination,
} from './DataView';
import { GitOpsListPageToolbar } from './GitOpsListPageToolbar';
import GitOpsViewSwitcher from './GitOpsViewSwitcher';
import { APPLICATION_SET_APPLICATIONS_VIEW_SETTING_KEY, GitOpsViewType } from './GitOpsViewType';

import './GitOpsGraphListView.scss';

type ApplicationSetApplicationsViewProps = {
  applicationSet: ApplicationSetKind;
  filteredApplications: ApplicationKind[];
  hideNameLabelFilters?: boolean;
  hasOwnedApplications: boolean;
  rowFilters: RowFilter[];
  listPageFilterData: ApplicationKind[];
  onFilterChange: (type: string, value: { selected?: string[]; all?: string[] }) => void;
  nameFilterPlaceholder: string;
  loaded: boolean;
  columns: DataViewTh[];
  rows: DataViewTr[];
  columnManagement?: React.ReactNode;
  tableID?: string;
  emptyState: React.ReactNode;
  errorState?: React.ReactNode;
  isError?: boolean;
  isEmpty: boolean;
  itemCount?: number;
  pagination?: GitOpsDataViewPagination;
};

const ApplicationSetApplicationsView: React.FC<ApplicationSetApplicationsViewProps> = ({
  applicationSet,
  filteredApplications,
  hideNameLabelFilters,
  hasOwnedApplications,
  rowFilters,
  listPageFilterData,
  onFilterChange,
  nameFilterPlaceholder,
  loaded,
  columns,
  rows,
  columnManagement,
  tableID,
  emptyState,
  errorState,
  isError,
  isEmpty,
  itemCount,
  pagination,
}) => {
  const [savedViewType, setSavedViewType, viewSettingsLoaded] = useUserSettings<GitOpsViewType>(
    APPLICATION_SET_APPLICATIONS_VIEW_SETTING_KEY,
    GitOpsViewType.graph,
    false,
  );
  const [viewType, setViewType] = React.useState<GitOpsViewType>(GitOpsViewType.graph);

  React.useEffect(() => {
    if (viewSettingsLoaded) {
      setViewType(savedViewType ?? GitOpsViewType.graph);
    }
  }, [savedViewType, viewSettingsLoaded]);

  const onViewChange = React.useCallback(
    (newViewType: GitOpsViewType) => {
      setViewType(newViewType);
      setSavedViewType(newViewType);
    },
    [setSavedViewType],
  );

  const isListView = viewType === GitOpsViewType.list;

  if (!viewSettingsLoaded) {
    return null;
  }

  return (
    <div
      className="gitops-graph-list-view"
      data-test-id={
        viewType === GitOpsViewType.graph
          ? 'applicationset-applications-graph-view'
          : 'applicationset-applications-list-view'
      }
    >
      <Stack>
        <StackItem isFilled={false} className="gitops-graph-list-view__toolbar-row">
          <GitOpsListPageToolbar
            filters={
              !hideNameLabelFilters && hasOwnedApplications ? (
                <ListPageFilter
                  data={listPageFilterData}
                  loaded={loaded}
                  rowFilters={rowFilters}
                  onFilterChange={onFilterChange}
                  nameFilterPlaceholder={nameFilterPlaceholder}
                />
              ) : undefined
            }
            columnManagement={hasOwnedApplications && isListView ? columnManagement : undefined}
            actions={
              <GitOpsViewSwitcher
                viewType={viewType}
                onViewChange={onViewChange}
                testId="application-set-applications-view-switcher"
              />
            }
            pagination={
              isListView && itemCount > 0 && !isError ? (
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
                columns={columns}
                rows={rows}
                tableID={tableID}
                isEmpty={isEmpty}
                isLoading={!loaded}
                emptyState={emptyState}
                errorState={errorState}
                isError={isError}
                itemCount={itemCount}
                pagination={pagination}
                showTopPagination={false}
                activeState={
                  // eslint-disable-next-line no-nested-ternary
                  isError
                    ? DataViewState.error // eslint-disable-next-line no-nested-ternary
                    : !loaded // eslint-disable-next-line no-nested-ternary
                    ? DataViewState.loading
                    : isEmpty // eslint-disable-next-line no-nested-ternary
                    ? DataViewState.empty
                    : undefined
                }
              />
            ) : (
              <div className="gitops-graph-list-view__graph">
                <ApplicationSetGraphView
                  applicationSet={applicationSet}
                  applications={filteredApplications}
                />
              </div>
            )}
          </div>
        </StackItem>
      </Stack>
    </div>
  );
};

export default ApplicationSetApplicationsView;
