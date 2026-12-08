import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { InputError } from "./errors";

const PREFIX = "enc:v1:";

function encryptionKey(): Buffer {
  const value = process.env.OPENCREWBOT_ENCRYPTION_KEY;
  if (!value || value.trim().length < 32) throw new InputError("Set OPENCREWBOT_ENCRYPTION_KEY to a random value of at least 32 characters before storing integration credentials.");
  return createHash("sha256").update(value, "utf8").digest();
}

export function isEncryptedSecret(value: string): boolean { return value.startsWith(PREFIX); }

export function encryptSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptSecret(value: string): string {
  if (!isEncryptedSecret(value)) throw new InputError("A stored integration credential is not encrypted. Set OPENCREWBOT_ENCRYPTION_KEY and restart to migrate it.");
  const [, , ivText, tagText, encryptedText] = value.split(":");
  if (!ivText || !tagText || !encryptedText) throw new InputError("A stored integration credential has an invalid encrypted format.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new InputError("Could not decrypt an integration credential. Check OPENCREWBOT_ENCRYPTION_KEY; the value was not logged.");
  }
}
