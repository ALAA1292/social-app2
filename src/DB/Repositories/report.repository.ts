import type { IReport } from "../../Common/Types/interfaces.types.js";
import Report from "../models/report.model.js";
import BaseRepository from "./base.repository.js";

export default class ReportRepository extends BaseRepository<IReport> {
  constructor() {
    super(Report);
  }
}
