#!/bin/bash

# CloderChat Deployment Script
# This script packages Lambda functions and deploys the CloudFormation stack

set -e

# Configuration
STACK_NAME_PREFIX="CloderChat"
TEMPLATE_FILE="cloudformation-template.yaml"
LAMBDA_DIR="lambda"
S3_BUCKET_PREFIX="cloder-chat-lambda-code"
REGION="${AWS_REGION:-us-east-1}"

# Check if environment parameter is provided
if [ -z "$1" ]; then
    echo "Usage: ./deploy.sh <environment> [cognito-stack-name]"
    echo "Example: ./deploy.sh dev CloderAccounts"
    echo ""
    echo "Environments: dev, staging, prod"
    exit 1
fi

ENVIRONMENT=$1
COGNITO_STACK_NAME=${2:-CloderAccounts}
STACK_NAME="${STACK_NAME_PREFIX}-${ENVIRONMENT}"
S3_BUCKET="${S3_BUCKET_PREFIX}-${ENVIRONMENT}"

echo "=================================="
echo "CloderChat Deployment"
echo "=================================="
echo "Environment: ${ENVIRONMENT}"
echo "Stack Name: ${STACK_NAME}"
echo "Region: ${REGION}"
echo "Cognito Stack: ${COGNITO_STACK_NAME}"
echo "=================================="
echo ""

# Validate CloudFormation template
echo "Validating CloudFormation template..."
aws cloudformation validate-template \
    --template-body file://${TEMPLATE_FILE} \
    --region ${REGION} > /dev/null

if [ $? -eq 0 ]; then
    echo "✓ Template is valid"
else
    echo "✗ Template validation failed"
    exit 1
fi

# Check if S3 bucket exists, create if it doesn't
echo ""
echo "Checking S3 bucket for Lambda code..."
if aws s3 ls "s3://${S3_BUCKET}" --region ${REGION} 2>&1 | grep -q 'NoSuchBucket'; then
    echo "Creating S3 bucket: ${S3_BUCKET}"
    aws s3 mb "s3://${S3_BUCKET}" --region ${REGION}
    echo "✓ S3 bucket created"
else
    echo "✓ S3 bucket already exists"
fi

# Package Lambda functions
echo ""
echo "Packaging Lambda functions..."

# Create temporary directory for packaging
TEMP_DIR=$(mktemp -d)
trap "rm -rf ${TEMP_DIR}" EXIT

cd ${LAMBDA_DIR}

# Install dependencies
echo "Installing dependencies..."
npm install --production

# Package each Lambda function
LAMBDA_FUNCTIONS=("getGroup" "sendMessage" "getMessages" "getUserGroups")

for FUNC in "${LAMBDA_FUNCTIONS[@]}"; do
    echo "Packaging ${FUNC}..."

    # Create package directory
    PACKAGE_DIR="${TEMP_DIR}/${FUNC}"
    mkdir -p ${PACKAGE_DIR}

    # Copy function code and dependencies
    cp ${FUNC}.js ${PACKAGE_DIR}/index.js
    cp -r node_modules ${PACKAGE_DIR}/

    # Create zip file
    cd ${PACKAGE_DIR}
    zip -q -r ${TEMP_DIR}/${FUNC}.zip .
    cd - > /dev/null

    # Upload to S3
    aws s3 cp ${TEMP_DIR}/${FUNC}.zip s3://${S3_BUCKET}/${FUNC}.zip --region ${REGION}

    echo "✓ ${FUNC} packaged and uploaded"
done

cd ..

# Deploy CloudFormation stack
echo ""
echo "Deploying CloudFormation stack..."

# Check if stack exists
if aws cloudformation describe-stacks --stack-name ${STACK_NAME} --region ${REGION} 2>&1 | grep -q 'does not exist'; then
    echo "Creating new stack: ${STACK_NAME}"
    OPERATION="create-stack"
else
    echo "Updating existing stack: ${STACK_NAME}"
    OPERATION="update-stack"
fi

# Deploy stack
aws cloudformation ${OPERATION} \
    --stack-name ${STACK_NAME} \
    --template-body file://${TEMPLATE_FILE} \
    --parameters \
        ParameterKey=EnvironmentName,ParameterValue=${ENVIRONMENT} \
        ParameterKey=CognitoAuthorizerStackName,ParameterValue=${COGNITO_STACK_NAME} \
    --capabilities CAPABILITY_NAMED_IAM \
    --region ${REGION}

if [ $? -ne 0 ]; then
    if [[ ${OPERATION} == "update-stack" ]]; then
        # Check if the error is "No updates are to be performed"
        ERROR_MESSAGE=$(aws cloudformation ${OPERATION} \
            --stack-name ${STACK_NAME} \
            --template-body file://${TEMPLATE_FILE} \
            --parameters \
                ParameterKey=EnvironmentName,ParameterValue=${ENVIRONMENT} \
                ParameterKey=CognitoAuthorizerStackName,ParameterValue=${COGNITO_STACK_NAME} \
            --capabilities CAPABILITY_NAMED_IAM \
            --region ${REGION} 2>&1 || true)

        if echo "${ERROR_MESSAGE}" | grep -q "No updates are to be performed"; then
            echo "✓ No updates needed - stack is already up to date"
        else
            echo "✗ Stack deployment failed"
            exit 1
        fi
    else
        echo "✗ Stack deployment failed"
        exit 1
    fi
fi

# Wait for stack operation to complete
if [[ ${OPERATION} == "create-stack" ]]; then
    echo "Waiting for stack creation to complete..."
    aws cloudformation wait stack-create-complete \
        --stack-name ${STACK_NAME} \
        --region ${REGION}
    WAIT_STATUS=$?
else
    echo "Waiting for stack update to complete..."
    aws cloudformation wait stack-update-complete \
        --stack-name ${STACK_NAME} \
        --region ${REGION}
    WAIT_STATUS=$?
fi

if [ ${WAIT_STATUS} -eq 0 ]; then
    echo "✓ Stack operation completed successfully"
else
    echo "✗ Stack operation failed or timed out"
    exit 1
fi

# Update Lambda function code from S3
echo ""
echo "Updating Lambda function code..."

FUNCTION_MAPPINGS=(
    "${ENVIRONMENT}-get-group:getGroup"
    "${ENVIRONMENT}-send-message:sendMessage"
    "${ENVIRONMENT}-get-messages:getMessages"
    "${ENVIRONMENT}-get-user-groups:getUserGroups"
)

for MAPPING in "${FUNCTION_MAPPINGS[@]}"; do
    FUNCTION_NAME="${MAPPING%%:*}"
    ZIP_NAME="${MAPPING##*:}"

    echo "Updating ${FUNCTION_NAME}..."
    aws lambda update-function-code \
        --function-name ${FUNCTION_NAME} \
        --s3-bucket ${S3_BUCKET} \
        --s3-key ${ZIP_NAME}.zip \
        --region ${REGION} > /dev/null

    echo "✓ ${FUNCTION_NAME} updated"
done

# Display stack outputs
echo ""
echo "=================================="
echo "Deployment Complete!"
echo "=================================="
echo ""
echo "Stack Outputs:"
aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} \
    --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue]' \
    --output table

echo ""
echo "API Endpoints:"
API_URL=$(aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} \
    --query 'Stacks[0].Outputs[?OutputKey==`ApiGatewayUrl`].OutputValue' \
    --output text)

echo "Base URL: ${API_URL}"
echo ""
echo "Available endpoints:"
echo "  GET  ${API_URL}/groups"
echo "  GET  ${API_URL}/groups/{groupId}"
echo "  GET  ${API_URL}/groups/{groupId}/messages"
echo "  POST ${API_URL}/groups/{groupId}/messages"
echo ""
echo "All endpoints require JWT token in Authorization header"
echo ""
