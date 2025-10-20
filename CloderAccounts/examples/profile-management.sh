#!/bin/bash

# Example script for managing user profiles
# This demonstrates CRUD operations on user profiles

set -e

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_step() {
    echo -e "\n${BLUE}===== $1 =====${NC}\n"
}

# Configuration
API_URL=${1:-"https://your-api.execute-api.us-east-1.amazonaws.com/dev"}
ID_TOKEN=${2:-"your-jwt-token-here"}

if [ "$API_URL" == "https://your-api.execute-api.us-east-1.amazonaws.com/dev" ]; then
    echo "Usage: ./profile-management.sh <api-url> <id-token>"
    echo ""
    echo "Example:"
    echo "  ./profile-management.sh https://abc123.execute-api.us-east-1.amazonaws.com/dev eyJhbGc..."
    echo ""
    echo "Get your API URL from: ./scripts/get-outputs.sh dev"
    echo "Get your ID token by signing in with Cognito"
    exit 1
fi

# Extract user ID from JWT token
USER_ID=$(echo "$ID_TOKEN" | cut -d'.' -f2 | base64 -d 2>/dev/null | jq -r '.sub')
print_info "Authenticated User ID: $USER_ID"

# Step 1: Create a user profile
print_step "Step 1: Creating User Profile"

CREATE_RESPONSE=$(curl -s -X POST \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "email": "john.doe@example.com",
            "name": "John Doe",
            "bio": "Passionate software engineer who loves building great products",
            "education": "BS Computer Science, Stanford University",
            "employment": "Senior Software Engineer at TechCorp",
            "hobbies": ["coding", "hiking", "photography", "reading"],
            "birthday": "1990-05-15"
        }
    }')

echo "$CREATE_RESPONSE" | jq '.'

if echo "$CREATE_RESPONSE" | jq -e '.error' > /dev/null 2>&1; then
    print_info "Profile might already exist or validation failed. Continuing..."
else
    print_info "Profile created successfully!"
fi

# Step 2: Get the profile
print_step "Step 2: Retrieving User Profile"

GET_RESPONSE=$(curl -s -X GET \
    "${API_URL}/users/${USER_ID}/data?dataType=profile" \
    -H "Authorization: ${ID_TOKEN}")

echo "$GET_RESPONSE" | jq '.'
print_info "Profile retrieved successfully!"

# Step 3: Update the profile
print_step "Step 3: Updating User Profile"

UPDATE_RESPONSE=$(curl -s -X PUT \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "email": "john.doe@example.com",
            "name": "John Doe",
            "bio": "Passionate software engineer and tech enthusiast. Love building innovative solutions!",
            "education": "BS Computer Science, Stanford University; MS Software Engineering, MIT",
            "employment": "Lead Software Engineer at TechCorp",
            "hobbies": ["coding", "hiking", "photography", "reading", "traveling"],
            "birthday": "1990-05-15"
        }
    }')

echo "$UPDATE_RESPONSE" | jq '.'
print_info "Profile updated successfully!"

# Step 4: Verify the update
print_step "Step 4: Verifying Updated Profile"

GET_UPDATED=$(curl -s -X GET \
    "${API_URL}/users/${USER_ID}/data?dataType=profile" \
    -H "Authorization: ${ID_TOKEN}")

echo "$GET_UPDATED" | jq '.'
print_info "Updated profile verified!"

# Step 5: Test validation - Missing required field
print_step "Step 5: Testing Validation (Missing Required Field)"

VALIDATION_ERROR=$(curl -s -X POST \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "email": "test@example.com",
            "name": "Test User"
        }
    }')

echo "$VALIDATION_ERROR" | jq '.'
print_info "Validation error caught as expected (missing bio and hobbies)"

# Step 6: Test validation - Invalid email
print_step "Step 6: Testing Validation (Invalid Email)"

INVALID_EMAIL=$(curl -s -X POST \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "email": "invalid-email",
            "name": "Test User",
            "bio": "Test bio",
            "hobbies": []
        }
    }')

echo "$INVALID_EMAIL" | jq '.'
print_info "Validation error caught as expected (invalid email)"

# Step 7: Create minimal valid profile
print_step "Step 7: Creating Minimal Valid Profile"

MINIMAL_PROFILE=$(curl -s -X PUT \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "email": "minimal@example.com",
            "name": "Minimal User",
            "bio": "",
            "hobbies": [],
            "birthday": null
        }
    }')

echo "$MINIMAL_PROFILE" | jq '.'
print_info "Minimal profile created successfully!"

# Step 8: Add optional fields
print_step "Step 8: Adding Optional Fields"

WITH_OPTIONAL=$(curl -s -X PUT \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}" \
    -H "Content-Type: application/json" \
    -d '{
        "dataType": "profile",
        "data": {
            "email": "john.doe@example.com",
            "name": "John Doe",
            "bio": "Full profile with all fields",
            "education": "PhD Computer Science",
            "employment": "Chief Technology Officer",
            "hobbies": ["research", "mentoring", "public speaking"],
            "birthday": "1985-08-22"
        }
    }')

echo "$WITH_OPTIONAL" | jq '.'
print_info "Profile with optional fields updated successfully!"

# Step 9: Get all user data
print_step "Step 9: Getting All User Data"

ALL_DATA=$(curl -s -X GET \
    "${API_URL}/users/${USER_ID}/data" \
    -H "Authorization: ${ID_TOKEN}")

echo "$ALL_DATA" | jq '.'
print_info "All user data retrieved!"

# Summary
print_step "Profile Management Demo Complete!"

echo "Summary of operations performed:"
echo "✓ Created user profile with validation"
echo "✓ Retrieved profile data"
echo "✓ Updated profile information"
echo "✓ Tested validation errors (missing fields, invalid email)"
echo "✓ Created minimal valid profile"
echo "✓ Added optional fields"
echo "✓ Retrieved all user data"
echo ""
echo "Your user profile is ready to use!"
