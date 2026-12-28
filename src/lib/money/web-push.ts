const reminderMinutes = new Set([5, 10, 15, 30]);

export function isAllowedPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && (
      host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host.endsWith(".push.services.mozilla.com") ||
      host === "web.push.apple.com" ||
      host.endsWith(".notify.windows.com")
    );
  } catch {
    return false;
  }
}

export function isValidPushKey(value: unknown, minimumLength: number) {
  return typeof value === "string" && value.length >= minimumLength && value.length <= 200 && /^[A-Za-z0-9_-]+$/.test(value);
}

export function isAllowedReminderMinutes(value: unknown) {
  const minutes = Number(value);
  return Number.isInteger(minutes) && reminderMinutes.has(minutes);
}