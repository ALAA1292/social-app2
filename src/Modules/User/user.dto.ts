import type { GenderEnum } from "../../Common/Types/enum.js";

export type UpdateProfileBody = {
    firstName?: string;
    lastName?: string;
    age?: number;
    gender?: GenderEnum;
    phone?: string;
    bio?: string;
};

export type ChangePasswordBody = {
    oldPassword: string;
    newPassword: string;
};
