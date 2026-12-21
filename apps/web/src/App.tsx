import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, hasSomethingToDo } from "./api";
import { useApi } from "./useApi";
import { RequireAdmin } from "./admin/Layout";
import { RequireAuth, STATIC_SITE, useAuth } from "./auth";
import { LoginPage, RegisterPage } from "./classic/AuthPages";
import { CellPage } from "./classic/Cell";
import { CreateBrutePage } from "./classic/CreateBrute";
import { FightPage } from "./classic/FightView";
import { HistoryPage } from "./classic/History";
import { TournamentPage, TournamentWatchRedirect } from "./classic/Tournament";
import { LevelUpPage } from "./classic/LevelUp";
import { MyBrutesPage } from "./classic/MyBrutes";
import { OpponentsPage } from "./classic/Opponents";
import { BossPage } from "./classic/Boss";
import { LanguagePicker } from "./ui/language";
import { RankingsPage } from "./classic/Rankings";
import { ProfilePage } from "./classic/Profile";
import { HallOfFamePage } from "./classic/HallOfFame";
import { HomePage } from "./classic/Home";
import { NewsPage } from "./classic/News";
import { BrutePicker } from "./classic/BrutePicker";
import { CapsulePage } from "./classic/Capsule";
import { TowerClimbPage, TowerPage } from "./classic/Tower";
import { Portrait } from "./swf/Portrait";

// The Lab, Tournaments, Guide and admin pages load on first visit, so Classic players never download them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const later = <M,>(load: () => Promise<M>, name: keyof M) => lazy(() => load().then((m) => ({ default: m[name] as ComponentType<any> })));
const admin = () => import("./admin/Pages");
const adminBrutes = () => import("./admin/Brutes");
const adminPlayers = () => import("./admin/Players");
const mobileLab = () => import("./lab/mobile/MobileLabPage");
const AdminLayout = later(() => import("./admin/Layout"), "AdminLayout");
const AdminOverview = later(() => import("./admin/Overview"), "AdminOverview");
const AdminBrutes = later(adminBrutes, "AdminBrutes");
const AdminBrute = later(adminBrutes, "AdminBrute");
const AdminCreateBrute = later(() => import("./admin/CreateBrute"), "AdminCreateBrute");
const AdminPlayers = later(adminPlayers, "AdminPlayers");
const AdminPlayer = later(adminPlayers, "AdminPlayer");
const AdminFights = later(admin, "AdminFights");
const AdminLog = later(admin, "AdminLog");
const AdminSettings = later(admin, "AdminSettings");
const GuidePage = later(() => import("./guide/GuidePage"), "GuidePage");
const BenchPage = later(() => import("./lab/BenchPage"), "BenchPage");
const LabEntry = later(mobileLab, "LabEntry");
const MobileLabPage = later(mobileLab, "MobileLabPage");
const TournamentsPage = later(() => import("./tournaments/TournamentsPage"), "TournamentsPage");
const loading = <p className="page-status">Loading…</p>;

/** The "My brutes" link: a badge with the number of brutes with something left to do today, and on hover (or keyboard
 *  focus) a menu of every brute with the top half of its look. Refreshed on every page change. */
function MyBrutesNav() {
  const { pathname } = useLocation();
  const { data } = useApi(() => api.brutes(), [pathname]);
  const count = data ? data.brutes.filter(hasSomethingToDo).length : 0;
  return (
    <div className="nav-menu">
      <NavLink to="/brutes"><span className="nav-long">My brutes</span><span className="nav-short">Brutes</span>
        {count > 0 && <span className="nav-badge" aria-label={`${count} ${count === 1 ? "brute has" : "brutes have"} something to do`}>{count}</span>}
      </NavLink>
      {data && data.brutes.length > 0 && (
        <ul className="brute-menu" aria-label="Your brutes">
          {data.brutes.map((b) => (
            <li key={b.id}>
              <Link to={`/brutes/${b.id}`}>
                <span className="brute-menu-face"><Portrait gfx={b.gfx} name={b.name} still /></span>
                <span className="brute-menu-name">{b.name}<span className="muted small">Level {b.level}</span></span>
                {hasSomethingToDo(b) && <span className="nav-badge" aria-label="Something to do">!</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The page links. On phones they fold behind a ☰ button and open as a list under the masthead; a link, a tap
 *  outside or Escape closes it. */
function MainNav({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="main-nav" ref={box}>
      <button type="button" className="nav-toggle" aria-expanded={open} aria-controls="main-nav" aria-label="Menu" onClick={() => setOpen(!open)}>
        <span aria-hidden="true">☰</span>
      </button>
      <nav id="main-nav" aria-label="Main" className={open ? "open" : undefined}>{children}</nav>
    </div>
  );
}

/** The server-free build: the Lab, Tournaments and Guide, open to everyone, saving in the browser. */
function StaticApp() {
  return (
    <div className="app">
      <header className="masthead">
        <Link to="/lab" className="wordmark">MyBrute<span>++</span></Link>
        <MainNav>
          <NavLink to="/lab"><span className="nav-long">Laboratory</span><span className="nav-short">Lab</span></NavLink>
          <NavLink to="/tournaments"><span className="nav-long">Tournaments</span><span className="nav-short">Tourneys</span></NavLink>
          <NavLink to="/guide">Guide</NavLink>
        </MainNav>
        <div className="masthead-right"><LanguagePicker /></div>
      </header>
      <main>
        <Suspense fallback={loading}><Routes>
          <Route path="/" element={<Navigate to="/lab" replace />} />
          <Route path="/lab" element={<LabEntry />} />
          <Route path="/lab/bench" element={<BenchPage />} />
          <Route path="/lab/mobile" element={<MobileLabPage />} />
          <Route path="/tournaments" element={<TournamentsPage />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/guide/:page" element={<GuidePage />} />
          <Route path="*" element={<NotFound />} />
        </Routes></Suspense>
      </main>
    </div>
  );
}

export function App() {
  if (STATIC_SITE) return <StaticApp />;
  return <ServerApp />;
}

function ServerApp() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (
    <div className="app">
      <header className="masthead">
        <Link to="/" className="wordmark">MyBrute<span>++</span></Link>
        <MainNav>
          {user ? <MyBrutesNav /> : <NavLink to="/brutes"><span className="nav-long">My brutes</span><span className="nav-short">Brutes</span></NavLink>}
          {user && <NavLink to="/rankings"><span className="nav-long">Rankings</span><span className="nav-short">Ranks</span></NavLink>}
          {user && <NavLink to="/tower">Tower</NavLink>}
          {user && <NavLink to="/hall-of-fame"><span className="nav-long">Hall of Fame</span><span className="nav-short">Fame</span></NavLink>}
          {user?.role === "admin" && <NavLink to="/lab"><span className="nav-long">Laboratory</span><span className="nav-short">Lab</span></NavLink>}
          {user?.role === "admin" && <NavLink to="/tournaments"><span className="nav-long">Tournaments</span><span className="nav-short">Tourneys</span></NavLink>}
          <NavLink to="/guide">Guide</NavLink>
          {user?.role === "admin" && <NavLink to="/admin">Admin</NavLink>}
        </MainNav>
        {/* language and account stay on the right; every page link sits on the left, after the wordmark */}
        <div className="masthead-right">
          <ServerClock />
          <LanguagePicker />
          {user ? (
            <span className="account">
              <span className="muted">{user.username}</span>
              <button type="button" className="link" onClick={async () => { await logout(); nav("/"); }}>Sign out</button>
            </span>
          ) : (
            <NavLink to="/login">Sign in</NavLink>
          )}
        </div>
      </header>
      <main>
        {user && <ClassicOnly><BrutePicker /></ClassicOnly>}
        <Suspense fallback={loading}><Routes>
          <Route path="/" element={user ? <HomePage /> : <Home />} />
          <Route path="/news" element={<RequireAuth><NewsPage /></RequireAuth>} />
          <Route path="/tower" element={<RequireAuth><TowerPage /></RequireAuth>} />
          <Route path="/tower/tries/:tryId" element={<RequireAuth><TowerClimbPage /></RequireAuth>} />
          <Route path="/lab" element={<RequireAdmin><LabEntry /></RequireAdmin>} />
          <Route path="/lab/bench" element={<RequireAdmin><BenchPage /></RequireAdmin>} />
          <Route path="/lab/mobile" element={<RequireAdmin><MobileLabPage /></RequireAdmin>} />
          <Route path="/tournaments" element={<RequireAdmin><TournamentsPage /></RequireAdmin>} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/guide/:page" element={<GuidePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/brutes" element={<RequireAuth><MyBrutesPage /></RequireAuth>} />
          <Route path="/rankings" element={<RequireAuth><RankingsPage /></RequireAuth>} />
          <Route path="/hall-of-fame" element={<RequireAuth><HallOfFamePage /></RequireAuth>} />
          <Route path="/profiles/:id" element={<RequireAuth><ProfilePage /></RequireAuth>} />
          <Route path="/brutes/new" element={<RequireAuth><CreateBrutePage /></RequireAuth>} />
          <Route path="/brutes/:id" element={<RequireAuth><CellPage /></RequireAuth>} />
          <Route path="/brutes/:id/fight" element={<RequireAuth><OpponentsPage /></RequireAuth>} />
          <Route path="/brutes/:id/capsule" element={<RequireAuth><CapsulePage /></RequireAuth>} />
          <Route path="/brutes/:id/boss" element={<RequireAuth><BossPage /></RequireAuth>} />
          <Route path="/brutes/:id/level-up" element={<RequireAuth><LevelUpPage /></RequireAuth>} />
          <Route path="/brutes/:id/history" element={<RequireAuth><HistoryPage /></RequireAuth>} />
          <Route path="/brutes/:id/tournaments/:tid" element={<RequireAuth><TournamentPage /></RequireAuth>} />
          <Route path="/brutes/:id/tournaments/:tid/watch/:round" element={<RequireAuth><TournamentWatchRedirect /></RequireAuth>} />
          <Route path="/fights/:fightId" element={<RequireAuth><FightPage /></RequireAuth>} />
          <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
            <Route index element={<AdminOverview />} />
            <Route path="players" element={<AdminPlayers />} />
            <Route path="players/:id" element={<AdminPlayer />} />
            <Route path="brutes" element={<AdminBrutes />} />
            <Route path="brutes/new" element={<AdminCreateBrute />} />
            <Route path="brutes/:id" element={<AdminBrute />} />
            <Route path="fights" element={<AdminFights />} />
            <Route path="settings" element={<AdminSettings />} />
            <Route path="log" element={<AdminLog />} />
          </Route>
          <Route path="/admin/fights/:fightId" element={<RequireAdmin><FightPage admin /></RequireAdmin>} />
          <Route path="*" element={<NotFound />} />
        </Routes></Suspense>
      </main>
    </div>
  );
}

function Home() {
  const { user } = useAuth();
  return (
    <section className="home">
      <h1>The original arena, rebuilt around the real engine.</h1>
      <p>
        Every fight here runs on La Brute's own combat code and plays in its original Flash client.
        Raise brutes in Classic mode with ten training fights a day and authentic level-up choices, or experiment freely in the Laboratory.
      </p>
      <div className="row">
        <Link to={user ? "/brutes" : "/register"} className="btn play">{user ? "Go to my brutes" : "Create an account"}</Link>
        {user?.role === "admin" && <Link to="/lab" className="btn ghost light">Open the Laboratory</Link>}
      </div>
    </section>
  );
}

/** Shows its children on Classic pages only (not the Lab, the Guide or the admin panel). */
function ClassicOnly({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const classic = pathname === "/" || ["/brutes", "/fights", "/rankings", "/hall-of-fame", "/profiles", "/news", "/tower"].some((p) => pathname.startsWith(p));
  return classic ? <>{children}</> : null;
}

function NotFound() {
  return (
    <section className="home">
      <h1>There's nothing at this address.</h1>
      <p><Link to="/">Go to the start page</Link></p>
    </section>
  );
}

// the server's day runs on Bordeaux time (DAILY_TIME_ZONE in apps/server/src/rules.ts): daily fights reset at its midnight
const serverTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" });

function ServerClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(t);
  }, []);
  return (
    <time className="server-clock muted" dateTime={now.toISOString()} title="Server time (Bordeaux). Daily fights come back at midnight.">
      {serverTime.format(now)}
    </time>
  );
}
