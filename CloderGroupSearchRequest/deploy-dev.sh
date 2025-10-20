#!/bin/bash
set -e

STACK_NAME="CloderGroupSearchRequest-dev"
ENVIRONMENT="dev"
REGION="${AWS_REGION:-us-east-1}"
S3_BUCKET="${S3_BUCKET:-cloder-lambda-deployments-${ENVIRONMENT}}"

echo "Deploying $ENVIRONMENT environment..."
echo "Stack Name: $STACK_NAME"
echo "Region: $REGION"
echo "S3 Bucket: $S3_BUCKET"
echo ""

# Package Lambda functions
echo "Packaging Lambda functions..."
cd lambda
npm install --production

# Create deployment package
cd ..
mkdir -p dist
cd lambda
zip -r ../dist/lambda-functions.zip . -x "*.git*"
cd ..

echo "Lambda functions packaged"
echo ""

# Ensure S3 bucket exists
echo "Checking S3 bucket..."
if ! aws s3 ls "s3://${S3_BUCKET}" 2>&1 > /dev/null; then
  echo "Creating S3 bucket ${S3_BUCKET}..."
  aws s3 mb "s3://${S3_BUCKET}" --region "$REGION"
else
  echo "S3 bucket ${S3_BUCKET} exists"
fi
echo ""

# Upload Lambda package to S3
echo "Uploading Lambda package to S3..."
aws s3 cp dist/lambda-functions.zip "s3://${S3_BUCKET}/lambda-functions.zip"
echo ""

# Deploy the CloudFormation stack
echo "Deploying CloudFormation stack..."
aws cloudformation deploy \
  --stack-name "$STACK_NAME" \
  --template-file cloudformation-template.yaml \
  --parameter-overrides \
    EnvironmentName="$ENVIRONMENT" \
  --capabilities CAPABILITY_NAMED_IAM \
  --region "$REGION"

echo ""
echo "Updating Lambda function code from S3..."

# Update ProcessGroupSearchRequestFunction
aws lambda update-function-code \
  --function-name "${ENVIRONMENT}-process-group-search-request" \
  --s3-bucket "$S3_BUCKET" \
  --s3-key "lambda-functions.zip" \
  --region "$REGION" \
  > /dev/null

# Update GroupMatchingFunction
aws lambda update-function-code \
  --function-name "${ENVIRONMENT}-group-matching" \
  --s3-bucket "$S3_BUCKET" \
  --s3-key "lambda-functions.zip" \
  --region "$REGION" \
  > /dev/null

echo "Lambda functions updated successfully"
echo ""
echo "Deployment complete!"
echo ""

# Get the API endpoint
API_ENDPOINT=$(aws cloudformation describe-stacks \
  --stack-name "$STACK_NAME" \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiEndpoint`].OutputValue' \
  --output text \
  --region "$REGION")

echo "API Endpoint: $API_ENDPOINT"
echo ""
echo "Test with:"
echo "curl -X POST $API_ENDPOINT \\"
echo "  -H \"Content-Type: application/json\" \\"
echo "  -d '{"
echo "    \"userID\": \"user123\","
echo "    \"availabilities\": [\"Monday 9-5\", \"Tuesday 9-5\"],"
echo "    \"status\": \"pending\","
echo "    \"createdAt\": \"2025-10-17T12:00:00Z\","
echo "    \"updatedAt\": \"2025-10-17T12:00:00Z\","
echo "    \"matchedGroupID\": \"group456\""
echo "  }'"
