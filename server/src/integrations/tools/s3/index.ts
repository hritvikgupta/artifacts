// From Sim (github.com/simstudioai/sim, apps/sim/tools/s3/index.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { s3CopyObjectTool } from './copy_object.ts'
import { s3CreateBucketTool } from './create_bucket.ts'
import { s3DeleteBucketTool } from './delete_bucket.ts'
import { s3DeleteObjectTool } from './delete_object.ts'
import { s3DeleteObjectsTool } from './delete_objects.ts'
import { s3GetObjectTool } from './get_object.ts'
import { s3HeadObjectTool } from './head_object.ts'
import { s3ListBucketsTool } from './list_buckets.ts'
import { s3ListObjectsTool } from './list_objects.ts'
import { s3PresignedUrlTool } from './presigned_url.ts'
import { s3PutObjectTool } from './put_object.ts'

export {
  s3GetObjectTool,
  s3PutObjectTool,
  s3ListObjectsTool,
  s3DeleteObjectTool,
  s3CopyObjectTool,
  s3ListBucketsTool,
  s3HeadObjectTool,
  s3CreateBucketTool,
  s3DeleteBucketTool,
  s3PresignedUrlTool,
  s3DeleteObjectsTool,
}
