import * as React from 'react';

import { useGitOpsTranslation } from '@gitops/utils/hooks/useGitOpsTranslation';
import {
  Button,
  Content,
  EmptyState,
  EmptyStateBody,
  EmptyStateFooter,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Spinner,
} from '@patternfly/react-core';
import { RhUiExternalLinkIcon } from '@patternfly/react-icons';

import { formatLogBytes } from './rawLogFetch';

const RawLogLink: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <Button
    component="a"
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    variant="link"
    isInline
    icon={<RhUiExternalLinkIcon className="pf-v6-u-ml-xs" />}
    iconPosition="end"
  >
    {children}
  </Button>
);

type RawLogModalProps = {
  isOpen: boolean;
  isLoading: boolean;
  error?: string;
  url?: string;
  bytes: number;
  downloadURL?: string;
  appendTo: () => HTMLElement;
  onClose: () => void;
};

/** Match Console Pod Logs FetchProgressModal ready-state layout. */
const RawLogModal: React.FC<RawLogModalProps> = ({
  isOpen,
  isLoading,
  error,
  url,
  bytes,
  downloadURL,
  appendTo,
  onClose,
}) => {
  const { t } = useGitOpsTranslation();
  const sizeLabel = formatLogBytes(bytes);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="small"
      aria-labelledby="application-raw-log-title"
      appendTo={appendTo}
    >
      <ModalHeader title={t('View raw log')} labelId="application-raw-log-title" />
      <ModalBody>
        {isLoading && (
          <EmptyState icon={Spinner}>
            <EmptyStateBody>
              <Content>{t('Preparing log...')}</Content>
              <Content className="pf-v6-u-text-color-subtle">
                {t('Downloaded: {{size}}', { size: sizeLabel })}
              </Content>
            </EmptyStateBody>
            {downloadURL && (
              <EmptyStateFooter>
                <Content>
                  {t('You can also')}{' '}
                  <RawLogLink href={downloadURL}>{t('open the raw log')}</RawLogLink>{' '}
                  {t('without waiting. Some characters may not display correctly.')}
                </Content>
              </EmptyStateFooter>
            )}
          </EmptyState>
        )}
        {!isLoading && error && (
          <EmptyState status="danger">
            <EmptyStateBody>
              <Content>{t('Could not download log. Check your connection and try again.')}</Content>
              <Content className="pf-v6-u-text-color-subtle">{error}</Content>
            </EmptyStateBody>
          </EmptyState>
        )}
        {!isLoading && !error && url && (
          <EmptyState status="success">
            <EmptyStateBody>
              <Content>
                {t('Log is ready.')} <RawLogLink href={url}>{t('Open log manually')}</RawLogLink>{' '}
                {t('if it does not open automatically.')}
              </Content>
              <Content className="pf-v6-u-text-color-subtle">
                {t('Downloaded: {{size}}', { size: sizeLabel })}
              </Content>
            </EmptyStateBody>
            {downloadURL && (
              <EmptyStateFooter>
                <Content>
                  {t('You can also')}{' '}
                  <RawLogLink href={downloadURL}>{t('open the raw log')}</RawLogLink>{' '}
                  {t('without waiting. Some characters may not display correctly.')}
                </Content>
              </EmptyStateFooter>
            )}
          </EmptyState>
        )}
      </ModalBody>
      <ModalFooter>
        <Button variant="link" onClick={onClose}>
          {isLoading ? t('Cancel') : t('Close')}
        </Button>
      </ModalFooter>
    </Modal>
  );
};

export default RawLogModal;
