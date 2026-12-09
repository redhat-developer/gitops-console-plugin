import * as React from 'react';
import { RouteComponentProps } from 'react-router';

import { ApplicationKind } from '@gitops/models/ApplicationModel';
import { useGitOpsTranslation } from '@gitops/utils/hooks/useGitOpsTranslation';
import {
  Alert,
  Bullseye,
  EmptyState,
  EmptyStateBody,
  PageSection,
  Spinner,
  Title,
} from '@patternfly/react-core';

import ApplicationLogsViewer from './logs/ApplicationLogsViewer';
import { useApplicationPods } from './logs/useApplicationPods';

import './ApplicationLogsTab.scss';

type ApplicationLogsTabProps = RouteComponentProps<{
  ns: string;
  name: string;
}> & {
  obj?: ApplicationKind;
};

const ApplicationLogsTab: React.FC<ApplicationLogsTabProps> = ({ obj }) => {
  const { t } = useGitOpsTranslation();
  const { pods, loaded, loadError, isRemoteDestination, watchNamespaces } = useApplicationPods(obj);
  const missingNamespace = !isRemoteDestination && watchNamespaces.length === 0;

  if (!obj) {
    return null;
  }

  return (
    <PageSection
      isFilled
      hasBodyWrapper={false}
      className="co-m-pane__body gitops-application-logs-tab"
    >
      {isRemoteDestination && (
        <Alert
          variant="info"
          isInline
          title={t('Logs for remote cluster destinations are not available yet.')}
          className="pf-v6-u-mb-md"
        />
      )}

      {loadError && <Alert variant="danger" isInline title={loadError} className="pf-v6-u-mb-md" />}

      {!loaded && !isRemoteDestination && (
        <Bullseye>
          <Spinner size="lg" />
        </Bullseye>
      )}

      {loaded && !isRemoteDestination && pods.length === 0 && !loadError && (
        <EmptyState>
          <Title headingLevel="h3">{t('No pods found')}</Title>
          <EmptyStateBody>
            {missingNamespace
              ? t(
                  'No destination or workload namespace is set for this application, so pods cannot be listed.',
                )
              : t(
                  "No pods were found for this application's workloads in namespace {{namespace}}.",
                  {
                    namespace: watchNamespaces.join(', '),
                  },
                )}
          </EmptyStateBody>
        </EmptyState>
      )}

      {loaded && pods.length > 0 && <ApplicationLogsViewer pods={pods} />}
    </PageSection>
  );
};

export default ApplicationLogsTab;
