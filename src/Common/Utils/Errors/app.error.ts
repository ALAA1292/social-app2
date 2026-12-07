class HttpAppError extends Error {

    statusCode: number;
    data: unknown;
    code: string;

    constructor(
        message: string,
        statusCode: number = 400,
        data: unknown = {},
        code: string = 'BAD_REQUEST'
    ) {
        super(message);

        this.message = message;
        this.statusCode = statusCode;
        this.data = data;
        this.code = code;
    }
}

export default HttpAppError;
