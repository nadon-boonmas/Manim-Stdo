import { Check, Palette, RotateCcw, Settings2, Type } from "lucide-react";
import {
  DEFAULT_EDITOR_PREFERENCES,
  type AccentTheme,
  type CodeFontFamily,
  type EditorPreferences,
  type IndentSize,
} from "../types/editor";
import { TRANSLATIONS, type Language } from "../i18n/translations";

interface SettingsPageProps {
  lang: Language;
  value: EditorPreferences;
  onChange: (next: EditorPreferences) => void;
  onClose: () => void;
}

const ACCENT_THEMES: AccentTheme[] = ["emerald", "blue", "violet", "amber"];

export function SettingsPage({
  lang,
  value,
  onChange,
  onClose,
}: SettingsPageProps) {
  const t = TRANSLATIONS[lang];
  const update = (patch: Partial<EditorPreferences>) =>
    onChange({ ...value, ...patch });
  const previewIndent = " ".repeat(value.indentSize);
  const accentLabels = {
    emerald: t.accentEmerald,
    blue: t.accentBlue,
    violet: t.accentViolet,
    amber: t.accentAmber,
  };

  return (
    <section className="settings-page" aria-labelledby="settings-page-title">
      <header className="settings-page-header">
        <div>
          <div className="settings-eyebrow">{t.settingsEyebrow}</div>
          <h2 id="settings-page-title">
            <Settings2 size={22} />
            {t.settingsTitle}
          </h2>
          <p>{t.settingsSubtitle}</p>
        </div>
        <div className="settings-header-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onChange(DEFAULT_EDITOR_PREFERENCES)}
          >
            <RotateCcw size={14} />
            <span>{t.settingsReset}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onClose}
          >
            <Check size={14} />
            <span>{t.settingsDone}</span>
          </button>
        </div>
      </header>

      <div className="settings-content">
        <section className="settings-card">
          <div className="settings-card-heading">
            <Palette size={18} className="settings-card-icon" />
            <div>
              <h3>{t.settingsAppearance}</h3>
              <p>{t.settingsAppearanceHint}</p>
            </div>
          </div>

          <fieldset className="settings-field">
            <legend>{t.settingsAccentColor}</legend>
            <div className="accent-options">
              {ACCENT_THEMES.map((theme) => (
                <button
                  type="button"
                  key={theme}
                  className={`accent-option accent-${theme} ${
                    value.accentTheme === theme ? "selected" : ""
                  }`}
                  aria-pressed={value.accentTheme === theme}
                  onClick={() => update({ accentTheme: theme })}
                >
                  <span className="accent-option-dot" />
                  <span>{accentLabels[theme]}</span>
                  {value.accentTheme === theme && <Check size={15} />}
                </button>
              ))}
            </div>
          </fieldset>
        </section>

        <section className="settings-card">
          <div className="settings-card-heading">
            <Type size={18} className="settings-card-icon" />
            <div>
              <h3>{t.settingsEditor}</h3>
              <p>{t.settingsEditorHint}</p>
            </div>
          </div>

          <label className="settings-field">
            <span className="settings-field-label">
              {t.settingsFontSize}
              <output>{value.fontSize}px</output>
            </span>
            <input
              type="range"
              min="12"
              max="22"
              step="1"
              value={value.fontSize}
              onChange={(event) =>
                update({ fontSize: Number(event.target.value) })
              }
            />
            <span className="settings-field-hint">{t.settingsFontSizeHint}</span>
          </label>

          <label className="settings-field">
            <span className="settings-field-label">{t.settingsFontFamily}</span>
            <select
              className="settings-select"
              value={value.fontFamily}
              onChange={(event) =>
                update({ fontFamily: event.target.value as CodeFontFamily })
              }
            >
              <option value="jetbrains">JetBrains Mono</option>
              <option value="fira">Fira Code</option>
              <option value="system">{t.settingsSystemMono}</option>
            </select>
          </label>

          <label className="settings-field">
            <span className="settings-field-label">{t.settingsIndentSize}</span>
            <select
              className="settings-select"
              value={value.indentSize}
              onChange={(event) =>
                update({ indentSize: Number(event.target.value) as IndentSize })
              }
            >
              <option value={2}>2 {t.settingsSpaces}</option>
              <option value={4}>4 {t.settingsSpaces}</option>
              <option value={8}>8 {t.settingsSpaces}</option>
            </select>
          </label>

          <label className="settings-toggle">
            <span>
              <strong>{t.settingsWordWrap}</strong>
              <small>{t.settingsWordWrapHint}</small>
            </span>
            <input
              type="checkbox"
              checked={value.wordWrap}
              onChange={(event) => update({ wordWrap: event.target.checked })}
            />
          </label>
        </section>

        <section className="settings-preview-card">
          <span>{t.settingsPreview}</span>
          <pre
            className={`settings-code-preview font-${value.fontFamily}`}
            style={{
              fontSize: `${value.fontSize}px`,
              whiteSpace: value.wordWrap ? "pre-wrap" : "pre",
            }}
          >
            <code>
              <span className="preview-keyword">class</span> MyScene(Scene):
              {"\n"}{previewIndent}<span className="preview-keyword">def</span> construct(self):
              {"\n"}{previewIndent.repeat(2)}self.play(Create(Circle(color=GREEN)))
              {"\n"}{previewIndent.repeat(2)}self.wait(1)
            </code>
          </pre>
        </section>
      </div>
    </section>
  );
}
