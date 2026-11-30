import * as React from 'react';
import { RouteComponentProps } from 'react-router';
import classNames from 'classnames';

import ExternalLink from '@gitops/utils/components/ExternalLink/ExternalLink';
import { ResourceLink, Timestamp } from '@openshift-console/dynamic-plugin-sdk';
import {
  DescriptionList,
  Flex,
  FlexItem,
  PageSection,
  PageSectionVariants,
  Title,
} from '@patternfly/react-core';

import { ArgoCDKind, ArgoCDStatus as ArgoCDStatusFields } from '../../models/ArgoCDModel';
import { useGitOpsTranslation } from '../../utils/hooks/useGitOpsTranslation';
import { DetailsDescriptionGroup } from '../shared/BaseDetailsSummary/BaseDetailsSummary';

import { ArgoCDStatus, toArgoCDStatus } from './argoCDListFilters';

// Fixed Argo CD core resource names, not templated per ArgoCD instance.
const ARGOCD_RBAC_CONFIGMAP_NAME = 'argocd-rbac-cm';
const ARGOCD_NOTIFICATIONS_CONFIGMAP_NAME = 'argocd-notifications-cm';

export const getArgoCDSsoLabel = (obj: ArgoCDKind, t: (key: string) => string): string => {
  if (toArgoCDStatus(obj.status?.sso) === ArgoCDStatus.DEGRADED) {
    return t('SSO degraded');
  }

  const provider = obj.spec?.sso?.provider?.toLowerCase();
  if (provider === 'keycloak') {
    return t('Keycloak');
  }
  if (provider === 'dex') {
    return obj.spec?.sso?.dex?.openShiftOAuth ? t('Dex / OpenShift OAuth') : t('Dex');
  }
  return '-';
};

// Fields on ArgoCDStatus that aren't per-component health, so they're excluded when
// listing managed components. Any other status field is treated as a controller,
// which keeps the list accurate as the operator adds components over time.
const NON_CONTROLLER_STATUS_FIELDS: ReadonlySet<keyof ArgoCDStatusFields> = new Set([
  'host',
  'phase',
  'conditions',
]);

export const ManagedComponentsList: React.FC<{ obj: ArgoCDKind }> = ({ obj }) => {
  const { t } = useGitOpsTranslation();

  const components = Object.entries(obj.status ?? {})
    .filter(
      ([id, rawStatus]) =>
        !NON_CONTROLLER_STATUS_FIELDS.has(id as keyof ArgoCDStatusFields) &&
        typeof rawStatus === 'string' &&
        rawStatus,
    )
    .map(([id, rawStatus]) => ({ id, rawStatus: rawStatus as string }));

  return (
    <DescriptionList className="pf-v6-c-description-list">
      {components.map((component) => (
        <DetailsDescriptionGroup
          key={component.id}
          title={component.id}
          help={t('The health status of the {{component}} component.', {
            component: component.id,
          })}
        >
          {toArgoCDStatus(component.rawStatus)}
        </DetailsDescriptionGroup>
      ))}
    </DescriptionList>
  );
};

type ArgoCDDetailsTabProps = RouteComponentProps<{ ns: string; name: string }> & {
  obj?: ArgoCDKind;
};

const ArgoCDDetailsTab: React.FC<ArgoCDDetailsTabProps> = ({ obj }) => {
  const { t } = useGitOpsTranslation();

  if (!obj) return null;

  return (
    <>
      <PageSection
        variant={PageSectionVariants.default}
        className={classNames('co-m-pane__body', { 'co-m-pane__body--section-heading': true })}
      >
        <Flex
          justifyContent={{ default: 'justifyContentSpaceEvenly' }}
          direction={{ default: 'column', lg: 'row' }}
        >
          <Flex flex={{ default: 'flex_2' }}>
            <FlexItem fullWidth={{ default: 'fullWidth' }}>
              <DescriptionList className="pf-v6-c-description-list">
                <DetailsDescriptionGroup
                  title={t('Name')}
                  help={t('Name must be unique within a namespace.')}
                >
                  {obj.metadata?.name}
                </DetailsDescriptionGroup>

                <DetailsDescriptionGroup
                  title={t('Namespace')}
                  help={t('Namespace defines the space within which each name must be unique.')}
                >
                  {obj.metadata?.namespace}
                </DetailsDescriptionGroup>

                <DetailsDescriptionGroup
                  title={t('Server')}
                  help={t('The hostname of the Argo CD server, once provisioned.')}
                >
                  {obj.status?.host ? (
                    <ExternalLink
                      href={`https://${obj.status.host}`}
                      text={`https://${obj.status.host}`}
                    />
                  ) : (
                    '-'
                  )}
                </DetailsDescriptionGroup>

                <DetailsDescriptionGroup
                  title={t('Version')}
                  help={t('The requested Argo CD version to install.')}
                >
                  {obj.spec?.version || '-'}
                </DetailsDescriptionGroup>

                <DetailsDescriptionGroup
                  title={t('SSO')}
                  help={t('The single sign-on provider configured for Argo CD.')}
                >
                  {getArgoCDSsoLabel(obj, t)}
                </DetailsDescriptionGroup>

                <DetailsDescriptionGroup
                  title={t('RBAC')}
                  help={t('The ConfigMap that defines the RBAC policy for Argo CD.')}
                >
                  <ResourceLink
                    kind="ConfigMap"
                    name={ARGOCD_RBAC_CONFIGMAP_NAME}
                    namespace={obj.metadata?.namespace}
                  />
                </DetailsDescriptionGroup>

                <DetailsDescriptionGroup
                  title={t('Notifications')}
                  help={t('The ConfigMap that defines the notification templates for Argo CD.')}
                >
                  {obj.spec?.notifications?.enabled ? (
                    <ResourceLink
                      kind="ConfigMap"
                      name={ARGOCD_NOTIFICATIONS_CONFIGMAP_NAME}
                      namespace={obj.metadata?.namespace}
                    />
                  ) : (
                    '-'
                  )}
                </DetailsDescriptionGroup>

                <DetailsDescriptionGroup
                  title={t('Created at')}
                  help={t(
                    'Time is a wrapper around time. Time which supports correct marshaling to YAML and JSON.',
                  )}
                >
                  <Timestamp timestamp={obj?.metadata?.creationTimestamp} />
                </DetailsDescriptionGroup>
              </DescriptionList>
            </FlexItem>
          </Flex>
        </Flex>
      </PageSection>

      <PageSection>
        <Title headingLevel="h2" className="co-section-heading">
          {t('Managed components')}
        </Title>
        <Flex flex={{ default: 'flex_2' }}>
          <FlexItem fullWidth={{ default: 'fullWidth' }}>
            <ManagedComponentsList obj={obj} />
          </FlexItem>
        </Flex>
      </PageSection>
    </>
  );
};

export default ArgoCDDetailsTab;
