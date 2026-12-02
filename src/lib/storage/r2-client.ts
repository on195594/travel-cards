import { S3Client } from "@aws-sdk/client-s3";
import { getR2Env } from "@/lib/env";
import { HttpError } from "@/lib/http";

export function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

export function getConfiguredR2Env(missingMessage: string): ReturnType<typeof getR2Env> {
  try {
    return getR2Env();
  } catch {
    throw new HttpError(500, "R2_CONFIGURATION_ERROR", missingMessage);
  }
}

let client: S3Client | undefined;
let clientEndpoint: string | undefined;

export function getR2Client(env: Pick<ReturnType<typeof getR2Env>, "endpoint" | "accessKeyId" | "secretAccessKey">): S3Client {
  if (!client || clientEndpoint !== env.endpoint) {
    client = new S3Client({
      region: "auto",
      endpoint: env.endpoint,
      credentials: { accessKeyId: env.accessKeyId, secretAccessKey: env.secretAccessKey },
      requestChecksumCalculation: "WHEN_REQUIRED",
      maxAttempts: 1,
    });
    clientEndpoint = env.endpoint;
  }
  return client;
}
