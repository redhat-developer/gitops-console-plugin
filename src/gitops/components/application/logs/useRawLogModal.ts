import * as React from 'react';

import { errorToMessage, fetchAndOpenRawLog } from './rawLogFetch';

export type UseRawLogModalResult = {
  isOpen: boolean;
  isLoading: boolean;
  error?: string;
  url?: string;
  bytes: number;
  open: (event?: React.MouseEvent) => Promise<void>;
  close: () => void;
};

export const useRawLogModal = (
  downloadURL: string | undefined,
  fallbackError: string,
): UseRawLogModalResult => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const [url, setUrl] = React.useState<string>();
  const [bytes, setBytes] = React.useState(0);
  const abortRef = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [url]);

  // Abort any in-flight fetch if the Logs tab unmounts mid-download.
  React.useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const close = React.useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsOpen(false);
    setIsLoading(false);
    setError(undefined);
    if (url) {
      URL.revokeObjectURL(url);
      setUrl(undefined);
    }
    setBytes(0);
  }, [url]);

  const open = React.useCallback(
    async (event?: React.MouseEvent) => {
      event?.preventDefault();
      if (!downloadURL) {
        return;
      }
      abortRef.current?.abort();
      const abortController = new AbortController();
      abortRef.current = abortController;
      setIsOpen(true);
      setIsLoading(true);
      setError(undefined);
      setBytes(0);
      if (url) {
        URL.revokeObjectURL(url);
        setUrl(undefined);
      }
      try {
        const result = await fetchAndOpenRawLog(downloadURL, abortController.signal, (received) => {
          if (abortRef.current === abortController) {
            setBytes(received);
          }
        });
        if (abortRef.current !== abortController) {
          URL.revokeObjectURL(result.url);
          return;
        }
        setBytes(result.size);
        setUrl(result.url);
      } catch (err) {
        if (abortRef.current !== abortController) {
          return;
        }
        const message = errorToMessage(err, fallbackError);
        if (message) {
          setError(message);
        }
      } finally {
        if (abortRef.current === abortController) {
          abortRef.current = null;
          setIsLoading(false);
        }
      }
    },
    [downloadURL, fallbackError, url],
  );

  return { isOpen, isLoading, error, url, bytes, open, close };
};
