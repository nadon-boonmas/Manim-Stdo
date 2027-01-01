import ast
from typing import Optional


KNOWN_SCENE_BASES = {
    "Scene",
    "ThreeDScene",
    "MovingCameraScene",
    "ZoomedScene",
    "VectorScene",
    "LinearTransformationScene",
    "SampleSpaceScene",
    "GraphScene",
    "NumberLineScene",
    "VoiceoverScene",
}


class SceneDetectionError(ValueError):
    """Raised when Python syntax is invalid or no Manim Scene class is found."""


def _extract_base_name(node: ast.expr) -> Optional[str]:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    return None


def detect_scene_name(code: str, requested_scene: Optional[str] = None) -> str:
    """Safely parse Python source via AST and return the target Manim Scene class name."""
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        line_info = f"line {exc.lineno}" if exc.lineno else "unknown line"
        col_info = f", col {exc.offset}" if exc.offset else ""
        detail = exc.msg or "invalid syntax"
        snippet = f"\n  {exc.text.rstrip()}" if exc.text else ""
        raise SceneDetectionError(
            f"Python SyntaxError at {line_info}{col_info}: {detail}{snippet}"
        ) from exc

    all_classes: list[str] = []
    scene_classes: list[str] = []
    known_scenes = set(KNOWN_SCENE_BASES)

    for node in tree.body:
        if isinstance(node, ast.ClassDef):
            all_classes.append(node.name)
            base_names = [
                name for base in node.bases if (name := _extract_base_name(base)) is not None
            ]
            if any(
                b in known_scenes or b.endswith("Scene")
                for b in base_names
            ):
                scene_classes.append(node.name)
                known_scenes.add(node.name)

    if requested_scene:
        cleaned = requested_scene.strip()
        if not cleaned.isidentifier():
            raise SceneDetectionError(f"Invalid scene_name '{cleaned}'.")
        if cleaned not in all_classes:
            available = ", ".join(scene_classes) if scene_classes else "none"
            raise SceneDetectionError(
                f"Scene class '{cleaned}' was not found in your code. Detected scenes: {available}."
            )
        return cleaned

    if not scene_classes:
        raise SceneDetectionError(
            "No Manim Scene class found. Define a class inheriting from Scene (e.g., `class MyScene(Scene):`)."
        )

    # Pick the last defined Scene subclass (standard when helper base scenes precede the main scene)
    return scene_classes[-1]


def estimate_scene_animation_count(code: str, scene_name: str) -> int:
    """Estimate animation steps from direct play/wait calls in the target construct method."""
    tree = ast.parse(code)
    scene_class = next(
        (
            node
            for node in tree.body
            if isinstance(node, ast.ClassDef) and node.name == scene_name
        ),
        None,
    )
    if scene_class is None:
        return 0

    construct = next(
        (
            node
            for node in scene_class.body
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
            and node.name == "construct"
        ),
        None,
    )
    if construct is None:
        return 0

    return sum(
        1
        for node in ast.walk(construct)
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Attribute)
        and node.func.attr in {"play", "wait"}
        and isinstance(node.func.value, ast.Name)
        and node.func.value.id == "self"
    )
