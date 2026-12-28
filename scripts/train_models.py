#!/usr/bin/env python3
"""Autonomous, leakage-safe challenger training for MONEY.

Uses only the standard library. A small feed-forward neural network is trained
per sport and result market. Candidates are promoted only after a chronological
holdout beats a smoothed frequency baseline on multiclass Brier score.
"""
from __future__ import annotations
import json, math, os, random
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAPSHOT = ROOT / "data/snapshot.json"
OUTPUT = ROOT / "data/learned-models.json"
MIN_ROWS = int(os.getenv("MONEY_ML_MIN_ROWS", "200"))
SEED = 73129
DRAW_SPORTS = {"football", "australian-football", "rugby", "handball"}

def parse_date(value):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except Exception:
        return float("nan")

def eligible_finished_events(events, cutoff_timestamp):
    """Keep only completed results whose kickoff is strictly in the past."""
    return [
        event for event in events
        if event.get("status") == "finished"
        and outcome(event) is not None
        and math.isfinite(parse_date(event.get("startsAt", "")))
        and parse_date(event.get("startsAt", "")) < cutoff_timestamp
    ]


def outcome(event):
    score = event.get("score")
    if not isinstance(score, list) or len(score) != 2:
        return None
    if event.get("sport") not in DRAW_SPORTS and score[0] == score[1]:
        return None
    if event.get("sport") in DRAW_SPORTS:
        return 0 if score[0] > score[1] else 1 if score[0] == score[1] else 2
    return 0 if score[0] > score[1] else 1

def feature_vector(event, history):
    home, away = event.get("home"), event.get("away")
    sport = event.get("sport")
    target_kickoff = parse_date(event.get("startsAt", ""))
    prior = [
        e for e in history
        if e.get("status") == "finished" and e.get("score")
        and parse_date(e.get("startsAt", "")) < target_kickoff
        and parse_date(e.get("startsAt", "")) +
            (4 * 3600 if e.get("timeKnown") else 24 * 3600) < target_kickoff
    ]
    def team_stats(team):
        rows = [e for e in prior if team in (e.get("home"), e.get("away"))][-12:]
        if not rows:
            return [0.5, 0.0, 0.0, 0.0]
        pts, gf, ga = 0.0, 0.0, 0.0
        for e in rows:
            h, a = e["score"]
            own, opp = (h, a) if e.get("home") == team else (a, h)
            gf += own; ga += opp
            pts += 1 if own == opp else 3 if own > opp else 0
        n = len(rows)
        return [pts/(n*3), gf/n/4, ga/n/4, min(n,12)/12]
    hs, aw = team_stats(home), team_stats(away)
    h2h = [e for e in prior if {e.get("home"),e.get("away")} == {home,away}][-8:]
    h2h_home = []
    for e in h2h:
        y = outcome(e)
        if y is not None:
            winner = e.get("home") if e["score"][0] > e["score"][1] else e.get("away") if e["score"][1] > e["score"][0] else None
            h2h_home.append(0.5 if winner is None else 1.0 if winner == home else 0.0)
    return [hs[i] for i in range(4)] + [aw[i] for i in range(4)] + [
        hs[0]-aw[0], hs[1]-aw[2], aw[1]-hs[2],
        sum(h2h_home)/len(h2h_home) if h2h_home else 0.5,
        min(len(h2h),8)/8, min(len(prior),100)/100
    ]

def softmax(z):
    m=max(z); ex=[math.exp(max(-40,min(40,v-m))) for v in z]; s=sum(ex)
    return [v/s for v in ex]

def init_net(width, hidden, class_count, rng):
    return {"w1":[[rng.uniform(-0.25,0.25) for _ in range(width)] for _ in range(hidden)],
            "b1":[0.0]*hidden,
            "w2":[[rng.uniform(-0.25,0.25) for _ in range(hidden)] for _ in range(class_count)],
            "b2":[0.0]*class_count}

def predict(net, x):
    h=[math.tanh(sum(wi*xi for wi,xi in zip(row,x))+b) for row,b in zip(net["w1"],net["b1"])]
    return softmax([sum(wi*hi for wi,hi in zip(row,h))+b for row,b in zip(net["w2"],net["b2"])])

def train(rows, hidden, lr, epochs, seed, class_count):
    rng=random.Random(seed); net=init_net(len(rows[0][0]),hidden,class_count,rng)
    for _ in range(epochs):
        order=list(range(len(rows))); rng.shuffle(order)
        for idx in order:
            x,y=rows[idx]; h=[math.tanh(sum(wi*xi for wi,xi in zip(row,x))+b) for row,b in zip(net["w1"],net["b1"])]
            p=softmax([sum(wi*hi for wi,hi in zip(row,h))+b for row,b in zip(net["w2"],net["b2"])])
            dz=[p[j]-(1.0 if j==y else 0.0) for j in range(class_count)]
            dh=[sum(net["w2"][j][k]*dz[j] for j in range(class_count))*(1-h[k]*h[k]) for k in range(hidden)]
            for j in range(class_count):
                for k in range(hidden): net["w2"][j][k]-=lr*dz[j]*h[k]
                net["b2"][j]-=lr*dz[j]
            for k in range(hidden):
                for q in range(len(x)): net["w1"][k][q]-=lr*dh[k]*x[q]
                net["b1"][k]-=lr*dh[k]
    return net

def brier(rows, predictor):
    if not rows: return None
    total = 0.0
    for x, y in rows:
        probabilities = predictor(x)
        if not probabilities or y < 0 or y >= len(probabilities):
            return None
        total += sum((probabilities[j] - (1.0 if y == j else 0.0)) ** 2
                     for j in range(len(probabilities)))
    return total / len(rows)

def baseline(train_rows, class_count):
    counts=[1]*class_count
    for _,y in train_rows: counts[y]+=1
    total=sum(counts)
    probs=[v/total for v in counts]
    return lambda _x: probs

def main():
    snapshot=json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    events=snapshot.get("events",[])
    training_cutoff = datetime.now(timezone.utc).timestamp()
    finished=sorted(eligible_finished_events(events, training_cutoff),
                    key=lambda e:parse_date(e.get("startsAt","")))
    registry={"version":1,"trainedAt":datetime.now(timezone.utc).isoformat(),"policy":"chronological-holdout; 15% challenger blend only after at least 2% Brier improvement over smoothed frequency baseline; no external training dependency","models":{}}
    grouped=defaultdict(list)
    by_competition=defaultdict(list)
    for event in finished:
        by_competition[(event.get("sport","unknown"),event.get("competition","unknown"))].append(event)
    for competition_events in by_competition.values():
        for i,event in enumerate(competition_events):
            # Each row sees only earlier finished events in its own competition.
            x=feature_vector(event,competition_events[:i]); y=outcome(event)
            if y is not None: grouped[event.get("sport","unknown")].append((parse_date(event.get("startsAt","")),x,y))
    promoted=0
    for sport, rows in grouped.items():
        rows.sort(key=lambda r:r[0]); n=len(rows)
        if n < MIN_ROWS: 
            registry["models"][sport+":result"]={"status":"insufficient-data","observations":n,"minimum":MIN_ROWS}
            continue
        split=max(int(n*0.8),n-500)
        train_rows=[(x,y) for _,x,y in rows[:split]]
        valid_rows=[(x,y) for _,x,y in rows[split:]]
        if len(valid_rows)<40:
            registry["models"][sport+":result"]={"status":"insufficient-validation-data","observations":n}
            continue
        class_count=3 if sport in DRAW_SPORTS else 2
        classes=["home","draw","away"] if class_count==3 else ["home","away"]
        base=baseline(train_rows,class_count); base_score=brier(valid_rows,base)
        candidates=[]
        for hidden in (8,16):
            for lr in (0.003,0.01):
                net=train(train_rows,hidden,lr,12,SEED+hidden+int(lr*10000),class_count)
                score=brier(valid_rows,lambda x,n=net:predict(n,x))
                candidates.append((score,hidden,lr,net))
        candidates.sort(key=lambda c:c[0])
        score,hidden,lr,net=candidates[0]
        # A meaningful, conservative promotion gate; otherwise retain incumbent.
        wins=score is not None and base_score is not None and score < base_score*0.98
        registry["models"][sport+":result"]={
            "status":"challenger-approved" if wins else "challenger-rejected",
            "market":"result","observations":n,"trainingObservations":len(train_rows),
            "validationObservations":len(valid_rows),"validationBrier":round(score,6),
            "baselineBrier":round(base_score,6),"improvement":round((base_score-score)/base_score,6) if base_score else 0,
            "architecture":{"type":"mlp-tanh-softmax","inputSize":len(rows[0][1]),"hiddenSize":hidden,"classes":classes},
            "learningRate":lr,
            "featureNames":["home_points_rate","home_goals_for_scaled","home_goals_against_scaled","home_sample","away_points_rate","away_goals_for_scaled","away_goals_against_scaled","away_sample","points_rate_diff","home_attack_vs_away_defence","away_attack_vs_home_defence","h2h_home_rate","h2h_sample","sport_history_depth"],
            "network":net if wins else None,
            "promotionRule":"Validation Brier must improve by at least 2% over smoothed frequency baseline."
        }
        promoted += int(wins)
    registry["summary"]={"sportsEvaluated":len(grouped),"approvedChallengers":promoted,
                         "note":"Only result-market neural challengers are trained by this first autonomous trainer. Other markets remain on their existing validated engines until market-specific labels and settlement data are available."}
    if OUTPUT.exists():
        try:
            previous=json.loads(OUTPUT.read_text(encoding="utf-8"))
            comparison_fields = ("status", "market", "observations", "trainingObservations",
                                 "validationObservations", "validationBrier", "baselineBrier",
                                 "improvement", "architecture", "network")
            def comparable_approved(models):
                return {
                    sport: {field:entry.get(field) for field in comparison_fields}
                    for sport,entry in models.items()
                    if entry.get("status") == "challenger-approved"
                }
            previous_approved = comparable_approved(previous.get("models",{}))
            current_approved = comparable_approved(registry.get("models",{}))
            if previous_approved == current_approved and previous.get("summary")==registry.get("summary"):
                print("Autonomous training: candidats approuvés inchangés; aucun commit nécessaire.")
                return
        except (OSError, ValueError):
            pass
    OUTPUT.write_text(json.dumps(registry,separators=(",",":")),encoding="utf-8")
    print("Autonomous training:",len(grouped),"sports;",promoted,"approved challengers;",OUTPUT)

if __name__=="__main__": main()
