"""Rendering of SVG shape, text and animation elements."""

from __future__ import annotations

from typing import Any, Dict, Mapping, Optional

from svgwrite.text import TextPath as SvgTextPath

from .base import (
    _apply_attrs,
    _as_list,
    _attr_value,
    _dimension,
    _filter_attr_name,
    _format_transform,
    _normalize_text_anchor,
    _parse_points,
    _star_points,
    _style_attrs,
)


class _PlainHrefTextPath(SvgTextPath):
    """svgwrite's TextPath uses xlink:href; the editor exports plain href."""

    def update_id(self) -> None:
        href = getattr(self, "href", None)
        if href is not None:
            self.attribs["href"] = href if isinstance(href, str) else href.get_iri()


def _build_element(dwg: Any, element: Mapping[str, Any]) -> Optional[Any]:
    if element.get("visible") is False:
        return None

    element_type = str(element.get("type") or "").lower()
    attrs = element.get("attrs")
    attrs = attrs if isinstance(attrs, Mapping) else {}

    geometry_keys = {
        "rect": ("x", "y", "width", "height", "rx", "ry"),
        "ellipse": ("cx", "cy", "rx", "ry"),
        "circle": ("cx", "cy", "r", "radius"),
        "line": ("x1", "y1", "x2", "y2"),
        "polyline": ("points",),
        "polygon": ("points",),
        "star": ("points", "cx", "cy", "spikes", "outerR", "outerRadius", "innerR", "innerRadius"),
        "path": ("d",),
        "image": ("href", "xlinkhref", "xlink:href", "x", "y", "width", "height"),
        "text": (
            "x", "y", "textpathhref", "textPathHref", "startoffset", "startOffset",
            "method", "spacing", "textAlign", "textAnchor", "text-anchor",
        ),
    }.get(element_type, ())

    styles = _style_attrs(attrs, consumed=geometry_keys)
    node: Any = None

    if element_type == "rect":
        node = dwg.rect(
            insert=(_dimension(attrs.get("x"), 0), _dimension(attrs.get("y"), 0)),
            size=(_dimension(attrs.get("width"), 1), _dimension(attrs.get("height"), 1)),
            rx=_dimension(attrs.get("rx"), None),
            ry=_dimension(attrs.get("ry"), None),
        )
    elif element_type == "ellipse":
        node = dwg.ellipse(
            center=(_dimension(attrs.get("cx"), 0), _dimension(attrs.get("cy"), 0)),
            r=(_dimension(attrs.get("rx"), 1), _dimension(attrs.get("ry"), 1)),
        )
    elif element_type == "circle":
        node = dwg.circle(
            center=(_dimension(attrs.get("cx"), 0), _dimension(attrs.get("cy"), 0)),
            r=_dimension(attrs.get("r", attrs.get("radius")), 1),
        )
    elif element_type == "line":
        node = dwg.line(
            start=(_dimension(attrs.get("x1"), 0), _dimension(attrs.get("y1"), 0)),
            end=(_dimension(attrs.get("x2"), 0), _dimension(attrs.get("y2"), 0)),
        )
    elif element_type in {"polyline", "polygon", "star"}:
        points = _parse_points(attrs.get("points"))
        if element_type == "star":
            points = _star_points(attrs)
        if not points:
            points = [(0, 0), (1, 1)]
        factory = dwg.polyline if element_type == "polyline" else dwg.polygon
        node = factory(points=points)
    elif element_type == "path":
        node = dwg.path(d=str(attrs.get("d") or ""))
    elif element_type == "image":
        href = (
            attrs.get("href")
            or attrs.get("xlinkHref")
            or attrs.get("xlink:href")
            or ""
        )
        node = dwg.image(
            "",
            insert=(_dimension(attrs.get("x"), 0), _dimension(attrs.get("y"), 0)),
            size=(_dimension(attrs.get("width"), 1), _dimension(attrs.get("height"), 1)),
        )
        node.attribs.pop("xlink:href", None)
        node["href"] = str(href)
    elif element_type == "text":
        text_path = element.get("textPath")
        path_href = None
        start_offset = None
        method = None
        spacing = None
        if isinstance(text_path, Mapping):
            path_href = text_path.get("href") or attrs.get("textPathHref")
            start_offset = text_path.get("startOffset", attrs.get("startOffset"))
            method = text_path.get("method", attrs.get("method"))
            spacing = text_path.get("spacing", attrs.get("spacing"))
        else:
            path_href = attrs.get("textPathHref")

        text_value = "" if path_href else _attr_value(element.get("text", ""))
        node = dwg.text(
            text_value,
            insert=(_dimension(attrs.get("x"), 0), _dimension(attrs.get("y"), 0)),
        )
        node["font-size"] = _dimension(attrs.get("fontSize"), 16)
        node["font-family"] = str(attrs.get("fontFamily") or "Arial")
        if path_href:
            extra: Dict[str, Any] = {}
            if start_offset is not None:
                extra["startOffset"] = _dimension(start_offset, 0)
            if method is not None:
                extra["method"] = str(method)
            if spacing is not None:
                extra["spacing"] = str(spacing)
            text_path_node = _PlainHrefTextPath(
                str(path_href),
                _attr_value(element.get("text", "")),
                factory=dwg,
                **extra,
            )
            node.add(text_path_node)
    else:
        return None

    if element_type == "text":
        alignment = None
        for key in ("textAnchor", "text-anchor", "textAlign"):
            if attrs.get(key) is not None:
                alignment = attrs[key]
                break
        if alignment is None:
            for key in ("textAnchor", "text-anchor", "textAlign"):
                if element.get(key) is not None:
                    alignment = element[key]
                    break
        anchor = _normalize_text_anchor(alignment) if alignment is not None else None
        if anchor:
            node["text-anchor"] = anchor

    if element.get("id") is not None:
        node["id"] = str(element["id"])

    _apply_attrs(node, styles)

    if element.get("helper") is True:
        node["visibility"] = "hidden"

    if element.get("effects") and not styles.get("filter"):
        node["filter"] = f"url(#fx_{element['id']})"

    transform = _format_transform(element.get("transform"))
    if transform:
        node["transform"] = transform

    for animation in _as_list(element.get("animations")):
        if not isinstance(animation, Mapping):
            continue
        anim_type = str(animation.get("type") or "animate").lower()
        anim_attrs: Dict[str, Any] = {}
        for key, value in animation.items():
            if key in {"id", "type", "transformType"} or value is None:
                continue
            name = _filter_attr_name(key)
            if name is None:
                continue
            if isinstance(value, (list, tuple)):
                sep = ";" if key in {"values", "keyTimes", "keySplines"} else " "
                anim_attrs[name] = sep.join(str(v) for v in value)
            else:
                anim_attrs[name] = _attr_value(value)
        if anim_type == "animatetransform":
            anim_attrs.setdefault("attributeName", "transform")
            anim_attrs.setdefault("type", str(animation.get("transformType") or animation.get("typeAttr") or "translate"))
            node.add(dwg.animateTransform(**anim_attrs))
        elif anim_type == "animatemotion":
            node.add(dwg.animateMotion(**anim_attrs))
        else:
            if "attributeName" not in anim_attrs and animation.get("attributeName"):
                anim_attrs["attributeName"] = str(animation["attributeName"])
            node.add(dwg.animate(**anim_attrs))
    return node
