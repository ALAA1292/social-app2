export enum GenderEnum {
  MALE = "male",
  FEMALE = "female",
}

export enum ProvidersEnum {
  SYSTEM = "system",
  GOOGLE = "google",
}

export enum RoleEnum {
  USER = "user",
  ADMIN = "admin",
}

export enum TokenTypeEnum {
  ACCESS_TOKEN = "access_token",
  REFRESH_TOKEN = "refresh_token",
}

// seconds
export const emailOTPExpiration = 300;

export const allowedExtension = {
  image: ["png", "jpeg"],
  video: ["mp4"],
  application: ["xlsx", "pdf"],
} as const;

export enum FollowStatusEnum {
  PENDING = "pending",
  ACCEPTED = "accepted",
}

export enum PrivacyEnum {
  PUBLIC = "public",
  PRIVATE = "private",
  ONLY_ME = "only me",
}

export enum OnModelEnum {
  POST = "Post",
  COMMENT = "Comment",
}

export enum ReportReasonEnum {
  SPAM = "spam",
  HARASSMENT = "harassment",
  HATE_SPEECH = "hate_speech",
  VIOLENCE = "violence",
  NUDITY = "nudity",
  FALSE_INFORMATION = "false_information",
  OTHER = "other",
}
