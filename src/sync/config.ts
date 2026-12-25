/**
 * Google OAuth client of the Wardrobe project. This is a public identifier, not a secret:
 * the project is in Personal mode, so Google refuses every account except its creator's.
 * Empty means sync is not set up and nothing about it is loaded.
 */
export const CLIENT_ID = '558818732572-oh1jegpj7f2t9kv0gkcl9duorj41llq6.apps.googleusercontent.com'

/** The app's own hidden folder in Drive. Gives no access to any other file. */
export const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
