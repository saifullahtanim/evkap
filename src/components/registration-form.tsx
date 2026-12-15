"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, CarFront, ChevronDown, KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { AuthHeader } from "@/components/auth-header";
import { useAuthLocale } from "@/components/auth-locale";
import { ProjectLogo } from "@/components/project-logo";
import { apiUrl } from "@/lib/api-client";
import { getSupabaseBrowserClient, isSupabaseBrowserConfigured } from "@/lib/supabase-browser";
import { isPasswordValid } from "@/lib/password-policy";
import type { AccountRole } from "@/lib/account";

const roleLabels: Record<AccountRole, string> = {
  PASSENGER: "Passenger",
  DRIVER: "Driver",
  COMMUNITY_ADMIN: "Community Admin",
  SUPER_ADMIN: "Super Admin",
};

const accountChoices = [
  { role: "PASSENGER", description: "Book and manage your rides", Icon: UserRound },
  { role: "DRIVER", description: "Manage shifts and ride requests", Icon: CarFront },
  { role: "COMMUNITY_ADMIN", description: "Manage a community fleet", Icon: Building2 },
  { role: "SUPER_ADMIN", description: "Manage the EVkap network", Icon: ShieldCheck },
] satisfies { role: AccountRole; description: string; Icon: typeof UserRound }[];

type ApiResponse = {
  error?: string;
  approvalRequired?: boolean;
};

export function RegistrationForm() {
  const { t } = useAuthLocale();
  const router = useRouter();
  const configured = isSupabaseBrowserConfigured();
  const [selectedRole, setSelectedRole] = useState<AccountRole | null>(null);
  const [isRoleOptionsOpen, setIsRoleOptionsOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"details" | "complete">("details");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [approvalRequired, setApprovalRequired] = useState(false);

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback("");
    if (!selectedRole) return;
    if (fullName.trim().length < 2 || !email.trim()) {
      setFeedback(t("Enter a valid full name and email address."));
      return;
    }
    if (!isPasswordValid(password)) {
      setFeedback(t("Choose a password with at least 6 characters."));
      return;
    }
    if (password !== confirmPassword) {
      setFeedback(t("Passwords do not match."));
      return;
    }
    setIsSubmitting(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        setFeedback(t("Your account could not be created. Please try again."));
        return;
      }

      let session = sessionData.session;
      if (session && session.user.email?.toLowerCase() !== email.trim().toLowerCase()) {
        const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
        if (signOutError) {
          setFeedback(t("The current session could not be signed out. Please try again."));
          return;
        }
        session = null;
      }

      if (!session) {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { full_name: fullName.trim(), requested_role: selectedRole } },
        });
        if (signUpError) {
          const accountAlreadyExists = signUpError.code === "user_already_exists"
            || /already (registered|exists)/i.test(signUpError.message);
          if (!accountAlreadyExists) {
            setFeedback(t("Your account could not be created. Please try again."));
            return;
          }

          const { data: existingAccountData, error: existingAccountError } = await supabase.auth.signInWithPassword({
            email: email.trim().toLowerCase(),
            password,
          });
          if (existingAccountError) {
            setFeedback(t("This email already has an account. Enter its existing password to continue with the selected role."));
            return;
          }
          session = existingAccountData.session;
        } else {
          session = signUpData.session;
        }
      }

      if (!session) {
        setFeedback(t("Could not start your session automatically. Please try again or sign in with this account."));
        return;
      }

      const response = await fetch(apiUrl("/api/auth/register-profile"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          fullName: fullName.trim(),
          requestedRole: selectedRole,
        }),
      });
      const result = await response.json() as ApiResponse;
      if (!response.ok) {
        setFeedback(t(result.error ?? "Your account could not be created. Please try again."));
        return;
      }

      if (result.approvalRequired) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          setFeedback(t("Your application was submitted, but sign out failed. Please sign out before continuing."));
          return;
        }
        setApprovalRequired(true);
        setStep("complete");
        setFeedback(t("Your role request is waiting for administrator approval."));
        return;
      }

      setStep("complete");
      setFeedback(t("Your account has been created."));
      router.replace("/");
      router.refresh();
    } catch {
      setFeedback(t("Your account could not be created. Please try again."));
    } finally {
      setIsSubmitting(false);
    }
  }

  const roleName = selectedRole ? t(roleLabels[selectedRole]) : "";

  return (
    <main className="auth-page">
      <AuthHeader />
      <div className="auth-layout">
        <section className="auth-card registration-card">
          <div className="auth-kicker"><span /> {t("Create your EVkap account")}</div>
          {!selectedRole ? (
            <div className="registration-role-picker">
              <h1>{t("Select account type")}</h1>
              <p className="auth-intro">{t("Choose an account type to continue.")}</p>
              <button
                aria-controls="registration-role-options"
                aria-expanded={isRoleOptionsOpen}
                className="registration-role-trigger"
                onClick={() => setIsRoleOptionsOpen((open) => !open)}
                type="button"
              >
                <span>{t("Choose account type")}</span>
                <ChevronDown className={isRoleOptionsOpen ? "registration-role-chevron is-open" : "registration-role-chevron"} size={18} />
              </button>
              {isRoleOptionsOpen && (
                <div className="registration-role-options" id="registration-role-options">
                  {accountChoices.map(({ role: accountRole, description, Icon }) => (
                    <button
                      className="registration-role-option"
                      key={accountRole}
                      onClick={() => {
                        setSelectedRole(accountRole);
                        setIsRoleOptionsOpen(false);
                      }}
                      type="button"
                    >
                      <span className="registration-role-icon"><Icon size={18} /></span>
                      <span className="registration-role-copy">
                        <strong>{t(roleLabels[accountRole])}</strong>
                        <small>{t(description)}</small>
                      </span>
                      <ArrowRight size={16} />
                    </button>
                  ))}
                </div>
              )}
              <div className="auth-switch"><Link href="/login">{t("Back to sign in")}</Link></div>
            </div>
          ) : (
            <>
              <div className="registration-role-heading">
                <h1>{roleName}</h1>
                {step === "details" && (
                  <button className="registration-change-role" onClick={() => { setSelectedRole(null); setFeedback(""); }} type="button">
                    {t("Change account type")}
                  </button>
                )}
              </div>
              <p className="auth-intro">
                {approvalRequired
                  ? t("An administrator must approve this workspace request before it becomes active.")
                  : t("Register for this workspace")}
              </p>

              {step === "complete" ? (
                <div className="registration-complete" role="status">
                  <strong>{approvalRequired ? t("Application submitted") : t("Your account has been created.")}</strong>
                  <p>{approvalRequired
                    ? t("An administrator must approve this workspace request before it becomes active.")
                    : t("Your account has been created.")}</p>
                  <Link className="auth-submit registration-link-button" href={approvalRequired ? `/login/${selectedRole.toLowerCase().replaceAll("_", "-")}` : "/login"}>
                    {t("Sign in")} <ArrowRight size={16} />
                  </Link>
                </div>
              ) : (
                <form className="auth-form" onSubmit={handleRegister}>
                  <label className="auth-field">
                    <span>{t("Full name")}</span>
                    <span className="auth-input-wrap"><UserRound size={17} /><input autoComplete="name" maxLength={120} minLength={2} onChange={(event) => setFullName(event.target.value)} required value={fullName} /></span>
                  </label>
                  <label className="auth-field">
                    <span>{t("Email address")}</span>
                    <span className="auth-input-wrap"><Mail size={17} /><input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></span>
                  </label>
                  <label className="auth-field">
                    <span>{t("Password")}</span>
                    <span className="auth-input-wrap"><KeyRound size={17} /><input autoComplete="new-password" maxLength={72} minLength={6} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></span>
                  </label>
                  <label className="auth-field">
                    <span>{t("Confirm password")}</span>
                    <span className="auth-input-wrap"><KeyRound size={17} /><input autoComplete="new-password" maxLength={72} minLength={6} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} /></span>
                  </label>
                  <p className="registration-password-note">{t("Use at least 6 characters.")}</p>
                  <button className="auth-submit" disabled={!configured || isSubmitting} type="submit">
                    {isSubmitting ? t("Creating account…") : t("Create account")}
                    {!isSubmitting && <ArrowRight size={17} />}
                  </button>
                </form>
              )}

              {feedback && step !== "complete" && <div className="auth-feedback auth-feedback-error" role="alert">{feedback}</div>}
              {feedback && step === "complete" && <p className="registration-feedback" role="status">{feedback}</p>}
              {!configured && step === "details" && (
                <div className="auth-feedback auth-feedback-error" role="alert">
                  {t("Sign-in is not configured. Add the Supabase URL and public key to .env.local.")}
                </div>
              )}
              {step !== "complete" && <div className="auth-switch"><Link href={`/login/${selectedRole.toLowerCase().replaceAll("_", "-")}`}>{t("Back to sign in")}</Link></div>}
            </>
          )}
        </section>
      </div>
      <footer className="auth-footer"><ProjectLogo className="brand-logo-auth-footer" /><span>{t("Local rides, built around your community.")}</span></footer>
    </main>
  );
}
