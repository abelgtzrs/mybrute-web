import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { admin, type Cell } from "../api";
import { ChangeAppearance } from "../classic/Cell";
import { RankUpAnimation } from "../classic/RankUpAnimation";
import { useApi } from "../useApi";
import { BruteActions } from "./Brutes";
import { AdminAction, useFlash } from "./kit";
import { FontSettings } from "../ui/fontPrefs";

type LabBrute = { name: string; id: number; team: 0; levelUps: number; gfx: string; choices: number[] };

/** Admins only: a corner button on the cell that opens the admin page's brute actions without leaving the cell. */
export function AdminCellDrawer({ cell, labBrute, onChanged }: { cell: Cell; labBrute: LabBrute; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    // Escape closes the drawer, unless a confirm dialog inside it is open (that dialog handles its own Escape)
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button type="button" className="btn admin-fab" aria-expanded={open} aria-controls="admin-drawer" onClick={() => setOpen((o) => !o)}>
        {open ? "Close admin" : "Admin"}
      </button>
      {open && <AdminDrawerBody cell={cell} labBrute={labBrute} onChanged={onChanged} />}
    </>
  );
}

function AdminDrawerBody({ cell, labBrute, onChanged }: { cell: Cell; labBrute: LabBrute; onChanged: () => void }) {
  const bruteId = cell.brute.id;
  const name = cell.brute.name;
  const { data, error, reload } = useApi(() => admin.brute(bruteId), [bruteId]);
  const [preview, setPreview] = useState(false);
  // the top rank has no next arena: preview the last rank change instead
  // a preview: the brute's arena, then the next art along (rank 11's art is the last one there is)
  const fromArena = Math.min(cell.brute.rank.arena, 10);
  const [flash, setFlash] = useFlash();
  const nav = useNavigate();
  const done = (msg: string) => { setFlash(msg); void reload(); onChanged(); };
  return (
    <aside id="admin-drawer" className="panel admin-drawer" aria-label="Admin tools">
      <div className="section-head">
        <h2>Admin</h2>
        <Link to={`/admin/brutes/${bruteId}`} className="small">Full admin page</Link>
      </div>
      {error && <p className="field-error" role="alert">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {flash}
      <div className="admin-actions">
        <div className="admin-action">
          <span><strong>Today's tournament</strong><span className="muted small">{cell.todayTournamentId ? "Entered today." : "Not entered today."}</span></span>
          <AdminAction label="Refresh" title={`Refresh ${name}'s daily tournament?`} confirmLabel="Refresh tournament" disabled={!cell.todayTournamentId}
            description={`Today's tournament and its fights are removed, so ${name} can enter a new one. XP and titles from rounds already watched stay.`}
            onConfirm={async () => { await admin.resetTournament(bruteId); return `${name} can enter today's tournament again.`; }} onDone={done} />
        </div>
        <div className="admin-action">
          <span><strong>Appearance</strong><span className="muted small">Admins can change it any time.</span></span>
          <ChangeAppearance cell={cell} onSaved={() => done(`${name}'s appearance is saved.`)} />
        </div>
        <div className="admin-action">
          <span><strong>Rank up animation</strong><span className="muted small">Plays it here; the rank doesn't change.</span></span>
          <button type="button" className="btn ghost" onClick={() => setPreview(true)}>Preview</button>
        </div>
        <div className="admin-action">
          <span><strong>Lab</strong><span className="muted small">Same id, level-ups and look.</span></span>
          <Link to="/lab" state={{ brute: labBrute }} className="btn ghost">Try a copy</Link>
        </div>
        <div className="admin-action">
          <span><strong>Fonts</strong><span className="muted small">Text size and typefaces, to try them live.</span></span>
          <FontSettings />
        </div>
      </div>
      {data && <>
        <BruteActions data={data} done={done} onDeleted={() => nav("/brutes", { replace: true })} />
      </>}
      {preview && <RankUpAnimation gfx={cell.brute.gfx} fromArena={fromArena} toArena={fromArena + 1} onDone={() => setPreview(false)} />}
    </aside>
  );
}
