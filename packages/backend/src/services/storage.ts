import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const BUCKET = process.env.R2_BUCKET_NAME ?? "verseline";

export function getR2Client({ presign = false } = {}): S3Client {
  const endpoint = (presign ? process.env.R2_PRESIGN_ENDPOINT?.trim() : undefined)
    || process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID ?? process.env.R2_ACCOUNT_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY ?? process.env.R2_SECRET_KEY;

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "An S3 endpoint (R2_ENDPOINT or R2_PRESIGN_ENDPOINT for signing), R2_ACCESS_KEY_ID (or R2_ACCOUNT_ID), and R2_SECRET_ACCESS_KEY (or R2_SECRET_KEY) are required",
    );
  }

  return new S3Client({
    region: "auto",
    endpoint,
    forcePathStyle: true,
    // The presigner does not have the browser's upload body to checksum.
    requestChecksumCalculation: presign ? "WHEN_REQUIRED" : undefined,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

export async function uploadToR2(
  key: string,
  body: Buffer | ReadableStream,
  contentType: string,
): Promise<void> {
  const client = getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body as Buffer,
      ContentType: contentType,
    }),
  );
}

export async function downloadFromR2(key: string): Promise<ReadableStream> {
  const client = getR2Client();
  const response = await client.send(
    new GetObjectCommand({ Bucket: BUCKET, Key: key }),
  );
  if (!response.Body) {
    throw new Error(`Object not found: ${key}`);
  }
  return response.Body.transformToWebStream();
}

export async function getPresignedDownloadUrl(
  key: string,
  expiresIn = 3600,
): Promise<string> {
  const client = getR2Client({ presign: true });
  return getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: BUCKET, Key: key }),
    { expiresIn },
  );
}

export async function getPresignedUploadUrl(
  key: string,
  contentType: string,
  expiresIn = 3600,
): Promise<string> {
  const client = getR2Client({ presign: true });
  return getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: BUCKET, Key: key, ContentType: contentType }),
    { expiresIn },
  );
}

export async function deleteFromR2(key: string): Promise<void> {
  const client = getR2Client();
  await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}
