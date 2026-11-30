import { randomBytes, randomUUID } from "node:crypto";

const READABLE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function newId(prefix = "") {
  const id = randomUUID();
  return prefix ? `${prefix}_${id}` : id;
}

export function newReference(prefix = "BK") {
  const cleanPrefix =
    String(prefix)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 4) || "BK";

  const length = 8;
  const bytes = randomBytes(length);
  let chars = "";

  for (let i = 0; i < length; i++) {
    const maxUnbiased = 256 - (256 % READABLE_ALPHABET.length);
    let byte = bytes[i];
    while (byte >= maxUnbiased) {
      byte = randomBytes(1)[0];
    }
    chars += READABLE_ALPHABET[byte % READABLE_ALPHABET.length];
  }

  return `${cleanPrefix}-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}