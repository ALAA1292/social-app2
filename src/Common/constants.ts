export const genderEnum = {
    MALE: "male",
    FEMALE: "female"
} as const;

export const roleEnum = {
    ADMIN: "admin",
    USER: "user"
} as const;

export const tokenTypeEnum = {
    ACCESS_TOKEN: 'access_token',
    REFRESH_TOKEN: 'refresh_token'
} as const;

export const providersEnum = {
    SYSTEM: 'system',
    GOOGLE: 'google'
} as const;

export const emalilOtpVerification = 300;

export const allowedExtension = {
    image: ['png', 'jpeg'],
    video: ['mp4'],
    application: ['xlxs', 'pdf']
} as const;

// Types built from the objects above (use them for models / DTOs)
export type GenderType = typeof genderEnum[keyof typeof genderEnum];
export type RoleType = typeof roleEnum[keyof typeof roleEnum];
export type TokenType = typeof tokenTypeEnum[keyof typeof tokenTypeEnum];
export type ProviderType = typeof providersEnum[keyof typeof providersEnum];
