#!/bin/bash

# Cloder Accounts - CloudFormation Stack Deletion Script
# This script deletes the CloudFormation stack for the specified environment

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
    echo "Usage: ./delete.sh <environment>"
    echo "Example: ./delete.sh dev"
    echo "         ./delete.sh prod"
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

print_warning "You are about to delete the following stack:"
print_warning "Stack name: ${STACK_NAME}"
print_warning "Region: ${REGION}"
print_warning "This action cannot be undone!"

# Confirmation prompt
read -p "Are you sure you want to continue? (yes/no): " CONFIRMATION

if [ "$CONFIRMATION" != "yes" ]; then
    print_info "Deletion cancelled"
    exit 0
fi

# Check if AWS CLI is installed
if ! command -v aws &> /dev/null; then
    print_error "AWS CLI is not installed. Please install it first."
    exit 1
fi

# Check if stack exists
print_info "Checking if stack exists..."
STACK_EXISTS=$(aws cloudformation describe-stacks \
    --stack-name ${STACK_NAME} \
    --region ${REGION} 2>&1 || true)

if echo "$STACK_EXISTS" | grep -q "does not exist"; then
    print_error "Stack does not exist: ${STACK_NAME}"
    exit 1
fi

# Delete the stack
print_info "Deleting stack..."
aws cloudformation delete-stack \
    --stack-name ${STACK_NAME} \
    --region ${REGION}

# Wait for deletion to complete
print_info "Waiting for stack deletion to complete..."
aws cloudformation wait stack-delete-complete \
    --stack-name ${STACK_NAME} \
    --region ${REGION}

if [ $? -eq 0 ]; then
    print_info "Stack deletion successful!"
else
    print_error "Stack deletion failed"
    exit 1
fi

print_info "Stack ${STACK_NAME} has been deleted successfully"
