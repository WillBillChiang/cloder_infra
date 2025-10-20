const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, ScanCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');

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

        // Scan matched-groups table to find all groups where user is a member
        // Note: In production, consider using a GSI for better performance
        const scanCommand = new ScanCommand({
            TableName: process.env.MATCHED_GROUPS_TABLE,
            FilterExpression: 'contains(members, :userId)',
            ExpressionAttributeValues: {
                ':userId': userId
            }
        });

        const groupsResult = await docClient.send(scanCommand);

        if (!groupsResult.Items || groupsResult.Items.length === 0) {
            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                    groups: [],
                    count: 0,
                    message: 'No groups found for this user'
                })
            };
        }

        // For each group, get the latest message (optional, for preview)
        const groupsWithMessages = await Promise.all(
            groupsResult.Items.map(async (group) => {
                try {
                    // Get the most recent message for this group
                    const messagesQuery = new QueryCommand({
                        TableName: process.env.MESSAGES_TABLE,
                        KeyConditionExpression: 'groupID = :groupId',
                        ExpressionAttributeValues: {
                            ':groupId': group.groupID
                        },
                        Limit: 1,
                        ScanIndexForward: false // Get most recent first
                    });

                    const messagesResult = await docClient.send(messagesQuery);
                    const lastMessage = messagesResult.Items?.[0] || null;

                    return {
                        groupID: group.groupID,
                        createdAt: group.createdAt,
                        members: group.members,
                        status: group.status,
                        memberCount: group.memberCount,
                        lastMessage: lastMessage ? {
                            content: lastMessage.content,
                            senderId: lastMessage.senderId,
                            senderUsername: lastMessage.senderUsername,
                            timestamp: lastMessage.timestamp,
                            createdAt: lastMessage.createdAt
                        } : null
                    };
                } catch (error) {
                    console.error(`Error fetching messages for group ${group.groupID}:`, error);
                    // Return group without last message if there's an error
                    return {
                        groupID: group.groupID,
                        createdAt: group.createdAt,
                        members: group.members,
                        status: group.status,
                        memberCount: group.memberCount,
                        lastMessage: null
                    };
                }
            })
        );

        // Sort groups by last message timestamp (most recent first)
        groupsWithMessages.sort((a, b) => {
            const aTime = a.lastMessage?.timestamp || 0;
            const bTime = b.lastMessage?.timestamp || 0;
            return bTime - aTime;
        });

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                groups: groupsWithMessages,
                count: groupsWithMessages.length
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
