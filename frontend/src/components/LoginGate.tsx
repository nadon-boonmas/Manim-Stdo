import { useEffect, useRef, useState } from "react";
import {
  Languages,
  Loader2,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import {
  ApiError,
  loginWithDevBypass,
  loginWithGoogle,
} from "../api/renderApi";
import { TRANSLATIONS, type Language } from "../i18n/translations";
import type { AuthConfig, UserProfile } from "../types/auth";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
              shape?: "rectangular" | "pill";
              width?: number;
              locale?: string;
            }
          ) => void;
        };
      };
    };
  }
}

interface LoginGateProps {
  authConfig: AuthConfig;
  lang: Language;
  onToggleLang: () => void;
  onAuthenticated: (user: UserProfile) => void;
  initialError?: string | null;
}

export function LoginGate({
  authConfig,
  lang,
  onToggleLang,
  onAuthenticated,
  initialError = null,
}: LoginGateProps) {
  const t = TRANSLATIONS[lang];
  const [rememberMe, setRememberMe] = useState(true);
  const rememberMeRef = useRef(rememberMe);
  rememberMeRef.current = rememberMe;

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const effectiveClientId =
    import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ||
    authConfig.google_client_id;

  useEffect(() => {
    setError(initialError);
  }, [initialError]);

  useEffect(() => {
    if (!effectiveClientId || !googleBtnRef.current) return;

    let cancelled = false;
    let timerId: number | null = null;

    const initGoogleButton = () => {
      if (cancelled || !googleBtnRef.current) return;
      const gsi = window.google?.accounts?.id;
      if (!gsi) {
        timerId = window.setTimeout(initGoogleButton, 200);
        return;
      }

      googleBtnRef.current.innerHTML = "";
      gsi.initialize({
        client_id: effectiveClientId,
        callback: async (response) => {
          if (!response.credential) {
            setError("Google Sign-In did not return a credential.");
            return;
          }
          setSubmitting(true);
          setError(null);
          try {
            const session = await loginWithGoogle(
              response.credential,
              rememberMeRef.current
            );
            onAuthenticated(session.user);
          } catch (err) {
            if (err instanceof ApiError) {
              setError(err.message);
            } else {
              setError("Failed to sign in with Google.");
            }
          } finally {
            setSubmitting(false);
          }
        },
      });

      gsi.renderButton(googleBtnRef.current, {
        theme: "filled_black",
        size: "large",
        text: "continue_with",
        shape: "rectangular",
        width: 320,
        locale: lang === "th" ? "th" : "en",
      });
    };

    initGoogleButton();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [effectiveClientId, lang, onAuthenticated]);

  const handleDevLogin = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const session = await loginWithDevBypass(rememberMe);
      onAuthenticated(session.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to sign in with Dev Mode.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-shell">
      <div className="login-lang-corner">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onToggleLang}
        >
          <Languages size={14} />
          <span>{lang === "th" ? "TH / EN" : "EN / TH"}</span>
        </button>
      </div>

      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark login-brand-mark">
            <Sparkles size={22} />
          </div>
          <div>
            <h1>{t.loginTitle}</h1>
            <p>{t.loginSubtitle}</p>
          </div>
        </div>

        <label className="remember-box">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            disabled={submitting}
          />
          <div>
            <span className="remember-title">
              <ShieldCheck size={15} className="accent-icon" />
              {t.rememberMeLabel}
            </span>
            <span className="remember-hint">{t.rememberMeHint}</span>
          </div>
        </label>

        {error && (
          <div className="console-error-banner login-error" role="alert">
            {error}
          </div>
        )}

        <div className="login-actions">
          {effectiveClientId ? (
            <div className="google-btn-wrap">
              {submitting && (
                <div className="login-loading-overlay">
                  <Loader2 size={18} className="spin" />
                </div>
              )}
              <div ref={googleBtnRef} className="google-btn-host" />
            </div>
          ) : null}

          {authConfig.dev_bypass_enabled && !effectiveClientId && (
            <>
              <button
                type="button"
                className="btn btn-primary login-dev-btn"
                onClick={handleDevLogin}
                disabled={submitting}
              >
                {submitting ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <Terminal size={16} />
                )}
                <span>{t.devLoginButton}</span>
              </button>
              <p className="login-dev-hint">{t.devLoginHint}</p>
              <div className="login-setup-tip">
                <strong>{t.googleSetupTitle}</strong>
                <span>{t.googleSetupDesc}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
