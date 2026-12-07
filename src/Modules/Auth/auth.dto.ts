import type { GenderEnum } from "../../Common/Types/enum.js";

export type SignUpBody = { 
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    gender: GenderEnum;
    age?: number;
    phone?: string;
};
export type SignInBody = {
    email: string;
    password: string;
};