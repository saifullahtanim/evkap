"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, Mail } from "lucide-react";
import type { AccountRole } from "@/lib/account";
import { getSupabaseBrowserClient, isSupabaseBrowserConfigured } from "@/lib/supabase-browser";
import { AuthHeader } from "@/components/auth-header";
import { useAuthLocale } from "@/components/auth-locale";
import { useBrandTransition } from "@/components/brand-transition";
import { ProjectLogo } from "@/components/project-logo";

const roleLabels: Record<AccountRole, string> = {
  PASSENGER: "Passenger",
  DRIVER: "Driver",
  COMMUNITY_ADMIN: "Community Admin",
  SUPER_ADMIN: "Super Admin",
};

export function AuthForm({ role }: { role: AccountRole }) {
  const { t } = useAuthLocale();
  const { showTransition } = useBrandTransition();
  const router = useRouter();
  const configured = isSupabaseBrowserConfigured();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback("");

    if (!configured) {
      setFeedback(t("Sign-in is not configured. Add the Supabase URL and public key to .env.local."));
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError || !signInData.user) {
        setFeedback(t("Those sign-in details were not accepted. Check them and try again."));
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", signInData.user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (profileError || !profile || profile.role !== role) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          setFeedback(t("This account cannot use this sign-in page, and the session could not be cleared. Close this tab and try again."));
          return;
        }
        setFeedback(
          profileError || !profile
            ? t("This account does not have an active EVkap profile. Contact your administrator.")
            : t(`This account is not assigned to the ${roleLabels[role]} workspace.`),
        );
        return;
      }

      const transition = showTransition(300);
      router.replace("/");
      await transition;
    } catch (error) {
      setFeedback(error instanceof Error && t(error.message) !== error.message
        ? t(error.message)
        : t("Something went wrong. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <AuthHeader />

      <div className="auth-layout">
        <section className="auth-card">
          <div className="auth-kicker"><span /> {t(`${roleLabels[role].toUpperCase()} WORKSPACE`)}</div>
          <h1>{t(`${roleLabels[role]} sign in`)}</h1>
          <p className="auth-intro">{t(`Sign in with the account assigned to your ${roleLabels[role]} workspace.`)}</p>

          {!configured && (
            <div className="auth-feedback auth-feedback-error" role="alert">
              <strong>{t("Connect your Supabase project to enable sign-in.")}</strong>
              <span>{t("Add the Project URL and anon or publishable key to `evkap-app/.env.local`, then restart the dev server.")}</span>
              <a href="https://supabase.com/dashboard/" target="_blank" rel="noreferrer">{t("Open Supabase dashboard")} <ArrowRight size={13} /></a>
            </div>
          )}
          {feedback && <div className="auth-feedback auth-feedback-error" role="alert">{feedback}</div>}

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="auth-field">
              <span>{t("Email address")}</span>
              <span className="auth-input-wrap">
                <Mail size={17} />
                <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required type="email" value={email} />
              </span>
            </label>

            <label className="auth-field">
              <span>{t("Password")}</span>
              <span className="auth-input-wrap">
                <KeyRound size={17} />
                <input autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} placeholder={t("Enter your password")} required type={showPassword ? "text" : "password"} value={password} />
                <button className="auth-password-toggle" type="button" aria-label={t(showPassword ? "Hide password" : "Show password")} onClick={() => setShowPassword((value) => !value)}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>

            <button className="auth-submit" disabled={!configured || isSubmitting} type="submit">
              {isSubmitting ? t("Signing in…") : t(`Sign in as ${roleLabels[role]}`)}
              {!isSubmitting && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="auth-switch"><Link href="/login">{t("Choose a different account type")}</Link></div>
          <p className="auth-security-note">{t("Access is based on the role assigned to your account.")}</p>
        </section>
      </div>
      <footer className="auth-footer"><ProjectLogo className="brand-logo-auth-footer" /><span>{t("Local rides, built around your community.")}</span></footer>
    </main>
  );
}
