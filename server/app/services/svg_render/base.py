"""Shared helpers for backend SVG rendering."""

from __future__ import annotations

import math
import re
import xml.etree.ElementTree as ET
from typing import Any, Dict, Iterable, List, Mapping, Optional, Set, Tuple

_SVG_NS = "http://www.w3.org/2000/svg"
_XLINK_NS = "http://www.w3.org/1999/xlink"

# Keys that carry editor metadata rather than SVG attributes.
_SPECIAL_ATTRS = {"textpathhref", "animations", "dataid"}

_NUMBER_RE = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_XML_DECL_RE = re.compile(r"<\?xml[^>]*\?>", re.IGNORECASE)
_UNSAFE_TAG_RE = re.compile(
    r"<\s*(?:[\w.-]+:)?(script|foreignObject)\b[^>]*>.*?<\s*/\s*(?:[\w.-]+:)?\1\s*>"
    r"|<\s*(?:[\w.-]+:)?(script|foreignObject)\b[^>]*/>",
    re.IGNORECASE | re.DOTALL,
)
_ON_ATTR_RE = re.compile(
    r"\s+on[a-zA-Z]+\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s>]+)",
    re.IGNORECASE,
)
_JS_HREF_RE = re.compile(r"(\bhref\s*=\s*)([\"'])javascript:", re.IGNORECASE)
_UNSAFE_VALUE_RE = re.compile(r"(?:javascript|vbscript)\s*:|expression\s*\(", re.IGNORECASE)
_ATTR_NAME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9:_-]*$")

# SVG attributes whose canonical spelling is camelCase (the rest are kebab-cased).
_SVG_CAMEL_ATTRS = {
    "attributeName", "baseFrequency", "clipPathUnits", "diffuseConstant",
    "edgeMode", "filterUnits", "gradientTransform", "gradientUnits",
    "kernelMatrix", "kernelUnitLength", "limitingConeAngle", "numOctaves",
    "patternContentUnits", "patternTransform", "patternUnits", "preserveAlpha",
    "primitiveUnits", "refX", "refY", "repeatCount", "specularConstant",
    "specularExponent", "stdDeviation", "stitchTiles", "surfaceScale",
    "tableValues", "xChannelSelector", "yChannelSelector", "zoomAndPan",
}

_FILTER_PRIMITIVES = {
    "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite",
    "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap",
    "feDistantLight", "feDropShadow", "feFlood", "feFuncA", "feFuncB",
    "feFuncG", "feFuncR", "feGaussianBlur", "feImage", "feMerge",
    "feMergeNode", "feMorphology", "feOffset", "fePointLight",
    "feSpecularLighting", "feSpotLight", "feTile", "feTurbulence",
}


def _as_list(value: Any) -> List[Any]:
    if isinstance(value, (list, tuple)):
        return list(value)
    return []


def _fmt_number(value: float) -> str:
    if isinstance(value, int):
        return str(value)
    if float(value).is_integer():
        return str(int(value))
    return str(value)


def _to_float(value: Any, default: float = 0.0) -> float:
    if value is None or value == "":
        return default
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default
    return result if math.isfinite(result) else default


def _dimension(value: Any, default: Any) -> Any:
    """Keep CSS units/percentages, normalize plain numbers."""
    if value is None or value == "":
        return default
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return _fmt_number(float(value))
    if isinstance(value, str):
        stripped = value.strip()
        try:
            return _fmt_number(float(stripped))
        except ValueError:
            return stripped
    return default


def _kebab_case(name: str) -> str:
    first = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1-\2", name)
    second = re.sub(r"([a-z0-9])([A-Z])", r"\1-\2", first)
    return second.lower()


def _attr_value(value: Any) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (list, tuple)):
        return " ".join(str(item) for item in value)
    if isinstance(value, dict):
        return " ".join(f"{k}:{v}" for k, v in value.items())
    return str(value)


def _style_attrs(raw: Any, consumed: Iterable[str] = ()) -> Dict[str, str]:
    """Normalize camelCase attrs and drop editor-only/geometry keys."""
    skip = {_kebab_case(str(key)) for key in consumed}
    result: Dict[str, str] = {}
    if not isinstance(raw, Mapping):
        return result
    for key, value in raw.items():
        name = _kebab_case(str(key))
        if name in _SPECIAL_ATTRS or name in skip or value is None:
            continue
        result[name] = _attr_value(value)
    return result


def _apply_attrs(node: Any, attrs: Mapping[str, str]) -> None:
    for key, value in attrs.items():
        node[key] = value


def _nested_attrs(item: Any) -> Mapping[str, Any]:
    """Return the editor/import ``attrs`` mapping for a definition item."""
    if isinstance(item, Mapping):
        attrs = item.get("attrs")
        if isinstance(attrs, Mapping):
            return attrs
    return {}


def _def_value(item: Mapping[str, Any], key: str, default: Any = None) -> Any:
    """Read a definition field from top level first, then from nested attrs."""
    if key in item and item[key] is not None:
        return item[key]
    attrs = _nested_attrs(item)
    if key in attrs and attrs[key] is not None:
        return attrs[key]
    return default


def _def_id(item: Mapping[str, Any]) -> Any:
    return _def_value(item, "id")


def _safe_attr_text(value: Any) -> Optional[str]:
    if value is None:
        return None
    text = _attr_value(value)
    if _UNSAFE_VALUE_RE.search(text):
        return None
    return text


def _def_attr(value: Any, default: Any = None) -> Any:
    safe = _safe_attr_text(value)
    return default if safe is None else safe


def _def_dimension(item: Mapping[str, Any], key: str, default: Any) -> Any:
    return _dimension(_def_attr(_def_value(item, key)), default)


def _svg_transform(value: Any) -> Optional[str]:
    if value is None or value == "":
        return None
    if isinstance(value, Mapping):
        return _format_transform(value) or None
    return _safe_attr_text(value)


def _format_transform(transform: Any) -> str:
    """Build the origin-aware transform list required by the export format."""
    if not isinstance(transform, Mapping):
        return ""
    x = _to_float(transform.get("x"))
    y = _to_float(transform.get("y"))
    origin_x = _to_float(transform.get("originX"))
    origin_y = _to_float(transform.get("originY"))
    scale_x = _to_float(transform.get("scaleX"), 1.0)
    scale_y = _to_float(transform.get("scaleY"), 1.0)
    rotate = _to_float(transform.get("rotate"))
    skew_x = _to_float(transform.get("skewX"))
    skew_y = _to_float(transform.get("skewY"))

    parts: List[str] = []
    if x or y:
        parts.append(f"translate({_fmt_number(x)} {_fmt_number(y)})")

    has_pivot_ops = bool(rotate or skew_x or skew_y or scale_x != 1.0 or scale_y != 1.0)
    use_origin = bool(origin_x or origin_y) and has_pivot_ops
    if use_origin:
        parts.append(f"translate({_fmt_number(origin_x)} {_fmt_number(origin_y)})")
    if rotate:
        parts.append(f"rotate({_fmt_number(rotate)})")
    if scale_x != 1.0 or scale_y != 1.0:
        parts.append(f"scale({_fmt_number(scale_x)} {_fmt_number(scale_y)})")
    if skew_x:
        parts.append(f"skewX({_fmt_number(skew_x)})")
    if skew_y:
        parts.append(f"skewY({_fmt_number(skew_y)})")
    if use_origin:
        parts.append(f"translate({_fmt_number(-origin_x)} {_fmt_number(-origin_y)})")
    return " ".join(parts)


def _local_name(name: Any) -> str:
    text = str(name)
    return text.split("}", 1)[1] if text.startswith("{") else text


def _strip_namespaces(element: ET.Element) -> None:
    element.tag = _local_name(element.tag)
    cleaned = {_local_name(key): value for key, value in element.attrib.items()}
    element.attrib.clear()
    element.attrib.update(cleaned)


def _sanitize_raw_markup(markup: str) -> str:
    text = _XML_DECL_RE.sub("", str(markup))
    text = _UNSAFE_TAG_RE.sub("", text)
    text = _ON_ATTR_RE.sub("", text)
    text = _JS_HREF_RE.sub(r"\1\2#", text)
    return text


def _parse_raw_defs(markup: str) -> List[ET.Element]:
    """Parse and sanitize an imported defs fragment into safe SVG elements."""
    safe = _sanitize_raw_markup(markup)
    wrapper = (
        f'<defs xmlns="{_SVG_NS}" xmlns:xlink="{_XLINK_NS}" '
        f'xmlns:svg="{_SVG_NS}">{safe}</defs>'
    )
    try:
        root = ET.fromstring(wrapper)
    except ET.ParseError:
        return []

    for parent in root.iter():
        for child in list(parent):
            if str(child.tag).split("}")[-1].lower() in {"script", "foreignobject"}:
                parent.remove(child)

    result: List[ET.Element] = []
    for element in root.iter():
        _strip_namespaces(element)
        for key in list(element.attrib):
            if key.lower().startswith("on") or str(element.attrib[key]).strip().lower().startswith("javascript:"):
                del element.attrib[key]

    for child in list(root):
        if str(child.tag).lower() == "defs":
            result.extend(list(child))
        else:
            result.append(child)
    return result


def _remove_duplicate_id_children(element: ET.Element, skip_ids: Set[str]) -> None:
    for child in list(element):
        child_id = child.get("id")
        if child_id is not None and str(child_id) in skip_ids:
            element.remove(child)
            continue
        _remove_duplicate_id_children(child, skip_ids)


def _normalize_text_anchor(value: Any) -> Optional[str]:
    text = str(value).strip().lower()
    aliases = {
        "left": "start", "start": "start",
        "center": "middle", "middle": "middle",
        "right": "end", "end": "end",
        "inherit": "inherit",
    }
    anchor = aliases.get(text, text)
    return anchor if anchor in {"start", "middle", "end", "inherit"} else None


def _parse_points(value: Any) -> List[Tuple[Any, Any]]:
    points: List[Tuple[Any, Any]] = []
    if isinstance(value, (list, tuple)):
        for point in value:
            if isinstance(point, (list, tuple)) and len(point) >= 2:
                points.append(
                    (_dimension(point[0], 0), _dimension(point[1], 0))
                )
        return points
    if not isinstance(value, str):
        return points
    numbers = [float(match.group()) for match in _NUMBER_RE.finditer(value)]
    for index in range(0, len(numbers) - 1, 2):
        points.append(
            (_fmt_number(numbers[index]), _fmt_number(numbers[index + 1]))
        )
    return points


def _star_points(attrs: Mapping[str, Any]) -> List[Tuple[Any, Any]]:
    parsed = _parse_points(attrs.get("points"))
    if parsed:
        return parsed
    cx = _to_float(attrs.get("cx"), 0.0)
    cy = _to_float(attrs.get("cy"), 0.0)
    spikes = max(3, int(_to_float(attrs.get("spikes"), 5)))
    outer = _to_float(attrs.get("outerR", attrs.get("outerRadius")), 50.0)
    inner = _to_float(attrs.get("innerR", attrs.get("innerRadius")), outer / 2.0)

    points: List[Tuple[Any, Any]] = []
    rot = (math.pi / 2) * 3
    step = math.pi / spikes
    for _ in range(spikes):
        points.append(
            (_fmt_number(cx + math.cos(rot) * outer), _fmt_number(cy + math.sin(rot) * outer))
        )
        rot += step
        points.append(
            (_fmt_number(cx + math.cos(rot) * inner), _fmt_number(cy + math.sin(rot) * inner))
        )
        rot += step
    return points


def _filter_param(params: Mapping[str, Any], key: str, default: Any = None) -> Any:
    value = params.get(key)
    return default if value is None else value


def _filter_attr_name(key: Any) -> Optional[str]:
    name = str(key)
    if not _ATTR_NAME_RE.fullmatch(name) or name.lower().startswith("on"):
        return None
    return name if name in _SVG_CAMEL_ATTRS else _kebab_case(name)
