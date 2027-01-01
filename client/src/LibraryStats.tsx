import { useQuery } from "@tanstack/react-query"; import { api } from "./api"; export default function LibraryStats() { const stats = useQuery({
    queryKey: ["public-library-stats"], queryFn: () => api.getPublicLibraryStats({}), staleTime: 5 * 60 * 1000, });
  if (stats.isPending || stats.error || !stats.data) return null; const data = stats.data; if (data.examCount === 0) return null;
  const format = (value: number) => value.toLocaleString("vi-VN"); const byline = data.byType .map((item) => `${format(item.examCount)} đề ${item.examType}`)
    .join(" · "); return <section className="library-stats" aria-label="Thư viện đề thi">
    <h2>Thư viện đề thi</h2>
    <div className="library-stats-grid">
      <article className="library-stats-card">
        <span className="library-stats-num">{format(data.examCount)}</span>
        <span className="library-stats-label">đề thi</span>
      </article>
      <article className="library-stats-card">
        <span className="library-stats-num">{format(data.questionCount)}</span>
        <span className="library-stats-label">câu hỏi</span>
      </article>
      <article className="library-stats-card">
        <span className="library-stats-num">{format(data.fullyExplainedExamCount)}</span>
        <span className="library-stats-label">đề có hướng dẫn giải chi tiết</span>
      </article>
      <article className="library-stats-card">
        <span className="library-stats-num">{format(data.bankQuestionCount)}</span>
        <span className="library-stats-label">câu hỏi trong ngân hàng đề</span>
      </article>
    </div>
    {byline ? <p className="library-stats-byline">Trong đó: {byline}.</p> : null}
  </section>; }
