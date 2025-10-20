const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, ScanCommand, PutCommand, UpdateCommand, BatchWriteCommand } = require('@aws-sdk/lib-dynamodb');
const { v4: uuidv4 } = require('uuid');

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);

const GROUP_SIZE = 3;
const MIN_REQUESTS_TO_MATCH = 3;

// School ranking tiers (can be extended or loaded from configuration)
const SCHOOL_RANKINGS = {
    // Tier 1: Top universities
    'MIT': 1,
    'Stanford University': 1,
    'Harvard University': 1,
    'California Institute of Technology': 1,
    'Princeton University': 1,
    'Yale University': 1,
    'University of Chicago': 1,
    'Columbia University': 1,
    'University of Pennsylvania': 1,
    'Cornell University': 1,

    // Tier 2: Excellent universities
    'Duke University': 2,
    'Northwestern University': 2,
    'Johns Hopkins University': 2,
    'Brown University': 2,
    'Dartmouth College': 2,
    'Rice University': 2,
    'UC Berkeley': 2,
    'UCLA': 2,
    'University of Michigan': 2,
    'Carnegie Mellon University': 2,

    // Add more as needed - schools not in this list will be considered Tier 3+
};

/**
 * Gets the ranking tier for a school
 * @param {string} school - School name
 * @returns {number} - Ranking tier (1 is highest)
 */
function getSchoolRanking(school) {
    if (!school) return 999; // Unknown school

    // Try exact match first
    if (SCHOOL_RANKINGS[school]) {
        return SCHOOL_RANKINGS[school];
    }

    // Try case-insensitive match
    const normalizedSchool = school.toLowerCase();
    for (const [knownSchool, tier] of Object.entries(SCHOOL_RANKINGS)) {
        if (knownSchool.toLowerCase() === normalizedSchool) {
            return tier;
        }
    }

    // Default tier for unknown schools
    return 3;
}

/**
 * Calculates similarity score between two users based on their attributes
 * @param {Object} user1 - First user's data
 * @param {Object} user2 - Second user's data
 * @returns {number} - Similarity score (higher is more similar)
 */
function calculateSimilarity(user1, user2) {
    let score = 0;

    // Compare hobbies (high weight - important for social compatibility)
    if (user1.hobbies && user2.hobbies) {
        const hobbies1 = Array.isArray(user1.hobbies) ? user1.hobbies : [user1.hobbies];
        const hobbies2 = Array.isArray(user2.hobbies) ? user2.hobbies : [user2.hobbies];
        const commonHobbies = hobbies1.filter(hobby =>
            hobbies2.some(h2 => h2.toLowerCase() === hobby.toLowerCase())
        );
        score += commonHobbies.length * 15;
    }

    // Compare interests (assuming array of strings)
    if (user1.interests && user2.interests) {
        const interests1 = Array.isArray(user1.interests) ? user1.interests : [user1.interests];
        const interests2 = Array.isArray(user2.interests) ? user2.interests : [user2.interests];
        const commonInterests = interests1.filter(interest =>
            interests2.some(i2 => i2.toLowerCase() === interest.toLowerCase())
        );
        score += commonInterests.length * 12;
    }

    // Education matching (simplified: only school and degree)
    if (user1.education && user2.education) {
        const school1 = user1.education.school;
        const school2 = user2.education.school;

        // Check if same school
        if (school1 && school2 && school1.toLowerCase() === school2.toLowerCase()) {
            score += 30; // High bonus for same school
        } else if (school1 && school2) {
            // Compare school ranking tiers
            const rank1 = getSchoolRanking(school1);
            const rank2 = getSchoolRanking(school2);
            const rankDiff = Math.abs(rank1 - rank2);

            // Same tier schools get bonus points
            if (rankDiff === 0) {
                score += 20; // Same tier
            } else if (rankDiff === 1) {
                score += 10; // Adjacent tiers
            } else if (rankDiff === 2) {
                score += 5; // Two tiers apart
            }
            // More than 2 tiers apart: no bonus
        }

        // Compare degree level (e.g., Bachelor's, Master's, PhD)
        if (user1.education.degree && user2.education.degree &&
            user1.education.degree.toLowerCase() === user2.education.degree.toLowerCase()) {
            score += 15;
        }
    }

    // Employment matching (simplified: only company and title)
    if (user1.employment && user2.employment) {
        // Compare company
        if (user1.employment.company && user2.employment.company &&
            user1.employment.company.toLowerCase() === user2.employment.company.toLowerCase()) {
            score += 25;
        }

        // Compare job title/role similarity
        if (user1.employment.title && user2.employment.title &&
            user1.employment.title.toLowerCase() === user2.employment.title.toLowerCase()) {
            score += 20;
        }
    }

    // Age matching (using birthday to calculate age, or direct age field)
    let age1 = user1.age;
    let age2 = user2.age;

    // Calculate age from birthday if not directly provided
    if (!age1 && user1.birthday) {
        try {
            const birthDate = new Date(user1.birthday);
            const today = new Date();
            age1 = today.getFullYear() - birthDate.getFullYear();
            const monthDiff = today.getMonth() - birthDate.getMonth();
            if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
                age1--;
            }
        } catch (e) {
            console.log('Invalid birthday format for user1:', e.message);
        }
    }

    if (!age2 && user2.birthday) {
        try {
            const birthDate = new Date(user2.birthday);
            const today = new Date();
            age2 = today.getFullYear() - birthDate.getFullYear();
            const monthDiff = today.getMonth() - birthDate.getMonth();
            if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
                age2--;
            }
        } catch (e) {
            console.log('Invalid birthday format for user2:', e.message);
        }
    }

    // Compare age (closer ages get higher scores)
    if (age1 && age2) {
        const ageDiff = Math.abs(age1 - age2);
        if (ageDiff === 0) {
            score += 15; // Same age
        } else if (ageDiff === 1) {
            score += 12; // 1 year difference
        } else if (ageDiff === 2) {
            score += 8; // 2 years difference
        } else if (ageDiff === 3) {
            score += 5; // 3 years difference
        } else if (ageDiff <= 5) {
            score += 3; // 4-5 years difference
        }
        // More than 5 years: no bonus
    }

    // Compare location/timezone (if same, add points)
    if (user1.location && user2.location && user1.location.toLowerCase() === user2.location.toLowerCase()) {
        score += 15;
    }

    return score;
}

/**
 * Checks availability overlap between users
 * @param {Array} availabilities1 - First user's availabilities
 * @param {Array} availabilities2 - Second user's availabilities
 * @returns {boolean} - True if there's overlap
 */
function hasAvailabilityOverlap(availabilities1, availabilities2) {
    if (!availabilities1 || !availabilities2) return false;

    return availabilities1.some(slot1 =>
        availabilities2.some(slot2 =>
            slot1.day === slot2.day &&
            slot1.time === slot2.time
        )
    );
}

/**
 * Finds the best matching group using greedy algorithm
 * @param {Array} requests - Array of pending group search requests
 * @param {Object} userDataMap - Map of userID to user data
 * @returns {Array|null} - Array of matched user IDs or null if no match
 */
function findBestMatch(requests, userDataMap) {
    if (requests.length < MIN_REQUESTS_TO_MATCH) {
        return null;
    }

    let bestGroup = null;
    let bestScore = -1;

    // Try all combinations of GROUP_SIZE users
    for (let i = 0; i < requests.length - 2; i++) {
        for (let j = i + 1; j < requests.length - 1; j++) {
            for (let k = j + 1; k < requests.length; k++) {
                const user1 = requests[i];
                const user2 = requests[j];
                const user3 = requests[k];

                // Check availability overlap
                if (!hasAvailabilityOverlap(user1.availabilities, user2.availabilities) ||
                    !hasAvailabilityOverlap(user1.availabilities, user3.availabilities) ||
                    !hasAvailabilityOverlap(user2.availabilities, user3.availabilities)) {
                    continue;
                }

                const userData1 = userDataMap[user1.userID];
                const userData2 = userDataMap[user2.userID];
                const userData3 = userDataMap[user3.userID];

                if (!userData1 || !userData2 || !userData3) {
                    continue;
                }

                // Calculate total similarity
                const score = calculateSimilarity(userData1, userData2) +
                             calculateSimilarity(userData1, userData3) +
                             calculateSimilarity(userData2, userData3);

                if (score > bestScore) {
                    bestScore = score;
                    bestGroup = [user1.userID, user2.userID, user3.userID];
                }
            }
        }
    }

    return bestGroup;
}

/**
 * Main Lambda handler
 */
exports.handler = async (event) => {
    console.log('Group matching triggered:', JSON.stringify(event, null, 2));

    try {
        // Scan for all pending group search requests
        const scanParams = {
            TableName: process.env.GROUP_REQUESTS_TABLE,
            FilterExpression: '#status = :pending',
            ExpressionAttributeNames: {
                '#status': 'status'
            },
            ExpressionAttributeValues: {
                ':pending': 'pending'
            }
        };

        const scanResult = await docClient.send(new ScanCommand(scanParams));
        const pendingRequests = scanResult.Items || [];

        console.log(`Found ${pendingRequests.length} pending requests`);

        if (pendingRequests.length < MIN_REQUESTS_TO_MATCH) {
            console.log('Not enough pending requests to create a group');
            return {
                statusCode: 200,
                body: JSON.stringify({
                    message: 'Not enough pending requests',
                    count: pendingRequests.length
                })
            };
        }

        // Fetch user data for all pending requests
        const userDataMap = {};
        for (const request of pendingRequests) {
            try {
                const userData = await docClient.send(new ScanCommand({
                    TableName: process.env.USER_DATA_TABLE,
                    FilterExpression: 'userID = :userId',
                    ExpressionAttributeValues: {
                        ':userId': request.userID
                    }
                }));

                if (userData.Items && userData.Items.length > 0) {
                    userDataMap[request.userID] = userData.Items[0];
                }
            } catch (err) {
                console.error(`Error fetching user data for ${request.userID}:`, err);
            }
        }

        // Find best matching group
        const matchedUserIDs = findBestMatch(pendingRequests, userDataMap);

        if (!matchedUserIDs) {
            console.log('No suitable match found');
            return {
                statusCode: 200,
                body: JSON.stringify({
                    message: 'No suitable match found'
                })
            };
        }

        // Create group
        const groupID = uuidv4();
        const now = new Date().toISOString();

        const groupData = {
            groupID: groupID,
            createdAt: now,
            members: matchedUserIDs,
            status: 'active',
            memberCount: matchedUserIDs.length
        };

        // Save group to MatchedGroups table
        await docClient.send(new PutCommand({
            TableName: process.env.MATCHED_GROUPS_TABLE,
            Item: groupData
        }));

        console.log(`Created group ${groupID} with members:`, matchedUserIDs);

        // Update all matched requests to set their matchedGroupID and status
        const updatePromises = matchedUserIDs.map(async (userID) => {
            const request = pendingRequests.find(r => r.userID === userID);
            if (request) {
                return docClient.send(new UpdateCommand({
                    TableName: process.env.GROUP_REQUESTS_TABLE,
                    Key: {
                        userID: userID,
                        createdAt: request.createdAt
                    },
                    UpdateExpression: 'SET #status = :matched, matchedGroupID = :groupID, updatedAt = :now',
                    ExpressionAttributeNames: {
                        '#status': 'status'
                    },
                    ExpressionAttributeValues: {
                        ':matched': 'matched',
                        ':groupID': groupID,
                        ':now': now
                    }
                }));
            }
        });

        await Promise.all(updatePromises);

        console.log('Successfully updated all matched requests');

        return {
            statusCode: 200,
            body: JSON.stringify({
                message: 'Group successfully created',
                groupID: groupID,
                members: matchedUserIDs
            })
        };

    } catch (error) {
        console.error('Error in group matching:', error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                message: 'Error processing group matching',
                error: error.message
            })
        };
    }
};
