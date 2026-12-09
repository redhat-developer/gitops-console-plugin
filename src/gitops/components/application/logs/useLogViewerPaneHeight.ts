import * as React from 'react';

/** Height of toolbar, banner, and footer — UI around the scrollable log body. */
const measureFixedUiHeight = (root: HTMLElement): number => {
  const viewer = root.querySelector('.pf-v6-c-log-viewer') as HTMLElement | null;
  if (!viewer) {
    return 0;
  }
  const toolbar = viewer.querySelector('.pf-v6-c-log-viewer__header');
  const banner = viewer.querySelector('.log-window__header');
  const footer = viewer.querySelector('.log-window__footer');
  return (
    (toolbar?.getBoundingClientRect().height || 0) +
    (banner?.getBoundingClientRect().height || 0) +
    (footer?.getBoundingClientRect().height || 0)
  );
};

/** Pixel height for the in-page LogViewer main pane (not used while Expand is active). */
export const useLogViewerPaneHeight = (
  rootRef: React.RefObject<HTMLElement>,
  remeasureKey: string | number | boolean,
): number => {
  const [mainHeight, setMainHeight] = React.useState(() =>
    typeof window !== 'undefined' ? Math.max(200, window.innerHeight - 360) : 400,
  );

  React.useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return undefined;
    }
    let raf = 0;
    let lastRemaining = -1;
    let lastMain = -1;

    const measure = () => {
      if (document.fullscreenElement) {
        return;
      }

      const tab = root.closest('.gitops-application-logs-tab') as HTMLElement | null;
      const top = (tab || root).getBoundingClientRect().top;
      const remaining = Math.max(120, Math.floor(window.innerHeight - top - 16));
      if (remaining !== lastRemaining) {
        lastRemaining = remaining;
        if (tab) {
          tab.style.height = `${remaining}px`;
          tab.style.maxHeight = `${remaining}px`;
        }
        root.style.height = `${remaining}px`;
        root.style.maxHeight = '';
        root.style.width = '';
      }

      const next = Math.max(100, Math.floor(remaining - measureFixedUiHeight(root)));
      if (next !== lastMain) {
        lastMain = next;
        setMainHeight(next);
      }
    };

    const schedule = () => {
      if (raf) {
        return;
      }
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    };

    measure();
    const t1 = window.setTimeout(schedule, 100);
    const t2 = window.setTimeout(schedule, 500);
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    document.addEventListener('fullscreenchange', schedule);
    return () => {
      if (raf) {
        window.cancelAnimationFrame(raf);
      }
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      document.removeEventListener('fullscreenchange', schedule);
    };
  }, [rootRef, remeasureKey]);

  return mainHeight;
};
