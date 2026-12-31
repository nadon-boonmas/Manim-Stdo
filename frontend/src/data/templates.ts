export interface CodeTemplate {
  id: string;
  labelTh: string;
  labelEn: string;
  code: string;
}

export const CODE_TEMPLATES: CodeTemplate[] = [
  {
    id: "thai-text",
    labelTh: "ข้อความไทย & สมการ",
    labelEn: "Thai Text & Formula",
    code: `from manim import *

class ThaiIntroScene(Scene):
    def construct(self):
        title = Text(
            "สวัสดี Manim ภาษาไทย!",
            font="Noto Sans Thai",
            font_size=42,
            color=GREEN_B,
        ).to_edge(UP, buff=0.8)

        formula = MathTex(r"a^2 + b^2 = c^2", font_size=64)
        caption = Text(
            "ทฤษฎีบทพีทาโกรัส",
            font="Noto Sans Thai",
            font_size=28,
            color=TEAL_A,
        ).next_to(formula, DOWN, buff=0.5)

        self.play(Write(title))
        self.play(Write(formula))
        self.play(FadeIn(caption, shift=UP * 0.2))
        self.play(Indicate(formula, color=GREEN))
        self.wait(1.5)
`,
  },
  {
    id: "basic-2d",
    labelTh: "เรขาคณิต 2D พื้นฐาน",
    labelEn: "2D Basic",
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
    labelTh: "สมการคณิตศาสตร์ (MathTex)",
    labelEn: "MathTex Formula",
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
    labelTh: "พื้นผิว 3 มิติ (3D Surface)",
    labelEn: "3D Surface",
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
