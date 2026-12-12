import csv, json, os
from collections import defaultdict

src = os.path.join("backend", "data", "nigeria_polling_units.csv")
out_dir = os.path.join("data", "pu_states")
os.makedirs(out_dir, exist_ok=True)

states = {}
by_state = defaultdict(list)

with open(src, mode="r", encoding="utf-8-sig", newline="") as f:
    for row in csv.DictReader(f):
        sc = (row.get("state_code") or "").strip()
        sn = (row.get("state_name") or "").strip()
        if not sc or not sn:
            continue
        rv = int(float(row.get("registered_voters") or 0))
        states[sc] = sn
        by_state[sc].append({
            "lc": (row.get("lga_code") or "").strip(),
            "ln": (row.get("lga_name") or "").strip(),
            "wc": (row.get("ward_code") or "").strip(),
            "wn": (row.get("ward_name") or "").strip(),
            "pc": (row.get("polling_unit_code") or "").strip(),
            "pn": (row.get("polling_unit_name") or "").strip(),
            "rv": rv
        })

state_list = [{"code": k, "name": v, "pu_count": len(by_state[k]), "total_voters": sum(x["rv"] for x in by_state[k])} for k, v in sorted(states.items(), key=lambda i: i[1])]
with open(os.path.join("data", "nigeria_states.json"), "w", encoding="utf-8") as f:
    json.dump({"source": "INEC Official Polling Unit Directory (Aggregate Counts Only - NDPA Compliant)", "states": state_list}, f, ensure_ascii=False)

for sc, rows in by_state.items():
    with open(os.path.join(out_dir, f"{sc}.json"), "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False)

print(f"Built {len(state_list)} states and {sum(len(v) for v in by_state.values())} official polling units!")
