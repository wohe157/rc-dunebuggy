#!/usr/bin/env bash
# Deploy remote/ to a public S3 bucket in this AWS account's regional namespace.
# Creates the bucket on the first run; every run uploads the current remote/.
# Requires a logged-in AWS CLI (e.g. `aws login`).
set -euo pipefail
cd "$(dirname "$0")/.."

region=${AWS_REGION:-$(aws configure get region || true)}
[[ -n $region ]] || { echo "No AWS region: set AWS_REGION or run 'aws configure set region <region>'" >&2; exit 1; }
account=$(aws sts get-caller-identity --query Account --output text)
bucket="rc-dunebuggy-$account-$region-an"   # account regional namespace naming

if ! aws s3api head-bucket --bucket "$bucket" 2>/dev/null; then
  echo "Creating bucket $bucket"
  location=()
  if [[ $region != us-east-1 ]]; then   # us-east-1 rejects an explicit location
    location=(--create-bucket-configuration "LocationConstraint=$region")
  fi
  aws s3api create-bucket --bucket "$bucket" --region "$region" \
    --bucket-namespace account-regional "${location[@]}" >/dev/null
fi

# Public read for everyone (idempotent, so a half-finished first run gets fixed)
aws s3api put-public-access-block --bucket "$bucket" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false
aws s3api put-bucket-policy --bucket "$bucket" --policy "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [{
    \"Effect\": \"Allow\",
    \"Principal\": \"*\",
    \"Action\": \"s3:GetObject\",
    \"Resource\": \"arn:aws:s3:::$bucket/*\"
  }]
}"

# no-cache: browsers revalidate, so a new deploy shows up on reload
aws s3 sync remote/ "s3://$bucket/" --delete --cache-control no-cache

# HTTPS object URL (the S3 website endpoint is HTTP-only, and Web Bluetooth needs HTTPS)
echo "Deployed: https://$bucket.s3.$region.amazonaws.com/index.html"
