#!/bin/bash
set -e

STACK_NAME="availability-api-dev"
REGION="${AWS_REGION:-us-east-1}"

echo "Cleaning up DEV environment..."
echo "Stack Name: $STACK_NAME"
echo "Region: $REGION"
echo ""

read -p "Are you sure you want to delete the dev stack? (yes/no): " CONFIRM

if [ "$CONFIRM" != "yes" ]; then
  echo "Cleanup cancelled."
  exit 0
fi

# Delete the CloudFormation stack
aws cloudformation delete-stack \
  --stack-name "$STACK_NAME" \
  --region "$REGION"

echo ""
echo "Stack deletion initiated. Waiting for completion..."

# Wait for stack deletion to complete
aws cloudformation wait stack-delete-complete \
  --stack-name "$STACK_NAME" \
  --region "$REGION"

echo ""
echo "Dev environment successfully deleted!"
