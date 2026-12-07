import { createClient } from "redis";
import { redisConfig } from "../../config/redis.config.js";

export const redisClient = createClient(redisConfig);
redisClient.on("error", (error: unknown) => console.error("Redis error:", error));

export const redisConnection = async (): Promise<void> => {
  if (redisClient.isOpen) return;
  if (!redisConfig.url) {
    console.log("Redis URL not configured. Using in-memory OTP/session storage in development.");
    return;
  }
  try {
    await redisClient.connect();
    console.log("Redis connected");
  } catch (error) {
    console.error("Redis unavailable. Continuing with in-memory storage:", error);
  }
};
