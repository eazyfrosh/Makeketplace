import "server-only";

const NOVABANK_APP_URL = "https://novabankofficial.app";

interface NovaBankCredentialInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

/**
 * Mirrors a Banking Platform credential into NovaBank so the customer can
 * use the same email/password on novabankofficial.app. This is deliberately
 * server-to-server: the shared secret and NovaBank provisioning endpoint are
 * never exposed to the browser.
 *
 * EazyTool remains usable when NovaBank is unavailable or not configured;
 * callers should log a failed result but must not reject a valid local login.
 */
export async function syncNovaBankCredential(
  input: NovaBankCredentialInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sharedSecret = process.env.NOVABANK_SSO_SHARED_SECRET;
  if (!sharedSecret) {
    return { ok: false, error: "NovaBank credential sync is not configured." };
  }

  try {
    const response = await fetch(`${NOVABANK_APP_URL}/api/sso/provision`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-sso-secret": sharedSecret,
      },
      body: JSON.stringify(input),
      cache: "no-store",
    });
    const data = (await response.json().catch(() => ({}))) as { token?: string; error?: string };
    if (!response.ok || !data.token) {
      return { ok: false, error: data.error ?? `NovaBank returned ${response.status}.` };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not reach NovaBank.",
    };
  }
}
