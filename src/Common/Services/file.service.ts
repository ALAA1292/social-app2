import fs from "node:fs/promises";
import { S3Client } from "../Clients/s3.client.js";
import { BadRequestException } from "../Utils/Errors/exceptions.error.js";

class FileService extends S3Client {
  // uploads to S3, deletes the temp file, returns the S3 key
  async uploadFile(file: Express.Multer.File | undefined, folder: string): Promise<string> {
    if (!file) {
      throw new BadRequestException("File is missing", null, "FILE_MISSING");
    }
    const key = `${folder}/${file.filename}`;
    try {
      await this.putObjectClient(key, file);
    } finally {
      await fs.unlink(file.path).catch(() => {});
    }
    return key;
  }

  getFileUrl(key: string) {
    return this.getSignedUrl(key);   // { url, key }
  }

  deleteFile(key: string) {
    return this.deleteObjectClient(key);
  }

  deleteFiles(keys: string[]) {
    return this.deleteObjectsClient(keys);
  }

  // several files: if one fails, the ones already uploaded are removed
  async uploadFiles(files: Express.Multer.File[], folder: string): Promise<string[]> {
    const keys: string[] = [];
    try {
      for (const file of files) keys.push(await this.uploadFile(file, folder));
      return keys;
    } catch (error) {
      if (keys.length) await this.deleteFiles(keys).catch(() => {});
      await this.removeTempFiles(files);
      throw error;
    }
  }

  // multer saves the files before the service runs: clean them when the request is rejected
  async removeTempFiles(files: Express.Multer.File[] = []) {
    await Promise.all(files.map((file) => fs.unlink(file.path).catch(() => {})));
  }
}

export default new FileService();