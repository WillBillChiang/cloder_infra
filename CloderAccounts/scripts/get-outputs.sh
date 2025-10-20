#!/bin/bash

# Cloder Accounts - Get Stack Outputs Script
# This script retrieves and displays the outputs of a deployed stack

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

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if environment argument is provided
if [ -z "$1" ]; then
    print_error "Environment argument is required"
    echo "Usage: ./get-outputs.sh <environment>"
    echo "Example: ./get-outputs.sh dev"
    echo "         ./get-outputs.sh prod"
    exit 1
fi

ENVIRONMENT=$1

# Validate environment
if [ "$ENVIRONMENT" != "dev" ] && [ "$ENVIRONMENT" != "prod" ]; then
    print_error "Invalid environment. Must be 'dev' or 'prod'"
    exit 1
fi

STACK_NAME="CloderAccounts-${ENVIRONMENT}"
REGION=${AWS_REGION:-us-east-1}

# Check if AWS CLI is installed
if ! command -v aws &> /dev/null; then
    print_error "AWS CLI is not installed. Please install it first."
    exit 1
fi

# Check if stack exists
print_info "Retrieving outputs for stack: ${STACK_NAME}"
STACK_EXISTS=$(aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} 2>&1 || true)

if echo "$STACK_EXISTS" | grep -q "does not exist"; then
    print_error "Stack does not exist: ${STACK_NAME}"
    exit 1
fi

# Get stack outputs in table format
echo ""
aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} \
    --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue,Description]' \
    --output table

# Also output as JSON for programmatic access
echo ""
print_info "JSON format (for programmatic access):"
aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} \
    --query 'Stacks[0].Outputs' \
    --output json
