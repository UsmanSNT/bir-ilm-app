declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** Public origin, e.g. https://bir-ilm.example. Pins OAuth redirect URIs when set. */
    APP_URL?: string;
    /** Session signing key, at least 32 characters. */
    AUTH_SECRET?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    FACEBOOK_APP_ID?: string;
    FACEBOOK_APP_SECRET?: string;
    TELEGRAM_BOT_TOKEN?: string;
    /** Bot username without the leading @. */
    TELEGRAM_BOT_USERNAME?: string;
  }
}
