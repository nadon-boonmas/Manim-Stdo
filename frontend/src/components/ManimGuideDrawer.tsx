import { useState } from "react";
import { BookOpen, Check, Copy, Play, X } from "lucide-react";
import { MANIM_GUIDE_SECTIONS } from "../data/manimGuide";
import { TRANSLATIONS, type Language } from "../i18n/translations";

interface ManimGuideDrawerProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onUseCode: (code: string) => void;
}

export function ManimGuideDrawer({
  open,
  lang,
  onClose,
  onUseCode,
}: ManimGuideDrawerProps) {
  const t = TRANSLATIONS[lang];
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleCopy = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API fallback ignored if denied
    }
  };

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t.guideDrawerTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="guide-drawer">
        <div className="guide-drawer-header">
          <div className="guide-header-title">
            <BookOpen size={18} className="accent-icon" />
            <div>
              <h2>{t.guideDrawerTitle}</h2>
              <p>{t.guideDrawerSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label={t.close}
          >
            <X size={16} />
          </button>
        </div>

        <div className="guide-drawer-body">
          {MANIM_GUIDE_SECTIONS.map((section) => {
            const title = lang === "th" ? section.titleTh : section.titleEn;
            const summary =
              lang === "th" ? section.summaryTh : section.summaryEn;
            const tips = lang === "th" ? section.tipsTh : section.tipsEn;
            const isCopied = copiedId === section.id;

            return (
              <section key={section.id} className="guide-card">
                <h3>{title}</h3>
                <p className="guide-summary">{summary}</p>
                <ul className="guide-tips">
                  {tips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>

                <div className="guide-code-block">
                  <pre>
                    <code>{section.code}</code>
                  </pre>
                  <div className="guide-code-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleCopy(section.id, section.code)}
                    >
                      {isCopied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{isCopied ? t.copiedCode : t.copyCode}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        onUseCode(section.code);
                        onClose();
                      }}
                    >
                      <Play size={13} />
                      <span>{t.tryInEditor}</span>
                    </button>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
