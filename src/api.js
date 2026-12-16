const base = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const key =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;
async function request(path, body, access) {
  if (!base || !key) throw new Error("configuration");
  const res = await fetch(base + path, {
    method: "POST",
    cache: "no-store",
    headers: {
      apikey: key,
      "Content-Type": "application/json",
      ...(access ? { Authorization: "Bearer " + access } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const error = new Error("request");
    error.status = res.status;
    throw error;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
export function rpc(name, body = {}, access) {
  return request("/rest/v1/rpc/party_" + name, body, access);
}
export function signIn(email, password) {
  return request("/auth/v1/token?grant_type=password", { email, password });
}
export function signOut(token) {
  return request("/auth/v1/logout", {}, token);
}
