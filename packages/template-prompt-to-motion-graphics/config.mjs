import { env } from "node:process";

/**
 * Use autocomplete to get a list of available regions.
 * @type {import('@remotion/lambda').AwsRegion}
 */
export const REGION = "us-east-1";

export const SITE_NAME = "my-next-app";
export const RAM = 3009;
export const DISK = 10240;
export const TIMEOUT = 240;

export const getRenderBucketName = () => {
  const bucketName = env.REMOTION_BUCKET_NAME;
  if (!bucketName) {
    throw new Error(
      "Set REMOTION_BUCKET_NAME to the bucket used to deploy the Remotion site.",
    );
  }
  return bucketName;
};
