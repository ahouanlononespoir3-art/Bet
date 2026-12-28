"use client";

import { useEffect, useState } from "react";

type ThemeMode = "light" | "dark" | "system";
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
const THEME_KEY = "money-theme";
const SIZE_KEY = "money-font-size";
const DENSITY_KEY = "money-density";
const REMINDER_KEY = "money-reminder-minutes";
const PUSH_ENABLED_KEY = "money-push-enabled";
const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function decodeVapidKey(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

function announcePreferences() {
  window.dispatchEvent(new Event("money-preferences"));
}

export function SettingsPanel() {
  const [theme, setTheme] = useState<ThemeMode>("system");
  const [fontSize, setFontSize] = useState("normal");
  const [density, setDensity] = useState("comfortable");
  const [reminder, setReminder] = useState("10");
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [pushEnabled, setPushEnabled] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setTheme((localStorage.getItem(THEME_KEY) as ThemeMode) || "system");
    setFontSize(localStorage.getItem(SIZE_KEY) || "normal");
    setDensity(localStorage.getItem(DENSITY_KEY) || "comfortable");
    setReminder(localStorage.getItem(REMINDER_KEY) || "10");
    setPermission("Notification" in window ? Notification.permission : "unsupported");
    setPushEnabled(localStorage.getItem(PUSH_ENABLED_KEY) === "true");
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.getRegistration().then(registration =>
        registration?.pushManager.getSubscription().then(subscription => {
          setPushEnabled(Boolean(subscription));
          localStorage.setItem(PUSH_ENABLED_KEY, subscription ? "true" : "false");
        }),
      );
    }
    setInstalled(window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    const capture = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPrompt); };
    const installedEvent = () => { setInstalled(true); setInstallPrompt(null); };
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", installedEvent);
    return () => { window.removeEventListener("beforeinstallprompt", capture); window.removeEventListener("appinstalled", installedEvent); };
  }, []);

  function saveTheme(value: ThemeMode) { setTheme(value); localStorage.setItem(THEME_KEY, value); announcePreferences(); }
  function saveSize(value: string) { setFontSize(value); localStorage.setItem(SIZE_KEY, value); announcePreferences(); }
  function saveDensity(value: string) { setDensity(value); localStorage.setItem(DENSITY_KEY, value); announcePreferences(); }
  async function saveReminder(value: string) {
    setReminder(value);
    localStorage.setItem(REMINDER_KEY, value);
    if (!pushEnabled || !("serviceWorker" in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) await savePushSubscription(subscription, Number(value));
    } catch {
      setMessage("Le délai local est enregistré, mais sa mise à jour push a échoué.");
    }
  }

  async function savePushSubscription(subscription: PushSubscription, reminderMinutes: number) {
    const response = await fetch("/api/push/subscriptions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subscription: subscription.toJSON(), reminderMinutes }),
    });
    if (!response.ok) throw new Error("Push subscription could not be saved.");
  }

  async function enableNotifications() {
    if (!("Notification" in window)) { setPermission("unsupported"); return; }
    const result = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    setPermission(result);
    if (result !== "granted") { setMessage("Les notifications n’ont pas été autorisées."); return; }
    localStorage.setItem("money-match-alerts-enabled", "true");
    if (!vapidPublicKey || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      localStorage.setItem(PUSH_ENABLED_KEY, "false");
      setPushEnabled(false);
      setMessage("Rappels locaux activés. Les notifications push du serveur ne sont pas configurées.");
      return;
    }
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error("Service worker unavailable.");
      const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(vapidPublicKey) as BufferSource,
      });
      await savePushSubscription(subscription, Number(reminder));
      localStorage.setItem(PUSH_ENABLED_KEY, "true");
      setPushEnabled(true);
      setMessage("Notifications push activées sur cet appareil.");
    } catch {
      localStorage.setItem(PUSH_ENABLED_KEY, "false");
      setPushEnabled(false);
      setMessage("Rappels locaux activés, mais l’inscription push a échoué.");
    }
  }

  async function disableNotifications() {
    localStorage.setItem("money-match-alerts-enabled", "false");
    localStorage.setItem(PUSH_ENABLED_KEY, "false");
    setPushEnabled(false);
    try {
      const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscriptions", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
        await subscription.unsubscribe();
      }
      setMessage("Notifications et rappels désactivés.");
    } catch {
      setMessage("Notifications désactivées sur cet appareil. Le serveur supprimera l’abonnement expiré.");
    }
  }
  function testNotification() {
    if (!("Notification" in window) || Notification.permission !== "granted") { setMessage("Autorisez d’abord les notifications."); return; }
    try { new Notification("MONEY — notification test", { body: "Les notifications fonctionnent sur cet appareil." }); setMessage("Notification test envoyée."); }
    catch { setMessage("Le navigateur n’a pas pu afficher la notification test."); }
  }
  async function installApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setMessage(choice.outcome === "accepted" ? "Installation acceptée." : "Installation annulée.");
    setInstallPrompt(null);
  }
  function exportData() {
    const data: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("money-")) data[key] = localStorage.getItem(key) ?? "";
    }
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), app: "MONEY", localStorage: data }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "money-donnees-locales.json"; anchor.click();
    URL.revokeObjectURL(url);
    setMessage("Export des données locales téléchargé.");
  }
  async function resetData() {
    if (!window.confirm("Effacer les préférences, favoris et rappels enregistrés sur cet appareil ? Cette action ne supprime pas les données du serveur.")) return;
    try {
      const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        void fetch("/api/push/subscriptions", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
          keepalive: true,
        });
        await subscription.unsubscribe();
      }
    } catch { /* Continue resetting local preferences if push cleanup is unavailable. */ }
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith("money-")) keys.push(key); }
    keys.forEach(key => localStorage.removeItem(key));
    setTheme("system"); setFontSize("normal"); setDensity("comfortable"); setReminder("10");
    announcePreferences(); setMessage("Les données locales MONEY ont été réinitialisées."); window.location.reload();
  }

  return <div className="stack settings-panel">
    <section className="panel">
      <h2>Apparence</h2>
      <p>Le thème système suit automatiquement les réglages de votre appareil.</p>
      <div className="settings-control"><label htmlFor="money-theme-select">Thème</label><select id="money-theme-select" value={theme} onChange={e => saveTheme(e.target.value as ThemeMode)}><option value="system">Automatique (appareil)</option><option value="light">Clair</option><option value="dark">Sombre</option></select></div>
      <div className="settings-control"><label htmlFor="money-size-select">Taille du texte</label><select id="money-size-select" value={fontSize} onChange={e => saveSize(e.target.value)}><option value="small">Petite</option><option value="normal">Normale</option><option value="large">Grande</option></select></div>
      <div className="settings-control"><label htmlFor="money-density-select">Densité d’affichage</label><select id="money-density-select" value={density} onChange={e => saveDensity(e.target.value)}><option value="comfortable">Confortable</option><option value="compact">Compacte</option></select></div>
    </section>

    <section className="panel">
      <h2>Notifications de matchs</h2>
      <p>{pushEnabled ? "Les rappels push peuvent arriver même lorsque MONEY est fermé." : "Recevez un rappel avant le début d’un match. Sans configuration push, MONEY doit rester ouvert dans un onglet ou une application active."}</p>
      <div className="settings-control"><label htmlFor="money-reminder-select">Délai du rappel</label><select id="money-reminder-select" value={reminder} onChange={e => saveReminder(e.target.value)}><option value="5">5 minutes avant</option><option value="10">10 minutes avant</option><option value="15">15 minutes avant</option><option value="30">30 minutes avant</option></select></div>
      <div className="settings-actions">
        <button className="hero-button" type="button" onClick={enableNotifications}>{pushEnabled ? "Actualiser l’abonnement push" : permission === "granted" ? "Activer les rappels" : "Autoriser les notifications"}</button>
        <button className="settings-secondary" type="button" onClick={testNotification} disabled={permission !== "granted"}>Tester</button>
        {localStorageSafeEnabled() ? <button className="settings-secondary" type="button" onClick={disableNotifications}>Désactiver</button> : null}
      </div>
      {permission === "denied" && <p className="settings-note">Les notifications sont bloquées par le navigateur. Autorisez-les dans les paramètres du site.</p>}
      {permission === "unsupported" && <p className="settings-note">Ce navigateur ne prend pas en charge les notifications.</p>}
      <p className="settings-note">{pushEnabled ? "Les rappels push dépendent de la disponibilité des services du navigateur et des tâches planifiées." : "Sans clés VAPID et stockage serveur configurés, seuls les rappels locaux sont disponibles."}</p>
    </section>

    <section className="panel">
      <h2>Installation de MONEY</h2>
      {installed ? <p>MONEY semble déjà installé sur cet appareil.</p> : <p>Installez MONEY pour l’ouvrir depuis l’écran d’accueil ou le menu des applications.</p>}
      {installPrompt && !installed ? <button className="hero-button" type="button" onClick={installApp}>Installer MONEY</button> : <p className="settings-note">{installed ? "Application installée." : "Si le bouton d’installation n’apparaît pas, ouvrez le menu du navigateur puis choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil »."}</p>}
    </section>

    <section className="panel">
      <h2>Données et confidentialité</h2>
      <p>Les préférences et favoris enregistrés sur cet appareil restent dans le stockage local du navigateur. Les données sportives et les estimations affichées proviennent des sources publiques du service.</p>
      <div className="settings-actions"><button className="settings-secondary" type="button" onClick={exportData}>Exporter mes données locales</button><button className="settings-danger" type="button" onClick={resetData}>Réinitialiser les données locales</button></div>
      <p className="settings-note">L’export ne contient que les clés locales MONEY de ce navigateur. La réinitialisation n’efface pas les données du serveur.</p>
    </section>

    <section className="panel">
      <h2>À propos des estimations</h2>
      <p>Les probabilités sont des estimations statistiques, pas des certitudes. La confiance mesure la solidité des données et reste distincte de la probabilité. Les cotes ne sont affichées que lorsqu’une source les fournit.</p>
      <p className="settings-note">MONEY est gratuit. Aucun pari n’est placé depuis cette application. Jeu responsable · 18+.</p>
    </section>
    {message && <p className="settings-feedback" role="status">{message}</p>}
  </div>;
}

function localStorageSafeEnabled() {
  try { return typeof window !== "undefined" && localStorage.getItem("money-match-alerts-enabled") === "true"; }
  catch { return false; }
}
