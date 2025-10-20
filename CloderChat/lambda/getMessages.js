const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, QueryCommand } = require('@aws-sdk/lib-dynamodb');

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

exports.handler = async (event) => {
    console.log('Event:', JSON.stringify(event, null, 2));

    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
        'Access-Control-Allow-Methods': 'GET,OPTIONS'
    };

    try {
        // Extract user ID from Cognito authorizer
        const userId = event.requestContext?.authorizer?.claims?.sub;
        if (!userId) {
            return {
                statusCode: 401,
                headers,
                body: JSON.stringify({ message: 'Unauthorized: No user ID found' })
            };
        }

        // Get groupId from path parameters
        const groupId = event.pathParameters?.groupId;
        if (!groupId) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ message: 'Missing groupId parameter' })
            };
        }

        // Parse query parameters for pagination
        const limit = parseInt(event.queryStringParameters?.limit) || 50;
        const lastEvaluatedKey = event.queryStringParameters?.lastEvaluatedKey;

        // Verify the group exists and user is a member
        const getGroupCommand = new QueryCommand({
            TableName: process.env.MATCHED_GROUPS_TABLE,
            KeyConditionExpression: 'groupID = :groupId',
            ExpressionAttributeValues: {
                ':groupId': groupId
            }
        });

        const groupResult = await docClient.send(getGroupCommand);

        if (!groupResult.Items || groupResult.Items.length === 0) {
            return {
                statusCode: 404,
                headers,
                body: JSON.stringify({ message: 'Group not found' })
            };
        }

        const group = groupResult.Items[0];

        // Check if user is a member of the group
        if (!group.members || !group.members.includes(userId)) {
            return {
                statusCode: 403,
                headers,
                body: JSON.stringify({ message: 'You are not a member of this group' })
            };
        }

        // Query messages for this group
        const queryParams = {
            TableName: process.env.MESSAGES_TABLE,
            KeyConditionExpression: 'groupID = :groupId',
            ExpressionAttributeValues: {
                ':groupId': groupId
            },
            Limit: limit,
            ScanIndexForward: false // Sort in descending order (newest first)
        };

        // Add pagination token if provided
        if (lastEvaluatedKey) {
            try {
                queryParams.ExclusiveStartKey = JSON.parse(Buffer.from(lastEvaluatedKey, 'base64').toString());
            } catch (e) {
                return {
                    statusCode: 400,
                    headers,
                    body: JSON.stringify({ message: 'Invalid pagination token' })
                };
            }
        }

        const messagesResult = await docClient.send(new QueryCommand(queryParams));

        // Prepare pagination token for next page
        let nextToken = null;
        if (messagesResult.LastEvaluatedKey) {
            nextToken = Buffer.from(JSON.stringify(messagesResult.LastEvaluatedKey)).toString('base64');
        }

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                messages: messagesResult.Items || [],
                count: messagesResult.Items?.length || 0,
                nextToken,
                hasMore: !!messagesResult.LastEvaluatedKey
            })
        };

    } catch (error) {
        console.error('Error:', error);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({
                message: 'Internal server error',
                error: error.message
            })
        };
    }
};
