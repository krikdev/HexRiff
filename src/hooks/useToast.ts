import {useCallback, useEffect, useRef, useState} from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'neutral' | 'success' | 'warning';
}

export function useToast(durationMs = 3200) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'neutral') => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      setToast({id: Date.now(), text, tone});
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        setToast(null);
      }, durationMs);
    },
    [durationMs]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return {toast, showToast};
}
