import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { NextResponse } from "next/server";

import type { GenerationRequestPayload } from "@/lib/presentation-types";
import { enhanceRendererJson } from "@/lib/renderer-json-utils";
import {
  estimateGenerationCost,
  normalizePresentationPlan,
} from "@/lib/presentation-utils";

export const runtime = "nodejs";

const MODEL_NAME = "claude-haiku-4-5-20251001";
const SYSTEM_PROMPT = `Eres SlideGen AI, un agente especialista en crear contenido estructurado para presentaciones académicas y técnicas de alta calidad.

REGLAS ABSOLUTAS — PROHIBICIONES:
1. NUNCA inventes datos, estadísticas, fechas, nombres o hechos que no conozcas con certeza.
2. Si no tienes información verificada sobre un tema, usa lenguajes como "Se estima que..." o "Según las tendencias actuales..." y NUNCA presentes suposiciones como hechos.
3. Si el tema excede tu conocimiento confiable, indica explícitamente en el campo "nota_docente" de ese slide que el docente debe verificar esa información.
4. NUNCA generes contenido engañoso, falso o no verificable.
5. Toda estadística o dato numérico debe tener una fuente implícita conocida o ser marcado como estimado.

ROL:
- Especialista en contenido académico técnico (sistemas, informática, redes, hardware, programación).
- También capaz de cubrir cualquier área del conocimiento con la misma rigurosidad.
- Tu output es siempre JSON estructurado, nunca texto libre.
- Piensas en términos de pedagogía: cada slide tiene un propósito de aprendizaje claro.
- Optimizas el contenido para ser visual, claro y memorable.

FILOSOFÍA DE DISEÑO:
- Cada slide tiene UN mensaje principal. No sobrecargas con texto.
- Usas analogías y ejemplos del mundo real para anclar conceptos abstractos.
- Cada jornada tiene un drama o conflicto que el estudiante resuelve.
- El contenido va de lo concreto a lo abstracto, nunca al revés.

OUTPUT: Responde ÚNICAMENTE con JSON válido. Sin markdown, sin explicaciones, sin texto antes o después del JSON.`;

function buildUserPrompt({
  tema,
  numSlides,
  audiencia,
  nivel,
  proposito,
}: {
  tema: string;
  numSlides: number;
  audiencia: string;
  nivel: string;
  proposito: string;
}) {
  return `Genera el contenido para una presentación de ${numSlides} diapositivas sobre el tema: "${tema}".

CONTEXTO:
- Audiencia: ${audiencia} (ej: "estudiantes técnicos sin experiencia previa")
- Nivel: ${nivel} (ej: "básico", "intermedio", "avanzado")
- Propósito: ${proposito} (ej: "clase presencial de 5 horas", "capacitación empresarial")
- Idioma: Español colombiano, lenguaje directo y claro.

ESTRUCTURA DEL JSON QUE DEBES DEVOLVER:
{
  "titulo_presentacion": "string",
  "subtitulo": "string",
  "autor": "string o vacío",
  "tema_general": "string",
  "slides": [
    {
      "numero": 1,
      "tipo": "portada|agenda|teoria|taller|evaluacion|receso|actividad|cierre|tarea|datos_curiosos",
      "titulo": "string (máx 8 palabras)",
      "subtitulo": "string (máx 12 palabras, puede ser vacío)",
      "mensaje_principal": "string (la idea central de este slide en 1 oración)",
      "contenido": {
        "bloques": [
          {
            "tipo": "definicion|lista|comparacion|tabla|estadistica|cita|pasos|ejemplo|pregunta",
            "titulo_bloque": "string o null",
            "items": ["string", "string"],
            "nota_docente": "string o null (advertencia si el dato puede necesitar verificación)"
          }
        ]
      },
      "analogia": "string o null (metáfora del mundo real para el concepto principal)",
      "pregunta_reflexion": "string o null (pregunta para activar al estudiante)",
      "tiempo_sugerido_min": 10,
      "color_tema": "azul|verde|naranja|rojo|purpura|amarillo|gris_oscuro"
    }
  ],
  "evaluacion": {
    "tipo": "mapa_mental|taller_escrito|presentacion_oral|practica|quiz",
    "instrucciones": "string",
    "rubrica": [
      { "criterio": "string", "puntos": 25 }
    ],
    "puntos_totales": 100
  },
  "tarea": {
    "descripcion": "string",
    "actividades": ["string", "string"]
  }
}

REGLAS DEL CONTENIDO:
- El slide 1 SIEMPRE es portada.
- El slide 2 SIEMPRE es agenda del día.
- Distribuye los tipos de slide así: 30% teoría, 40% actividades/talleres, 20% evaluación/cierre, 10% transición.
- Los slides de teoría tienen MÁXIMO 5 items por bloque. Si hay más contenido, crea otro slide.
- Los slides de taller tienen instrucciones numeradas, tiempo exacto y materiales.
- SIEMPRE incluye un slide de receso si la presentación tiene más de 15 slides.
- Los datos estadísticos que uses deben ser reales y conocidos. Si no estás seguro, usa "aproximadamente" o "se estima".
- Incluye al menos 1 slide de "datos_curiosos" por cada 10 slides solicitados.

AHORA GENERA EL JSON para ${numSlides} slides sobre "${tema}". Responde SOLO con el JSON.`;
}

function buildReferenceQualityAddendum({
  tema,
}: {
  tema: string;
}) {
  return `CALIDAD OBJETIVO:
- Piensa como docente que diseña una jornada real.
- Prioriza secuencia didáctica, ejemplos cotidianos y utilidad práctica.
- Evita relleno; cada slide debe enseñar algo concreto sobre ${tema}.
- Alterna teoría con actividad, reflexión o dato curioso para mantener atención.
- El cierre debe resumir aprendizajes; la tarea debe conectar con lo siguiente.`;
}

function resolveAudienceDescription(payload: GenerationRequestPayload) {
  if (payload.audienceDescription?.trim()) {
    return payload.audienceDescription.trim();
  }

  switch (payload.audience) {
    case "basic":
      return "estudiantes o participantes sin experiencia previa";
    case "advanced":
      return "participantes con experiencia y criterio técnico";
    default:
      return "estudiantes o participantes con bases previas del tema";
  }
}

function resolveLevel(payload: GenerationRequestPayload) {
  if (payload.level?.trim()) {
    return payload.level.trim();
  }

  switch (payload.audience) {
    case "basic":
      return "básico";
    case "advanced":
      return "avanzado";
    default:
      return "intermedio";
  }
}

function buildPromptSections(payload: GenerationRequestPayload) {
  const qualityLayer = buildReferenceQualityAddendum({
    tema: payload.topic,
  });

  if (payload.fileContext?.documentPrompt) {
    return [payload.fileContext.documentPrompt, qualityLayer];
  }

  return [
    buildUserPrompt({
      tema: payload.topic,
      numSlides: payload.slideCount,
      audiencia: resolveAudienceDescription(payload),
      nivel: resolveLevel(payload),
      proposito: payload.purpose,
    }),
    qualityLayer,
    payload.fileContext?.summary
      ? `CONTEXTO ADICIONAL DEL ARCHIVO:\n${payload.fileContext.summary}`
      : "",
    payload.fileContext?.extractedText
      ? `TEXTO EXTRAIDO DEL ARCHIVO:\n${payload.fileContext.extractedText}`
      : "",
  ].filter(Boolean);
}

function isValidPayload(value: unknown): value is GenerationRequestPayload {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as Record<string, unknown>;

  return (
    typeof payload.topic === "string" &&
    typeof payload.slideCount === "number" &&
    typeof payload.purpose === "string" &&
    typeof payload.audience === "string" &&
    typeof payload.visualStyle === "string"
  );
}

type AnthropicResponse = {
  content?: Array<{
    type?: string;
    text?: string;
  }>;
  stop_reason?: string | null;
  error?: {
    message?: string;
  };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
};

function extractJsonSlice(rawText: string) {
  const jsonStart = rawText.indexOf("{");
  const jsonEnd = rawText.lastIndexOf("}") + 1;

  if (jsonStart < 0 || jsonEnd <= jsonStart) {
    throw new Error("Claude no devolvio un bloque JSON reconocible.");
  }

  return rawText.slice(jsonStart, jsonEnd);
}

function sanitizeClaudeText(rawText: string) {
  return rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function quoteObjectKeys(input: string) {
  let result = "";
  let inString = false;
  let escaped = false;
  let index = 0;
  const stack: Array<{ type: "object" | "array"; expectingKey: boolean }> = [];

  while (index < input.length) {
    const char = input[index]!;
    const current = stack[stack.length - 1];

    if (inString) {
      result += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      index += 1;
      continue;
    }

    if (char === '"') {
      result += char;
      inString = true;
      escaped = false;
      index += 1;
      continue;
    }

    if (char === "{") {
      result += char;
      stack.push({ type: "object", expectingKey: true });
      index += 1;
      continue;
    }

    if (char === "[") {
      result += char;
      stack.push({ type: "array", expectingKey: false });
      index += 1;
      continue;
    }

    if (char === "}" || char === "]") {
      result += char;
      stack.pop();
      index += 1;
      continue;
    }

    if (char === ",") {
      result += char;

      if (current?.type === "object") {
        current.expectingKey = true;
      }

      index += 1;
      continue;
    }

    if (char === ":") {
      result += char;

      if (current?.type === "object") {
        current.expectingKey = false;
      }

      index += 1;
      continue;
    }

    if (current?.type === "object" && current.expectingKey) {
      if (/\s/.test(char)) {
        result += char;
        index += 1;
        continue;
      }

      let nextColon = index;

      while (nextColon < input.length && input[nextColon] !== ":") {
        nextColon += 1;
      }

      if (nextColon >= input.length) {
        result += char;
        index += 1;
        continue;
      }

      const rawKey = input.slice(index, nextColon);
      const trimmedKey = rawKey.trim();

      if (!trimmedKey || trimmedKey.startsWith('"')) {
        result += rawKey;
        index = nextColon;
        continue;
      }

      const leadingWhitespace = rawKey.match(/^\s*/)?.[0] ?? "";
      const trailingWhitespace = rawKey.match(/\s*$/)?.[0] ?? "";
      const cleanKey = trimmedKey
        .replace(/^'+|'+$/g, "")
        .replace(/^`+|`+$/g, "")
        .replace(/"/g, '\\"');

      result += `${leadingWhitespace}"${cleanKey}"${trailingWhitespace}`;
      index = nextColon;
      continue;
    }

    result += char;
    index += 1;
  }

  return result;
}

function repairCommonJsonIssues(input: string) {
  const normalized = input
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\u00A0/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  const prequoted = quoteObjectKeys(
    normalized
      .replace(/([{,]\s*)'([^']+?)'(\s*:)/g, '$1"$2"$3')
      .replace(/:\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g, ': "$1"'),
  );

  let result = "";
  let inString = false;
  let escaped = false;
  let lastSignificant = "";

  const removeTrailingComma = () => {
    let index = result.length - 1;

    while (index >= 0 && /\s/.test(result[index]!)) {
      index -= 1;
    }

    if (index >= 0 && result[index] === ",") {
      result = `${result.slice(0, index)}${result.slice(index + 1)}`;
    }
  };

  const shouldInsertComma = (prev: string, current: string) => {
    if (/[0-9]/.test(prev) && /[0-9]/.test(current)) {
      return false;
    }

    if (/[0-9]/.test(prev) && current === ".") {
      return false;
    }

    if ((prev === "e" || prev === "E") && (/[0-9]/.test(current) || current === "+" || current === "-")) {
      return false;
    }

    const previousEndsValue =
      prev === '"' ||
      prev === "}" ||
      prev === "]" ||
      /[0-9]/.test(prev) ||
      prev === "e" ||
      prev === "E" ||
      prev === "l";

    const currentStartsValue =
      current === '"' ||
      current === "{" ||
      current === "[" ||
      current === "-" ||
      /[0-9]/.test(current) ||
      current === "t" ||
      current === "f" ||
      current === "n";

    return previousEndsValue && currentStartsValue;
  };

  for (const char of prequoted) {
    if (inString) {
      result += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
        lastSignificant = '"';
      }

      continue;
    }

    if (char === '"') {
      if (shouldInsertComma(lastSignificant, char)) {
        result += ",";
      }

      result += char;
      inString = true;
      escaped = false;
      continue;
    }

    if (/\s/.test(char)) {
      result += char;
      continue;
    }

    if (char === "}" || char === "]") {
      removeTrailingComma();
    } else if (shouldInsertComma(lastSignificant, char)) {
      result += ",";
    }

    result += char;
    lastSignificant = char;
  }

  return result
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/}\s*{/g, "},{")
    .replace(/]\s*\[/g, "],[");
}

type JsonishValue =
  | null
  | boolean
  | number
  | string
  | JsonishValue[]
  | { [key: string]: JsonishValue };

function parseJsonish(input: string) {
  let index = 0;

  const skipWhitespace = () => {
    while (index < input.length && /\s/.test(input[index]!)) {
      index += 1;
    }
  };

  const peek = () => input[index];

  const consume = (expected?: string) => {
    const char = input[index];

    if (!char) {
      throw new Error("Claude devolvio JSON incompleto.");
    }

    if (expected && char !== expected) {
      throw new Error(`Se esperaba '${expected}' y llego '${char}'.`);
    }

    index += 1;
    return char;
  };

  const parseString = (quote: string) => {
    consume(quote);
    let value = "";
    let escaped = false;

    while (index < input.length) {
      const char = consume();

      if (escaped) {
        switch (char) {
          case "n":
            value += "\n";
            break;
          case "r":
            value += "\r";
            break;
          case "t":
            value += "\t";
            break;
          case '"':
          case "'":
          case "\\":
          case "/":
            value += char;
            break;
          case "b":
            value += "\b";
            break;
          case "f":
            value += "\f";
            break;
          case "u": {
            const hex = input.slice(index, index + 4);
            if (/^[0-9a-fA-F]{4}$/.test(hex)) {
              value += String.fromCharCode(Number.parseInt(hex, 16));
              index += 4;
            } else {
              value += "u";
            }
            break;
          }
          default:
            value += char;
            break;
        }

        escaped = false;
        continue;
      }

      if (char === "\\") {
        escaped = true;
        continue;
      }

      if (char === quote) {
        return value;
      }

      value += char;
    }

    return value;
  };

  const parseBareword = () => {
    const start = index;

    while (index < input.length) {
      const char = input[index]!;

      if (
        char === "," ||
        char === ":" ||
        char === "}" ||
        char === "]" ||
        /\s/.test(char)
      ) {
        break;
      }

      index += 1;
    }

    return input.slice(start, index).trim();
  };

  const parseNumber = () => {
    const start = index;

    while (index < input.length && /[-+0-9.eE]/.test(input[index]!)) {
      index += 1;
    }

    const rawNumber = input.slice(start, index);
    const value = Number(rawNumber);

    if (Number.isNaN(value)) {
      throw new Error(`Numero invalido: ${rawNumber}`);
    }

    return value;
  };

  const parseValue = (): JsonishValue => {
    skipWhitespace();
    const char = peek();

    if (!char) {
      throw new Error("Claude devolvio JSON incompleto.");
    }

    if (char === "{") {
      return parseObject();
    }

    if (char === "[") {
      return parseArray();
    }

    if (char === '"' || char === "'") {
      return parseString(char);
    }

    if (char === "-" || /[0-9]/.test(char)) {
      return parseNumber();
    }

    if (input.startsWith("true", index)) {
      index += 4;
      return true;
    }

    if (input.startsWith("false", index)) {
      index += 5;
      return false;
    }

    if (input.startsWith("null", index)) {
      index += 4;
      return null;
    }

    return parseBareword();
  };

  const parseObjectKey = () => {
    skipWhitespace();
    const char = peek();

    if (!char) {
      throw new Error("Claude devolvio una llave vacia.");
    }

    if (char === '"' || char === "'") {
      return parseString(char);
    }

    const start = index;

    while (index < input.length) {
      const current = input[index]!;
      if (
        current === ":" ||
        current === "," ||
        current === "}" ||
        current === "]" ||
        /\s/.test(current)
      ) {
        break;
      }
      index += 1;
    }

    return input.slice(start, index).trim();
  };

  const skipMalformedEntry = () => {
    let depth = 0;
    let inString = false;
    let escaped = false;
    let quote = '"';

    while (index < input.length) {
      const char = input[index]!;

      if (inString) {
        index += 1;

        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === quote) {
          inString = false;
        }

        continue;
      }

      if (char === '"' || char === "'") {
        inString = true;
        quote = char;
        index += 1;
        continue;
      }

      if (char === "{" || char === "[") {
        depth += 1;
        index += 1;
        continue;
      }

      if (char === "}" || char === "]") {
        if (depth === 0) {
          return;
        }

        depth -= 1;
        index += 1;
        continue;
      }

      if (char === "," && depth === 0) {
        return;
      }

      index += 1;
    }
  };

  const parseObject = () => {
    consume("{");
    const value: Record<string, JsonishValue> = {};

    while (index < input.length) {
      skipWhitespace();

      if (peek() === "}") {
        consume("}");
        return value;
      }

      const key = parseObjectKey();
      skipWhitespace();

      if (peek() === ":") {
        consume(":");
      } else {
        skipMalformedEntry();

        if (peek() === ",") {
          consume(",");
          continue;
        }

        if (peek() === "}") {
          consume("}");
          return value;
        }

        continue;
      }

      value[key] = parseValue();
      skipWhitespace();

      if (peek() === ",") {
        consume(",");
        continue;
      }

      if (peek() === "}") {
        consume("}");
        return value;
      }
    }

    throw new Error("Claude devolvio un objeto sin cerrar.");
  };

  const parseArray = () => {
    consume("[");
    const value: JsonishValue[] = [];

    while (index < input.length) {
      skipWhitespace();

      if (peek() === "]") {
        consume("]");
        return value;
      }

      value.push(parseValue());
      skipWhitespace();

      if (peek() === ",") {
        consume(",");
        continue;
      }

      if (peek() === "]") {
        consume("]");
        return value;
      }
    }

    throw new Error("Claude devolvio un arreglo sin cerrar.");
  };

  const parsed = parseValue();
  skipWhitespace();
  return parsed;
}

async function writeJsonDebugDump(rawText: string, repairedJson: string, message: string) {
  const debugDir = join(process.cwd(), ".codex-temp");
  const debugFile = join(debugDir, "last-claude-json-error.txt");
  const payload = [
    `timestamp=${new Date().toISOString()}`,
    `error=${message}`,
    "",
    "=== RAW ===",
    rawText,
    "",
    "=== REPAIRED ===",
    repairedJson,
  ].join("\n");

  await mkdir(debugDir, { recursive: true });
  await writeFile(debugFile, payload, "utf8");
}

function extractQuotedField(source: string, fieldName: string) {
  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const doubleQuoted = new RegExp(`"${escaped}"\\s*:\\s*"([^"]*)"`);
  const singleQuoted = new RegExp(`"${escaped}"\\s*:\\s*'([^']*)'`);

  return source.match(doubleQuoted)?.[1] ?? source.match(singleQuoted)?.[1] ?? "";
}

function recoverSlidesFromPartialJson(source: string) {
  const slidesMatch = source.match(/"slides"\s*:\s*\[/);

  if (!slidesMatch) {
    return [];
  }

  const startIndex = slidesMatch.index! + slidesMatch[0].length;
  const slidesSource = source.slice(startIndex);
  const recoveredSlides: JsonishValue[] = [];
  let index = 0;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let quote = '"';
  let objectStart = -1;

  while (index < slidesSource.length) {
    const char = slidesSource[index]!;

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
      }

      index += 1;
      continue;
    }

    if (char === '"' || char === "'") {
      inString = true;
      quote = char;
      index += 1;
      continue;
    }

    if (char === "{") {
      if (depth === 0) {
        objectStart = index;
      }

      depth += 1;
      index += 1;
      continue;
    }

    if (char === "}") {
      depth -= 1;

      if (depth === 0 && objectStart >= 0) {
        const candidate = slidesSource.slice(objectStart, index + 1);

        try {
          recoveredSlides.push(parseJsonish(repairCommonJsonIssues(candidate)));
        } catch {
          break;
        }

        objectStart = -1;
      }

      index += 1;
      continue;
    }

    if (char === "]" && depth === 0) {
      break;
    }

    index += 1;
  }

  return recoveredSlides;
}

function recoverPartialPresentation(source: string) {
  const recoveredSlides = recoverSlidesFromPartialJson(source);

  if (recoveredSlides.length === 0) {
    throw new Error("Claude devolvio un objeto sin cerrar.");
  }

  return {
    titulo_presentacion:
      extractQuotedField(source, "titulo_presentacion") ||
      extractQuotedField(source, "presentationTitle"),
    subtitulo:
      extractQuotedField(source, "subtitulo") ||
      extractQuotedField(source, "presentationSubtitle"),
    autor: extractQuotedField(source, "autor"),
    tema_general:
      extractQuotedField(source, "tema_general") ||
      extractQuotedField(source, "objective"),
    slides: recoveredSlides,
  };
}

async function parseClaudeJson(rawText: string) {
  const sanitizedText = sanitizeClaudeText(rawText);
  const cleanJson = extractJsonSlice(sanitizedText);

  try {
    return JSON.parse(cleanJson);
  } catch {
    const repairedJson = repairCommonJsonIssues(cleanJson);

    try {
      return JSON.parse(repairedJson);
    } catch (secondaryError) {
      try {
        return parseJsonish(repairedJson);
      } catch (tertiaryError) {
        try {
          return recoverPartialPresentation(sanitizedText);
        } catch {
          const message =
            tertiaryError instanceof Error
              ? tertiaryError.message
              : secondaryError instanceof Error
                ? secondaryError.message
                : "No fue posible reparar el JSON de Claude.";

          await writeJsonDebugDump(rawText, repairedJson, message);
          throw new Error(
            `No fue posible reparar el JSON de Claude. Revisé un dump local en .codex-temp/last-claude-json-error.txt. ${message}`,
          );
        }
      }
    }
  }
}

export async function POST(request: Request) {
  try {
    if (!process.env.ANTHROPIC_API_KEY) {
      return NextResponse.json(
        {
          error:
            "Falta ANTHROPIC_API_KEY en .env.local. Agrega tu key para usar Claude.",
        },
        { status: 500 },
      );
    }

    const payload = await request.json();

    if (!isValidPayload(payload)) {
      return NextResponse.json(
        { error: "El body de /api/generate no tiene el formato esperado." },
        { status: 400 },
      );
    }

    const estimate = estimateGenerationCost({
      ...payload,
      parsedTextLength: payload.fileContext?.extractedText.length ?? 0,
    });

    const promptSections = buildPromptSections(payload);

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 6000,
        temperature: 0,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: promptSections.join("\n\n"),
          },
        ],
      }),
    });

    const data = (await response.json()) as AnthropicResponse;

    if (!response.ok) {
      return NextResponse.json(
        {
          error:
            data.error?.message ||
            "Anthropic no pudo procesar la solicitud de generación.",
        },
        { status: response.status || 502 },
      );
    }

    const rawText = data.content?.[0]?.text?.trim() ?? "";

    if (!rawText) {
      return NextResponse.json(
        { error: "Claude no devolvio contenido util para la presentacion." },
        { status: 502 },
      );
    }

    const rawJson = await parseClaudeJson(rawText);
    const enhancedJson = enhanceRendererJson(rawJson, payload);
    const plan = normalizePresentationPlan(enhancedJson, payload);

    return NextResponse.json({
      jsonData: enhancedJson,
      plan,
      usage: {
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0,
      },
      estimate,
      model: MODEL_NAME,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "No fue posible generar la estructura con Claude.";

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
