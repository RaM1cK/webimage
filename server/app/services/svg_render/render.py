"""Public entry point that assembles the final SVG document."""

from __future__ import annotations

from typing import Any, Dict, Mapping

import svgwrite

from .base import _as_list, _dimension, _fmt_number, _format_transform, _to_float
from .defs import _add_filters, _add_gradients, _add_patterns, _add_raw_defs, _structured_def_ids
from .elements import _build_element


def _visibility_group(dwg: Any, item: Mapping[str, Any]) -> Any:
    group = dwg.g(id=str(item.get("id"))) if item.get("id") is not None else dwg.g()
    visible = item.get("visible", True)
    group["visibility"] = "visible" if visible is not False else "hidden"
    if item.get("locked") is True:
        group["pointer-events"] = "none"
    transform = _format_transform(item.get("transform"))
    if transform:
        group["transform"] = transform
    if item.get("name"):
        group["data-name"] = str(item["name"])
    return group


def render_project_to_svg(project: dict) -> str:
    """Render an editor project dictionary into an SVG document string."""
    if not isinstance(project, dict):
        raise ValueError("project must be a dictionary")

    width = _dimension(project.get("width"), 800)
    height = _dimension(project.get("height"), 600)
    unit = str(project.get("unit") or "px").lower()
    if unit not in {"px", "mm"}:
        unit = "px"
    width_value = _to_float(width, 800)
    height_value = _to_float(height, 600)
    if width_value <= 0 or height_value <= 0:
        raise ValueError("width and height must be positive numbers")

    view_width = _fmt_number(width_value)
    view_height = _fmt_number(height_value)
    dwg = svgwrite.Drawing(
        size=(f"{view_width}{unit}", f"{view_height}{unit}"),
        viewBox=f"0 0 {view_width} {view_height}",
        debug=False,
    )

    defs = project.get("defs")
    defs = defs if isinstance(defs, Mapping) else {}
    _add_raw_defs(dwg, defs.get("raw"), _structured_def_ids(defs))
    _add_gradients(dwg, defs.get("gradients"))
    _add_patterns(dwg, defs.get("patterns"))
    _add_filters(dwg, defs.get("filters"))
    element_effect_filters = [
        {"id": f"fx_{element.get('id')}", "effects": element.get("effects", [])}
        for element in _as_list(project.get("elements"))
        if isinstance(element, Mapping) and element.get("id") and element.get("effects")
    ]
    _add_filters(dwg, element_effect_filters)

    layer_nodes: Dict[str, Any] = {}
    for layer in _as_list(project.get("layers")):
        if not isinstance(layer, Mapping):
            continue
        group = _visibility_group(dwg, layer)
        layer_nodes[str(layer.get("id"))] = group
        dwg.add(group)

    group_nodes: Dict[str, Any] = {}
    for group_data in _as_list(project.get("groups")):
        if not isinstance(group_data, Mapping):
            continue
        group = _visibility_group(dwg, group_data)
        group_nodes[str(group_data.get("id"))] = group
        parent = layer_nodes.get(str(group_data.get("layer")))
        (parent if parent is not None else dwg).add(group)

    for element in _as_list(project.get("elements")):
        if not isinstance(element, Mapping):
            continue
        node = _build_element(dwg, element)
        if node is None:
            continue
        group_id = element.get("groupId")
        parent = group_nodes.get(str(group_id)) if group_id is not None else None
        if parent is None:
            parent = layer_nodes.get(str(element.get("layer")))
        (parent if parent is not None else dwg).add(node)

    return dwg.tostring()
