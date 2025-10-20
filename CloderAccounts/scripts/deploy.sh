#!/bin/bash

# Cloder Accounts - CloudFormation Deployment Script
# This script deploys the CloudFormation stack for the specified environment

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print colored output
print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if environment argument is provided
if [ -z "$1" ]; then
    print_error "Environment argument is required"
    echo "Usage: ./deploy.sh <environment>"
    echo "Example: ./deploy.sh dev"
    echo "         ./deploy.sh prod"
    exit 1
fi

ENVIRONMENT=$1

# Validate environment
if [ "$ENVIRONMENT" != "dev" ] && [ "$ENVIRONMENT" != "prod" ]; then
    print_error "Invalid environment. Must be 'dev' or 'prod'"
    exit 1
fi

STACK_NAME="CloderAccounts-${ENVIRONMENT}"
TEMPLATE_FILE="cloudformation/template.yaml"
REGION=${AWS_REGION:-us-east-1}

print_info "Starting deployment for environment: ${ENVIRONMENT}"
print_info "Stack name: ${STACK_NAME}"
print_info "Region: ${REGION}"

# Check if AWS CLI is installed
if ! command -v aws &> /dev/null; then
    print_error "AWS CLI is not installed. Please install it first."
    exit 1
fi

# Check if template file exists
if [ ! -f "$TEMPLATE_FILE" ]; then
    print_error "Template file not found: ${TEMPLATE_FILE}"
    exit 1
fi

# Validate CloudFormation template
print_info "Validating CloudFormation template..."
aws cloudformation validate-template \
    --template-body file://${TEMPLATE_FILE} \
    --region ${REGION} > /dev/null

if [ $? -eq 0 ]; then
    print_info "Template validation successful"
else
    print_error "Template validation failed"
    exit 1
fi

# Check if stack exists
print_info "Checking if stack exists..."
STACK_EXISTS=$(aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} 2>&1 || true)

if echo "$STACK_EXISTS" | grep -q "does not exist"; then
    print_info "Stack does not exist. Creating new stack..."
    ACTION="create-stack"
    WAIT_CONDITION="stack-create-complete"
else
    print_info "Stack exists. Updating stack..."
    ACTION="update-stack"
    WAIT_CONDITION="stack-update-complete"
fi

# Deploy the stack
print_info "Deploying stack..."
DEPLOY_OUTPUT=$(aws cloudformation ${ACTION} \
    --stack-name ${STACK_NAME} \
    --template-body file://${TEMPLATE_FILE} \
    --parameters ParameterKey=Environment,ParameterValue=${ENVIRONMENT} \
    --capabilities CAPABILITY_NAMED_IAM \
    --region ${REGION} 2>&1 || true)

if echo "$DEPLOY_OUTPUT" | grep -q "No updates are to be performed"; then
    print_warning "No changes detected. Stack is already up to date."
    exit 0
elif echo "$DEPLOY_OUTPUT" | grep -q "ValidationError"; then
    print_error "Deployment failed with validation error:"
    echo "$DEPLOY_OUTPUT"
    exit 1
fi

# Wait for stack operation to complete
print_info "Waiting for stack operation to complete..."
aws cloudformation wait ${WAIT_CONDITION} \
    --stack-name ${STACK_NAME} \
    --region ${REGION}

if [ $? -eq 0 ]; then
    print_info "Stack deployment successful!"
else
    print_error "Stack deployment failed"
    exit 1
fi

# Get and display stack outputs
print_info "Stack Outputs:"
aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} \
    --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue]' \
    --output table

print_info "Deployment completed successfully!"
print_info "Stack: ${STACK_NAME}"
print_info "Region: ${REGION}"
