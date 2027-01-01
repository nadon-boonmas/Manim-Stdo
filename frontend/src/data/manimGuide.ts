export interface GuideSection {
  id: string;
  category: GuideCategory;
  titleTh: string;
  titleEn: string;
  summaryTh: string;
  summaryEn: string;
  tipsTh: string[];
  tipsEn: string[];
  code: string;
}

export type GuideCategory =
  | "scenes"
  | "animations"
  | "objects"
  | "latex"
  | "colors"
  | "graphs"
  | "camera"
  | "helpers";

export const MANIM_GUIDE_CATEGORIES: {
  id: GuideCategory;
  titleTh: string;
  titleEn: string;
}[] = [
  { id: "scenes", titleTh: "Scene และกล้อง", titleEn: "Scenes & cameras" },
  { id: "animations", titleTh: "แอนิเมชัน", titleEn: "Animations" },
  { id: "objects", titleTh: "วัตถุและรูปทรง", titleEn: "Objects & shapes" },
  { id: "latex", titleTh: "ข้อความและ LaTeX", titleEn: "Text & LaTeX" },
  { id: "colors", titleTh: "สีและรหัสสี", titleEn: "Colors & hex codes" },
  { id: "graphs", titleTh: "กราฟและพิกัด", titleEn: "Graphs & coordinates" },
  { id: "camera", titleTh: "จัดวางและกล้อง", titleEn: "Layout & camera" },
  { id: "helpers", titleTh: "ตัวช่วยและเวลา", titleEn: "Helpers & timing" },
];

export const MANIM_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "scene-lifecycle",
    category: "scenes",
    titleTh: "1. โครงสร้าง Scene และวงจรชีวิตแอนิเมชัน",
    titleEn: "1. Scene Structure & Animation Lifecycle",
    summaryTh:
      "ทุกแอนิเมชันใน Manim เริ่มต้นจากการสร้างคลาสที่สืบทอดจาก Scene แล้วเขียนคำสั่งทั้งหมดไว้ในเมธอด construct(self)",
    summaryEn:
      "Every Manim animation starts with a class inheriting from Scene and placing your animation sequence inside construct(self).",
    tipsTh: [
      "self.play(...) ใช้สั่งเล่นแอนิเมชัน (เช่น Create, Write, FadeIn)",
      "self.wait(วินาที) ใช้หยุดค้างเฟรมเพื่อให้ผู้ชมอ่านทัน",
      "สำหรับฉาก 3 มิติ ให้เปลี่ยนจาก Scene เป็น ThreeDScene",
    ],
    tipsEn: [
      "self.play(...) runs one or more animations concurrently.",
      "self.wait(seconds) pauses the scene so viewers can read.",
      "Use ThreeDScene instead of Scene for 3D camera movement.",
    ],
    code: `from manim import *

class BasicLifecycle(Scene):
    def construct(self):
        dot = Dot(color=GREEN, radius=0.18)
        label = Text("จุดเริ่มต้น", font="Noto Sans Thai", font_size=28)
        label.next_to(dot, DOWN, buff=0.35)

        self.play(FadeIn(dot), Write(label))
        self.wait(1)
        self.play(dot.animate.shift(RIGHT * 2), label.animate.shift(RIGHT * 2))
        self.wait(1)`,
  },
  {
    id: "thai-and-math",
    category: "latex",
    titleTh: "2. ข้อความภาษาไทย (Text) และสมการ (MathTex)",
    titleEn: "2. Thai Text (Text) & Equations (MathTex)",
    summaryTh:
      "ใช้ Text(..., font='Noto Sans Thai') สำหรับภาษาไทย (รองรับสระและวรรณยุกต์ครบ) และใช้ MathTex(r'...') สำหรับสมการ LaTeX",
    summaryEn:
      "Use Text(..., font='Noto Sans Thai') for Thai text and MathTex(r'...') for LaTeX mathematical formulas.",
    tipsTh: [
      "ฟอนต์ไทยที่ติดตั้งไว้ในระบบ: 'Noto Sans Thai', 'Loma', 'Garuda'",
      "ใส่ r หน้าสตริงใน MathTex เช่น r'\\frac{a}{b}' เพื่อไม่ให้ backslash เพี้ยน",
      "ใช้ font_size เพื่อปรับขนาดตัวอักษรให้พอดีเฟรม",
    ],
    tipsEn: [
      "Pre-installed Thai fonts: 'Noto Sans Thai', 'Loma', 'Garuda'.",
      "Prefix LaTeX strings with r'' (raw string) in MathTex.",
      "Adjust text size cleanly with font_size.",
    ],
    code: `from manim import *

class ThaiAndMath(Scene):
    def construct(self):
        heading = Text(
            "สมการกำลังสอง",
            font="Noto Sans Thai",
            font_size=38,
            color=TEAL_A,
        ).to_edge(UP, buff=0.7)

        eq = MathTex(
            r"x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
            font_size=56,
        )

        self.play(Write(heading))
        self.play(Write(eq))
        self.wait(1.5)`,
  },
  {
    id: "shapes-axes-layout",
    category: "graphs",
    titleTh: "3. รูปทรง กราฟ (Axes) และการจัดตำแหน่ง",
    titleEn: "3. Shapes, Graphs (Axes) & Positioning",
    summaryTh:
      "Manim มีรูปทรงพื้นฐานครบ เช่น Circle, Square, Arrow และระบบพิกัด Axes รวมถึงคำสั่งจัดวางตำแหน่งที่แม่นยำ",
    summaryEn:
      "Manim provides built-in shapes (Circle, Square, Arrow), Axes for plotting, and intuitive relative positioning helpers.",
    tipsTh: [
      ".to_edge(UP / DOWN / LEFT / RIGHT) จัดชิดขอบจอ",
      ".next_to(obj, DIRECTION, buff=0.4) วางถัดจากวัตถุอื่น",
      ".shift(UP * 1.5 + RIGHT * 2) เลื่อนตำแหน่งสัมพัทธ์",
      "VGroup(...).arrange(RIGHT, buff=0.5) จัดเรียงหลายวัตถุเป็นแถว",
    ],
    tipsEn: [
      ".to_edge(UP / DOWN / LEFT / RIGHT) aligns to screen edges.",
      ".next_to(obj, DIRECTION, buff=0.4) places relative to another object.",
      ".shift(UP * 1.5) moves by an offset vector.",
      "VGroup(...).arrange(RIGHT, buff=0.5) spaces multiple objects evenly.",
    ],
    code: `from manim import *

class GraphExample(Scene):
    def construct(self):
        axes = Axes(
            x_range=[-3, 3, 1],
            y_range=[-1, 9, 2],
            x_length=6,
            y_length=4,
            axis_config={"color": GRAY_B},
        )
        curve = axes.plot(lambda x: x**2, color=GREEN)
        label = axes.get_graph_label(curve, label="y = x^2")

        self.play(Create(axes))
        self.play(Create(curve), Write(label))
        self.wait(1.5)`,
  },
  {
    id: "animations-timing",
    category: "animations",
    titleTh: "4. แอนิเมชันหลัก และการปรับเวลา (run_time)",
    titleEn: "4. Core Animations & Timing (run_time)",
    summaryTh:
      "เลือกใช้แอนิเมชันให้เหมาะกับวัตถุ และควบคุมความเร็วด้วย run_time หรือเล่นหลายคำสั่งพร้อมกันใน self.play()",
    summaryEn:
      "Pick the right animation for each object type and control pacing with run_time or concurrent animations inside self.play().",
    tipsTh: [
      "Create(shape) เหมาะกับเส้นและรูปทรง • Write(text) เหมาะกับข้อความ/สมการ",
      "Transform(a, b) แปลงรูปร่างจาก a ไปเป็น b อย่างลื่นไหล",
      "FadeIn / FadeOut / Indicate ใช้เน้นหรือเปลี่ยนฉาก",
      "เพิ่ม run_time=2 เพื่อทำให้แอนิเมชันช้าลง (ค่าเริ่มต้นคือ 1 วินาที)",
    ],
    tipsEn: [
      "Create(shape) for geometry • Write(text) for text and formulas.",
      "Transform(a, b) smoothly morphs object a into b.",
      "FadeIn, FadeOut, and Indicate for transitions and emphasis.",
      "Pass run_time=2 to slow down an animation (default is 1s).",
    ],
    code: `from manim import *

class AnimationTiming(Scene):
    def construct(self):
        sq = Square(side_length=2, color=TEAL, fill_opacity=0.2)
        cir = Circle(radius=1.2, color=GREEN, fill_opacity=0.35)
        note = Text("แปลงรูปทรงใน 2 วินาที", font="Noto Sans Thai", font_size=26)
        note.to_edge(DOWN, buff=0.7)

        self.play(Create(sq), FadeIn(note))
        self.play(Transform(sq, cir), run_time=2)
        self.play(Indicate(sq, color=YELLOW))
        self.play(FadeOut(sq), FadeOut(note))`,
  },
  {
    id: "scene-types",
    category: "scenes",
    titleTh: "Scene แต่ละประเภท",
    titleEn: "Common Scene types",
    summaryTh:
      "เลือกคลาส Scene ให้ตรงกับงาน: ภาพ 2D ใช้ Scene, งาน 3D ใช้ ThreeDScene และงานซูมใช้ MovingCameraScene",
    summaryEn:
      "Choose the scene base that fits: Scene for 2D, ThreeDScene for 3D, and MovingCameraScene for camera zooms.",
    tipsTh: [
      "Scene เหมาะกับงานทั่วไปแบบ 2 มิติ",
      "ThreeDScene เพิ่มกล้อง phi/theta และการหมุนกล้อง",
      "MovingCameraScene ควบคุมกรอบกล้องผ่าน self.camera.frame",
    ],
    tipsEn: [
      "Scene is the standard base for 2D animations.",
      "ThreeDScene provides 3D camera orientation and movement.",
      "MovingCameraScene lets you animate self.camera.frame.",
    ],
    code: `from manim import *

class CameraSceneExample(MovingCameraScene):
    def construct(self):
        shape = Circle(color=BLUE).shift(LEFT)
        self.add(shape)
        self.play(self.camera.frame.animate.scale(0.55).move_to(shape))
        self.wait(1)
        self.play(self.camera.frame.animate.scale(1.8).move_to(ORIGIN))`,
  },
  {
    id: "three-d-scene",
    category: "scenes",
    titleTh: "ฉาก 3 มิติ (ThreeDScene)",
    titleEn: "3D scenes (ThreeDScene)",
    summaryTh:
      "สร้างพื้นผิวสามมิติ ตั้งมุมกล้อง และหมุนกล้องรอบวัตถุด้วย ambient camera rotation",
    summaryEn:
      "Create 3D surfaces, set the camera orientation, and orbit the scene with ambient camera rotation.",
    tipsTh: [
      "พิกัดสามมิติใช้ x, y, z และแกน OUT ชี้ออกจากจอ",
      "Surface ใช้พารามิเตอร์ u_range และ v_range",
      "หยุดการหมุนกล้องด้วย stop_ambient_camera_rotation()",
    ],
    tipsEn: [
      "3D coordinates use x, y, z, with OUT pointing toward the viewer.",
      "Surface domains are controlled by u_range and v_range.",
      "Stop ambient camera rotation with stop_ambient_camera_rotation().",
    ],
    code: `from manim import *

class SurfaceScene(ThreeDScene):
    def construct(self):
        surface = Sphere(radius=1.5, resolution=(16, 24))
        surface.set_color_by_gradient(BLUE, PURPLE)
        self.set_camera_orientation(phi=65 * DEGREES, theta=-45 * DEGREES)
        self.add(surface)
        self.begin_ambient_camera_rotation(rate=0.15)
        self.wait(2)
        self.stop_ambient_camera_rotation()`,
  },
  {
    id: "animation-catalog",
    category: "animations",
    titleTh: "เลือกแอนิเมชันให้เหมาะกับวัตถุ",
    titleEn: "Animation patterns",
    summaryTh:
      "ใช้ Create กับเส้นและรูปทรง, Write กับข้อความ และ FadeIn/FadeOut สำหรับการปรากฏหรือหายไป",
    summaryEn:
      "Use Create for drawn geometry, Write for text, and FadeIn/FadeOut for entrances and exits.",
    tipsTh: [
      "Transform(a, b) เปลี่ยนวัตถุ a ให้เป็น b",
      "ReplacementTransform(a, b) แทนที่ a ด้วย b",
      "AnimationGroup เล่นหลายแอนิเมชันร่วมกัน และ lag_ratio ปรับจังหวะเหลื่อม",
    ],
    tipsEn: [
      "Transform(a, b) morphs a into b.",
      "ReplacementTransform(a, b) replaces a with b.",
      "AnimationGroup combines animations; lag_ratio controls staggering.",
    ],
    code: `from manim import *

class AnimationCatalog(Scene):
    def construct(self):
        square = Square(color=BLUE)
        circle = Circle(color=GREEN)
        title = Text("AnimationGroup", font_size=32)
        self.play(AnimationGroup(Create(square), Write(title), lag_ratio=0.2))
        self.play(ReplacementTransform(square, circle), run_time=1.5)
        self.play(Indicate(circle, color=YELLOW))
        self.play(FadeOut(circle), FadeOut(title))`,
  },
  {
    id: "mobjects",
    category: "objects",
    titleTh: "วัตถุ รูปทรง และกลุ่ม",
    titleEn: "Mobjects, shapes & groups",
    summaryTh:
      "วัตถุทุกชิ้นใน Manim สืบทอดแนวคิด Mobject รวมรูปทรงหลายชิ้นเป็น VGroup เพื่อจัดการพร้อมกัน",
    summaryEn:
      "Manim objects are Mobjects. Group related shapes with VGroup to position and animate them together.",
    tipsTh: [
      "รูปทรงที่ใช้บ่อย: Circle, Square, Rectangle, Triangle, Line, Arrow, Dot",
      "VGroup(a, b, c).arrange(RIGHT, buff=0.3) จัดเรียงเป็นแถว",
      "ใช้ .set_fill(color, opacity=...) และ .set_stroke(color, width=...) ปรับสไตล์",
    ],
    tipsEn: [
      "Common shapes: Circle, Square, Rectangle, Triangle, Line, Arrow, and Dot.",
      "VGroup(a, b, c).arrange(RIGHT, buff=0.3) lays objects out in a row.",
      "Use set_fill and set_stroke to style shapes.",
    ],
    code: `from manim import *

class ShapeGroup(Scene):
    def construct(self):
        shapes = VGroup(
            Circle(color=BLUE),
            Square(color=GREEN),
            Triangle(color=PURPLE),
        ).arrange(RIGHT, buff=0.6)
        shapes.set_fill(opacity=0.2)
        self.play(LaggedStart(*(Create(shape) for shape in shapes), lag_ratio=0.2))
        self.wait(1)`,
  },
  {
    id: "latex",
    category: "latex",
    titleTh: "LaTeX: MathTex, Tex และการจัดรูปสมการ",
    titleEn: "LaTeX: MathTex, Tex & equations",
    summaryTh:
      "MathTex ใช้พิมพ์สมการคณิตศาสตร์, Tex ใช้ข้อความ LaTeX ทั่วไป และ TransformMatchingTex ช่วยจับคู่ส่วนสมการ",
    summaryEn:
      "Use MathTex for math, Tex for general LaTeX, and TransformMatchingTex to morph matching equation parts.",
    tipsTh: [
      "ใส่ r นำหน้าสตริงเพื่อให้ backslash เช่น \\frac ทำงานถูกต้อง",
      "แยกส่วนสมการด้วยหลายอาร์กิวเมนต์เพื่อเลือกจัดสีหรือแปลงเฉพาะส่วน",
      "ภาษาไทยควรใช้ Text และกำหนดฟอนต์ไทย แทนการใส่ใน MathTex",
    ],
    tipsEn: [
      "Prefix LaTeX strings with r so commands like \\frac are preserved.",
      "Pass multiple MathTex parts to color or transform each part separately.",
      "Use Text with a Thai font for Thai prose instead of MathTex.",
    ],
    code: `from manim import *

class LatexExample(Scene):
    def construct(self):
        equation = MathTex(r" x^2 - 1 ", "=", r"(x - 1)(x + 1)")
        equation[0].set_color(BLUE)
        equation[2].set_color(GREEN)
        factored = MathTex(r"x^2 - 1 = (x - 1)(x + 1)")
        self.play(Write(equation))
        self.wait(0.5)
        self.play(TransformMatchingTex(equation, factored))
        self.wait(1)`,
  },
  {
    id: "color-palette",
    category: "colors",
    titleTh: "สีชื่อมาตรฐานและรหัส Hex",
    titleEn: "Named colors & hex codes",
    summaryTh:
      "ใช้สีมาตรฐานของ Manim หรือกำหนดสีเองจากรหัส Hex ด้วย ManimColor",
    summaryEn:
      "Use Manim's named colors or create exact custom colors from hex codes with ManimColor.",
    tipsTh: [
      "สีที่ใช้บ่อย: RED, BLUE, GREEN, YELLOW, PURPLE, ORANGE, WHITE, BLACK, GRAY",
      "เฉดสีสำเร็จรูปมีตั้งแต่ RED_A ถึง RED_E, BLUE_A ถึง BLUE_E และกลุ่มอื่น",
      "กำหนดสีเองได้ เช่น ManimColor('#7C3AED')",
      "opacity มีค่าระหว่าง 0 (โปร่งใส) ถึง 1 (ทึบ)",
    ],
    tipsEn: [
      "Common names: RED, BLUE, GREEN, YELLOW, PURPLE, ORANGE, WHITE, BLACK, GRAY.",
      "Color families include shades such as RED_A through RED_E and BLUE_A through BLUE_E.",
      "Create custom colors with ManimColor('#7C3AED').",
      "Opacity ranges from 0 (transparent) to 1 (opaque).",
    ],
    code: `from manim import *

class ColorPalette(Scene):
    def construct(self):
        colors = [
            BLUE,
            GREEN,
            YELLOW,
            ManimColor("#7C3AED"),
            ManimColor("#F97316"),
        ]
        swatches = VGroup(
            *(Square(side_length=1, fill_color=color, fill_opacity=1, stroke_width=0)
              for color in colors)
        ).arrange(RIGHT, buff=0.2)
        self.play(LaggedStart(*(FadeIn(swatch) for swatch in swatches)))
        self.wait(1)`,
  },
  {
    id: "axes-graphs",
    category: "graphs",
    titleTh: "Axes, กราฟฟังก์ชัน และพิกัด",
    titleEn: "Axes, function graphs & coordinates",
    summaryTh:
      "สร้างแกนด้วย Axes, พล็อตฟังก์ชันด้วย plot และแปลงพิกัดคณิตศาสตร์เป็นตำแหน่งบนจอ",
    summaryEn:
      "Build axes with Axes, plot functions with plot, and convert mathematical coordinates to scene points.",
    tipsTh: [
      "axes.plot(lambda x: x**2, x_range=[-2, 2]) สร้างกราฟ",
      "axes.c2p(x, y) แปลงพิกัดเป็นจุดสำหรับวางวัตถุ",
      "ใช้ get_graph_label หรือ Text เพื่อใส่ชื่อกราฟ",
    ],
    tipsEn: [
      "axes.plot(lambda x: x**2, x_range=[-2, 2]) draws a function.",
      "axes.c2p(x, y) converts coordinates to a scene point.",
      "Label graphs with get_graph_label or Text.",
    ],
    code: `from manim import *

class PlotExample(Scene):
    def construct(self):
        axes = Axes(
            x_range=[-3, 3, 1],
            y_range=[-1, 5, 1],
            axis_config={"include_numbers": True},
        )
        curve = axes.plot(lambda x: x**2, x_range=[-2, 2], color=YELLOW)
        marker = Dot(axes.c2p(1, 1), color=RED)
        self.play(Create(axes))
        self.play(Create(curve), FadeIn(marker))
        self.wait(1)`,
  },
  {
    id: "positioning-camera",
    category: "camera",
    titleTh: "จัดตำแหน่งและควบคุมกล้อง",
    titleEn: "Positioning & camera framing",
    summaryTh:
      "จัดวางวัตถุเทียบกันด้วย next_to, จัดกลุ่มด้วย arrange และใช้ to_edge เพื่อยึดขอบเฟรม",
    summaryEn:
      "Position objects with next_to, lay out groups with arrange, and anchor items to the frame with to_edge.",
    tipsTh: [
      "ทิศทางหลัก: UP, DOWN, LEFT, RIGHT และมุม UL, UR, DL, DR",
      "move_to(ORIGIN) วางกลางเฟรม; shift(RIGHT * 2) เลื่อนสัมพัทธ์",
      "SurroundingRectangle ใช้ทำกรอบล้อมข้อความหรือวัตถุ",
    ],
    tipsEn: [
      "Directions include UP, DOWN, LEFT, RIGHT, and corners UL, UR, DL, DR.",
      "move_to(ORIGIN) centers an object; shift(RIGHT * 2) moves it relatively.",
      "Use SurroundingRectangle to frame a label or object.",
    ],
    code: `from manim import *

class LayoutExample(Scene):
    def construct(self):
        title = Text("พื้นที่ทำงาน", font_size=34).to_edge(UP)
        formula = MathTex(r"a^2 + b^2 = c^2")
        frame = SurroundingRectangle(formula, color=TEAL, buff=0.3)
        group = VGroup(formula, frame).next_to(title, DOWN, buff=1)
        self.play(Write(title))
        self.play(Write(formula), Create(frame))
        self.wait(1)`,
  },
  {
    id: "value-trackers",
    category: "helpers",
    titleTh: "ValueTracker และ updater",
    titleEn: "ValueTracker & updaters",
    summaryTh:
      "ใช้ ValueTracker ควบคุมค่าตัวเลข และ updater ทำให้วัตถุอัปเดตตามค่าแบบต่อเนื่อง",
    summaryEn:
      "Use ValueTracker for numeric state and updaters to keep objects synchronized with changing values.",
    tipsTh: [
      "tracker.animate.set_value(...) เปลี่ยนค่าอย่างลื่นไหล",
      "always_redraw สร้างวัตถุใหม่ทุกเฟรมจากค่าปัจจุบัน",
      "หลีกเลี่ยงงานคำนวณหนักภายใน updater เพราะรันทุกเฟรม",
    ],
    tipsEn: [
      "Animate values with tracker.animate.set_value(...).",
      "always_redraw rebuilds a mobject from the current value each frame.",
      "Avoid expensive calculations inside updaters because they run every frame.",
    ],
    code: `from manim import *

class TrackerExample(Scene):
    def construct(self):
        tracker = ValueTracker(1)
        circle = always_redraw(
            lambda: Circle(radius=tracker.get_value(), color=BLUE)
        )
        label = always_redraw(
            lambda: DecimalNumber(tracker.get_value(), num_decimal_places=1)
                .to_corner(UR)
        )
        self.add(circle, label)
        self.play(tracker.animate.set_value(2), run_time=2)
        self.wait(0.5)`,
  },
];
