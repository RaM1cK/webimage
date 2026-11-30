import { useEffect } from 'react';
import { getSvgPoint } from '../svgUtils';

export function useSvgViewport(svgRef, setView, panKeyRef) {
  useEffect(() => {
    const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    const onKeyDown = (e) => { if ((e.ctrlKey || e.metaKey) && !isTyping(e.target)) panKeyRef.current = true; };
    const onKeyUp = (e) => { if (!e.ctrlKey && !e.metaKey) panKeyRef.current = false; };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); };
  }, [panKeyRef]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      const pt = getSvgPoint(svg, e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      setView((v) => {
        const nextZoom = Math.min(20, Math.max(0.2, v.zoom * factor));
        const ratio = v.zoom / nextZoom;
        return { zoom: nextZoom, x: pt.x - (pt.x - v.x) * ratio, y: pt.y - (pt.y - v.y) * ratio };
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [setView, svgRef]);
}
