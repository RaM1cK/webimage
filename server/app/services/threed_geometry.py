import base64
from io import BytesIO

import numpy as np
import trimesh


def build_export_payload(scene, fmt="glb", logger=None):
    meshes = []
    for obj in scene.get("objects", []):
        try:
            vertices = np.array(obj.get("vertices", []), dtype=float)
            faces = np.array(obj.get("faces", []), dtype=int)
            if len(vertices) == 0 or len(faces) == 0:
                continue

            mesh = trimesh.Trimesh(vertices=vertices, faces=faces, process=False)
            scale = np.array(obj.get("scale", [1, 1, 1]), dtype=float)
            position = np.array(obj.get("position", [0, 0, 0]), dtype=float)

            if scale.shape == (3,):
                mesh.vertices *= scale
            mesh.apply_translation(position)
            meshes.append(mesh)
        except Exception:
            if logger:
                logger.exception("Failed to process mesh object during 3D export (object_id=%s)", obj.get("id"))
            continue

    if not meshes:
        raise ValueError("No valid meshes to export")

    combined = trimesh.util.concatenate(meshes)
    buffer = BytesIO()
    combined.export(buffer, file_type=fmt)
    buffer.seek(0)

    return {
        "filename": f"scene.{fmt}",
        "contentType": "model/gltf-binary" if fmt == "glb" else "application/octet-stream",
        "dataBase64": base64.b64encode(buffer.read()).decode("ascii"),
    }
