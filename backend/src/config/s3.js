const {
  S3Client,
  CreateBucketCommand,
  HeadBucketCommand,
} = require('@aws-sdk/client-s3');
require('dotenv').config();

const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME || 'learnforge-videos';

/**
 * S3 client pointed at MinIO.
 * forcePathStyle is required for MinIO (bucket in path, not subdomain).
 */
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT || 'http://localhost:9000',
  region: process.env.S3_REGION || 'us-east-1',
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY || 'minioadmin',
    secretAccessKey: process.env.S3_SECRET_KEY || 'minioadmin',
  },
  forcePathStyle: (process.env.S3_FORCE_PATH_STYLE || 'true') === 'true',
});

/**
 * Idempotent bucket bootstrap. The docker-compose minio-init container
 * normally does this; this is a best-effort safety net for dev setups
 * where compose was started without the initializer.
 */
async function ensureBucket() {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET_NAME }));
    return true;
  } catch {
    try {
      await s3.send(
        new CreateBucketCommand({ Bucket: S3_BUCKET_NAME })
      );
      console.log(`🪣 Created missing S3 bucket: ${S3_BUCKET_NAME}`);
      return true;
    } catch (err) {
      console.warn(
        `⚠️  Could not ensure S3 bucket "${S3_BUCKET_NAME}":`,
        err.name || err.message
      );
      return false;
    }
  }
}

module.exports = { s3, S3_BUCKET_NAME, ensureBucket };
