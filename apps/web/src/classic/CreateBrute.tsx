import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { randomGfx, randomizeGfx } from "@mybrute/engine";
import { api } from "../api";
import { useAuth } from "../auth";
import { Portrait } from "../swf/Portrait";
import { GfxEditor } from "../ui/GfxEditor";

/** A regular brute: a name and a look. The server picks its id (kept hidden) and it starts at level 1. */
export function CreateBrutePage() {
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [name, setName] = useState("");
  // randomizeGfx keeps every field within its options, so no -1 colours
  const [gfx, setGfx] = useState(() => randomizeGfx(randomGfx()));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { brute } = await api.createBrute({ name: name.trim(), gfx });
      await refresh();
      nav(`/brutes/${brute.id}`, { replace: true });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="page create" onSubmit={submit}>
      <header className="page-head">
        <div>
          <h1>Create a brute</h1>
          <span className="muted">Choose carefully: the look is permanent once you confirm.</span>
        </div>
        <Link to="/brutes" className="btn ghost light">Cancel</Link>
      </header>
      <div className="create-grid">
        <section className="panel create-preview" aria-label="Preview">
          <Portrait gfx={gfx} name={name || "your brute"} lazy={false} className="create-portrait" />
          <p className="create-name">{name.trim() || "Unnamed"}</p>
          <p className="muted">Level 1</p>
        </section>
        <section className="panel create-form" aria-label="Details">
          <label>Name
            <input value={name} required minLength={2} maxLength={20} autoFocus placeholder="2 to 20 characters" onChange={(e) => setName(e.target.value)} />
          </label>
          <h2>Appearance</h2>
          <GfxEditor gfx={gfx} onChange={setGfx} allowNone={false} />
          {error && <p className="field-error" role="alert">{error}</p>}
          <div className="row">
            <button type="submit" className="btn play" disabled={busy || name.trim().length < 2}>Create brute</button>
          </div>
        </section>
      </div>
    </form>
  );
}
