"""Backend SVG rendering for the vector editor.

The project payload is rendered with :mod:`svgwrite` into a standalone SVG
document.  Only presentation/geometry data from the payload is turned into SVG
markup; script-like markup coming from ``defs.raw`` is sanitized before it is
added to the document.
"""

from __future__ import annotations

import math
import re
import xml.etree.ElementTree as ET
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Set, Tuple

import svgwrite
from svgwrite.text import TextPath as SvgTextPath

_SVG_NS = "http://www.w3.org/2000/svg"
_XLINK_NS = "http://www.w3.org/1999/xlink"

# Keys that carry editor metadata rather than SVG attributes.
_SPECIAL_ATTRS = {"textpathhref", "animations", "dataid"}

_NUMBER_RE = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_XML_DECL_RE = re.compile(r"<\?xml[^>]*\?>", re.IGNORECASE)
_UNSAFE_TAG_RE = re.compile(
    r"<\s*(?:[\w.-]+:)?(script|foreignObject)\b[^>]*>.*?<\s*/\s*(?:[\w.-]+:)?\1\s*>"
    r"|<\s*(?:[\w.-]+:)?(script|foreignObject)\b[^>]*/\s*>",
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


class _PlainHrefTextPath(SvgTextPath):
    """svgwrite's TextPath uses xlink:href; the editor exports plain href."""

    def update_id(self) -> None:
        href = getattr(self, "href", None)
        if href is not None:
            self.attribs["href"] = href if isinstance(href, str) else href.get_iri()


class _ParsedElement:
    """Adapter that lets svgwrite serialize an ElementTree element verbatim."""

    def __init__(self, element: ET.Element) -> None:
        self.element = element
        self.elementname = str(element.tag)

    def get_xml(self) -> ET.Element:
        return self.element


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


def _add_gradients(dwg: Any, gradients: Any) -> None:
    for item in _as_list(gradients):
        if not isinstance(item, Mapping):
            continue
        grad_id = _def_id(item)
        if grad_id is None:
            continue
        extra: Dict[str, str] = {}
        units = _def_attr(_def_value(item, "gradientUnits"))
        if units:
            extra["gradientUnits"] = units
        spread = _def_attr(_def_value(item, "spreadMethod"))
        if spread:
            extra["spreadMethod"] = spread
        transform = _svg_transform(_def_value(item, "gradientTransform"))
        if transform is None:
            transform = _svg_transform(item.get("transform"))
        if transform:
            extra["gradientTransform"] = transform
        kind = str(_def_attr(_def_value(item, "type", "linear")) or "linear").lower()

        if kind == "radial":
            center = (
                _def_dimension(item, "cx", "50%"),
                _def_dimension(item, "cy", "50%"),
            )
            radius = _def_dimension(item, "r", "50%")
            focal_x = _def_attr(_def_value(item, "fx"))
            focal_y = _def_attr(_def_value(item, "fy"))
            focal = None
            if focal_x is not None or focal_y is not None:
                focal = (
                    _def_dimension(item, "fx", center[0]),
                    _def_dimension(item, "fy", center[1]),
                )
            grad = dwg.radialGradient(
                center=center, r=radius, focal=focal, id=str(grad_id), **extra
            )
        else:
            start = (
                _def_dimension(item, "x1", "0%"),
                _def_dimension(item, "y1", "0%"),
            )
            end = (
                _def_dimension(item, "x2", "100%"),
                _def_dimension(item, "y2", "0%"),
            )
            grad = dwg.linearGradient(
                start=start, end=end, id=str(grad_id), **extra
            )

        for stop in _as_list(_def_value(item, "stops")):
            if not isinstance(stop, Mapping):
                continue
            color = _def_attr(
                _def_value(
                    stop,
                    "color",
                    _def_value(stop, "stopColor", _def_value(stop, "stop-color")),
                )
            )
            opacity = _def_attr(
                _def_value(
                    stop,
                    "opacity",
                    _def_value(stop, "stopOpacity", _def_value(stop, "stop-opacity")),
                )
            )
            grad.add_stop_color(
                offset=_dimension(_def_attr(_def_value(stop, "offset")), 0),
                color=color,
                opacity=_dimension(opacity, None),
            )
        dwg.defs.add(grad)


def _pattern_children(
    item: Mapping[str, Any], width: Any, height: Any
) -> Tuple[List[ET.Element], bool]:
    """Parse sanitized imported pattern children; keep href-only patterns too."""
    elements: List[ET.Element] = []
    listed_children = _as_list(item.get("children"))
    imported_content = bool(listed_children)
    for markup in listed_children:
        elements.extend(_parse_raw_defs(str(markup)))

    href = (
        _def_attr(_def_value(item, "href"))
        or _def_attr(_def_value(item, "xlinkHref"))
        or _def_attr(_def_value(item, "xlink:href"))
    )
    if href:
        imported_content = True
    if href and not any(
        str(element.tag).lower() == "image" and element.get("href")
        for element in elements
    ):
        image = ET.Element("image")
        image.set("href", str(href))
        image.set("width", str(width))
        image.set("height", str(height))
        x = _def_attr(_def_value(item, "x"))
        y = _def_attr(_def_value(item, "y"))
        if x is not None:
            image.set("x", str(x))
        if y is not None:
            image.set("y", str(y))
        elements.append(image)
    return elements, imported_content


def _add_patterns(dwg: Any, patterns: Any) -> None:
    for item in _as_list(patterns):
        if not isinstance(item, Mapping):
            continue
        pattern_id = _def_id(item)
        if pattern_id is None:
            continue
        width = _def_dimension(item, "width", 10)
        height = _def_dimension(item, "height", 10)
        extra: Dict[str, str] = {}
        units = _def_attr(_def_value(item, "patternUnits"))
        if units:
            extra["patternUnits"] = units
        content_units = _def_attr(_def_value(item, "patternContentUnits"))
        if content_units:
            extra["patternContentUnits"] = content_units
        transform = _svg_transform(_def_value(item, "patternTransform"))
        if transform:
            extra["patternTransform"] = transform
        for key in ("x", "y"):
            value = _def_attr(_def_value(item, key))
            if value is not None:
                extra[key] = str(_dimension(value, 0))
        pattern = dwg.pattern(size=(width, height), id=str(pattern_id), **extra)

        children, imported_content = _pattern_children(item, width, height)
        if imported_content:
            # Imported patterns already carry their own (sanitized) content.
            for element in children:
                pattern.add(_ParsedElement(element))
        else:
            background = _def_attr(_def_value(item, "background"))
            if background:
                pattern.add(
                    dwg.rect(insert=(0, 0), size=(width, height), fill=str(background))
                )

            foreground = str(_def_attr(_def_value(item, "foreground")) or "#000000")
            kind = str(_def_attr(_def_value(item, "kind")) or "dots").lower()
            stroke_width = _def_dimension(item, "size", 1)
            if kind == "grid":
                pattern.add(
                    dwg.path(
                        d=f"M 0 0 L {width} 0 M 0 0 L 0 {height}",
                        fill="none",
                        stroke=foreground,
                        stroke_width=stroke_width,
                    )
                )
            elif kind == "stripes":
                pattern.add(
                    dwg.path(
                        d=f"M 0 {height} L {width} 0",
                        fill="none",
                        stroke=foreground,
                        stroke_width=stroke_width,
                    )
                )
            else:  # dots
                pattern.add(
                    dwg.circle(
                        center=(width / 2 if isinstance(width, (int, float)) else "50%",
                                height / 2 if isinstance(height, (int, float)) else "50%"),
                        r=stroke_width,
                        fill=foreground,
                    )
                )
        dwg.defs.add(pattern)


def _filter_param(params: Mapping[str, Any], key: str, default: Any = None) -> Any:
    value = params.get(key)
    return default if value is None else value


def _filter_attr_name(key: Any) -> Optional[str]:
    name = str(key)
    if not _ATTR_NAME_RE.fullmatch(name) or name.lower().startswith("on"):
        return None
    return name if name in _SVG_CAMEL_ATTRS else _kebab_case(name)


def _add_filter_primitives(filt: Any, primitives: Any) -> None:
    """Add sanitized primitives already serialized by the SVG importer."""
    for primitive in _as_list(primitives):
        if not isinstance(primitive, Mapping):
            continue
        tag = str(_def_attr(primitive.get("type")) or primitive.get("tag") or "")
        if tag not in _FILTER_PRIMITIVES:
            continue
        element = ET.Element(tag)
        for source in (primitive.get("attrs"), primitive):
            if not isinstance(source, Mapping):
                continue
            for key, value in source.items():
                if str(key) in {"attrs", "children", "tag", "type"}:
                    continue
                name = _filter_attr_name(key)
                safe_value = _safe_attr_text(value)
                if name is not None and safe_value is not None:
                    element.set(name, safe_value)
        for markup in _as_list(primitive.get("children")):
            for child in _parse_raw_defs(str(markup)):
                if str(_local_name(child.tag)) in _FILTER_PRIMITIVES:
                    element.append(child)
        filt.add(_ParsedElement(element))


def _has_chainable_effects(effects: Any) -> bool:
    """Editor effects carry ``params``; importer-produced hints do not."""
    for effect in _as_list(effects):
        if isinstance(effect, Mapping) and isinstance(effect.get("params"), Mapping):
            return True
    return False


def _add_filter_effect(filt: Any, effect: Mapping[str, Any], source: str, result: str) -> str:
    """Append SVG primitives for one effect and return its result name."""
    kind = str(effect.get("type") or "").lower()
    nested_params = effect.get("params")
    params = nested_params if isinstance(nested_params, Mapping) else effect

    if kind == "blur":
        filt.feGaussianBlur(
            in_=source,
            stdDeviation=_dimension(_filter_param(params, "stdDeviation", 2), 2),
            result=result,
        )
    elif kind == "shadow":
        blur_name = f"{result}_blur"
        offset_name = f"{result}_offset"
        flood_name = f"{result}_flood"
        shadow_name = f"{result}_shadow"
        filt.feGaussianBlur(
            in_=source,
            stdDeviation=_dimension(_filter_param(params, "stdDeviation", 2), 2),
            result=blur_name,
        )
        filt.feOffset(
            in_=blur_name,
            dx=_dimension(_filter_param(params, "dx", 2), 2),
            dy=_dimension(_filter_param(params, "dy", 2), 2),
            result=offset_name,
        )
        filt.feFlood(
            **{
                "flood-color": str(_filter_param(params, "color", "#000000")),
                "flood-opacity": _dimension(_filter_param(params, "opacity", 0.5), 0.5),
                "result": flood_name,
            }
        )
        filt.feComposite(
            in_=flood_name, in2=offset_name, operator="in", result=shadow_name
        )
        filt.feMerge([shadow_name, source], result=result)
    elif kind in {"innerglow", "outerglow", "neon"}:
        glow_shape = f"{result}_shape"
        glow_blur = f"{result}_blur"
        glow_color = f"{result}_color"
        glow_mask = f"{result}_mask"
        radius = _dimension(_filter_param(params, "radius", 4), 4)
        color = str(_filter_param(params, "color", "#ffffff"))
        opacity = _dimension(_filter_param(params, "opacity", 0.8), 0.8)
        filt.feMorphology(
            in_=source, operator="dilate", radius=0, result=glow_shape
        )
        filt.feGaussianBlur(in_=glow_shape, stdDeviation=radius, result=glow_blur)
        filt.feFlood(
            **{"flood-color": color, "flood-opacity": opacity, "result": glow_color}
        )
        filt.feComposite(
            in_=glow_color, in2=glow_blur, operator="in", result=glow_mask
        )
        if kind == "innerglow":
            inner = f"{result}_inner"
            filt.feComposite(in_=glow_mask, in2=source, operator="in", result=inner)
            filt.feMerge([source, inner], result=result)
        else:
            filt.feMerge([glow_mask, source], result=result)
    elif kind == "emboss":
        filt.feConvolveMatrix(
            in_=source,
            order=3,
            kernelMatrix="1 0 0 0 0 0 0 0 -1",
            preserveAlpha="true",
            result=result,
        )
    elif kind == "invert":
        filt.feColorMatrix(
            in_=source,
            type="matrix",
            values=(
                "-1 0 0 0 1 "
                "0 -1 0 0 1 "
                "0 0 -1 0 1 "
                "0 0 0 1 0"
            ),
            result=result,
        )
    elif kind == "chrome":
        transfer = filt.feComponentTransfer(in_=source, result=result)
        for func in ("feFuncR", "feFuncG", "feFuncB"):
            getattr(transfer, func)(
                type_="table", tableValues="0.2 0.8 0.35 1 0.5"
            )
    elif kind == "smoke":
        noise_name = f"{result}_noise"
        filt.feTurbulence(
            type="fractalNoise",
            baseFrequency=_dimension(_filter_param(params, "frequency", 0.02), 0.02),
            numOctaves=3,
            stitchTiles="stitch",
            result=noise_name,
        )
        filt.feDisplacementMap(
            in_=source,
            in2=noise_name,
            scale=_dimension(_filter_param(params, "scale", 5), 5),
            xChannelSelector="R",
            yChannelSelector="G",
            result=result,
        )
    else:
        # Unknown effects are harmless pass-through primitives.
        filt.feColorMatrix(in_=source, type="matrix", result=result)
    return result


def _add_filters(dwg: Any, filters: Any) -> None:
    for item in _as_list(filters):
        if not isinstance(item, Mapping):
            continue
        filter_id = _def_id(item)
        if filter_id is None:
            continue
        extra: Dict[str, str] = {}
        for key in ("filterUnits", "primitiveUnits"):
            value = _def_attr(_def_value(item, key))
            if value:
                extra[key] = value
        start = (
            _def_dimension(item, "x", "-20%"),
            _def_dimension(item, "y", "-20%"),
        )
        size = (
            _def_dimension(item, "width", "140%"),
            _def_dimension(item, "height", "140%"),
        )
        filt = dwg.filter(start=start, size=size, id=str(filter_id), **extra)

        effects = _as_list(_def_value(item, "effects"))
        primitives = _as_list(_def_value(item, "primitives"))
        if primitives and not _has_chainable_effects(effects):
            _add_filter_primitives(filt, primitives)
        else:
            source = "SourceGraphic"
            for index, effect in enumerate(effects):
                if not isinstance(effect, Mapping):
                    continue
                source = _add_filter_effect(
                    filt, effect, source, f"effect{index}"
                )
        dwg.defs.add(filt)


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


def _visibility_group(dwg: Any, prefix: str, item: Mapping[str, Any]) -> Any:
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
        group = _visibility_group(dwg, "layer", layer)
        layer_nodes[str(layer.get("id"))] = group
        dwg.add(group)

    group_nodes: Dict[str, Any] = {}
    for group_data in _as_list(project.get("groups")):
        if not isinstance(group_data, Mapping):
            continue
        group = _visibility_group(dwg, "group", group_data)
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
