# Lambda Functions

This directory contains the Lambda function code for the Group Search Request system.

## Functions

### 1. index.js - ProcessGroupSearchRequest

**Trigger**: API Gateway POST request

**Purpose**: Receives and validates group search requests from users, then stores them in DynamoDB.

**Environment Variables**:
- `TABLE_NAME`: GroupSearchRequests DynamoDB table name

**Request Format**:
```json
{
  "userID": "string",
  "availabilities": [
    { "day": "Monday", "time": "9-5" },
    { "day": "Tuesday", "time": "9-5" }
  ],
  "status": "pending",
  "createdAt": "ISO-8601 timestamp",
  "updatedAt": "ISO-8601 timestamp",
  "matchedGroupID": "string (empty for new requests)"
}
```

**Response**:
- 200: Request successfully stored
- 400: Missing required fields
- 500: Server error

---

### 2. groupMatcher.js - GroupMatching

**Trigger**: DynamoDB Stream from GroupSearchRequests table

**Purpose**: Automatically matches users into groups of 3 based on similarity and availability.

**Environment Variables**:
- `GROUP_REQUESTS_TABLE`: GroupSearchRequests DynamoDB table name
- `MATCHED_GROUPS_TABLE`: MatchedGroups DynamoDB table name
- `USER_DATA_TABLE`: User data table name from CloderAccounts stack

**Matching Algorithm**:

1. **Scan** for all pending group search requests
2. **Minimum threshold**: Requires at least 3 pending requests
3. **Fetch user data** from the user-data table for each pending request
4. **Calculate similarity scores** between all combinations of 3 users:

   **Hobbies & Interests**:
   - Common hobbies: +15 points per shared hobby
   - Common interests: +12 points per shared interest

   **Education** (school and degree only):
   - Same school: +30 points
   - Same school ranking tier: +20 points
   - Adjacent ranking tiers: +10 points
   - Two tiers apart: +5 points
   - Same degree level: +15 points

   **Employment** (company and title only):
   - Same company: +25 points
   - Same job title: +20 points

   **Age** (calculated from birthday or direct age field):
   - Same age: +15 points
   - 1 year difference: +12 points
   - 2 years difference: +8 points
   - 3 years difference: +5 points
   - 4-5 years difference: +3 points
   - More than 5 years: no bonus

   **Demographics**:
   - Same location: +15 points

5. **Check availability overlap**: All 3 users must have at least one common availability slot
6. **Select best match**: Choose the group with the highest total similarity score
7. **Create group** in MatchedGroups table with:
   - Generated groupID (UUID)
   - Array of member userIDs
   - Creation timestamp
   - Status: "active"
8. **Update requests**: Set status to "matched" and add groupID for all matched users

**School Ranking System**:

The algorithm uses a tiered ranking system for universities:
- **Tier 1**: MIT, Stanford, Harvard, Caltech, Princeton, Yale, UChicago, Columbia, UPenn, Cornell
- **Tier 2**: Duke, Northwestern, Johns Hopkins, Brown, Dartmouth, Rice, UC Berkeley, UCLA, UMich, CMU
- **Tier 3+**: All other schools

Schools in the same tier receive bonus points to match users with similar academic backgrounds.

**User Data Expected Format**:
```json
{
  "userID": "string",
  "hobbies": ["reading", "hiking", "photography"],
  "interests": ["coding", "music", "sports"],
  "age": 20,
  "birthday": "2004-03-15",
  "location": "New York",
  "education": {
    "school": "MIT",
    "degree": "Bachelor's"
  },
  "employment": {
    "company": "Tech Corp",
    "title": "Software Engineer"
  }
}
```

**Note**: Either `age` or `birthday` can be provided. If `birthday` is provided but `age` is not, the algorithm will automatically calculate the current age from the birthday.

**Output**:
Creates a new record in MatchedGroups table:
```json
{
  "groupID": "uuid-v4",
  "createdAt": "ISO-8601 timestamp",
  "members": ["userID1", "userID2", "userID3"],
  "status": "active",
  "memberCount": 3
}
```

## Dependencies

See [package.json](package.json) for the full list of dependencies:

- `@aws-sdk/client-dynamodb`: DynamoDB client
- `@aws-sdk/lib-dynamodb`: DynamoDB Document Client for easier data handling
- `uuid`: Generate unique group IDs

## Local Development

Install dependencies:
```bash
npm install
```

## Deployment

Lambda functions are deployed as part of the CloudFormation stack. The deployment script:
1. Packages all Lambda code and dependencies into a zip file
2. Uploads the zip to S3
3. Deploys the CloudFormation stack
4. Updates Lambda function code from S3

See the main README for deployment instructions.
