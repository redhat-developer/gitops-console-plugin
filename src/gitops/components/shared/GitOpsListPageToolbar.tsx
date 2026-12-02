import * as React from 'react';

import './GitOpsListPageToolbar.scss';

export type GitOpsListPageToolbarProps = {
  filters?: React.ReactNode;
  columnManagement?: React.ReactNode;
  actions?: React.ReactNode;
  pagination?: React.ReactNode;
};

export const GitOpsListPageToolbar: React.FC<GitOpsListPageToolbarProps> = ({
  filters,
  columnManagement,
  actions,
  pagination,
}) => {
  if (!filters && !columnManagement && !actions && !pagination) {
    return null;
  }

  return (
    <div className="gitops-list-page-toolbar" data-test="gitops-list-page-toolbar">
      {filters && <div className="gitops-list-page-toolbar__filters">{filters}</div>}
      {columnManagement && (
        <div className="gitops-list-page-toolbar__columns">{columnManagement}</div>
      )}
      {actions && <div className="gitops-list-page-toolbar__actions">{actions}</div>}
      {pagination && <div className="gitops-list-page-toolbar__pagination">{pagination}</div>}
    </div>
  );
};
