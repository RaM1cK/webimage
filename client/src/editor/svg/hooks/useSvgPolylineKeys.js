import { useEffect } from 'react';

export function useSvgPolylineKeys(drawing, finishPoly, cancelPoly) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable)) return;
      if (e.key === 'Enter' && drawing?.type === 'poly') { e.preventDefault(); finishPoly(); }
      if (e.key === 'Escape' && drawing?.type === 'poly') { e.preventDefault(); cancelPoly(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawing, finishPoly, cancelPoly]);
}
