import "server-only";
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

export interface CredentialContext {
  userId: string;
  ownerUserId?: string;
  email: string | null;
  passwordHash: string | null;
}
export interface EncryptedBankingPassword {
  version: 1;
  keyId: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

function vaultKey() {
  const dedicated = process.env.BANKING_CREDENTIAL_ENCRYPTION_KEY?.trim();
  let secret: Buffer;
  if (dedicated) {
    if (!/^[A-Za-z0-9+/]{43}=$/.test(dedicated)) return null;
    secret = Buffer.from(dedicated, "base64");
    if (secret.length !== 32) return null;
  } else {
    const configured = process.env.BANKING_SESSION_JWT_SECRET || process.env.NOVABANK_SSO_SHARED_SECRET;
    // Never encrypt durable credentials with the random, per-process demo key.
    if (!configured || configured.length < 32) return null;
    secret = Buffer.from(configured, "utf8");
  }
  return Buffer.from(hkdfSync("sha256", secret, "eazytool-banking-vault-v1", "saved-banking-password", 32));
}

function binding(profile: CredentialContext) {
  if (!profile.userId || !profile.email || !profile.passwordHash) throw new Error("Banking login details are unavailable.");
  return Buffer.from(JSON.stringify([profile.ownerUserId ?? profile.userId, profile.userId, profile.email, profile.passwordHash]));
}

export function bankingCredentialStorageConfigured() { return vaultKey() !== null; }

export function encryptBankingPassword(profile: CredentialContext, password: string): EncryptedBankingPassword {
  const key = vaultKey();
  if (!key) throw new Error("Banking login detail storage is not configured.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(binding(profile));
  const ciphertext = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return { version: 1, keyId: createHash("sha256").update(key).digest("hex").slice(0, 16), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}

export function decryptBankingPassword(profile: CredentialContext, record: EncryptedBankingPassword): string {
  const key = vaultKey();
  if (!key || record.version !== 1 || record.keyId !== createHash("sha256").update(key).digest("hex").slice(0, 16)) throw new Error("Banking login details must be saved again.");
  const iv = Buffer.from(record.iv, "base64");
  const tag = Buffer.from(record.tag, "base64");
  if (iv.length !== 12 || tag.length !== 16 || record.ciphertext.length > 24000) throw new Error("Invalid saved banking login details.");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(binding(profile));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(record.ciphertext, "base64")), decipher.final()]).toString("utf8");
}
