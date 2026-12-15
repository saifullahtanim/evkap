"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { LoaderCircle, MapPin, Plus } from "lucide-react";
import { AuthLocaleProvider, useAuthLocale } from "@/components/auth-locale";
import { apiUrl } from "@/lib/api-client";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import type { ServiceLocation } from "@/lib/dhaka-zones";

type ManagedLocation = ServiceLocation & { active: boolean };
type LocationsResponse = { locations?: ManagedLocation[]; error?: string };

export function ServiceLocationsManager() {
  return <AuthLocaleProvider><ServiceLocationsManagerContent /></AuthLocaleProvider>;
}

function ServiceLocationsManagerContent() {
  const { language, t } = useAuthLocale();
  const [locations, setLocations] = useState<ManagedLocation[]>([]);
  const [nameEn, setNameEn] = useState("");
  const [nameBn, setNameBn] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  async function getAccessToken() {
    const { data, error } = await getSupabaseBrowserClient().auth.getSession();
    if (error) throw new Error(error.message);
    if (!data.session?.access_token) throw new Error("Your session has expired. Sign in again.");
    return data.session.access_token;
  }

  const loadLocations = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage("");
    try {
      const accessToken = await getAccessToken();
      const response = await fetch(apiUrl("/api/admin/zones"), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const result = await response.json() as LocationsResponse;
      if (!response.ok || !result.locations) throw new Error(result.error ?? "Locations could not be loaded.");
      setLocations(result.locations);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Locations could not be loaded.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  async function addLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setStatusMessage("");
    setIsSaving(true);
    try {
      const accessToken = await getAccessToken();
      const response = await fetch(apiUrl("/api/admin/zones"), {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          nameEn: nameEn.trim(),
          nameBn: nameBn.trim() || undefined,
          latitude: Number(latitude),
          longitude: Number(longitude),
        }),
      });
      const result = await response.json() as LocationsResponse & { location?: ManagedLocation };
      if (!response.ok || !result.location) throw new Error(result.error ?? "Location could not be added.");
      const addedLocation = result.location;
      setLocations((current) => [...current, addedLocation].sort((left, right) => left.nameEn.localeCompare(right.nameEn)));
      setNameEn("");
      setNameBn("");
      setLatitude("");
      setLongitude("");
      setStatusMessage("Location added successfully.");
      window.dispatchEvent(new Event("evkap:locations-updated"));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Location could not be added.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="location-manager">
      <header className="page-title-row">
        <div><span className="section-kicker">{t("SERVICE AREA CONFIGURATION")}</span><h1>{t("Service locations")}</h1><p>{t("Manage the mapped pickup areas available to passengers.")}</p></div>
      </header>
      <section className="panel location-manager-panel">
        <div className="panel-heading compact">
          <div><span className="section-kicker">{t("ACTIVE SERVICE AREAS")}</span><h2>{t("Mapped locations")}</h2></div>
          <span className="vehicle-count">{locations.filter((location) => location.active).length} {t("active")}</span>
        </div>
        {isLoading ? <p className="location-manager-message"><LoaderCircle className="spin" size={16} /> {t("Loading locations…")}</p> : locations.length === 0
          ? <p className="location-manager-message">{t("No service locations yet.")}</p>
          : <div className="location-manager-list">
            {locations.map((location) => (
              <article className="location-manager-row" key={location.id}>
                <span className="location-manager-icon"><MapPin size={17} /></span>
                <span className="location-manager-name"><strong>{language === "bn" ? location.nameBn || location.nameEn : location.nameEn}</strong>{language === "bn" && location.nameBn && <small>{location.nameEn}</small>}</span>
                <span className="location-manager-coordinates">{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</span>
                <span className={`status-pill ${location.active ? "status-online" : "status-damaged"}`}><i />{location.active ? t("Active") : t("Inactive")}</span>
              </article>
            ))}
          </div>}
      </section>

      <section className="panel location-manager-panel">
        <div className="panel-heading compact"><div><span className="section-kicker">{t("EXPAND COVERAGE")}</span><h2>{t("Add a service location")}</h2><p>{t("Enter coordinates from Google Maps for an accurate pickup area.")}</p></div></div>
        <form className="location-manager-form" onSubmit={addLocation}>
          <label><span>{t("Location name (English)")}</span><input maxLength={100} onChange={(event) => setNameEn(event.target.value)} required value={nameEn} /></label>
          <label><span>{t("Location name (Bangla)")}</span><input maxLength={100} onChange={(event) => setNameBn(event.target.value)} value={nameBn} /></label>
          <label><span>{t("Latitude")}</span><input max={90} min={-90} onChange={(event) => setLatitude(event.target.value)} required step="any" type="number" value={latitude} /></label>
          <label><span>{t("Longitude")}</span><input max={180} min={-180} onChange={(event) => setLongitude(event.target.value)} required step="any" type="number" value={longitude} /></label>
          <button className="button-primary" disabled={isSaving} type="submit"><Plus size={15} />{isSaving ? t("Adding…") : t("Add location")}</button>
        </form>
        {errorMessage && <p className="location-manager-error" role="alert">{t(errorMessage)}</p>}
        {statusMessage && <p className="location-manager-success" role="status">{t(statusMessage)}</p>}
      </section>
    </div>
  );
}
