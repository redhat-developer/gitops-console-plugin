import * as React from 'react';

/**
 * Native Fullscreen API hook — consistent with Console
 * `@console/shared/src/hooks/useFullscreen`.
 *
 * Returns [ref, toggle, isFullscreen, canUseFullScreen].
 */
export const useFullscreen = <T extends HTMLElement = HTMLDivElement>(): [
  React.RefObject<T>,
  () => void,
  boolean,
  boolean,
] => {
  const fullscreenRef = React.useRef<T>(null);
  const canUseFullScreen = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  React.useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = React.useCallback(() => {
    if (!fullscreenRef.current) {
      return;
    }
    if (!document.fullscreenElement) {
      void fullscreenRef.current.requestFullscreen().catch(() => undefined);
    } else {
      void document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  return [fullscreenRef, toggleFullscreen, isFullscreen, canUseFullScreen];
};
