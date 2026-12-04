import { useEffect } from 'react';

/** 창이 떠 있는 동안 Esc 키를 누르면 onClose를 부릅니다. */
export function useEscapeToClose(onClose: () => void): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
}
