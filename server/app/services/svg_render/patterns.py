"""Pattern definitions."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from typing import Any, List, Mapping, Tuple

from .base import _as_list, _def_attr, _def_dimension, _def_id, _def_value, _dimension
from .raw import _ParsedElement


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
