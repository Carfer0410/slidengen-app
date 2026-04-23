import path from "node:path";

import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import * as XLSX from "xlsx";

import type { ParsedFileContext } from "@/lib/presentation-types";
import { limitContextText } from "@/lib/presentation-utils";

const PDF_TYPES = new Set(["application/pdf"]);
const WORD_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
]);
const EXCEL_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
]);
const HTML_TYPES = new Set(["text/html", "application/xhtml+xml"]);
const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

function cleanExtractedText(text: string) {
  return limitContextText(text.replace(/\u0000/g, "").trim());
}

function decodeHtmlEntities(input: string) {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCharCode(Number.parseInt(code, 10)),
    );
}

function parseHtml(buffer: Buffer, fileName: string, mimeType: string) {
  const rawHtml = buffer.toString("utf8");
  const extractedText = cleanExtractedText(
    decodeHtmlEntities(
      rawHtml
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
        .replace(/<\/(h\d|p|li|tr|section|article|div|table|thead|tbody|tfoot)>/gi, "\n")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, " ")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n"),
    ),
  );

  return {
    fileName,
    mimeType,
    status: "parsed",
    summary: `HTML procesado: ${fileName}. Se extrajo texto estructurado de la guia para apoyar la generacion.`,
    extractedText,
  } satisfies ParsedFileContext;
}

async function parsePdf(buffer: Buffer, fileName: string, mimeType: string) {
  const parser = new PDFParse({ data: buffer });

  try {
    const result = await parser.getText();
    const extractedText = cleanExtractedText(result.text ?? "");

    return {
      fileName,
      mimeType,
      status: "parsed",
      summary: `PDF procesado: ${fileName}. Se extrajo texto util para enriquecer el prompt.`,
      extractedText,
    } satisfies ParsedFileContext;
  } finally {
    await parser.destroy();
  }
}

function parseWorkbook(buffer: Buffer, fileName: string, mimeType: string) {
  const workbook = XLSX.read(buffer, { type: "buffer" });

  const extractedText = workbook.SheetNames.slice(0, 5)
    .map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      return `Hoja: ${sheetName}\n${csv}`.trim();
    })
    .filter(Boolean)
    .join("\n\n");

  return {
    fileName,
    mimeType,
    status: "parsed",
    summary: `Archivo tabular procesado: ${fileName}. Se resumieron hasta 5 hojas para el contexto.`,
    extractedText: cleanExtractedText(extractedText),
  } satisfies ParsedFileContext;
}

async function parseWord(buffer: Buffer, fileName: string, mimeType: string) {
  const result = await mammoth.extractRawText({ buffer });

  return {
    fileName,
    mimeType,
    status: "parsed",
    summary: `Documento Word procesado: ${fileName}. Se extrajo texto en bruto para apoyar la generacion.`,
    extractedText: cleanExtractedText(result.value ?? ""),
  } satisfies ParsedFileContext;
}

function buildImagePreviewContext(fileName: string, mimeType: string) {
  return {
    fileName,
    mimeType,
    status: "preview_only",
    summary: `Imagen recibida: ${fileName}. En esta version no se realiza OCR automatico, pero el archivo queda referenciado en el flujo.`,
    extractedText: "",
  } satisfies ParsedFileContext;
}

export async function parseUploadedFile(
  file: Pick<File, "name" | "type" | "arrayBuffer">,
) {
  const extension = path.extname(file.name).toLowerCase();
  const mimeType = file.type || "application/octet-stream";
  const buffer = Buffer.from(await file.arrayBuffer());

  if (PDF_TYPES.has(mimeType) || extension === ".pdf") {
    return parsePdf(buffer, file.name, mimeType);
  }

  if (
    EXCEL_TYPES.has(mimeType) ||
    [".xlsx", ".xls", ".csv"].includes(extension)
  ) {
    return parseWorkbook(buffer, file.name, mimeType);
  }

  if (HTML_TYPES.has(mimeType) || [".html", ".htm"].includes(extension)) {
    return parseHtml(buffer, file.name, mimeType);
  }

  if (
    WORD_TYPES.has(mimeType) ||
    extension === ".docx" ||
    extension === ".docm"
  ) {
    return parseWord(buffer, file.name, mimeType);
  }

  if (IMAGE_TYPES.has(mimeType) || /\.(png|jpe?g|webp|gif)$/i.test(extension)) {
    return buildImagePreviewContext(file.name, mimeType);
  }

  if (extension === ".doc") {
    throw new Error(
      "Los archivos .doc no estan soportados en esta version. Usa .docx por favor.",
    );
  }

  throw new Error("Formato no soportado. Usa PDF, HTML, Excel, Word o imagen.");
}
