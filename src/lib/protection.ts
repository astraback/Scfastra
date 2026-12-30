/**
 * Client-side inspection deterrence.
 * Blocks right-click context menu, DevTools/view-source shortcuts,
 * silences console methods in production, and exits the view on confirmed
 * desktop DevTools docking without causing false triggers on mobile browsers.
 */
export function initInspectProtection(onTriggered: () => void): () => void {
  let triggered = false;
  let strikes = 0;

  const triggerExit = () => {
    if (triggered) return;
    triggered = true;
    try {
      onTriggered();
    } catch {
      // ignore
    }
    try {
      document.documentElement.innerHTML = '';
    } catch {
      // ignore
    }
    try {
      window.location.replace('about:blank');
    } catch {
      // Host iframe may restrict top/location navigation; cleared UI remains shown
    }
  };

  // Block right-click menu
  const onContextMenu = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }
    e.preventDefault();
  };

  // Block DevTools, Console, Element Picker, View Source, Save shortcuts
  const onKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    if (key === 'f12') {
      e.preventDefault();
      e.stopPropagation();
      triggerExit();
      return;
    }

    // Ctrl+Shift+I / J / C / K (Win/Linux) or Cmd+Option+I / J / C / K (Mac)
    if (
      (e.ctrlKey && e.shiftKey && ['i', 'j', 'c', 'k'].includes(key)) ||
      (e.metaKey && e.altKey && ['i', 'j', 'c', 'k', 'u'].includes(key))
    ) {
      e.preventDefault();
      e.stopPropagation();
      triggerExit();
      return;
    }

    // Ctrl+U (View Source) or Ctrl+S (Save page)
    if (ctrlOrMeta && !e.shiftKey && (key === 'u' || key === 's')) {
      e.preventDefault();
      e.stopPropagation();
      if (key === 'u') triggerExit();
    }
  };

  // Block dragging images / links out
  const onDragStart = (e: DragEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'IMG' || target.tagName === 'VIDEO')) {
      e.preventDefault();
    }
  };

  document.addEventListener('contextmenu', onContextMenu, true);
  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('dragstart', onDragStart, true);

  // Desktop-only docked DevTools check (skipped on touch/mobile devices so
  // mobile Chrome's address bar / keyboard resizes never trigger false exits)
  const isMobileOrTouch =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    window.matchMedia('(pointer: coarse)').matches;

  let intervalId: number | undefined;

  if (!isMobileOrTouch) {
    const checkDockedDevTools = () => {
      if (triggered) return;
      const widthGap = Math.abs(window.outerWidth - window.innerWidth);
      const heightGap = Math.abs(window.outerHeight - window.innerHeight);
      // Require generous margin AND ignore maximized/windowed OS chrome differences
      const suspicious =
        window.outerWidth > 400 && (widthGap > 220 || heightGap > 260);

      if (suspicious) {
        strikes += 1;
        if (strikes >= 3) {
          triggerExit();
        }
      } else {
        strikes = 0;
      }
    };

    intervalId = window.setInterval(checkDockedDevTools, 1200);
  }

  // Silence console output in production builds
  const isProd = import.meta.env.PROD;
  const noop = () => {};
  const methods = ['log', 'info', 'debug', 'warn', 'table'] as const;
  const originalConsole: Partial<Record<(typeof methods)[number], (...args: never[]) => void>> = {};
  if (isProd) {
    methods.forEach((method) => {
      originalConsole[method] = console[method] as (...args: never[]) => void;
      console[method] = noop;
    });
  }

  return () => {
    document.removeEventListener('contextmenu', onContextMenu, true);
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('dragstart', onDragStart, true);
    if (intervalId !== undefined) window.clearInterval(intervalId);
    if (isProd) {
      methods.forEach((method) => {
        const saved = originalConsole[method];
        if (saved) {
          console[method] = saved;
        }
      });
    }
  };
}
