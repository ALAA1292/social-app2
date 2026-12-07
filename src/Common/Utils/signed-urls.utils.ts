import fileService from "../Services/file.service.js";

// adds signed urls next to every S3 key inside a plain object / array:
//   media: [...] -> mediaUrls: [...]      attachments: [...] -> attachmentsUrls: [...]
//   profilePicture: "key" -> profilePictureUrl: "url"
export const withSignedUrls = async (input: unknown): Promise<unknown> => {
  if (Array.isArray(input)) return Promise.all(input.map(withSignedUrls));

  if (input && typeof input === "object" && Object.getPrototypeOf(input) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      out[key] = await withSignedUrls(value);

      if ((key === "media" || key === "attachments") && Array.isArray(value)) {
        const signed = await Promise.all(value.map((k) => fileService.getFileUrl(String(k))));
        out[`${key}Urls`] = signed.map((s) => s.url);
      }
      if (key === "profilePicture" && typeof value === "string" && value) {
        out.profilePictureUrl = (await fileService.getFileUrl(value)).url;
      }
    }
    return out;
  }
  return input;
};
