import { createHash, randomBytes } from "node:crypto";
import mongoose, { Schema, type Model } from "mongoose";
import { z } from "zod";
import { logAdminAction, type AdminActor } from "@/lib/admin";
import type { AiGuideScope } from "@/lib/capabilities";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { ACCESS_TOKEN_LIFETIME_SECONDS, getMcpResource, issueMcpAccessToken } from "@/lib/mcp/access-grants";
import { authorizeMcpClient, findRegisteredMcpClient, MCP_CLIENT_ID, type RegisteredMcpClient } from "@/lib/mcp/oauth-clients";

const LIFETIME_MS = 5 * 60 * 1000;
export const CONSENT_INTENT = /^tc_intent_[A-Za-z0-9_-]{43}$/;

const authorizationInput = z.object({
  client_id: z.string().regex(MCP_CLIENT_ID),
  redirect_uri: z.string().min(1).max(2048),
  response_type: z.literal("code"),
  scope: z.string().min(1).max(256).default("guide.read"),
  state: z.string().min(1).max(4096).regex(/^[\x20-\x7e]+$/),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.literal("S256"),
  resource: z.string().min(1).max(2048),
}).strict();

type AuthorizationData = {
  clientId: string;
  redirectUri: string;
  scopes: AiGuideScope[];
  codeChallenge: string;
  resource: string;
  adminEmail: string;
  expiresAt: Date;
  consumedAt?: Date;
};
type ConsentIntent = AuthorizationData & { intentHash: string; state: string };
type StoredCode = AuthorizationData & { codeHash: string };
const fields = {
  clientId: { type: String, required: true },
  redirectUri: { type: String, required: true },
  scopes: { type: [String], required: true },
  codeChallenge: { type: String, required: true },
  resource: { type: String, required: true },
  adminEmail: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  consumedAt: Date,
};
const intentSchema = new Schema<ConsentIntent>({ ...fields, intentHash: { type: String, required: true }, state: { type: String, required: true } }, { collection: "mcp_oauth_intents", versionKey: false });
intentSchema.index({ intentHash: 1 }, { unique: true });
intentSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const codeSchema = new Schema<StoredCode>({ ...fields, codeHash: { type: String, required: true } }, { collection: "mcp_oauth_codes", versionKey: false });
codeSchema.index({ codeHash: 1 }, { unique: true });
codeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const Intent: Model<ConsentIntent> = mongoose.models.McpOAuthIntent as Model<ConsentIntent> || mongoose.model("McpOAuthIntent", intentSchema);
const Code: Model<StoredCode> = mongoose.models.McpOAuthCode as Model<StoredCode> || mongoose.model("McpOAuthCode", codeSchema);

const sha256 = (value: string) => createHash("sha256").update(value);
const digest = (value: string) => sha256(value).digest("hex");
const unconsumed = () => ({ expiresAt: { $gt: new Date() }, consumedAt: null });

async function ready() {
  await connectDb();
  await Promise.all([Intent.init(), Code.init()]);
}

function invalidIntent(): never {
  throw new HttpError(400, "invalid_request", "Authorization expired or already used");
}

function invalidGrant(): never {
  throw new HttpError(400, "invalid_grant", "Invalid authorization code");
}

function scopesAllowed(scopes: string[], client: RegisteredMcpClient) {
  return scopes.includes("guide.read") && new Set(scopes).size === scopes.length &&
    scopes.every((scope) => (client.scopes as string[]).includes(scope));
}

export async function validateAuthorizationRequest(url: URL) {
  const entries = [...url.searchParams];
  if (url.search.length > 8192 || new Set(entries.map(([key]) => key)).size !== entries.length) {
    throw new HttpError(400, "invalid_request", "Invalid authorization request");
  }
  const parsed = authorizationInput.safeParse(Object.fromEntries(entries));
  if (!parsed.success) throw new HttpError(400, "invalid_request", "Invalid authorization request");
  const input = parsed.data;
  if (input.resource !== getMcpResource()) throw new HttpError(400, "invalid_target", "Invalid resource");
  const client = await findRegisteredMcpClient(input.client_id);
  if (!client || !client.redirectUris.includes(input.redirect_uri)) throw new HttpError(400, "invalid_client", "Invalid client or redirect URI");
  const scopes = input.scope.split(" ");
  if (!scopesAllowed(scopes, client)) throw new HttpError(400, "invalid_scope", "Invalid scope");
  return { input, client, scopes: scopes as AiGuideScope[] };
}

export async function createConsentIntent(actor: AdminActor, { input, client, scopes }: Awaited<ReturnType<typeof validateAuthorizationRequest>>) {
  const intent = `tc_intent_${randomBytes(32).toString("base64url")}`;
  await ready();
  await Intent.create({
    intentHash: digest(intent), clientId: client.clientId, redirectUri: input.redirect_uri,
    scopes, state: input.state, codeChallenge: input.code_challenge, resource: input.resource,
    adminEmail: actor.user.email.toLowerCase(), expiresAt: new Date(Date.now() + LIFETIME_MS),
  });
  return intent;
}

export async function getConsentIntent(actor: AdminActor, intent: string) {
  if (!CONSENT_INTENT.test(intent)) invalidIntent();
  await ready();
  const row = await Intent.findOne({ intentHash: digest(intent), adminEmail: actor.user.email.toLowerCase(), ...unconsumed() }).lean();
  if (!row || row.resource !== getMcpResource()) invalidIntent();
  const client = await findRegisteredMcpClient(row.clientId);
  if (!client || !client.redirectUris.includes(row.redirectUri) || !scopesAllowed(row.scopes, client)) invalidIntent();
  return { intent: row, client };
}

export async function decideConsent(actor: AdminActor, value: string, decision: "approve" | "deny") {
  const { intent } = await getConsentIntent(actor, value);
  const consumed = await Intent.updateOne({ intentHash: intent.intentHash, ...unconsumed() }, { $set: { consumedAt: new Date() } });
  if (consumed.modifiedCount !== 1) invalidIntent();
  const callback = new URL(intent.redirectUri);
  callback.searchParams.set("state", intent.state);
  callback.searchParams.set("iss", new URL(getMcpResource()).origin);
  if (decision === "deny") {
    callback.searchParams.set("error", "access_denied");
    return callback.href;
  }
  if (!(await authorizeMcpClient(intent.clientId, intent.scopes))) invalidIntent();
  const code = `tc_code_${randomBytes(32).toString("base64url")}`;
  await Code.create({
    codeHash: digest(code), clientId: intent.clientId, redirectUri: intent.redirectUri,
    scopes: intent.scopes, codeChallenge: intent.codeChallenge, resource: intent.resource,
    adminEmail: intent.adminEmail, expiresAt: new Date(Date.now() + LIFETIME_MS),
  });
  logAdminAction(actor, "mcp.client.authorize", null, null, null);
  callback.searchParams.set("code", code);
  return callback.href;
}

// The code is consumed before verification, so a failed attempt cannot be replayed.
export async function exchangeAuthorizationCode(
  client: RegisteredMcpClient,
  { code, redirect_uri, code_verifier }: { code: string; redirect_uri: string; code_verifier: string },
) {
  await ready();
  const row = await Code.findOneAndUpdate(
    { codeHash: digest(code), clientId: client.clientId, resource: getMcpResource(), ...unconsumed() },
    { $set: { consumedAt: new Date() } },
  ).lean();
  if (!row || row.redirectUri !== redirect_uri || sha256(code_verifier).digest("base64url") !== row.codeChallenge) invalidGrant();
  const accessToken = await issueMcpAccessToken(client.clientId, row.scopes);
  return { access_token: accessToken, token_type: "Bearer", expires_in: ACCESS_TOKEN_LIFETIME_SECONDS, scope: row.scopes.join(" ") };
}
