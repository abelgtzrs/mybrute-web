import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../useApi";

/** Every news post, newest first (opening the page marks them read). Admins can post and delete here. */
export function NewsPage() {
  const { user } = useAuth();
  const { data, error, reload } = useApi(() => api.news(), []);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const admin = user?.role === "admin";
  const post = async (e: FormEvent) => {
    e.preventDefault(); setFormError(null);
    try { await api.postNews(title, body); setTitle(""); setBody(""); reload(); }
    catch (err) { setFormError((err as Error).message); }
  };
  const remove = async (id: string) => {
    if (!confirm("Delete this post?")) return;
    try { await api.deleteNews(id); reload(); } catch (err) { setFormError((err as Error).message); }
  };
  return (
    <div className="page news-page">
      <header className="page-head"><h1>News</h1></header>
      {admin && (
        <form className="panel news-form" onSubmit={post}>
          <h2>Write a post</h2>
          <label>Title <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} required /></label>
          <label>Text <textarea value={body} maxLength={5000} rows={5} onChange={(e) => setBody(e.target.value)} required /></label>
          {formError && <p className="field-error" role="alert">{formError}</p>}
          <button type="submit" className="btn play">Post</button>
        </form>
      )}
      {error && <p className="page-status error" role="alert">{error.message}</p>}
      {data && data.posts.length === 0 && <p className="muted">No news yet.</p>}
      {data?.posts.map((p) => (
        <article key={p.id} className="panel news-post">
          <h2>{p.unread && <span className="badge gold">New</span>} {p.title}</h2>
          <p className="muted small">{new Date(p.at).toLocaleString()}</p>
          <p className="news-body">{p.body}</p>
          {admin && <button type="button" className="btn ghost small" onClick={() => remove(p.id)}>Delete</button>}
        </article>
      ))}
    </div>
  );
}
