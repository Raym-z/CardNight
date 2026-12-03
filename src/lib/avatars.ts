export type AvatarStyle = "adventurer" | "bottts-neutral" | "fun-emoji" | "thumbs";

const AVATAR_BACKGROUNDS = ["b6e3f4", "c0aede", "d1d4f9", "ffd5dc", "ffdfbf", "c8f560"];

/**
 * Deterministic avatar generator (DiceBear). Guests get a random avatar seed;
 * registered players without a photo get an avatar derived from their name.
 */
export function avatarFor(seed: string, style: AvatarStyle = "adventurer"): string {
  const params = new URLSearchParams({
    seed,
    backgroundColor: AVATAR_BACKGROUNDS.join(","),
    backgroundType: "gradientLinear",
    radius: "50",
    size: "128",
  });
  return `https://api.dicebear.com/9.x/${style}/svg?${params.toString()}`;
}

export function resolveAvatar(name: string, avatarUrl: string | null | undefined): string {
  return avatarUrl?.trim() || avatarFor(name);
}
