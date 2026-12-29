"""Deterministic itinerary constraints. Unknown data remains unknown."""
from copy import deepcopy
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from math import isfinite

CATEGORIES = ("rail", "lodging", "local", "tickets", "gifts", "food", "entertainment")

def amount(value):
    if value is None or value == "":
        return None
    try:
        result = Decimal(str(value))
    except InvalidOperation:
        raise ValueError("金额不正确")
    if not result.is_finite() or result < 0 or result > 10000000:
        raise ValueError("金额不正确")
    return round(float(result), 2)

def stamp(value):
    if not value:
        return None
    try:
        result = datetime.fromisoformat(str(value))
        if result.tzinfo:
            raise ValueError("请使用目的地当地时间")
        return result
    except (TypeError, ValueError):
        raise ValueError("日期时间不正确")

def budget(plan):
    supplied = plan.get("costs", {})
    if not isinstance(supplied, dict):
        raise ValueError("费用格式不正确")
    rows = []
    for category in CATEGORIES:
        value = supplied.get(category, 0 if category in ("gifts", "entertainment") else None)
        low = amount(value.get("min")) if isinstance(value, dict) else amount(value)
        high = amount(value.get("max")) if isinstance(value, dict) else low
        if low is not None and high is not None and high < low:
            raise ValueError("费用区间不正确")
        rows.append({"category": category, "min": low, "max": high})
    known = round(sum(r["min"] or 0 for r in rows), 2)
    upper = round(sum(r["max"] or 0 for r in rows), 2)
    missing = [r["category"] for r in rows if r["min"] is None or r["max"] is None]
    limit = amount(plan.get("budget"))
    maximum = amount(plan.get("budgetMaximum")) if plan.get("allowBudgetIncrease") else limit
    if plan.get("allowBudgetIncrease") and maximum is None:
        raise ValueError("请填写允许的最高预算")
    if limit is not None and maximum is not None and maximum < limit:
        raise ValueError("最高预算不能小于原预算")
    hard = known > maximum if maximum is not None else False
    return {"rows": rows, "known": known, "upperKnown": upper, "missing": missing,
            "complete": not missing, "limit": limit, "maximum": maximum, "hardConflict": hard,
            "possibleConflict": maximum is not None and upper > maximum,
            "requiresRelaxation": limit is not None and known > limit and not hard}

def evaluate(plan):
    if not isinstance(plan, dict):
        raise ValueError("计划格式不正确")
    stops = deepcopy(plan.get("stops", []))
    if not isinstance(stops, list) or len(stops) > 100:
        raise ValueError("地点数量不正确")
    ids = [s.get("id") for s in stops if isinstance(s, dict)]
    if len(ids) != len(stops) or any(not i or not isinstance(i, str) for i in ids) or len(set(ids)) != len(ids):
        raise ValueError("地点编号不正确")
    cursor = stamp(plan.get("startAt"))
    conflicts, unknown, scheduled = [], [], []
    previous_day = None
    day_starts = plan.get('dayStarts', {})
    if not isinstance(day_starts, dict):
        raise ValueError('每日出发时间格式不正确')
    for node in stops:
        if node.get("state") == "skipped":
            continue
        day = node.get('day', 1)
        if isinstance(day, bool) or not isinstance(day, int) or not 1 <= day <= 30:
            raise ValueError('旅行天数不正确')
        if previous_day is not None and day < previous_day:
            raise ValueError('请按旅行日期排列地点')
        if previous_day != day:
            if str(day) in day_starts:
                cursor = stamp(day_starts[str(day)])
            elif previous_day is not None:
                cursor = None
        previous_day = day
        minutes = node.get("minutes", 60)
        if isinstance(minutes, bool) or not isinstance(minutes, (int, float)) or not isfinite(minutes) or minutes < 5 or minutes > 1440:
            raise ValueError("停留时长须为5至1440分钟")
        travel = node.get("travelMinutes")
        if travel is None:
            unknown.append({"id": node["id"], "field": "travelMinutes"})
            cursor = None
        elif isinstance(travel, bool) or not isinstance(travel, (int, float)) or not isfinite(travel) or travel < 0 or travel > 10080:
            raise ValueError("交通时长不正确")
        elif cursor:
            cursor += timedelta(minutes=travel)
        explicit = stamp(node.get("startAt"))
        earliest = stamp(node.get("windowStart"))
        latest = stamp(node.get("windowEnd"))
        if earliest and latest and earliest > latest:
            raise ValueError("体验时间窗口不正确")
        if explicit:
            if cursor and cursor > explicit:
                conflicts.append({"id": node["id"], "kind": "arrival", "expected": explicit.isoformat(), "earliest": cursor.isoformat()})
            cursor = max(cursor, explicit) if cursor else explicit
        if cursor and earliest:
            cursor = max(cursor, earliest)
        end = cursor + timedelta(minutes=minutes) if cursor else None
        if latest and end and end > latest:
            conflicts.append({"id": node["id"], "kind": "window", "latest": latest.isoformat(), "end": end.isoformat()})
        if not cursor:
            unknown.append({"id": node["id"], "field": "startAt"})
        scheduled.append({**node, "computedStart": cursor.isoformat(timespec="minutes") if cursor else None,
                          "computedEnd": end.isoformat(timespec="minutes") if end else None})
        cursor = end
    deadline = stamp(plan.get("returnDeadline"))
    latest_return = stamp(plan.get("returnMaximum")) if plan.get("allowTimeIncrease") else deadline
    if plan.get("allowTimeIncrease") and latest_return is None:
        raise ValueError("请填写最晚返程时间")
    if deadline and latest_return and latest_return < deadline:
        raise ValueError("最晚返程不能早于原返程要求")
    arrival = stamp(plan.get("returnArrival"))
    departure = stamp(plan.get("returnDeparture"))
    return_ready = cursor
    if departure:
        for field in ('returnTravelMinutes', 'returnBufferMinutes'):
            value = plan.get(field)
            if value is None:
                unknown.append({'field':field})
            elif isinstance(value,bool) or not isinstance(value,(int,float)) or not isfinite(value) or not 0 <= value <= 10080:
                raise ValueError('返程接驳和候车时间不正确')
            elif return_ready:
                return_ready += timedelta(minutes=value)
    if return_ready and departure and return_ready > departure:
        conflicts.append({"kind": "returnDeparture", "departure": departure.isoformat(), "earliest": return_ready.isoformat()})
    if arrival and latest_return and arrival > latest_return:
        conflicts.append({"kind": "returnArrival", "arrival": arrival.isoformat(), "deadline": latest_return.isoformat()})
    if departure and arrival and departure > arrival:
        conflicts.append({"kind": "trainOrder"})
    if deadline and not arrival:
        unknown.append({"field": "returnArrival"})
    costs = budget(plan)
    if costs["hardConflict"]:
        conflicts.append({"kind": "budget", "known": costs["known"], "maximum": costs["maximum"]})
    unknown += [{"field": "costs." + c} for c in costs["missing"]]
    return {"stops": scheduled, "costs": costs, "conflicts": conflicts, "unknown": unknown,
            "canFinalize": not conflicts, "fullyVerified": not conflicts and not unknown and not costs['possibleConflict']}

def preview(plan, change):
    candidate = deepcopy(plan)
    node_id = change.get("id")
    index = next((i for i, s in enumerate(candidate.get("stops", [])) if s["id"] == node_id), None)
    if index is None:
        raise ValueError("地点不存在")
    minutes = change.get("minutes")
    if isinstance(minutes, bool) or not isinstance(minutes, (int, float)) or not isfinite(minutes) or minutes < 0 or minutes > 1440:
        raise ValueError("增加时长不正确")
    candidate["stops"][index]["minutes"] += minutes
    before = evaluate(plan)
    after = evaluate(candidate)
    dropped = []
    # Preserve locked and reserved nodes. Only propose removing optional later nodes.
    while any(c["kind"] in ("arrival", "window", "returnDeparture") for c in after["conflicts"]):
        removable = next((s for s in candidate["stops"][index + 1:]
                          if not s.get("locked") and not s.get("reserved") and s.get("state") not in ("done", "skipped", "arrived")), None)
        if not removable:
            break
        candidate["stops"].remove(removable)
        alternatives = candidate.setdefault('alternatives', [])
        if not any(n.get('id') == removable['id'] for n in alternatives):
            alternatives.append(deepcopy(removable))
        dropped.append({"id": removable["id"], "name": removable.get("name", "")})
        after = evaluate(candidate)
    old_times = {s["id"]: s for s in before["stops"]}
    changes = [{"id": s["id"], "name": s.get("name"), "before": old_times.get(s["id"], {}).get("computedStart"),
                "after": s["computedStart"]} for s in after["stops"]
               if old_times.get(s["id"], {}).get("computedStart") != s["computedStart"]]
    return {"candidate": candidate, "before": before, "after": after, "dropped": dropped, "changes": changes,
            "edits": [{"name": candidate['stops'][index].get('name',''), "before": str(plan['stops'][index]['minutes'])+' 分钟', "after": str(candidate['stops'][index]['minutes'])+' 分钟'}]}
