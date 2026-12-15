"use client";

import Link from "next/link";
import { Building2, CarFront, ShieldCheck, UserRound, ArrowRight } from "lucide-react";
import { AuthHeader } from "@/components/auth-header";
import { useAuthLocale } from "@/components/auth-locale";
import { ProjectLogo } from "@/components/project-logo";

const loginOptions = [
  { href: "/login/passenger", title: "Passenger", description: "Book and manage your rides", icon: UserRound },
  { href: "/login/driver", title: "Driver", description: "Manage shifts and ride requests", icon: CarFront },
  { href: "/login/community-admin", title: "Community Admin", description: "Manage a community fleet", icon: Building2 },
  { href: "/login/super-admin", title: "Super Admin", description: "Manage the EVkap network", icon: ShieldCheck },
];

export default function LoginPage() {
  const { t } = useAuthLocale();

  return (
    <main className="auth-page">
      <AuthHeader />
      <div className="auth-layout">
        <section className="auth-card role-login-card">
          <div className="auth-kicker"><span /> {t("EVKAP ACCOUNT")}</div>
          <h1>{t("Choose your account type")}</h1>
          <p className="auth-intro">{t("Sign in to the workspace assigned to your account.")}</p>
          <div className="role-login-list">
            {loginOptions.map(({ href, title, description, icon: Icon }) => (
              <Link className="role-login-option" href={href} key={href}>
                <span className="role-login-icon"><Icon size={19} /></span>
                <span><strong>{t(title)}</strong><small>{t(description)}</small></span>
                <ArrowRight size={17} />
              </Link>
            ))}
          </div>
          <div className="auth-registration">
            <Link href="/register">{t("New to EVkap? Create account")}</Link>
          </div>
          <p className="auth-security-note">{t("Your account role is verified securely when you sign in.")}</p>
        </section>
      </div>
      <footer className="auth-footer"><ProjectLogo className="brand-logo-auth-footer" /><span>{t("Local rides, built around your community.")}</span></footer>
    </main>
  );
}
