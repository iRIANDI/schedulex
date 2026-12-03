"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/components/ui/toast";
import {
  Brain,
  Sparkles,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { getSkillIndex } from "@/lib/skills-index";
import { EDUCATION_STAGES, type EducationStage } from "@/lib/quiz-meta";

interface AdminQuestionRow {
  id: string;
  skill_slug: string;
  education_stage: EducationStage;
  difficulty_level: number;
  required_plan: string;
  locale: string;
  question_text: string;
  options: string[];
  correct_index: number;
  explanation: string;
  curriculum_tag: string;
  source: string;
}

export function QuizBankControlPanel({ locale }: { locale: string }) {
  const isId = locale === "id";
  const allSkills = getSkillIndex(isId ? "id" : "en");

  const [skillSlug, setSkillSlug] = useState(allSkills[0]?.slug || "mathematics-tutor");
  const [stage, setStage] = useState<EducationStage>("sd_atas");
  const [level, setLevel] = useState<number>(1);
  const [genCount, setGenCount] = useState<number>(5);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [creating, setCreating] = useState(false);
  const tt = useTranslations("toast");
  // Errors stay inline near the form and are announced as Ledger Toasts; successes are toasts only
  const [feedback, setFeedbackState] = useState<{ ok: boolean; msg: string } | null>(null);
  const setFeedback = useCallback((f: { ok: boolean; msg: string } | null) => {
    if (!f || f.ok) {
      setFeedbackState(null);
      if (f?.ok) notify.updated(f.msg);
      return;
    }
    setFeedbackState(f);
    notify.error(f.msg, { id: "quizbank-error" });
  }, []);

  const [totalCount, setTotalCount] = useState(0);
  const [items, setItems] = useState<AdminQuestionRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  // Manual question form
  const [showManual, setShowManual] = useState(false);
  const [qText, setQText] = useState("");
  const [opt0, setOpt0] = useState("");
  const [opt1, setOpt1] = useState("");
  const [opt2, setOpt2] = useState("");
  const [opt3, setOpt3] = useState("");
  const [correctIdx, setCorrectIdx] = useState(0);
  const [explanation, setExplanation] = useState("");

  const fetchQuestions = useCallback(
    async (cursor?: string, filterSkill?: string, filterStage?: string) => {
      if (!cursor) setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "20" });
        if (filterSkill) params.set("skillSlug", filterSkill);
        if (filterStage) params.set("stage", filterStage);
        if (cursor) params.set("cursor", cursor);
        const res = await fetch(`/api/admin/quiz-bank?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (res.ok && json.ok) {
          setTotalCount(json.totalCount ?? 0);
          setItems((prev) => (cursor ? [...prev, ...(json.items ?? [])] : json.items ?? []));
          setHasMore(Boolean(json.hasMore));
          setNextCursor(json.nextCursor ?? null);
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchQuestions();
  }, [fetchQuestions]);

  const handleGenerateAi = async () => {
    setGenerating(true);
    setFeedback(null);
    notify.progress(tt("quizGenerating"), { id: "quizbank-gen" });
    try {
      const selectedSkill = allSkills.find((s) => s.slug === skillSlug);
      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillSlug,
          activityTitle: selectedSkill?.title || skillSlug,
          educationStage: stage,
          difficultyLevel: level,
          count: genCount,
          locale: isId ? "id" : "en",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        notify.dismiss("quizbank-gen");
        setFeedback({ ok: false, msg: json.error || tt("saveFailed") });
        return;
      }
      notify.created(tt("quizGenerated", { count: json.count }), {
        id: "quizbank-gen",
        description: `${selectedSkill?.title || skillSlug}, ${stage.toUpperCase()}, Lv ${level}, ${json.providerUsed}`,
      });
      await fetchQuestions();
    } catch {
      notify.dismiss("quizbank-gen");
      setFeedback({ ok: false, msg: tt("networkError") });
    } finally {
      setGenerating(false);
    }
  };

  const handleCreateManual = async () => {
    if (!qText.trim() || !opt0.trim() || !opt1.trim() || !opt2.trim() || !opt3.trim()) {
      setFeedback({ ok: false, msg: isId ? "Isi pertanyaan dan keempat pilihan jawaban" : "Fill in the question and all four options" });
      return;
    }
    setCreating(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/quiz-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          skillSlug,
          educationStage: stage,
          difficultyLevel: level,
          locale: isId ? "id" : "en",
          questionText: qText,
          options: [opt0, opt1, opt2, opt3],
          correctIndex: correctIdx,
          explanation,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setFeedback({ ok: false, msg: json.error || "Gagal menyimpan soal manual." });
        return;
      }
      notify.created(tt("questionCreated"), { description: qText.slice(0, 80) });
      setQText("");
      setOpt0("");
      setOpt1("");
      setOpt2("");
      setOpt3("");
      setExplanation("");
      setShowManual(false);
      await fetchQuestions();
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/admin/quiz-bank?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      const removed = items.find((x) => x.id === id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      setTotalCount((c) => Math.max(0, c - 1));
      notify.deleted(tt("questionDeleted"), { description: removed?.question_text.slice(0, 80) });
    } else {
      notify.error(tt("deleteFailed"), { onRetry: () => handleDelete(id) });
    }
  };

  return (
    <div className="space-y-5">
      {/* On-Demand AI Generator Studio */}
      <div className="space-y-4 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--phase-0-border)] bg-[var(--phase-0-tint)] text-[var(--phase-0-accent)]">
              <Brain className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-foreground">
                {isId
                  ? "Studio Bank Soal AI · 37 Human Skill Tree (TK → Kerja)"
                  : "AI Question Bank Studio · 37 Human Skill Tree (Pre-K → Career)"}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isId
                  ? "Tidak perlu diisi semua di awal — isi kapan saja on-demand dengan AI (Free LLMAPI aktif) sesuai jenjang umur dan level paket (Lv 1–2 Gratis, Lv 3–5 Scholar, Lv 6–10 Pro)."
                  : "Populate lazily on demand with your active AI provider across every education stage and SaaS tier level."}
              </p>
            </div>
          </div>
          <span className="rounded-[7px] border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] px-3 py-1 font-mono text-xs font-bold text-[var(--phase-2-accent)]">
            {totalCount} {isId ? "Soal ULID Aktif" : "Active ULID Questions"}
          </span>
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-[9px] border px-3.5 py-2.5 text-xs font-medium ${
              feedback.ok
                ? "border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] text-[var(--phase-2-accent)]"
                : "border-destructive/40 bg-destructive/10 text-destructive"
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{feedback.msg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-foreground">Disiplin Pohon Skill (37)</span>
            <select
              value={skillSlug}
              onChange={(e) => setSkillSlug(e.target.value)}
              className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
            >
              {allSkills.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.phase} · {s.title}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-foreground">Jenjang Umur & Kurikulum</span>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value as EducationStage)}
              className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
            >
              {EDUCATION_STAGES.map((st) => (
                <option key={st.id} value={st.id}>
                  {isId ? st.labelId : st.labelEn}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-foreground">Level Kesulitan (Paket)</span>
            <select
              value={level}
              onChange={(e) => setLevel(Number(e.target.value))}
              className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => (
                <option key={lv} value={lv}>
                  Level {lv} — {lv <= 2 ? "GRATIS" : lv <= 5 ? "SCHOLAR" : "MASTERY PRO"}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-semibold text-foreground">Jumlah Soal Sekali Generate</span>
            <select
              value={genCount}
              onChange={(e) => setGenCount(Number(e.target.value))}
              className="w-full rounded-[8px] border border-border bg-background px-2.5 py-2 text-xs text-foreground"
            >
              {[3, 5, 8, 10].map((c) => (
                <option key={c} value={c}>
                  {c} Soal Pilihan Ganda
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ActionButton
            loading={generating}
            onClick={handleGenerateAi}
            icon={<Sparkles className="h-3.5 w-3.5" />}
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--phase-0-accent)] px-4 py-2 text-xs font-bold text-[var(--phase-on-accent)] hover:opacity-90"
          >
            {generating ? "AI Sedang Membuat Soal..." : `Generate ${genCount} Soal via AI Sekarang`}
          </ActionButton>
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-secondary px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Soal Manual
          </button>
          <button
            type="button"
            onClick={() => void fetchQuestions(undefined, skillSlug, stage)}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-background px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Filter Pilihan Ini
          </button>
          <button
            type="button"
            onClick={() => void fetchQuestions()}
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-background px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tampilkan Semua
          </button>
        </div>

        {showManual && (
          <div className="space-y-3 rounded-[10px] border border-border bg-background p-4">
            <p className="text-xs font-bold text-foreground">Input Soal Manual Pilihan Ganda</p>
            <textarea
              value={qText}
              onChange={(e) => setQText(e.target.value)}
              rows={2}
              placeholder="Tulis pertanyaan kurikulum..."
              className="w-full rounded-[8px] border border-border bg-secondary/30 p-2.5 text-xs"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input value={opt0} onChange={(e) => setOpt0(e.target.value)} placeholder="Opsi A" className="rounded-[7px] border border-border bg-background px-3 py-1.5 text-xs" />
              <input value={opt1} onChange={(e) => setOpt1(e.target.value)} placeholder="Opsi B" className="rounded-[7px] border border-border bg-background px-3 py-1.5 text-xs" />
              <input value={opt2} onChange={(e) => setOpt2(e.target.value)} placeholder="Opsi C" className="rounded-[7px] border border-border bg-background px-3 py-1.5 text-xs" />
              <input value={opt3} onChange={(e) => setOpt3(e.target.value)} placeholder="Opsi D" className="rounded-[7px] border border-border bg-background px-3 py-1.5 text-xs" />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={correctIdx}
                onChange={(e) => setCorrectIdx(Number(e.target.value))}
                className="rounded-[7px] border border-border bg-background px-2.5 py-1.5 text-xs"
              >
                <option value={0}>Jawaban Benar: A</option>
                <option value={1}>Jawaban Benar: B</option>
                <option value={2}>Jawaban Benar: C</option>
                <option value={3}>Jawaban Benar: D</option>
              </select>
              <input
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Penjelasan jawaban singkat..."
                className="rounded-[7px] border border-border bg-background px-3 py-1.5 text-xs sm:col-span-2"
              />
            </div>
            <ActionButton
              loading={creating}
              onClick={handleCreateManual}
              className="rounded-[8px] bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
            >
              Simpan Soal ke Bank ULID
            </ActionButton>
          </div>
        )}
      </div>

      {/* Question List (O(1) Cursor) */}
      <div className="space-y-3 rounded-[12px] border border-[var(--node-border)] bg-[var(--node-surface)] p-5">
        <h3 className="text-sm font-bold text-foreground">
          Daftar Bank Soal Tersimpan (O(1) Cursor ULID)
        </h3>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat soal...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-[9px] border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
            Belum ada soal untuk filter ini. Klik <strong>Generate Soal via AI Sekarang</strong> di atas!
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-[10px] border border-border bg-background p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-[5px] bg-[var(--phase-0-tint)] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[var(--phase-0-accent)]">
                      {item.skill_slug}
                    </span>
                    <span className="rounded-[5px] border border-border bg-secondary px-2 py-0.5 text-[10.5px] font-semibold uppercase">
                      {item.education_stage} · Lv.{item.difficulty_level}
                    </span>
                    <span className="rounded-[5px] border border-border px-2 py-0.5 text-[10.5px] uppercase text-muted-foreground">
                      {item.required_plan} · {item.source}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="rounded-[6px] p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    title="Hapus soal"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 font-semibold text-foreground">{item.question_text}</p>
                <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {(Array.isArray(item.options) ? item.options : []).map((o, idx) => (
                    <div
                      key={idx}
                      className={`rounded-[6px] px-2.5 py-1 text-[11px] ${
                        idx === item.correct_index
                          ? "border border-[var(--phase-2-border)] bg-[var(--phase-2-tint)] font-semibold text-[var(--phase-2-accent)]"
                          : "bg-secondary/40 text-muted-foreground"
                      }`}
                    >
                      {["A", "B", "C", "D"][idx]}. {o}
                    </div>
                  ))}
                </div>
                {item.explanation && (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    <strong>Pembahasan:</strong> {item.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {hasMore && nextCursor && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => void fetchQuestions(nextCursor)}
              className="rounded-[8px] border border-border bg-secondary px-4 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
            >
              Muat Soal Berikutnya (O(1) Cursor)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
