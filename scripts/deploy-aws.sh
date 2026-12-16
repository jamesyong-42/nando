#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 || $# -gt 3 || ${1:-} != s3://* || ($# -eq 3 && $3 != --dry-run) ]]; then
  echo 'Usage: pnpm deploy:aws s3://BUCKET[/PREFIX] DISTRIBUTION_ID [--dry-run]' >&2
  exit 2
fi

cd "$(dirname "$0")/.."
destination=${1%/}
bucket_path=${destination#s3://}
bucket=${bucket_path%%/*}
distribution_id=$2
export AWS_PAGER=''

# Match both the bucket and the origin path before writing to either service.
distribution=$(aws cloudfront get-distribution --id "$distribution_id" --query Distribution --output json)
origin=$(jq -ec '.DistributionConfig | .DefaultCacheBehavior.TargetOriginId as $id |
  .Origins.Items[] | select(.Id == $id)' <<< "$distribution") || {
  echo 'The default CloudFront behavior must point directly to the portfolio S3 origin.' >&2
  exit 1
}
host=$(jq -er '.DomainName' <<< "$origin")
origin_path=$(jq -r '.OriginPath // ""' <<< "$origin")
case "$host" in
  "$bucket".s3.amazonaws.com|"$bucket".s3.*.amazonaws.com|"$bucket".s3-*.amazonaws.com) ;;
  *) echo "CloudFront serves $host, which does not match $bucket." >&2; exit 1 ;;
esac
if [[ "$destination" != "s3://$bucket$origin_path" ]]; then
  echo "The distribution's origin path points to s3://$bucket$origin_path." >&2
  exit 1
fi

domain=$(jq -er '.DomainName' <<< "$distribution")
export SITE_URL=${SITE_URL:-https://$domain}

pointers=$(git lfs ls-files --include='public/**,src/**' | awk '$2 == "-" {print}')
if [[ -n "$pointers" ]]; then
  echo 'Site media is still stored as Git LFS pointers. Run git lfs pull and try again.' >&2
  exit 1
fi

echo "Building $SITE_URL for $destination/"
pnpm build
pnpm check:bundle

options=(--no-progress --no-follow-symlinks)
if [[ ${3:-} == --dry-run ]]; then
  options+=(--dryrun)
fi

# Publish dependencies before pages. Previous hashed files may still be in use.
aws s3 sync dist/_astro/ "$destination/_astro/" "${options[@]}" --size-only \
  --cache-control 'public,max-age=31536000,immutable'
aws s3 sync dist/ "$destination/" "${options[@]}" --exclude '_astro/*' --exclude '*.html' \
  --cache-control 'public,max-age=300'
aws s3 cp dist/ "$destination/" "${options[@]}" --recursive --exclude '*' --include '*.html' \
  --content-type 'text/html; charset=utf-8' --cache-control 'no-cache'

if [[ ${3:-} == --dry-run ]]; then
  echo "Dry run complete. A release would invalidate /* on $distribution_id."
  exit 0
fi

invalidation=$(aws cloudfront create-invalidation --distribution-id "$distribution_id" \
  --paths '/*' --query Invalidation.Id --output text)
echo "Waiting for CloudFront invalidation $invalidation"
aws cloudfront wait invalidation-completed --distribution-id "$distribution_id" --id "$invalidation"
echo "Published ${SITE_URL%/}/"
