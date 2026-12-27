import { geocodeAddress } from "../utils/geocode";
import type { UserFeatures } from "../types/profile";

export interface ProfileAddressParts {
  adresse?: string | null;
  code_postal?: string | null;
  ville?: string | null;
}

export function formatProfileAddress(parts: ProfileAddressParts): string {
  return [parts.adresse, parts.code_postal, parts.ville]
    .map((value) => (value ?? "").trim())
    .filter(Boolean)
    .join(", ");
}

export function isProfileAddressComplete(parts: ProfileAddressParts): boolean {
  return Boolean(parts.adresse?.trim() && parts.code_postal?.trim() && parts.ville?.trim());
}

export function validateProfileAddress(parts: ProfileAddressParts): string | null {
  if (!isProfileAddressComplete(parts)) {
    return "L'adresse, le code postal et la ville sont obligatoires pour les frais kilométriques.";
  }
  return null;
}

export function shouldSyncKmDomicileFromProfile(
  features: UserFeatures | null | undefined,
  previousProfileAddress: string,
): boolean {
  const stored = (features?.km_domicile_address || features?.km_settings?.homeLabel || "").trim();
  if (!stored) return true;
  return stored === previousProfileAddress.trim();
}

export function buildKmDomicileFeatures(
  features: UserFeatures | null | undefined,
  address: string,
  coords: { lat: number; lng: number },
): UserFeatures {
  const current = features ?? {};
  return {
    ...current,
    km_domicile_address: address,
    km_domicile_lat: coords.lat,
    km_domicile_lng: coords.lng,
    km_settings: {
      ...(current.km_settings ?? {}),
      homeLabel: address,
      homeLat: coords.lat,
      homeLng: coords.lng,
    },
  };
}

export async function syncKmDomicileFromProfile(options: {
  features?: UserFeatures | null;
  previousAddress: string;
  nextAddress: string;
  saveFeatures: (features: UserFeatures) => Promise<unknown>;
}): Promise<"synced" | "skipped" | "not_found"> {
  const nextAddress = options.nextAddress.trim();
  if (!nextAddress) return "skipped";
  if (!shouldSyncKmDomicileFromProfile(options.features, options.previousAddress)) {
    return "skipped";
  }

  const geo = await geocodeAddress(nextAddress);
  if (!geo) return "not_found";

  await options.saveFeatures(buildKmDomicileFeatures(options.features, nextAddress, geo));
  return "synced";
}
