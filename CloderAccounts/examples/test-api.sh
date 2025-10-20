#!/bin/bash

# Example script to test the Cloder Accounts API
# This script demonstrates how to interact with the API

set -e

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[NOTE]${NC} $1"
}

# Configuration
ENVIRONMENT=${1:-dev}
USER_POOL_ID=$2
CLIENT_ID=$3
API_URL=$4
EMAIL=${5:-test@example.com}
PASSWORD=${6:-TestPassword123!}

if [ -z "$USER_POOL_ID" ] || [ -z "$CLIENT_ID" ] || [ -z "$API_URL" ]; then
    echo "Usage: ./test-api.sh <environment> <user-pool-id> <client-id> <api-url> [email] [password]"
    echo ""
    echo "Example:"
    echo "  ./test-api.sh dev us-east-1_ABC123 1234567890abc https://api.example.com/dev"
    echo ""
    echo "You can get these values by running: ./scripts/get-outputs.sh <environment>"
    exit 1
fi

print_info "Testing Cloder Accounts API"
print_info "Environment: $ENVIRONMENT"
print_info "User Pool ID: $USER_POOL_ID"
print_info "Client ID: $CLIENT_ID"
print_info "API URL: $API_URL"
print_info "Email: $EMAIL"

# Step 1: Sign up user
print_info "Step 1: Signing up user..."
SIGNUP_RESULT=$(aws cognito-idp sign-up \
    --client-id "$CLIENT_ID" \
    --username "$EMAIL" \
    --password "$PASSWORD" \
    --user-attributes Name=email,Value="$EMAIL" Name=name,Value="Test User" \
    2>&1 || true)

if echo "$SIGNUP_RESULT" | grep -q "UsernameExistsException"; then
    print_warning "User already exists, skipping signup"
else
    print_info "User signed up successfully"
    USER_SUB=$(echo "$SIGNUP_RESULT" | jq -r '.UserSub')
    print_info "User ID (sub): $USER_SUB"
fi

# Step 2: Confirm user (admin operation)
print_info "Step 2: Confirming user (admin)..."
aws cognito-idp admin-confirm-sign-up \
    --user-pool-id "$USER_POOL_ID" \
    --username "$EMAIL" 2>&1 || print_warning "User may already be confirmed"

print_info "User confirmed"

# Step 3: Sign in to get JWT token
print_info "Step 3: Signing in to get JWT token..."
AUTH_RESULT=$(aws cognito-idp initiate-auth \
    --client-id "$CLIENT_ID" \
    --auth-flow USER_PASSWORD_AUTH \
    --auth-parameters USERNAME="$EMAIL",PASSWORD="$PASSWORD" \
    --query 'AuthenticationResult.[IdToken,AccessToken]' \
    --output json)

ID_TOKEN=$(echo "$AUTH_RESULT" | jq -r '.[0]')
print_info "Successfully obtained JWT token"

# Extract user ID from token
USER_ID=$(echo "$ID_TOKEN" | cut -d'.' -f2 | base64 -d 2>/dev/null | jq -r '.sub')
print_info "Authenticated User ID: $USER_ID"

# Step 4: Create user data
print_info "Step 4: Creating user data..."
CREATE_RESPONSE=$(curl -s -X POST \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "firstName": "Test",
            "lastName": "User",
            "email": "'"$EMAIL"'",
            "preferences": {
                "theme": "dark",
                "notifications": true
            }
        }
    }')

print_info "Create response:"
echo "$CREATE_RESPONSE" | jq '.'

# Step 5: Get user data
print_info "Step 5: Retrieving user data..."
GET_RESPONSE=$(curl -s -X GET \
    "${API_URL}/users/${USER_ID}/data?dataType=profile" \
    -H "Authorization: ${ID_TOKEN}")

print_info "Get response:"
echo "$GET_RESPONSE" | jq '.'

# Step 6: Update user data
print_info "Step 6: Updating user data..."
UPDATE_RESPONSE=$(curl -s -X PUT \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "firstName": "Test",
            "lastName": "User Updated",
            "email": "'"$EMAIL"'",
            "preferences": {
                "theme": "light",
                "notifications": false
            }
        }
    }')

print_info "Update response:"
echo "$UPDATE_RESPONSE" | jq '.'

# Step 7: Get all user data
print_info "Step 7: Retrieving all user data..."
GET_ALL_RESPONSE=$(curl -s -X GET \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}")

print_info "Get all response:"
echo "$GET_ALL_RESPONSE" | jq '.'

# Step 8: Test security - attempt to access another user's data
print_info "Step 8: Testing security (attempting to access another user's data)..."
FAKE_USER_ID="00000000-0000-0000-0000-000000000000"
SECURITY_RESPONSE=$(curl -s -X GET \
    "${API_URL}/users/${FAKE_USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}")

print_info "Security test response (should be 403 Forbidden):"
echo "$SECURITY_RESPONSE" | jq '.'

# Step 9: Delete user data
print_info "Step 9: Deleting user data..."
DELETE_RESPONSE=$(curl -s -X DELETE \
    "${API_URL}/users/${USER_ID}/data?dataType=profile" \
    -H "Authorization: ${ID_TOKEN}")

print_info "Delete response:"
echo "$DELETE_RESPONSE" | jq '.'

# Step 10: Verify deletion
print_info "Step 10: Verifying deletion..."
VERIFY_RESPONSE=$(curl -s -X GET \
    "${API_URL}/users/${USER_ID}/data?dataType=profile" \
    -H "Authorization: ${ID_TOKEN}")

print_info "Verify response (should be 404 Not Found):"
echo "$VERIFY_RESPONSE" | jq '.'

print_info "API testing complete!"
print_warning "Remember to clean up test users if needed using:"
print_warning "aws cognito-idp admin-delete-user --user-pool-id $USER_POOL_ID --username $EMAIL"
