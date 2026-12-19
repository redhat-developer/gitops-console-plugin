import * as React from 'react';
import classNames from 'classnames';

import { useGitOpsTranslation } from '@gitops/utils/hooks/useGitOpsTranslation';
import {
  Alert,
  AlertActionLink,
  AlertGroup,
  Banner,
  BannerStatus,
  Button,
  Flex,
} from '@patternfly/react-core';
import { RhUiPlayCircleIcon } from '@patternfly/react-icons';
import { LogViewer } from '@patternfly/react-log-viewer';

import ApplicationLogsToolbar, { LogType } from './ApplicationLogsToolbar';
import {
  ApplicationPodInfo,
  canStreamLogSource,
  containerToLogSourceStatus,
  getContainerLogStatus,
  LOG_SOURCE_RESTARTING,
} from './applicationPodDiscovery';
import { getPodLogURL } from './podLogURL';
import RawLogModal from './RawLogModal';
import { useFullscreen } from './useFullscreen';
import { useLogViewerPaneHeight } from './useLogViewerPaneHeight';
import { PodLogStreamStatus, usePodContainerLogs } from './usePodContainerLogs';
import { useRawLogModal } from './useRawLogModal';

import '@patternfly/react-log-viewer/dist/css/log-viewer.css';
import './ApplicationLogsViewer.scss';

type ApplicationLogsViewerProps = {
  pods: ApplicationPodInfo[];
};

const podKey = (pod: ApplicationPodInfo): string => `${pod.namespace}/${pod.name}`;

const getConsoleTheme = (): 'dark' | 'light' => {
  const { classList } = document.documentElement;
  if (
    classList.contains('pf-v6-theme-dark') ||
    classList.contains('pf-v5-theme-dark') ||
    classList.contains('theme-dark')
  ) {
    return 'dark';
  }
  return 'light';
};

const useConsoleTheme = (): 'dark' | 'light' => {
  const [theme, setTheme] = React.useState<'dark' | 'light'>(getConsoleTheme);
  React.useEffect(() => {
    const observer = new MutationObserver(() => {
      setTheme(getConsoleTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);
  return theme;
};

const firstContainerName = (pod?: ApplicationPodInfo): string =>
  pod?.containers[0] || pod?.initContainers[0] || '';

const useSelectedPodAndContainer = (pods: ApplicationPodInfo[]) => {
  const [selectedPodKey, setSelectedPodKey] = React.useState(() =>
    pods[0] ? podKey(pods[0]) : '',
  );
  const [selectedContainer, setSelectedContainer] = React.useState(() =>
    firstContainerName(pods[0]),
  );

  const selectedPod = React.useMemo(
    () => pods.find((pod) => podKey(pod) === selectedPodKey) || pods[0],
    [pods, selectedPodKey],
  );
  const containerOptions = React.useMemo(
    () => selectedPod?.containers || [],
    [selectedPod?.containers],
  );
  const initContainerOptions = React.useMemo(
    () => selectedPod?.initContainers || [],
    [selectedPod?.initContainers],
  );
  const availableContainers = React.useMemo(
    () => [...containerOptions, ...initContainerOptions],
    [containerOptions, initContainerOptions],
  );
  const resolvedContainer = availableContainers.includes(selectedContainer)
    ? selectedContainer
    : availableContainers[0] || '';

  // Set pod + first container together so logs never start with a stale container name.
  const selectPod = React.useCallback(
    (key: string) => {
      const pod = pods.find((candidate) => podKey(candidate) === key);
      setSelectedPodKey(key);
      setSelectedContainer(firstContainerName(pod));
    },
    [pods],
  );

  React.useEffect(() => {
    if (!pods.length) {
      setSelectedPodKey('');
      setSelectedContainer('');
      return;
    }
    if (!pods.some((pod) => podKey(pod) === selectedPodKey)) {
      setSelectedPodKey(podKey(pods[0]));
      setSelectedContainer(firstContainerName(pods[0]));
    }
  }, [pods, selectedPodKey]);

  React.useEffect(() => {
    const containers = [...containerOptions, ...initContainerOptions];
    if (!containers.length) {
      setSelectedContainer('');
      return;
    }
    if (!containers.includes(selectedContainer)) {
      setSelectedContainer(containers[0]);
    }
  }, [containerOptions, initContainerOptions, selectedContainer]);

  return {
    selectedPod,
    selectedContainer: resolvedContainer,
    containerOptions,
    initContainerOptions,
    selectPod,
    setSelectedContainer,
  };
};

const LogViewerHeader: React.FC<{
  loadError?: string;
  hasTruncated: boolean;
  stale: boolean;
  lineCount: number;
  status: PodLogStreamStatus;
  logType: LogType;
  onRefresh: () => void;
}> = ({ loadError, hasTruncated, stale, lineCount, status, logType, onRefresh }) => {
  const { t } = useGitOpsTranslation();
  const endedSuffix =
    status === 'eof' && logType === 'current' ? ` - ${t('Log stream ended.')}` : '';
  return (
    <Flex
      gap={{ default: 'gapNone' }}
      direction={{ default: 'column' }}
      fullWidth={{ default: 'fullWidth' }}
      className="log-window__header"
      data-test="application-log-no-lines"
    >
      {(loadError || hasTruncated || stale) && (
        <AlertGroup className="co-resource-log__alert-wrapper">
          {loadError && (
            <Alert
              variant="danger"
              isInline
              title={loadError}
              className="co-alert co-alert--margin-bottom-sm"
            />
          )}
          {stale && (
            <Alert
              variant="warning"
              isInline
              title={t('The logs for this Pod may be stale.')}
              className="co-alert co-alert--margin-bottom-sm"
              actionLinks={<AlertActionLink onClick={onRefresh}>{t('Refresh')}</AlertActionLink>}
            />
          )}
          {hasTruncated && (
            <Alert
              variant="warning"
              isInline
              title={t('Some lines have been truncated to fit in the buffer.')}
              className="co-alert co-alert--margin-bottom-sm"
            />
          )}
        </AlertGroup>
      )}
      <Banner
        status={(status === 'eof' ? 'info' : undefined) as BannerStatus}
        data-test="application-log-lines"
      >
        {t('{{count}} line', { count: lineCount })}
        {endedSuffix}
      </Banner>
    </Flex>
  );
};

const ResumeStreamFooter: React.FC<{
  status: PodLogStreamStatus;
  linesBehind: number;
  onResume: () => void;
}> = ({ status, linesBehind, onResume }) => {
  const { t } = useGitOpsTranslation();
  const label =
    linesBehind > 0
      ? t('Resume stream and show {{count}} new line', { count: linesBehind })
      : t('Resume stream');
  return (
    <Button
      isBlock
      icon={<RhUiPlayCircleIcon />}
      className={classNames('log-window__footer', {
        'log-window__footer--hidden': status !== 'paused',
      })}
      onClick={onResume}
    >
      &nbsp;
      {label}
    </Button>
  );
};

const resolveLogData = (
  loaded: boolean,
  data: string,
  status: PodLogStreamStatus,
  emptyLabel: string,
): string => {
  if (!loaded) {
    return '';
  }
  if (data) {
    return data;
  }
  if (status === 'loading' || status === 'streaming') {
    return '';
  }
  return emptyLabel;
};

const ApplicationLogsViewer: React.FC<ApplicationLogsViewerProps> = ({ pods }) => {
  const { t } = useGitOpsTranslation();
  const theme = useConsoleTheme();
  const {
    selectedPod,
    selectedContainer,
    containerOptions,
    initContainerOptions,
    selectPod,
    setSelectedContainer,
  } = useSelectedPodAndContainer(pods);

  const [isStreaming, setIsStreaming] = React.useState(true);
  const [wrapLines, setWrapLines] = React.useState(false);
  const [showFullLog, setShowFullLog] = React.useState(false);
  const [logType, setLogType] = React.useState<LogType>('current');
  const [stale, setStale] = React.useState(false);
  const logViewerRef = React.useRef<{ scrollToBottom?: () => void }>(null);
  const paneRef = React.useRef<HTMLDivElement>(null);
  const [fullscreenRef, toggleFullscreen, isFullscreen, canUseFullScreen] =
    useFullscreen<HTMLDivElement>();

  const containerStatus = getContainerLogStatus(selectedPod, selectedContainer);
  const resourceStatus = containerToLogSourceStatus(containerStatus);
  const previousResourceStatus = React.useRef(resourceStatus);
  const selectionKey = `${selectedPod?.namespace || ''}/${
    selectedPod?.name || ''
  }/${selectedContainer}`;
  const selectionKeyRef = React.useRef(selectionKey);
  const hasPreviousLog = (containerStatus?.restartCount ?? 0) > 0;
  const canConnect =
    logType === 'previous' ? hasPreviousLog : canStreamLogSource(resourceStatus) && !stale;

  const { data, lines, loaded, loadError, status, linesBehind, hasTruncated, refresh } =
    usePodContainerLogs(selectedPod?.namespace, selectedPod?.name, selectedContainer || undefined, {
      streaming: isStreaming && logType === 'current',
      previous: logType === 'previous',
      bufferSize: showFullLog ? null : 1000,
      connect: canConnect,
    });

  const remeasureKey = `${isFullscreen}-${!!loadError}-${hasTruncated}-${stale}-${loaded}-${status}`;
  const mainHeight = useLogViewerPaneHeight(paneRef, remeasureKey);

  React.useEffect(() => {
    window.dispatchEvent(new Event('resize'));
  }, [isFullscreen, loadError, hasTruncated, stale, loaded]);

  React.useEffect(() => {
    if (selectionKeyRef.current !== selectionKey) {
      selectionKeyRef.current = selectionKey;
      previousResourceStatus.current = resourceStatus;
      setStale(false);
      return;
    }
    if (
      previousResourceStatus.current === LOG_SOURCE_RESTARTING &&
      resourceStatus !== LOG_SOURCE_RESTARTING
    ) {
      setStale(true);
    }
    previousResourceStatus.current = resourceStatus;
  }, [resourceStatus, selectionKey]);

  React.useEffect(() => {
    if (!hasPreviousLog && logType === 'previous') {
      setLogType('current');
      setIsStreaming(true);
    }
  }, [hasPreviousLog, logType]);

  React.useEffect(() => {
    if (status === 'streaming' && loaded && logViewerRef.current?.scrollToBottom) {
      logViewerRef.current.scrollToBottom();
    }
  }, [data, status, loaded, wrapLines]);

  const downloadURL =
    selectedPod && selectedContainer
      ? getPodLogURL({
          namespace: selectedPod.namespace,
          podName: selectedPod.name,
          container: selectedContainer,
          previous: logType === 'previous',
          tailLines: null,
        })
      : undefined;

  const downloadFilename =
    selectedPod && selectedContainer ? `${selectedPod.name}-${selectedContainer}.log` : 'pod.log';

  const rawLog = useRawLogModal(
    downloadURL,
    t('Could not download log. Check your connection and try again.'),
  );

  const toolbarId = 'application-log-toolbar';
  const selectAppendTo = isFullscreen
    ? () => document.getElementById(toolbarId) || fullscreenRef.current || document.body
    : undefined;

  const refreshLogs = () => {
    setStale(false);
    setIsStreaming(true);
    refresh();
  };

  const toggleStreaming = () => {
    if (status === 'eof' || stale) {
      refreshLogs();
      return;
    }
    setIsStreaming((streaming) => !streaming);
  };

  const handleSelectContainer = (name: string) => {
    setSelectedContainer(name);
    if (logType === 'previous') {
      setLogType('current');
      setIsStreaming(true);
    }
  };

  const handleChangeLogType = (type: LogType) => {
    setLogType(type);
    setIsStreaming(type !== 'previous');
  };

  const handleScroll = ({
    scrollOffsetToBottom,
    scrollDirection,
    scrollUpdateWasRequested,
  }: {
    scrollOffsetToBottom: number;
    scrollDirection: 'forward' | 'backward';
    scrollUpdateWasRequested: boolean;
  }) => {
    if (scrollUpdateWasRequested || logType === 'previous') {
      return;
    }
    // PF LogViewer can emit -1 on remount; ignore it.
    if (scrollOffsetToBottom < 0) {
      return;
    }
    if (scrollOffsetToBottom < 1) {
      setIsStreaming(true);
      return;
    }
    if (scrollDirection === 'backward') {
      setIsStreaming(false);
    }
  };

  // Remount when source changes so search indexes stay correct.
  const logViewerKey = [
    selectedPod?.namespace,
    selectedPod?.name,
    selectedContainer,
    logType,
    showFullLog ? 'full' : 'tail',
  ].join('/');

  return (
    <div ref={paneRef} className="gitops-application-logs">
      <div
        ref={fullscreenRef}
        className={classNames({
          'co-resource-log co-fullscreen pf-v6-u-p-sm': isFullscreen,
        })}
        style={isFullscreen ? undefined : { display: 'contents' }}
      >
        <LogViewer
          key={logViewerKey}
          hasLineNumbers
          height={isFullscreen ? '100%' : mainHeight}
          data={resolveLogData(loaded, data, status, t('No logs available'))}
          theme={theme}
          isTextWrapped={wrapLines}
          initialIndexWidth={7}
          loadingContent={!loaded ? t('Loading log...') : undefined}
          ref={logViewerRef as React.RefObject<HTMLDivElement>}
          header={
            <LogViewerHeader
              loadError={loadError}
              hasTruncated={hasTruncated}
              stale={stale}
              lineCount={lines.length}
              status={status}
              logType={logType}
              onRefresh={refreshLogs}
            />
          }
          toolbar={
            <ApplicationLogsToolbar
              toolbarId={toolbarId}
              pods={pods}
              selectedPod={selectedPod}
              selectedContainer={selectedContainer}
              containerOptions={containerOptions}
              initContainerOptions={initContainerOptions}
              logType={logType}
              hasPreviousLog={hasPreviousLog}
              status={status}
              showFullLog={showFullLog}
              wrapLines={wrapLines}
              downloadURL={downloadURL}
              downloadFilename={downloadFilename}
              isFullscreen={isFullscreen}
              canUseFullScreen={canUseFullScreen}
              selectAppendTo={selectAppendTo}
              onSelectPod={selectPod}
              onSelectContainer={handleSelectContainer}
              onToggleStreaming={toggleStreaming}
              onPauseStreaming={() => {
                if (status === 'streaming') {
                  setIsStreaming(false);
                }
              }}
              onChangeLogType={handleChangeLogType}
              onToggleFullLog={() => setShowFullLog((current) => !current)}
              onToggleWrapLines={() => setWrapLines((current) => !current)}
              onOpenRawLog={() => {
                void rawLog.open();
              }}
              onToggleFullscreen={toggleFullscreen}
            />
          }
          footer={
            <ResumeStreamFooter
              status={status}
              linesBehind={linesBehind}
              onResume={() => setIsStreaming(true)}
            />
          }
          onScroll={handleScroll}
        />

        <RawLogModal
          isOpen={rawLog.isOpen}
          isLoading={rawLog.isLoading}
          error={rawLog.error}
          url={rawLog.url}
          bytes={rawLog.bytes}
          downloadURL={downloadURL}
          appendTo={() =>
            (document.fullscreenElement as HTMLElement) || fullscreenRef.current || document.body
          }
          onClose={rawLog.close}
        />
      </div>
    </div>
  );
};

export default ApplicationLogsViewer;
