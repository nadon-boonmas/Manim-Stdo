import { useMemo, useState } from "react";
import { BookOpen, Check, Copy, Play, Search, X } from "lucide-react";
import {
  MANIM_GUIDE_CATEGORIES,
  MANIM_GUIDE_SECTIONS,
  type GuideCategory,
} from "../data/manimGuide";
import { TRANSLATIONS, type Language } from "../i18n/translations";

interface ManimGuidePageProps {
  lang: Language;
  onClose: () => void;
  onUseCode: (code: string) => void;
}

export function ManimGuidePage({
  lang,
  onClose,
  onUseCode,
}: ManimGuidePageProps) {
  const t = TRANSLATIONS[lang];
  const [category, setCategory] = useState<GuideCategory | "all">("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sections = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return MANIM_GUIDE_SECTIONS.filter((section) => {
      if (category !== "all" && section.category !== category) return false;
      if (!query) return true;
      const searchable = [
        section.titleTh,
        section.titleEn,
        section.summaryTh,
        section.summaryEn,
        section.code,
        ...section.tipsTh,
        ...section.tipsEn,
      ]
        .join(" ")
        .toLocaleLowerCase();
      return searchable.includes(query);
    });
  }, [category, search]);

  const handleCopy = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((previous) => (previous === id ? null : previous));
      }, 1800);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <section className="guide-page" aria-labelledby="guide-page-title">
      <header className="guide-page-header">
        <div className="guide-page-heading">
          <div className="guide-page-icon">
            <BookOpen size={22} />
          </div>
          <div>
            <div className="settings-eyebrow">{t.guideEyebrow}</div>
            <h2 id="guide-page-title">{t.guideDrawerTitle}</h2>
            <p>{t.guideDrawerSubtitle}</p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onClose}
        >
          <X size={15} />
          <span>{t.close}</span>
        </button>
      </header>

      <div className="guide-search-wrap">
        <Search size={17} aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t.guideSearchPlaceholder}
          aria-label={t.guideSearchPlaceholder}
        />
        {search && (
          <button type="button" onClick={() => setSearch("")} aria-label={t.close}>
            <X size={15} />
          </button>
        )}
      </div>

      <div className="guide-page-layout">
        <nav className="guide-category-nav" aria-label={t.guideCategoriesLabel}>
          <button
            type="button"
            className={`guide-category-button ${category === "all" ? "active" : ""}`}
            aria-pressed={category === "all"}
            onClick={() => setCategory("all")}
          >
            <span>{t.guideAllCategories}</span>
            <small>{MANIM_GUIDE_SECTIONS.length}</small>
          </button>
          {MANIM_GUIDE_CATEGORIES.map((item) => {
            const title = lang === "th" ? item.titleTh : item.titleEn;
            const count = MANIM_GUIDE_SECTIONS.filter(
              (section) => section.category === item.id
            ).length;
            return (
              <button
                type="button"
                key={item.id}
                className={`guide-category-button ${
                  category === item.id ? "active" : ""
                }`}
                aria-pressed={category === item.id}
                onClick={() => setCategory(item.id)}
              >
                <span>{title}</span>
                <small>{count}</small>
              </button>
            );
          })}
        </nav>

        <div className="guide-articles">
          {sections.length === 0 ? (
            <div className="guide-empty">{t.guideNoResults}</div>
          ) : (
            sections.map((section) => {
              const title = lang === "th" ? section.titleTh : section.titleEn;
              const summary =
                lang === "th" ? section.summaryTh : section.summaryEn;
              const tips = lang === "th" ? section.tipsTh : section.tipsEn;
              const categoryTitle =
                MANIM_GUIDE_CATEGORIES.find(
                  (item) => item.id === section.category
                );
              const isCopied = copiedId === section.id;

              return (
                <article key={section.id} className="guide-article">
                  <div className="guide-article-heading">
                    <span className="guide-article-category">
                      {categoryTitle &&
                        (lang === "th"
                          ? categoryTitle.titleTh
                          : categoryTitle.titleEn)}
                    </span>
                    <h3>{title}</h3>
                    <p>{summary}</p>
                  </div>
                  <ul className="guide-article-tips">
                    {tips.map((tip, index) => (
                      <li key={index}>{tip}</li>
                    ))}
                  </ul>
                  <details className="guide-example">
                    <summary>{t.guideShowExample}</summary>
                    <pre>
                      <code>{section.code}</code>
                    </pre>
                    <div className="guide-example-actions">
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
                  </details>
                </article>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
