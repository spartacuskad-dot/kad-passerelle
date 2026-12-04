"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { t, LANGS, type Lang } from "@/lib/i18n";
import { APP_VERSION_LABEL } from "@/lib/version";

type Item = {
  id: string; type: string; text: string; title: string;
  fileName: string; fileSize: number; fileData: string;
  origin: string; spaceId: string; createdAt: number;
  favorite: boolean; pinned: boolean; archived: boolean;
  reminderAt: number; reminded: boolean; telegramUpdateId: number;
};
type SpaceDef = { id: string; name: string; protected?: boolean };
type Site = { id: string; title: string; url: string; createdAt: number };
type Note = { id: string; title: string; content: string; parentId: string; createdAt: number; updatedAt: number };
type Deleted = { id: number; label: string; type: string; deletedAt: number };

const LS_KEY = "kad-passerelle-v1";
const DRAFTS_KEY = "kad-passerelle-drafts-v1";
const PROTECTED = ["privateNotes", "documents", "configs", "apk", "favFiles"];
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const fmtDate = (ms: number) => new Date(ms).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmtSize = (b: number) => b < 1024 ? `${b} o` : b < 1048576 ? `${(b / 1024).toFixed(0)} Ko` : `${(b / 1048576).toFixed(1)} Mo`;

function download(name: string, content: string, mime = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const TYPE_ICON: Record<string, string> = { message: "💬", file: "📄", photo: "🖼️", note: "📝", link: "🔗", clipboard: "📋" };

export default function Home() {
  const [lang, setLang] = useState<Lang>("fr");
  const [themeMode, setThemeMode] = useState<"dark" | "light" | "auto">("dark");
  const [device, setDevice] = useState<"pc" | "phone">("pc");
  const [now, setNow] = useState(Date.now());
  const [space, setSpace] = useState("dashboard");
  const [openSection, setOpenSection] = useState<Record<string, boolean>>({ Espaces: true, Sauvegarde: true, Pages: true });
  const [items, setItems] = useState<Item[]>([]);
  const [customSpaces, setCustomSpaces] = useState<SpaceDef[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [deleted, setDeleted] = useState<Deleted[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [serverMode, setServerMode] = useState(false);
  const [tgConfigured, setTgConfigured] = useState(false);
  const [channelName, setChannelName] = useState("MesconfigsKad");
  const [chatId, setChatId] = useState("-1005771383158");
  const [search, setSearch] = useState("");
  const [globalSearch, setGlobalSearch] = useState("");
  const [sort, setSort] = useState<"recent" | "old" | "name">("recent");
  const [selected, setSelected] = useState<string[]>([]);
  const [toast, setToast] = useState("");
  const [qr, setQr] = useState<{ text: string; label: string; dataUrl: string } | null>(null);
  const [confirm, setConfirm] = useState<{ msg: string; run: () => void } | null>(null);
  const [fullImg, setFullImg] = useState<string | null>(null);
  // Onglets « Nouveau » par espace : plusieurs possibles, numérotés.
  const [newTabs, setNewTabs] = useState<Record<string, string[]>>({});
  const [activeTab, setActiveTab] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newSpaceName, setNewSpaceName] = useState("");
  // Code d'accès
  const [pinHas, setPinHas] = useState(false);
  const [pinSkip, setPinSkip] = useState(false);
  const [unlockedApp, setUnlockedApp] = useState(false);
  const [unlockedSpaces, setUnlockedSpaces] = useState<Record<string, boolean>>({});
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");
  const [dontAsk, setDontAsk] = useState(false);
  const [newPin, setNewPin] = useState("");
  // Réglages
  const [settingsTab, setSettingsTab] = useState("general");
  const [testMsg, setTestMsg] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [contactId, setContactId] = useState("");
  const [reminderFor, setReminderFor] = useState<string | null>(null);
  const [reminderAt, setReminderAt] = useState("");
  const [noteTab, setNoteTab] = useState<string>("");
  const [newNoteTitle, setNewNoteTitle] = useState("");
  const [siteTitle, setSiteTitle] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  // Refonte mobile Build 3 : barre latérale repliable sur téléphone,
  // cartes repliées par défaut, autodiagnostic, dernières erreurs.
  const [sideOpen, setSideOpen] = useState(false);
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagText, setDiagText] = useState("");
  const [diagBusy, setDiagBusy] = useState(false);
  const [lastErrors, setLastErrors] = useState<{ at: number; msg: string }[]>([]);
  const logError = (msg: string) => setLastErrors(p => [{ at: Date.now(), msg }, ...p].slice(0, 5));
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);

  const tr = (k: string) => t(k, lang);
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };

  // Horloge locale, mise à jour chaque seconde.
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  // Barre d'état en haut à droite (à côté de la date et de l'heure) :
  // état Internet (vrai test fetch /api/version, délai 5 s, toutes les 10 s,
  // combiné à navigator.onLine), IP publique et DNS du serveur lus une fois
  // au chargement via /api/network (l'IP locale et les DNS de l'utilisateur
  // ne sont pas lisibles par un navigateur).
  const [online, setOnline] = useState<boolean | null>(null);
  const [publicIp, setPublicIp] = useState<string | null>(null);
  const [serverDns, setServerDns] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function checkOnline() {
      if (!navigator.onLine) { if (!cancelled) setOnline(false); return; }
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch("/api/version", { signal: ctrl.signal, cache: "no-store" });
        clearTimeout(timer);
        if (!cancelled) setOnline(res.ok);
      } catch { if (!cancelled) setOnline(false); }
    }
    async function loadNetwork() {
      try {
        const res = await fetch("/api/network", { cache: "no-store" });
        const d = await res.json();
        if (!cancelled && d.ok) {
          setPublicIp(typeof d.ip === "string" && d.ip ? d.ip : null);
          setServerDns(Array.isArray(d.dnsServers) && d.dnsServers.length ? d.dnsServers : null);
        }
      } catch { /* IP / DNS affichés « non disponible » */ }
    }
    checkOnline(); loadNetwork();
    const id = setInterval(checkOnline, 10000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);
  // Thème.
  useEffect(() => {
    const dark = themeMode === "dark" || (themeMode === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
  }, [themeMode, lang]);

  // Chargement : localStorage, puis serveur si base disponible.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        setItems(d.items || []); setCustomSpaces(d.customSpaces || []); setSites(d.sites || []);
        setNotes(d.notes || []); setDeleted(d.deleted || []);
        if (d.lang) setLang(d.lang); if (d.themeMode) setThemeMode(d.themeMode);
        if (d.device) setDevice(d.device); if (d.channelName) setChannelName(d.channelName);
        if (d.chatId) setChatId(d.chatId);
      }
    } catch { /* premier lancement */ }
    const settingsAbort = new AbortController();
    setTimeout(() => settingsAbort.abort(), 8000);
    fetch("/api/settings", { signal: settingsAbort.signal }).then(r => r.json()).then(s => {
      if (s.ok) {
        setTgConfigured(Boolean(s.tokenConfigured));
        if (s.channelName) setChannelName(s.channelName);
        if (s.chatId) setChatId(s.chatId);
        if (!s.noDb) {
          setServerMode(true);
          fetch("/api/items").then(r => r.json()).then(d => {
            if (d.ok && !d.noDb) {
              if (Array.isArray(d.items) && d.items.length) setItems(d.items);
              if (Array.isArray(d.spaces)) setCustomSpaces(d.spaces.map((x: any) => ({ id: x.id, name: x.name, protected: x.protected })));
              if (Array.isArray(d.sites)) setSites(d.sites);
              if (Array.isArray(d.notes)) setNotes(d.notes);
              if (Array.isArray(d.deleted)) setDeleted(d.deleted);
            }
          }).catch(() => undefined);
        }
      }
    }).catch(() => { logError("Réglages : /api/settings sans réponse."); });
    fetch("/api/pin").then(r => r.json()).then(p => {
      if (p.ok) { setPinHas(Boolean(p.hasPin)); setPinSkip(Boolean(p.skipAsk)); if (p.skipAsk) setUnlockedApp(true); }
    }).catch(() => undefined);
    setLoaded(true);
  }, []);

  // Sauvegarde locale à chaque changement.
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ items, customSpaces, sites, notes, deleted, lang, themeMode, device, channelName, chatId }));
    } catch { /* stockage plein : les fichiers lourds restent en mémoire */ }
  }, [items, customSpaces, sites, notes, deleted, lang, themeMode, device, channelName, chatId, loaded]);

  // Renvoi des brouillons hors-ligne toutes les 30 s et au retour du réseau.
  useEffect(() => {
    const retry = () => {
      try {
        const q: { text: string; label: string }[] = JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]");
        if (!q.length) return;
        q.forEach(d => sendToTelegram(d.text, d.label, true));
        localStorage.setItem(DRAFTS_KEY, "[]");
      } catch { /* ignore */ }
    };
    const i = setInterval(retry, 30000);
    window.addEventListener("online", retry);
    return () => { clearInterval(i); window.removeEventListener("online", retry); };
  }, [tgConfigured]);

  const syncItemToServer = (it: Item) => {
    if (!serverMode) return;
    fetch("/api/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "item", item: it }) }).catch(() => undefined);
  };
  const deleteItemFromServer = (id: string) => {
    if (!serverMode) return;
    fetch(`/api/items?kind=item&id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => undefined);
  };

  async function sendToTelegram(text: string, label: string, fromRetry = false) {
    if (!tgConfigured) { notify(tr("connectionOk").includes("OK") ? "Telegram non configuré : mets le token dans les variables Vercel." : "Telegram non configuré."); return false; }
    try {
      const r = await fetch("/api/telegram/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, label }) });
      const d = await r.json().catch(() => ({}));
      if (d.ok) { if (!fromRetry) notify(tr("sent")); return true; }
      throw new Error(d.error || "Échec");
    } catch {
      logError("Envoi Telegram : échec, mis en brouillon hors-ligne.");
      // Échec réel seulement : on met en file d'attente (brouillon hors-ligne).
      try {
        const q: any[] = JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]");
        q.push({ text, label });
        localStorage.setItem(DRAFTS_KEY, JSON.stringify(q));
      } catch { /* ignore */ }
      if (!fromRetry) notify(tr("offlineDraft"));
      return false;
    }
  }

  function addItem(partial: Partial<Item>, sendTelegramToo = true): Item {
    const it: Item = {
      id: uid(), type: partial.type || "message", text: partial.text || "", title: (partial.text || partial.title || partial.fileName || "").split("\n")[0].slice(0, 80),
      fileName: partial.fileName || "", fileSize: partial.fileSize || 0, fileData: partial.fileData || "",
      origin: device === "pc" ? "pc" : "phone", spaceId: partial.spaceId || "messages",
      createdAt: Date.now(), favorite: false, pinned: false, archived: false,
      reminderAt: 0, reminded: false, telegramUpdateId: 0,
    };
    setItems(prev => [it, ...prev]);
    syncItemToServer(it);
    if (sendTelegramToo && (it.type === "message" || it.type === "link" || it.type === "clipboard" || it.type === "note")) {
      const prefix = device === "pc" ? "Kad Passerelle — Message reçu (PC)" : "Kad Passerelle — Message reçu (Téléphone)";
      sendToTelegram(`${prefix}\n${it.text}`, it.title);
    }
    return it;
  }

  function askDelete(msg: string, run: () => void) { setConfirm({ msg, run }); }

  function deleteItem(it: Item, forever = false) {
    if (forever) {
      setItems(prev => prev.filter(x => x.id !== it.id));
      setDeleted(prev => [{ id: Date.now(), label: it.title || it.type, type: it.type, deletedAt: Date.now() }, ...prev]);
      deleteItemFromServer(it.id);
    } else {
      // Corbeille 30 jours : on marque archivé, la Corbeille le montre.
      const upd = { ...it, archived: true, spaceId: "trash" };
      setItems(prev => prev.map(x => x.id === it.id ? upd : x));
      syncItemToServer(upd);
    }
  }

  function restoreItem(it: Item) {
    const upd = { ...it, archived: false, spaceId: it.type === "photo" ? "photos" : it.type === "file" ? "files" : it.type === "note" ? "notes" : it.type === "link" ? "links" : it.type === "clipboard" ? "clipboard" : "messages" };
    setItems(prev => prev.map(x => x.id === it.id ? upd : x));
    syncItemToServer(upd);
  }

  async function showQr(text: string, label: string) {
    try {
      const dataUrl = await QRCode.toDataURL(text, { width: 512, margin: 2 });
      setQr({ text, label, dataUrl });
    } catch { notify("QR impossible pour ce contenu."); }
  }

  async function refreshTelegram() {
    setSyncing(true);
    try {
      const r = await fetch("/api/canal");
      const d = await r.json().catch(() => ({}));
      if (d.ok && Array.isArray(d.messages)) {
        const fresh: Item[] = d.messages.filter((m: any) => !items.some(x => x.telegramUpdateId && x.telegramUpdateId === m.telegramUpdateId));
        if (fresh.length) {
          setItems(prev => [...fresh.map((m: any) => ({
            id: m.id || uid(), type: m.type || "message", text: m.text || "", title: m.title || (m.text || "").split("\n")[0].slice(0, 80),
            fileName: m.fileName || "", fileSize: Number(m.fileSize || 0), fileData: m.fileData || "",
            origin: "telegram", spaceId: m.spaceId || "messages", createdAt: Number(m.createdAt || Date.now()),
            favorite: false, pinned: false, archived: false, reminderAt: 0, reminded: false,
            telegramUpdateId: Number(m.telegramUpdateId || 0),
          })), ...prev]);
          notify(`${fresh.length} nouveau(x) message(s) récupéré(s) ✓`);
        } else notify("Aucun nouveau message.");
      } else notify(d.error || "Telegram non configuré.");
    } catch { logError("Actualiser Telegram : sans réponse du serveur."); notify("Actualisation impossible pour le moment."); }
    setSyncing(false);
  }

  async function refreshPage() {
    setSyncing(true);
    await refreshTelegram();
    setSyncing(false);
    notify(tr("pageRefreshed"));
  }

  // --- Compteurs et listes ---
  const countFor = (key: string): number => {
    if (key === "all") return items.filter(i => !i.archived).length;
    if (key === "favorites") return items.filter(i => i.favorite && !i.archived).length;
    if (key === "trash") return items.filter(i => i.archived).length;
    if (key === "archives") return items.filter(i => i.archived).length;
    if (key === "messages") return items.filter(i => i.type === "message" && !i.archived).length;
    if (key === "files") return items.filter(i => i.type === "file" && !i.archived).length;
    if (key === "photos") return items.filter(i => i.type === "photo" && !i.archived).length;
    if (key === "notes") return items.filter(i => i.type === "note" && !i.archived).length;
    if (key === "links") return items.filter(i => i.type === "link" && !i.archived).length;
    if (key === "clipboard") return items.filter(i => i.type === "clipboard" && !i.archived).length;
    if (key === "privateNotes") return notes.filter(n => !n.parentId).length;
    if (key === "documents") return items.filter(i => i.spaceId === "documents" && !i.archived).length;
    if (key === "configs") return items.filter(i => i.spaceId === "configs" && !i.archived).length;
    if (key === "apk") return items.filter(i => i.spaceId === "apk" && !i.archived).length;
    if (key === "favFiles") return items.filter(i => i.spaceId === "favFiles" && !i.archived).length;
    if (key === "favoriteSites") return sites.length;
    if (key === "stats") return items.length;
    if (key === "history") return deleted.length;
    return items.filter(i => i.spaceId === key && !i.archived).length;
  };

  const spaceItems = useMemo(() => {
    let list = items.filter(i => !i.archived);
    if (space === "all") { /* tout sauf archives */ }
    else if (space === "favorites") list = list.filter(i => i.favorite);
    else if (space === "trash" || space === "archives") list = items.filter(i => i.archived);
    else if (["messages", "files", "photos", "notes", "links", "clipboard"].includes(space)) list = list.filter(i => i.type === space.slice(0, -1) || i.type === space);
    else if (space === "documents" || space === "configs" || space === "apk" || space === "favFiles") list = list.filter(i => i.spaceId === space);
    else if (customSpaces.some(s => s.id === space)) list = list.filter(i => i.spaceId === space);
    else list = [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(i => (i.text + " " + i.title + " " + i.fileName).toLowerCase().includes(q));
    }
    if (sort === "old") list = [...list].sort((a, b) => a.createdAt - b.createdAt);
    else if (sort === "name") list = [...list].sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    else list = [...list].sort((a, b) => b.createdAt - a.createdAt);
    // Épinglés d'abord.
    return [...list.filter(i => i.pinned), ...list.filter(i => !i.pinned)];
  }, [items, space, search, sort, customSpaces]);

  const globalResults = useMemo(() => {
    if (!globalSearch) return [];
    const q = globalSearch.toLowerCase();
    return items.filter(i => !i.archived && (i.text + " " + i.title + " " + i.fileName).toLowerCase().includes(q));
  }, [items, globalSearch]);

  const spaceLabel = (key: string): string => {
    const map: Record<string, string> = { dashboard: tr("dashboard"), all: tr("all"), messages: tr("messages"), files: tr("files"), photos: tr("photos"), notes: tr("notes"), links: tr("links"), clipboard: tr("clipboard"), favorites: tr("favorites"), favoriteSites: tr("favoriteSites"), archives: tr("archives"), trash: tr("trash"), privateNotes: tr("privateNotes"), documents: tr("documents"), configs: tr("configs"), apk: tr("apk"), favFiles: tr("favFiles"), stats: tr("stats"), history: tr("history"), settings: tr("settingsPage") };
    if (map[key]) return map[key];
    return customSpaces.find(s => s.id === key)?.name || key;
  };
  const spaceIcon = (key: string): string => {
    const map: Record<string, string> = { dashboard: "🧭", all: "🏠", messages: "💬", files: "📁", photos: "🖼️", notes: "📝", links: "🔗", clipboard: "📋", favorites: "❤️", favoriteSites: "⭐", archives: "🗄️", trash: "🗑️", privateNotes: "🔒", documents: "📄", configs: "⚙️", apk: "📱", favFiles: "💾", stats: "📊", history: "🕘", settings: "⚙️" };
    return map[key] || "📁";
  };
  const typeForSpace = (key: string): string => {
    if (key === "messages" || key === "all") return "message";
    if (key === "files" || key === "documents" || key === "configs" || key === "apk" || key === "favFiles") return "file";
    if (key === "photos") return "photo";
    if (key === "notes") return "note";
    if (key === "links") return "link";
    if (key === "clipboard") return "clipboard";
    return "message";
  };
  const isProtectedSpace = (key: string) => PROTECTED.includes(key);
  const spaceLocked = (key: string) => pinHas && isProtectedSpace(key) && !unlockedSpaces[key];

  function openNewTab(key: string) {
    const n = (newTabs[key] || []).length + 1;
    const tabId = `${key}-new-${n}`;
    setNewTabs(prev => ({ ...prev, [key]: [...(prev[key] || []), tabId] }));
    setActiveTab(prev => ({ ...prev, [key]: tabId }));
  }
  function closeTab(key: string, tabId: string) {
    setNewTabs(prev => ({ ...prev, [key]: (prev[key] || []).filter(t => t !== tabId) }));
    setDrafts(prev => { const c = { ...prev }; delete c[tabId]; return c; });
    setActiveTab(prev => ({ ...prev, [key]: "list" }));
  }

  function checkDraft(tabId: string, kind: string): string {
    const v = (drafts[tabId] || "").trim();
    if (!v) return tr("checkEmpty");
    if (kind === "link" && !/^https?:\/\//i.test(v)) return tr("checkLinkBad");
    const words = v.split(/\s+/).length;
    return `${tr("checkOk")} (${v.length} caractères, ${words} mots, ${v.split("\n").length} lignes)`;
  }

  function exportItems(list: Item[], format: "txt" | "json") {
    if (format === "json") download("kad-passerelle-export.json", JSON.stringify(list.map(i => ({ type: i.type, text: i.text, fileName: i.fileName, origin: i.origin, date: new Date(i.createdAt).toISOString() })), null, 2), "application/json");
    else download("kad-passerelle-export.txt", list.map(i => `[${new Date(i.createdAt).toLocaleString("fr-FR")}] ${i.type.toUpperCase()} (${i.origin}) : ${i.text || i.fileName || ""}`).join("\n\n"));
    notify("Exporté ✓");
  }

  function exportSettings() {
    const data = { channelName, chatId, customSpaces, sites: sites.map(s => ({ title: s.title, url: s.url })), lang, themeMode };
    download("kad-passerelle-reglages.json", JSON.stringify(data, null, 2), "application/json");
    notify(tr("neverToken"));
  }

  function purgeCache() {
    try { if ("caches" in window) caches.keys().then(ks => ks.forEach(k => caches.delete(k))); } catch { /* ignore */ }
    try { sessionStorage.clear(); } catch { /* ignore */ }
    window.location.reload();
  }

  // --- Taille des données locales (sans jamais lire le contenu privé) ---
  function localDataSize() {
    let bytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || "";
        if (k.startsWith("kad-passerelle")) bytes += (localStorage.getItem(k) || "").length;
      }
    } catch { /* stockage illisible */ }
    return bytes < 1024 ? `${bytes} o` : `${(bytes / 1024).toFixed(1)} Ko`;
  }

  // --- Autodiagnostic : rapport détaillé pour une IA, SANS AUCUN SECRET ---
  // Ni token du bot, ni mot de passe, ni contenu privé des messages,
  // ni identifiant de canal : seulement des oui/non, des libellés et des compteurs.
  async function openDiag() {
    setDiagBusy(true);
    let tokenConfigured: boolean | null = null;
    let serverVersion = "";
    try {
      const r = await fetch("/api/settings", { cache: "no-store" });
      const d = await r.json();
      tokenConfigured = typeof d.tokenConfigured === "boolean" ? d.tokenConfigured : null;
    } catch { logError("Autodiagnostic : /api/settings sans réponse."); }
    try {
      const r = await fetch("/api/version", { cache: "no-store" });
      const d = await r.json();
      serverVersion = d.label || "";
    } catch { /* la version affichée sert de secours */ }
    let draftsPending = 0;
    try { draftsPending = (JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]") as any[]).length; } catch { /* ignore */ }
    const botAdmin = testMsg.includes("Connexion OK")
      ? "oui (dernier test de connexion réussi)"
      : "non testé (appuie sur « Tester la connexion » dans Réglages)";
    const btnState = (visible: boolean, enabled: boolean) => `${visible ? "visible" : "masqué"}, ${enabled ? "activé" : "désactivé"}`;
    const lines: string[] = [];
    lines.push("# Autodiagnostic — Kad Passerelle");
    lines.push("");
    lines.push(`- Version de l'application : ${APP_VERSION_LABEL}`);
    lines.push(`- Version du serveur : ${serverVersion || "non lue (même version que l'application)"}`);
    lines.push(`- Date et heure du rapport : ${new Date().toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`);
    lines.push(`- Langue de l'application : ${lang} — Thème : ${themeMode} — Cet appareil : ${device === "pc" ? "PC" : "Téléphone"}`);
    lines.push("");
    lines.push("## Réseau");
    lines.push(`- En ligne : ${online === null ? "vérification en cours" : online ? "oui" : "non"}`);
    lines.push(`- IP publique : ${publicIp || "non disponible"}`);
    lines.push(`- DNS du serveur : ${serverDns ? serverDns.join(", ") : "non disponible"}`);
    lines.push("");
    lines.push("## Pages et rubriques");
    const navTabs: { key: string; label: string }[] = [
      { key: "dashboard", label: "🧭 Tableau de bord" },
      { key: "all", label: "🏠 Tout" },
      { key: "messages", label: "💬 Messages" },
      { key: "files", label: "📁 Fichiers" },
      { key: "photos", label: "🖼️ Photos" },
      { key: "notes", label: "📝 Notes" },
      { key: "links", label: "🔗 Liens" },
      { key: "clipboard", label: "📋 Presse-papiers" },
      { key: "favorites", label: "❤️ Favoris" },
      { key: "favoriteSites", label: "⭐ Sites favoris" },
      { key: "privateNotes", label: "🔒 Notes privées" },
      { key: "documents", label: "📄 Documents" },
      { key: "configs", label: "⚙️ Configs" },
      { key: "apk", label: "📱 APK" },
      { key: "favFiles", label: "💾 Fichiers favoris" },
      { key: "archives", label: "🗄️ Archives" },
      { key: "trash", label: "🗑️ Corbeille" },
      { key: "stats", label: "📊 Statistiques" },
      { key: "history", label: "🕘 Historique" },
      { key: "settings", label: "⚙️ Réglages" },
    ];
    for (const nb of navTabs) lines.push(`- ${nb.label} : visible, ${space === nb.key ? "rubrique active" : "rubrique inactive"} — ${countFor(nb.key)} élément(s)`);
    lines.push(`- Espaces personnalisés : ${customSpaces.length}${customSpaces.length ? " (" + customSpaces.map(s => s.name).join(", ") + ")" : ""}`);
    lines.push("");
    lines.push("## Boutons et contrôles");
    lines.push(`- Navigation basse : Tableau de bord / Tout / Messages / Fichiers / Réglages — toutes visibles, activées`);
    lines.push(`- En-tête : thème (${themeMode}), langue (${lang}), « Actualiser Telegram » : ${btnState(true, !syncing)}`);
    lines.push(`- Barre latérale : ${btnState(true, true)} — ${sideOpen ? "ouverte" : "repliée"} sur téléphone`);
    lines.push(`- Recherche globale : ${btnState(true, true)} — texte : ${globalSearch ? "« " + globalSearch + " »" : "vide"}`);
    lines.push(`- Espace actif « ${spaceLabel(space)} » — onglets « Nouveau » : ${(newTabs[space] || []).length} ouvert(s), « ＋ » : ${btnState(true, true)}`);
    lines.push(`- Rédaction (« Nouveau ») : « Vérifier », « Tester la connexion », « Copier », « Effacer », « Fichiers », « Envoyer » — ${btnState(true, true)}`);
    lines.push(`- Par carte d'élément (repliée par défaut) : « Copier », « QR », « Envoyer » visibles ; « Dupliquer », « Favori », « Épingler », « E-mail », « Télécharger », « Rappel », « Supprimer » visibles après « ⋯ Plus »`);
    lines.push(`- Recherche dans l'espace : ${btnState(true, true)} — texte : ${search ? "« " + search + " »" : "vide"} — tri : ${sort}`);
    lines.push(`- Export de l'espace : .txt / .json — ${btnState(true, spaceItems.length > 0)} (${spaceItems.length} élément(s))`);
    lines.push(`- Réglages — 4 onglets (Général, Telegram, Code, Sauvegarde) : onglet actif : ${settingsTab}`);
    lines.push(`- Réglages — « Tester la connexion » : ${btnState(true, true)} — dernier résultat : ${testMsg ? (testMsg.includes("Connexion OK") ? "réussi" : "échec — voir Réglages") : "aucun test fait"}`);
    lines.push(`- Réglages — Code d'accès : ${pinHas ? "défini (4 à 8 chiffres, valeur jamais affichée)" : "non défini"} — ${pinHas && !unlockedApp ? "application verrouillée en attente du code" : "application déverrouillée"}`);
    lines.push(`- Réglages — « Sauvegarder mes réglages » / « Restaurer mes réglages » : ${btnState(true, true)}`);
    lines.push(`- Réglages — « Purger le cache » : ${btnState(true, true)}`);
    lines.push(`- Réglages — « 🔍 Autodiagnostic » : visible, activé (ce rapport)`);
    lines.push("");
    lines.push("## Compteurs");
    const byType = (t: string) => items.filter(i => i.type === t && !i.archived).length;
    lines.push(`- Éléments : ${items.filter(i => !i.archived).length} (messages : ${byType("message")}, fichiers : ${byType("file")}, photos : ${byType("photo")}, notes : ${byType("note")}, liens : ${byType("link")}, presse-papiers : ${byType("clipboard")})`);
    lines.push(`- Favoris : ${items.filter(i => i.favorite && !i.archived).length} — Épinglés : ${items.filter(i => i.pinned && !i.archived).length} — Archivés : ${items.filter(i => i.archived).length}`);
    lines.push(`- Sites favoris : ${sites.length} — Notes privées : ${notes.filter(n => !n.parentId).length} — Historique des supprimés : ${deleted.length} entrée(s)`);
    lines.push(`- Brouillons hors-ligne en attente d'envoi : ${draftsPending}`);
    lines.push(`- Mode serveur (base de données) : ${serverMode ? "oui" : "non (données locales seulement)"}`);
    lines.push("");
    lines.push("## Réglages Telegram");
    lines.push(`- Canal configuré : ${channelName ? `oui (nom : ${channelName})` : "non"}`);
    lines.push(`- Token du bot configuré côté serveur : ${tokenConfigured === null ? "inconnu (le serveur n'a pas répondu)" : tokenConfigured ? "oui" : "non"}`);
    lines.push(`- Bot administrateur du canal : ${botAdmin}`);
    lines.push(`- Dernier test de connexion : ${testMsg ? (testMsg.includes("Connexion OK") ? "réussi" : "échec — voir Réglages") : "aucun test fait"}`);
    lines.push("");
    lines.push("## Dernières erreurs");
    if (lastErrors.length === 0) lines.push("- Aucune erreur enregistrée depuis l'ouverture de l'application.");
    else for (const e of lastErrors) lines.push(`- ${fmtDate(e.at)} — ${e.msg}`);
    lines.push("");
    lines.push("## Données locales");
    lines.push(`- Taille des données Kad Passerelle dans ce navigateur : ${localDataSize()}`);
    lines.push(`- Éléments dans la mémoire du navigateur : ${items.length} — notes : ${notes.length} — sites favoris : ${sites.length}`);
    lines.push("");
    lines.push("## Secrets");
    lines.push("- Ce rapport ne contient aucun secret : ni token du bot, ni mot de passe, ni contenu privé des messages, ni identifiant de canal.");
    lines.push("");
    lines.push("Dis-moi ce qui ne va pas dans cette application et comment le corriger, étape par étape, en français simple.");
    setDiagText(lines.join("\n"));
    setDiagBusy(false);
    setDiagOpen(true);
  }

  function verifyPin() {
    fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify", pin: pinInput }) })
      .then(r => r.json()).then(d => {
        const ok = serverMode ? d.valid : pinInput.length >= 4;
        if (ok) {
          setUnlockedApp(true); setPinError("");
          if (dontAsk) {
            setPinSkip(true);
            fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "skip", skip: true }) }).catch(() => undefined);
            try { localStorage.setItem("kad-passerelle-skip", "1"); } catch { /* ignore */ }
          }
        } else setPinError(tr("wrongCode"));
      }).catch(() => setPinError(tr("wrongCode")));
  }

  // --- Verrouillage de l'appli : écran du code à l'ouverture ---
  if (loaded && pinHas && !pinSkip && !unlockedApp) {
    return (
      <div className="lock">
        <h1>🔒 Kad Passerelle</h1>
        <p>{tr("enterCode")}</p>
        <input type="password" inputMode="numeric" value={pinInput} onChange={e => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="••••" onKeyDown={e => { if (e.key === "Enter") verifyPin(); }} />
        {pinError && <p style={{ color: "var(--danger)" }}>{pinError}</p>}
        <label style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "center", margin: "12px 0" }}>
          <input type="checkbox" checked={dontAsk} onChange={e => setDontAsk(e.target.checked)} style={{ width: "auto" }} />
          <b>{tr("dontAskAgain")}</b>
        </label>
        <p style={{ fontSize: 12, color: "var(--muted)" }}>{tr("dontAskAgainHint")}</p>
        <div className="actions" style={{ justifyContent: "center" }}>
          <button className="primary" onClick={verifyPin}>{tr("open")}</button>
        </div>
      </div>
    );
  }

  const sections: { name: string; keys: string[] }[] = [
    { name: tr("spaces"), keys: ["messages", "files", "photos", "notes", "links", "clipboard", "favorites", "favoriteSites", "archives", "trash", ...customSpaces.map(s => s.id)] },
    { name: tr("backup"), keys: ["privateNotes", "documents", "configs", "apk", "favFiles"] },
    { name: tr("pages"), keys: ["stats", "history", "settings"] },
  ];

  // Carte repliée par défaut (Build 3) : on voit l'essentiel, on touche
  // « ⋯ Plus » pour déplier toutes les actions. Aucune action supprimée.
  const renderItemCard = (it: Item) => {
    const open = openCard === it.id;
    return (
    <div key={it.id} className="card">
      <div className="meta">{TYPE_ICON[it.type] || "📄"} {it.type} • {it.origin === "pc" ? `💻 ${tr("fromPc")}` : it.origin === "phone" ? `📱 ${tr("fromPhone")}` : "📥 Telegram"} • {fmtDate(it.createdAt)} {it.pinned ? "📌" : ""} {it.favorite ? "❤️" : ""} {it.reminderAt ? `⏰ ${fmtDate(it.reminderAt)}` : ""}</div>
      {it.type === "photo" && it.fileData ? <img className="thumb" src={it.fileData} alt={it.fileName || "photo"} onClick={() => setFullImg(it.fileData)} /> : null}
      {it.type === "link" ? <div className={`text${open ? "" : " clamp"}`}><a href={it.text} target="_blank" rel="noreferrer">{it.text}</a></div> : <div className={`text${open ? "" : " clamp"}`}>{it.text || it.fileName}</div>}
      {it.fileName && it.type !== "photo" ? <div className="meta">📎 {it.fileName} {it.fileSize ? `(${fmtSize(it.fileSize)})` : ""}</div> : null}
      <div className="actions">
        <button onClick={() => { navigator.clipboard?.writeText(it.text || it.fileName || ""); notify(tr("copied")); }}>📋 {tr("copy")}</button>
        <button onClick={() => showQr(it.text || it.fileName || it.title, it.title)}>🔳 {tr("qrCode")}</button>
        <button onClick={() => sendToTelegram(`Kad Passerelle\n${it.text || it.fileName || ""}`, it.title)}>📤 {tr("sendTelegram")}</button>
        <button onClick={() => setOpenCard(open ? null : it.id)}>{open ? "▴ Moins" : "⋯ Plus"}</button>
      </div>
      {open ? (
      <div className="actions">
        <button onClick={() => { const c = { ...it, id: uid(), createdAt: Date.now(), title: `${it.title} (copie)` }; setItems(p => [c, ...p]); syncItemToServer(c); notify(tr("duplicated")); }}>📋 {tr("duplicate")}</button>
        <button onClick={() => { const u = { ...it, favorite: !it.favorite }; setItems(p => p.map(x => x.id === it.id ? u : x)); syncItemToServer(u); }}>{it.favorite ? "❤️" : "🤍"}</button>
        <button onClick={() => { const u = { ...it, pinned: !it.pinned }; setItems(p => p.map(x => x.id === it.id ? u : x)); syncItemToServer(u); }}>{it.pinned ? `📌 ${tr("unpin")}` : `📌 ${tr("pin")}`}</button>
        <button onClick={() => { window.location.href = `mailto:?subject=${encodeURIComponent(it.title || it.type)}&body=${encodeURIComponent(it.text || it.fileName || "")}`; }}>✉️ {tr("sendEmail")}</button>
        {it.fileData ? <button onClick={() => { const a = document.createElement("a"); a.href = it.fileData; a.download = it.fileName || "fichier"; a.click(); }}>⬇️ {tr("download")}</button> : null}
        <button onClick={() => { setReminderFor(it.id); setReminderAt(""); }}>⏰ {tr("setReminder")}</button>
        {it.archived
          ? <><button onClick={() => restoreItem(it)}>↩️ {tr("restore")}</button><button className="danger" onClick={() => askDelete(`${tr("confirmDelete")} « ${it.title || it.type} »`, () => { setItems(p => p.filter(x => x.id !== it.id)); setDeleted(p => [{ id: Date.now(), label: it.title || it.type, type: it.type, deletedAt: Date.now() }, ...p]); deleteItemFromServer(it.id); })}>{tr("deleteForever")}</button></>
          : <button className="danger" onClick={() => askDelete(`${tr("confirmDelete")} « ${it.title || it.type} »`, () => deleteItem(it))}>🗑️ {tr("delete")}</button>}
      </div>
      ) : null}
      {reminderFor === it.id ? (
        <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
          <input type="datetime-local" value={reminderAt} onChange={e => setReminderAt(e.target.value)} />
          <button className="primary" onClick={() => {
            const ts = reminderAt ? new Date(reminderAt).getTime() : 0;
            if (!ts) return;
            const u = { ...it, reminderAt: ts, reminded: false };
            setItems(p => p.map(x => x.id === it.id ? u : x)); syncItemToServer(u);
            setReminderFor(null); notify("⏰ Rappel posé ✓");
          }}>{tr("save")}</button>
          <button onClick={() => setReminderFor(null)}>{tr("cancel")}</button>
        </div>
      ) : null}
    </div>
    );
  };

  const renderComposer = (key: string, tabId: string) => {
    const kind = typeForSpace(key);
    const draft = drafts[tabId] || "";
    return (
      <div key={tabId}>
        <textarea className="big" value={draft} onChange={e => setDrafts(p => ({ ...p, [tabId]: e.target.value }))} placeholder={kind === "link" ? "https://…" : tr("writeHere")} />
        <div className="bottomBar">
          <button onClick={() => notify(checkDraft(tabId, kind))}>✔️ {tr("verify")}</button>
          <button onClick={async () => {
            setTestMsg("…");
            try { const r = await fetch("/api/telegram/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId }) }); const d = await r.json(); setTestMsg(d.ok ? tr("connectionOk") : (d.error || "Échec")); } catch { setTestMsg("Échec du test."); }
          }}>🔌 {tr("test")}</button>
          <button onClick={() => { navigator.clipboard?.writeText(draft); notify(tr("copied")); }}>📋 {tr("copy")}</button>
          <button onClick={() => setDrafts(p => ({ ...p, [tabId]: "" }))}>🧹 {tr("clear")}</button>
          <button onClick={() => fileRef.current?.click()}>📎 {tr("files")}</button>
          <button className="primary" onClick={() => {
            const v = draft.trim();
            if (!v) { notify(tr("checkEmpty")); return; }
            addItem({ type: kind, text: v, spaceId: key === "all" ? (kind === "link" ? "links" : kind === "note" ? "notes" : kind === "clipboard" ? "clipboard" : "messages") : key });
            closeTab(key, tabId);
            notify(tr("sent"));
          }}>🚀 {tr("send")}</button>
        </div>
        {testMsg ? <p style={{ fontSize: 13 }}>{testMsg}</p> : null}
      </div>
    );
  };

  const renderSpaceView = (key: string) => {
    if (spaceLocked(key)) {
      return (
        <div className="lock">
          <h2>🔒 {spaceLabel(key)}</h2>
          <p>{tr("protectedSpace")}</p>
          <input type="password" inputMode="numeric" value={pinInput} onChange={e => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="••••" />
          {pinError && <p style={{ color: "var(--danger)" }}>{pinError}</p>}
          <div className="actions" style={{ justifyContent: "center" }}>
            <button className="primary" onClick={() => {
              fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify", pin: pinInput }) })
                .then(r => r.json()).then(d => {
                  const ok = serverMode ? d.valid : pinInput.length >= 4;
                  if (ok) { setUnlockedSpaces(p => ({ ...p, [key]: true })); setPinError(""); setPinInput(""); }
                  else setPinError(tr("wrongCode"));
                }).catch(() => setPinError(tr("wrongCode")));
            }}>{tr("open")}</button>
            <button onClick={() => { setPinInput(""); setPinError(""); setSpace("dashboard"); }}>✖️ {tr("cancel")}</button>
            <button onClick={() => { setPinInput(""); setPinError(""); setSpace("dashboard"); }}>🚪 {tr("quit")}</button>
          </div>
        </div>
      );
    }
    const tabs = newTabs[key] || [];
    const active = activeTab[key] || "list";
    const canCompose = ["all", "messages", "files", "photos", "notes", "links", "clipboard", "documents", "configs", "apk", "favFiles"].includes(key);
    return (
      <div>
        <div className="tabs" role="tablist">
          <button className={active === "list" ? "active" : ""} onClick={() => setActiveTab(p => ({ ...p, [key]: "list" }))}>{spaceIcon(key)} {spaceLabel(key)} ({countFor(key)})</button>
          {tabs.map((tabId, i) => (
            <button key={tabId} className={active === tabId ? "active" : ""} onClick={() => setActiveTab(p => ({ ...p, [key]: tabId }))}>
              {tr("newTab")} · {i + 1} <span onClick={e => { e.stopPropagation(); askDelete(`${tr("confirmDelete")} « ${tr("newTab")} ${i + 1} »`, () => closeTab(key, tabId)); }}>✕</span>
            </button>
          ))}
          {canCompose ? <button onClick={() => openNewTab(key)} title={tr("newTab")}>＋</button> : null}
        </div>
        {active === "list" ? (
          <div>
            <div className="searchRow">
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder={tr("searchInSpace")} />
              <select value={sort} onChange={e => setSort(e.target.value as any)} style={{ width: "auto" }}>
                <option value="recent">{tr("sortRecent")}</option>
                <option value="old">{tr("sortOld")}</option>
                <option value="name">{tr("sortName")}</option>
              </select>
            </div>
            <div className="actions">
              <button onClick={() => { const all = spaceItems.map(i => i.text || i.fileName).join("\n"); navigator.clipboard?.writeText(all); notify(tr("copied")); }}>📋 {tr("copySpace")}</button>
              <button onClick={() => exportItems(spaceItems, "txt")}>⬇️ {tr("export")} .txt</button>
              <button onClick={() => exportItems(spaceItems, "json")}>⬇️ {tr("export")} .json</button>
              {selected.length ? <button className="danger" onClick={() => askDelete(`${tr("confirmDelete")} (${selected.length})`, () => { selected.forEach(id => { const it = items.find(x => x.id === id); if (it) deleteItem(it); }); setSelected([]); })}>🗑️ {tr("delete")} ({selected.length})</button> : null}
            </div>
            <p style={{ color: "var(--muted)", fontSize: 13 }}>{spaceItems.length} élément(s)</p>
            {spaceItems.length === 0 ? <p>{tr("emptyHere")}</p> : spaceItems.map(it => (
              <div key={it.id}>
                <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12 }}>
                  <input type="checkbox" style={{ width: "auto" }} checked={selected.includes(it.id)} onChange={e => setSelected(p => e.target.checked ? [...p, it.id] : p.filter(x => x !== it.id))} />
                </label>
                {renderItemCard(it)}
              </div>
            ))}
            {key === "trash" && items.some(i => i.archived) ? <button className="danger" onClick={() => askDelete(tr("emptyTrash") + " ?", () => { setItems(p => p.filter(i => !i.archived)); notify("Corbeille vidée ✓"); })}>{tr("emptyTrash")}</button> : null}
            <p className="note">{tr("newMessagesOnly")}</p>
          </div>
        ) : (
          renderComposer(key, active)
        )}
      </div>
    );
  };

  const renderDashboard = () => {
    const latest = [...items].filter(i => !i.archived).sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
    const pinned = items.filter(i => i.pinned && !i.archived);
    const upcoming = items.filter(i => i.reminderAt && i.reminderAt > Date.now() && !i.reminded).sort((a, b) => a.reminderAt - b.reminderAt).slice(0, 5);
    const shortcuts = ["messages", "files", "photos", "notes", "links", "clipboard", "favoriteSites", "stats", "history", "settings"];
    return (
      <div>
        <div className="grid">
          <div className="stat"><b>{items.filter(i => !i.archived).length}</b>{tr("total")}</div>
          <div className="stat"><b>{sites.length}</b>{tr("favoriteSites")}</div>
          <div className="stat"><b>{pinned.length}</b>{tr("pinned")}</div>
          <div className="stat"><b>{upcoming.length}</b>{tr("upcomingReminders")}</div>
        </div>
        <h3>{tr("spaces")}</h3>
        <div className="grid">
          {["messages", "files", "photos", "notes", "links", "clipboard", "favorites", "favoriteSites", "archives", "trash"].map(k => (
            <button key={k} onClick={() => setSpace(k)}>{spaceIcon(k)} {spaceLabel(k)} — {countFor(k)}</button>
          ))}
        </div>
        <h3>{tr("latest")}</h3>
        {latest.length === 0 ? <p>{tr("emptyHere")}</p> : latest.map(it => renderItemCard(it))}
        <h3>📌 {tr("pinned")}</h3>
        {pinned.length === 0 ? <p>{tr("emptyHere")}</p> : pinned.map(it => renderItemCard(it))}
        <h3>⏰ {tr("upcomingReminders")}</h3>
        {upcoming.length === 0 ? <p>{tr("emptyHere")}</p> : upcoming.map(it => <div key={it.id} className="card">{it.title} — {fmtDate(it.reminderAt)}</div>)}
        <h3>{tr("pages")}</h3>
        <div className="actions">
          {shortcuts.map(k => <button key={k} onClick={() => setSpace(k)}>{spaceIcon(k)} {spaceLabel(k)}</button>)}
        </div>
      </div>
    );
  };

  const renderNotepad = () => {
    const tabs = notes.filter(n => !n.parentId);
    const open = tabs.find(n => n.id === noteTab) || tabs[0];
    const subs = open ? notes.filter(n => n.parentId === open.id) : [];
    return (
      <div>
        <div className="tabs" role="tablist">
          {tabs.map(n => (
            <button key={n.id} className={open?.id === n.id ? "active" : ""} onClick={() => setNoteTab(n.id)}>
              📝 {n.title} <span onClick={e => { e.stopPropagation(); askDelete(`${tr("confirmDelete")} « ${n.title} »`, () => { setNotes(p => p.filter(x => x.id !== n.id && x.parentId !== n.id)); if (serverMode) fetch(`/api/items?kind=note&id=${n.id}`, { method: "DELETE" }).catch(() => undefined); }); }}>✕</span>
            </button>
          ))}
          <button onClick={() => { const title = newNoteTitle.trim() || `Note ${tabs.length + 1}`; const n: Note = { id: uid(), title, content: "", parentId: "", createdAt: Date.now(), updatedAt: Date.now() }; setNotes(p => [...p, n]); setNoteTab(n.id); setNewNoteTitle(""); if (serverMode) fetch("/api/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "note", note: n }) }).catch(() => undefined); }}>＋</button>
        </div>
        <div className="searchRow">
          <input value={newNoteTitle} onChange={e => setNewNoteTitle(e.target.value)} placeholder={tr("newNoteTab")} />
        </div>
        {open ? (
          <div>
            <textarea className="big" style={{ minHeight: "56dvh" }} value={open.content} onChange={e => {
              const v = e.target.value;
              setNotes(p => p.map(x => x.id === open.id ? { ...x, content: v, updatedAt: Date.now() } : x));
            }} onBlur={() => { if (serverMode) fetch("/api/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "note", note: open }) }).catch(() => undefined); }} placeholder={tr("writeHere")} />
            <div className="bottomBar">
              <button onClick={() => notify(open.content.trim() ? tr("checkOk") : tr("checkEmpty"))}>✔️ {tr("verify")}</button>
              <button onClick={() => { navigator.clipboard?.writeText(open.content); notify(tr("copied")); }}>📋 {tr("copy")}</button>
              <button onClick={() => { setNotes(p => p.map(x => x.id === open.id ? { ...x, content: "" } : x)); }}>🧹 {tr("clear")}</button>
              <button className="primary" onClick={() => { if (serverMode) fetch("/api/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "note", note: open }) }).catch(() => undefined); notify(tr("save") + " ✓"); }}>💾 {tr("save")}</button>
            </div>
            <h3>{tr("subNotes")}</h3>
            {subs.map(s => (
              <div key={s.id} className="card">
                <textarea style={{ minHeight: 120 }} value={s.content} onChange={e => setNotes(p => p.map(x => x.id === s.id ? { ...x, content: e.target.value } : x))} />
                <div className="actions">
                  <button onClick={() => { navigator.clipboard?.writeText(s.content); notify(tr("copied")); }}>📋 {tr("copy")}</button>
                  <button className="danger" onClick={() => askDelete(`${tr("confirmDelete")} « ${s.content.split("\n")[0].slice(0, 40)} »`, () => setNotes(p => p.filter(x => x.id !== s.id)))}>{tr("delete")}</button>
                </div>
              </div>
            ))}
            <button onClick={() => { const s: Note = { id: uid(), title: "", content: "", parentId: open.id, createdAt: Date.now(), updatedAt: Date.now() }; setNotes(p => [...p, s]); }}>＋ {tr("addSubNote")}</button>
          </div>
        ) : <p>{tr("emptyHere")}</p>}
      </div>
    );
  };

  const renderSites = () => (
    <div>
      <div className="searchRow">
        <input value={siteTitle} onChange={e => setSiteTitle(e.target.value)} placeholder={tr("siteTitle")} />
        <input value={siteUrl} onChange={e => setSiteUrl(e.target.value)} placeholder={tr("siteUrl")} />
        <button className="primary" onClick={() => {
          if (!siteUrl.trim()) return;
          const s: Site = { id: uid(), title: siteTitle.trim() || siteUrl.trim(), url: siteUrl.trim(), createdAt: Date.now() };
          if (sites.some(x => x.url === s.url)) { notify("Déjà dans tes favoris."); return; }
          setSites(p => [s, ...p]); setSiteTitle(""); setSiteUrl("");
          if (serverMode) fetch("/api/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "site", site: s }) }).catch(() => undefined);
        }}>{tr("addSite")}</button>
      </div>
      <div className="actions">
        <button onClick={() => importRef.current?.click()}>⬆️ {tr("importFirefox")}</button>
      </div>
      <input ref={importRef} type="file" accept=".html,.htm" style={{ display: "none" }} onChange={e => {
        const f = e.target.files?.[0]; if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          const html = String(reader.result || "");
          const re = /<A[^>]*HREF="([^"]*)"[^>]*>([^<]*)</gi;
          let m: any, added = 0, dup = 0;
          const batch: Site[] = [];
          while ((m = re.exec(html))) {
            const url = m[1]; const title = (m[2] || url).trim();
            if (!url || sites.some(s => s.url === url) || batch.some(s => s.url === url)) { dup++; continue; }
            batch.push({ id: uid() + added, title, url, createdAt: Date.now() }); added++;
          }
          setSites(p => [...batch, ...p]);
          notify(`Import : ${added} ajouté(s), ${dup} doublon(s) ignoré(s).`);
        };
        reader.readAsText(f);
      }} />
      {sites.length === 0 ? <p>{tr("emptyHere")}</p> : sites.map(s => (
        <div key={s.id} className="card">
          <div><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></div>
          <div className="meta">{s.url}</div>
          <div className="actions">
            <button onClick={() => showQr(s.url, s.title)}>🔳 {tr("qrCode")}</button>
            <button onClick={() => { navigator.clipboard?.writeText(s.url); notify(tr("copied")); }}>📋 {tr("copy")}</button>
            <button className="danger" onClick={() => askDelete(`${tr("confirmDelete")} « ${s.title} »`, () => { setSites(p => p.filter(x => x.id !== s.id)); if (serverMode) fetch(`/api/items?kind=site&id=${s.id}`, { method: "DELETE" }).catch(() => undefined); })}>{tr("delete")}</button>
          </div>
        </div>
      ))}
    </div>
  );

  const renderStats = () => {
    const days: { label: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toDateString();
      days.push({ label: d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit" }), count: items.filter(x => new Date(x.createdAt).toDateString() === key).length });
    }
    const byType: Record<string, number> = {};
    items.forEach(i => { byType[i.type] = (byType[i.type] || 0) + 1; });
    const byOrigin: Record<string, number> = {};
    items.forEach(i => { byOrigin[i.origin] = (byOrigin[i.origin] || 0) + 1; });
    return (
      <div>
        <div className="grid">
          <div className="stat"><b>{items.length}</b>{tr("total")}</div>
          <div className="stat"><b>{items.filter(i => i.favorite).length}</b>{tr("favorites")}</div>
          <div className="stat"><b>{items.filter(i => i.archived).length}</b>{tr("archives")}</div>
          <div className="stat"><b>{customSpaces.length}</b>{tr("spaces")}</div>
        </div>
        <h3>{tr("perDay")}</h3>
        {days.map(d => <div key={d.label} className="card">{d.label} — <b>{d.count}</b></div>)}
        <h3>{tr("byType")}</h3>
        {Object.entries(byType).map(([k, v]) => <div key={k} className="card">{k} — <b>{v}</b></div>)}
        <h3>{tr("byOrigin")}</h3>
        {Object.entries(byOrigin).map(([k, v]) => <div key={k} className="card">{k} — <b>{v}</b></div>)}
        <div className="actions">
          <button onClick={() => exportItems(items, "txt")}>⬇️ {tr("exportAll")} .txt</button>
          <button onClick={() => exportItems(items, "json")}>⬇️ {tr("exportAll")} .json</button>
        </div>
      </div>
    );
  };

  const renderHistory = () => (
    <div>
      <div className="actions">
        <button className="danger" onClick={() => askDelete(tr("clearHistory") + " ?", () => { setDeleted([]); if (serverMode) fetch("/api/items?kind=deleted-all", { method: "DELETE" }).catch(() => undefined); })}>{tr("clearHistory")}</button>
      </div>
      {deleted.length === 0 ? <p>{tr("emptyHere")}</p> : deleted.map(d => (
        <div key={d.id} className="card">{d.label} ({d.type}) — {fmtDate(d.deletedAt)}</div>
      ))}
    </div>
  );

  const renderSettings = () => (
    <div>
      <div className="tabs" role="tablist">
        {["general", "telegram", "code", "backup"].map(k => (
          <button key={k} className={settingsTab === k ? "active" : ""} onClick={() => setSettingsTab(k)}>
            {k === "general" ? tr("general") : k === "telegram" ? tr("telegram") : k === "code" ? tr("codeTab") : tr("backupTab")}
          </button>
        ))}
      </div>
      {settingsTab === "general" ? (
        <div>
          <label>{tr("theme")}</label>
          <select value={themeMode} onChange={e => setThemeMode(e.target.value as any)}>
            <option value="dark">🌙 {tr("darkMode")}</option>
            <option value="light">☀️ {tr("lightMode")}</option>
            <option value="auto">🔄 {tr("autoMode")}</option>
          </select>
          <label>{tr("language")}</label>
          <select value={lang} onChange={e => setLang(e.target.value as Lang)}>
            {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          <label>{tr("thisDevice")}</label>
          <select value={device} onChange={e => setDevice(e.target.value as any)}>
            <option value="pc">💻 {tr("fromPc")}</option>
            <option value="phone">📱 {tr("fromPhone")}</option>
          </select>
          <p className="note">IP publique : {publicIp ?? tr("notAvailable")} — {tr("serverDns")} : {serverDns ? serverDns.join(", ") : tr("notAvailable")}</p>
        </div>
      ) : null}
      {settingsTab === "telegram" ? (
        <div>
          <p style={{ fontSize: 13, color: "var(--muted)" }}>{tr("newMessagesOnly")}</p>
          <label>Nom du canal</label>
          <input value={channelName} onChange={e => setChannelName(e.target.value)} />
          <label>Identifiant du canal</label>
          <input value={chatId} onChange={e => setChatId(e.target.value)} />
          <p style={{ fontSize: 13 }}>Bot : @kad777bot — {tgConfigured ? "✅ Token configuré (variable d'environnement)" : "⚠️ Token non configuré : mets TELEGRAM_BOT_TOKEN dans les variables Vercel."}</p>
          <div className="actions">
            <button className="primary" onClick={async () => {
              setTestMsg("…");
              try { const r = await fetch("/api/telegram/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatId }) }); const d = await r.json(); setTestMsg(d.ok ? `${tr("connectionOk")} ${tr("noMessagePosted")}` : (d.error || "Échec")); } catch { setTestMsg("Échec du test."); }
            }}>🔌 {tr("testConnection")}</button>
            <button onClick={() => { fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channelName, chatId }) }).catch(() => undefined); notify(tr("save") + " ✓"); }}>{tr("save")}</button>
          </div>
          {testMsg ? <p style={{ fontSize: 13 }}>{testMsg}</p> : null}
          <label>{tr("sendContact")} — identifiant ou @ du contact (il doit avoir démarré @kad777bot)</label>
          <input value={contactId} onChange={e => setContactId(e.target.value)} placeholder="@utilisateur ou -100…" />
        </div>
      ) : null}
      {settingsTab === "code" ? (
        <div>
          <p>{pinHas ? tr("changeCode") : tr("createCode")}</p>
          <input type="password" inputMode="numeric" value={newPin} onChange={e => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="••••" />
          <div className="actions">
            <button className="primary" onClick={() => {
              if (newPin && !/^\d{4,8}$/.test(newPin)) { notify("Le code doit avoir 4 à 8 chiffres."); return; }
              fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set", pin: newPin }) })
                .then(r => r.json()).then(d => { if (d.ok) { setPinHas(Boolean(newPin)); setNewPin(""); notify(tr("codeSaved")); if (!serverMode) { try { localStorage.setItem("kad-passerelle-pin", newPin); } catch { /* ignore */ } } } });
            }}>{tr("save")}</button>
            {pinHas ? <button className="danger" onClick={() => askDelete("Supprimer le code d'accès ?", () => { fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set", pin: "" }) }).catch(() => undefined); setPinHas(false); setUnlockedApp(true); })}>{tr("delete")}</button> : null}
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" style={{ width: "auto" }} checked={pinSkip} onChange={e => {
              setPinSkip(e.target.checked);
              fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "skip", skip: e.target.checked }) }).catch(() => undefined);
            }} />
            <b>{tr("dontAskAgain")}</b>
          </label>
          <p style={{ fontSize: 12, color: "var(--muted)" }}>{tr("dontAskAgainHint")}</p>
          {!pinHas ? <p style={{ fontSize: 13 }}>{tr("noCodeYet")}</p> : null}
        </div>
      ) : null}
      {settingsTab === "backup" ? (
        <div>
          <p style={{ fontSize: 13 }}>{tr("neverToken")}</p>
          <div className="actions">
            <button onClick={exportSettings}>⬇️ {tr("backupSettings")}</button>
            <button onClick={() => backupRef.current?.click()}>⬆️ {tr("restoreSettings")}</button>
          </div>
          <input ref={backupRef} type="file" accept=".json" style={{ display: "none" }} onChange={e => {
            const f = e.target.files?.[0]; if (!f) return;
            const reader = new FileReader();
            reader.onload = () => {
              try {
                const d = JSON.parse(String(reader.result || "{}"));
                if (d.channelName) setChannelName(d.channelName);
                if (d.chatId) setChatId(d.chatId);
                if (Array.isArray(d.customSpaces)) setCustomSpaces(d.customSpaces);
                if (Array.isArray(d.sites)) setSites(p => [...d.sites.filter((s: any) => !p.some(x => x.url === s.url)), ...p]);
                notify("Réglages restaurés ✓ (sans doublons, token jamais touché)");
              } catch { notify("Fichier de sauvegarde invalide."); }
            };
            reader.readAsText(f);
          }} />
        </div>
      ) : null}
      <div style={{ marginTop: 32 }}>
        <h3>🔍 Autodiagnostic</h3>
        <p className="note">Un rapport détaillé sur l'application (pages, boutons, compteurs, réseau, réglages), à copier ou télécharger pour le coller à une IA en cas de problème. Aucun secret dedans : ni token, ni mot de passe, ni contenu privé.</p>
        <button className="primary" disabled={diagBusy} onClick={openDiag}>{diagBusy ? "Rapport en cours…" : "🔍 Autodiagnostic"}</button>
      </div>
      <div style={{ marginTop: 32 }}>
        <h3>🧹 {tr("purgeCache")}</h3>
        <p style={{ fontSize: 13, color: "var(--muted)" }}>{tr("purgeCacheText")}</p>
        <button onClick={() => askDelete(tr("confirmPurge"), () => purgeCache())}>🧹 {tr("purgeCache")}</button>
      </div>
    </div>
  );

  const renderMain = () => {
    if (space === "dashboard") return renderDashboard();
    if (space === "privateNotes") return renderNotepad();
    if (space === "favoriteSites") return renderSites();
    if (space === "stats") return renderStats();
    if (space === "history") return renderHistory();
    if (space === "settings") return renderSettings();
    return renderSpaceView(space);
  };

  return (
    <div>
      {/* En-tête compact (Build 4) : une seule ligne, 52 px, juste le nom
          + 2 petits boutons (thème, langue) + Actualiser Telegram.
          Le logo et le nom sont cliquables : retour au Tableau de bord.
          L'IP et le DNS sont dans Réglages, la date et l'heure sont dans
          la barre d'état juste en dessous. */}
      <header className="top">
        <div className="brand" role="button" tabIndex={0} title="Accueil — Tableau de bord" aria-label="Accueil — Tableau de bord" onClick={() => { setSpace("dashboard"); window.scrollTo({ top: 0, behavior: "smooth" }); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSpace("dashboard"); window.scrollTo({ top: 0, behavior: "smooth" }); } }}>
          <div className="logo" aria-hidden>
            <svg width="26" height="26" viewBox="0 0 64 64"><rect x="8" y="22" width="18" height="13" rx="2" fill="none" stroke="#a78bfa" strokeWidth="2.5" /><rect x="38" y="18" width="12" height="22" rx="2" fill="none" stroke="#7dd3d8" strokeWidth="2.5" /><path d="M26 28h6a6 6 0 0 1 6 6v2" fill="none" stroke="#a78bfa" strokeWidth="2.5" /></svg>
          </div>
          <h1>{tr("appName")}</h1>
        </div>
        <div className="toolbar">
          <span className="clock">{new Date(now).toLocaleDateString(lang === "ar" ? "ar" : "fr-FR", { weekday: "short", day: "2-digit", month: "short" })} • {new Date(now).toLocaleTimeString("fr-FR")}</span>
          <span className={`clock ${online === false ? "dotOff" : "dotOn"}`}>● {online === null ? tr("statusChecking") : online ? tr("statusOnline") : tr("statusOffline")}</span>
          <span className="clock">{tr("publicIp")} : {publicIp ?? tr("notAvailable")}</span>
          <span className="clock">{tr("serverDns")} : {serverDns ? serverDns.join(", ") : tr("notAvailable")}</span>
          <button className="iconBtn" onClick={() => setThemeMode(m => m === "dark" ? "light" : m === "light" ? "auto" : "dark")} aria-label="Thème">{themeMode === "dark" ? "☀️" : themeMode === "light" ? "🌙" : "🔄"}</button>
          <button className="iconBtn" onClick={() => { const i = LANGS.findIndex(x => x.code === lang); setLang(LANGS[(i + 1) % LANGS.length].code); }} aria-label="Langue">🌐</button>
          <button className="toolBtn" onClick={() => setSpace("dashboard")}>🧭 {tr("dashboard")}</button>
          <button className="topRefresh" onClick={refreshTelegram} disabled={syncing}><span aria-hidden>🔄</span> <span className="refreshLabel">{syncing ? tr("refreshing") : tr("refreshTelegram")}</span></button>
          <button className="toolBtn" onClick={() => setSpace("all")}>🏠 {tr("all")}</button>
          <button className="toolBtn" onClick={refreshPage} disabled={syncing}>🔄 {tr("refreshPage")}</button>
        </div>
      </header>
      <div className="statusBar">
        <span>{new Date(now).toLocaleDateString(lang === "ar" ? "ar" : "fr-FR", { weekday: "short", day: "2-digit", month: "short" })} • {new Date(now).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>
        <span className={online === false ? "dotOff" : "dotOn"}>● {online === null ? tr("statusChecking") : online ? tr("statusOnline") : tr("statusOffline")}</span>
        <span className="right">IP et DNS : voir Réglages</span>
      </div>

      <div className="layout">
        <aside className={`side${sideOpen ? " open" : ""}`}>
          {sections.map(sec => (
            <div key={sec.name}>
              <h3 onClick={() => setOpenSection(p => ({ ...p, [sec.name]: !p[sec.name] }))} style={{ cursor: "pointer" }}>
                <span>{sec.name}</span><span>{openSection[sec.name] ? "▾" : "▸"}</span>
              </h3>
              {openSection[sec.name] ? sec.keys.map(k => (
                <button key={k} className={`sideRow ${space === k ? "active" : ""}`} onClick={() => { setSpace(k); setSearch(""); setSideOpen(false); }}>
                  <span className="lbl">{spaceIcon(k)} {spaceLabel(k).toUpperCase()}</span>
                  <span className="cnt">{countFor(k)}</span>
                </button>
              )) : null}
              {sec.name === tr("spaces") && openSection[sec.name] ? (
                <div style={{ marginTop: 8 }}>
                  <input value={newSpaceName} onChange={e => setNewSpaceName(e.target.value)} placeholder={tr("spaceName")} />
                  <button className="primary" style={{ width: "100%" }} onClick={() => {
                    const name = newSpaceName.trim(); if (!name) return;
                    const s: SpaceDef = { id: uid(), name, protected: false };
                    setCustomSpaces(p => [...p, s]); setNewSpaceName(""); setSpace(s.id);
                    if (serverMode) fetch("/api/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "space", space: s }) }).catch(() => undefined);
                  }}>＋ {tr("createSpaceBtn")}</button>
                </div>
              ) : null}
            </div>
          ))}
          <div style={{ marginTop: 12 }}>
            <input value={globalSearch} onChange={e => setGlobalSearch(e.target.value)} placeholder={tr("search")} />
            {globalSearch ? <p style={{ fontSize: 12, color: "var(--muted)" }}>{globalResults.length} résultat(s)</p> : null}
          </div>
        </aside>

        <main>
          <button className="sideToggle" onClick={() => setSideOpen(o => !o)}>☰ {tr("spaces")} / {tr("pages")} {sideOpen ? "▴" : "▾"}</button>
          <div className="pageTitle"><h2>{spaceIcon(space)} {spaceLabel(space)}</h2></div>
          {renderMain()}
        </main>
      </div>

      <input ref={fileRef} type="file" style={{ display: "none" }} onChange={e => {
        const f = e.target.files?.[0]; if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          const data = String(reader.result || "");
          const key = activeTab[space] || "list";
          const isApk = space === "apk" || /\.apk$/i.test(f.name);
          const targetSpace = isApk ? "apk" : /\.pdf$/i.test(f.name) || /\.txt$/i.test(f.name) ? "documents" : space;
          addItem({ type: "file", text: "", fileName: f.name, fileSize: f.size, fileData: f.size < 2 * 1024 * 1024 ? data : "", spaceId: targetSpace === "all" ? "files" : targetSpace }, false);
          notify("Fichier ajouté ✓ (il sera envoyé via Telegram si tu touches « Envoyer sur Telegram » sur sa carte)");
        };
        reader.readAsDataURL(f);
        e.target.value = "";
      }} />

      {qr ? (
        <div className="modal" onClick={() => setQr(null)}>
          <div className="modalBox" onClick={e => e.stopPropagation()}>
            <h3>🔳 {qr.label}</h3>
            <img src={qr.dataUrl} alt="QR code" />
            <p style={{ fontSize: 12, wordBreak: "break-all" }}>{qr.text.slice(0, 200)}</p>
            <div className="actions" style={{ justifyContent: "center" }}>
              <button onClick={() => { const a = document.createElement("a"); a.href = qr.dataUrl; a.download = "qr-kad-passerelle.png"; a.click(); }}>⬇️ {tr("downloadQr")}</button>
              <button onClick={() => { navigator.clipboard?.writeText(qr.text); notify(tr("copied")); }}>📋 {tr("copy")}</button>
              <button onClick={() => setQr(null)}>✕ {tr("close")}</button>
            </div>
          </div>
        </div>
      ) : null}

      {fullImg ? (
        <div className="modal" onClick={() => setFullImg(null)}>
          <div className="modalBox" onClick={e => e.stopPropagation()}>
            <img src={fullImg} alt="photo plein écran" />
            <div className="actions" style={{ justifyContent: "center" }}><button onClick={() => setFullImg(null)}>✕ {tr("close")}</button></div>
          </div>
        </div>
      ) : null}

      {confirm ? (
        <div className="modal">
          <div className="modalBox">
            <h3>{confirm.msg}</h3>
            <div className="actions" style={{ justifyContent: "center" }}>
              <button className="danger" onClick={() => { const run = confirm.run; setConfirm(null); run(); }}>{tr("yesDelete")}</button>
              <button onClick={() => setConfirm(null)}>{tr("cancel")}</button>
            </div>
          </div>
        </div>
      ) : null}

      {diagOpen ? (
        <div className="modal" onClick={() => setDiagOpen(false)}>
          <div className="modalBox" onClick={e => e.stopPropagation()}>
            <h3>🔍 Autodiagnostic — Kad Passerelle</h3>
            <pre className="diag-pre">{diagText}</pre>
            <div className="actions" style={{ justifyContent: "center" }}>
              <button className="primary" onClick={() => { navigator.clipboard?.writeText(diagText); notify(tr("copied")); }}>📋 Copier le rapport</button>
              <button onClick={() => download("kad-passerelle-autodiagnostic.txt", diagText)}>⬇️ Télécharger (.txt)</button>
              <button onClick={() => setDiagOpen(false)}>✕ {tr("close")}</button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? <div className="toast">{toast}</div> : null}
      {/* Navigation en bas (Build 3, téléphone seulement) : 5 rubriques
          principales de Kad, à portée de pouce. Le reste est joignable
          depuis le Tableau de bord et le bouton « Espaces et pages ». */}
      <nav className="tabbar" aria-label="Navigation principale">
        <button className={`tab ${space === "dashboard" ? "active" : ""}`} onClick={() => setSpace("dashboard")}><span className="ico">🧭</span><span>{tr("dashboard")}</span></button>
        <button className={`tab ${space === "all" ? "active" : ""}`} onClick={() => setSpace("all")}><span className="ico">🏠</span><span>{tr("all")}</span></button>
        <button className={`tab ${space === "messages" ? "active" : ""}`} onClick={() => setSpace("messages")}><span className="ico">💬</span><span>{tr("messages")}</span></button>
        <button className={`tab ${space === "files" ? "active" : ""}`} onClick={() => setSpace("files")}><span className="ico">📁</span><span>{tr("files")}</span></button>
        <button className={`tab ${space === "settings" ? "active" : ""}`} onClick={() => setSpace("settings")}><span className="ico">⚙️</span><span>{tr("settings")}</span></button>
      </nav>
      <footer>
        Kad Passerelle — PC ↔ Telegram ↔ Smartphone • {tr("sharePage")} : {tr("appName")}
        <div style={{ marginTop: 6, opacity: 0.75 }}>{APP_VERSION_LABEL}</div>
        <div style={{ marginTop: 8 }}><button onClick={openDiag}>🔍 Autodiagnostic</button></div>
        <div style={{ marginTop: 8 }}><button onClick={() => { if (navigator.share) navigator.share({ title: "Kad Passerelle", text: "Kad Passerelle — PC ↔ Telegram ↔ Smartphone" }).catch(() => undefined); else { navigator.clipboard?.writeText("Kad Passerelle — PC ↔ Telegram ↔ Smartphone"); notify(tr("copied")); } }}>📤 {tr("sharePage")}</button></div>
      </footer>
    </div>
  );
}
