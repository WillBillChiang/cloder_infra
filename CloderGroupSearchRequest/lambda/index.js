const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand } = require('@aws-sdk/lib-dynamodb');

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

exports.handler = async (event) => {
    console.log('Received group search request event:', JSON.stringify(event, null, 2));

    try {
        // Parse the request body
        const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;

        // Validate required fields
        const requiredFields = ['userID', 'availabilities', 'status', 'createdAt', 'updatedAt', 'matchedGroupID'];
        for (const field of requiredFields) {
            if (!body[field]) {
                return {
                    statusCode: 400,
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        message: `Missing required field: ${field}`
                    })
                };
            }
        }

        // Prepare DynamoDB item
        const item = {
            userID: body.userID,
            availabilities: body.availabilities,
            status: body.status,
            createdAt: body.createdAt,
            updatedAt: body.updatedAt,
            matchedGroupID: body.matchedGroupID
        };

        // Put item in DynamoDB
        const command = new PutCommand({
            TableName: process.env.TABLE_NAME,
            Item: item
        });

        await docClient.send(command);

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                message: 'Item successfully added to DynamoDB',
                item: item
            })
        };

    } catch (error) {
        console.error('Error:', error);
        return {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                message: 'Error processing request',
                error: error.message
            })
        };
    }
};
