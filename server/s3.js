// S3-compatible object storage (Cloudflare R2, Backblaze B2, AWS S3) for big
// gallery photos, with AWS Signature V4 query-string presigning (no SDK).
//   S3_ENDPOINT          https://<account>.r2.cloudflarestorage.com
//   S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY
//   S3_BUCKET            public bucket: client WebPs + previews
//   S3_PRIVATE_BUCKET    private bucket for originals (optional, recommended)
//   S3_PUBLIC_URL        public base URL of S3_BUCKET (r2.dev / custom domain)
//   S3_REGION            default 'auto' (R2); e.g. us-east-1 on AWS
// Path-style URLs (`${endpoint}/${bucket}/${key}`) are used throughout.
import crypto from 'node:crypto';

const env = (k) => String(process.env[k] || '').trim();
export const S3 = {
  endpoint: env('S3_ENDPOINT').replace(/\/+$/, ''),
  accessKey: env('S3_ACCESS_KEY_ID'),
  secret: env('S3_SECRET_ACCESS_KEY'),
  region: env('S3_REGION') || 'auto',
  bucket: env('S3_BUCKET'),
  privateBucket: env('S3_PRIVATE_BUCKET') || env('S3_BUCKET'),
  publicUrl: env('S3_PUBLIC_URL').replace(/\/+$/, ''),
};
export const s3Enabled = Boolean(S3.endpoint && S3.accessKey && S3.secret && S3.bucket && S3.publicUrl);

// RFC 3986 encoding as SigV4 wants it (slashes kept in object paths).
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encPath = (p) => p.split('/').map(enc).join('/');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (key, s) => crypto.createHmac('sha256', key).update(s).digest();
const amzDate = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// Generic SigV4 presigned URL. `path` is the raw (unencoded) object path.
export function presign({ method, protocol = 'https:', host, path, query = {}, region, service = 's3', accessKey, secret, date = new Date(), expires = 600 }) {
  const stamp = amzDate(date);
  const day = stamp.slice(0, 8);
  const scope = `${day}/${region}/${service}/aws4_request`;
  const q = {
    ...query,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKey}/${scope}`,
    'X-Amz-Date': stamp,
    'X-Amz-Expires': String(Math.min(604800, Math.max(1, Math.round(expires)))),
    'X-Amz-SignedHeaders': 'host',
  };
  const canonicalQuery = Object.keys(q).sort().map((k) => `${enc(k)}=${enc(String(q[k]))}`).join('&');
  const canonical = [method, encPath(path), canonicalQuery, `host:${host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256(canonical)].join('\n');
  let key = hmac(`AWS4${secret}`, day);
  for (const part of [region, service, 'aws4_request']) key = hmac(key, part);
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  return `${protocol}//${host}${encPath(path)}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

// Presigned URL for an object in one of our buckets.
export function s3Url(method, bucket, key, { expires = 600, query } = {}) {
  const u = new URL(S3.endpoint);
  return presign({ method, protocol: u.protocol, host: u.host, path: `/${bucket}/${key}`, query, region: S3.region, accessKey: S3.accessKey, secret: S3.secret, expires });
}

// Browser download with a chosen file name (Content-Disposition).
export const s3DownloadUrl = (bucket, key, disposition, expires = 600) => s3Url('GET', bucket, key, { expires, query: { 'response-content-disposition': disposition } });

export const s3PublicUrl = (key) => `${S3.publicUrl}/${encPath(key)}`;

// { size } of an object, or null when it does not exist.
export async function s3Head(bucket, key) {
  const res = await fetch(s3Url('HEAD', bucket, key, { expires: 300 }), { method: 'HEAD', signal: AbortSignal.timeout(20000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`storage check failed (${res.status})`);
  return { size: Number(res.headers.get('content-length')) || 0, type: res.headers.get('content-type') || '' };
}

export async function s3Delete(bucket, key) {
  const res = await fetch(s3Url('DELETE', bucket, key, { expires: 300 }), { method: 'DELETE', signal: AbortSignal.timeout(20000) });
  if (!res.ok && res.status !== 404) throw new Error(`storage delete failed (${res.status})`);
}

// Server-side upload (fallback route): the whole buffer in one PUT.
export async function s3Put(bucket, key, body, contentType, headers = {}) {
  const res = await fetch(s3Url('PUT', bucket, key, { expires: 900 }), { method: 'PUT', body, headers: { 'Content-Type': contentType, ...headers }, signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`storage upload failed (${res.status})`);
}
