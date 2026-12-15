"use client";

import { useEffect, useState } from "react";
import { Check, LoaderCircle, Shield, X } from "lucide-react";
import { AuthLocaleProvider, useAuthLocale } from "@/components/auth-locale";
import { apiUrl } from "@/lib/api-client";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import type { AccountRole } from "@/lib/account";

type RoleApplication = {
  id: string;
  requested_role: Exclude<AccountRole, "PASSENGER">;
  submitted_at: string;
  applicant: { id: string; full_name: string; email: string | null } | null;
};
type ApplicationsResponse = { applications?: RoleApplication[]; error?: string };

const roleLabels: Record<RoleApplication["requested_role"], string> = {
  DRIVER: "Driver",
  COMMUNITY_ADMIN: "Community Admin",
  SUPER_ADMIN: "Super Admin",
};

export function RoleApplicationsManager() {
  return <AuthLocaleProvider><RoleApplicationsManagerContent /></AuthLocaleProvider>;
}

function RoleApplicationsManagerContent() {
  const { language, t } = useAuthLocale();
  const [applications, setApplications] = useState<RoleApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingApplication, setSavingApplication] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  async function loadApplications() {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const { data, error } = await getSupabaseBrowserClient().auth.getSession();
      if (error) throw new Error(error.message);
      if (!data.session?.access_token) throw new Error("Your session has expired. Sign in again.");
      const response = await fetch(apiUrl("/api/admin/role-applications"), {
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      const result = await response.json() as ApplicationsResponse;
      if (!response.ok || !result.applications) throw new Error(result.error ?? "Applications could not be loaded.");
      setApplications(result.applications);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Applications could not be loaded.");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    void loadApplications();
  }, []);

  async function reviewApplication(application: RoleApplication, decision: "APPROVED" | "REJECTED") {
    setSavingApplication(application.id);
    setErrorMessage("");
    setStatusMessage("");
    try {
      const { data, error } = await getSupabaseBrowserClient().auth.getSession();
      if (error) throw new Error(error.message);
      if (!data.session?.access_token) throw new Error("Your session has expired. Sign in again.");
      const response = await fetch(apiUrl("/api/admin/role-applications"), {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: application.id, decision }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "The application could not be reviewed.");
      setApplications((current) => current.filter((item) => item.id !== application.id));
      setStatusMessage(decision === "APPROVED" ? "Application approved." : "Application rejected.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The application could not be reviewed.");
    } finally {
      setSavingApplication("");
    }
  }

  return (
    <div className="role-applications-manager">
      <header className="page-title-row">
        <div><span className="section-kicker">{t("ACCESS CONTROL")}</span><h1>{t("Access requests")}</h1><p>{t("Review staff and administrator workspace applications.")}</p></div>
      </header>
      <section className="panel role-applications-panel">
        {isLoading ? <p className="location-manager-message"><LoaderCircle className="spin" size={16} /> {t("Loading applications…")}</p>
          : applications.length === 0 ? <div className="empty-state"><div><Shield size={20} /></div><strong>{t("No pending applications.")}</strong><span>{t("New role requests will appear here for review.")}</span></div>
            : applications.map((application) => (
              <article className="role-application-row" key={application.id}>
                <span className="location-manager-icon"><Shield size={17} /></span>
                <span className="location-manager-name"><strong>{application.applicant?.full_name ?? t("Unknown applicant")}</strong><small>{application.applicant?.email ?? t("Email unavailable")}</small></span>
                <span className="role-application-role">{t(roleLabels[application.requested_role])}</span>
                <span className="role-application-date">{new Date(application.submitted_at).toLocaleDateString(language === "bn" ? "bn-BD" : "en-US")}</span>
                <div className="role-application-actions">
                  <button className="button-primary" disabled={!!savingApplication} onClick={() => reviewApplication(application, "APPROVED")} type="button" aria-label={`${t("Approve")} ${application.applicant?.full_name ?? t("application")}`}><Check size={14} /> {t("Approve")}</button>
                  <button className="button-outline" disabled={!!savingApplication} onClick={() => reviewApplication(application, "REJECTED")} type="button" aria-label={`${t("Reject")} ${application.applicant?.full_name ?? t("application")}`}><X size={14} /> {t("Reject")}</button>
                </div>
              </article>
            ))}
        {errorMessage && <p className="location-manager-error" role="alert">{t(errorMessage)}</p>}
        {statusMessage && <p className="location-manager-success" role="status">{t(statusMessage)}</p>}
      </section>
    </div>
  );
}
