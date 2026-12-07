import crypto from "node:crypto";
import envConfig from "../../config/env.config.js";
import * as argon2 from "argon2";

if (!envConfig.encryption.key) {
    throw new Error("Missing required environment variable: ENCRYPTION_KEY");
}
const ENCRYPTION_KEY = Buffer.from(envConfig.encryption.key, 'hex');
const IV_LENGTH = envConfig.encryption.iv;

class SecuirityService {





    encrypt(text: string): string {
        const iv = crypto.randomBytes(IV_LENGTH);

        const cipher = crypto.createCipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);

        let encrypted = cipher.update(text, 'utf8', 'hex');

        encrypted += cipher.final('hex');

        return iv.toString('hex') + ':' + encrypted;
    }




    // Decrypt function
    decrypt(text: string): string {

        const [ivHex, encryptedText] = text.split(':');

        if (!ivHex || !encryptedText) {
            throw new Error("Invalid encrypted text format");
        }

        const iv = Buffer.from(ivHex, 'hex');

        const decipher = crypto.createDecipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);

        let decrypted = decipher.update(encryptedText, 'hex', 'utf8');

        decrypted += decipher.final('utf8');

        return decrypted;
    }

    hash = (plainText: string): Promise<string> => {
        return argon2.hash(plainText);
    };


    compareTwoHashes = (hash: string, plainText: string): Promise<boolean> => {
        return argon2.verify(hash, plainText);
    };

}

export default SecuirityService;