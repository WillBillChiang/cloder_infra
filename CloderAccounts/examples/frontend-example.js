/**
 * Frontend Example: Using the Cloder Accounts API
 *
 * This example demonstrates how to integrate with the Cloder Accounts API
 * from a JavaScript frontend application.
 *
 * Prerequisites:
 * - AWS Amplify library (or use fetch API directly)
 * - User Pool ID and Client ID from CloudFormation outputs
 * - API Gateway URL from CloudFormation outputs
 */

// Configuration - replace with your actual values
const CONFIG = {
  userPoolId: 'us-east-1_XXXXXXXXX',
  userPoolClientId: 'xxxxxxxxxxxxxxxxxxxxxxxxxx',
  apiUrl: 'https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com/dev'
};

/**
 * Authentication Service
 */
class AuthService {
  constructor(userPoolId, clientId) {
    this.userPoolId = userPoolId;
    this.clientId = clientId;
    this.cognitoEndpoint = `https://cognito-idp.${this.getRegion()}.amazonaws.com/`;
  }

  getRegion() {
    return this.userPoolId.split('_')[0];
  }

  /**
   * Sign up a new user
   */
  async signUp(email, password, name) {
    const params = {
      ClientId: this.clientId,
      Username: email,
      Password: password,
      UserAttributes: [
        { Name: 'email', Value: email },
        { Name: 'name', Value: name }
      ]
    };

    const response = await fetch(this.cognitoEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.SignUp'
      },
      body: JSON.stringify(params)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Sign up failed');
    }

    return await response.json();
  }

  /**
   * Confirm user email with verification code
   */
  async confirmSignUp(email, code) {
    const params = {
      ClientId: this.clientId,
      Username: email,
      ConfirmationCode: code
    };

    const response = await fetch(this.cognitoEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.ConfirmSignUp'
      },
      body: JSON.stringify(params)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Confirmation failed');
    }

    return await response.json();
  }

  /**
   * Sign in and get JWT tokens
   */
  async signIn(email, password) {
    const params = {
      AuthFlow: 'USER_PASSWORD_AUTH',
      ClientId: this.clientId,
      AuthParameters: {
        USERNAME: email,
        PASSWORD: password
      }
    };

    const response = await fetch(this.cognitoEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth'
      },
      body: JSON.stringify(params)
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || 'Sign in failed');
    }

    const result = await response.json();

    // Store tokens
    localStorage.setItem('idToken', result.AuthenticationResult.IdToken);
    localStorage.setItem('accessToken', result.AuthenticationResult.AccessToken);
    localStorage.setItem('refreshToken', result.AuthenticationResult.RefreshToken);

    return result.AuthenticationResult;
  }

  /**
   * Get current ID token
   */
  getIdToken() {
    return localStorage.getItem('idToken');
  }

  /**
   * Get user ID from JWT token
   */
  getUserId() {
    const token = this.getIdToken();
    if (!token) return null;

    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      return payload.sub;
    } catch (error) {
      console.error('Failed to parse token:', error);
      return null;
    }
  }

  /**
   * Sign out
   */
  signOut() {
    localStorage.removeItem('idToken');
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated() {
    return !!this.getIdToken();
  }
}

/**
 * User Data Service
 */
class UserDataService {
  constructor(apiUrl, authService) {
    this.apiUrl = apiUrl;
    this.authService = authService;
  }

  /**
   * Make authenticated API request
   */
  async makeRequest(method, path, body = null) {
    const token = this.authService.getIdToken();
    if (!token) {
      throw new Error('Not authenticated');
    }

    const options = {
      method,
      headers: {
        'Authorization': token,
        'Content-Type': 'application/json'
      }
    };

    if (body) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(`${this.apiUrl}${path}`, options);

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || `Request failed with status ${response.status}`);
    }

    return await response.json();
  }

  /**
   * Create user data
   */
  async createData(dataType, data) {
    const userId = this.authService.getUserId();
    return await this.makeRequest('POST', `/users/${userId}/data`, {
      dataType,
      data
    });
  }

  /**
   * Get user data by type
   */
  async getData(dataType) {
    const userId = this.authService.getUserId();
    return await this.makeRequest('GET', `/users/${userId}/data?dataType=${dataType}`);
  }

  /**
   * Get all user data
   */
  async getAllData() {
    const userId = this.authService.getUserId();
    return await this.makeRequest('GET', `/users/${userId}/data`);
  }

  /**
   * Update user data
   */
  async updateData(dataType, data) {
    const userId = this.authService.getUserId();
    return await this.makeRequest('PUT', `/users/${userId}/data`, {
      dataType,
      data
    });
  }

  /**
   * Delete user data
   */
  async deleteData(dataType) {
    const userId = this.authService.getUserId();
    return await this.makeRequest('DELETE', `/users/${userId}/data?dataType=${dataType}`);
  }
}

/**
 * Example Usage
 */
async function example() {
  // Initialize services
  const authService = new AuthService(CONFIG.userPoolId, CONFIG.userPoolClientId);
  const userDataService = new UserDataService(CONFIG.apiUrl, authService);

  try {
    // 1. Sign up
    console.log('Signing up...');
    await authService.signUp('user@example.com', 'Password123!', 'John Doe');
    console.log('Sign up successful! Check your email for verification code.');

    // 2. Confirm sign up (user enters code from email)
    // await authService.confirmSignUp('user@example.com', '123456');

    // 3. Sign in
    console.log('Signing in...');
    await authService.signIn('user@example.com', 'Password123!');
    console.log('Signed in successfully!');

    // 4. Create user profile
    console.log('Creating user profile...');
    const createResult = await userDataService.createData('profile', {
      firstName: 'John',
      lastName: 'Doe',
      preferences: {
        theme: 'dark',
        notifications: true
      }
    });
    console.log('Profile created:', createResult);

    // 5. Get user profile
    console.log('Getting user profile...');
    const profile = await userDataService.getData('profile');
    console.log('Profile:', profile);

    // 6. Update user profile
    console.log('Updating user profile...');
    const updateResult = await userDataService.updateData('profile', {
      firstName: 'John',
      lastName: 'Doe',
      preferences: {
        theme: 'light',
        notifications: false
      }
    });
    console.log('Profile updated:', updateResult);

    // 7. Get all user data
    console.log('Getting all user data...');
    const allData = await userDataService.getAllData();
    console.log('All data:', allData);

    // 8. Delete user data
    console.log('Deleting profile...');
    await userDataService.deleteData('profile');
    console.log('Profile deleted');

    // 9. Sign out
    authService.signOut();
    console.log('Signed out');

  } catch (error) {
    console.error('Error:', error.message);
  }
}

/**
 * React Component Example
 */
class UserProfileComponent {
  constructor() {
    this.authService = new AuthService(CONFIG.userPoolId, CONFIG.userPoolClientId);
    this.userDataService = new UserDataService(CONFIG.apiUrl, this.authService);
  }

  async loadProfile() {
    try {
      const profile = await this.userDataService.getData('profile');
      return profile;
    } catch (error) {
      if (error.message.includes('404')) {
        // Profile doesn't exist yet
        return null;
      }
      throw error;
    }
  }

  async saveProfile(profileData) {
    try {
      // Try to update first
      return await this.userDataService.updateData('profile', profileData);
    } catch (error) {
      if (error.message.includes('404')) {
        // Profile doesn't exist, create it
        return await this.userDataService.createData('profile', profileData);
      }
      throw error;
    }
  }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    AuthService,
    UserDataService,
    UserProfileComponent
  };
}
