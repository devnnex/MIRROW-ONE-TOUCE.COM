const config = MIRROW_CONFIG;
const base64 = data => Uint8Array.from(atob(data.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

export async function verify(ticket) {
  if (!ticket) return 0;
  try {
    const [data, signature] = ticket.split(".");
    const algorithm = { name: "ECDSA", namedCurve: "P-256" };
    const publicKey = await crypto.subtle.importKey("spki", base64(config.publicKey), algorithm, false, ["verify"]);
    if (!await crypto.subtle.verify({ ...algorithm, hash: "SHA-256" }, publicKey, base64(signature), new TextEncoder().encode(data))) return 0;
    const grant = JSON.parse(new TextDecoder().decode(base64(data)));
    return grant.platform === "web" && grant.origin === config.origin && grant.environment === config.environment && grant.until > Date.now() ? grant.until : 0;
  } catch { return 0; }
}
