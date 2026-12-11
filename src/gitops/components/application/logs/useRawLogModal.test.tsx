import * as React from 'react';
import { render, unmountComponentAtNode } from 'react-dom';
import { act } from 'react-dom/test-utils';

import { fetchAndOpenRawLog } from './rawLogFetch';
import { useRawLogModal, UseRawLogModalResult } from './useRawLogModal';

jest.mock('./rawLogFetch', () => ({
  fetchAndOpenRawLog: jest.fn(),
  errorToMessage: jest.requireActual('./rawLogFetch').errorToMessage,
}));

const mockFetchAndOpenRawLog = fetchAndOpenRawLog as jest.Mock;

const flushPromises = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

type MountArgs = {
  downloadURL?: string | null;
  fallbackError?: string;
};

const mountHook = ({
  downloadURL = '/api/log',
  fallbackError = 'download failed',
}: MountArgs = {}): {
  getResult: () => UseRawLogModalResult;
  unmount: () => void;
} => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  let result: UseRawLogModalResult | undefined;
  // null means "explicitly missing" (avoids JS default-arg treating undefined as "/api/log")
  const urlArg = downloadURL === null ? undefined : downloadURL;

  const Probe: React.FC = () => {
    result = useRawLogModal(urlArg, fallbackError);
    return null;
  };

  act(() => {
    render(<Probe />, host);
  });

  return {
    getResult: () => {
      if (!result) {
        throw new Error('hook did not render');
      }
      return result;
    },
    unmount: () => {
      act(() => {
        unmountComponentAtNode(host);
      });
      host.remove();
    },
  };
};

describe('useRawLogModal', () => {
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    mockFetchAndOpenRawLog.mockReset();
    URL.revokeObjectURL = jest.fn();
  });

  afterEach(() => {
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('opens, tracks progress, and stores the blob url on success', async () => {
    mockFetchAndOpenRawLog.mockImplementation(async (_url, _signal, progress) => {
      progress(12);
      return { url: 'blob:ready', size: 42 };
    });

    const { getResult, unmount } = mountHook();

    await act(async () => {
      await getResult().open();
    });

    expect(mockFetchAndOpenRawLog).toHaveBeenCalledWith(
      '/api/log',
      expect.any(AbortSignal),
      expect.any(Function),
    );
    expect(getResult()).toMatchObject({
      isOpen: true,
      isLoading: false,
      url: 'blob:ready',
      bytes: 42,
      error: undefined,
    });
    unmount();
  });

  it('does nothing when downloadURL is missing', async () => {
    const { getResult, unmount } = mountHook({ downloadURL: null });

    await act(async () => {
      await getResult().open();
    });

    expect(mockFetchAndOpenRawLog).not.toHaveBeenCalled();
    expect(getResult().isOpen).toBe(false);
    unmount();
  });

  it('surfaces non-abort errors', async () => {
    mockFetchAndOpenRawLog.mockRejectedValue(new Error('boom'));
    const { getResult, unmount } = mountHook();

    await act(async () => {
      await getResult().open();
    });

    expect(getResult()).toMatchObject({
      isOpen: true,
      isLoading: false,
      error: 'boom',
      url: undefined,
    });
    unmount();
  });

  it('ignores abort errors', async () => {
    mockFetchAndOpenRawLog.mockRejectedValue(
      Object.assign(new Error('aborted'), { name: 'AbortError' }),
    );
    const { getResult, unmount } = mountHook();

    await act(async () => {
      await getResult().open();
    });

    expect(getResult().error).toBeUndefined();
    expect(getResult().isLoading).toBe(false);
    unmount();
  });

  it('close aborts the in-flight download and clears state', async () => {
    const signals: AbortSignal[] = [];
    mockFetchAndOpenRawLog.mockImplementation(
      (_url, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signals.push(signal);
          signal.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        }),
    );

    const { getResult, unmount } = mountHook();

    let openPromise: Promise<void> = Promise.resolve();
    act(() => {
      openPromise = getResult().open();
    });
    expect(getResult().isLoading).toBe(true);
    expect(signals[0]?.aborted).toBe(false);

    act(() => {
      getResult().close();
    });

    await act(async () => {
      await openPromise;
    });

    expect(signals[0]?.aborted).toBe(true);
    expect(getResult()).toMatchObject({
      isOpen: false,
      isLoading: false,
      url: undefined,
      bytes: 0,
      error: undefined,
    });
    unmount();
  });

  it('revokes a stale blob when a newer open wins the race', async () => {
    const resolvers: Array<(value: { url: string; size: number }) => void> = [];
    mockFetchAndOpenRawLog.mockImplementation(
      () =>
        new Promise<{ url: string; size: number }>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const { getResult, unmount } = mountHook();

    act(() => {
      void getResult().open();
    });
    act(() => {
      void getResult().open();
    });
    expect(resolvers).toHaveLength(2);

    await act(async () => {
      resolvers[0]({ url: 'blob:stale', size: 1 });
      await Promise.resolve();
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:stale');
    expect(getResult().url).toBeUndefined();

    await act(async () => {
      resolvers[1]({ url: 'blob:fresh', size: 9 });
      await Promise.resolve();
    });
    expect(getResult()).toMatchObject({
      url: 'blob:fresh',
      bytes: 9,
      isLoading: false,
    });
    unmount();
  });

  it('aborts on unmount', async () => {
    const signals: AbortSignal[] = [];
    mockFetchAndOpenRawLog.mockImplementation(
      (_url, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signals.push(signal);
          signal.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        }),
    );

    const { getResult, unmount } = mountHook();
    act(() => {
      void getResult().open();
    });
    expect(signals[0]?.aborted).toBe(false);

    unmount();
    await flushPromises();
    expect(signals[0]?.aborted).toBe(true);
  });
});
