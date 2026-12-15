"use client";

import { FormEvent, useState } from "react";
import { Check, KeyRound, Mail, Phone, UserRound, X } from "lucide-react";
import { getPasswordRules, isPasswordValid } from "@/lib/password-policy";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import type { AccountProfile } from "@/lib/account";

type Props = {
  profile: AccountProfile;
  onClose: () => void;
  onProfileUpdated: (fullName: string, phone: string) => void;
};

export function ProfileEditor({ profile, onClose, onProfileUpdated }: Props) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [newEmail, setNewEmail] = useState(profile.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState("");
  const [emailFeedback, setEmailFeedback] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState("");

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileFeedback("");
    if (fullName.trim().length < 2) {
      setProfileFeedback("Enter your full name.");
      return;
    }
    if (!profile.profileExists) {
      setProfileFeedback("Your community profile is not available yet. Contact your community administrator.");
      return;
    }

    setSavingProfile(true);
    try {
      const { error } = await getSupabaseBrowserClient()
        .from("profiles")
        .update({ full_name: fullName.trim(), phone: phone.trim() || null })
        .eq("id", profile.id);
      if (error) {
        setProfileFeedback("Your details could not be saved. Please try again.");
        return;
      }
      onProfileUpdated(fullName.trim(), phone.trim());
      setProfileFeedback("Your profile has been updated.");
    } catch (error) {
      setProfileFeedback(error instanceof Error ? error.message : "Your details could not be saved.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function updateEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailFeedback("");
    if (newEmail.trim().toLowerCase() === profile.email.toLowerCase()) {
      setEmailFeedback("Enter a different email address.");
      return;
    }

    setSavingEmail(true);
    try {
      const { error } = await getSupabaseBrowserClient().auth.updateUser({ email: newEmail.trim() });
      if (error) {
        setEmailFeedback(error.message);
        return;
      }
      setEmailFeedback("Check your inbox to confirm the new email address. Your sign-in email changes after confirmation.");
    } catch (error) {
      setEmailFeedback(error instanceof Error ? error.message : "Your email could not be updated.");
    } finally {
      setSavingEmail(false);
    }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordFeedback("");
    if (!isPasswordValid(newPassword)) {
      setPasswordFeedback("Choose a password that meets all the listed requirements.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback("The new passwords do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: profile.email,
        password: currentPassword,
      });
      if (signInError || data.user?.id !== profile.id) {
        setPasswordFeedback("Your current password was not accepted.");
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordFeedback(error.message);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback("Your password has been changed.");
    } catch (error) {
      setPasswordFeedback(error instanceof Error ? error.message : "Your password could not be changed.");
    } finally {
      setSavingPassword(false);
    }
  }

  const passwordRules = getPasswordRules(newPassword);

  return (
    <div
      className="profile-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title">
        <header className="profile-dialog-header">
          <div><span className="section-kicker">ACCOUNT SETTINGS</span><h2 id="profile-dialog-title">Your profile</h2></div>
          <button className="icon-button" type="button" aria-label="Close profile settings" onClick={onClose}><X size={18} /></button>
        </header>

        <form className="profile-section" onSubmit={saveProfile}>
          <h3>Personal details</h3>
          <label className="profile-field"><span>Full name</span><span className="auth-input-wrap"><UserRound size={16} /><input autoComplete="name" maxLength={120} minLength={2} onChange={(event) => setFullName(event.target.value)} required value={fullName} /></span></label>
          <label className="profile-field"><span>Phone number</span><span className="auth-input-wrap"><Phone size={16} /><input autoComplete="tel" maxLength={32} onChange={(event) => setPhone(event.target.value)} type="tel" value={phone} /></span></label>
          <button className="profile-save-button" disabled={savingProfile} type="submit">{savingProfile ? "Saving…" : "Save details"}</button>
          {profileFeedback && <p className="profile-feedback" role="status">{profileFeedback}</p>}
        </form>

        <form className="profile-section" onSubmit={updateEmail}>
          <h3>Sign-in email</h3>
          <label className="profile-field"><span>New email address</span><span className="auth-input-wrap"><Mail size={16} /><input autoComplete="email" onChange={(event) => setNewEmail(event.target.value)} required type="email" value={newEmail} /></span></label>
          <p className="profile-hint">We’ll email you a confirmation link before changing your sign-in address.</p>
          <button className="profile-secondary-button" disabled={savingEmail} type="submit">{savingEmail ? "Sending…" : "Change email"}</button>
          {emailFeedback && <p className="profile-feedback" role="status">{emailFeedback}</p>}
        </form>

        <form className="profile-section" onSubmit={updatePassword}>
          <h3>Password</h3>
          <label className="profile-field"><span>Current password</span><span className="auth-input-wrap"><KeyRound size={16} /><input autoComplete="current-password" onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} /></span></label>
          <label className="profile-field"><span>New password</span><span className="auth-input-wrap"><KeyRound size={16} /><input autoComplete="new-password" onChange={(event) => setNewPassword(event.target.value)} required type="password" value={newPassword} /></span></label>
          <ul className="password-rules profile-password-rules" aria-label="Password requirements">
            {passwordRules.map((rule) => <li className={rule.valid ? "password-rule-valid" : ""} key={rule.label}><Check size={14} />{rule.label}</li>)}
          </ul>
          <label className="profile-field"><span>Confirm new password</span><span className="auth-input-wrap"><KeyRound size={16} /><input autoComplete="new-password" onChange={(event) => setConfirmPassword(event.target.value)} required type="password" value={confirmPassword} /></span></label>
          <button className="profile-secondary-button" disabled={savingPassword} type="submit">{savingPassword ? "Updating…" : "Update password"}</button>
          {passwordFeedback && <p className="profile-feedback" role="status">{passwordFeedback}</p>}
        </form>
      </section>
    </div>
  );
}
