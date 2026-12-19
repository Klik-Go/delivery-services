import type { IReportFiles, Logger } from "@klikgo/core";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The private bucket for report files (Phase 14.2e migration). */
export const REPORTS_BUCKET = "reports";

/**
 * Report files in a private bucket, written and read only by the server (service role). People
 * get them through the BFF download route, which checks access and audits every download, so no
 * signed URL ever leaves the server.
 */
export class SupabaseReportFiles implements IReportFiles {
  constructor(
    private readonly client: SupabaseClient,
    private readonly logger: Logger,
  ) {}

  async save(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
    const { error } = await this.client.storage
      .from(REPORTS_BUCKET)
      .upload(path, bytes, { contentType, upsert: false });
    if (error) {
      this.logger.error("storage.report_upload_failed", { path, message: error.message });
      throw new Error("report upload failed");
    }
  }

  async read(path: string): Promise<Uint8Array | null> {
    const { data, error } = await this.client.storage.from(REPORTS_BUCKET).download(path);
    if (error) {
      this.logger.warn("storage.report_download_failed", { path, message: error.message });
      return null;
    }
    return new Uint8Array(await data.arrayBuffer());
  }

  async remove(paths: readonly string[]): Promise<void> {
    if (paths.length === 0) return;
    const { error } = await this.client.storage.from(REPORTS_BUCKET).remove([...paths]);
    if (error) {
      this.logger.error("storage.report_remove_failed", {
        count: paths.length,
        message: error.message,
      });
      throw new Error("report remove failed");
    }
  }
}
