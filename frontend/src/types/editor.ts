export type AccentTheme = "emerald" | "blue" | "violet" | "amber";
export type CodeFontFamily = "jetbrains" | "fira" | "system";
export type IndentSize = 2 | 4 | 8;

export interface EditorPreferences {
  accentTheme: AccentTheme;
  fontSize: number;
  fontFamily: CodeFontFamily;
  wordWrap: boolean;
  indentSize: IndentSize;
}

export const DEFAULT_EDITOR_PREFERENCES: EditorPreferences = {
  accentTheme: "emerald",
  fontSize: 14,
  fontFamily: "jetbrains",
  wordWrap: false,
  indentSize: 4,
};
