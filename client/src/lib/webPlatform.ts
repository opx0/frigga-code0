import { useEffect, useRef, type RefObject } from 'react';

let initialized = false;

function attachHintPopoverFallback(): void {
  const probe = document.createElement('div');
  if (!('popover' in probe)) {
    return;
  }
  try {
    probe.setAttribute('popover', 'hint');
    if (probe.popover === 'hint') {
      return;
    }
    document.addEventListener(
      'beforetoggle',
      (event) => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) return;
        const newState = 'newState' in event ? event.newState : undefined;
        const hasTrigger =
          target.id &&
          document.querySelector(`[popovertarget="${CSS.escape(target.id)}"]`);
        if (
          newState === 'open' &&
          target.getAttribute('popover') === 'hint' &&
          hasTrigger
        ) {
          target.setAttribute('popover', 'auto');
        }
      },
      true,
    );
  } catch {
    return;
  }
}

export function initModernWebPlatform(): void {
  if (typeof window === 'undefined' || initialized) {
    return;
  }
  initialized = true;

  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    void import('@oddbird/popover-polyfill');
  }

  attachHintPopoverFallback();

  if (!('interestForElement' in HTMLButtonElement.prototype)) {
    void import('interestfor');
  }

  document.addEventListener(
    'toggle',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.id) return;
      const newState = 'newState' in event ? event.newState : undefined;
      const triggers = document.querySelectorAll<HTMLElement>(
        `[popovertarget="${CSS.escape(target.id)}"], [interestfor="${CSS.escape(target.id)}"]`,
      );
      const isOpen = newState === 'open';
      for (const trigger of triggers) {
        if (trigger.hasAttribute('popovertarget')) {
          trigger.setAttribute('aria-expanded', String(isOpen));
        }
      }
    },
    true,
  );
}

function attachDialogLightDismissFallback(dialog: HTMLDialogElement | null): () => void {
  if (!dialog || 'closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  const isOutside = (e: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  };

  let pressedOutside = false;
  const onPointerDown = (e: PointerEvent) => {
    pressedOutside = isOutside(e);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (pressedOutside && isOutside(e)) {
      dialog.close();
    }
    pressedOutside = false;
  };

  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('pointerup', onPointerUp);

  return () => {
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('pointerup', onPointerUp);
  };
}

export function useModalDialog(
  dialogRef: RefObject<HTMLDialogElement | null>,
  initialFocusRef: RefObject<HTMLElement | null>,
  isOpen: boolean,
  onClose: () => void,
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
        initialFocusRef.current?.focus();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [dialogRef, initialFocusRef, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const detachFallback = attachDialogLightDismissFallback(dialog);
    const onDialogClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', onDialogClose);
    return () => {
      detachFallback();
      dialog.removeEventListener('close', onDialogClose);
    };
  }, [dialogRef]);
}
