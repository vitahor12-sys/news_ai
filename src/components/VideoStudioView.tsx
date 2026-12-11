"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Subtitles,
  Download,
  Loader2,
  Search,
  Upload,
  Globe,
  Check,
  Image as ImageIcon,
  Monitor,
  Camera,
  AlertCircle,
} from "lucide-react";
import {
  VOICE_OPTIONS,
  type BroadcastProject,
  type GroundedSource,
  type SlideItem,
  type SlideVisualMode,
} from "@/lib/types";
import type { WikimediaImageResult } from "@/lib/sourceScraper";

interface VideoStudioViewProps {
  project: BroadcastProject;
  onUpdateProject: (updater: (prev: BroadcastProject) => BroadcastProject) => void;
  onSynthesizeSlide: (slideIndex: number, voiceId: string) => Promise<void>;
  onSynthesizeAll: (voiceId: string) => Promise<void>;
  onExportMp4: (showCaptions: boolean) => Promise<void>;
  synthesizingSlideIdx: number | null;
  isBatchSynthesizing: boolean;
  batchProgressText: string;
  isExportingMp4: boolean;
  exportProgressText: string;
  studioError: string | null;
  onClearStudioError: () => void;
}

function formatTimecode(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function VideoStudioView({
  project,
  onUpdateProject,
  onSynthesizeSlide,
  onSynthesizeAll,
  onExportMp4,
  synthesizingSlideIdx,
  isBatchSynthesizing,
  batchProgressText,
  isExportingMp4,
  exportProgressText,
  studioError,
  onClearStudioError,
}: VideoStudioViewProps) {
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [slideElapsedSec, setSlideElapsedSec] = useState<number>(0);

  // Visual search state inside inspector
  const [photoQuery, setPhotoQuery] = useState<string>("");
  const [photoResults, setPhotoResults] = useState<WikimediaImageResult[]>([]);
  const [isSearchingPhotos, setIsSearchingPhotos] = useState<boolean>(false);
  const [imageLoadFailed, setImageLoadFailed] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const slideUploadRef = useRef<HTMLInputElement | null>(null);

  const slides = project.slides;
  const safeIdx = Math.min(activeIdx, Math.max(slides.length - 1, 0));
  const currentSlide: SlideItem | undefined = slides[safeIdx];

  const currentSource: GroundedSource | null = useMemo(() => {
    if (!currentSlide || currentSlide.sourceIndex < 0) return null;
    return project.sources[currentSlide.sourceIndex] || null;
  }, [currentSlide, project.sources]);

  useEffect(() => {
    setImageLoadFailed(false);
    if (currentSlide) {
      setPhotoQuery(currentSlide.imageSearchQuery || "");
    }
  }, [safeIdx, currentSlide?.imageUrl, currentSlide?.customImageUrl, currentSlide?.visualMode]);

  const slideDurations = useMemo(
    () => slides.map((s) => Math.max(s.audioDurationSec || s.durationSec || 20, 4)),
    [slides]
  );

  const totalDurationSec = useMemo(
    () => slideDurations.reduce((acc, d) => acc + d, 0),
    [slideDurations]
  );

  const elapsedBeforeCurrent = useMemo(
    () => slideDurations.slice(0, safeIdx).reduce((acc, d) => acc + d, 0),
    [slideDurations, safeIdx]
  );

  const voicedCount = useMemo(
    () => slides.filter((s) => Boolean(s.audioBase64)).length,
    [slides]
  );

  const currentSlideDuration = slideDurations[safeIdx] || 20;

  const advanceToSlide = useCallback(
    (nextIndex: number, keepPlaying: boolean) => {
      if (nextIndex >= slides.length) {
        setIsPlaying(false);
        setSlideElapsedSec(0);
        return;
      }
      const clamped = Math.max(0, Math.min(nextIndex, slides.length - 1));
      setActiveIdx(clamped);
      setSlideElapsedSec(0);
      setIsPlaying(keepPlaying);
    },
    [slides.length]
  );

  // Manage synchronized audio or timer playback per slide
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!currentSlide) return;

    if (audioEl) {
      audioEl.pause();
      audioEl.currentTime = 0;
    }

    if (!isPlaying) return;

    // If slide has synthesized Edge TTS / Gemini TTS audio, drive progression from real audio
    if (currentSlide.audioBase64 && audioEl) {
      const dataUrl = `data:${currentSlide.audioMimeType || "audio/mpeg"};base64,${currentSlide.audioBase64}`;
      audioEl.src = dataUrl;
      audioEl.muted = isMuted;
      audioEl.playbackRate = playbackRate;

      const onTimeUpdate = () => {
        setSlideElapsedSec(audioEl.currentTime);
      };
      const onEnded = () => {
        advanceToSlide(safeIdx + 1, true);
      };

      audioEl.addEventListener("timeupdate", onTimeUpdate);
      audioEl.addEventListener("ended", onEnded);

      audioEl.play().catch(() => {
        setIsPlaying(false);
      });

      return () => {
        audioEl.removeEventListener("timeupdate", onTimeUpdate);
        audioEl.removeEventListener("ended", onEnded);
        audioEl.pause();
      };
    }

    // Otherwise run smooth silent timer progression so preview still plays seamlessly
    const startedAt = performance.now() - slideElapsedSec * 1000;
    const targetMs = currentSlideDuration * 1000;
    const timer = window.setInterval(() => {
      const elapsedSec = ((performance.now() - startedAt) * playbackRate) / 1000;
      if (elapsedSec * 1000 >= targetMs) {
        window.clearInterval(timer);
        advanceToSlide(safeIdx + 1, true);
      } else {
        setSlideElapsedSec(elapsedSec);
      }
    }, 120);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, safeIdx, currentSlide?.audioBase64, playbackRate]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
      audioRef.current.playbackRate = playbackRate;
    }
  }, [isMuted, playbackRate]);

  const updateCurrentSlide = (patch: Partial<SlideItem>) => {
    onUpdateProject((prev) => ({
      ...prev,
      slides: prev.slides.map((sl, i) => (i === safeIdx ? { ...sl, ...patch } : sl)),
    }));
  };

  const handleCustomSlideImage = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateCurrentSlide({
          customImageUrl: reader.result,
          imageUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoQuery.trim()) return;
    setIsSearchingPhotos(true);
    try {
      const res = await fetch(`/api/search-images?q=${encodeURIComponent(photoQuery.trim())}`);
      const data = (await res.json()) as { results?: WikimediaImageResult[] };
      setPhotoResults(data.results || []);
    } catch {
      setPhotoResults([]);
    } finally {
      setIsSearchingPhotos(false);
    }
  };

  if (!currentSlide) return null;

  const displayImageSrc =
    currentSlide.customImageUrl ||
    (currentSlide.visualMode === "uploaded_image" && project.uploadedImagePreview
      ? project.uploadedImagePreview
      : currentSlide.imageUrl || currentSource?.imageUrl || project.uploadedImagePreview || "");

  const currentGlobalSec = Math.min(
    elapsedBeforeCurrent + slideElapsedSec,
    totalDurationSec
  );
  const progressPercent =
    totalDurationSec > 0 ? Math.min(100, (currentGlobalSec / totalDurationSec) * 100) : 0;

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-6">
      <audio ref={audioRef} className="hidden" />

      {/* Top Production Summary Strip */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 xl:flex-row xl:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">{slides.length} slides</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatTimecode(totalDurationSec)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{project.sources.length} web sources</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {voicedCount}/{slides.length} voiced
            </span>
          </div>
          <h1 className="mt-1 truncate text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {project.broadcastTitle}
          </h1>
        </div>

        {/* Production Controls: Voice Select + Synthesize All + Export MP4 */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Narrator Voice"
            value={project.voiceId}
            onChange={(e) =>
              onUpdateProject((prev) => ({ ...prev, voiceId: e.target.value }))
            }
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-slate-900 focus:outline-none"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nativeLabel}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isBatchSynthesizing || isExportingMp4}
            onClick={() => onSynthesizeAll(project.voiceId)}
            className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isBatchSynthesizing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C81E2B]" />
                <span>{batchProgressText || "កំពុងបង្កើតសំឡេង..."}</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" />
                <span>បង្កើតសំឡេងគ្រប់ស្លាយ (Edge TTS)</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isExportingMp4 || isBatchSynthesizing}
            onClick={() => onExportMp4(showCaptions)}
            className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#C81E2B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#A91622] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isExportingMp4 ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{exportProgressText || "កំពុងបង្កើត MP4..."}</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Export MP4 (Python FFmpeg)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {studioError && (
        <div
          role="alert"
          className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            <span>{studioError}</span>
          </div>
          <button
            type="button"
            onClick={onClearStudioError}
            className="shrink-0 font-semibold text-red-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 12-Column Studio Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 8 Columns: Broadcast Monitor Stage + Transport + Storyboard Filmstrip */}
        <div className="space-y-4 lg:col-span-8">
          {/* 16:9 Broadcast Video Monitor */}
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0D1117]">
            <div className="relative aspect-video w-full overflow-hidden bg-[#0D1117] select-none">
              {/* Visual Layer */}
              {currentSlide.visualMode === "source_screenshot" && currentSource ? (
                <div className="relative flex h-full w-full items-center justify-center p-5 sm:p-8">
                  {displayImageSrc && !imageLoadFailed && (
                    <img
                      src={displayImageSrc}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full scale-105 object-cover opacity-20 blur-sm"
                    />
                  )}
                  {/* Authentic Browser Source Screenshot Card */}
                  <div
                    className={`relative z-10 flex w-full max-w-[92%] flex-col overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-2xl ${
                      showCaptions ? "mb-14 h-[72%]" : "h-[82%]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-100 px-3 py-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2 rounded bg-white px-2.5 py-1 text-[11px] text-slate-600 ring-1 ring-slate-200">
                        <Globe className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="truncate font-mono">
                          {currentSource.resolvedUrl || currentSource.url}
                        </span>
                      </div>
                      <span className="hidden shrink-0 font-mono text-[10px] font-semibold text-slate-500 sm:inline">
                        {currentSource.domain}
                      </span>
                    </div>

                    <div className="grid flex-1 grid-cols-12 gap-4 overflow-hidden p-4">
                      {displayImageSrc && !imageLoadFailed && (
                        <div className="col-span-5 overflow-hidden rounded-md bg-slate-100">
                          <img
                            src={displayImageSrc}
                            alt={currentSource.title}
                            referrerPolicy="no-referrer"
                            onError={() => setImageLoadFailed(true)}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <div
                        className={`flex flex-col justify-center overflow-hidden ${
                          displayImageSrc && !imageLoadFailed ? "col-span-7" : "col-span-12"
                        }`}
                      >
                        <p className="text-[11px] font-bold text-[#C81E2B]">
                          {currentSource.domain}
                          {currentSource.publishedDate
                            ? ` · ${currentSource.publishedDate.slice(0, 10)}`
                            : ""}
                        </p>
                        <h3 className="mt-1 line-clamp-2 text-sm font-bold text-slate-900 sm:text-lg">
                          {currentSource.title || currentSlide.headline}
                        </h3>
                        <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
                          {currentSource.description || currentSlide.bulletPoints.join(" · ")}
                        </p>
                        {currentSlide.bulletPoints.length > 0 && (
                          <ul className="mt-2 hidden space-y-1 text-xs text-slate-800 sm:block">
                            {currentSlide.bulletPoints.slice(0, 2).map((bp, idx) => (
                              <li key={idx} className="truncate">
                                • {bp}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : displayImageSrc && !imageLoadFailed ? (
                currentSlide.visualMode === "uploaded_image" ? (
                  <div className="relative flex h-full w-full items-center justify-center p-4 sm:p-7">
                    <img
                      src={displayImageSrc}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 h-full w-full scale-105 object-cover opacity-25 blur-sm"
                    />
                    <img
                      src={displayImageSrc}
                      alt={currentSlide.headline}
                      referrerPolicy="no-referrer"
                      onError={() => setImageLoadFailed(true)}
                      className={`relative z-10 max-h-[78%] max-w-[90%] rounded-lg border border-white/15 object-contain shadow-xl ${
                        showCaptions ? "mb-12" : ""
                      }`}
                    />
                  </div>
                ) : (
                  <img
                    key={`${currentSlide.id}-${displayImageSrc}`}
                    src={displayImageSrc}
                    alt={currentSlide.headline}
                    referrerPolicy="no-referrer"
                    onError={() => setImageLoadFailed(true)}
                    className={`h-full w-full object-cover ${isPlaying ? "animate-ken-burns" : ""}`}
                  />
                )
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] to-[#1E293B] p-8 text-center">
                  <ImageIcon className="h-10 w-10 text-slate-600" />
                  <p className="mt-3 max-w-md text-sm font-medium text-slate-300">
                    {currentSlide.headline}
                  </p>
                </div>
              )}

              {/* Top Broadcast Header Overlay */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-[#0D1117]/85 to-transparent px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="h-4 w-1 shrink-0 bg-[#C81E2B]" />
                  <span className="truncate text-xs font-semibold text-white/95">
                    {project.broadcastTitle}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-xs font-medium text-slate-300 tabular-nums">
                  {String(currentSlide.slideNumber).padStart(2, "0")} /{" "}
                  {String(slides.length).padStart(2, "0")}
                </span>
              </div>

              {/* Optional Key Fact Metric Top-Right */}
              {currentSlide.keyStat && (
                <div className="pointer-events-none absolute top-12 right-5 z-20 rounded-md border border-white/15 bg-slate-950/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-xs">
                  {currentSlide.keyStat}
                </div>
              )}

              {/* Bottom Contrast Scrim & Lower-Third Broadcast Bar */}
              {showCaptions && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#0D1117]/95 via-[#0D1117]/75 to-transparent px-5 pt-14 pb-4">
                  <p className="text-[11px] font-semibold text-red-300">
                    {currentSlide.sectionLabel}
                    {currentSource ? ` · ${currentSource.domain}` : ""}
                  </p>
                  <h2 className="mt-1 line-clamp-1 text-base font-bold text-white sm:text-xl">
                    {currentSlide.headline}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-200 sm:text-sm">
                    {currentSlide.caption || currentSlide.narration}
                  </p>
                </div>
              )}

              {/* Bottom Playhead Progress Track */}
              <div className="absolute inset-x-0 bottom-0 z-30 h-1 bg-white/15">
                <div
                  className="h-full bg-[#C81E2B] transition-all duration-150"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {/* Transport & Playback Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#121822] px-4 py-3 text-slate-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => advanceToSlide(safeIdx - 1, isPlaying)}
                  disabled={safeIdx === 0}
                  aria-label="Previous slide"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
                >
                  <SkipBack className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={isPlaying ? "Pause slideshow" : "Play slideshow"}
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-[#C81E2B] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#A91622]"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isPlaying ? "ផ្អាក" : "ចាក់វីដេអូ"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => advanceToSlide(safeIdx + 1, isPlaying)}
                  disabled={safeIdx >= slides.length - 1}
                  aria-label="Next slide"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
                >
                  <SkipForward className="h-4 w-4" />
                </button>

                <span className="ml-2 font-mono text-xs text-slate-300 tabular-nums">
                  {formatTimecode(currentGlobalSec)} / {formatTimecode(totalDurationSec)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPlaybackRate((r) => (r === 1 ? 1.15 : r === 1.15 ? 0.9 : 1))
                  }
                  className="h-8 rounded-md border border-slate-700 px-2.5 font-mono text-xs text-slate-300 tabular-nums transition-colors hover:border-slate-500 hover:text-white"
                >
                  {playbackRate.toFixed(2).replace(/\.00$/, "")}x
                </button>
                <button
                  type="button"
                  onClick={() => setShowCaptions((c) => !c)}
                  aria-label="Toggle captions"
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                    showCaptions
                      ? "border-slate-500 bg-slate-800 text-white"
                      : "border-slate-700 text-slate-400 hover:text-white"
                  }`}
                >
                  <Subtitles className="h-3.5 w-3.5" />
                  <span>CC</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? "Unmute" : "Mute"}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
                >
                  {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal Storyboard Filmstrip */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-700">
                Storyboard Timeline ({slides.length} Slides)
              </h2>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                Slide {String(safeIdx + 1).padStart(2, "0")} selected
              </span>
            </div>

            <div className="flex gap-3 overflow-x-auto pb-2">
              {slides.map((sl, idx) => {
                const isSelected = idx === safeIdx;
                const slSource =
                  sl.sourceIndex >= 0 ? project.sources[sl.sourceIndex] : null;
                const thumb =
                  sl.customImageUrl ||
                  (sl.visualMode === "uploaded_image" && project.uploadedImagePreview
                    ? project.uploadedImagePreview
                    : sl.imageUrl || slSource?.imageUrl || project.uploadedImagePreview);

                return (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => {
                      setActiveIdx(idx);
                      setSlideElapsedSec(0);
                    }}
                    className={`w-44 shrink-0 overflow-hidden rounded-lg border text-left transition-colors ${
                      isSelected
                        ? "border-[#C81E2B] bg-red-50/30 ring-1 ring-[#C81E2B]"
                        : "border-slate-200 bg-white hover:border-slate-400"
                    }`}
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={sl.headline}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <ImageIcon className="h-5 w-5" />
                        </div>
                      )}
                      <span className="absolute top-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                        {String(sl.slideNumber).padStart(2, "0")}
                      </span>
                      <span className="absolute right-1.5 bottom-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-slate-200 tabular-nums">
                        {Math.round(sl.audioDurationSec || sl.durationSec)}s
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="line-clamp-1 text-xs font-semibold text-slate-900">
                        {sl.headline}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {sl.audioBase64 ? "Voice ready" : "Text only"}
                        {" · "}
                        {sl.visualMode === "source_screenshot"
                          ? "Source"
                          : sl.visualMode === "uploaded_image"
                            ? "Upload"
                            : "Photo"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Slide Script & Visual Inspector */}
        <div className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                កែសម្រួលស្លាយទី {String(currentSlide.slideNumber).padStart(2, "0")}
              </h2>
              <p className="text-xs text-slate-500">
                {currentSlide.audioProvider
                  ? `Audio: ${currentSlide.audioProvider}`
                  : "មិនទាន់បង្កើតសំឡេង"}
              </p>
            </div>
            <button
              type="button"
              disabled={synthesizingSlideIdx === safeIdx || isBatchSynthesizing}
              onClick={() => onSynthesizeSlide(safeIdx, project.voiceId)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              {synthesizingSlideIdx === safeIdx ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : currentSlide.audioBase64 ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              <span>{currentSlide.audioBase64 ? "បង្កើតសំឡេងឡើងវិញ" : "បង្កើតសំឡេងស្លាយនេះ"}</span>
            </button>
          </div>

          {/* Slide Visual Layout Mode */}
          <div>
            <span className="block text-xs font-semibold text-slate-700">
              ទម្រង់រូបភាពស្លាយ · Slide Visual Layout
            </span>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: "uploaded_image", label: "រូបដើម", icon: Upload },
                  { id: "source_screenshot", label: "ប្រភពព័ត៌មាន", icon: Monitor },
                  { id: "editorial_photo", label: "រូបភាពពេញ", icon: Camera },
                ] as { id: SlideVisualMode; label: string; icon: React.ComponentType<{ className?: string }> }[]
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateCurrentSlide({ visualMode: m.id })}
                    className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                      currentSlide.visualMode === m.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grounded Source Selector */}
          {project.sources.length > 0 && (
            <div>
              <label
                htmlFor="slide-source-select"
                className="block text-xs font-semibold text-slate-700"
              >
                ប្រភពយោង · Linked Web Source
              </label>
              <select
                id="slide-source-select"
                value={currentSlide.sourceIndex}
                onChange={(e) => {
                  const nextSrcIdx = Number(e.target.value);
                  const src = nextSrcIdx >= 0 ? project.sources[nextSrcIdx] : null;
                  updateCurrentSlide({
                    sourceIndex: nextSrcIdx,
                    imageUrl: src?.imageUrl || currentSlide.imageUrl,
                    customImageUrl: null,
                  });
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
              >
                <option value={-1}>No specific web source</option>
                {project.sources.map((src) => (
                  <option key={src.id} value={src.index}>
                    [{src.index + 1}] {src.domain} — {src.title.slice(0, 48)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Headline & Script Editor */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="slide-headline"
                className="block text-xs font-semibold text-slate-700"
              >
                ចំណងជើងស្លាយ · Headline
              </label>
              <input
                id="slide-headline"
                type="text"
                value={currentSlide.headline}
                onChange={(e) => updateCurrentSlide({ headline: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="slide-narration"
                  className="text-xs font-semibold text-slate-700"
                >
                  អត្ថបទអាន · Spoken Narration
                </label>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {Math.round(currentSlide.audioDurationSec || currentSlide.durationSec)}s
                </span>
              </div>
              <textarea
                id="slide-narration"
                rows={5}
                value={currentSlide.narration}
                onChange={(e) =>
                  updateCurrentSlide({
                    narration: e.target.value,
                    audioBase64: null,
                    audioDurationSec: null,
                  })
                }
                className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm leading-relaxed text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label
                  htmlFor="slide-caption"
                  className="block text-xs font-semibold text-slate-700"
                >
                  អក្សររត់ខាងក្រោម · Caption
                </label>
                <input
                  id="slide-caption"
                  type="text"
                  value={currentSlide.caption}
                  onChange={(e) => updateCurrentSlide({ caption: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="slide-duration"
                  className="block text-xs font-semibold text-slate-700"
                >
                  រយៈពេល (s)
                </label>
                <input
                  id="slide-duration"
                  type="number"
                  min={4}
                  max={60}
                  value={Math.round(currentSlide.durationSec)}
                  onChange={(e) =>
                    updateCurrentSlide({
                      durationSec: Math.min(Math.max(Number(e.target.value) || 15, 4), 60),
                    })
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5 font-mono text-xs text-slate-900 tabular-nums focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Replace Visual: Wikimedia Photo Search + Custom Upload */}
          <div className="border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                ស្វែងរក ឬប្តូររូបភាពស្លាយ
              </span>
              <input
                ref={slideUploadRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleCustomSlideImage(f);
                }}
              />
              <button
                type="button"
                onClick={() => slideUploadRef.current?.click()}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-[#C81E2B]"
              >
                <Upload className="h-3 w-3" />
                Upload Image
              </button>
            </div>

            <form onSubmit={handlePhotoSearch} className="flex gap-1.5">
              <input
                type="text"
                value={photoQuery}
                onChange={(e) => setPhotoQuery(e.target.value)}
                placeholder="Search documentary photos (English)..."
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSearchingPhotos}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                {isSearchingPhotos ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Find
              </button>
            </form>

            {photoResults.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {photoResults.slice(0, 6).map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      updateCurrentSlide({
                        imageUrl: item.proxiedUrl,
                        customImageUrl: null,
                        visualMode:
                          currentSlide.visualMode === "uploaded_image"
                            ? "editorial_photo"
                            : currentSlide.visualMode,
                      })
                    }
                    title={item.title}
                    className="group aspect-video overflow-hidden rounded-md border border-slate-200 bg-slate-100 hover:border-[#C81E2B]"
                  >
                    <img
                      src={item.proxiedUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
