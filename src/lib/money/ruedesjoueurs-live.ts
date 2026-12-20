import { parseDocument } from "htmlparser2";
import type { AnyNode, Element } from "domhandler";

export type RueDesJoueursLiveMatch = {
  id: string;
  competition: string;
  home: string;
  away: string;
  score: [number, number];
  status: "live";
  statusLabel: string;
  startsAt?: string;
};

const BASE_URL = "https://www.ruedesjoueurs.com";
const isElement = (node: AnyNode): node is Element => "name" in node && "attribs" in node;
const childrenOf = (node: AnyNode): AnyNode[] => "children" in node ? node.children : [];
const hasClass = (node: Element, className: string) => (node.attribs.class ?? "").split(/\s+/).includes(className);

function textContent(node: AnyNode): string {
  if (node.type === "text") return node.data;
  if (node.type === "comment") return "";
  return childrenOf(node).map(textContent).join("");
}

function findElements(root: AnyNode, predicate: (node: Element) => boolean): Element[] {
  const result: Element[] = [];
  const visit = (nodes: AnyNode[]) => {
    for (const current of nodes) {
      if (!isElement(current)) continue;
      if (predicate(current)) result.push(current);
      visit(childrenOf(current));
    }
  };
  visit(childrenOf(root));
  return result;
}

function getCompetition(card: Element) {
  const group = isElement(card.parent as AnyNode) ? card.parent as Element : undefined;
  const heading = group && findElements(group, (node) => /^h[1-4]$/.test(node.name))[0];
  const headingText = heading?.children.filter((child) => !(isElement(child) && child.name === "small")).map(textContent).join("");
  const label = headingText?.replace(/\s+/g, " ").trim();
  return label && !/^cup$/i.test(label) ? label : "Football";
}

function getMatchId(card: Element, home: string, away: string) {
  const link = findElements(card, (node) => node.name === "a" && !!node.attribs.href)
    .map((node) => {
      try { return new URL(node.attribs.href, BASE_URL).pathname; } catch { return ""; }
    })
    .find((path) => /^\/pronostic\/[a-z0-9-]+-\d+\.html$/i.test(path));
  const id = link?.match(/-(\d+)\.html$/)?.[1];
  if (id) return id;
  const slug = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug(home)}-${slug(away)}`;
}

export function parseRueDesJoueursLive(html: string): RueDesJoueursLiveMatch[] {
  const document = parseDocument(html);
  const cards = findElements(document, (node) => node.name === "article" && hasClass(node, "m"));
  const matches = new Map<string, RueDesJoueursLiveMatch>();

  for (const card of cards) {
    const elements = findElements(card, () => true);
    const teamNodes = elements.filter((node) => node.name === "span" && hasClass(node, "tm"));
    const teams = teamNodes.map((team) => {
      const name = findElements(team, (node) => node.name === "span" && hasClass(node, "nm"))[0];
      return (name ? textContent(name) : textContent(team)).replace(/\s+/g, " ").trim();
    }).filter(Boolean);
    const scores = elements.filter((node) => node.name === "b" && hasClass(node, "gl"))
      .map((node) => Number(textContent(node).trim()));
    const liveLabel = elements.find((node) => node.name === "span" && hasClass(node, "lv"));
    if (teams.length !== 2 || scores.length !== 2 || scores.some((score) => !Number.isInteger(score)) || !liveLabel) continue;
    if (!/^live$/i.test(textContent(liveLabel).trim())) continue;

    const timeNode = elements.find((node) => node.name === "time" && node.attribs.datetime);
    const startsAt = timeNode?.attribs.datetime;
    if (startsAt) {
      const kickoff = Date.parse(startsAt);
      if (!Number.isFinite(kickoff) || kickoff > Date.now() + 5 * 60_000 || kickoff < Date.now() - 6 * 60 * 60_000) continue;
    }
    const id = getMatchId(card, teams[0], teams[1]);
    matches.set(id, {
      id,
      competition: getCompetition(card),
      home: teams[0],
      away: teams[1],
      score: [scores[0], scores[1]],
      status: "live",
      statusLabel: "En cours",
      ...(startsAt ? { startsAt } : {}),
    });
  }

  return [...matches.values()];
}

export const RUE_DES_JOUEURS_LIVE_URL = `${BASE_URL}/match-en-direct/foot.html`;
