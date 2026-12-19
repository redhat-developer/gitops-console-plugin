import * as React from 'react';
import { render, unmountComponentAtNode } from 'react-dom';
import { act } from 'react-dom/test-utils';

import { useLogViewerPaneHeight } from './useLogViewerPaneHeight';

const stubRect = (el: Element, rect: Partial<DOMRect>) => {
  jest.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
    toJSON: () => ({}),
    ...rect,
  } as DOMRect);
};

type MountOptions = {
  remeasureKey?: string | number | boolean;
  withTab?: boolean;
  withFixedUi?: boolean;
};

const mountHook = ({ remeasureKey = 'a', withTab = true, withFixedUi = true }: MountOptions = {}): {
  getHeight: () => number;
  root: HTMLDivElement;
  tab: HTMLDivElement | null;
  setRemeasureKey: (key: string | number | boolean) => void;
  unmount: () => void;
} => {
  const host = document.createElement('div');
  document.body.appendChild(host);

  let height = 0;
  let currentKey = remeasureKey;
  let rootEl: HTMLDivElement | null = null;
  let tabEl: HTMLDivElement | null = null;

  const Probe: React.FC = () => {
    const rootRef = React.useRef<HTMLDivElement>(null);
    height = useLogViewerPaneHeight(rootRef, currentKey);
    return (
      <div
        className={withTab ? 'gitops-application-logs-tab' : undefined}
        ref={(node) => {
          tabEl = node;
        }}
      >
        <div className="gitops-application-logs" ref={rootRef}>
          <div className="pf-v6-c-log-viewer">
            {withFixedUi && (
              <>
                <div className="pf-v6-c-log-viewer__header" />
                <div className="log-window__header" />
                <div className="log-window__footer" />
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  act(() => {
    render(<Probe />, host);
  });

  rootEl = host.querySelector('.gitops-application-logs');
  if (!rootEl) {
    throw new Error('root did not render');
  }

  stubRect(withTab && tabEl ? tabEl : rootEl, { top: 200 });
  if (withFixedUi) {
    const toolbar = rootEl.querySelector('.pf-v6-c-log-viewer__header');
    const banner = rootEl.querySelector('.log-window__header');
    const footer = rootEl.querySelector('.log-window__footer');
    if (toolbar) stubRect(toolbar, { height: 40 });
    if (banner) stubRect(banner, { height: 20 });
    if (footer) stubRect(footer, { height: 10 });
  }

  const rerender = () => {
    act(() => {
      render(<Probe />, host);
    });
  };

  // Re-run layout effect measure after stubs are in place.
  act(() => {
    currentKey = `${String(currentKey)}-measure`;
    rerender();
  });

  return {
    getHeight: () => height,
    root: rootEl,
    tab: tabEl,
    setRemeasureKey: (key) => {
      currentKey = key;
      rerender();
    },
    unmount: () => {
      unmountComponentAtNode(host);
      host.remove();
    },
  };
};

describe('useLogViewerPaneHeight', () => {
  const originalInnerHeight = window.innerHeight;
  const originalFullscreenElement = Object.getOwnPropertyDescriptor(
    Document.prototype,
    'fullscreenElement',
  );
  let fullscreenElement: Element | null = null;

  beforeEach(() => {
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: 1000,
    });
    fullscreenElement = null;
    Object.defineProperty(Document.prototype, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: originalInnerHeight,
    });
    if (originalFullscreenElement) {
      Object.defineProperty(Document.prototype, 'fullscreenElement', originalFullscreenElement);
    }
  });

  it('sizes the pane from viewport space minus fixed UI', () => {
    // remaining = 1000 - 200 - 16 = 784; main = 784 - (40+20+10) = 714
    const { getHeight, root, tab, unmount } = mountHook();

    expect(root.style.height).toBe('784px');
    expect(tab?.style.height).toBe('784px');
    expect(getHeight()).toBe(714);
    unmount();
  });

  it('sizes without a tab wrapper when the class is absent', () => {
    const { getHeight, root, tab, unmount } = mountHook({ withTab: false, withFixedUi: false });

    expect(tab?.className).toBe('');
    expect(root.style.height).toBe('784px');
    expect(getHeight()).toBe(784);
    unmount();
  });

  it('does not overwrite sizes while Expand is active', () => {
    const { getHeight, root, setRemeasureKey, unmount } = mountHook({ withFixedUi: false });
    expect(root.style.height).toBe('784px');
    const heightBefore = getHeight();

    root.style.height = '333px';
    fullscreenElement = root;

    act(() => {
      setRemeasureKey('fullscreen');
    });

    expect(root.style.height).toBe('333px');
    expect(getHeight()).toBe(heightBefore);
    unmount();
  });

  it('clamps remaining height to at least 120px', () => {
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: 250,
    });
    // remaining = max(120, 250 - 200 - 16) = 120; main = 120 - 0 = 120
    const { getHeight, root, unmount } = mountHook({ withFixedUi: false });

    expect(root.style.height).toBe('120px');
    expect(getHeight()).toBe(120);
    unmount();
  });
});
