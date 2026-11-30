"""Sanitized raw SVG definitions."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any, List, Mapping, Optional, Set

from .base import _as_list, _def_id, _local_name, _parse_raw_defs, _remove_duplicate_id_children


class _ParsedElement:
    """Adapter that lets svgwrite serialize an ElementTree element verbatim."""

    def __init__(self, element: ET.Element) -> None:
        self.element = element
        self.elementname = str(element.tag)

    def get_xml(self) -> ET.Element:
        return self.element


def _structured_def_ids(defs: Mapping[str, Any]) -> Set[str]:
    """Collect IDs rendered from structured defs so raw copies can be skipped."""
    result: Set[str] = set()
    for key in ("gradients", "patterns", "filters"):
        for item in _as_list(defs.get(key)):
            if not isinstance(item, Mapping):
                continue
            def_id = _def_id(item)
            if def_id is not None:
                result.add(str(def_id))
    return result


def _add_raw_defs(dwg: Any, raw_defs: Any, skip_ids: Optional[Set[str]] = None) -> None:
    """Add sanitized raw defs, omitting IDs owned by structured definitions."""
    skip_ids = skip_ids or set()
    for markup in _as_list(raw_defs):
        for element in _parse_raw_defs(str(markup)):
            element_id = element.get("id")
            if element_id is not None and str(element_id) in skip_ids:
                continue
            _remove_duplicate_id_children(element, skip_ids)
            dwg.defs.add(_ParsedElement(element))
