import nodemailer from "nodemailer";
import envConfig from "../../config/env.config.js";

const { email } = envConfig;

export const emailTransporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: email.user ?? "",
        pass: email.pass ?? ""
    }
});  // Create a transporter.
