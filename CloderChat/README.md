# CloderChat

Real-time messaging infrastructure for Cloder using AWS services with JWT authentication.

## Overview

CloderChat provides a secure, scalable chat system that integrates with the existing Cloder infrastructure. It uses the existing matched-groups table to provide group-based conversations for matched users.

## Architecture

### AWS Services Used

- **API Gateway**: REST API endpoints with Cognito JWT authorization
- **Lambda Functions**: Serverless backend for message handling
- **DynamoDB**: Two tables for data storage
  - `{environment}-matched-groups` (existing - reused from CloderGroupSearchRequest)
  - `{environment}-messages` (new - stores all chat messages)
- **Cognito User Pools**: JWT-based authentication (imported from CloderAccounts stack)

### Infrastructure Components

1. **DynamoDB Tables**
   - **Messages Table**: Stores all messages with groupID as partition key and timestamp as sort key
   - **Matched Groups Table**: Existing table that contains group information and members

2. **Lambda Functions**
   - `{environment}-get-group`: Get details about a specific group
   - `{environment}-send-message`: Send a message to a group
   - `{environment}-get-messages`: Retrieve messages from a group (with pagination)
   - `{environment}-get-user-groups`: Get all groups for the authenticated user

3. **API Gateway Endpoints**
   - `GET /groups` - List all groups the user is a member of
   - `GET /groups/{groupId}` - Get details about a specific group
   - `GET /groups/{groupId}/messages` - Get messages from a group
   - `POST /groups/{groupId}/messages` - Send a message to a group

## Prerequisites

- AWS CLI configured with appropriate credentials
- Node.js 20.x or later (for Lambda functions)
- Existing CloudFormation stacks:
  - `CloderAccounts-{environment}` - Contains Cognito User Pool and Authorizer
  - `CloderGroupSearchRequest-{environment}` - Contains matched-groups table

## Deployment

### 1. Deploy the Stack

```bash
./deploy.sh <environment> [cognito-stack-name]
```

**Examples:**
```bash
# Deploy to dev environment (uses CloderAccounts by default)
./deploy.sh dev

# Deploy to prod with custom Cognito stack name
./deploy.sh prod CloderAccounts
```

**What the deployment script does:**
1. Validates the CloudFormation template
2. Creates/checks S3 bucket for Lambda code
3. Installs Lambda dependencies
4. Packages Lambda functions
5. Uploads packages to S3
6. Creates/updates CloudFormation stack
7. Updates Lambda function code from S3
8. Displays stack outputs and API endpoints

### 2. Verify Deployment

After deployment completes, the script will display:
- Stack outputs
- API Gateway URL
- Available endpoints

## API Usage

All API endpoints require authentication via JWT token in the `Authorization` header.

### Authentication

Obtain a JWT token from Cognito (use the existing CloderAccounts authentication flow):
```bash
Authorization: <JWT_ID_TOKEN>
```

### API Endpoints

#### 1. Get User's Groups
```bash
GET /groups
```

**Response:**
```json
{
  "groups": [
    {
      "groupID": "group-uuid",
      "createdAt": "2024-01-15T10:30:00Z",
      "members": ["user-id-1", "user-id-2", "user-id-3"],
      "status": "matched",
      "memberCount": 3,
      "lastMessage": {
        "content": "Hello everyone!",
        "senderId": "user-id-1",
        "senderUsername": "john_doe",
        "timestamp": 1705317000000,
        "createdAt": "2024-01-15T10:30:00Z"
      }
    }
  ],
  "count": 1
}
```

#### 2. Get Group Details
```bash
GET /groups/{groupId}
```

**Response:**
```json
{
  "group": {
    "groupID": "group-uuid",
    "createdAt": "2024-01-15T10:30:00Z",
    "members": ["user-id-1", "user-id-2", "user-id-3"],
    "status": "matched",
    "memberCount": 3
  }
}
```

#### 3. Send Message
```bash
POST /groups/{groupId}/messages
Content-Type: application/json

{
  "content": "Hello everyone!",
  "messageType": "text"
}
```

**Response:**
```json
{
  "message": "Message sent successfully",
  "data": {
    "messageId": "message-uuid",
    "groupID": "group-uuid",
    "senderId": "user-id",
    "senderUsername": "john_doe",
    "content": "Hello everyone!",
    "messageType": "text",
    "timestamp": 1705317000000,
    "createdAt": "2024-01-15T10:30:00Z"
  }
}
```

#### 4. Get Messages
```bash
GET /groups/{groupId}/messages?limit=50&lastEvaluatedKey=<token>
```

**Query Parameters:**
- `limit` (optional): Number of messages to retrieve (default: 50)
- `lastEvaluatedKey` (optional): Pagination token from previous response

**Response:**
```json
{
  "messages": [
    {
      "messageId": "message-uuid",
      "groupID": "group-uuid",
      "senderId": "user-id",
      "senderUsername": "john_doe",
      "content": "Hello everyone!",
      "messageType": "text",
      "timestamp": 1705317000000,
      "createdAt": "2024-01-15T10:30:00Z"
    }
  ],
  "count": 1,
  "nextToken": "base64-encoded-token",
  "hasMore": false
}
```

## Security

### Authentication & Authorization

1. **JWT Authentication**: All API endpoints require valid JWT tokens from Cognito User Pools
2. **User Isolation**: Users can only access groups they are members of
3. **Automatic Validation**: Lambda functions verify group membership before any operations

### Data Encryption

- **DynamoDB**: Server-side encryption (SSE) enabled
- **API Gateway**: HTTPS/TLS for all communications
- **Point-in-time Recovery**: Enabled for DynamoDB tables

### IAM Roles

- **Lambda Execution Role**: Least privilege access to DynamoDB tables only
- **API Gateway CloudWatch Role**: Logging and monitoring access only

## Data Model

### Messages Table

```
Primary Key:
  - groupID (Partition Key)
  - timestamp (Sort Key)

Attributes:
  - messageId: UUID
  - senderId: User ID from Cognito
  - senderUsername: Username from Cognito
  - content: Message text
  - messageType: "text" (extensible for future types)
  - createdAt: ISO timestamp

Global Secondary Index:
  - MessageIdIndex: messageId (for direct message lookup)
```

### Matched Groups Table (Existing)

```
Primary Key:
  - groupID (Partition Key)
  - createdAt (Sort Key)

Attributes:
  - members: Array of user IDs
  - status: Group status
  - memberCount: Number of members
```

## Monitoring

### CloudWatch Logs

Logs are available in CloudWatch Log Groups:
- `/aws/lambda/{environment}-get-group`
- `/aws/lambda/{environment}-send-message`
- `/aws/lambda/{environment}-get-messages`
- `/aws/lambda/{environment}-get-user-groups`
- `/aws/apigateway/{environment}-cloder-chat-api`

### API Gateway Metrics

- Request count
- Latency
- 4xx/5xx errors
- Integration latency

## Error Handling

### Common Error Responses

**401 Unauthorized**
```json
{
  "message": "Unauthorized: No user ID found"
}
```

**403 Forbidden**
```json
{
  "message": "You are not a member of this group"
}
```

**404 Not Found**
```json
{
  "message": "Group not found"
}
```

**500 Internal Server Error**
```json
{
  "message": "Internal server error",
  "error": "Error details"
}
```

## Cost Optimization

- **DynamoDB**: Pay-per-request billing mode (scales with usage)
- **Lambda**: Pay only for execution time
- **API Gateway**: Pay per API call
- **S3**: Minimal storage for Lambda code

## Development

### Local Testing

1. Install dependencies:
```bash
cd lambda
npm install
```

2. Test Lambda functions locally (requires AWS SAM CLI or similar tools)

### Lambda Function Structure

Each Lambda function follows this pattern:
- Validates JWT token (handled by API Gateway)
- Extracts user ID from Cognito claims
- Validates request parameters
- Checks group membership
- Performs DynamoDB operations
- Returns formatted response with CORS headers

## Troubleshooting

### Deployment Issues

**Issue**: CloudFormation validation fails
- **Solution**: Check that the CloderAccounts stack exists and has the required exports

**Issue**: Lambda update fails
- **Solution**: Check IAM permissions and S3 bucket access

### Runtime Issues

**Issue**: 401 Unauthorized errors
- **Solution**: Verify JWT token is valid and not expired

**Issue**: 403 Forbidden errors
- **Solution**: User is not a member of the group - check matched-groups table

**Issue**: Messages not appearing
- **Solution**: Check CloudWatch logs for Lambda errors

## Stack Dependencies

```
CloderAccounts-{environment}
  └── Exports: UserPoolArn, UserPoolId
      └── CloderChat-{environment}
          └── Uses Cognito Authorizer

CloderGroupSearchRequest-{environment}
  └── Creates: matched-groups table
      └── CloderChat-{environment}
          └── Uses matched-groups table for conversations
```

## Future Enhancements

Potential improvements for future versions:
- WebSocket support for real-time messaging
- Message read receipts
- Typing indicators
- File/image attachments
- Message reactions
- Push notifications via SNS
- Message search functionality
- User blocking/reporting

## Support

For issues or questions:
1. Check CloudWatch logs for detailed error messages
2. Review API Gateway execution logs
3. Verify DynamoDB table permissions
4. Check Cognito token validity

## License

Internal use only - Cloder infrastructure
