"use client";

import React, { useCallback, useEffect, useState } from "react";
import IntakeDesk from "./IntakeDesk";
import VideoStudioView from "./VideoStudioView";
import ArticleSourcesView from "./ArticleSourcesView";
import HistoryView from "./HistoryView";
import { renderSlideToDataUrl } from "@/lib/slideCanvasRenderer";
import type { BroadcastLanguage, BroadcastProject } from "@/lib/types";

type ActiveTab = "create" | "studio" | "article" | "history";

const STORAGE_KEY = "newsslide_ai_projects_v1";

function stripAudioForStorage(project: BroadcastProject): BroadcastProject {
  return {
    ...project,
    // Keep lightweight thumbnail preview only if reasonable size
    uploadedImagePreview:
      project.uploadedImagePreview.length > 600_000 ? "" : project.uploadedImagePreview,
    slides: project.slides.map((s) => ({
      ...s,
      audioBase64: null,
      audioMimeType: null,
      customImageUrl:
        s.customImageUrl && s.customImageUrl.length > 400_000 ? null : s.customImageUrl,
    })),
  };
}

function probeAudioDurationBrowser(base64: string, mimeType: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const timer = setTimeout(() => resolve(0), 4000);
    audio.onloadedmetadata = () => {
      clearTimeout(timer);
      const d = Number.isFinite(audio.duration) ? audio.duration : 0;
      resolve(d);
    };
    audio.onerror = () => {
      clearTimeout(timer);
      resolve(0);
    };
    audio.src = `data:${mimeType};base64,${base64}`;
  });
}

export default function NewsSlideApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("create");
  const [projects, setProjects] = useState<BroadcastProject[]>([]);
  const [activeProject, setActiveProject] = useState<BroadcastProject | null>(null);

  // Generation state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStage, setGenerationStage] = useState(0);
  const [intakeError, setIntakeError] = useState<string | null>(null);

  // Studio synthesis & export state
  const [synthesizingSlideIdx, setSynthesizingSlideIdx] = useState<number | null>(null);
  const [isBatchSynthesizing, setIsBatchSynthesizing] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState("");
  const [isExportingMp4, setIsExportingMp4] = useState(false);
  const [exportProgressText, setExportProgressText] = useState("");
  const [studioError, setStudioError] = useState<string | null>(null);

  // Load saved history from localStorage on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BroadcastProject[];
        if (Array.isArray(parsed)) {
          setProjects(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistProjects = useCallback((nextList: BroadcastProject[]) => {
    setProjects(nextList);
    try {
      const compact = nextList.slice(0, 10).map(stripAudioForStorage);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore quota exceeded
    }
  }, []);

  const handleUpdateActiveProject = useCallback(
    (updater: (prev: BroadcastProject) => BroadcastProject) => {
      setActiveProject((prev) => {
        if (!prev) return prev;
        const updated = updater(prev);
        setProjects((prevList) => {
          const exists = prevList.some((p) => p.id === updated.id);
          const nextList = exists
            ? prevList.map((p) => (p.id === updated.id ? updated : p))
            : [updated, ...prevList];
          try {
            window.localStorage.setItem(
              STORAGE_KEY,
              JSON.stringify(nextList.slice(0, 10).map(stripAudioForStorage))
            );
          } catch {
            // ignore quota exceeded
          }
          return nextList;
        });
        return updated;
      });
    },
    []
  );

  const handleGenerateBriefing = async (payload: {
    imageBase64: string;
    imageMimeType: string;
    prompt: string;
    language: BroadcastLanguage;
    targetMinutes: number;
    voiceId: string;
  }) => {
    setIsGenerating(true);
    setIntakeError(null);
    setGenerationStage(0);

    const t1 = window.setTimeout(() => setGenerationStage(1), 4500);
    const t2 = window.setTimeout(() => setGenerationStage(2), 11000);

    try {
      const res = await fetch("/api/research-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as {
        project?: BroadcastProject;
        error?: string;
      };

      if (!res.ok || !data.project) {
        throw new Error(data.error || "Failed to generate broadcast storyboard.");
      }

      const newProj = data.project;
      setActiveProject(newProj);
      persistProjects([newProj, ...projects.filter((p) => p.id !== newProj.id)]);
      setActiveTab("studio");
    } catch (err) {
      setIntakeError(
        err instanceof Error ? err.message : "An unexpected error occurred."
      );
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      setIsGenerating(false);
    }
  };

  const synthesizeSingleSlideCore = useCallback(
    async (slideIndex: number, text: string, voiceId: string) => {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voiceId }),
      });

      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        provider?: "edge-tts" | "gemini-tts" | "gemini-tts-fallback";
        error?: string;
      };

      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || `Failed to synthesize slide ${slideIndex + 1}.`);
      }

      const mimeType = data.mimeType || "audio/mpeg";
      const realDuration = await probeAudioDurationBrowser(data.audioBase64, mimeType);

      handleUpdateActiveProject((prev) => ({
        ...prev,
        slides: prev.slides.map((sl, i) =>
          i === slideIndex
            ? {
                ...sl,
                audioBase64: data.audioBase64,
                audioMimeType: mimeType,
                audioDurationSec: realDuration > 0.5 ? realDuration : sl.durationSec,
                audioProvider: data.provider || "edge-tts",
              }
            : sl
        ),
      }));
    },
    [handleUpdateActiveProject]
  );

  const handleSynthesizeSlide = async (slideIndex: number, voiceId: string) => {
    if (!activeProject) return;
    const slide = activeProject.slides[slideIndex];
    if (!slide?.narration.trim()) return;

    setSynthesizingSlideIdx(slideIndex);
    setStudioError(null);
    try {
      await synthesizeSingleSlideCore(slideIndex, slide.narration, voiceId);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "Voice synthesis failed.");
    } finally {
      setSynthesizingSlideIdx(null);
    }
  };

  const handleSynthesizeAll = async (voiceId: string) => {
    if (!activeProject) return;
    setIsBatchSynthesizing(true);
    setStudioError(null);
    try {
      const total = activeProject.slides.length;
      for (let i = 0; i < total; i++) {
        const sl = activeProject.slides[i];
        if (!sl.narration.trim()) continue;
        setBatchProgressText(`Voice ${i + 1} / ${total}`);
        await synthesizeSingleSlideCore(i, sl.narration, voiceId);
      }
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Batch Edge TTS synthesis failed."
      );
    } finally {
      setIsBatchSynthesizing(false);
      setBatchProgressText("");
    }
  };

  const handleExportMp4 = async (showCaptions = true) => {
    if (!activeProject) return;
    setIsExportingMp4(true);
    setStudioError(null);
    try {
      const total = activeProject.slides.length;
      const renderedSlides: Array<{
        index: number;
        imageDataUrl: string;
        audioBase64: string | null;
        audioMimeType: string | null;
        durationSec: number;
      }> = [];

      for (let i = 0; i < total; i++) {
        const slide = activeProject.slides[i];
        setExportProgressText(`Rendering frame ${i + 1} / ${total}`);
        const source =
          slide.sourceIndex >= 0 ? activeProject.sources[slide.sourceIndex] || null : null;

        const imageDataUrl = await renderSlideToDataUrl({
          slide,
          totalSlides: total,
          broadcastTitle: activeProject.broadcastTitle,
          source,
          uploadedImagePreview: activeProject.uploadedImagePreview,
          showCaptions,
        });

        renderedSlides.push({
          index: i,
          imageDataUrl,
          audioBase64: slide.audioBase64 || null,
          audioMimeType: slide.audioMimeType || null,
          durationSec: Math.round(slide.audioDurationSec || slide.durationSec || 12),
        });
      }

      setExportProgressText("Encoding MP4 (Python FFmpeg)...");

      const res = await fetch("/api/render-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: activeProject.broadcastTitle,
          slides: renderedSlides,
        }),
      });

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || "Python FFmpeg render failed.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `newsslide-${activeProject.id}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "Failed to export MP4 video.");
    } finally {
      setIsExportingMp4(false);
      setExportProgressText("");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7F9]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-15 max-w-[1400px] items-center justify-between gap-8 px-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("create")}
            className="shrink-0 whitespace-nowrap font-display text-lg font-bold tracking-tight text-slate-900"
          >
            NewsSlide Studio
          </button>

          {/* Zone 2: 4 clean single-line text navigation links */}
          <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab("create")}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors ${
                activeTab === "create"
                  ? "border-b-2 border-[#C81E2B] text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              បង្កើតថ្មី
            </button>

            <button
              type="button"
              disabled={!activeProject}
              onClick={() => activeProject && setActiveTab("studio")}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors disabled:cursor-not-allowed disabled:text-slate-300 ${
                activeTab === "studio"
                  ? "border-b-2 border-[#C81E2B] text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              វីដេអូស្លាយ
            </button>

            <button
              type="button"
              disabled={!activeProject}
              onClick={() => activeProject && setActiveTab("article")}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors disabled:cursor-not-allowed disabled:text-slate-300 ${
                activeTab === "article"
                  ? "border-b-2 border-[#C81E2B] text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              អត្ថបទ និងប្រភព
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`shrink-0 whitespace-nowrap py-1 transition-colors ${
                activeTab === "history"
                  ? "border-b-2 border-[#C81E2B] text-slate-900"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              ប្រវត្តិ ({projects.length})
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            {activeProject && activeTab !== "create" ? (
              <button
                type="button"
                disabled={isExportingMp4 || isBatchSynthesizing}
                onClick={() => handleExportMp4(true)}
                className="shrink-0 whitespace-nowrap rounded-lg bg-[#C81E2B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A91622] disabled:opacity-50"
              >
                {isExportingMp4 ? "Rendering..." : "Export MP4"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab(activeProject ? "studio" : "create")}
                className="shrink-0 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                {activeProject ? "Open Studio" : "New Briefing"}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace Viewport */}
      <main className="flex-1">
        {activeTab === "create" && (
          <IntakeDesk
            isGenerating={isGenerating}
            generationStage={generationStage}
            errorMessage={intakeError}
            onClearError={() => setIntakeError(null)}
            onGenerate={handleGenerateBriefing}
          />
        )}

        {activeTab === "studio" && activeProject && (
          <VideoStudioView
            project={activeProject}
            onUpdateProject={handleUpdateActiveProject}
            onSynthesizeSlide={handleSynthesizeSlide}
            onSynthesizeAll={handleSynthesizeAll}
            onExportMp4={handleExportMp4}
            synthesizingSlideIdx={synthesizingSlideIdx}
            isBatchSynthesizing={isBatchSynthesizing}
            batchProgressText={batchProgressText}
            isExportingMp4={isExportingMp4}
            exportProgressText={exportProgressText}
            studioError={studioError}
            onClearStudioError={() => setStudioError(null)}
          />
        )}

        {activeTab === "article" && activeProject && (
          <ArticleSourcesView project={activeProject} />
        )}

        {activeTab === "history" && (
          <HistoryView
            projects={projects}
            activeProjectId={activeProject?.id || null}
            onSelectProject={(proj) => {
              setActiveProject(proj);
              setActiveTab("studio");
            }}
            onDeleteProject={(id) => {
              const remaining = projects.filter((p) => p.id !== id);
              persistProjects(remaining);
              if (activeProject?.id === id) {
                setActiveProject(remaining[0] || null);
              }
            }}
            onNewProject={() => setActiveTab("create")}
          />
        )}
      </main>
    </div>
  );
}
