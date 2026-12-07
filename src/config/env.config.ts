import dotenv from "dotenv";

const NODE_ENV = process.env.NODE_ENV ?? "development";
dotenv.config({ path: [`.env.${NODE_ENV}`, ".env"] });

const envConfig = {
  nodeEnv: NODE_ENV,
  port: Number(process.env.PORT) || 3000,
  database: {
    uri: process.env.DB_URI ?? process.env.DB_URI_LOCAL ?? "mongodb://127.0.0.1:27017/social_app",
  },
  encryption: {
    key: process.env.ENCRYPTION_KEY,
    iv: Number(process.env.IV_LENGTH) || 16,
  },
  jwt: {
    user: {
      access_token_secret: process.env.USER_ACCESS_TOKEN_SECRET,
      access_token_expires_in: process.env.USER_ACCESS_TOKEN_EXPIRES_IN ?? "1d",
      refresh_token_secret: process.env.USER_REFRESH_ACCESS_TOKEN_SECRET,
      refresh_token_expires_in: process.env.USER_REFRESH_ACCESS_TOKEN_EXPIRES_IN ?? "7d",
    },
    admin: {
      access_token_secret: process.env.ADMIN_ACCESS_TOKEN_SECRET,
      access_token_expires_in: process.env.ADMIN_ACCESS_TOKEN_EXPIRES_IN ?? "1d",
      refresh_token_secret: process.env.ADMIN_REFRESH_ACCESS_TOKEN_SECRET,
      refresh_token_expires_in: process.env.ADMIN_REFRESH_ACCESS_TOKEN_EXPIRES_IN ?? "5d",
    },
  },
  GCP: { client_id: process.env.GOOGLE_CLIENT_ID ?? process.env.GCP },
  redis: { url: process.env.REDIS_CLOUD_URL },
  email: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  s3bucket: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? "",
    bucketName: process.env.AWS_BUCKET_NAME ?? "",
    bucketRegion: process.env.AWS_REGION ?? "",
  },
  google: { clientId: process.env.GOOGLE_CLIENT_ID ?? "" },
};

export default envConfig;
