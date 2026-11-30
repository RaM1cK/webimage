"""Gradient definitions."""

from __future__ import annotations

from typing import Any, Dict, Mapping

from .base import _as_list, _def_attr, _def_dimension, _def_id, _def_value, _dimension, _svg_transform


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
