const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand, QueryCommand, UpdateCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

exports.handler = async (event) => {
    console.log('Event:', JSON.stringify(event, null, 2));

    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token',
        'Access-Control-Allow-Methods': 'POST,OPTIONS'
    };

    try {
        // Extract user ID from Cognito authorizer
        const userId = event.requestContext?.authorizer?.claims?.sub;
        const username = event.requestContext?.authorizer?.claims?.['cognito:username'] || userId;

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

        // Parse request body
        const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
        const { content, messageType = 'text' } = body;

        if (!content) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ message: 'Missing message content' })
            };
        }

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

        // Create message
        const timestamp = Date.now();
        const messageId = uuidv4();

        const message = {
            messageId,
            groupID: groupId,
            senderId: userId,
            senderUsername: username,
            content,
            messageType,
            timestamp,
            createdAt: new Date(timestamp).toISOString()
        };

        // Save message to DynamoDB
        const putMessageCommand = new PutCommand({
            TableName: process.env.MESSAGES_TABLE,
            Item: message
        });

        await docClient.send(putMessageCommand);

        return {
            statusCode: 201,
            headers,
            body: JSON.stringify({
                message: 'Message sent successfully',
                data: message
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
