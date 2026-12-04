import { createHash, randomBytes } from "node:crypto";
import mongoose, { Schema } from "mongoose";
import { AI_GUIDE_SCOPES, type AiGuideScope, type ApiActor } from "@/lib/capabilities";
import { connectDb } from "@/lib/db";
import { getAuthEnv } from "@/lib/env";
import { HttpError } from "@/lib/http";
import { findAuthorizedMcpClient } from "@/lib/mcp/oauth-clients";

export const ACCESS_TOKEN_LIFETIME_SECONDS = 100 * 365 * 24 * 3600;

const grantSchema = new Schema({
  tokenHash: { type: String, required: true, select: false },
  clientId: { type: String, required: true },
  resource: { type: String, required: true },
  scopes: { type: [String], enum: AI_GUIDE_SCOPES, required: true },
  expiresAt: { type: Date, required: true },
  revokedAt: Date,
}, { timestamps: true, versionKey: false });
grantSchema.index({ tokenHash: 1 }, { unique: true });
grantSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const GrantModel = mongoose.models.McpAccessGrant || mongoose.model("McpAccessGrant", grantSchema, "mcp_access_grants");

async function ready() {
  await connectDb();
  await GrantModel.init();
}

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

function unauthorized(): never {
  throw new HttpError(401, "UNAUTHORIZED", "需要有效的 MCP 访问令牌");
}

export function getMcpResource(): string {
  const origin = new URL(getAuthEnv().authOrigin);
  if (origin.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) {
    throw new Error("MCP authorization requires HTTPS outside loopback development");
  }
  return new URL("/mcp", origin).href;
}

// Called only after a verified authorization code exchange. The plaintext token is returned once and never logged.
export async function issueMcpAccessToken(clientId: string, scopes: AiGuideScope[]) {
  const accessToken = `tc_mcp_${randomBytes(32).toString("base64url")}`;
  await ready();
  await GrantModel.create({
    tokenHash: digest(accessToken),
    clientId,
    resource: getMcpResource(),
    scopes,
    expiresAt: new Date(Date.now() + ACCESS_TOKEN_LIFETIME_SECONDS * 1000),
  });
  return accessToken;
}

// Revocation and expiry are checked on every request; the TTL index is only cleanup.
export async function authenticateMcpOAuthAccessToken(authHeader: string | null): Promise<Extract<ApiActor, { authKind: "restricted-ai" }>> {
  if (process.env.MCP_OAUTH_ENABLED !== "true") unauthorized();
  const match = authHeader?.match(/^Bearer\s+(tc_mcp_[A-Za-z0-9_-]{43})$/i);
  if (!match) unauthorized();
  await ready();
  const grant = await GrantModel.findOne({
    tokenHash: digest(match[1]),
    resource: getMcpResource(),
    expiresAt: { $gt: new Date() },
    revokedAt: { $exists: false },
  }).select("clientId scopes").lean<{ _id: unknown; clientId: string; scopes: AiGuideScope[] }>();
  if (!grant || !(await findAuthorizedMcpClient(grant.clientId))) unauthorized();
  return { authKind: "restricted-ai", actorLabel: `mcp-grant:${String(grant._id)}`, scopes: grant.scopes };
}
