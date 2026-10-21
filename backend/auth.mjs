import {
  randomBytes,
  randomUUID,
  createHash,
  timingSafeEqual,
  createPublicKey,
  verify,
} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
export const ISSUER = "https://auth.openai.com",
  RESOURCE = "https://api.openai.com/v1",
  PLAN_SCOPE = "chatgpt.tokens.use.direct";
const b64 = (value) => Buffer.from(value).toString("base64url");
const same = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export class FileStore {
  constructor(
    dir = process.platform === "win32"
      ? path.join(process.env.LOCALAPPDATA || os.homedir(), "BA-Dayplan-Local")
      : path.join(os.homedir(), ".config", "ba-dayplan-local"),
  ) {
    this.dir = dir;
  }
  async init() {
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    if ((await fs.lstat(this.dir)).isSymbolicLink())
      throw Error("unsafe_storage");
  }
  async read(name) {
    await this.init();
    const file = path.join(this.dir, name);
    try {
      if ((await fs.lstat(file)).isSymbolicLink())
        throw Error("unsafe_storage");
      return await fs.readFile(file, "utf8");
    } catch (e) {
      if (e.code === "ENOENT") return "";
      throw e;
    }
  }
  async write(name, value) {
    await this.init();
    const file = path.join(this.dir, name);
    try {
      if ((await fs.lstat(file)).isSymbolicLink())
        throw Error("unsafe_storage");
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    const temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
    await fs.writeFile(temp, value, { mode: 0o600 });
    await fs.rename(temp, file);
  }
  crypt(value, decrypt = false) {
    const code = decrypt
      ? "Add-Type -AssemblyName System.Security; $x=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($x); $r=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Text.Encoding]::UTF8.GetString($r))"
      : "Add-Type -AssemblyName System.Security; $x=[Console]::In.ReadToEnd(); $b=[Text.Encoding]::UTF8.GetBytes($x); $r=[Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))";
    const r = spawnSync(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", code],
      {
        input: value,
        encoding: "utf8",
        windowsHide: true,
        maxBuffer: 1024 * 1024,
      },
    );
    if (r.status !== 0 || r.error)
      throw Error("credential_storage_unavailable");
    return r.stdout.trim();
  }
  async load() {
    const raw = await this.read(
      process.platform === "win32" ? "credentials.dpapi" : "credentials.json",
    );
    if (!raw) return null;
    return JSON.parse(
      process.platform === "win32" ? this.crypt(raw, true) : raw,
    );
  }
  async save(value) {
    const raw = JSON.stringify(value);
    await this.write(
      process.platform === "win32" ? "credentials.dpapi" : "credentials.json",
      process.platform === "win32" ? this.crypt(raw) : raw,
    );
  }
  async host() {
    let value = await this.read("host.json");
    if (value) return JSON.parse(value).id;
    const id = "urn:uuid:" + randomUUID();
    await this.write("host.json", JSON.stringify({ id }));
    return id;
  }
}
export function validateIdentity(
  token,
  { jwks, clientId, nonce, subject, now = Date.now() / 1000 },
) {
  const parts = token?.split(".");
  if (parts?.length !== 3) throw Error("invalid_identity");
  const header = JSON.parse(Buffer.from(parts[0], "base64url")),
    claims = JSON.parse(Buffer.from(parts[1], "base64url"));
  if (
    !["RS256", "ES256"].includes(header.alg) ||
    typeof header.kid !== "string"
  )
    throw Error("invalid_identity");
  const jwk = jwks.keys?.find(
    (k) =>
      k.kid === header.kid &&
      (!k.use || k.use === "sig") &&
      (!k.alg || k.alg === header.alg),
  );
  if (!jwk) throw Error("invalid_identity");
  if (
    (header.alg === "RS256" && jwk.kty !== "RSA") ||
    (header.alg === "ES256" && (jwk.kty !== "EC" || jwk.crv !== "P-256"))
  )
    throw Error("invalid_identity");
  const key = createPublicKey({ key: jwk, format: "jwk" });
  const valid = verify(
    "sha256",
    Buffer.from(parts[0] + "." + parts[1]),
    header.alg === "ES256" ? { key, dsaEncoding: "ieee-p1363" } : key,
    Buffer.from(parts[2], "base64url"),
  );
  if (!valid) throw Error("invalid_identity");
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    claims.iss !== ISSUER ||
    !audience.includes(clientId) ||
    (audience.length > 1 && claims.azp !== clientId) ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    !Number.isFinite(claims.exp) ||
    claims.exp < now - 5 ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now + 5 ||
    (claims.nbf !== undefined && claims.nbf > now + 5) ||
    (nonce !== undefined && !same(claims.nonce, nonce)) ||
    (subject && claims.sub !== subject)
  )
    throw Error("invalid_identity");
  return claims;
}
export class ChatGPTAuth {
  constructor({
    store = new FileStore(),
    fetcher = fetch,
    now = () => Date.now(),
  } = {}) {
    this.store = store;
    this.fetch = fetcher;
    this.now = now;
    this.pending = new Map();
    this.refreshing = null;
    this.metadata = null;
  }
  async init() {
    this.hostId = await this.store.host();
    this.account = await this.store.load();
  }
  async discover() {
    if (this.metadata) return this.metadata;
    const r = await this.fetch(ISSUER + "/.well-known/openid-configuration", {
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw Error("auth_network");
    const d = await r.json();
    if (
      d.issuer !== ISSUER ||
      d.authorization_endpoint !== ISSUER + "/api/accounts/authorize" ||
      d.token_endpoint !== ISSUER + "/api/accounts/oauth/token" ||
      new URL(d.jwks_uri).origin !== ISSUER
    )
      throw Error("invalid_discovery");
    return (this.metadata = d);
  }
  async keys() {
    const d = await this.discover(),
      r = await this.fetch(d.jwks_uri, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw Error("auth_network");
    return r.json();
  }
  async begin(origin) {
    const d = await this.discover();
    for (const [key, value] of this.pending)
      if (value.expires < this.now()) this.pending.delete(key);
    const state = b64(randomBytes(32)),
      nonce = b64(randomBytes(32)),
      verifier = b64(randomBytes(64)),
      redirect = origin + "/auth/callback";
    const issued = this.account?.client_id;
    this.pending.clear();
    this.pending.set(state, {
      nonce,
      verifier,
      redirect,
      issued,
      subject: this.account?.subject,
      expires: this.now() + 10 * 60 * 1000,
    });
    const u = new URL(d.authorization_endpoint);
    const params = {
      client_id: issued || "dynamic_agent_client",
      ext_agent_host_id: this.hostId,
      response_type: "code",
      redirect_uri: redirect,
      scope:
        "openid profile email offline_access resource.invoke " + PLAN_SCOPE,
      resource: RESOURCE,
      state,
      nonce,
      code_challenge_method: "S256",
      code_challenge: b64(createHash("sha256").update(verifier).digest()),
    };
    if (!issued) params.agent_name_hint = "BA Dayplan Local";
    else if (this.account.id_token)
      params.id_token_hint = this.account.id_token;
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    return u.href;
  }
  async callback(params) {
    const state = params.get("state"),
      pending = this.pending.get(state);
    if (!pending || pending.expires < this.now()) throw Error("oauth_state");
    this.pending.delete(state);
    if (params.has("error")) throw Error("oauth_denied");
    const clientId = params.get("client_id") || pending.issued;
    if (
      !clientId ||
      clientId === "dynamic_agent_client" ||
      (pending.issued && clientId !== pending.issued)
    )
      throw Error("invalid_client");
    const code = params.get("code");
    if (!code) throw Error("missing_code");
    const d = await this.discover();
    const r = await this.fetch(d.token_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        code,
        code_verifier: pending.verifier,
        redirect_uri: pending.redirect,
        resource: RESOURCE,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw Error("oauth_exchange");
    const tokens = await r.json();
    const identity = validateIdentity(tokens.id_token, {
      jwks: await this.keys(),
      clientId,
      nonce: pending.nonce,
      subject: pending.subject,
      now: this.now() / 1000,
    });
    if (
      typeof tokens.access_token !== "string" ||
      tokens.token_type?.toLowerCase() !== "bearer" ||
      !Number.isFinite(tokens.expires_in) ||
      tokens.expires_in <= 0
    )
      throw Error("invalid_tokens");
    const account = {
      client_id: clientId,
      subject: identity.sub,
      email: identity.email || "",
      id_token: tokens.id_token,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || "",
      scopes: typeof tokens.scope === "string" ? tokens.scope.split(/\s+/) : [],
      expires_at: this.now() + tokens.expires_in * 1000,
    };
    await this.store.save(account);
    this.account = account;
    return account.scopes.includes(PLAN_SCOPE);
  }
  async token() {
    if (!this.account?.scopes?.includes(PLAN_SCOPE))
      throw Error("plan_not_enabled");
    if (!this.account.access_token) throw Error("sign_in_required");
    if (this.account.expires_at > this.now() + 60000)
      return this.account.access_token;
    if (!this.refreshing)
      this.refreshing = this.refresh().finally(() => (this.refreshing = null));
    return this.refreshing;
  }
  async refresh() {
    const old = this.account;
    if (!old?.refresh_token) throw Error("sign_in_required");
    const d = await this.discover(),
      r = await this.fetch(d.token_endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: old.client_id,
          refresh_token: old.refresh_token,
          resource: RESOURCE,
        }),
        signal: AbortSignal.timeout(30000),
      });
    if (!r.ok) throw Error("sign_in_required");
    const tokens = await r.json();
    if (
      typeof tokens.access_token !== "string" ||
      typeof tokens.refresh_token !== "string" ||
      !Number.isFinite(tokens.expires_in) ||
      tokens.expires_in <= 0 ||
      tokens.token_type?.toLowerCase() !== "bearer"
    )
      throw Error("invalid_tokens");
    if (tokens.id_token)
      validateIdentity(tokens.id_token, {
        jwks: await this.keys(),
        clientId: old.client_id,
        subject: old.subject,
        now: this.now() / 1000,
      });
    const next = {
      ...old,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      id_token: tokens.id_token || old.id_token,
      scopes:
        typeof tokens.scope === "string"
          ? tokens.scope.split(/\s+/)
          : old.scopes,
      expires_at: this.now() + tokens.expires_in * 1000,
    };
    if (!next.scopes.includes(PLAN_SCOPE)) throw Error("plan_not_enabled");
    if (this.account !== old) throw Error("sign_in_required");
    await this.store.save(next);
    this.account = next;
    return next.access_token;
  }
  async logout() {
    this.pending.clear();
    const a = this.account;
    if (!a) return;
    const record = {
      client_id: a.client_id,
      subject: a.subject,
      email: a.email,
      scopes: [],
      access_token: "",
      refresh_token: "",
      id_token: "",
      expires_at: 0,
    };
    await this.store.save(record);
    this.account = record;
  }
  async models() {
    const token = await this.token(),
      r = await this.fetch(RESOURCE + "/models", {
        headers: { Authorization: "Bearer " + token },
        signal: AbortSignal.timeout(25000),
      });
    if (!r.ok)
      throw Error(r.status === 401 ? "sign_in_required" : "models_unavailable");
    const d = await r.json();
    return (Array.isArray(d.models) ? d.models : [])
      .filter((m) => m.visibility === "list" && typeof m.slug === "string")
      .map((m) => ({
        slug: m.slug,
        name: typeof m.display_name === "string" ? m.display_name : m.slug,
      }));
  }
}
export async function parseResponseStream(response) {
  if (!response.body) throw Error("incomplete_stream");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let buffer = "",
    answer = "",
    terminal = false,
    total = 0;
  function event(block) {
    const raw = block
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!raw || raw === "[DONE]") return;
    const e = JSON.parse(raw);
    if (e.type === "response.output_text.delta") answer += e.delta || "";
    if (e.type === "response.completed") {
      terminal = true;
      if (!answer)
        answer = (e.response?.output || [])
          .filter((x) => x.type === "message")
          .flatMap((x) => x.content || [])
          .filter((x) => x.type === "output_text")
          .map((x) => x.text || "")
          .join("");
    }
    if (e.type === "response.failed" || e.type === "error") {
      const code =
        e.response?.error?.code ||
        e.error?.code ||
        e.code ||
        "inference_failed";
      throw Error(
        [
          "subscription_sharing_usage_limit_exceeded",
          "subscription_sharing_usage_unavailable",
        ].includes(code)
          ? code
          : "inference_failed",
      );
    }
    if (e.type === "response.incomplete") throw Error("incomplete_stream");
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 3000000) throw Error("response_too_large");
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(
        /\r\n/g,
        "\n",
      );
      let i;
      while ((i = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        event(block);
      }
    }
    if (buffer.trim()) event(buffer);
    if (!terminal) throw Error("incomplete_stream");
    return answer;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
