import { useEffect, useRef, useState } from "react";
import {
  AlignLeft,
  Braces,
  Circle,
  Code2,
  Copy,
  ChevronDown,
  Clock3,
  Eraser,
  MessageSquareCode,
  Redo2,
  Search,
  Shapes,
  Undo2,
  WrapText,
} from "lucide-react";
import { basicSetup } from "codemirror";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, type Command } from "@codemirror/view";
import {
  copyLineDown,
  indentLess,
  indentMore,
  indentWithTab,
  redo,
  toggleComment,
  undo,
} from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";
import { indentUnit } from "@codemirror/language";
import { autocompletion, snippet } from "@codemirror/autocomplete";
import { python } from "@codemirror/lang-python";
import { oneDark } from "@codemirror/theme-one-dark";
import "./commandbar.css";

interface CodeEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  readOnly?: boolean;
  accentTheme?: "emerald" | "blue" | "violet" | "amber";
  fontSize?: number;
  fontFamily?: "jetbrains" | "fira" | "system";
  wordWrap?: boolean;
  indentSize?: 2 | 4 | 8;
  isDirty?: boolean;
}

const EDIT_COMMANDS: {
  label: string;
  command: Command;
  hint: string;
  icon: typeof Undo2;
}[] = [
  { label: "ย้อนกลับ", command: undo, hint: "Ctrl+Z", icon: Undo2 },
  { label: "ทำซ้ำ", command: redo, hint: "Ctrl+Y", icon: Redo2 },
  { label: "คอมเมนต์", command: toggleComment, hint: "Ctrl+/", icon: MessageSquareCode },
  { label: "ย่อหน้าเข้า", command: indentMore, hint: "Tab", icon: AlignLeft },
  { label: "ย่อหน้าออก", command: indentLess, hint: "Shift+Tab", icon: WrapText },
  { label: "คัดลอกบรรทัด", command: copyLineDown, hint: "Shift+Alt+↓", icon: Copy },
  { label: "ค้นหา", command: openSearchPanel, hint: "Ctrl+F", icon: Search },
];

// ${...} คือช่องที่กด Tab เพื่อข้ามไปแก้ได้
const SNIPPETS: {
  label: string;
  template: string;
  icon: typeof Circle;
}[] = [
  { label: "วงกลม", template: "${circle} = Circle(radius=${1}, color=BLUE)\nself.play(Create(${circle}))", icon: Circle },
  { label: "สี่เหลี่ยม", template: "${square} = Square(side_length=${2}, color=GREEN)\nself.play(Create(${square}))", icon: Shapes },
  { label: "ข้อความ", template: '${text} = Text("${สวัสดี}")\nself.play(Write(${text}))', icon: MessageSquareCode },
  { label: "สมการ", template: '${eq} = MathTex(r"${a^2 + b^2 = c^2}")\nself.play(Write(${eq}))', icon: Braces },
  { label: "กราฟ", template: "axes = Axes(x_range=[-3, 3], y_range=[0, 9])\ngraph = axes.plot(lambda x: ${x**2}, color=YELLOW)\nself.play(Create(axes), Create(graph))", icon: Shapes },
  { label: "แปลงรูป", template: "self.play(Transform(${a}, ${b}))", icon: Shapes },
  { label: "จางหาย", template: "self.play(FadeOut(${obj}))", icon: Eraser },
  { label: "รอ", template: "self.wait(${1})", icon: Clock3 },
];

const SCENE =
  "class ${MyScene}(Scene):\n\tdef construct(self):\n\t\t${self.wait()}";

function insertSnippet(view: EditorView, template: string) {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  let indent = /^\s*/.exec(line.text)![0];
  const code = line.text.trim();
  if (code.endsWith(":")) indent += "    ";
  // บรรทัดว่างแทรกตรงนั้นเลย บรรทัดที่มีโค้ดให้ขึ้นบรรทัดใหม่ก่อน
  const from = code ? line.to : line.from;
  const prefix = code ? "\n" + indent : indent;
  view.dispatch({
    changes: { from, to: line.to, insert: prefix },
    selection: { anchor: from + prefix.length },
  });
  const pos = from + prefix.length;
  snippet(template)(view, null, pos, pos);
}

function insertScene(view: EditorView) {
  const end = view.state.doc.length;
  view.dispatch({
    changes: { from: end, insert: "\n\n" },
    selection: { anchor: end + 2 },
  });
  snippet(SCENE)(view, null, end + 2, end + 2);
}

const theme = EditorView.theme({
  "&": { height: "100%", backgroundColor: "#101318" },
  ".cm-scroller": {
    lineHeight: "1.6",
    overflow: "auto",
  },
  ".cm-gutters": {
    backgroundColor: "#101318",
    color: "#737d8b",
    borderRight: "1px solid #252b34",
  },
  ".cm-activeLineGutter": { backgroundColor: "#1b2027", color: "#22c55e" },
  ".cm-activeLine": { backgroundColor: "rgba(255, 255, 255, 0.035)" },
  ".cm-selectionBackground, ::selection": {
    backgroundColor: "rgba(16, 185, 129, 0.24) !important",
  },
  ".cm-cursor": { borderLeftColor: "#10b981" },
  ".cm-tooltip": { zIndex: "20" },
  ".cm-tooltip-autocomplete": {
    maxHeight: "min(35vh, 15rem)",
    maxWidth: "calc(100vw - 2rem)",
    overflowY: "auto",
    overscrollBehavior: "contain",
  },
});

const FONT_STACKS = {
  jetbrains: "'JetBrains Mono', 'Fira Code', ui-monospace, monospace",
  fira: "'Fira Code', 'JetBrains Mono', ui-monospace, monospace",
  system: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
} as const;

const ACCENT_COLORS = {
  emerald: { cursor: "#10b981", selection: "rgba(16, 185, 129, 0.24)" },
  blue: { cursor: "#38bdf8", selection: "rgba(56, 189, 248, 0.24)" },
  violet: { cursor: "#a78bfa", selection: "rgba(167, 139, 250, 0.24)" },
  amber: { cursor: "#fbbf24", selection: "rgba(251, 191, 36, 0.24)" },
} as const;

export function CodeEditor({
  value,
  onChange,
  readOnly = false,
  accentTheme = "emerald",
  fontSize = 14,
  fontFamily = "jetbrains",
  wordWrap = false,
  indentSize = 4,
  isDirty = false,
}: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lockRef = useRef(new Compartment());
  const fontRef = useRef(new Compartment());
  const indentRef = useRef(new Compartment());
  const wrapRef = useRef(new Compartment());
  const [selectedSnippet, setSelectedSnippet] = useState("");
  const [cursor, setCursor] = useState(() => ({
    line: 1,
    column: 1,
    totalLines: value.split("\n").length,
  }));

  useEffect(() => {
    if (!containerRef.current) return;
    const view = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          python(),
          oneDark,
          theme,
          keymap.of([indentWithTab]),
          autocompletion({ aboveCursor: true }),
          fontRef.current.of(
            EditorView.theme({
              "&": { fontSize: `${fontSize}px` },
              ".cm-scroller": { fontFamily: FONT_STACKS[fontFamily] },
              ".cm-selectionBackground, ::selection": {
                backgroundColor: `${ACCENT_COLORS[accentTheme].selection} !important`,
              },
              ".cm-cursor": { borderLeftColor: ACCENT_COLORS[accentTheme].cursor },
            })
          ),
          indentRef.current.of(indentUnit.of(" ".repeat(indentSize))),
          wrapRef.current.of(wordWrap ? EditorView.lineWrapping : []),
          lockRef.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
            if (u.docChanged || u.selectionSet) {
              const line = u.state.doc.lineAt(u.state.selection.main.head);
              setCursor({
                line: line.number,
                column: u.state.selection.main.head - line.from + 1,
                totalLines: u.state.doc.lines,
              });
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => view.destroy();
    // สร้าง editor ครั้งเดียว ประวัติ undo จึงไม่หายตอนเรนเดอร์
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: lockRef.current.reconfigure(EditorState.readOnly.of(readOnly)),
    });
  }, [readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: fontRef.current.reconfigure(
        EditorView.theme({
          "&": { fontSize: `${fontSize}px` },
          ".cm-scroller": { fontFamily: FONT_STACKS[fontFamily] },
          ".cm-selectionBackground, ::selection": {
            backgroundColor: `${ACCENT_COLORS[accentTheme].selection} !important`,
          },
          ".cm-cursor": { borderLeftColor: ACCENT_COLORS[accentTheme].cursor },
        })
      ),
    });
  }, [accentTheme, fontFamily, fontSize]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: indentRef.current.reconfigure(
        indentUnit.of(" ".repeat(indentSize))
      ),
    });
  }, [indentSize]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: wrapRef.current.reconfigure(
        wordWrap ? EditorView.lineWrapping : []
      ),
    });
  }, [wordWrap]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  const button = (
    label: string,
    action: (v: EditorView) => void,
    hint?: string,
    Icon?: typeof Undo2
  ) => (
    <button
      key={label}
      type="button"
      className="cmd-btn"
      title={hint ? `${label} (${hint})` : label}
      aria-label={label}
      disabled={readOnly}
      onClick={() => {
        const view = viewRef.current;
        if (!view) return;
        action(view);
        if (action !== openSearchPanel) view.focus();
      }}
    >
      {Icon && <Icon size={15} strokeWidth={1.8} aria-hidden="true" />}
      <span>{label}</span>
    </button>
  );

  const insertSelectedSnippet = (selection: string) => {
    setSelectedSnippet("");
    const view = viewRef.current;
    if (!view || !selection) return;
    if (selection === "scene") {
      insertScene(view);
    } else {
      const selected = SNIPPETS.find((item) => item.label === selection);
      if (selected) insertSnippet(view, selected.template);
    }
    view.focus();
  };

  return (
    <div className="editor-with-commands">
      <div className="editor-tabbar">
        <div className="editor-file-tab" aria-current="page">
          <Code2 size={14} aria-hidden="true" />
          <span>scene.py</span>
          {isDirty && <span className="editor-file-dot" aria-label="มีการแก้ไขที่ยังไม่บันทึก" />}
        </div>
        <span className="editor-breadcrumb">Python <span>›</span> Manim Scene</span>
      </div>

      <div className="editor-actionbar">
        <div className="cmd-row" role="toolbar" aria-label="คำสั่งแก้ไข">
          {EDIT_COMMANDS.map(({ label, command, hint, icon }) =>
            button(label, command, hint, icon)
          )}
        </div>
        <label className="snippet-select-wrap">
          <Braces size={15} aria-hidden="true" />
          <select
            value={selectedSnippet}
            onChange={(event) => insertSelectedSnippet(event.target.value)}
            disabled={readOnly}
            aria-label="แทรกโค้ด Manim"
          >
            <option value="" disabled>แทรกโค้ด…</option>
            <option value="scene">โครงสร้างฉากใหม่</option>
            {SNIPPETS.map(({ label }) => (
              <option key={label} value={label}>{label}</option>
            ))}
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </label>
      </div>
      <div ref={containerRef} className="code-editor-host" />
      <div className="editor-statusbar" aria-label="ตำแหน่งเคอร์เซอร์ในโค้ด">
        <span>Python</span>
        <span>UTF-8</span>
        <span>Spaces: {indentSize}</span>
        <span className="editor-status-spacer" />
        <span>Ln {cursor.line}, Col {cursor.column}</span>
        <span>{cursor.totalLines} lines</span>
      </div>
    </div>
  );
}
