import type { RedisArgument, SetOptions } from "redis";
import { redisClient } from "../Clients/redis.client.js";

const memory = new Map<string, { value: string; expiresAt?: number }>();
const keyOf = (key: RedisArgument) => String(key);
const readMemory = (key: string) => {
  const item = memory.get(key);
  if (item?.expiresAt && item.expiresAt <= Date.now()) {
    memory.delete(key);
    return undefined;
  }
  return item;
};

class RedisService {
  get = async (key: RedisArgument): Promise<string | null> => {
    if (redisClient.isReady) return redisClient.get(key);
    return readMemory(keyOf(key))?.value ?? null;
  };

  del = async (key: RedisArgument): Promise<number> => {
    if (redisClient.isReady) return redisClient.del(key);
    return Number(memory.delete(keyOf(key)));
  };

  set = async ({ key, value, options = {} }: { key: RedisArgument; value: string | number; options?: SetOptions }) => {
    if (redisClient.isReady) return redisClient.set(key, String(value), options);
    const seconds = "EX" in options ? options.EX : undefined;
    memory.set(keyOf(key), {
      value: String(value),
      ...(typeof seconds === "number" ? { expiresAt: Date.now() + seconds * 1000 } : {}),
    });
    return "OK";
  };

  TTL = async (key: RedisArgument): Promise<number> => {
    if (redisClient.isReady) return redisClient.ttl(key);
    const item = readMemory(keyOf(key));
    if (!item) return -2;
    return item.expiresAt ? Math.max(0, Math.ceil((item.expiresAt - Date.now()) / 1000)) : -1;
  };

  expire = async (key: RedisArgument, expiresIn: number) => {
    if (redisClient.isReady) return redisClient.expire(key, expiresIn);
    const item = readMemory(keyOf(key));
    if (!item) return false;
    item.expiresAt = Date.now() + expiresIn * 1000;
    return true;
  };

  calculateTTL = (expiration: number): number => Math.max(1, expiration - Math.floor(Date.now() / 1000));

  incr = async (key: RedisArgument): Promise<number> => {
    if (redisClient.isReady) return redisClient.incr(key);
    const name = keyOf(key);
    const item = readMemory(name);
    const next = Number(item?.value ?? 0) + 1;
    memory.set(name, { value: String(next), ...(item?.expiresAt ? { expiresAt: item.expiresAt } : {}) });
    return next;
  };
}

export default RedisService;
