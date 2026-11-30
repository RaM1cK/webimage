"""Filter definitions and effects."""

from __future__ import annotations

from typing import Any, Dict, List, Mapping, Optional

from .base import (
    _FILTER_PRIMITIVES,
    _SVG_CAMEL_ATTRS,
    _as_list,
    _def_attr,
    _def_id,
    _def_value,
    _dimension,
    _filter_attr_name,
    _filter_param,
    _kebab_case,
    _local_name,
    _parse_raw_defs,
    _safe_attr_text,
)
from .raw import _ParsedElement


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
