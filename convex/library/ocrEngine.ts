import { convexEnv } from "../env";
import { openRouterKey } from "./embed";
import { createDoclingOcrClient } from "./doclingOcr";
import { createOpenRouterOcrClient, type OcrClient } from "./ocr";

export function createOcrClient(): OcrClient {
  const { OCR_ENGINE } = convexEnv("OCR_ENGINE");
  if (OCR_ENGINE === "docling") {
    const { DOCLING_URL, DOCLING_TOKEN } = convexEnv("DOCLING_URL", "DOCLING_TOKEN");
    return createDoclingOcrClient(DOCLING_URL, DOCLING_TOKEN);
  }
  return createOpenRouterOcrClient(openRouterKey());
}
