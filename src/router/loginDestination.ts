const base = "https://login.invalid";

export function getLoginDestination(redirect: string | null): string {
  if (!redirect?.startsWith("/") || redirect.startsWith("//")) return "/";

  try {
    const url = new URL(redirect, base);
    const decodedPath = decodeURIComponent(url.pathname);
    if (
      url.origin !== base ||
      /^[/\\]{2}/.test(decodedPath) ||
      /^\/auth(?:\/|$)/i.test(decodedPath)
    ) {
      return "/";
    }

    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
