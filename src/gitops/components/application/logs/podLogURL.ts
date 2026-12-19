export type PodLogURLOptions = {
  namespace: string;
  podName: string;
  container: string;
  /** Omit or null to request the full log (no tailLines query param). */
  tailLines?: number | null;
  previous?: boolean;
  timestamps?: boolean;
  follow?: boolean;
};

declare global {
  interface Window {
    SERVER_FLAGS?: { basePath?: string; kubeAPIServerURL?: string };
  }
}

/** Build the Console-proxied Kubernetes pod log path/URL (HTTP or WebSocket path). */
export const getPodLogURL = ({
  namespace,
  podName,
  container,
  tailLines = 1000,
  previous,
  timestamps,
  follow,
}: PodLogURLOptions): string => {
  const basePath = window.SERVER_FLAGS?.basePath || '/';
  const params = new URLSearchParams();
  params.set('container', container || '');
  if (tailLines != null) {
    params.set('tailLines', String(tailLines));
  }
  if (previous) {
    params.set('previous', 'true');
  }
  if (timestamps) {
    params.set('timestamps', 'true');
  }
  if (follow) {
    params.set('follow', 'true');
  }
  return `${basePath}api/kubernetes/api/v1/namespaces/${encodeURIComponent(
    namespace,
  )}/pods/${encodeURIComponent(podName)}/log?${params.toString()}`;
};

export const getPodLogWebSocketURL = (options: PodLogURLOptions): string => {
  const path = getPodLogURL({ ...options, follow: true });
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${path}`;
};

const decodeBase64Frame = (message: string, decoder: TextDecoder, stream: boolean): string => {
  try {
    const binary = window.atob(message);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return decoder.decode(bytes, { stream });
  } catch {
    return message;
  }
};

/**
 * Decode a single Kubernetes log WebSocket frame (non-streaming).
 * Prefer {@link createPodLogFrameDecoder} for live sockets so multi-byte UTF-8
 * that straddles frame boundaries is preserved.
 */
export const decodePodLogFrame = (message: string): string =>
  decodeBase64Frame(message, new TextDecoder(), false);

/**
 * Stateful decoder for a WebSocket log session (`base64.binary.k8s.io`).
 * Reuses one TextDecoder with `{ stream: true }` across frames.
 */
export const createPodLogFrameDecoder = (): ((message: string) => string) => {
  const decoder = new TextDecoder();
  return (message: string) => decodeBase64Frame(message, decoder, true);
};
