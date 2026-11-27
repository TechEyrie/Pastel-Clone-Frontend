"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Image as ImageIcon, Link2, Loader2, X } from "lucide-react";
import { api, apiUrl, ApiError, type ApiFailure } from "@/lib/client";
import { ENGINE_UI, MODE_UI, type EngineInfo } from "@/lib/engines-ui";
import { hostOf } from "@/lib/format";
import { enginePref, setEnginePref, type EnginePreference } from "@/lib/identity";
import { uploadCapture } from "@/lib/upload";
import { toast } from "@/lib/toast";
import type { CaptureResult, RenderMode } from "@/lib/types";

type Step = "choose" | "link" | "image" | "preview";
type Shot = CaptureResult & { failures: ApiFailure[] };

const PROGRESS: Record<string, string> = {
  auto: "Opening the page and capturing it…",
  builtin: "Opening the page in Chromium — this takes a few seconds…",
  microlink: "Asking Microlink for a screenshot…",
  mshots: "Waiting for mShots to render the page…",
};

export function NewCanvasDialog({
  open,
  orgId,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  onClose: () => void;
  onCreated: (canvasId: string) => void;
}) {
  const [step, setStep] = useState<Step>("choose");
  const [url, setUrl] = useState("");
  const [engine, setEngine] = useState<EnginePreference>("auto");
  const [mode, setMode] = useState<RenderMode>("snapshot");
  const [name, setName] = useState("");
  const [client, setClient] = useState("");
  const [shot, setShot] = useState<Shot | null>(null);
  const [imageData, setImageData] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState<ApiFailure[]>([]);
  const [engines, setEngines] = useState<EngineInfo[] | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStep("choose");
    setUrl("");
    setEngine(enginePref());
    setMode("snapshot");
    setName("");
    setClient("");
    setShot(null);
    setImageData(null);
    setImageFile(null);
    setError(null);
    setFailures([]);
    setBusy(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    api<{ engines: EngineInfo[] }>("/api/providers")
      .then((res) => setEngines(res.engines))
      .catch(() => setEngines(null));
  }, [open]);

  if (!open) return null;

  const preview = shot?.imageUrl || imageData;
  const engineLabel = engines?.find((item) => item.id === shot?.engine)?.label || shot?.engine || "upload";
  const unavailable = (id: string) => (engines ? !engines.find((e) => e.id === id)?.available : false);

  async function capture() {
    if (!url.trim()) {
      setError("Paste a page link first.");
      return;
    }
    setBusy(true);
    setError(null);
    setFailures([]);
    try {
      const result = await api<Shot>("/api/capture", {
        method: "POST",
        body: JSON.stringify({ url, engine }),
      });
      setShot(result);
      setName((prev) => prev || result.title || hostOf(url));
      setStep("preview");
      if (result.failures?.length) {
        toast(`Fallback used after ${result.failures.length} engine(s) failed.`, "info");
      }
    } catch (err) {
      const failure = err instanceof ApiError ? err : null;
      setError(failure?.message || "Capture failed.");
      setFailures(failure?.failures || []);
    } finally {
      setBusy(false);
    }
  }

  async function create(page: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ canvas: { id: string } }>("/api/canvases", {
        method: "POST",
        body: JSON.stringify({ orgId, name, client, page }),
      });
      setEnginePref(engine);
      toast("Canvas created", "success");
      onCreated(res.canvas.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the canvas.");
    } finally {
      setBusy(false);
    }
  }

  function createFromShot() {
    if (!shot) return;
    void create({
      url,
      title: shot.title,
      width: shot.width,
      height: shot.height,
      imageUrl: shot.imageUrl,
      mode,
      engine: shot.engine,
      ms: shot.ms,
    });
  }

  async function createFromImage() {
    if (!imageFile) return;
    setBusy(true);
    setError(null);
    try {
      // Raw bytes with a client-side downscale: base64 JSON would blow the
      // 4.5 MB request limit on the Vercel proxy for a normal screenshot.
      const uploaded = await uploadCapture(imageFile);
      await create({
        url: null,
        title: null,
        width: null,
        height: null,
        imageUrl: uploaded.imageUrl,
        mode: "snapshot",
        engine: "upload",
        ms: 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload the image.");
      setBusy(false);
    }
  }

  function readFile(file: File) {
    if (!file.type.startsWith("image/")) {
      toast("Pick a PNG, JPEG or WebP image.", "error");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      toast("That image is larger than 12 MB.", "error");
      return;
    }
    setImageFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setImageData(String(reader.result));
      setShot(null);
      setStep("preview");
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="overlay" onMouseDown={() => !busy && onClose()}>
      <div
        className="modal modal-wide"
        onMouseDown={(e) => e.stopPropagation()}
        onPaste={(e) => {
          const file = Array.from(e.clipboardData.files)[0];
          if (file && step !== "choose") readFile(file);
        }}
      >
        <div className="modal-head">
          <div className="grow">
            <h2>
              {step === "choose" && "New canvas"}
              {step === "link" && "Capture a page"}
              {step === "image" && "Upload a screenshot"}
              {step === "preview" && "Almost there"}
            </h2>
            <p>
              {step === "choose" && "A canvas is one client page (or several) with feedback pinned to it."}
              {step === "link" && "Paste the page you want reviewed, then choose who captures it."}
              {step === "image" && "Drop a design or a screenshot. Same commenting tools apply."}
              {step === "preview" && "Name it, then share the link."}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="failure-list">
              <strong>{error}</strong>
              {failures.length > 0 && (
                <ul>
                  {failures.map((failure) => (
                    <li key={failure.engine}>
                      <strong>{failure.engine}</strong>: {failure.message}
                    </li>
                  ))}
                </ul>
              )}
              {failures.length > 0 && (
                <div className="row" style={{ marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setEngine("builtin");
                      void capture();
                    }}
                    disabled={busy}
                  >
                    Try our engine
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setEngine("microlink");
                      void capture();
                    }}
                    disabled={busy}
                  >
                    Try Microlink
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setStep("image")}>
                    Upload instead
                  </button>
                </div>
              )}
            </div>
          )}

          {step === "choose" && (
            <div className="chooser">
              <button type="button" className="choose-card" onClick={() => setStep("link")}>
                <span className="cc-icon">
                  <Link2 size={18} />
                </span>
                <strong>Paste a page link</strong>
                <span>We open the page and capture the whole thing as one image.</span>
              </button>
              <button type="button" className="choose-card" onClick={() => setStep("image")}>
                <span className="cc-icon">
                  <ImageIcon size={18} />
                </span>
                <strong>Upload a screenshot</strong>
                <span>Design, mockup or exported PDF page — drop the image instead.</span>
              </button>
            </div>
          )}

          {step === "link" && (
            <>
              <div className="field">
                <label htmlFor="page-url">Page link</label>
                <input
                  id="page-url"
                  className="input"
                  placeholder="https://clientsite.com"
                  value={url}
                  autoFocus
                  spellCheck={false}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !busy) void capture();
                  }}
                />
                <span className="hint">Public http(s) links only. Local and internal addresses are refused.</span>
              </div>

              <div className="field">
                <label>Who captures it</label>
                <div className="engine-grid">
                  {ENGINE_UI.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`engine-option${engine === option.id ? " is-selected" : ""}`}
                      onClick={() => setEngine(option.id)}
                    >
                      <span className="engine-radio" />
                      <span className="engine-copy">
                        <strong>
                          {option.label}
                          {option.tier === "third" && <span className="pill pill-ghost">3rd-party</span>}
                          {option.id !== "auto" && unavailable(option.id) && (
                            <span className="pill pill-warn">not configured</span>
                          )}
                        </strong>
                        <span>
                          {option.hint} <em style={{ fontStyle: "normal", color: "var(--faint)" }}>{option.note}</em>
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="field">
                <label>How the client sees it</label>
                <div className="segmented">
                  {MODE_UI.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={mode === option.id ? "is-active" : ""}
                      onClick={() => setMode(option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                <span className="hint">{MODE_UI.find((m) => m.id === mode)?.hint}</span>
              </div>
            </>
          )}

          {step === "image" && !imageData && (
            <div
              className={`dropzone${dragOver ? " is-drag" : ""}`}
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files[0];
                if (file) readFile(file);
              }}
            >
              <ImageIcon size={20} />
              <strong>Drop an image, paste it, or browse</strong>
              <span>PNG, JPEG or WebP · up to 12 MB</span>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) readFile(file);
                }}
              />
            </div>
          )}

          {step === "preview" && preview && (
            <>
              <div className="preview-shot">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={apiUrl(preview)} alt="Page capture preview" />
              </div>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <span className="pill pill-accent">{engineLabel}</span>
                <span className="pill">{mode === "live" && shot ? "live page" : "snapshot"}</span>
                {shot?.width && shot?.height && (
                  <span className="pill">
                    {shot.width}×{shot.height}
                  </span>
                )}
                {shot?.ms ? <span className="pill">{(shot.ms / 1000).toFixed(1)}s</span> : null}
                {shot?.title && <span className="muted tiny truncate grow">{shot.title}</span>}
              </div>
              <div className="row" style={{ gap: 10, alignItems: "flex-start" }}>
                <div className="field grow">
                  <label htmlFor="canvas-name">Canvas name</label>
                  <input
                    id="canvas-name"
                    className="input"
                    value={name}
                    placeholder="Homepage review"
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="field grow">
                  <label htmlFor="canvas-client">Client (optional)</label>
                  <input
                    id="canvas-client"
                    className="input"
                    value={client}
                    placeholder="Bureau Alexandra"
                    onChange={(e) => setClient(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="modal-foot">
          {step === "preview" ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setStep(shot ? "link" : "image");
                setShot(null);
                setImageData(null);
              }}
              disabled={busy}
            >
              <ArrowLeft size={14} />
              Back
            </button>
          ) : step !== "choose" ? (
            <button type="button" className="btn" onClick={() => setStep("choose")} disabled={busy}>
              <ArrowLeft size={14} />
              Back
            </button>
          ) : null}
          <div className="grow" />

          {step === "link" && (
            <button type="button" className="btn btn-primary" onClick={() => void capture()} disabled={busy}>
              {busy ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />}
              {busy ? PROGRESS[engine] || "Capturing…" : "Capture page"}
            </button>
          )}

          {step === "image" && imageData && (
            <button type="button" className="btn btn-primary" onClick={() => void createFromImage()} disabled={busy}>
              {busy ? <span className="spinner" /> : <Check size={14} />}
              {busy ? "Uploading…" : "Create canvas"}
            </button>
          )}

          {step === "preview" && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (imageData ? void createFromImage() : createFromShot())}
              disabled={busy || !name.trim()}
            >
              {busy ? <span className="spinner" /> : <Check size={14} />}
              {busy ? "Creating…" : "Create canvas"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
