export interface CodeTemplate {
  id: string;
  label: string;
  code: string;
}

export const CODE_TEMPLATES: CodeTemplate[] = [
  {
    id: "basic-2d",
    label: "2D Basic",
    code: `from manim import *

class CreateCircleAndSquare(Scene):
    def construct(self):
        circle = Circle(radius=1.2, color=GREEN, fill_opacity=0.25)
        square = Square(side_length=2.2, color=TEAL)

        title = Text("Manim Studio", font_size=36).to_edge(UP)

        self.play(Write(title))
        self.play(Create(square))
        self.play(Transform(square, circle))
        self.wait(1)
`,
  },
  {
    id: "mathtex",
    label: "MathTex Formula",
    code: `from manim import *

class EulerIdentity(Scene):
    def construct(self):
        equation = MathTex(r"e^{i\\pi} + 1 = 0", font_size=64)
        subtitle = Text("Euler's Identity", font_size=28, color=GREEN_B).next_to(
            equation, DOWN, buff=0.6
        )

        self.play(Write(equation))
        self.play(FadeIn(subtitle, shift=UP * 0.2))
        self.play(Indicate(equation, color=GREEN))
        self.wait(1.5)
`,
  },
  {
    id: "3d-surface",
    label: "3D Surface",
    code: `from manim import *

class WaveSurface3D(ThreeDScene):
    def construct(self):
        axes = ThreeDAxes()
        surface = Surface(
            lambda u, v: axes.c2p(u, v, 0.5 * np.sin(u) * np.cos(v)),
            u_range=[-3, 3],
            v_range=[-3, 3],
            resolution=(24, 24),
            fill_opacity=0.8,
            checkerboard_colors=[GREEN_D, TEAL_D],
        )

        self.set_camera_orientation(phi=65 * DEGREES, theta=-45 * DEGREES)
        self.play(Create(axes), Create(surface))
        self.begin_ambient_camera_rotation(rate=0.35)
        self.wait(3)
        self.stop_ambient_camera_rotation()
`,
  },
];
