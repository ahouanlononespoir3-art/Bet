import { parseDocument } from "htmlparser2";
import type { AnyNode, Element } from "domhandler";

export type MatchHighlight = {
  player: string;
  minute: string;
  type: "goal" | "yellow-card" | "red-card";
  side: "home" | "away";
};

export type MatchStat = { label: string; home: string; away: string };

export type PariFootMatchDetails = {
  title: string;
  articleHome: string;
  articleAway: string;
  halfTimeScore?: [number, number];
  summary?: { goals: number; cards: number };
  events: MatchHighlight[];
  stats: MatchStat[];
};

const isElement = (node: AnyNode): node is Element => "name" in node && "attribs" in node;
const childrenOf = (node: AnyNode): AnyNode[] => "children" in node ? node.children : [];
const hasClass = (node: Element, name: string) => (node.attribs.class ?? "").split(/\s+/).includes(name);
const hasClassPart = (node: Element, part: string) => (node.attribs.class ?? "").includes(part);

function textContent(node: AnyNode): string {
  if (node.type === "text") return node.data;
  if (node.type === "comment") return "";
  return childrenOf(node).map(textContent).join("");
}

function findElements(root: AnyNode, predicate: (node: Element) => boolean): Element[] {
  const result: Element[] = [];
  const pending = [...childrenOf(root)];
  while (pending.length) {
    const current = pending.pop()!;
    if (!isElement(current)) continue;
    if (predicate(current)) result.push(current);
    pending.push(...childrenOf(current));
  }
  return result;
}

const cleanText = (value: string) => value.replace(/\s+/g, " ").trim();

export function normalizeMatchTeam(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(fc|afc|cf|sc|club)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

export function parsePariFootMatchDetails(html: string): PariFootMatchDetails | null {
  const document = parseDocument(html);
  const elements = findElements(document, () => true);
  const title = cleanText(textContent(elements.find((node) => node.name === "h1") ?? document));
  const heading = title.match(/^(?:Pronostic\s+)?(.+?)\s+vs\.?\s+(.+)$/i);
  if (!heading) return null;

  const articleHome = cleanText(heading[1]);
  const articleAway = cleanText(heading[2]);
  const halfTimeText = elements.find((node) => node.name === "span" && /^(?:mi-temps|half.?time)\b/i.test(cleanText(textContent(node))));
  const halfTimeMatch = halfTimeText && cleanText(textContent(halfTimeText)).match(/(\d+)\s*[-–:]\s*(\d+)/);
  const summaryText = elements.find((node) => node.name === "p" && /\d+\s+but[s]?\s*[-–,·]\s*\d+\s+carton[s]?/i.test(cleanText(textContent(node))));
  const summaryMatch = summaryText && cleanText(textContent(summaryText)).match(/(\d+)\s+but[s]?\s*[-–,·]\s*(\d+)\s+carton[s]?/i);

  const events: MatchHighlight[] = [];
  for (const node of elements.filter((candidate) => candidate.name === "div" && hasClassPart(candidate, "items-center") &&
    (hasClass(candidate, "flex-row") || hasClass(candidate, "flex-row-reverse")))) {
    const rowText = cleanText(textContent(node));
    if (rowText.length > 120) continue;
    const minuteMatch = rowText.match(/(\d{1,3}(?:\+\d{1,2})?)\s*['’]$/);
    if (!minuteMatch) continue;
    const type = /carton\s+rouge|red card/i.test(rowText) ? "red-card"
      : /carton\s+jaune|yellow card/i.test(rowText) ? "yellow-card" : "goal";
    const player = rowText.slice(0, minuteMatch.index).replace(/carton\s+(?:rouge|jaune)|red card|yellow card/ig, "").trim();
    if (!player) continue;
    events.push({ player, minute: `${minuteMatch[1]}′`, type, side: hasClass(node, "flex-row-reverse") ? "away" : "home" });
  }

  const knownStats = new Map([
    ["corners", "Corners"], ["fautes", "Fautes"], ["tirs", "Tirs"], ["tirs cadres", "Tirs cadrés"],
    ["tirs non cadres", "Tirs non cadrés"], ["possession", "Possession"], ["hors jeu", "Hors-jeu"],
    ["arrets", "Arrêts"], ["cartons jaunes", "Cartons jaunes"], ["cartons rouges", "Cartons rouges"],
  ]);
  const stats: MatchStat[] = [];
  for (const row of elements.filter((candidate) => candidate.name === "div" && hasClassPart(candidate, "grid-cols-[1fr_auto_1fr]"))) {
    const spans = childrenOf(row).filter(isElement).filter((child) => child.name === "span");
    if (spans.length < 3) continue;
    const values = [cleanText(textContent(spans[0])), cleanText(textContent(spans[2]))];
    const labelKey = cleanText(textContent(spans[1])).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const label = knownStats.get(labelKey);
    if (!label || !values.every((value) => /^\d+(?:[.,]\d+)?\s*%?$/.test(value))) continue;
    stats.push({ label, home: values[0], away: values[1] });
  }

  const seen = new Set<string>();
  const uniqueEvents = events.filter((event) => {
    const key = `${event.minute}|${event.player}|${event.type}|${event.side}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => {
    const minuteValue = (value: string) => {
      const [minute, extra] = value.replace("′", "").split("+").map(Number);
      return minute + (extra ?? 0) / 100;
    };
    return minuteValue(a.minute) - minuteValue(b.minute);
  });

  return {
    title,
    articleHome,
    articleAway,
    ...(halfTimeMatch ? { halfTimeScore: [Number(halfTimeMatch[1]), Number(halfTimeMatch[2])] as [number, number] } : {}),
    ...(summaryMatch ? { summary: { goals: Number(summaryMatch[1]), cards: Number(summaryMatch[2]) } } : {}),
    events: uniqueEvents,
    stats,
  };
}
