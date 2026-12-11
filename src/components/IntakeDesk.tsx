"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ImagePlus,
  Upload,
  X,
  ArrowRight,
  Loader2,
  Clipboard,
  Check,
  AlertCircle,
} from "lucide-react";
import {
  SAMPLE_PRESETS,
  VOICE_OPTIONS,
  type BroadcastLanguage,
  type SamplePreset,
} from "@/lib/types";

interface IntakeDeskProps {
  isGenerating: boolean;
  generationStage: number;
  errorMessage: string | null;
  onClearError: () => void;
  onGenerate: (payload: {
    imageBase64: string;
    imageMimeType: string;
    prompt: string;
    language: BroadcastLanguage;
    targetMinutes: number;
    voiceId: string;
  }) => Promise<void>;
}

const GENERATION_STAGES = [
  {
    title: "វិភាគរូបភាព និងស្វែងរកព័ត៌មានថ្ងៃនេះ",
    subtitle: "Analyzing uploaded screenshot and searching live news sources via Gemini",
  },
  {
    title: "និពន្ធអត្ថបទ ៥ នាទី និងបែងចែកស្លាយ",
    subtitle: "Synthesizing multi-source 5-minute broadcast script and timed storyboard",
  },
  {
    title: "ទាញយករូបភាពប្រភព និងកាតព័ត៌មាន",
    subtitle: "Extracting source screenshots, article metadata, and matching documentary photos",
  },
];

export default function IntakeDesk({
  isGenerating,
  generationStage,
  errorMessage,
  onClearError,
  onGenerate,
}: IntakeDeskProps) {
  const [imagePreview, setImagePreview] = useState<string>("");
  const [imageMimeType, setImageMimeType] = useState<string>("image/jpeg");
  const [imageName, setImageName] = useState<string>("");
  const [prompt, setPrompt] = useState<string>("");
  const [language, setLanguage] = useState<BroadcastLanguage>("km");
  const [targetMinutes, setTargetMinutes] = useState<number>(5);
  const [voiceId, setVoiceId] = useState<string>("km-KH-SreymomNeural");
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [loadingPresetId, setLoadingPresetId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const readFileAsDataUrl = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) return;
      onClearError();
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== "string") return;
        const rawDataUrl = reader.result;
        const img = new Image();
        img.onload = () => {
          const maxDim = 1600;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
          const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
          const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, targetW, targetH);
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const compressed = canvas.toDataURL("image/jpeg", 0.86);
            setImagePreview(compressed);
            setImageMimeType("image/jpeg");
            setImageName(file.name || "pasted-screenshot.jpg");
            return;
          }
          setImagePreview(rawDataUrl);
          setImageMimeType(file.type || "image/jpeg");
          setImageName(file.name || "pasted-screenshot.png");
        };
        img.onerror = () => {
          setImagePreview(rawDataUrl);
          setImageMimeType(file.type || "image/jpeg");
          setImageName(file.name || "pasted-screenshot.png");
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    },
    [onClearError]
  );

  // Allow Ctrl+V / Cmd+V screenshot pasting directly from clipboard
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            readFileAsDataUrl(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [readFileAsDataUrl]);

  const handleLanguageChange = (nextLang: BroadcastLanguage) => {
    setLanguage(nextLang);
    if (nextLang === "en" && voiceId.startsWith("km-")) {
      setVoiceId("en-US-AriaNeural");
    } else if (nextLang !== "en" && voiceId.startsWith("en-")) {
      setVoiceId("km-KH-SreymomNeural");
    }
  };

  const handleLoadPreset = async (preset: SamplePreset) => {
    setLoadingPresetId(preset.id);
    onClearError();
    try {
      const res = await fetch(preset.imagePath);
      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Could not read sample image."));
        reader.readAsDataURL(blob);
      });
      setImagePreview(dataUrl);
      setImageMimeType(blob.type || "image/jpeg");
      setImageName(`${preset.id}.jpg`);
      setPrompt(language === "en" ? preset.promptEn : preset.promptKm);
    } catch {
      // ignore preset read error
    } finally {
      setLoadingPresetId(null);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readFileAsDataUrl(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imagePreview && !prompt.trim()) return;
    await onGenerate({
      imageBase64: imagePreview,
      imageMimeType,
      prompt: prompt.trim(),
      language,
      targetMinutes,
      voiceId,
    });
  };

  const canSubmit = Boolean((imagePreview || prompt.trim()) && !isGenerating);

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-8">
      {/* Studio Page Lead */}
      <div className="mb-8 max-w-3xl">
        <p className="text-xs font-medium text-slate-500">
          AI Newsroom Intake · ស្វែងរកព័ត៌មានថ្ងៃនេះ · និពន្ធអត្ថបទ ៥ នាទី · Edge TTS & Python MP4
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          ប្រែក្លាយរូបភាព ឬ Screenshot ទៅជាវីដេអូស្លាយព័ត៌មាន
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed text-slate-600">
          បញ្ចូលរូបភាពអត្ថបទ ការព្យាករណ៍អាកាសធាតុ ឬរូបថតអេក្រង់ព័ត៌មានណាមួយ រួចបញ្ជាក់ការស្នើសុំបន្ថែម។
          ប្រព័ន្ធនឹងភ្ជាប់ AI ស្វែងរកព័ត៌មានថ្ងៃនេះពីប្រភពផ្សេងៗ និពន្ធជាអត្ថបទរយៈពេល ៥ នាទី រៀបចំរូបភាពស្លាយ
          និងបញ្ចូលសំឡេងអាន Edge TTS ជាវីដេអូ MP4។
        </p>
      </div>

      {/* Main 2-Column Balanced Studio Split */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12"
      >
        {/* Left Column: Image / Screenshot Uploader */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <div>
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  ១. បញ្ចូលរូបភាព ឬ Screenshot ប្រភព
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  អាចទាញដាក់ ចុចជ្រើសរើស ឬចុច Ctrl+V ដើម្បីបិទភ្ជាប់ Screenshot ភ្លាមៗ
                </p>
              </div>
              {imagePreview && (
                <button
                  type="button"
                  onClick={() => {
                    setImagePreview("");
                    setImageName("");
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  <X className="h-3.5 w-3.5" />
                  លុបរូប
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readFileAsDataUrl(f);
              }}
            />

            {imagePreview ? (
              <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-[#0D1117]">
                <div className="aspect-video w-full overflow-hidden">
                  <img
                    src={imagePreview}
                    alt="Uploaded source preview"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between border-t border-slate-800 bg-[#111827] px-4 py-2.5 text-xs text-slate-300">
                  <span className="truncate font-mono">{imageName || "source-image"}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 whitespace-nowrap font-medium text-white underline-offset-4 hover:underline"
                  >
                    ប្តូររូបភាព
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`flex aspect-video cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 text-center transition-colors ${
                  isDragging
                    ? "border-[#C81E2B] bg-red-50/40"
                    : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"
                }`}
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="mt-4 text-sm font-semibold text-slate-900">
                  ចុចដើម្បីជ្រើសរើសរូបភាព ឬទាញទម្លាក់ទីនេះ
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  PNG, JPG, WebP · Screenshot ពីគេហទំព័រអាកាសធាតុ ព័ត៌មាន ឬអត្ថបទ
                </p>
                <div className="mt-4 flex items-center gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Upload className="h-3.5 w-3.5" /> Browse File
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clipboard className="h-3.5 w-3.5" /> Ctrl+V Paste
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Quick-Try Sample Editorial Presets */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="mb-3 text-xs font-medium text-slate-500">
              ឬសាកល្បងជាមួយឧទាហរណ៍រហ័ស (Quick Demo Samples)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {SAMPLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isGenerating || loadingPresetId === preset.id}
                  onClick={() => handleLoadPreset(preset)}
                  className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white text-left transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                >
                  <div className="aspect-video w-full overflow-hidden bg-slate-900">
                    <img
                      src={preset.imagePath}
                      alt={preset.titleEn}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-slate-500">{preset.category}</p>
                    <p className="mt-0.5 line-clamp-1 text-xs font-semibold text-slate-900">
                      {preset.titleKm}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Instructions & Broadcast Production Config */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-6">
          <div className="space-y-5">
            <div>
              <label
                htmlFor="briefing-prompt"
                className="block text-base font-semibold text-slate-900"
              >
                ២. ប្រអប់បំពេញការស្នើសុំ ឬពន្យល់បន្ថែម
              </label>
              <p className="mt-0.5 text-xs text-slate-500">
                ប្រាប់ AI ពីអ្វីដែលអ្នកចង់ឱ្យស្រាវជ្រាវបន្ថែម វិភាគ និងរៀបរាប់នៅក្នុងអត្ថបទ ៥ នាទី
              </p>
              <textarea
                id="briefing-prompt"
                rows={5}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  onClearError();
                }}
                placeholder="ឧទាហរណ៍៖ សូមរៀបរាប់លម្អិតអំពីអាកាសធាតុថ្ងៃនេះនៅកម្ពុជា សីតុណ្ហភាព លទ្ធភាពភ្លៀងធ្លាក់តាមខេត្ត និងការណែនាំសម្រាប់ការធ្វើដំណើរ..."
                className="mt-3 w-full resize-y rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Output Language & Duration Controls */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  ភាសាអត្ថបទ · Script Language
                </span>
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      { id: "km", label: "ភាសាខ្មែរ" },
                      { id: "en", label: "English" },
                      { id: "bilingual", label: "ខ្មែរ + EN" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleLanguageChange(opt.id)}
                      className={`whitespace-nowrap rounded-md px-2.5 py-2 text-xs font-medium transition-colors ${
                        language === opt.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  រយៈពេលវីដេអូ · Target Duration
                </span>
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                  {[3, 5, 7].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setTargetMinutes(mins)}
                      className={`whitespace-nowrap rounded-md px-2.5 py-2 font-mono text-xs font-medium tabular-nums transition-colors ${
                        targetMinutes === mins
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {mins} min
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Edge TTS Voice Selector */}
            <div>
              <label
                htmlFor="voice-select"
                className="block text-xs font-semibold text-slate-700"
              >
                សំឡេងអ្នកអានព័ត៌មាន · Edge TTS / Gemini Voice
              </label>
              <select
                id="voice-select"
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            {/* Live Progress or Error Feedback */}
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div>
                  <p className="font-semibold">មិនអាចដំណើរការបានទេ · Generation Error</p>
                  <p className="mt-0.5 text-xs text-red-700">{errorMessage}</p>
                </div>
              </div>
            )}

            {isGenerating && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                {GENERATION_STAGES.map((stage, idx) => {
                  const isDone = generationStage > idx;
                  const isCurrent = generationStage === idx;
                  return (
                    <div key={stage.title} className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                        {isDone ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : isCurrent ? (
                          <Loader2 className="h-4 w-4 animate-spin text-[#C81E2B]" />
                        ) : (
                          <span className="font-mono text-xs text-slate-400">0{idx + 1}</span>
                        )}
                      </div>
                      <div>
                        <p
                          className={`text-xs font-semibold ${
                            isCurrent
                              ? "text-slate-900"
                              : isDone
                                ? "text-slate-700"
                                : "text-slate-400"
                          }`}
                        >
                          {stage.title}
                        </p>
                        <p className="text-[11px] text-slate-500">{stage.subtitle}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Primary Action Button */}
          <div className="mt-6 border-t border-slate-100 pt-5">
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#C81E2B] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#A91622] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>កំពុងស្វែងរកព័ត៌មាន និងនិពន្ធអត្ថបទ {targetMinutes} នាទី...</span>
                </>
              ) : (
                <>
                  <span>ស្រាវជ្រាវ និងបង្កើតវីដេអូស្លាយ ({targetMinutes} នាទី)</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
            <p className="mt-2.5 text-center text-xs text-slate-500">
              ភ្ជាប់ Google Search Grounding · Edge TTS Neural Voice · Python FFmpeg HD MP4
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
