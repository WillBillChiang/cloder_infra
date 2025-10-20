const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');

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

        // Get group details from matched-groups table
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

        // Check if the user is a member of this group
        if (!group.members || !group.members.includes(userId)) {
            return {
                statusCode: 403,
                headers,
                body: JSON.stringify({ message: 'You are not a member of this group' })
            };
        }

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                group: {
                    groupID: group.groupID,
                    createdAt: group.createdAt,
                    members: group.members,
                    status: group.status,
                    memberCount: group.memberCount
                }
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
