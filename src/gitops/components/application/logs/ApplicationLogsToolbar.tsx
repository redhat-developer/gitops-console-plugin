import * as React from 'react';
import classNames from 'classnames';

import { useGitOpsTranslation } from '@gitops/utils/hooks/useGitOpsTranslation';
import { ResourceIcon } from '@openshift-console/dynamic-plugin-sdk';
import {
  Button,
  Divider,
  MenuToggle,
  MenuToggleElement,
  Select,
  SelectGroup,
  SelectList,
  SelectOption,
  Toolbar,
  ToolbarContent,
  ToolbarGroup,
  ToolbarItem,
  ToolbarToggleGroup,
  Tooltip,
} from '@patternfly/react-core';
import {
  RhUiCompressIcon,
  RhUiDownloadIcon,
  RhUiExpandIcon,
  RhUiExternalLinkIcon,
  RhUiPauseFillIcon,
  RhUiPlayFillIcon,
  RhUiSearchIcon,
} from '@patternfly/react-icons';
import { LogViewerSearch } from '@patternfly/react-log-viewer';

import { ApplicationPodInfo } from './applicationPodDiscovery';
import { PodLogStreamStatus } from './usePodContainerLogs';

type LogType = 'current' | 'previous';

type SelectAppendTo = (() => HTMLElement) | undefined;

const podKey = (pod: ApplicationPodInfo): string => `${pod.namespace}/${pod.name}`;

const streamTooltip = (status: PodLogStreamStatus, t: (key: string) => string): string => {
  if (status === 'streaming') {
    return t('Log streaming...');
  }
  if (status === 'eof') {
    return t('Log stream ended.');
  }
  return t('Log stream paused.');
};

const NamedResourceLabel: React.FC<{ kind: string; name: string }> = ({ kind, name }) => (
  <span className="pf-v6-u-display-inline-flex pf-v6-u-align-items-center gitops-application-logs__resource-label">
    <ResourceIcon kind={kind} />
    <span className="pf-v6-u-ml-sm gitops-application-logs__resource-name" title={name}>
      {name}
    </span>
  </span>
);

const TogglePlay: React.FC<{
  active: boolean;
  onClick: () => void;
  className?: string;
}> = ({ active, onClick, className }) => {
  const { t } = useGitOpsTranslation();
  return (
    <Button
      icon={active ? <RhUiPauseFillIcon /> : <RhUiPlayFillIcon />}
      variant="plain"
      className={classNames(
        'co-toggle-play',
        active ? 'co-toggle-play--active' : 'co-toggle-play--inactive',
        className,
      )}
      onClick={onClick}
      aria-label={active ? t('Pause stream') : t('Resume stream')}
    />
  );
};

const PodSelect: React.FC<{
  pods: ApplicationPodInfo[];
  selectedPod?: ApplicationPodInfo;
  appendTo: SelectAppendTo;
  onSelect: (key: string) => void;
}> = ({ pods, selectedPod, appendTo, onSelect }) => {
  const { t } = useGitOpsTranslation();
  const [isOpen, setIsOpen] = React.useState(false);
  return (
    <Select
      isOpen={isOpen}
      selected={selectedPod ? podKey(selectedPod) : ''}
      onSelect={(_event, value) => {
        onSelect(String(value));
        setIsOpen(false);
      }}
      onOpenChange={setIsOpen}
      popperProps={appendTo ? { appendTo } : undefined}
      toggle={(toggleRef: React.Ref<MenuToggleElement>) => (
        <MenuToggle
          ref={toggleRef}
          onClick={() => setIsOpen((open) => !open)}
          isExpanded={isOpen}
          aria-label={t('Pod')}
          className="gitops-application-logs__resource-toggle"
        >
          {selectedPod ? <NamedResourceLabel kind="Pod" name={selectedPod.name} /> : t('Pod')}
        </MenuToggle>
      )}
      shouldFocusToggleOnSelect
    >
      <SelectList>
        {pods.map((pod) => (
          <SelectOption key={podKey(pod)} value={podKey(pod)}>
            <NamedResourceLabel kind="Pod" name={podKey(pod)} />
          </SelectOption>
        ))}
      </SelectList>
    </Select>
  );
};

const ContainerSelect: React.FC<{
  selectedContainer: string;
  containerOptions: string[];
  initContainerOptions: string[];
  appendTo: SelectAppendTo;
  onSelect: (name: string) => void;
}> = ({ selectedContainer, containerOptions, initContainerOptions, appendTo, onSelect }) => {
  const { t } = useGitOpsTranslation();
  const [isOpen, setIsOpen] = React.useState(false);

  const containerOptionsList = (
    <SelectList>
      {containerOptions.map((container) => (
        <SelectOption key={container} value={container}>
          <NamedResourceLabel kind="Container" name={container} />
        </SelectOption>
      ))}
    </SelectList>
  );

  return (
    <Select
      isOpen={isOpen}
      selected={selectedContainer}
      onSelect={(_event, value) => {
        onSelect(String(value));
        setIsOpen(false);
      }}
      onOpenChange={setIsOpen}
      popperProps={appendTo ? { appendTo } : undefined}
      toggle={(toggleRef: React.Ref<MenuToggleElement>) => (
        <MenuToggle
          ref={toggleRef}
          onClick={() => setIsOpen((open) => !open)}
          isExpanded={isOpen}
          aria-label={t('Container')}
          isDisabled={!selectedContainer}
          className="gitops-application-logs__resource-toggle"
        >
          {selectedContainer ? (
            <NamedResourceLabel kind="Container" name={selectedContainer} />
          ) : (
            t('Container')
          )}
        </MenuToggle>
      )}
      shouldFocusToggleOnSelect
    >
      {initContainerOptions.length > 0 ? (
        <>
          <SelectGroup label={t('Containers')}>{containerOptionsList}</SelectGroup>
          <Divider />
          <SelectGroup label={t('Init containers')}>
            <SelectList>
              {initContainerOptions.map((container) => (
                <SelectOption key={`init-${container}`} value={container}>
                  <NamedResourceLabel kind="Container" name={container} />
                </SelectOption>
              ))}
            </SelectList>
          </SelectGroup>
        </>
      ) : (
        containerOptionsList
      )}
    </Select>
  );
};

const OptionsSelect: React.FC<{
  showFullLog: boolean;
  wrapLines: boolean;
  appendTo: SelectAppendTo;
  onToggleFullLog: () => void;
  onToggleWrapLines: () => void;
}> = ({ showFullLog, wrapLines, appendTo, onToggleFullLog, onToggleWrapLines }) => {
  const { t } = useGitOpsTranslation();
  const [isOpen, setIsOpen] = React.useState(false);
  return (
    <Select
      isOpen={isOpen}
      onSelect={(_event, value) => {
        if (value === 'fullLog') {
          onToggleFullLog();
        } else if (value === 'wrapLines') {
          onToggleWrapLines();
        }
      }}
      onOpenChange={setIsOpen}
      popperProps={appendTo ? { appendTo } : undefined}
      toggle={(toggleRef: React.Ref<MenuToggleElement>) => (
        <MenuToggle
          ref={toggleRef}
          onClick={() => setIsOpen((open) => !open)}
          isExpanded={isOpen}
          isSettings
          data-test="application-log-options-toggle"
          aria-label={t('Options')}
        >
          <span className="pf-v6-u-display-none pf-v6-u-display-inline-on-lg">{t('Options')}</span>
        </MenuToggle>
      )}
    >
      <SelectList>
        <SelectOption hasCheckbox value="fullLog" isSelected={showFullLog}>
          {t('Show full log')}
        </SelectOption>
        <SelectOption hasCheckbox value="wrapLines" isSelected={wrapLines}>
          {t('Wrap lines')}
        </SelectOption>
      </SelectList>
    </Select>
  );
};

const LogTypeSelect: React.FC<{
  logType: LogType;
  hasPreviousLog: boolean;
  appendTo: SelectAppendTo;
  onChange: (type: LogType) => void;
}> = ({ logType, hasPreviousLog, appendTo, onChange }) => {
  const { t } = useGitOpsTranslation();
  const [isOpen, setIsOpen] = React.useState(false);
  const select = (
    <Select
      isOpen={isOpen}
      selected={logType}
      onSelect={(_event, value) => {
        onChange(value as LogType);
        setIsOpen(false);
      }}
      onOpenChange={(open) => {
        if (!hasPreviousLog) {
          return;
        }
        setIsOpen(open);
      }}
      popperProps={appendTo ? { appendTo } : undefined}
      toggle={(toggleRef: React.Ref<MenuToggleElement>) => (
        <MenuToggle
          ref={toggleRef}
          onClick={() => {
            if (!hasPreviousLog) {
              return;
            }
            setIsOpen((open) => !open);
          }}
          isExpanded={isOpen}
          isDisabled={!hasPreviousLog}
          aria-label={t('Log type')}
        >
          {logType === 'previous' ? t('Previous log') : t('Current log')}
        </MenuToggle>
      )}
      shouldFocusToggleOnSelect
    >
      <SelectList>
        <SelectOption value="current">{t('Current log')}</SelectOption>
        <SelectOption value="previous">{t('Previous log')}</SelectOption>
      </SelectList>
    </Select>
  );

  if (hasPreviousLog) {
    return select;
  }
  return (
    <Tooltip content={t('Only the current log is available for this container.')}>
      <span>{select}</span>
    </Tooltip>
  );
};

const LogActionButtons: React.FC<{
  downloadURL?: string;
  downloadFilename: string;
  isFullscreen: boolean;
  canUseFullScreen: boolean;
  onOpenRawLog: () => void;
  onToggleFullscreen: () => void;
}> = ({
  downloadURL,
  downloadFilename,
  isFullscreen,
  canUseFullScreen,
  onOpenRawLog,
  onToggleFullscreen,
}) => {
  const { t } = useGitOpsTranslation();
  return (
    <ToolbarGroup variant="action-group-plain">
      {downloadURL && (
        <ToolbarItem>
          <Tooltip content={t('View raw logs')}>
            <Button
              variant="plain"
              component="button"
              onClick={onOpenRawLog}
              aria-label={t('View raw logs')}
              icon={<RhUiExternalLinkIcon />}
            />
          </Tooltip>
        </ToolbarItem>
      )}
      {downloadURL && (
        <ToolbarItem>
          <Tooltip content={t('Download')}>
            <Button
              variant="plain"
              component="a"
              href={downloadURL}
              download={downloadFilename}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('Download')}
              icon={<RhUiDownloadIcon />}
            />
          </Tooltip>
        </ToolbarItem>
      )}
      {canUseFullScreen && (
        <ToolbarItem>
          <Tooltip content={isFullscreen ? t('Collapse') : t('Expand')}>
            <Button
              variant="plain"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? t('Collapse') : t('Expand')}
              icon={isFullscreen ? <RhUiCompressIcon /> : <RhUiExpandIcon />}
            />
          </Tooltip>
        </ToolbarItem>
      )}
    </ToolbarGroup>
  );
};

export type ApplicationLogsToolbarProps = {
  toolbarId: string;
  pods: ApplicationPodInfo[];
  selectedPod?: ApplicationPodInfo;
  selectedContainer: string;
  containerOptions: string[];
  initContainerOptions: string[];
  logType: LogType;
  hasPreviousLog: boolean;
  status: PodLogStreamStatus;
  showFullLog: boolean;
  wrapLines: boolean;
  downloadURL?: string;
  downloadFilename: string;
  isFullscreen: boolean;
  canUseFullScreen: boolean;
  selectAppendTo?: () => HTMLElement;
  onSelectPod: (key: string) => void;
  onSelectContainer: (name: string) => void;
  onToggleStreaming: () => void;
  onPauseStreaming: () => void;
  onChangeLogType: (type: LogType) => void;
  onToggleFullLog: () => void;
  onToggleWrapLines: () => void;
  onOpenRawLog: () => void;
  onToggleFullscreen: () => void;
};

/** Console ResourceLog LogControls structure (plus pod selector for Application Logs). */
const ApplicationLogsToolbar: React.FC<ApplicationLogsToolbarProps> = ({
  toolbarId,
  pods,
  selectedPod,
  selectedContainer,
  containerOptions,
  initContainerOptions,
  logType,
  hasPreviousLog,
  status,
  showFullLog,
  wrapLines,
  downloadURL,
  downloadFilename,
  isFullscreen,
  canUseFullScreen,
  selectAppendTo,
  onSelectPod,
  onSelectContainer,
  onToggleStreaming,
  onPauseStreaming,
  onChangeLogType,
  onToggleFullLog,
  onToggleWrapLines,
  onOpenRawLog,
  onToggleFullscreen,
}) => {
  const { t } = useGitOpsTranslation();

  return (
    <Toolbar data-test="application-log-toolbar" id={toolbarId}>
      <ToolbarContent>
        <ToolbarGroup className="pf-v6-u-display-flex pf-v6-u-flex-direction-column pf-v6-u-flex-direction-row-on-md pf-v6-u-w-100">
          <ToolbarGroup
            align={{ default: 'alignStart' }}
            className="gitops-application-logs__toolbar-start"
          >
            {logType === 'current' && status !== 'loading' && (
              <ToolbarItem className="co-toolbar__item">
                <Tooltip content={streamTooltip(status, t)}>
                  <TogglePlay
                    active={status === 'streaming'}
                    onClick={onToggleStreaming}
                    className="pf-v6-u-mr-0"
                  />
                </Tooltip>
              </ToolbarItem>
            )}
            <ToolbarItem className="gitops-application-logs__resource-item">
              <PodSelect
                pods={pods}
                selectedPod={selectedPod}
                appendTo={selectAppendTo}
                onSelect={onSelectPod}
              />
            </ToolbarItem>
            <ToolbarItem className="gitops-application-logs__resource-item">
              <ContainerSelect
                selectedContainer={selectedContainer}
                containerOptions={containerOptions}
                initContainerOptions={initContainerOptions}
                appendTo={selectAppendTo}
                onSelect={onSelectContainer}
              />
            </ToolbarItem>
            <ToolbarItem className="gitops-application-logs__options-item">
              <OptionsSelect
                showFullLog={showFullLog}
                wrapLines={wrapLines}
                appendTo={selectAppendTo}
                onToggleFullLog={onToggleFullLog}
                onToggleWrapLines={onToggleWrapLines}
              />
            </ToolbarItem>
          </ToolbarGroup>

          <ToolbarGroup align={{ default: 'alignEnd' }}>
            <ToolbarGroup>
              <ToolbarToggleGroup toggleIcon={<RhUiSearchIcon />} breakpoint="lg">
                <ToolbarItem>
                  <LogViewerSearch
                    onFocus={onPauseStreaming}
                    placeholder={t('Search logs')}
                    minSearchChars={0}
                  />
                </ToolbarItem>
              </ToolbarToggleGroup>
              <ToolbarItem>
                <LogTypeSelect
                  logType={logType}
                  hasPreviousLog={hasPreviousLog}
                  appendTo={selectAppendTo}
                  onChange={onChangeLogType}
                />
              </ToolbarItem>
            </ToolbarGroup>
            <LogActionButtons
              downloadURL={downloadURL}
              downloadFilename={downloadFilename}
              isFullscreen={isFullscreen}
              canUseFullScreen={canUseFullScreen}
              onOpenRawLog={onOpenRawLog}
              onToggleFullscreen={onToggleFullscreen}
            />
          </ToolbarGroup>
        </ToolbarGroup>
      </ToolbarContent>
    </Toolbar>
  );
};

export default ApplicationLogsToolbar;
export type { LogType };
