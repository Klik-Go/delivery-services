import { describe, expect, it } from "vitest";
import {
  UnconfiguredCallBridge,
  UnconfiguredDeliveryProofStorage,
  UnconfiguredKycStorage,
  UnconfiguredMenuParser,
  UnconfiguredPhotoStorage,
  UnconfiguredReportFiles,
  UnconfiguredSupportSheet,
} from "./unconfigured";

describe("unconfigured adapters", () => {
  it("say menu import and uploads are not set up yet instead of failing", async () => {
    const parsed = await new UnconfiguredMenuParser().parse();
    const upload = await new UnconfiguredPhotoStorage(undefined).createUpload();
    expect(!parsed.ok && parsed.error.code).toBe("UNAVAILABLE");
    expect(!upload.ok && upload.error.code).toBe("UNAVAILABLE");
    const proof = await new UnconfiguredDeliveryProofStorage().save();
    expect(!proof.ok && proof.error.code).toBe("UNAVAILABLE");
    const kyc = new UnconfiguredKycStorage();
    expect((await kyc.signedUrl()).ok).toBe(false);
    expect((await kyc.upload()).ok).toBe(false);
  });

  it("says private calls are not switched on yet instead of calling anyone", async () => {
    const call = await new UnconfiguredCallBridge().connect();
    expect(!call.ok && call.error.code).toBe("UNAVAILABLE");
  });

  it("keeps support messages inside KlikGo when no Google Sheet is set up", async () => {
    expect(await new UnconfiguredSupportSheet().append()).toEqual({ status: "off" });
  });

  it("still builds public photo URLs from the project URL", () => {
    expect(new UnconfiguredPhotoStorage("https://abc.supabase.co/").publicUrl("m/p.webp")).toBe(
      "https://abc.supabase.co/storage/v1/object/public/menu-photos/m/p.webp",
    );
  });

  it("records a report as failed when report storage is not set up, with nothing to read", async () => {
    const files = new UnconfiguredReportFiles();
    await expect(files.save()).rejects.toThrow("not set up");
    expect(await files.read()).toBeNull();
    await expect(files.remove()).resolves.toBeUndefined();
  });
});
