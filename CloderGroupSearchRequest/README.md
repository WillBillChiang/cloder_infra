# AWS API Gateway + Lambda + DynamoDB Infrastructure

This project contains the infrastructure code to deploy an API Gateway that accepts group search requests, stores them in DynamoDB, and automatically matches users into groups based on their attributes and availability.

## Architecture

- **API Gateway**: RESTful API endpoint that accepts POST requests for group search requests
- **ProcessGroupSearchRequest Lambda**: Processes API requests and writes data to DynamoDB
- **GroupSearchRequests DynamoDB Table**: Stores pending and matched group search requests with DynamoDB Streams enabled
- **GroupMatching Lambda**: Triggered by DynamoDB Stream events to match users into groups
- **MatchedGroups DynamoDB Table**: Stores matched groups with group members
- **User Data Integration**: Reads user attributes from the CloderAccounts stack's user-data table

## Project Structure

```
CloderGroupSearchRequest/
├── cloudformation-template.yaml    # CloudFormation infrastructure template
├── lambda/
│   ├── index.js                   # Process group search request Lambda
│   ├── groupMatcher.js            # Group matching Lambda
│   └── package.json               # Lambda dependencies
├── deploy-dev.sh                  # Deploy dev environment
├── cleanup-dev.sh                 # Cleanup dev environment
└── README.md                      # This file
```

## How It Works

1. **User submits group search request** via API Gateway
2. **ProcessGroupSearchRequest Lambda** validates and stores the request in the GroupSearchRequests table with status "pending"
3. **DynamoDB Stream** triggers the GroupMatching Lambda
4. **GroupMatching Lambda**:
   - Scans for all pending requests (minimum 3 required)
   - Fetches user data from the CloderAccounts user-data table
   - Calculates similarity scores based on:
     - **Hobbies**: Shared hobbies (high weight for social compatibility)
     - **Interests**: Common interests
     - **Education**: School (with ranking tier consideration), degree
     - **Employment**: Company, job title
     - **Age**: Calculated from birthday or direct age field (same age or close ages preferred)
     - **Demographics**: Location/timezone
   - Uses a tiered school ranking system (Tier 1: Ivy League + top schools, Tier 2: excellent universities, Tier 3+: others)
   - Checks availability overlap between users
   - Finds the best matching group of 3 users using a greedy algorithm
   - Creates a new group in the MatchedGroups table
   - Updates all matched requests with the groupID and status "matched"

## API Request Format

The API accepts POST requests with the following JSON structure:

```json
{
  "userID": "user123",
  "availabilities": ["Monday 9-5", "Tuesday 9-5"],
  "status": "active",
  "createdAt": "2025-10-17T12:00:00Z",
  "updatedAt": "2025-10-17T12:00:00Z",
  "matchedGroupID": "group456"
}
```

All fields are required.

## Prerequisites

- AWS CLI installed and configured with appropriate credentials
- Node.js and npm installed (for Lambda function dependencies)
- The **CloderAccounts-${ENVIRONMENT}** CloudFormation stack must be deployed first with:
  - Cognito authorizer exported as: `${CognitoAuthorizerStackName}-${EnvironmentName}-cognito-authorizer-id`
  - User data table name exported as: `${CognitoAuthorizerStackName}-${EnvironmentName}-user-data-table-name`
- AWS account with permissions to create:
  - API Gateway
  - Lambda functions
  - DynamoDB tables
  - IAM roles and policies
  - CloudWatch logs
  - S3 buckets

## Deployment

### Quick Start: Using Deployment Scripts (Recommended)

The easiest way to deploy is using the provided script:

```bash
# Deploy development environment
./deploy-dev.sh
```

The script will automatically deploy the infrastructure and display the API endpoint URL.

### Deploying Changes

After making changes to the infrastructure or Lambda code, redeploy using the same deployment script:

```bash
# Redeploy dev environment with your changes
./deploy-dev.sh
```

CloudFormation will automatically detect what has changed and update only the modified resources. The deployment script will:
1. Package and upload the CloudFormation template
2. Update the stack with your changes
3. Wait for the update to complete
4. Display the API endpoint URL

**Note:** Changes to the Lambda function code or API Gateway configuration will trigger updates to those resources. DynamoDB table changes may require careful handling to avoid data loss.

### Cleanup

To remove the dev environment:

```bash
# Remove dev environment
./cleanup-dev.sh
```

### Manual Deployment Options

#### Option 1: Deploy via AWS Console

1. Open the AWS CloudFormation console
2. Click "Create stack" → "With new resources"
3. Choose "Upload a template file"
4. Upload `cloudformation-template.yaml`
5. Enter a stack name (e.g., `availability-api-stack`)
6. Select an environment name (dev, staging, or prod)
7. Click through to create the stack
8. Wait for the stack to complete (status: CREATE_COMPLETE)

#### Option 2: Deploy via AWS CLI

```bash
# Deploy the stack
aws cloudformation create-stack \
  --stack-name availability-api-stack \
  --template-body file://cloudformation-template.yaml \
  --parameters ParameterKey=EnvironmentName,ParameterValue=dev \
  --capabilities CAPABILITY_NAMED_IAM \
  --region us-east-1

# Wait for stack creation to complete
aws cloudformation wait stack-create-complete \
  --stack-name availability-api-stack \
  --region us-east-1

# Get the API endpoint URL
aws cloudformation describe-stacks \
  --stack-name availability-api-stack \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiEndpoint`].OutputValue' \
  --output text \
  --region us-east-1
```

### Option 3: Deploy with Custom Lambda Code

If you want to modify the Lambda function code before deployment:

1. Navigate to the lambda directory:

   ```bash
   cd lambda
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a deployment package:

   ```bash
   zip -r ../lambda-function.zip .
   ```

4. Upload to S3:

   ```bash
   aws s3 mb s3://your-lambda-deployment-bucket
   aws s3 cp ../lambda-function.zip s3://your-lambda-deployment-bucket/
   ```

5. Modify the CloudFormation template to use the S3 bucket:

   - Change the Lambda `Code` property from `ZipFile` to:

   ```yaml
   Code:
     S3Bucket: your-lambda-deployment-bucket
     S3Key: lambda-function.zip
   ```

6. Deploy using the modified template

## Testing the API

Once deployed, you can test the API endpoint. **Note:** The API requires AWS Cognito JWT authentication and cannot be accessed publicly.

### Step 1: Get a Cognito JWT Token

First, authenticate with Cognito to get a JWT token:

```bash
# Set your Cognito User Pool details
USER_POOL_ID=$(aws cognito-idp list-user-pools \
  --max-results 60 \
  --query "UserPools[?Name=='dev-cloder-users'].Id | [0]" \
  --output text)

CLIENT_ID=$(aws cognito-idp list-user-pool-clients \
  --user-pool-id $USER_POOL_ID \
  --query "UserPoolClients[0].ClientId" \
  --output text)

# Authenticate and get tokens
# Replace with your username and password
aws cognito-idp initiate-auth \
  --auth-flow USER_PASSWORD_AUTH \
  --client-id $CLIENT_ID \
  --auth-parameters USERNAME=your-email@example.com,PASSWORD=YourPassword123! \
  --query 'AuthenticationResult.IdToken' \
  --output text > token.txt

ID_TOKEN=$(cat token.txt)
```

### Step 2: Call the API with the JWT Token

```bash
# Get the API endpoint from CloudFormation outputs
API_ENDPOINT=$(aws cloudformation describe-stacks \
  --stack-name CloderGroupSearchRequest-dev \
  --query 'Stacks[0].Outputs[?OutputKey==`ApiEndpoint`].OutputValue' \
  --output text)

# Test with curl using the JWT token
curl -X POST $API_ENDPOINT \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ID_TOKEN" \
  -d '{
    "userID": "user123",
    "availabilities": ["Monday 9-5", "Tuesday 9-5"],
    "status": "active",
    "createdAt": "2025-10-17T12:00:00Z",
    "updatedAt": "2025-10-17T12:00:00Z",
    "matchedGroupID": "group456"
  }'
```

Expected response:

```json
{
  "message": "Item successfully added to DynamoDB",
  "item": {
    "userID": "user123",
    "availabilities": ["Monday 9-5", "Tuesday 9-5"],
    "status": "active",
    "createdAt": "2025-10-17T12:00:00Z",
    "updatedAt": "2025-10-17T12:00:00Z",
    "matchedGroupID": "group456"
  }
}
```

## Monitoring

### CloudWatch Logs

Lambda logs are automatically sent to CloudWatch Logs:

- Log group: `/aws/lambda/{EnvironmentName}-process-group-search-request`

### DynamoDB Metrics

Monitor your DynamoDB table in the AWS Console:

- Read/Write capacity units
- Item count
- Storage size

## Customization

### Changing the DynamoDB Schema

To modify the table schema, update the `GroupSearchRequestsTable` resource in the CloudFormation template. Key considerations:

- Partition key: `userID` (identifies the user)
- Sort key: `createdAt` (allows multiple search requests per user, sorted by time)

### Authentication

The API is secured with **AWS Cognito JWT authentication** (`AuthorizationType: COGNITO_USER_POOLS`). This means:

- Only requests with a valid Cognito JWT token in the `Authorization` header can access the API
- No public or unauthenticated access is allowed
- Ideal for end-user authentication with login/signup flows
- Tokens are automatically validated by API Gateway

**How it works:**

1. Users authenticate with Cognito using username/password (or other auth flows)
2. Cognito returns a JWT `IdToken`
3. Clients include the token in API requests: `Authorization: Bearer <IdToken>`
4. API Gateway validates the token against the Cognito User Pool
5. Valid requests are forwarded to the Lambda function

**Prerequisites:**

The deployment scripts automatically look up the Cognito User Pool ARN for `${EnvironmentName}-cloder-users`. Ensure this User Pool exists before deploying.

**Alternative Authentication Options:**

If you need different authentication, you can modify the CloudFormation template:

- **IAM Authentication**: Change `AuthorizationType` to `AWS_IAM` for service-to-service calls
- **API Keys**: Change to `AuthorizationType: NONE` and add `ApiKeyRequired: true` to the API Gateway method
- **Custom Lambda Authorizer**: Implement custom authentication logic with Lambda

### Adding Validation

The Lambda function includes basic validation for required fields. To add more validation:

1. Modify [lambda/index.js](lambda/index.js)
2. Add validation logic before the DynamoDB write
3. Return appropriate error responses

## Cost Considerations

This infrastructure uses AWS services with the following pricing:

- **API Gateway**: Per million requests
- **Lambda**: Per million requests + compute time
- **DynamoDB**: On-demand pricing (pay per request)
- **CloudWatch Logs**: Storage and data ingestion

For development, costs should be minimal. Consider setting up billing alerts.

## Support

For issues or questions:

1. Check CloudWatch logs for Lambda errors
2. Review API Gateway execution logs
3. Verify IAM permissions are correctly set

## License

This project is provided as-is for infrastructure deployment purposes.
