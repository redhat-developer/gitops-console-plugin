import { TextDecoder as NodeTextDecoder } from 'util';

import * as React from 'react';
import { render, unmountComponentAtNode } from 'react-dom';
import { act } from 'react-dom/test-utils';

import { consoleFetch } from '@openshift-console/dynamic-plugin-sdk';

import {
  usePodContainerLogs,
  UsePodContainerLogsOptions,
  UsePodContainerLogsResult,
} from './usePodContainerLogs';

jest.mock('@openshift-console/dynamic-plugin-sdk', () => ({
  consoleFetch: jest.fn(),
}));

const mockConsoleFetch = consoleFetch as jest.Mock;

type HookProps = {
  namespace?: string;
  podName?: string;
  container?: string;
  options?: UsePodContainerLogsOptions;
};

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  url: string;
  readyState = 0;
  onopen: ((ev?: Event) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: ((ev?: Event) => void) | null = null;
  onclose: ((ev?: Event) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  close = jest.fn(() => {
    this.readyState = 3;
  });

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  sendMessage(data: string) {
    this.onmessage?.({ data });
  }

  closeFromServer() {
    this.readyState = 3;
    this.onclose?.();
  }
}

const flushPromises = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

const advanceFlushTimer = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
};

const okTextResponse = (text: string) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  text: async () => text,
});

const abortError = () => Object.assign(new Error('Aborted'), { name: 'AbortError' });

const mountHook = (
  props: HookProps,
): {
  getResult: () => UsePodContainerLogsResult;
  rerender: (next: HookProps) => void;
  unmount: () => void;
} => {
  const container = document.createElement('div');
  let result: UsePodContainerLogsResult | undefined;
  let current = props;

  const Probe: React.FC = () => {
    result = usePodContainerLogs(
      current.namespace,
      current.podName,
      current.container,
      current.options,
    );
    return null;
  };

  act(() => {
    render(<Probe />, container);
  });

  return {
    getResult: () => {
      if (!result) {
        throw new Error('hook did not render');
      }
      return result;
    },
    rerender: (next) => {
      current = next;
      act(() => {
        render(<Probe />, container);
      });
    },
    unmount: () => {
      unmountComponentAtNode(container);
    },
  };
};

describe('usePodContainerLogs', () => {
  const originalWebSocket = global.WebSocket;

  beforeAll(() => {
    if (typeof global.TextDecoder === 'undefined') {
      (global as { TextDecoder: typeof TextDecoder }).TextDecoder =
        NodeTextDecoder as unknown as typeof TextDecoder;
    }
  });

  beforeEach(() => {
    MockWebSocket.instances = [];
    (global as { WebSocket: typeof WebSocket }).WebSocket =
      MockWebSocket as unknown as typeof WebSocket;
    mockConsoleFetch.mockReset();
    window.SERVER_FLAGS = { basePath: '/' };
  });

  afterEach(() => {
    (global as { WebSocket: typeof WebSocket }).WebSocket = originalWebSocket;
  });

  it('seeds rendered data from the HTTP snapshot then opens a follow socket', async () => {
    mockConsoleFetch.mockResolvedValue(okTextResponse('alpha\nbeta\n'));

    const hook = mountHook({
      namespace: 'demo',
      podName: 'app-1',
      container: 'main',
      options: { streaming: true, bufferSize: 1000 },
    });

    await flushPromises();

    expect(hook.getResult().data).toBe('alpha\nbeta');
    expect(hook.getResult().lines).toEqual(['alpha', 'beta']);
    expect(MockWebSocket.instances).toHaveLength(1);

    act(() => {
      MockWebSocket.instances[0].open();
    });
    await flushPromises();

    expect(hook.getResult().status).toBe('streaming');
    expect(MockWebSocket.instances[0].url).toContain('tailLines=0');
    expect(MockWebSocket.instances[0].url).toContain('follow=true');

    hook.unmount();
  });

  it('publishes buffered lines when the socket closes while paused', async () => {
    mockConsoleFetch.mockResolvedValue(okTextResponse('seed\n'));

    const hook = mountHook({
      namespace: 'demo',
      podName: 'app-1',
      container: 'main',
      options: { streaming: true, bufferSize: 1000 },
    });
    await flushPromises();

    act(() => {
      MockWebSocket.instances[0].open();
    });
    await flushPromises();
    expect(hook.getResult().status).toBe('streaming');
    expect(hook.getResult().data).toBe('seed');

    // Pause — keep the socket open but freeze rendered content.
    hook.rerender({
      namespace: 'demo',
      podName: 'app-1',
      container: 'main',
      options: { streaming: false, bufferSize: 1000 },
    });
    await flushPromises();
    expect(hook.getResult().status).toBe('paused');

    act(() => {
      MockWebSocket.instances[0].sendMessage('after-pause\n');
    });
    await advanceFlushTimer();

    // While paused, data stays frozen at the pause point.
    expect(hook.getResult().data).toBe('seed');
    expect(hook.getResult().status).toBe('paused');
    expect(hook.getResult().linesBehind).toBeGreaterThan(0);

    // Socket ends while paused — must publish the full buffer (no dead end).
    act(() => {
      MockWebSocket.instances[0].closeFromServer();
    });
    await flushPromises();

    expect(hook.getResult().status).toBe('eof');
    expect(hook.getResult().data).toContain('after-pause');
    expect(hook.getResult().linesBehind).toBe(0);

    hook.unmount();
  });

  it('aborts an in-flight snapshot when the pod selection changes', async () => {
    const pending: {
      signal: AbortSignal;
      resolve: (value: ReturnType<typeof okTextResponse>) => void;
      reject: (reason?: unknown) => void;
    }[] = [];

    mockConsoleFetch.mockImplementation((_url: string, init?: { signal?: AbortSignal }) => {
      const signal = init?.signal;
      return new Promise((resolve, reject) => {
        if (!signal) {
          reject(new Error('expected AbortSignal'));
          return;
        }
        if (signal.aborted) {
          reject(abortError());
          return;
        }
        const onAbort = () => {
          signal.removeEventListener('abort', onAbort);
          reject(abortError());
        };
        signal.addEventListener('abort', onAbort);
        pending.push({
          signal,
          resolve: (value) => {
            signal.removeEventListener('abort', onAbort);
            resolve(value);
          },
          reject,
        });
      });
    });

    const hook = mountHook({
      namespace: 'demo',
      podName: 'pod-a',
      container: 'main',
      options: { streaming: true, bufferSize: null },
    });
    await flushPromises();
    expect(pending).toHaveLength(1);
    const first = pending[0];

    // Switch pods before the first full-log snapshot finishes.
    hook.rerender({
      namespace: 'demo',
      podName: 'pod-b',
      container: 'main',
      options: { streaming: true, bufferSize: null },
    });
    await flushPromises();

    expect(first.signal.aborted).toBe(true);
    expect(pending).toHaveLength(2);

    pending[1].resolve(okTextResponse('from-pod-b\n'));
    await flushPromises();

    expect(hook.getResult().data).toBe('from-pod-b');
    expect(hook.getResult().loadError).toBeUndefined();

    hook.unmount();
  });

  it('closes the existing follow socket when the pod selection changes', async () => {
    mockConsoleFetch.mockResolvedValue(okTextResponse('seed\n'));

    const hook = mountHook({
      namespace: 'demo',
      podName: 'pod-a',
      container: 'main',
      options: { streaming: true, bufferSize: 1000 },
    });
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(1);

    act(() => {
      MockWebSocket.instances[0].open();
    });
    await flushPromises();
    expect(hook.getResult().status).toBe('streaming');

    hook.rerender({
      namespace: 'demo',
      podName: 'pod-b',
      container: 'main',
      options: { streaming: true, bufferSize: 1000 },
    });
    await flushPromises();

    expect(MockWebSocket.instances[0].close).toHaveBeenCalled();
    expect(MockWebSocket.instances.length).toBeGreaterThanOrEqual(2);

    hook.unmount();
  });

  it('passes tailLines=null for unlimited snapshots so the URL omits the default 1000', async () => {
    mockConsoleFetch.mockResolvedValue(okTextResponse('full\n'));

    const hook = mountHook({
      namespace: 'demo',
      podName: 'app-1',
      container: 'main',
      options: { streaming: false, previous: true, bufferSize: null },
    });
    await flushPromises();

    expect(mockConsoleFetch).toHaveBeenCalled();
    const requestedUrl = String(mockConsoleFetch.mock.calls[0][0]);
    expect(requestedUrl).not.toContain('tailLines=');
    expect(hook.getResult().status).toBe('eof');
    expect(hook.getResult().data).toBe('full');

    hook.unmount();
  });
});
