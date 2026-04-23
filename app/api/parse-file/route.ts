import { NextResponse } from "next/server";

import { parseUploadedFile } from "@/lib/file-parsers";

export const runtime = "nodejs";

function buildDocumentPrompt({
  textoDocumento,
  numSlides,
}: {
  textoDocumento: string;
  numSlides: number;
}) {
  return `Analiza el siguiente documento y genera ${numSlides} diapositivas que lo conviertan en una presentación académica de alta calidad.

DOCUMENTO:
---
${textoDocumento}
---

INSTRUCCIONES DE ANÁLISIS:
1. Identifica los conceptos principales del documento. No inventes información que no esté en él.
2. Reorganiza el contenido pedagógicamente: de lo general a lo específico.
3. Si el documento tiene errores o información dudosa, márcalos en "nota_docente".
4. Extrae definiciones, ejemplos, pasos y datos que puedan visualizarse en slides.
5. NUNCA amplíes con información externa no confirmada. Solo usa lo que está en el documento.
6. Si el documento es muy extenso y no cabe en ${numSlides} slides sin perder calidad, prioriza los conceptos más importantes y menciona en el slide de cierre qué temas quedaron fuera.
7. Debes entregar exactamente ${numSlides} slides útiles y con contenido real; no uses títulos genéricos, placeholders ni bullets vacíos.
8. Si necesitas repartir mejor el contenido, divide el tema en subtemas reales, comparaciones, ejemplos, casos y actividades pertinentes al documento.
9. Usa el documento como base de apoyo, pero enfócate solo en el tema o jornada que pida el usuario en el prompt principal. No resumas todo el módulo si el usuario pide una sola clase.

TEMA DETECTADO: (infiere del documento)
AUDIENCIA SUGERIDA: (infiere del tono y complejidad del documento)

Responde ÚNICAMENTE con el JSON estructurado descrito en tu sistema.`;
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const numSlidesValue = formData.get("numSlides");
    const parsedNumSlides =
      typeof numSlidesValue === "string" ? Number(numSlidesValue) : NaN;
    const numSlides =
      Number.isFinite(parsedNumSlides) && parsedNumSlides >= 1
        ? Math.min(50, Math.max(10, Math.round(parsedNumSlides)))
        : 10;

    if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
      return NextResponse.json(
        { error: "No se recibio ningun archivo valido." },
        { status: 400 },
      );
    }

    const parsedFile = await parseUploadedFile(file as File);
    const documentPrompt =
      parsedFile.status === "parsed" && parsedFile.extractedText.trim()
        ? buildDocumentPrompt({
            textoDocumento: parsedFile.extractedText,
            numSlides,
          })
        : undefined;

    const enrichedParsedFile = documentPrompt
      ? { ...parsedFile, documentPrompt }
      : parsedFile;
    return NextResponse.json({ parsedFile: enrichedParsedFile });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No fue posible procesar el archivo.";

    return NextResponse.json({ error: message }, { status: 400 });
  }
}
