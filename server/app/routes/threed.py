from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import jwt_required

from ..services.threed_geometry import build_export_payload

threed_bp = Blueprint("threed", __name__)


@threed_bp.post("/export")
@jwt_required()
def export_scene():
    data = request.get_json(silent=True) or {}
    scene = data.get("scene")
    fmt = (data.get("format") or "glb").lower()
    if not scene:
        return jsonify({"error": "scene is required"}), 400

    try:
        payload = build_export_payload(scene, fmt=fmt, logger=current_app.logger)
        return jsonify(payload)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": str(e)}), 400
