import { NextResponse } from "next/server";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const JSZip = require("jszip");

import { buildPresentationDeck } from "@/lib/pptx-builder";
import type { PresentationPlan } from "@/lib/presentation-types";
import { VISUAL_STYLE_MAP } from "@/lib/presentation-utils";
import { enhanceRendererJson, looksLikeRendererJson, type RendererJson } from "@/lib/renderer-json-utils";

export const runtime = "nodejs";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildPptx, PALETAS } = require("../../lib/pptx-renderer");

function applyRuntimePaletteFixes() {
  if (PALETAS?.ACADEMIC_LIGHT) {
    PALETAS.ACADEMIC_LIGHT.bg_medio = "274C77";
    PALETAS.ACADEMIC_LIGHT.card_bg = "1E3A5F";
    PALETAS.ACADEMIC_LIGHT.texto_gris = "D8E4F0";
    PALETAS.ACADEMIC_LIGHT.borde = "5A7DA8";
  }

  if (PALETAS?.MINIMAL) {
    PALETAS.MINIMAL.bg_medio = "334155";
    PALETAS.MINIMAL.card_bg = "475569";
    PALETAS.MINIMAL.texto_gris = "E2E8F0";
    PALETAS.MINIMAL.borde = "64748B";
  }
}

function sanitizeParagraphProperties(value: string) {
  const paragraphPropertyRegex = /<a:pPr\b[^>]*(?:\/>|>[\s\S]*?<\/a:pPr>)/g;

  return value.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (paragraph, body: string) => {
    let keptLeadingProperty = false;
    const sanitizedBody = body.replace(
      paragraphPropertyRegex,
      (paragraphProperty: string, offset: number) => {
        const beforeProperty = body.slice(0, offset).trim();

        if (!keptLeadingProperty && beforeProperty === "") {
          keptLeadingProperty = true;
          return paragraphProperty;
        }

        return "";
      },
    );

    return `<a:p>${sanitizedBody}</a:p>`;
  });
}

function sanitizePresentationOrder(value: string) {
  const notesMasterMatch = value.match(
    /<p:notesMasterIdLst\b[\s\S]*?<\/p:notesMasterIdLst>/,
  );

  if (!notesMasterMatch) {
    return value;
  }

  const notesMasterBlock = notesMasterMatch[0];
  const withoutNotesMaster = value.replace(notesMasterBlock, "");

  if (/<p:sldMasterIdLst\b[\s\S]*?<\/p:sldMasterIdLst>/.test(withoutNotesMaster)) {
    return withoutNotesMaster.replace(
      /(<p:sldMasterIdLst\b[\s\S]*?<\/p:sldMasterIdLst>)/,
      `$1${notesMasterBlock}`,
    );
  }

  return withoutNotesMaster.replace(/(<p:sldIdLst\b)/, `${notesMasterBlock}$1`);
}

function sanitizeXmlPayload(value: string, entryName: string) {
  let sanitized = value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/prst="oval"/g, 'prst="ellipse"')
    .replace(
      /(<a:rPr\b[^>]*>\s*<a:solidFill><a:srgbClr val=")1E5FA8(")/g,
      "$1F59E0B$2",
    )
    .replace(/\s{2,}/g, " ")
    .trim();

  sanitized = sanitizeParagraphProperties(sanitized);

  if (entryName === "ppt/presentation.xml") {
    sanitized = sanitizePresentationOrder(sanitized);
  }

  return sanitized;
}

async function sanitizePptxBuffer(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);

  // Procesar todos los archivos XML excepto [Content_Types].xml que es crítico
  const xmlEntries = Object.keys(zip.files).filter(
    (entryName) =>
      /\.(xml|rels)$/i.test(entryName) &&
      !zip.files[entryName]?.dir &&
      entryName !== "[Content_Types].xml",
  );

  for (const entryName of xmlEntries) {
    const entry = zip.file(entryName);

    if (!entry) {
      continue;
    }

    try {
      const content = await entry.async("string");
    const sanitizedContent = sanitizeXmlPayload(content, entryName);

      if (sanitizedContent !== content) {
        zip.file(entryName, sanitizedContent);
      }
    } catch {
      // Ignorar errores de sanitización individual
    }
  }

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  }) as Promise<Buffer>;
}

function looksLikePlan(value: unknown): value is PresentationPlan {
  if (!value || typeof value !== "object") {
    return false;
  }

  const plan = value as Record<string, unknown>;
  return (
    typeof plan.presentationTitle === "string" &&
    typeof plan.presentationSubtitle === "string" &&
    typeof plan.objective === "string" &&
    typeof plan.visualStyle === "string" &&
    Array.isArray(plan.slides)
  );
}

function resolveVisualStyle(
  value: unknown,
  fallback: PresentationPlan["visualStyle"] = "DARK_TECH",
): PresentationPlan["visualStyle"] {
  if (typeof value === "string" && value in VISUAL_STYLE_MAP) {
    return value as PresentationPlan["visualStyle"];
  }

  return fallback;
}

function inferSlideType(
  slide: PresentationPlan["slides"][number],
  index: number,
  total: number,
) {
  if (index === 0) {
    return "portada";
  }

  if (index === total - 1) {
    return "cierre";
  }

  const haystack = `${slide.title} ${slide.subtitle} ${slide.keyMessage}`.toLowerCase();

  if (/receso|break|pausa/.test(haystack)) {
    return "receso";
  }
  if (/evalua|quiz|pregunta|examen|check/.test(haystack)) {
    return "evaluacion";
  }
  if (/taller|actividad|ejercicio|dinamica/.test(haystack)) {
    return "actividad";
  }
  if (/curioso|dato|sabias/.test(haystack)) {
    return "datos_curiosos";
  }
  if (/tarea|proxima|siguiente sesion/.test(haystack)) {
    return "tarea";
  }

  return "teoria";
}

function inferColorTheme(slide: PresentationPlan["slides"][number]) {
  const haystack = `${slide.title} ${slide.subtitle} ${slide.keyMessage}`.toLowerCase();

  if (/riesgo|error|alerta|problema/.test(haystack)) {
    return "rojo";
  }
  if (/paso|proceso|operacion|sistema/.test(haystack)) {
    return "naranja";
  }
  if (/dato|metrica|estadistica|analitica/.test(haystack)) {
    return "verde";
  }

  return "azul";
}

function toRendererSlide(
  slide: PresentationPlan["slides"][number],
  index: number,
  total: number,
) {
  const tipo = inferSlideType(slide, index, total);

  if (tipo === "portada") {
    return { tipo };
  }

  if (tipo === "cierre") {
    return {
      tipo,
      titulo: slide.title,
      subtitulo: slide.subtitle,
      pregunta_reflexion: slide.visualIdea,
      contenido: {
        bloques: [
          {
            tipo: "lista",
            items: slide.bullets,
          },
        ],
      },
    };
  }

  if (tipo === "receso") {
    return {
      tipo,
      titulo: slide.title,
      subtitulo: slide.subtitle || "Pausa breve antes de continuar",
    };
  }

  if (tipo === "datos_curiosos") {
    return {
      tipo,
      titulo: slide.title,
      subtitulo: slide.subtitle,
      contenido: {
        bloques: [
          {
            tipo: "lista",
            items: slide.bullets.map((bullet, bulletIndex) => {
              return `Dato ${bulletIndex + 1}: ${bullet}`;
            }),
          },
        ],
      },
    };
  }

  if (tipo === "actividad") {
    return {
      tipo,
      titulo: slide.title,
      subtitulo: slide.subtitle,
      tiempo_sugerido_min: 15,
      contenido: {
        bloques: [
          {
            tipo: "pasos",
            items: slide.bullets,
          },
          {
            titulo_bloque: "Apoyo visual",
            items: [slide.visualIdea, slide.keyMessage].filter(Boolean),
          },
        ],
      },
    };
  }

  if (tipo === "evaluacion") {
    return {
      tipo,
      titulo: slide.title,
      subtitulo: slide.subtitle,
      contenido: {
        bloques: [
          {
            tipo: "pasos",
            items: slide.bullets,
          },
          {
            tipo: "lista",
            items: slide.bullets.map((bullet) => `${bullet}: 25`),
          },
        ],
      },
    };
  }

  if (tipo === "tarea") {
    return {
      tipo,
      titulo: slide.title,
      subtitulo: slide.subtitle,
      pregunta_reflexion: slide.visualIdea,
      contenido: {
        bloques: [
          {
            tipo: "pasos",
            items: slide.bullets,
          },
        ],
      },
    };
  }

  return {
    tipo: "teoria",
    titulo: slide.title,
    subtitulo: slide.subtitle,
    color_tema: inferColorTheme(slide),
    analogia: slide.visualIdea,
    contenido: {
      bloques: [
        {
          tipo: "definicion",
          titulo_bloque: "Idea fuerza",
          items: [slide.keyMessage],
        },
        {
          tipo: "lista",
          titulo_bloque: "Puntos clave",
          items: slide.bullets,
          nota_docente: slide.speakerNotes,
        },
      ],
    },
  };
}

function transformPlanToRendererJson(plan: PresentationPlan): RendererJson {
  const evaluationSource =
    plan.slides.find((slide) =>
      /evalua|quiz|pregunta|examen|check/i.test(
        `${slide.title} ${slide.subtitle} ${slide.keyMessage}`,
      ),
    ) ?? plan.slides[plan.slides.length - 1];

  const taskSource =
    plan.slides.find((slide) =>
      /tarea|proxima|siguiente sesion/i.test(
        `${slide.title} ${slide.subtitle} ${slide.keyMessage}`,
      ),
    ) ?? plan.slides[plan.slides.length - 1];

  return {
    titulo_presentacion: plan.presentationTitle,
    subtitulo: plan.presentationSubtitle,
    autor: "Claude",
    duracion: `${plan.slides.length} slides`,
    evaluacion: {
      tipo: evaluationSource.title,
      instrucciones: evaluationSource.bullets.join(". "),
      rubrica: evaluationSource.bullets.slice(0, 4).map((bullet) => ({
        criterio: bullet,
        puntos: 25,
      })),
    },
    tarea: {
      actividades: taskSource.bullets.slice(0, 4),
    },
    slides: plan.slides.map((slide, index) =>
      toRendererSlide(slide, index, plan.slides.length),
    ),
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const estilo =
      typeof body?.estilo === "string" ? body.estilo : body?.plan?.visualStyle;
    const jsonData = body?.jsonData;
    const plan = body?.plan;
    const fileType =
      "application/vnd.openxmlformats-officedocument.presentationml.presentation";

    let rendererJson: RendererJson | null = null;

    if (looksLikePlan(plan)) {
      const effectivePlan: PresentationPlan = {
        ...plan,
        visualStyle: resolveVisualStyle(estilo, plan.visualStyle),
      };

      try {
        const { buffer, fileName } = await buildPresentationDeck(effectivePlan);
        const fileBody = Uint8Array.from(buffer);

        return new NextResponse(fileBody, {
          status: 200,
          headers: {
            "Content-Type": fileType,
            "Content-Length": String(buffer.byteLength),
            "Content-Disposition": `attachment; filename="${fileName}"`,
          },
        });
      } catch {
        rendererJson = transformPlanToRendererJson(effectivePlan);
      }
    }

    if (!rendererJson && looksLikeRendererJson(jsonData)) {
      rendererJson = enhanceRendererJson(jsonData, {
        topic: jsonData.titulo_presentacion,
        slideCount: jsonData.slides.length,
        purpose:
          typeof jsonData.duracion === "string" ? jsonData.duracion : "Jornada académica",
        audience: "intermediate",
      });
    }

    if (!rendererJson) {
      return NextResponse.json(
        { error: "No se recibio un JSON valido para construir la presentacion." },
        { status: 400 },
      );
    }

    applyRuntimePaletteFixes();

    const buffer = await buildPptx(
      rendererJson,
      resolveVisualStyle(estilo),
    );
    const sanitizedBuffer = await sanitizePptxBuffer(
      Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer as ArrayBufferLike),
    );
    const fileBuffer = sanitizedBuffer;
    const fileBody = Uint8Array.from(fileBuffer);
    const safeTitle =
      rendererJson.titulo_presentacion
        ?.toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "presentacion";
    const fileName = `${safeTitle}.pptx`;

    return new NextResponse(fileBody, {
      status: 200,
      headers: {
        "Content-Type": fileType,
        "Content-Length": String(fileBuffer.byteLength),
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No fue posible construir el archivo .pptx.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
