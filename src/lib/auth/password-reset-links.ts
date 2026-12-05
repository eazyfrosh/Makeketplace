export const EAZYTOOL_AUTH_ORIGIN = "https://www.eazytool.app";
export const PASSWORD_RESET_MESSAGE = "If an EazyTool account matches that email, we’ll send a password reset link. Check your inbox and spam folder.";

export function isAuthRecoveryPath(pathname: string) {
  return pathname === "/auth/forgot-password" || pathname === "/auth/reset-password";
}

export function validResetCode(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 2048 && !/[\s\u0000-\u001f]/.test(value);
}

export function readResetCode(hash: string, search: string) {
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const query = new URLSearchParams(search);
  const mode = fragment.get("mode") ?? query.get("mode");
  const code = fragment.get("oobCode") ?? query.get("oobCode");
  return (!mode || mode === "resetPassword") && validResetCode(code) ? code : null;
}

/** Firebase generates/consumes the code; the fragment keeps it out of HTTP URLs and referrers. */
export function buildEazyToolResetLink(firebaseLink: string) {
  const source = new URL(firebaseLink);
  const code = source.searchParams.get("oobCode");
  if (source.protocol !== "https:" || source.searchParams.get("mode") !== "resetPassword" || !validResetCode(code)) throw new Error("RESET_LINK_INVALID");
  const result = new URL("/auth/reset-password", EAZYTOOL_AUTH_ORIGIN);
  result.hash = new URLSearchParams({ mode: "resetPassword", oobCode: code }).toString();
  return result.toString();
}
