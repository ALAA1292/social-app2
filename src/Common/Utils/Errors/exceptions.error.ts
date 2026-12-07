import HttpAppError from "./app.error.js";


export class UnauthorizedException extends HttpAppError {
    constructor(message: string, data?: unknown, code?: string) {
        super(message, 401, data, code);
    }
}

export class BadRequestException extends HttpAppError {
    constructor(message: string, data?: unknown, code?: string) {
        super(message, 400, data, code);
    }
}
export class ForbiddenException extends HttpAppError {
    constructor(message: string, data?: unknown, code?: string) {
        super(message, 403, data, code);
    }
}
export class ConflictException extends HttpAppError {
  constructor(message = "Conflict", data: object | null, code = "CONFLICT") {
    super(message, 409, data, code);
  }
}