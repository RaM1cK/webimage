import { useCallback, useEffect, useState } from 'react';
import { readSelectionBounds } from '../editor/svgEditorHelpers';

export function useSvgSelectionBounds(svgRef, selectedIds, elements) {
  const [selectionBounds, setSelectionBounds] = useState(null);

  const getSelectionBounds = useCallback(
    () => readSelectionBounds(svgRef.current, selectedIds),
    [selectedIds, svgRef],
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => setSelectionBounds(getSelectionBounds()));
    return () => cancelAnimationFrame(frame);
  }, [elements, selectedIds, getSelectionBounds]);

  return { selectionBounds, getSelectionBounds };
}
