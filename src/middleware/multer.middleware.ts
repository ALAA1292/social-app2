import multer from "multer";
import crypto from "node:crypto";

import type { Request } from "express";
import { allowedExtension } from "../Common/constants.js";
import { BadRequestException } from "../Common/Utils/Errors/exceptions.error.js";

const storage = multer.diskStorage({
  filename: (req, file, cb) => {
    const suffix = crypto.randomBytes(5).toString("hex") + Date.now();
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `${suffix}-${safeName}`);
  },
});

const fileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const [fileType, fileExtension] = file.mimetype.split("/");
  const acceptableExtension: readonly string[] | undefined =
    allowedExtension[fileType as keyof typeof allowedExtension];

  if (fileExtension && acceptableExtension?.includes(fileExtension)) {
    cb(null, true);
  } else {
    cb(
      new BadRequestException(
        "Invalid file extension",
        { acceptableExtension },
        "MULTER_ERROR"
      )
    );
  }
};

export const multerUpload = multer({
  fileFilter,
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
});