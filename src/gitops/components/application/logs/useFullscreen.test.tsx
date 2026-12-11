import * as React from 'react';
import { render, unmountComponentAtNode } from 'react-dom';
import { act } from 'react-dom/test-utils';

import { useFullscreen } from './useFullscreen';

type HookResult = [React.RefObject<HTMLDivElement>, () => void, boolean, boolean];

const mountHook = (): {
  getResult: () => HookResult;
  target: HTMLDivElement;
  unmount: () => void;
} => {
  const host = document.createElement('div');
  document.body.appendChild(host);

  let result: HookResult | undefined;
  let target: HTMLDivElement | null = null;

  const Probe: React.FC = () => {
    const [ref, toggle, isFullscreen, canUseFullScreen] = useFullscreen<HTMLDivElement>();
    result = [ref, toggle, isFullscreen, canUseFullScreen];
    return <div ref={ref} data-testid="fullscreen-target" />;
  };

  act(() => {
    render(<Probe />, host);
  });

  target = host.querySelector('[data-testid="fullscreen-target"]');
  if (!result || !target) {
    throw new Error('hook did not render');
  }

  return {
    getResult: () => {
      if (!result) {
        throw new Error('hook did not render');
      }
      return result;
    },
    target,
    unmount: () => {
      unmountComponentAtNode(host);
      host.remove();
    },
  };
};

describe('useFullscreen', () => {
  const originalFullscreenEnabled = Object.getOwnPropertyDescriptor(
    Document.prototype,
    'fullscreenEnabled',
  );
  const originalFullscreenElement = Object.getOwnPropertyDescriptor(
    Document.prototype,
    'fullscreenElement',
  );
  const originalExitFullscreen = Document.prototype.exitFullscreen;

  let fullscreenElement: Element | null = null;
  let requestFullscreen: jest.Mock;
  let exitFullscreen: jest.Mock;

  beforeEach(() => {
    fullscreenElement = null;
    requestFullscreen = jest.fn().mockResolvedValue(undefined);
    exitFullscreen = jest.fn().mockResolvedValue(undefined);

    Object.defineProperty(Document.prototype, 'fullscreenEnabled', {
      configurable: true,
      get: () => true,
    });
    Object.defineProperty(Document.prototype, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    });
    Document.prototype.exitFullscreen = exitFullscreen;
    HTMLElement.prototype.requestFullscreen = requestFullscreen;
  });

  afterEach(() => {
    if (originalFullscreenEnabled) {
      Object.defineProperty(Document.prototype, 'fullscreenEnabled', originalFullscreenEnabled);
    }
    if (originalFullscreenElement) {
      Object.defineProperty(Document.prototype, 'fullscreenElement', originalFullscreenElement);
    }
    Document.prototype.exitFullscreen = originalExitFullscreen;
    // jsdom may not define requestFullscreen; delete our mock.
    delete (HTMLElement.prototype as { requestFullscreen?: unknown }).requestFullscreen;
  });

  it('reports fullscreen support from document.fullscreenEnabled', () => {
    const { getResult, unmount } = mountHook();
    expect(getResult()[3]).toBe(true);
    unmount();

    Object.defineProperty(Document.prototype, 'fullscreenEnabled', {
      configurable: true,
      get: () => false,
    });
    const again = mountHook();
    expect(again.getResult()[3]).toBe(false);
    again.unmount();
  });

  it('requests fullscreen when none is active', () => {
    const { getResult, target, unmount } = mountHook();

    act(() => {
      getResult()[1]();
    });

    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(requestFullscreen.mock.instances[0]).toBe(target);
    expect(exitFullscreen).not.toHaveBeenCalled();
    unmount();
  });

  it('exits fullscreen when an element is already fullscreen', () => {
    const { getResult, target, unmount } = mountHook();
    fullscreenElement = target;

    act(() => {
      getResult()[1]();
    });

    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(requestFullscreen).not.toHaveBeenCalled();
    unmount();
  });

  it('updates isFullscreen on fullscreenchange', () => {
    const { getResult, target, unmount } = mountHook();
    expect(getResult()[2]).toBe(false);

    act(() => {
      fullscreenElement = target;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(getResult()[2]).toBe(true);

    act(() => {
      fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(getResult()[2]).toBe(false);
    unmount();
  });

  it('no-ops toggle when the ref is unset', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    let toggle: (() => void) | undefined;

    const Probe: React.FC = () => {
      const [, nextToggle] = useFullscreen<HTMLDivElement>();
      toggle = nextToggle;
      return null;
    };

    act(() => {
      render(<Probe />, host);
    });

    act(() => {
      toggle?.();
    });

    expect(requestFullscreen).not.toHaveBeenCalled();
    expect(exitFullscreen).not.toHaveBeenCalled();
    unmountComponentAtNode(host);
    host.remove();
  });
});
