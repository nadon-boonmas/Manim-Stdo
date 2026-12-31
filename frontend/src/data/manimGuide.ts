export interface GuideSection {
  id: string;
  titleTh: string;
  titleEn: string;
  summaryTh: string;
  summaryEn: string;
  tipsTh: string[];
  tipsEn: string[];
  code: string;
}

export const MANIM_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "scene-lifecycle",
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
];
