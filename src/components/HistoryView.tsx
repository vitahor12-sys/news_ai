"use client";

import React from "react";
import { Trash2, ArrowUpRight, Plus } from "lucide-react";
import type { BroadcastProject } from "@/lib/types";

interface HistoryViewProps {
  projects: BroadcastProject[];
  activeProjectId: string | null;
  onSelectProject: (project: BroadcastProject) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
}

export default function HistoryView({
  projects,
  activeProjectId,
  onSelectProject,
  onDeleteProject,
  onNewProject,
}: HistoryViewProps) {
  return (
    <div className="mx-auto max-w-[1100px] px-6 py-8">
      <div className="mb-6 flex items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ប្រវត្តិអត្ថបទ និងវីដេអូស្លាយ
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            គម្រោងដែលបានរក្សាទុកក្នុងកម្មវិធីរុករករបស់អ្នក · Saved Broadcast Projects
          </p>
        </div>
        <button
          type="button"
          onClick={onNewProject}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#C81E2B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A91622]"
        >
          <Plus className="h-3.5 w-3.5" />
          បង្កើតថ្មី
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-900">មិនទាន់មានគម្រោងរក្សាទុកនៅឡើយទេ</p>
          <p className="mt-1.5 text-sm text-slate-500">
            បញ្ចូលរូបភាព ឬ Screenshot ដំបូងរបស់អ្នក ដើម្បីឱ្យ AI បង្កើតអត្ថបទ ៥ នាទី និងវីដេអូស្លាយ។
          </p>
          <button
            type="button"
            onClick={onNewProject}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
          >
            ចាប់ផ្តើមបង្កើតដំបូង · Start First Briefing
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {projects.map((proj) => {
            const isCurrent = proj.id === activeProjectId;
            const dateStr = new Date(proj.createdAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
            return (
              <div
                key={proj.id}
                className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="h-16 w-28 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-900">
                    {proj.uploadedImagePreview || proj.slides[0]?.imageUrl ? (
                      <img
                        src={proj.uploadedImagePreview || proj.slides[0]?.imageUrl || ""}
                        alt={proj.broadcastTitle}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">{dateStr}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{proj.slides.length} slides</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{proj.sources.length} sources</span>
                      {isCurrent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#C81E2B]">Active</span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 truncate text-base font-semibold text-slate-900">
                      {proj.broadcastTitle}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{proj.userPrompt}</p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectProject(proj)}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100"
                  >
                    បើកក្នុង Studio
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(proj.id)}
                    aria-label="Delete project"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
