# User Profile Schema

This document defines the schema for user profiles in the Cloder Accounts system.

## Profile Data Structure

User profiles are stored in DynamoDB with `dataType: "profile"`. The profile data follows this schema:

### Required Fields

| Field | Type | Description | Validation |
|-------|------|-------------|------------|
| `email` | string | User's email address | Must contain `@` symbol |
| `name` | string | User's full name | Cannot be empty |
| `bio` | string | User biography/description | Can be empty string |
| `hobbies` | array[string] | List of user's hobbies | Can be empty array |
| `birthday` | string \| null | User's date of birth | ISO 8601 format (YYYY-MM-DD) or null |

### Optional Fields

| Field | Type | Description | Default |
|-------|------|-------------|---------|
| `education` | string \| null | Educational background | null |
| `employment` | string \| null | Current employment | null |
| `profilePicture` | string \| null | S3 URL to profile picture | null |

## Example Profile Object

### Minimal Profile

```json
{
  "dataType": "profile",
  "data": {
    "email": "john.doe@example.com",
    "name": "John Doe",
    "bio": "",
    "hobbies": [],
    "birthday": null
  }
}
```

### Complete Profile

```json
{
  "dataType": "profile",
  "data": {
    "email": "jane.smith@example.com",
    "name": "Jane Smith",
    "bio": "Software engineer passionate about building great products",
    "education": "BS Computer Science, MIT",
    "employment": "Senior Engineer at TechCorp",
    "hobbies": ["hiking", "photography", "reading"],
    "birthday": "1990-05-15",
    "profilePicture": "s3://dev-cloder-profile-pictures-123456789/user-id/profile-abc123.jpg"
  }
}
```

## API Usage

### Create Profile

**POST** `/users/{userId}/data`

```bash
curl -X POST \
  https://<api-url>/users/<userId>/data \
  -H "Authorization: <IdToken>" \
  -H "Content-Type: application/json" \
  -d '{
    "dataType": "profile",
    "data": {
      "email": "user@example.com",
      "name": "John Doe",
      "bio": "Hello world!",
      "education": "BS Computer Science",
      "employment": "Software Engineer",
      "hobbies": ["coding", "gaming"],
      "birthday": "1995-03-20"
    }
  }'
```

### Create Profile with Picture (Base64)

When creating or updating a profile, you can upload a profile picture by providing it as base64-encoded data:

```bash
curl -X POST \
  https://<api-url>/users/<userId>/data \
  -H "Authorization: <IdToken>" \
  -H "Content-Type: application/json" \
  -d '{
    "dataType": "profile",
    "data": {
      "email": "user@example.com",
      "name": "John Doe",
      "bio": "Hello world!",
      "hobbies": ["coding"],
      "birthday": "1995-03-20"
    },
    "profilePictureBase64": "/9j/4AAQSkZJRgABAQEAYABgAAD..."
  }'
```

The Lambda function will:
1. Decode the base64 image
2. Upload it to S3 with encryption
3. Store the S3 URL in the `profilePicture` field
4. Return the profile with the S3 URL

### Update Profile

**PUT** `/users/{userId}/data`

```bash
curl -X PUT \
  https://<api-url>/users/<userId>/data \
  -H "Authorization: <IdToken>" \
  -H "Content-Type: application/json" \
  -d '{
    "dataType": "profile",
    "data": {
      "email": "user@example.com",
      "name": "John Doe",
      "bio": "Updated bio!",
      "education": "MS Computer Science",
      "employment": "Senior Software Engineer",
      "hobbies": ["coding", "gaming", "traveling"],
      "birthday": "1995-03-20"
    }
  }'
```

### Get Profile

**GET** `/users/{userId}/data?dataType=profile`

```bash
curl -X GET \
  "https://<api-url>/users/<userId>/data?dataType=profile" \
  -H "Authorization: <IdToken>"
```

**Response:**

```json
{
  "userId": "abc123-def456-ghi789",
  "dataType": "profile",
  "data": {
    "email": "user@example.com",
    "name": "John Doe",
    "bio": "Updated bio!",
    "education": "MS Computer Science",
    "employment": "Senior Software Engineer",
    "hobbies": ["coding", "gaming", "traveling"],
    "birthday": "1995-03-20",
    "profilePicture": "s3://dev-cloder-profile-pictures-123456789/abc123-def456-ghi789/profile-xyz789.jpg"
  },
  "createdAt": "2025-01-15T10:30:00.000Z",
  "updatedAt": "2025-01-16T14:20:00.000Z"
}
```

## Validation Rules

The Lambda function validates profile data automatically:

### Email Validation
- Must be present
- Must be a string
- Must contain `@` symbol

### Name Validation
- Must be present
- Must be a string
- Cannot be empty or only whitespace

### Bio Validation
- Must be present (can be empty string)
- Must be a string

### Hobbies Validation
- Must be present (can be empty array)
- Must be an array
- All elements must be strings

### Birthday Validation
- Must be present (can be null)
- If not null, must be a string in ISO 8601 format (YYYY-MM-DD)
- Date values must be valid (year: 1900-2100, month: 1-12, day: 1-31)
- Examples: "1995-03-20", "2000-12-31", null

### Optional Fields Validation
- If provided, `education` must be a string or null
- If provided, `employment` must be a string or null
- If provided, `profilePicture` must be a string URL or null

## Error Responses

### Validation Errors

**Status:** 400 Bad Request

```json
{
  "error": "Validation failed",
  "details": [
    "email is required",
    "name cannot be empty",
    "hobbies must be a list"
  ]
}
```

### Missing Required Field

```json
{
  "error": "Validation failed",
  "details": [
    "bio is required (can be empty string)"
  ]
}
```

### Type Mismatch

```json
{
  "error": "Validation failed",
  "details": [
    "hobbies must be a list",
    "education must be a string or null"
  ]
}
```

## Profile Pictures

### Storage

Profile pictures are stored in S3 with:
- Encryption at rest (AES256)
- Versioning enabled
- Private access (no public URLs)
- Organized by userId: `{userId}/profile-{uuid}.jpg`

### Uploading

1. **Base64 Upload** (Recommended for small images)
   - Include `profilePictureBase64` in the request body
   - Lambda handles upload and returns S3 URL

2. **Direct S3 Upload** (For larger images)
   - Request a presigned URL from Lambda
   - Upload directly to S3
   - Update profile with S3 URL

### Accessing Pictures

Profile pictures are stored with private access. To view them:
1. The Lambda can generate presigned URLs (valid for 1 hour)
2. Use CloudFront with signed URLs (future enhancement)

### Size Limits

- Maximum file size: Determined by Lambda payload limit (6 MB for synchronous invocation)
- For larger images, use direct S3 upload with presigned URLs

## Best Practices

1. **Always validate on client side** before sending to API
2. **Sanitize user input** to prevent XSS attacks
3. **Compress images** before base64 encoding for profile pictures
4. **Handle optional fields gracefully** - send `null` if not applicable
5. **Keep hobbies list reasonable** - suggest limiting to 10-15 items
6. **Bio length** - consider adding client-side character limit (e.g., 500 chars)

## Schema Evolution

To add new fields to the profile:

1. Add validation logic in Lambda's `validate_profile_data` function
2. Update this documentation
3. Deploy Lambda update
4. Update frontend to use new fields

The flexible DynamoDB schema allows adding fields without database migrations.
