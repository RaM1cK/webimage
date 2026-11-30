import math
import re

from flask import Blueprint, Response, jsonify, request
from flask_jwt_extended import jwt_required

from ..services.svg_render import render_project_to_svg

svg_bp = Blueprint("svg", __name__)

_FILENAME_RE = re.compile(r"[^\w\-. ]+", re.UNICODE)


def _safe_filename(title: str) -> str:
    name = _FILENAME_RE.sub("_", str(title).strip()).strip(" .")
    return name or "drawing"


def _valid_dimension(value) -> bool:
    try:
        return math.isfinite(float(value)) and float(value) > 0
    except (TypeError, ValueError):
        return False


@svg_bp.post("/export")
@jwt_required()
def export_svg():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid payload"}), 400

    project = data.get("project", data)
    if not isinstance(project, dict):
        return jsonify({"error": "project must be an object"}), 400

    if not _valid_dimension(project.get("width")) or not _valid_dimension(project.get("height")):
        return jsonify({"error": "width and height must be positive numbers"}), 400

    try:
        svg = render_project_to_svg(project)
    except (TypeError, ValueError) as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:  # pragma: no cover - defensive export boundary
        return jsonify({"error": f"SVG export failed: {exc}"}), 400

    title = data.get("title") or project.get("title") or "drawing"
    filename = _safe_filename(title)
    if not filename.lower().endswith(".svg"):
        filename += ".svg"

    response = Response(svg, mimetype="image/svg+xml")
    response.headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response
