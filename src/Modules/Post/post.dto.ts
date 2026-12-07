// form-data: one value arrives as a string, many values as an array
export type PostBody = {
  content?: string;
  privacy?: string;
  allowComments?: string | boolean;
  tags?: string | string[];
  removeMedia?: string | string[];
};

export type ReportBody = {
  reason?: string;
  details?: string;
};
