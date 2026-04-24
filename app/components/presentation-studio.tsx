"use client";

import {
  startTransition,
  useDeferredValue,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import type {
  AudienceLevel,
  ParsedFileContext,
  PresentationPlan,
  StructurePresetId,
  VisualStyleId,
} from "@/lib/presentation-types";
import {
  VISUAL_STYLE_OPTIONS,
  estimateGenerationCost,
} from "@/lib/presentation-utils";

type RunPhase = "idle" | "parsing" | "generating" | "building" | "done";

const initialForm = {
  topic: "",
  slideCount: 14,
  audience: "intermediate" as AudienceLevel,
  purpose: "",
  visualStyle: "DARK_TECH" as VisualStyleId,
  structurePreset: "CEANCOL_CLASS" as StructurePresetId,
};

function formatUsd(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(value);
}

function formatPhase(phase: RunPhase) {
  switch (phase) {
    case "parsing":
      return "Analizando archivo adjunto";
    case "generating":
      return "Generando JSON con Claude";
    case "building":
      return "Construyendo el .pptx";
    case "done":
      return "Presentacion lista";
    default:
      return "Listo para generar";
  }
}

function extractFilename(headerValue: string | null) {
  if (!headerValue) {
    return "presentacion.pptx";
  }

  const match = headerValue.match(/filename="?([^"]+)"?/i);
  return match?.[1] ?? "presentacion.pptx";
}

async function readError(response: Response) {
  try {
    const data = (await response.json()) as { error?: string };
    return data.error || "La operacion no pudo completarse.";
  } catch {
    return "La operacion no pudo completarse.";
  }
}

export function PresentationStudio() {
  const [form, setForm] = useState(initialForm);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsedFile, setParsedFile] = useState<ParsedFileContext | null>(null);
  const [generatedPlan, setGeneratedPlan] = useState<PresentationPlan | null>(
    null,
  );
  const [generatedJson, setGeneratedJson] = useState<unknown | null>(null);
  const [phase, setPhase] = useState<RunPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [serverUsage, setServerUsage] = useState<{
    inputTokens: number;
    outputTokens: number;
  } | null>(null);

  const deferredTopic = useDeferredValue(form.topic);
  const deferredPurpose = useDeferredValue(form.purpose);
  const deferredFileLength = useDeferredValue(
    parsedFile?.extractedText.length ?? 0,
  );

  const estimate = estimateGenerationCost({
    topic: deferredTopic,
    slideCount: form.slideCount,
    audience: form.audience,
    purpose: deferredPurpose,
    visualStyle: form.visualStyle,
    parsedTextLength: deferredFileLength,
  });

  const isBusy = phase === "parsing" || phase === "generating" || phase === "building";

  async function parseFile(nextFile: File) {
    setPhase("parsing");
    setError(null);
    setWarning(null);

    const formData = new FormData();
    formData.append("file", nextFile);
    formData.append("numSlides", String(form.slideCount));

    const response = await fetch("/api/parse-file", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    const data = (await response.json()) as { parsedFile: ParsedFileContext };
    setParsedFile(data.parsedFile);
    setPhase("idle");
    return data.parsedFile;
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0] ?? null;

    setSelectedFile(nextFile);
    setParsedFile(null);
    setError(null);

    if (!nextFile) {
      setPhase("idle");
      return;
    }

    try {
      await parseFile(nextFile);
    } catch (nextError) {
      setPhase("idle");
      setError(
        nextError instanceof Error
          ? nextError.message
          : "No pudimos procesar el archivo.",
      );
    }
  }

  function resetFile() {
    setSelectedFile(null);
    setParsedFile(null);
    setError(null);
    setWarning(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setWarning(null);

    if (!form.topic.trim() || !form.purpose.trim()) {
      setError("Completa el tema y el proposito antes de generar.");
      return;
    }

    try {
      let currentParsedFile = parsedFile;

      if (selectedFile && !currentParsedFile) {
        currentParsedFile = await parseFile(selectedFile);
      }

      setPhase("generating");

      const generateResponse = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...form,
          fileContext: currentParsedFile,
        }),
      });

      if (!generateResponse.ok) {
        throw new Error(await readError(generateResponse));
      }

      const generated = (await generateResponse.json()) as {
        jsonData: unknown;
        plan: PresentationPlan;
        usage?: { inputTokens: number; outputTokens: number };
        warning?: string | null;
      };

      startTransition(() => {
        setGeneratedJson(generated.jsonData);
        setGeneratedPlan(generated.plan);
        setServerUsage(generated.usage ?? null);
      });

      if (generated.warning) {
        setWarning(generated.warning);
      }

      setPhase("building");

      const buildResponse = await fetch("/api/build-pptx", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jsonData: generated.jsonData,
          plan: generated.plan,
          estilo: form.visualStyle,
        }),
      });

      if (!buildResponse.ok) {
        throw new Error(await readError(buildResponse));
      }

      const blob = await buildResponse.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      const filename = extractFilename(
        buildResponse.headers.get("content-disposition"),
      );

      link.href = url;
      link.download = filename;
      link.click();

      window.setTimeout(() => {
        window.URL.revokeObjectURL(url);
      }, 500);

      setPhase("done");
    } catch (nextError) {
      setPhase("idle");
      setError(
        nextError instanceof Error
          ? nextError.message
          : "No pudimos generar la presentacion.",
      );
    }
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(18,88,164,0.28),_transparent_38%),radial-gradient(circle_at_bottom_right,_rgba(245,166,35,0.18),_transparent_28%),linear-gradient(180deg,_#08111f_0%,_#0d1728_36%,_#e7edf3_36%,_#edf3f9_100%)] px-4 py-8 text-slate-950 sm:px-6 lg:px-10">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <section className="rounded-[2rem] border border-white/35 bg-slate-950/88 p-6 text-white shadow-[0_32px_120px_rgba(3,7,18,0.55)] backdrop-blur md:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <span className="inline-flex rounded-full border border-cyan-400/35 bg-cyan-300/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-cyan-100">
                SlideGen Studio
              </span>
              <h1 className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                Genera presentaciones en `.pptx` con Claude y PptxGenJS
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
                Define el tema, el tono, la audiencia y, si quieres, agrega un
                archivo de apoyo. La app genera el JSON de contenido y luego
                construye el `.pptx` listo para descargar.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-3xl border border-white/10 bg-white/6 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                  Estado
                </p>
                <p className="mt-2 text-sm font-semibold text-white">
                  {formatPhase(phase)}
                </p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-white/6 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                  Costo aprox.
                </p>
                <p className="mt-2 text-sm font-semibold text-white">
                  {formatUsd(estimate.estimatedUsd)}
                </p>
              </div>
              <div className="rounded-3xl border border-white/10 bg-white/6 p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                  Tiempo aprox.
                </p>
                <p className="mt-2 text-sm font-semibold text-white">
                  {estimate.estimatedSeconds}s
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.18fr)_minmax(320px,0.82fr)]">
          <form
            onSubmit={handleSubmit}
            className="rounded-[2rem] border border-slate-200/75 bg-white/88 p-5 shadow-[0_24px_80px_rgba(15,23,42,0.12)] backdrop-blur md:p-7"
          >
            <div className="grid gap-6">
              <section className="grid gap-4">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Brief principal
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                    Parametros de la presentacion
                  </h2>
                </div>

                <label className="grid gap-2">
                  <span className="text-sm font-medium text-slate-700">
                    Tema de la presentacion
                  </span>
                  <textarea
                    value={form.topic}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        topic: event.target.value,
                      }))
                    }
                    rows={4}
                    placeholder="Ejemplo: Tendencias de IA aplicada al soporte al cliente en 2026"
                    className="min-h-28 rounded-3xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-950 outline-none transition focus:border-slate-400 focus:bg-white"
                  />
                </label>

                <div className="grid gap-4 md:grid-cols-2">
                  <label className="grid gap-3 rounded-3xl border border-slate-200 bg-slate-50 px-4 py-4">
                    <span className="text-sm font-medium text-slate-700">
                      Numero de slides
                    </span>
                    <div className="flex items-center justify-between text-sm text-slate-500">
                      <span>10</span>
                      <span className="rounded-full bg-slate-900 px-3 py-1 font-semibold text-white">
                        {form.slideCount}
                      </span>
                      <span>50</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={50}
                      value={form.slideCount}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          slideCount: Number(event.target.value),
                        }))
                      }
                      className="accent-slate-900"
                    />
                  </label>

                  <label className="grid gap-2 rounded-3xl border border-slate-200 bg-slate-50 px-4 py-4">
                    <span className="text-sm font-medium text-slate-700">
                      Audiencia
                    </span>
                    <select
                      value={form.audience}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          audience: event.target.value as AudienceLevel,
                        }))
                      }
                      className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-400"
                    >
                      <option value="basic">Basico</option>
                      <option value="intermediate">Intermedio</option>
                      <option value="advanced">Avanzado</option>
                    </select>
                  </label>
                </div>

                <label className="grid gap-2">
                  <span className="text-sm font-medium text-slate-700">
                    Proposito
                  </span>
                  <input
                    type="text"
                    value={form.purpose}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        purpose: event.target.value,
                      }))
                    }
                    placeholder="Ejemplo: Convencer al equipo directivo de priorizar un piloto de IA"
                    className="rounded-3xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-950 outline-none transition focus:border-slate-400 focus:bg-white"
                  />
                </label>

                <label className="grid gap-2">
                  <span className="text-sm font-medium text-slate-700">
                    Estructura de clase
                  </span>
                  <select
                    value={form.structurePreset}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        structurePreset: event.target.value as StructurePresetId,
                      }))
                    }
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-400"
                  >
                    <option value="CEANCOL_CLASS">
                      CEANCOL Jornada (como Jornada 1)
                    </option>
                    <option value="STANDARD">Estructura estándar</option>
                  </select>
                </label>
              </section>

              <section className="grid gap-4 rounded-[1.7rem] border border-slate-200 bg-slate-50/80 p-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                      Archivo opcional
                    </p>
                    <h3 className="mt-1 text-xl font-semibold text-slate-950">
                      Fuente de apoyo
                    </h3>
                  </div>
                  <p className="text-sm text-slate-500">
                    PDF, HTML, Excel, Word o imagen
                  </p>
                </div>

                <label className="grid gap-2">
                    <input
                      type="file"
                      accept=".pdf,.htm,.html,.doc,.docx,.xls,.xlsx,.csv,image/*"
                      onChange={handleFileChange}
                      className="block w-full rounded-3xl border border-dashed border-slate-300 bg-white px-4 py-4 text-sm text-slate-700 file:mr-4 file:rounded-full file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white"
                    />
                </label>

                {selectedFile ? (
                  <div className="rounded-3xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {selectedFile.name}
                        </p>
                        <p className="text-sm text-slate-500">
                          {parsedFile?.summary ?? "Esperando analisis del archivo..."}
                        </p>
                        {parsedFile?.status === "preview_only" ? (
                          <p className="text-xs font-medium uppercase tracking-[0.16em] text-amber-700">
                            Imagen referenciada sin OCR automatico
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={resetFile}
                        className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-900 hover:text-slate-950"
                      >
                        Quitar archivo
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="grid gap-4">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Direccion visual
                  </p>
                  <h3 className="mt-2 text-xl font-semibold text-slate-950">
                    Elige una plantilla base
                  </h3>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {VISUAL_STYLE_OPTIONS.map((style) => {
                    const isActive = form.visualStyle === style.id;

                    return (
                      <label
                        key={style.id}
                        className={`grid cursor-pointer gap-3 rounded-[1.5rem] border p-4 transition ${
                          isActive
                            ? "border-slate-900 bg-slate-950 text-white shadow-[0_16px_40px_rgba(15,23,42,0.2)]"
                            : "border-slate-200 bg-white text-slate-900 hover:border-slate-400"
                        }`}
                      >
                        <input
                          type="radio"
                          name="visual-style"
                          value={style.id}
                          checked={isActive}
                          onChange={() =>
                            setForm((current) => ({
                              ...current,
                              visualStyle: style.id,
                            }))
                          }
                          className="sr-only"
                        />
                        <div
                          className="h-28 rounded-[1.2rem] border p-4"
                          style={{
                            background: `linear-gradient(135deg, ${style.background} 0%, ${style.surface} 100%)`,
                            borderColor: isActive ? "rgba(255,255,255,0.14)" : style.border,
                            color: style.text,
                          }}
                        >
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.22em] opacity-70">
                                Preview
                              </p>
                              <p className="mt-3 text-lg font-semibold">
                                {style.label}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <span
                                className="h-4 w-4 rounded-full border border-white/25"
                                style={{ backgroundColor: style.background }}
                              />
                              <span
                                className="h-4 w-4 rounded-full border border-white/25"
                                style={{ backgroundColor: style.accent }}
                              />
                              <span
                                className="h-4 w-4 rounded-full border border-white/25"
                                style={{ backgroundColor: style.text }}
                              />
                            </div>
                          </div>
                        </div>
                        <div>
                          <p className="font-semibold">{style.label}</p>
                          <p
                            className={`mt-1 text-sm ${
                              isActive ? "text-slate-300" : "text-slate-500"
                            }`}
                          >
                            {style.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </section>

              <div className="flex flex-col gap-3 border-t border-slate-200 pt-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-sm text-slate-500">
                  El costo y el tiempo son estimaciones aproximadas basadas en
                  tokens y longitud del contenido.
                </div>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex items-center justify-center rounded-full bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {isBusy ? "Procesando..." : "Generar Presentacion .pptx"}
                </button>
              </div>

              {error ? (
                <div className="rounded-3xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {error}
                </div>
              ) : null}
              {warning ? (
                <div className="rounded-3xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  {warning}
                </div>
              ) : null}
            </div>
          </form>

          <aside className="grid gap-6">
            <section className="rounded-[2rem] border border-slate-200/75 bg-white/88 p-5 shadow-[0_24px_80px_rgba(15,23,42,0.12)] backdrop-blur md:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Estimacion en vivo
                  </p>
                  <h3 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                    Costos y volumen
                  </h3>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-700">
                  Claude Haiku
                </span>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-3xl bg-slate-950 p-4 text-white">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-400">
                    Costo estimado
                  </p>
                  <p className="mt-3 text-3xl font-semibold">
                    {formatUsd(estimate.estimatedUsd)}
                  </p>
                </div>
                <div className="rounded-3xl bg-slate-100 p-4 text-slate-950">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                    Tiempo estimado
                  </p>
                  <p className="mt-3 text-3xl font-semibold">
                    {estimate.estimatedSeconds}s
                  </p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                    Tokens de entrada
                  </p>
                  <p className="mt-3 text-2xl font-semibold text-slate-950">
                    {estimate.inputTokens.toLocaleString("es-CO")}
                  </p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                    Tokens de salida
                  </p>
                  <p className="mt-3 text-2xl font-semibold text-slate-950">
                    {estimate.outputTokens.toLocaleString("es-CO")}
                  </p>
                </div>
              </div>

              {serverUsage ? (
                <div className="mt-4 rounded-3xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                  Uso reportado por el backend: entrada{" "}
                  <strong>{serverUsage.inputTokens.toLocaleString("es-CO")}</strong>
                  {" · "}salida{" "}
                  <strong>{serverUsage.outputTokens.toLocaleString("es-CO")}</strong>
                </div>
              ) : null}
            </section>

            <section className="rounded-[2rem] border border-slate-200/75 bg-white/88 p-5 shadow-[0_24px_80px_rgba(15,23,42,0.12)] backdrop-blur md:p-6">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">
                  Flujo completo
                </p>
                <h3 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
                  Estado del proceso
                </h3>
              </div>

              <div className="mt-5 grid gap-3">
                {[
                  {
                    title: "1. Brief del usuario",
                    done: true,
                    description: "Tema, audiencia, slides, proposito y estilo.",
                  },
                  {
                    title: "2. Parseo del archivo",
                    done: !selectedFile || Boolean(parsedFile),
                    description:
                      "PDF, Excel y Word se convierten en texto. Las imagenes quedan referenciadas.",
                  },
                  {
                    title: "3. Generacion de JSON",
                    done: Boolean(generatedPlan),
                    description:
                      "Claude organiza el contenido en una estructura consistente.",
                  },
                  {
                    title: "4. Construccion del .pptx",
                    done: phase === "done",
                    description:
                      "PptxGenJS aplica la plantilla visual y genera el archivo final.",
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className={`rounded-3xl border p-4 ${
                      item.done
                        ? "border-emerald-200 bg-emerald-50"
                        : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <p className="font-semibold text-slate-950">{item.title}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[2rem] border border-slate-200/75 bg-slate-950 p-5 text-white shadow-[0_24px_80px_rgba(15,23,42,0.22)] md:p-6">
              <details open={Boolean(generatedPlan)} className="group">
                <summary className="cursor-pointer list-none">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-400">
                        Preview
                      </p>
                      <h3 className="mt-2 text-2xl font-semibold tracking-tight">
                        JSON generado
                      </h3>
                    </div>
                    <span className="rounded-full border border-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-300">
                      {generatedPlan ? "Disponible" : "Pendiente"}
                    </span>
                  </div>
                </summary>

                <div className="mt-4 overflow-hidden rounded-[1.4rem] border border-white/10 bg-[#050912]">
                  {generatedPlan ? (
                    <pre className="max-h-[26rem] overflow-auto p-4 text-xs leading-6 text-cyan-100">
                      {JSON.stringify(generatedJson ?? generatedPlan, null, 2)}
                    </pre>
                  ) : (
                    <div className="p-4 text-sm leading-7 text-slate-300">
                      Cuando generes la presentacion, aqui veras el JSON que
                      sale de Claude antes de construir el `.pptx`.
                    </div>
                  )}
                </div>
              </details>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
