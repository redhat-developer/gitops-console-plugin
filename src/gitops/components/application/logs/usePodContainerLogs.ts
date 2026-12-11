import * as React from 'react';

import { consoleFetch } from '@openshift-console/dynamic-plugin-sdk';

import { LineBuffer } from './lineBuffer';
import { createPodLogFrameDecoder, getPodLogURL, getPodLogWebSocketURL } from './podLogURL';

export type PodLogStreamStatus = 'loading' | 'streaming' | 'paused' | 'eof';

export type UsePodContainerLogsOptions = {
  /** null = unlimited (show full log); number = ring buffer size / tailLines for the HTTP seed */
  bufferSize?: number | null;
  previous?: boolean;
  /** When false, websocket stays open but UI content freezes (Console pause behavior). */
  streaming?: boolean;
};

export type UsePodContainerLogsResult = {
  data: string;
  lines: string[];
  loaded: boolean;
  loadError?: string;
  status: PodLogStreamStatus;
  linesBehind: number;
  hasTruncated: boolean;
  refresh: () => void;
};

const LOG_WS_SUBPROTOCOL = 'base64.binary.k8s.io';

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  try {
    return JSON.stringify(error) || 'Unknown error';
  } catch {
    return 'Unknown error';
  }
};

const linesFromBuffer = (buffer: LineBuffer): string[] => {
  if (buffer.getTail() === '') {
    return [...buffer.getLines()];
  }
  return [...buffer.getLines(), buffer.getTail()];
};

/**
 * Fetch pod logs as raw text.
 * Avoid consoleFetchText — it JSON.parses when Content-Type is not exactly "text/plain"
 * (e.g. "text/plain; charset=utf-8"), which breaks on real log bodies.
 */
const isAbortError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const name = (error as { name?: string }).name;
  return name === 'AbortError';
};

const fetchPodLogText = async (url: string, signal: AbortSignal): Promise<string> => {
  const response = await consoleFetch(url, {
    method: 'GET',
    headers: {
      Accept: 'text/plain,*/*',
    },
    signal,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(text || `${response.status} ${response.statusText}`);
  }
  return text;
};

const streamingOrPaused = (streaming: boolean): PodLogStreamStatus => {
  if (streaming) {
    return 'streaming';
  }
  return 'paused';
};

const wsTailLines = (
  hasSnapshot: boolean,
  bufferSize: number | null,
): { tailLines?: number | null } => {
  if (hasSnapshot) {
    return { tailLines: 0 };
  }
  if (bufferSize == null) {
    return { tailLines: null };
  }
  return { tailLines: bufferSize };
};

const httpTailLines = (bufferSize: number | null): { tailLines?: number | null } => {
  if (bufferSize == null) {
    return { tailLines: null };
  }
  return { tailLines: bufferSize };
};

const normalizeSnapshot = (snapshot: string): string => {
  if (snapshot.endsWith('\n')) {
    return snapshot;
  }
  return `${snapshot}\n`;
};

const bufferHasContent = (buffer: LineBuffer): boolean => {
  if (buffer.getLines().length > 0) {
    return true;
  }
  return Boolean(buffer.getTail());
};

const ingestSnapshotText = (buffer: LineBuffer, snapshot: string): boolean => {
  buffer.clear();
  if (!snapshot) {
    return false;
  }
  buffer.ingest(normalizeSnapshot(snapshot));
  return bufferHasContent(buffer);
};

const socketIsOpenOrConnecting = (socket: WebSocket): boolean => {
  if (socket.readyState === WebSocket.OPEN) {
    return true;
  }
  return socket.readyState === WebSocket.CONNECTING;
};

const closeSocket = (socket: WebSocket | undefined): void => {
  if (!socket) {
    return;
  }
  if (socketIsOpenOrConnecting(socket)) {
    socket.close();
  }
};

const linesBehindCount = (
  status: PodLogStreamStatus,
  totalLineCount: number,
  pauseBase: number | null,
): number => {
  if (status !== 'paused') {
    return 0;
  }
  if (pauseBase == null) {
    return 0;
  }
  return Math.max(0, totalLineCount - pauseBase);
};

type StreamSetters = {
  setLines: (lines: string[]) => void;
  setData: (data: string) => void;
  setLoaded: (loaded: boolean) => void;
  setLoadError: (error: string | undefined) => void;
  setStatus: (status: PodLogStreamStatus) => void;
  setHasTruncated: (truncated: boolean) => void;
  setTotalLineCount: React.Dispatch<React.SetStateAction<number>>;
};

const resetStreamState = (setters: StreamSetters): void => {
  setters.setLines([]);
  setters.setData('');
  setters.setLoaded(false);
  setters.setLoadError(undefined);
  setters.setStatus('loading');
  setters.setHasTruncated(false);
  setters.setTotalLineCount(0);
};

type SocketHandlers = {
  cancelled: () => boolean;
  hasSnapshot: boolean;
  streamingRef: React.MutableRefObject<boolean>;
  statusRef: React.MutableRefObject<PodLogStreamStatus>;
  bufferRef: React.MutableRefObject<LineBuffer>;
  pauseBaseLineCountRef: React.MutableRefObject<number | null>;
  pendingLineCountRef: React.MutableRefObject<number>;
  totalLineCountRef: React.MutableRefObject<number>;
  flushTimeout: { current?: number };
  /** Set per socket in openFollowSocket so UTF-8 can span frames. */
  decodeFrame?: (message: string) => string;
  publish: (updateData: boolean) => void;
  setStatus: (status: PodLogStreamStatus) => void;
  setLoadError: (error: string | undefined) => void;
  setLoaded: (loaded: boolean) => void;
  setTotalLineCount: React.Dispatch<React.SetStateAction<number>>;
};

const flushFromSocket = (handlers: SocketHandlers): void => {
  if (handlers.cancelled()) {
    return;
  }
  handlers.flushTimeout.current = undefined;
  const pending = handlers.pendingLineCountRef.current;
  if (pending > 0) {
    handlers.totalLineCountRef.current += pending;
    handlers.setTotalLineCount(handlers.totalLineCountRef.current);
    handlers.pendingLineCountRef.current = 0;
  }
  const isPaused = handlers.statusRef.current === 'paused';
  handlers.publish(!isPaused);
  if (isPaused) {
    return;
  }
  if (handlers.bufferRef.current.length() > 0) {
    handlers.setLoadError(undefined);
  }
};

const handleSocketOpen = (handlers: SocketHandlers): void => {
  if (handlers.cancelled()) {
    return;
  }
  handlers.setStatus(streamingOrPaused(handlers.streamingRef.current));
  if (handlers.streamingRef.current) {
    return;
  }
  // Pause baseline uses cumulative received count, not ring-buffer length.
  if (handlers.pauseBaseLineCountRef.current == null) {
    handlers.pauseBaseLineCountRef.current = handlers.totalLineCountRef.current;
  }
};

const handleSocketMessage = (event: MessageEvent, handlers: SocketHandlers): void => {
  if (handlers.cancelled()) {
    return;
  }
  if (event.data == null || event.data === '') {
    return;
  }
  try {
    const raw = typeof event.data === 'string' ? event.data : String(event.data);
    const text = (handlers.decodeFrame || ((message: string) => message))(raw);
    if (!text) {
      return;
    }
    handlers.pendingLineCountRef.current += handlers.bufferRef.current.ingest(text);
    // One pending flush at a time — do not reset the timer on every message.
    if (handlers.flushTimeout.current == null) {
      handlers.flushTimeout.current = window.setTimeout(() => flushFromSocket(handlers), 10);
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('Failed to decode pod log frame', error);
  }
};

const handleSocketError = (handlers: SocketHandlers): void => {
  if (handlers.cancelled()) {
    return;
  }

  if (!bufferHasContent(handlers.bufferRef.current)) {
    handlers.setLoadError('WebSocket error while streaming logs');
  }
  handlers.setLoaded(true);
};

const handleSocketClose = (handlers: SocketHandlers): void => {
  if (handlers.cancelled()) {
    return;
  }
  window.clearTimeout(handlers.flushTimeout.current);
  // Always publish on eof so paused sessions still show the final buffer.
  flushFromSocket(handlers);
  handlers.publish(true);
  handlers.setStatus('eof');
  handlers.setLoaded(true);
};

const attachSocketHandlers = (socket: WebSocket, handlers: SocketHandlers): void => {
  socket.onopen = () => handleSocketOpen(handlers);
  socket.onmessage = (event) => handleSocketMessage(event, handlers);
  socket.onerror = () => handleSocketError(handlers);
  socket.onclose = () => handleSocketClose(handlers);
};

type FollowSocketArgs = {
  namespace: string;
  podName: string;
  container: string;
  bufferSize: number | null;
  hasSnapshot: boolean;
  handlers: SocketHandlers;
  onSocket: (socket: WebSocket) => void;
};

const openFollowSocket = ({
  namespace,
  podName,
  container,
  bufferSize,
  hasSnapshot,
  handlers,
  onSocket,
}: FollowSocketArgs): void => {
  const wsURL = getPodLogWebSocketURL({
    namespace,
    podName,
    container,
    ...wsTailLines(hasSnapshot, bufferSize),
  });
  let socket: WebSocket;
  try {
    socket = new WebSocket(wsURL, [LOG_WS_SUBPROTOCOL]);
  } catch (error) {
    if (!hasSnapshot) {
      handlers.setLoadError(errorMessage(error));
    }
    if (hasSnapshot) {
      handlers.setStatus(streamingOrPaused(handlers.streamingRef.current));
    } else {
      handlers.setStatus('eof');
    }
    handlers.setLoaded(true);
    return;
  }
  onSocket(socket);
  attachSocketHandlers(socket, {
    ...handlers,
    decodeFrame: createPodLogFrameDecoder(),
  });
};

type LoadSnapshotArgs = {
  namespace: string;
  podName: string;
  container: string;
  previous: boolean;
  bufferSize: number | null;
  signal: AbortSignal;
  cancelled: () => boolean;
  bufferRef: React.MutableRefObject<LineBuffer>;
  publish: (updateData: boolean) => void;
  setLoadError: (error: string | undefined) => void;
};

const loadSnapshot = async ({
  namespace,
  podName,
  container,
  previous,
  bufferSize,
  signal,
  cancelled,
  bufferRef,
  publish,
  setLoadError,
}: LoadSnapshotArgs): Promise<boolean> => {
  const snapshot = await fetchPodLogText(
    getPodLogURL({
      namespace,
      podName,
      container,
      previous,
      ...httpTailLines(bufferSize),
    }),
    signal,
  );
  if (cancelled() || signal.aborted) {
    return false;
  }
  const hasSnapshot = ingestSnapshotText(bufferRef.current, snapshot);
  publish(true);
  setLoadError(undefined);
  return hasSnapshot;
};

type StartStreamArgs = {
  namespace: string;
  podName: string;
  container: string;
  previous: boolean;
  bufferSize: number | null;
  signal: AbortSignal;
  cancelled: () => boolean;
  streamingRef: React.MutableRefObject<boolean>;
  statusRef: React.MutableRefObject<PodLogStreamStatus>;
  bufferRef: React.MutableRefObject<LineBuffer>;
  pauseBaseLineCountRef: React.MutableRefObject<number | null>;
  pendingLineCountRef: React.MutableRefObject<number>;
  totalLineCountRef: React.MutableRefObject<number>;
  flushTimeout: { current?: number };
  publish: (updateData: boolean) => void;
  setters: StreamSetters;
  onSocket: (socket: WebSocket) => void;
};

const handleSnapshotSuccess = (
  previous: boolean,
  cancelled: () => boolean,
  streamingRef: React.MutableRefObject<boolean>,
  setStatus: (status: PodLogStreamStatus) => void,
): boolean => {
  if (cancelled()) {
    return false;
  }
  if (previous) {
    setStatus('eof');
    return false;
  }
  setStatus(streamingOrPaused(streamingRef.current));
  return true;
};

const handleSnapshotFailure = (
  error: unknown,
  previous: boolean,
  cancelled: () => boolean,
  setLoadError: (error: string | undefined) => void,
  setLoaded: (loaded: boolean) => void,
  setStatus: (status: PodLogStreamStatus) => void,
): boolean => {
  // Ignore aborts from pod/container switches.
  if (cancelled() || isAbortError(error)) {
    return false;
  }
  setLoadError(errorMessage(error) || 'Failed to load logs');
  setLoaded(true);
  if (previous) {
    setStatus('eof');
    return false;
  }
  return true;
};

const startPodLogStream = async (args: StartStreamArgs): Promise<void> => {
  const {
    namespace,
    podName,
    container,
    previous,
    bufferSize,
    signal,
    cancelled,
    streamingRef,
    statusRef,
    bufferRef,
    pauseBaseLineCountRef,
    pendingLineCountRef,
    totalLineCountRef,
    flushTimeout,
    publish,
    setters,
    onSocket,
  } = args;

  let hasSnapshot = false;
  let shouldFollow = true;
  try {
    hasSnapshot = await loadSnapshot({
      namespace,
      podName,
      container,
      previous,
      bufferSize,
      signal,
      cancelled,
      bufferRef,
      publish,
      setLoadError: setters.setLoadError,
    });
    if (!cancelled()) {
      const snapshotCount = bufferRef.current.getLines().length;
      totalLineCountRef.current = snapshotCount;
      setters.setTotalLineCount(snapshotCount);
      pendingLineCountRef.current = 0;
    }
    shouldFollow = handleSnapshotSuccess(previous, cancelled, streamingRef, setters.setStatus);
  } catch (error) {
    shouldFollow = handleSnapshotFailure(
      error,
      previous,
      cancelled,
      setters.setLoadError,
      setters.setLoaded,
      setters.setStatus,
    );
  }

  if (!shouldFollow || previous || cancelled()) {
    return;
  }

  openFollowSocket({
    namespace,
    podName,
    container,
    bufferSize,
    hasSnapshot,
    onSocket,
    handlers: {
      cancelled,
      hasSnapshot,
      streamingRef,
      statusRef,
      bufferRef,
      pauseBaseLineCountRef,
      pendingLineCountRef,
      totalLineCountRef,
      flushTimeout,
      publish,
      setStatus: setters.setStatus,
      setLoadError: setters.setLoadError,
      setLoaded: setters.setLoaded,
      setTotalLineCount: setters.setTotalLineCount,
    },
  });
};

const applyPauseResume = (
  streaming: boolean,
  status: PodLogStreamStatus,
  totalLineCount: number,
  pendingLineCount: number,
  pauseBaseLineCountRef: React.MutableRefObject<number | null>,
  setStatus: (status: PodLogStreamStatus) => void,
  publish: (updateData: boolean) => void,
): void => {
  if (!streaming && status === 'streaming') {
    setStatus('paused');
    pauseBaseLineCountRef.current = totalLineCount + pendingLineCount;
    return;
  }
  if (streaming && status === 'paused') {
    setStatus('streaming');
    pauseBaseLineCountRef.current = null;
    publish(true);
    return;
  }
  // Stream may have ended while paused with frozen UI content — publish the final buffer.
  if (streaming && status === 'eof') {
    pauseBaseLineCountRef.current = null;
    publish(true);
  }
};

/**
 * Load container logs consistent with Console Pod Logs:
 * 1) HTTP snapshot (raw text) so existing lines always appear
 * 2) WebSocket follow appending new lines (does not wipe the snapshot)
 */
export const usePodContainerLogs = (
  namespace?: string,
  podName?: string,
  container?: string,
  options: UsePodContainerLogsOptions = {},
): UsePodContainerLogsResult => {
  const { bufferSize = 1000, previous = false, streaming = true } = options;
  const [lines, setLines] = React.useState<string[]>([]);
  const [data, setData] = React.useState('');
  const [loaded, setLoaded] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string>();
  const [status, setStatus] = React.useState<PodLogStreamStatus>('loading');
  const [hasTruncated, setHasTruncated] = React.useState(false);
  const [totalLineCount, setTotalLineCount] = React.useState(0);
  const [reloadToken, setReloadToken] = React.useState(0);

  // Lazy init — avoid constructing a discarded LineBuffer on every render.
  const bufferRef = React.useRef<LineBuffer>(null as unknown as LineBuffer);
  if (!bufferRef.current) {
    bufferRef.current = new LineBuffer(bufferSize);
  }
  const statusRef = React.useRef<PodLogStreamStatus>(status);
  const streamingRef = React.useRef(streaming);
  const pauseBaseLineCountRef = React.useRef<number | null>(null);
  const pendingLineCountRef = React.useRef(0);
  const totalLineCountRef = React.useRef(0);

  statusRef.current = status;
  streamingRef.current = streaming;
  // Do not re-mirror totalLineCount into the ref here — the ref is the source of truth
  // (seeded on snapshot / effect reset and advanced in flushFromSocket).

  const refresh = React.useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  const publish = React.useCallback((updateData: boolean) => {
    setHasTruncated(bufferRef.current.getHasTruncated());
    // Freeze both rendered data and line list while paused so the banner stays put.
    // Only copy the buffer when it will actually be rendered — in unlimited mode the
    // copy grows with the whole log history, and a paused publish would discard it.
    if (updateData) {
      const nextLines = linesFromBuffer(bufferRef.current);
      setLines(nextLines);
      setData(nextLines.join('\n'));
    }
    setLoaded(true);
  }, []);

  const setters = React.useMemo<StreamSetters>(
    () => ({
      setLines,
      setData,
      setLoaded,
      setLoadError,
      setStatus,
      setHasTruncated,
      setTotalLineCount,
    }),
    [],
  );

  // Mirror Console: while paused, keep receiving but freeze rendered content.
  React.useEffect(() => {
    applyPauseResume(
      streaming,
      statusRef.current,
      totalLineCount,
      pendingLineCountRef.current,
      pauseBaseLineCountRef,
      setStatus,
      publish,
    );
  }, [streaming, totalLineCount, publish]);

  React.useEffect(() => {
    if (!namespace || !podName || !container) {
      resetStreamState(setters);
      return;
    }

    let cancelled = false;
    let socket: WebSocket | undefined;
    const flushTimeout: { current?: number } = {};
    const abortController = new AbortController();
    pauseBaseLineCountRef.current = null;
    pendingLineCountRef.current = 0;
    totalLineCountRef.current = 0;
    bufferRef.current = new LineBuffer(bufferSize);
    resetStreamState(setters);

    void startPodLogStream({
      namespace,
      podName,
      container,
      previous,
      bufferSize,
      signal: abortController.signal,
      cancelled: () => cancelled,
      streamingRef,
      statusRef,
      bufferRef,
      pauseBaseLineCountRef,
      pendingLineCountRef,
      totalLineCountRef,
      flushTimeout,
      publish,
      setters,
      onSocket: (nextSocket) => {
        socket = nextSocket;
      },
    });

    return () => {
      cancelled = true;
      abortController.abort();
      window.clearTimeout(flushTimeout.current);
      closeSocket(socket);
    };
    // Omit streaming — pause/resume must not tear down the socket.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namespace, podName, container, bufferSize, previous, reloadToken, publish, setters]);

  return {
    data,
    lines,
    loaded,
    loadError,
    status,
    linesBehind: linesBehindCount(status, totalLineCount, pauseBaseLineCountRef.current),
    hasTruncated,
    refresh,
  };
};
