import { EventEmitter } from 'node:events';
import type Mail from 'nodemailer/lib/mailer/index.js';
import envConfig from '../../config/env.config.js';
import { BadRequestException } from '../Utils/Errors/exceptions.error.js';
import { emailTransporter } from '../Clients/email.client.js';

export interface SendEmailOptions {
    to: string | string[];
    subject?: string | undefined;
    message?: string | undefined;
    attachments?: Mail.Attachment[] | undefined;
}

const { email } = envConfig;

export const sendEmail = async ({ to, subject = 'No reply', message, attachments = [] }: SendEmailOptions): Promise<boolean> => {
    if (!message && !attachments?.length) {
        throw new BadRequestException("Message or attachments are requaired", null, 'SEND_MAIL_ERROR');
    }

    try {
        const info = await emailTransporter.sendMail({
            from: `"NO-reply" <${email.user}>`,
            to,
            subject,
            html: message,
            attachments
        });

        console.log("Message sent: %s", info.messageId);
        return true;
    } catch (err) {
        console.error("Error while sending mail:", err);
        throw new BadRequestException("Error while sending mail:", err, 'SEND_MAIL_ERROR');
    }
};


export const eventEmitter = new EventEmitter();
eventEmitter.on('sendMailEvent', ({ to, subject = 'No reply', message, attachments = [] }: SendEmailOptions) => {
    sendEmail({
        to,
        subject,
        message,
        attachments
    }).catch((err: unknown) => console.error("sendMailEvent failed:", err));
    console.log('data received successfully');
});
