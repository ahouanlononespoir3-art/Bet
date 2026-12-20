import { parseDocument } from "htmlparser2";
import type { AnyNode, Element } from "domhandler";

export type LiveScoreMatch = {
  id: string;
  competition: string;
  home: string;
  away: string;
  score: [number, number];
  halfTimeScore?: [number, number];
  status: "live" | "halftime" | "finished";
  statusLabel: string;
  goalEvents: { player: string; minute: string }[];
};

const hasClass = (node: Element, className: string) => (node.attribs.class ?? "").split(/\s+/).includes(className);
const hasClassPart = (node: Element, part: string) => (node.attribs.class ?? "").includes(part);
const isElement = (node: AnyNode): node is Element => "name" in node && "attribs" in node;
const childrenOf = (node: AnyNode): AnyNode[] => "children" in node ? node.children : [];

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

function withoutBadgeText(node: Element) {
  return node.children.filter((child) => !(isElement(child) && child.name === "span"))
    .map(textContent).join("").replace(/\s+/g, " ").trim();
}

const slug = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function parsePariFootLive(html: string): LiveScoreMatch[] {
  const document = parseDocument(html);
  const allElements = findElements(document, () => true);
  const matches = new Map<string, LiveScoreMatch>();

  for (const container of allElements.filter((node) => node.name === "div" && (node.attribs.id ?? "").startsWith("league-"))) {
    const leagueId = container.attribs.id;
    const leagueLink = allElements.find((node) => node.name === "a" && node.attribs.href === `#${leagueId}`);
    const competition = leagueLink ? withoutBadgeText(leagueLink) || "Football" : "Football";
    const buttons = findElements(container, (node) => node.name === "button" && hasClass(node, "w-full") && hasClass(node, "text-left"));

    for (const card of buttons) {
      const spans = findElements(card, (node) => node.name === "span");
      const teamNodes = spans.filter((node) => hasClassPart(node, "font-semibold") && hasClassPart(node, "truncate"));
      const labels = teamNodes.map((node) => textContent(node).trim()).filter(Boolean);
      const teams = labels.length >= 2 ? [labels[0], labels[labels.length - 1]] : [];
      const scores = spans.filter((node) => hasClassPart(node, "font-black") && hasClassPart(node, "tabular-nums"))
        .map((node) => Number(textContent(node).trim())).filter(Number.isInteger).slice(0, 2);
      if (teams.length !== 2 || scores.length !== 2) continue;

      const statusBadge = findElements(card, (node) => node.name === "div" && hasClassPart(node, "rounded-full") && hasClassPart(node, "font-bold"))[0];
      const statusSpan = spans.find((node) => hasClassPart(node, "tabular-nums"));
      const rawStatus = (statusBadge ? textContent(statusBadge) : statusSpan ? textContent(statusSpan) : "").replace(/\s+/g, " ").trim();
      const normalizedStatus = rawStatus.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const status = /mi-temps|half.?time|pause/.test(normalizedStatus) ? "halftime"
        : /termine|fini|finished|full.?time/.test(normalizedStatus) ? "finished" : "live";
      const statusLabel = rawStatus || (status === "halftime" ? "Mi-temps" : status === "finished" ? "Terminé" : "En cours");
      const cardText = textContent(card).replace(/\s+/g, " ").trim();
      const halfTime = cardText.match(/MT\s*:\s*(\d+)\s*-\s*(\d+)/i);
      const halfTimeScore = halfTime ? [Number(halfTime[1]), Number(halfTime[2])] as [number, number] : undefined;
      const goalEvents = spans.filter((node) => hasClassPart(node, "font-semibold") && !hasClassPart(node, "truncate")).flatMap((playerNode) => {
        const player = textContent(playerNode).trim();
        const playerBlockText = playerNode.parent ? textContent(playerNode.parent as AnyNode) : "";
        const minute = playerBlockText.match(/(\d{1,3}(?:\+\d{1,2})?['’])/);
        if (!player || !minute) return [];
        return [{ player, minute: minute[1] }];
      });
      const id = `${leagueId}-${slug(teams[0])}-${slug(teams[1])}`;

      matches.set(id, {
        id,
        competition,
        home: teams[0],
        away: teams[1],
        score: [scores[0], scores[1]],
        ...(halfTimeScore && halfTimeScore[0] <= scores[0] && halfTimeScore[1] <= scores[1] ? { halfTimeScore } : {}),
        status,
        statusLabel,
        goalEvents,
      });
    }
  }

  return [...matches.values()];
}
