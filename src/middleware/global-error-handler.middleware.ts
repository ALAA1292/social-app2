import type { NextFunction, Request, Response } from "express";

interface IHttpError extends Error {
    statusCode?: number;
    data?: unknown;
    code?: string;
}

export const globalErrorHandling = (error: IHttpError, req: Request, res: Response, next: NextFunction) => {
    console.error(Object.keys(error), error);

    const status = error.statusCode || 500;

    return res
        .status(status)
        .json({
            error_message: error.message || "something went wrong",
            errorBody: error.data,
            code: error.code,
        });
};

export default globalErrorHandling;
