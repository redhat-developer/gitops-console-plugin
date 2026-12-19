import { TextDecoder as NodeTextDecoder } from 'util';

import { createPodLogFrameDecoder, decodePodLogFrame, getPodLogURL } from './podLogURL';

const toBase64 = (bytes: Uint8Array): string =>
  window.btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

beforeAll(() => {
  if (typeof global.TextDecoder === 'undefined') {
    (global as { TextDecoder: typeof TextDecoder }).TextDecoder =
      NodeTextDecoder as unknown as typeof TextDecoder;
  }
});

describe('getPodLogURL', () => {
  const originalFlags = window.SERVER_FLAGS;

  afterEach(() => {
    window.SERVER_FLAGS = originalFlags;
  });

  it('builds a console-proxied pod log URL with container and tailLines', () => {
    window.SERVER_FLAGS = { basePath: '/' };
    expect(
      getPodLogURL({
        namespace: 'demo',
        podName: 'app-2-abc',
        container: 'nginx',
        tailLines: 500,
      }),
    ).toBe(
      '/api/kubernetes/api/v1/namespaces/demo/pods/app-2-abc/log?container=nginx&tailLines=500',
    );
  });

  it('encodes namespace and pod name and honors previous/timestamps', () => {
    window.SERVER_FLAGS = { basePath: '/console/' };
    expect(
      getPodLogURL({
        namespace: 'my ns',
        podName: 'pod/name',
        container: 'c1',
        previous: true,
        timestamps: true,
      }),
    ).toBe(
      '/console/api/kubernetes/api/v1/namespaces/my%20ns/pods/pod%2Fname/log?container=c1&tailLines=1000&previous=true&timestamps=true',
    );
  });

  it('omits tailLines when requesting the full log', () => {
    window.SERVER_FLAGS = { basePath: '/' };
    expect(
      getPodLogURL({
        namespace: 'demo',
        podName: 'app-2-abc',
        container: 'nginx',
        tailLines: null,
      }),
    ).toBe('/api/kubernetes/api/v1/namespaces/demo/pods/app-2-abc/log?container=nginx');
  });

  it('still omits tailLines when options explicitly pass null via spread', () => {
    window.SERVER_FLAGS = { basePath: '/' };
    const unlimited = { tailLines: null as number | null };
    expect(
      getPodLogURL({
        namespace: 'demo',
        podName: 'app-2-abc',
        container: 'nginx',
        ...unlimited,
      }),
    ).toBe('/api/kubernetes/api/v1/namespaces/demo/pods/app-2-abc/log?container=nginx');
  });

  it('includes follow for streaming URLs', () => {
    window.SERVER_FLAGS = { basePath: '/' };
    expect(
      getPodLogURL({
        namespace: 'demo',
        podName: 'app-2-abc',
        container: 'nginx',
        follow: true,
      }),
    ).toBe(
      '/api/kubernetes/api/v1/namespaces/demo/pods/app-2-abc/log?container=nginx&tailLines=1000&follow=true',
    );
  });
});

describe('pod log frame decoding', () => {
  it('decodes a complete base64 frame', () => {
    const encoded = toBase64(Uint8Array.from([104, 101, 108, 108, 111, 10])); // hello\n
    expect(decodePodLogFrame(encoded)).toBe('hello\n');
  });

  it('preserves multi-byte UTF-8 split across frames', () => {
    // Euro sign € is UTF-8 bytes e2 82 ac — split mid-character across frames.
    const bytes = Uint8Array.from([0xe2, 0x82, 0xac]);
    const decode = createPodLogFrameDecoder();
    const first = decode(toBase64(bytes.slice(0, 2)));
    const second = decode(toBase64(bytes.slice(2)));
    expect(`${first}${second}`).toBe('€');
  });
});
