"use client";

import React, { useState } from "react";
import { Copy, Check, Download, ExternalLink, Globe, FileText } from "lucide-react";
import type { BroadcastProject } from "@/lib/types";

interface ArticleSourcesViewProps {
  project: BroadcastProject;
}

export default function ArticleSourcesView({ project }: ArticleSourcesViewProps) {
  const [copied, setCopied] = useState(false);

  const totalWords = project.slides.reduce(
    (sum, s) => sum + s.narration.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  const totalSec = project.slides.reduce(
    (sum, s) => sum + Math.round(s.audioDurationSec || s.durationSec),
    0
  );

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(project.fullArticle);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownloadMarkdown = () => {
    const sourceLines = project.sources
      .map((src, i) => `${i + 1}. [${src.title}](${src.resolvedUrl || src.url}) — ${src.domain}`)
      .join("\n");

    const md = [
      `# ${project.broadcastTitle}`,
      "",
      `> ${project.executiveSummary}`,
      "",
      project.fullArticle,
      "",
      "---",
      "## Slide-by-Slide Narration Script",
      "",
      ...project.slides.map(
        (sl) =>
          `### Slide ${sl.slideNumber}: ${sl.headline} (${sl.durationSec}s)\n\n${sl.narration}\n`
      ),
      "---",
      "## Sources",
      "",
      sourceLines || "Synthesized from uploaded image and live research.",
    ].join("\n");

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.id}-script.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Left: Editorial 5-Minute Script Article */}
        <article className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>អត្ថបទពេញលេញ</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatDuration(totalSec)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{project.slides.length} slides</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{totalWords} words</span>
              </div>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {project.broadcastTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "បានចម្លង" : "ចម្លងអត្ថបទ"}
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                ទាញយក .MD
              </button>
            </div>
          </div>

          {project.executiveSummary && (
            <p className="mt-6 rounded-lg border border-slate-200 bg-white p-5 text-[15px] leading-relaxed font-medium text-slate-700">
              {project.executiveSummary}
            </p>
          )}

          {/* Cohesive Full Broadcast Script */}
          <div className="mt-6 space-y-5 rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-xs font-semibold text-slate-500">
              <FileText className="h-4 w-4 text-slate-400" />
              <span>អត្ថបទសម្រាប់អានផ្សាយ · Complete Narration Script</span>
            </div>

            {project.slides.map((slide) => (
              <section key={slide.id} className="space-y-2 border-b border-slate-100 pb-5 last:border-none last:pb-0">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    {String(slide.slideNumber).padStart(2, "0")}. {slide.headline}
                  </h2>
                  <span className="shrink-0 font-mono text-xs text-slate-400 tabular-nums">
                    {Math.round(slide.audioDurationSec || slide.durationSec)}s
                  </span>
                </div>
                <p className="text-[15px] leading-[1.85] text-slate-700">{slide.narration}</p>
              </section>
            ))}
          </div>
        </article>

        {/* Right: Grounded News Sources & Search Queries */}
        <aside className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-base font-semibold text-slate-900">
                ប្រភពព័ត៌មានដែល AI បានស្វែងរក ({project.sources.length})
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                ប្រភពពិតប្រាកដពី Google Search Grounding ប្រើសម្រាប់សំយោគអត្ថបទ និងទាញរូបភាពស្លាយ
              </p>
            </div>

            {project.sources.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                មិនមានប្រភពគេហទំព័រភ្ជាប់មកជាមួយទេ អត្ថបទត្រូវបានបង្កើតពីរូបភាពដើម។
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {project.sources.map((src) => (
                  <a
                    key={src.id}
                    href={src.resolvedUrl || src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex gap-4 py-4 transition-colors first:pt-1 last:pb-1 hover:bg-slate-50/70"
                  >
                    <div className="h-16 w-24 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                      {src.imageUrl ? (
                        <img
                          src={src.imageUrl}
                          alt={src.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-400">
                          <Globe className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="truncate font-medium text-slate-700">{src.domain}</span>
                        {src.publishedDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] tabular-nums">
                              {src.publishedDate.slice(0, 10)}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-[#C81E2B]">
                        {src.title}
                      </h3>
                      {src.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                          {src.description}
                        </p>
                      )}
                    </div>
                    <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-slate-700" />
                  </a>
                ))}
              </div>
            )}

            {project.searchQueries.length > 0 && (
              <div className="mt-6 border-t border-slate-100 pt-4">
                <p className="text-xs font-semibold text-slate-700">
                  ពាក្យគន្លឹះស្វែងរក · Search Queries Used
                </p>
                <div className="mt-2 space-y-1 text-xs text-slate-500">
                  {project.searchQueries.map((q, idx) => (
                    <p key={idx} className="truncate">
                      {idx + 1}. {q}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
