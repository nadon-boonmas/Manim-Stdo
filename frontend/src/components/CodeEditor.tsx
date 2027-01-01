import { useEffect, useRef } from "react";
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
}

const EDIT_COMMANDS: [string, Command, string?][] = [
  ["ย้อนกลับ", undo, "Ctrl+Z"],
  ["ทำซ้ำ", redo, "Ctrl+Y"],
  ["คอมเมนต์", toggleComment, "Ctrl+/"],
  ["ย่อหน้าเข้า", indentMore, "Tab"],
  ["ย่อหน้าออก", indentLess, "Shift+Tab"],
  ["คัดลอกบรรทัด", copyLineDown, "Shift+Alt+↓"],
  ["ค้นหา", openSearchPanel, "Ctrl+F"],
];

// ${...} คือช่องที่กด Tab เพื่อข้ามไปแก้ได้
const SNIPPETS: [string, string][] = [
  ["วงกลม", "${circle} = Circle(radius=${1}, color=BLUE)\nself.play(Create(${circle}))"],
  ["สี่เหลี่ยม", "${square} = Square(side_length=${2}, color=GREEN)\nself.play(Create(${square}))"],
  ["ข้อความ", '${text} = Text("${สวัสดี}")\nself.play(Write(${text}))'],
  ["สมการ", '${eq} = MathTex(r"${a^2 + b^2 = c^2}")\nself.play(Write(${eq}))'],
  ["กราฟ", "axes = Axes(x_range=[-3, 3], y_range=[0, 9])\ngraph = axes.plot(lambda x: ${x**2}, color=YELLOW)\nself.play(Create(axes), Create(graph))"],
  ["แปลงรูป", "self.play(Transform(${a}, ${b}))"],
  ["จางหาย", "self.play(FadeOut(${obj}))"],
  ["รอ", "self.wait(${1})"],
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
  "&": { height: "100%", fontSize: "14px", backgroundColor: "#0c110e" },
  ".cm-scroller": {
    fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, Menlo, Consolas, monospace",
    lineHeight: "1.6",
    overflow: "auto",
  },
  ".cm-gutters": {
    backgroundColor: "#0c110e",
    color: "#52635a",
    borderRight: "1px solid #1b2821",
  },
  ".cm-activeLineGutter": { backgroundColor: "#121c16", color: "#10b981" },
  ".cm-activeLine": { backgroundColor: "rgba(16, 185, 129, 0.06)" },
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

export function CodeEditor({ value, onChange, readOnly = false }: CodeEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const lockRef = useRef(new Compartment());

  useEffect(() => {
    if (!containerRef.current) return;
    const view = new EditorView({
      parent: containerRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          python(),
          indentUnit.of("    "),
          oneDark,
          theme,
          keymap.of([indentWithTab]),
          autocompletion({ aboveCursor: true }),
          lockRef.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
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
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  const button = (label: string, action: (v: EditorView) => void, hint?: string) => (
    <button
      key={label}
      type="button"
      className="cmd-btn"
      title={hint}
      disabled={readOnly}
      onClick={() => {
        const view = viewRef.current;
        if (!view) return;
        action(view);
        if (action !== openSearchPanel) view.focus();
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="editor-with-commands">
      <div className="cmd-row" role="toolbar" aria-label="คำสั่งแก้ไข">
        {EDIT_COMMANDS.map(([label, cmd, hint]) => button(label, cmd, hint))}
      </div>
      <div className="cmd-row cmd-row-insert" role="toolbar" aria-label="แทรกโค้ด Manim">
        {button("+ ฉากใหม่", insertScene)}
        {SNIPPETS.map(([label, tpl]) =>
          button("+ " + label, (v) => insertSnippet(v, tpl), "แทรกโค้ด " + label)
        )}
      </div>
      <div ref={containerRef} className="code-editor-host" />
    </div>
  );
}
