const VALID_ICON_REGEX = /^Icon([1-9]|[1-3]\d|4[0-8])$/;

export function normalizeAvatarId(rawAvatar, role = "player") {
  const defaultIcon = role === "admin" ? "Icon48" : "Icon1";
  if (typeof rawAvatar !== "string") return defaultIcon;
  const trimmed = rawAvatar.trim();
  if (!trimmed) return defaultIcon;
  const baseName = trimmed.split("/").pop()?.replace(/\.png$/i, "") || "";
  return VALID_ICON_REGEX.test(baseName) ? baseName : defaultIcon;
}

export function resolveAvatarSrc(rawAvatar, role = "player") {
  const iconId = normalizeAvatarId(rawAvatar, role);
  return `/assets/ui/Barre-de-Navigation/Icones_profil/${iconId}.png`;
}
