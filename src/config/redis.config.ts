import type { RedisClientOptions } from "redis";
import envConfig from "./env.config.js";

export const redisConfig: RedisClientOptions = envConfig.redis.url
  ? { url: envConfig.redis.url }
  : {};
