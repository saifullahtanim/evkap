"use client";

import Link from "next/link";
import { useAuthLocale } from "@/components/auth-locale";
import { ProjectLogo } from "@/components/project-logo";

export function AuthHeader() {
  const { language, setLanguage, t } = useAuthLocale();

  return (
    <header className="auth-topbar">
      <Link href="/login" className="auth-brand" aria-label="EVkap home">
        <ProjectLogo className="brand-logo-auth" priority />
      </Link>
      <div className="auth-header-actions">
        <div className="auth-language-switch" role="group" aria-label={t("Language")}>
          <button type="button" className={language === "en" ? "selected" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button>
          <button type="button" className={language === "bn" ? "selected" : ""} aria-pressed={language === "bn"} onClick={() => setLanguage("bn")}>বাংলা</button>
        </div>
      </div>
    </header>
  );
}
