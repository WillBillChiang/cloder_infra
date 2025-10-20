# Cloder Accounts Infrastructure

AWS infrastructure for user account management using Cognito, DynamoDB, API Gateway, and Lambda, all managed through CloudFormation.

## Architecture Overview

This infrastructure provides a complete user account management system with the following components:

- **AWS Cognito User Pool**: Handles user authentication and JWT token generation
- **DynamoDB Table**: Stores user data with a composite key (userId + dataType)
- **Lambda Function**: Processes user data requests with built-in authorization checks
- **API Gateway**: REST API with Cognito JWT authorization
- **CloudFormation**: Infrastructure as Code for consistent deployments

### Security Features

- JWT-based authentication via Cognito
- User isolation: Each user can only access their own data
- Encrypted data at rest (DynamoDB SSE)
- Point-in-time recovery enabled for DynamoDB
- IAM roles with least privilege access

## Prerequisites

- AWS CLI installed and configured
- AWS account with appropriate permissions
- Bash shell (for deployment scripts)

## Project Structure

```
CloderAccounts/
├── cloudformation/
│   └── template.yaml          # CloudFormation template
├── scripts/
│   ├── deploy.sh              # Deployment script
│   ├── delete.sh              # Stack deletion script
│   └── get-outputs.sh         # Get stack outputs
└── README.md                  # This file
```

## Deployment

### Deploy to Development Environment

```bash
./scripts/deploy.sh dev
```

### Deploy to Production Environment

```bash
./scripts/deploy.sh prod
```

### Custom AWS Region

By default, deployments target `us-east-1`. To deploy to a different region:

```bash
AWS_REGION=us-west-2 ./scripts/deploy.sh dev
```

## Stack Outputs

After deployment, you can view the stack outputs:

```bash
./scripts/get-outputs.sh dev
```

This will display:
- User Pool ID
- User Pool Client ID
- DynamoDB Table Name
- API Gateway URL
- Lambda Function ARN

## API Usage

### Authentication

1. **Sign Up a User**

```bash
aws cognito-idp sign-up \
  --client-id <UserPoolClientId> \
  --username user@example.com \
  --password YourPassword123! \
  --user-attributes Name=email,Value=user@example.com Name=name,Value="John Doe"
```

2. **Confirm User (Admin)**

```bash
aws cognito-idp admin-confirm-sign-up \
  --user-pool-id <UserPoolId> \
  --username user@example.com
```

3. **Sign In**

```bash
aws cognito-idp initiate-auth \
  --client-id <UserPoolClientId> \
  --auth-flow USER_PASSWORD_AUTH \
  --auth-parameters USERNAME=user@example.com,PASSWORD=YourPassword123!
```

This returns an `IdToken` that you'll use for API requests.

### API Endpoints

Base URL: `https://<ApiGatewayId>.execute-api.<region>.amazonaws.com/<environment>`

All requests require the `Authorization` header with the JWT token:
```
Authorization: <IdToken>
```

#### 1. Create User Data

**POST** `/users/{userId}/data`

```bash
curl -X POST \
  https://<api-url>/users/<userId>/data \
  -H "Authorization: <IdToken>" \
  -H "Content-Type: application/json" \
  -d '{
    "dataType": "profile",
    "data": {
      "firstName": "John",
      "lastName": "Doe",
      "preferences": {
        "theme": "dark"
      }
    }
  }'
```

#### 2. Get User Data

**GET** `/users/{userId}/data?dataType=<type>`

Get specific data type:
```bash
curl -X GET \
  "https://<api-url>/users/<userId>/data?dataType=profile" \
  -H "Authorization: <IdToken>"
```

Get all data for user:
```bash
curl -X GET \
  "https://<api-url>/users/<userId>/data" \
  -H "Authorization: <IdToken>"
```

#### 3. Update User Data

**PUT** `/users/{userId}/data`

```bash
curl -X PUT \
  https://<api-url>/users/<userId>/data \
  -H "Authorization: <IdToken>" \
  -H "Content-Type: application/json" \
  -d '{
    "dataType": "profile",
    "data": {
      "firstName": "Jane",
      "lastName": "Doe",
      "preferences": {
        "theme": "light"
      }
    }
  }'
```

#### 4. Delete User Data

**DELETE** `/users/{userId}/data?dataType=<type>`

```bash
curl -X DELETE \
  "https://<api-url>/users/<userId>/data?dataType=profile" \
  -H "Authorization: <IdToken>"
```

### Security Notes

- Users can only access their own data (`userId` must match the JWT `sub` claim)
- Attempting to access another user's data will return a 403 Forbidden error
- All API endpoints require valid JWT authentication

## DynamoDB Schema

The user data table uses a composite key:

- **Partition Key**: `userId` (String) - Cognito user's `sub` claim
- **Sort Key**: `dataType` (String) - Type of data being stored (e.g., "profile", "settings", "preferences")

Additional attributes:
- `data` (Map) - The actual user data
- `createdAt` (String) - ISO timestamp
- `updatedAt` (String) - ISO timestamp

This schema allows each user to store multiple types of data while maintaining efficient queries.

### User Profile Schema

User profiles (`dataType: "profile"`) have the following structure:

**Required Fields:**
- `email` (string) - User's email address
- `name` (string) - User's full name
- `bio` (string) - User biography (can be empty)
- `hobbies` (array[string]) - List of hobbies (can be empty)
- `birthday` (string | null) - Date of birth in YYYY-MM-DD format

**Optional Fields:**
- `education` (string | null) - Educational background
- `employment` (string | null) - Current employment
- `profilePicture` (string | null) - S3 URL to profile picture

**Example:**
```json
{
  "dataType": "profile",
  "data": {
    "email": "user@example.com",
    "name": "John Doe",
    "bio": "Software engineer",
    "education": "BS Computer Science",
    "employment": "Senior Engineer at TechCorp",
    "hobbies": ["coding", "hiking"],
    "birthday": "1995-03-20",
    "profilePicture": "s3://dev-cloder-profile-pictures-123/user-id/profile.jpg"
  }
}
```

See [USER_PROFILE_SCHEMA.md](docs/USER_PROFILE_SCHEMA.md) for detailed documentation.

## Resource Naming Convention

All resources follow the pattern: `{environment}-resource-name`

Examples:
- `dev-cloder-user-pool`
- `prod-user-data`
- `dev-cloder-api`

Stack names follow: `CloderAccounts-{environment}`

## Monitoring and Logging

- **API Gateway**: Logging and tracing enabled
- **Lambda**: CloudWatch Logs integration
- **DynamoDB**: Streams enabled for change tracking

## Cleanup

To delete a stack and all its resources:

```bash
./scripts/delete.sh dev
```

**Warning**: This will permanently delete all resources including user data in DynamoDB.

## Cost Optimization

This infrastructure uses:
- DynamoDB with Pay-Per-Request billing (no cost when idle)
- Lambda charged per invocation
- API Gateway charged per request
- Cognito User Pool with generous free tier (50,000 MAUs)

Estimated monthly cost for low traffic:
- Development: ~$5-10/month
- Production: Variable based on usage

## Troubleshooting

### Stack Deployment Failed

1. Check CloudFormation console for detailed error messages
2. Ensure you have proper IAM permissions
3. Verify template syntax with `aws cloudformation validate-template`

### CloudWatch Logs Role ARN Error

If you see the error: "CloudWatch Logs role ARN must be set in account settings to enable logging"

**Solution**: This is now automatically handled by the CloudFormation template. The template creates:
- An IAM role for API Gateway to write to CloudWatch Logs
- An API Gateway Account resource that sets the CloudWatch role

**Note**: The `AWS::ApiGateway::Account` resource is a regional singleton. If you already have another stack that manages this resource in the same region, you may encounter conflicts. In that case:

1. Remove the `ApiGatewayAccount` resource from the template (lines 30-33)
2. Keep the `ApiGatewayCloudWatchRole`
3. Manually set the CloudWatch role in your AWS account:

```bash
ROLE_ARN=$(aws iam get-role --role-name dev-api-gateway-cloudwatch-role --query 'Role.Arn' --output text)
aws apigateway update-account --patch-operations op=replace,path=/cloudwatchRoleArn,value=$ROLE_ARN
```

### API Returns 401 Unauthorized

1. Verify JWT token is not expired
2. Check that the token is passed in the `Authorization` header
3. Ensure the user is confirmed in Cognito

### API Returns 403 Forbidden

1. Verify `userId` in the path matches the authenticated user's ID
2. Check JWT token's `sub` claim matches the requested `userId`

### Lambda Function Errors

1. Check CloudWatch Logs for the Lambda function
2. Verify IAM role has permissions to access DynamoDB
3. Ensure environment variables are set correctly

## Next Steps

1. **Frontend Integration**: Use AWS Amplify or AWS SDK to integrate with your frontend
2. **Custom Domain**: Add a custom domain to API Gateway
3. **Rate Limiting**: Implement API Gateway usage plans
4. **Enhanced Security**: Add WAF rules for additional protection
5. **Backup Strategy**: Configure DynamoDB backup schedules
6. **Monitoring**: Set up CloudWatch alarms for errors and latency

## Support

For issues or questions:
1. Check the AWS CloudFormation console for deployment status
2. Review CloudWatch Logs for runtime errors
3. Consult AWS documentation for service-specific issues

## License

This infrastructure template is provided as-is for use in the Cloder application.
