"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";

import type {
  ParsedFileContext,
  StructurePresetId,
  VisualStyleId,
} from "@/lib/presentation-types";

type AudienceOption = "basic" | "intermediate" | "advanced";

const COST_LABEL = "Costo estimado: ~$0.006 USD por generacion";

type GenerationUsage = {
  inputTokens: number;
  outputTokens: number;
};

const HAIKU_INPUT_USD_PER_MILLION = 1;
const HAIKU_OUTPUT_USD_PER_MILLION = 5;

function calculateGenerationCost({ inputTokens, outputTokens }: GenerationUsage) {
  return (
    (inputTokens / 1_000_000) * HAIKU_INPUT_USD_PER_MILLION +
    (outputTokens / 1_000_000) * HAIKU_OUTPUT_USD_PER_MILLION
  );
}

function formatUsd(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  }).format(value);
}

function getStyleDescription(style: VisualStyleId) {
  switch (style) {
    case "DARK_TECH":
      return "oscuro tecnologico";
    case "ACADEMIC_LIGHT":
      return "academico claro";
    case "MODERN_TECH":
      return "moderno naranja";
    case "MINIMAL":
      return "minimalista";
    default:
      return "";
  }
}

async function readError(response: Response) {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || "No fue posible completar la solicitud.";
  } catch {
    return "No fue posible completar la solicitud.";
  }
}

function extractFilename(headerValue: string | null) {
  if (!headerValue) {
    return "presentacion.pptx";
  }

  const match = headerValue.match(/filename="?([^"]+)"?/i);
  return match?.[1] ?? "presentacion.pptx";
}

export default function Home() {
  const [topic, setTopic] = useState("");
  const [slideCount, setSlideCount] = useState(20);
  const [audience, setAudience] = useState<AudienceOption>("intermediate");
  const [purpose, setPurpose] = useState("");
  const [visualStyle, setVisualStyle] = useState<VisualStyleId>("DARK_TECH");
  const [structurePreset, setStructurePreset] =
    useState<StructurePresetId>("CEANCOL_CLASS");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsedFile, setParsedFile] = useState<ParsedFileContext | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState("presentacion.pptx");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [status, setStatus] = useState(
    "Completa el formulario para generar la presentacion.",
  );
  const [error, setError] = useState<string | null>(null);
  const [lastUsage, setLastUsage] = useState<GenerationUsage | null>(null);

  async function parseFile(file: File) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("numSlides", String(slideCount));

    const response = await fetch("/api/parse-file", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data = (await response.json()) as { parsedFile: ParsedFileContext };
    return data.parsedFile;
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setParsedFile(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setWarning(null);
    setLastUsage(null);

    if (!topic.trim() || !purpose.trim()) {
      setError("Debes completar el tema y el proposito.");
      return;
    }

    try {
      setIsSubmitting(true);
      setStatus("Preparando informacion...");

      let currentParsedFile = parsedFile;

      if (selectedFile) {
        setStatus("Analizando archivo...");
        currentParsedFile = await parseFile(selectedFile);
        setParsedFile(currentParsedFile);
      }

      setStatus("Generando contenido con Claude...");
      const generateResponse = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          topic,
          slideCount,
          audience,
          purpose,
          visualStyle,
          structurePreset,
          fileContext: currentParsedFile,
        }),
      });

      if (!generateResponse.ok) {
        throw new Error(await readError(generateResponse));
      }

      const generated = (await generateResponse.json()) as {
        jsonData: unknown;
        plan: { visualStyle?: VisualStyleId };
        usage?: GenerationUsage;
        warning?: string | null;
      };

      if (generated.usage) {
        setLastUsage(generated.usage);
      }

      if (generated.warning) {
        setWarning(generated.warning);
      }

      setStatus("Construyendo archivo .pptx...");
      const buildResponse = await fetch("/api/build-pptx", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jsonData: generated.jsonData,
          plan: generated.plan,
          estilo: visualStyle,
        }),
      });

      if (!buildResponse.ok) {
        throw new Error(await readError(buildResponse));
      }

      const blob = await buildResponse.blob();
      if (downloadUrl) {
        URL.revokeObjectURL(downloadUrl);
      }

      const nextUrl = URL.createObjectURL(blob);
      setDownloadUrl(nextUrl);
      setDownloadName(
        extractFilename(buildResponse.headers.get("content-disposition")),
      );
      setStatus(
        generated.warning
          ? "Presentacion generada con advertencias."
          : "Presentacion generada correctamente.",
      );
    } catch (nextError) {
      setError(
        nextError instanceof Error
          ? nextError.message
          : "No fue posible generar la presentacion.",
      );
      setStatus("Ocurrio un problema durante la generacion.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const actualCost = lastUsage ? calculateGenerationCost(lastUsage) : null;

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-10 text-slate-950">
      <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <h1 className="text-3xl font-semibold tracking-tight">
          Generador de Presentaciones
        </h1>
        <p className="mt-2 text-sm text-slate-600">{COST_LABEL}</p>

        <form onSubmit={handleSubmit} className="mt-8 grid gap-6">
          <label className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">
              Tema de la presentacion
            </span>
            <textarea
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              rows={5}
              className="rounded-2xl border border-slate-300 px-4 py-3 outline-none focus:border-slate-500"
            />
          </label>

          <label className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">
              Numero de diapositivas
            </span>
            <div className="flex items-center gap-4">
              <input
                type="range"
                min={10}
                max={50}
                value={slideCount}
                onChange={(event) => setSlideCount(Number(event.target.value))}
                className="w-full"
              />
              <span className="min-w-12 rounded-full bg-slate-900 px-3 py-1 text-center text-sm font-semibold text-white">
                {slideCount}
              </span>
            </div>
          </label>

          <label className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">Audiencia</span>
            <select
              value={audience}
              onChange={(event) =>
                setAudience(event.target.value as AudienceOption)
              }
              className="rounded-2xl border border-slate-300 px-4 py-3 outline-none focus:border-slate-500"
            >
              <option value="basic">Basico</option>
              <option value="intermediate">Intermedio</option>
              <option value="advanced">Avanzado</option>
            </select>
          </label>

          <label className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">
              Proposito (ej: clase de 5 horas)
            </span>
            <input
              type="text"
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
              className="rounded-2xl border border-slate-300 px-4 py-3 outline-none focus:border-slate-500"
            />
          </label>

          <label className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">
              Estructura de clase
            </span>
            <select
              value={structurePreset}
              onChange={(event) =>
                setStructurePreset(event.target.value as StructurePresetId)
              }
              className="rounded-2xl border border-slate-300 px-4 py-3 outline-none focus:border-slate-500"
            >
              <option value="CEANCOL_CLASS">
                CEANCOL Jornada (como Jornada 1)
              </option>
              <option value="STANDARD">Estructura estandar</option>
            </select>
          </label>

          <label className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">
              Upload de archivo
            </span>
            <input
              type="file"
              accept=".pdf,.htm,.html,.xlsx,.docx"
              onChange={handleFileChange}
              className="rounded-2xl border border-slate-300 px-4 py-3 file:mr-4 file:rounded-full file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white"
            />
            {selectedFile ? (
              <span className="text-sm text-slate-500">{selectedFile.name}</span>
            ) : null}
          </label>

          <fieldset className="grid gap-3">
            <legend className="text-sm font-medium text-slate-700">
              Estilo visual
            </legend>

            {(
              [
                "DARK_TECH",
                "ACADEMIC_LIGHT",
                "MODERN_TECH",
                "MINIMAL",
              ] as VisualStyleId[]
            ).map((style) => (
              <label
                key={style}
                className="flex items-center gap-3 rounded-2xl border border-slate-300 px-4 py-3"
              >
                <input
                  type="radio"
                  name="visual-style"
                  value={style}
                  checked={visualStyle === style}
                  onChange={() => setVisualStyle(style)}
                />
                <span className="text-sm">
                  {style} ({getStyleDescription(style)})
                </span>
              </label>
            ))}
          </fieldset>

          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {isSubmitting ? "Generando..." : "Generar Presentacion"}
          </button>
        </form>

        <div className="mt-6 space-y-3">
          <p className="text-sm text-slate-600">{status}</p>
          {lastUsage && actualCost !== null ? (
            <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
              <p className="font-medium">
                Costo real de la ultima generacion: {formatUsd(actualCost)}
              </p>
              <p className="mt-1 text-sky-800">
                Tokens de entrada: {lastUsage.inputTokens.toLocaleString("en-US")}{" "}
                | Tokens de salida: {lastUsage.outputTokens.toLocaleString("en-US")}
              </p>
            </div>
          ) : null}
          {warning ? (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {warning}
            </p>
          ) : null}
          {error ? (
            <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {error}
            </p>
          ) : null}
          {downloadUrl ? (
            <a
              href={downloadUrl}
              download={downloadName}
              className="inline-flex rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-800"
            >
              Descargar .pptx
            </a>
          ) : null}
        </div>
      </div>
    </main>
  );
}
