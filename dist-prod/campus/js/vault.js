// Seals a finder's contact details so that only the real owner can open them.
//
// The key is derived from the owner's proof answer (something only the owner knows, such
// as what is inside the bag). Without the right answer the contact details do not exist
// anywhere in the page, the data file or the chat: there is nothing to leak, and nothing
// an AI agent could be tricked into revealing.
//
// Honest limit: a very easy answer ("black") can still be guessed by someone who copies
// the sealed data and tries many answers offline. PBKDF2 slows that down, it does not stop
// it. Ask for a detail that is hard to guess. A real deployment would also check on a server.
const ITERATIONS = 150000;
const enc = new TextEncoder();
const dec = new TextDecoder();

/**
 * Normalise a proof answer so that "Blue  Cat." and "blue cat" open the same vault.
 *
 * :param answer: What the visitor typed.
 * :return: Lower-case letters and digits, separated by single spaces.
 */
export function normalize(answer) {
  return String(answer ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function toB64(bytes) {
  let text = "";
  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }
  return btoa(text);
}

function fromB64(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function deriveKey(answer, salt) {
  const material = await crypto.subtle.importKey("raw", enc.encode(normalize(answer)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Seal contact details with a proof answer.
 *
 * :param answer: The proof answer only the owner knows. Must not be empty.
 * :param contact: The text to hide, such as "Ayesha, 0300-1234567, Library desk".
 * :return: A plain object {salt, iv, ct} that is safe to publish.
 */
export async function seal(answer, contact) {
  if (!normalize(answer)) {
    throw new Error("The proof answer must contain letters or digits.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(answer, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(String(contact))));
  return { salt: toB64(salt), iv: toB64(iv), ct: toB64(ct) };
}

/**
 * Try to open a vault with a proof answer.
 *
 * :param answer: What the visitor typed.
 * :param vault: The sealed object from seal().
 * :return: The contact text, or null when the answer is wrong.
 */
export async function open(answer, vault) {
  if (!normalize(answer)) {
    return null;
  }
  try {
    const key = await deriveKey(answer, fromB64(vault.salt));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(vault.iv) }, key, fromB64(vault.ct));
    return dec.decode(plain);
  } catch {
    return null;
  }
}
