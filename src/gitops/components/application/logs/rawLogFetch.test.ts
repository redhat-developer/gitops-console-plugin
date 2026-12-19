import { TextEncoder as NodeTextEncoder } from 'util';

import { consoleFetch } from '@openshift-console/dynamic-plugin-sdk';

import {
  errorToMessage,
  fetchAndOpenRawLog,
  formatLogBytes,
  RAW_LOG_MAX_BYTES,
} from './rawLogFetch';

jest.mock('@openshift-console/dynamic-plugin-sdk', () => ({
  consoleFetch: jest.fn(),
}));

const mockConsoleFetch = consoleFetch as jest.Mock;

if (typeof global.TextEncoder === 'undefined') {
  (global as { TextEncoder: typeof TextEncoder }).TextEncoder =
    NodeTextEncoder as unknown as typeof TextEncoder;
}

const encoder = new TextEncoder();

const streamResponse = (chunks: Uint8Array[], ok = true, status = 200, statusText = 'OK') => {
  let index = 0;
  return {
    ok,
    status,
    statusText,
    text: jest.fn(async () => ''),
    arrayBuffer: jest.fn(async () => new ArrayBuffer(0)),
    body: {
      getReader: () => ({
        read: jest.fn(async () => {
          if (index >= chunks.length) {
            return { done: true, value: undefined };
          }
          const value = chunks[index];
          index += 1;
          return { done: false, value };
        }),
      }),
    },
  };
};

const arrayBufferResponse = (bytes: Uint8Array, ok = true) => ({
  ok,
  status: ok ? 200 : 500,
  statusText: ok ? 'OK' : 'Internal Server Error',
  text: jest.fn(async () => ''),
  arrayBuffer: jest.fn(async () =>
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  ),
  body: null,
});

describe('rawLogFetch', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalOpen = window.open;

  beforeEach(() => {
    mockConsoleFetch.mockReset();
    URL.createObjectURL = jest.fn(() => 'blob:log');
    window.open = jest.fn();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    window.open = originalOpen;
  });

  describe('formatLogBytes', () => {
    it('formats bytes, kibibytes, and mebibytes', () => {
      expect(formatLogBytes(0)).toBe('0 B');
      expect(formatLogBytes(512)).toBe('512 B');
      expect(formatLogBytes(1024)).toBe('1.00 KiB');
      expect(formatLogBytes(1536)).toBe('1.50 KiB');
      expect(formatLogBytes(1024 * 1024)).toBe('1.00 MiB');
      expect(formatLogBytes(6.28 * 1024 * 1024)).toBe('6.28 MiB');
    });
  });

  describe('errorToMessage', () => {
    it('returns empty string for AbortError', () => {
      expect(errorToMessage({ name: 'AbortError', message: 'aborted' }, 'fallback')).toBe('');
    });

    it('prefers error.message when present', () => {
      expect(errorToMessage(new Error('boom'), 'fallback')).toBe('boom');
    });

    it('falls back when message is empty', () => {
      expect(errorToMessage({ message: '' }, 'fallback')).toBe('fallback');
    });

    it('stringifies non-object errors', () => {
      expect(errorToMessage('plain failure', 'fallback')).toBe('plain failure');
    });
  });

  describe('fetchAndOpenRawLog', () => {
    it('streams chunks, reports progress, and opens a text blob', async () => {
      const progress: number[] = [];
      mockConsoleFetch.mockResolvedValue(
        streamResponse([encoder.encode('hello '), encoder.encode('world')]),
      );

      const result = await fetchAndOpenRawLog(
        '/api/log',
        new AbortController().signal,
        (received) => progress.push(received),
      );

      expect(mockConsoleFetch).toHaveBeenCalledWith('/api/log', {
        method: 'GET',
        headers: { Accept: 'text/plain,*/*' },
        signal: expect.any(AbortSignal),
      });
      expect(progress).toEqual([6, 11]);
      expect(URL.createObjectURL).toHaveBeenCalled();
      expect(window.open).toHaveBeenCalledWith('blob:log', '_blank', 'noopener,noreferrer');
      expect(result).toEqual({ url: 'blob:log', size: 11 });
    });

    it('falls back to arrayBuffer when the response has no body reader', async () => {
      mockConsoleFetch.mockResolvedValue(arrayBufferResponse(encoder.encode('fallback-log')));

      const result = await fetchAndOpenRawLog('/api/log', new AbortController().signal, jest.fn());

      expect(result).toEqual({ url: 'blob:log', size: 12 });
      expect(window.open).toHaveBeenCalledWith('blob:log', '_blank', 'noopener,noreferrer');
    });

    it('throws with response text when the request fails', async () => {
      mockConsoleFetch.mockResolvedValue({
        ok: false,
        status: 403,
        statusText: 'Forbidden',
        text: jest.fn(async () => 'access denied'),
        body: null,
      });

      await expect(
        fetchAndOpenRawLog('/api/log', new AbortController().signal, jest.fn()),
      ).rejects.toThrow('access denied');
    });

    it('throws a status fallback when the failed response has no body text', async () => {
      mockConsoleFetch.mockResolvedValue({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        text: jest.fn(async () => ''),
        body: null,
      });

      await expect(
        fetchAndOpenRawLog('/api/log', new AbortController().signal, jest.fn()),
      ).rejects.toThrow('502 Bad Gateway');
    });

    it('rejects streamed downloads that exceed maxBytes', async () => {
      mockConsoleFetch.mockResolvedValue(streamResponse([encoder.encode('abcdef')]));

      await expect(
        fetchAndOpenRawLog('/api/log', new AbortController().signal, jest.fn(), 4),
      ).rejects.toThrow('The download exceeds the 4 B processing limit.');
    });

    it('rejects arrayBuffer downloads that exceed maxBytes', async () => {
      mockConsoleFetch.mockResolvedValue(arrayBufferResponse(encoder.encode('too-big')));

      await expect(
        fetchAndOpenRawLog('/api/log', new AbortController().signal, jest.fn(), 3),
      ).rejects.toThrow('The download exceeds the 3 B processing limit.');
    });

    it('defaults the processing limit to 100 MiB', () => {
      expect(RAW_LOG_MAX_BYTES).toBe(100 * 1024 * 1024);
    });
  });
});
