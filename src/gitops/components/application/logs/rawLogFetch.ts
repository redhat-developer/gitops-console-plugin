import { consoleFetch } from '@openshift-console/dynamic-plugin-sdk';

export const formatLogBytes = (bytes: number): string => {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(2)} KiB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
};

export const errorToMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') {
    return '';
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: string }).message) || fallback;
  }
  return String(error) || fallback;
};

/** Blob concatenates its parts in order, so chunks need no contiguous copy. */
const openLogBlob = (parts: (ArrayBuffer | Uint8Array)[]): { url: string; size: number } => {
  const blob = new Blob(parts as BlobPart[], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  return { url, size: blob.size };
};

const readStreamToChunks = async (
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onProgress: (received: number) => void,
  maxBytes: number,
): Promise<Uint8Array[]> => {
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    received += value.length;
    if (received > maxBytes) {
      throw new Error(`The download exceeds the ${formatLogBytes(maxBytes)} processing limit.`);
    }
    chunks.push(value);
    onProgress(received);
  }
  return chunks;
};

export const RAW_LOG_MAX_BYTES = 100 * 1024 * 1024;

/** Fetch a pod log URL and open it as a text blob. */
export const fetchAndOpenRawLog = async (
  downloadURL: string,
  signal: AbortSignal,
  onProgress: (received: number) => void,
  maxBytes: number = RAW_LOG_MAX_BYTES,
): Promise<{ url: string; size: number }> => {
  const response = await consoleFetch(downloadURL, {
    method: 'GET',
    headers: { Accept: 'text/plain,*/*' },
    signal,
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `${response.status} ${response.statusText}`);
  }
  const reader = response.body?.getReader();
  if (!reader) {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      throw new Error(`The download exceeds the ${formatLogBytes(maxBytes)} processing limit.`);
    }
    return openLogBlob([buffer]);
  }
  return openLogBlob(await readStreamToChunks(reader, onProgress, maxBytes));
};
