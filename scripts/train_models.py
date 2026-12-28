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
    target_cutoff = parse_date(event.get("startsAt", ""))
    prior = [e for e in history if e.get("status") == "finished" and e.get("score")
             and parse_date(e.get("startsAt", "")) < target_cutoff
             and parse_date(e.get("startsAt", "")) +
                 (4 * 3600 if e.get("timeKnown", False) else 24 * 3600) < target_cutoff]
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
        total += sum((probabilities[j] - (1.0 if y == j else 0.0)) ** 2
                     for j in range(len(probabilities)))
    return total / len(rows)

def chronological_partitions(rows):
    """Return train, tuning and untouched test partitions in strict time order."""
    n = len(rows)
    train_end = int(n * 0.70)
    tune_end = int(n * 0.85)
    if train_end < 100 or tune_end - train_end < 30 or n - tune_end < 30:
        return None
    return rows[:train_end], rows[train_end:tune_end], rows[tune_end:]


def baseline(train_rows, class_count):
    counts=[1]*class_count
    for _,y in train_rows: counts[y]+=1
    total=sum(counts)
    probs=[v/total for v in counts]
    return lambda _x: probs

def main():
    snapshot=json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    events=snapshot.get("events",[])
    finished=sorted([e for e in events if e.get("status")=="finished" and outcome(e) is not None],
                    key=lambda e:parse_date(e.get("startsAt","")))
    registry={"version":1,"trainedAt":datetime.now(timezone.utc).isoformat(),"policy":"chronological train/tune/test; hyperparameters selected on tuning period; promotion only on untouched final-test Brier improvement of at least 2%","models":{}}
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
        # Three chronological partitions: candidate selection never sees the
        # final test period. This prevents hyperparameter-selection leakage.
        partitions=chronological_partitions(rows)
        if partitions is None:
            registry["models"][sport+":result"]={"status":"insufficient-validation-data","observations":n,
                "required":"at least 100 training, 30 tuning and 30 untouched test rows"}
            continue
        train_part,tune_part,test_part=partitions
        train_rows=[(x,y) for _,x,y in train_part]
        tune_rows=[(x,y) for _,x,y in tune_part]
        final_train_rows=[(x,y) for _,x,y in train_part+tune_part]
        test_rows=[(x,y) for _,x,y in test_part]
        class_count=3 if sport in DRAW_SPORTS else 2
        classes=["home","draw","away"] if class_count==3 else ["home","away"]
        candidates=[]
        for hidden in (8,16):
            for lr in (0.003,0.01):
                candidate=train(train_rows,hidden,lr,12,SEED+hidden+int(lr*10000),class_count)
                score=brier(tune_rows,lambda x,n=candidate:predict(n,x))
                candidates.append((score,hidden,lr))
        candidates=[candidate for candidate in candidates if candidate[0] is not None and math.isfinite(candidate[0])]
        if not candidates:
            registry["models"][sport+":result"]={"status":"training-failed","observations":n}
            continue
        candidates.sort(key=lambda candidate:candidate[0])
        tune_score,hidden,lr=candidates[0]
        # Refit the selected configuration on train+tuning data, then evaluate
        # exactly once on the untouched latest chronological test segment.
        net=train(final_train_rows,hidden,lr,12,SEED+hidden+int(lr*10000),class_count)
        base=baseline(final_train_rows,class_count)
        base_score=brier(test_rows,base)
        score=brier(test_rows,lambda x,n=net:predict(n,x))
        wins=score is not None and base_score is not None and score < base_score*0.98
        registry["models"][sport+":result"]={
            "status":"challenger-approved" if wins else "challenger-rejected",
            "observations":n,"trainingObservations":len(final_train_rows),
            "tuningObservations":len(tune_rows),"validationObservations":len(test_rows),
            "tuningBrier":round(tune_score,6),"validationBrier":round(score,6),
            "baselineBrier":round(base_score,6),
            "improvement":round((base_score-score)/base_score,6) if base_score else 0,
            "architecture":{"type":"mlp-tanh-softmax","inputSize":len(rows[0][1]),"hiddenSize":hidden,"classes":classes},
            "learningRate":lr,
            "featureNames":["home_points_rate","home_goals_for_scaled","home_goals_against_scaled","home_sample","away_points_rate","away_goals_for_scaled","away_goals_against_scaled","away_sample","points_rate_diff","home_attack_vs_away_defence","away_attack_vs_home_defence","h2h_home_rate","h2h_sample","sport_history_depth"],
            "network":net if wins else None,
            "promotionRule":"Untouched final chronological test Brier must improve by at least 2% over smoothed frequency baseline."
        }
        promoted += int(wins)
    registry["summary"]={"sportsEvaluated":len(grouped),"approvedChallengers":promoted,
                         "note":"Only result-market neural challengers are trained by this first autonomous trainer. Other markets remain on their existing validated engines until market-specific labels and settlement data are available."}
    if OUTPUT.exists():
        try:
            previous=json.loads(OUTPUT.read_text(encoding="utf-8"))
            if previous.get("models")==registry.get("models") and previous.get("summary")==registry.get("summary"):
                print("Autonomous training: registry inchangé; aucun commit nécessaire.")
                return
        except (OSError, ValueError):
            pass
    OUTPUT.write_text(json.dumps(registry,separators=(",",":")),encoding="utf-8")
    print("Autonomous training:",len(grouped),"sports;",promoted,"approved challengers;",OUTPUT)

if __name__=="__main__": main()
