# -*- coding: utf-8 -*-
"""核心查询逻辑：纯 Python，不依赖 MCP 框架，便于本地自测与移植。

数据来源均为本项目已核实的静态 JSON。所有返回值原样取自数据，
不做推算、不编造。时刻为当日分钟数（0-1439），跨夜按次日 +1 日标注。
"""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"

STATIC_DISCLAIMER = (
    "车次数据为采集于 2026-11-22 的静态记录（对应乘车日 11-27 至 11-29），"
    "非实时余票；票价、时刻随 12306 浮动，出发前请核实，本结果不构成购票承诺。"
)
NO_TRAIN = "当日无符合该方案筛选条件的车次（不等于该城市无铁路）。"

_CACHE = {}


def _load(name):
    if name not in _CACHE:
        with open(DATA / name, encoding="utf-8") as source:
            _CACHE[name] = json.load(source)
    return _CACHE[name]


def hhmm(minutes):
    """分钟数转 HH:MM。None 返回空。"""
    if minutes is None:
        return ""
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def resolve_city(name, entries=None):
    """把用户输入的城市名解析为标准城市名。精确 > 别名 > 子串。"""
    entries = entries or _load("城市独特性评分.json")["entries"]
    if not name:
        return None
    name = str(name).strip()
    # 精确
    for e in entries:
        if e["name"] == name:
            return e["name"]
    # 别名
    for e in entries:
        if name in e.get("aliases", []):
            return e["name"]
    # 子串（输入含标准名，或标准名含输入）
    for e in entries:
        if name in e["name"] or e["name"] in name:
            return e["name"]
    return None


def query_trains(city, leg=None, category=None):
    """查询真实周末车次。city 必填；leg/category 可选过滤。

    返回 dict：{ok, city, disclaimer, plans:[...], message}
    车次字段全部原样取自静态表，不推算。
    """
    std = resolve_city(city)
    if not std:
        return {"ok": False, "message": f"资料库中未找到城市「{city}」，请检查城市名。"}

    recs = [r for r in _load("周末铁路车次.json")["records"] if r["city"] == std]
    if leg:
        recs = [r for r in recs if r["leg"] == leg]
    if category:
        recs = [r for r in recs if r["category"] == category]

    plans = []
    for r in recs:
        if r.get("train") in (None, "", "无") or r.get("depart") is None:
            plans.append({"leg": r["leg"], "category": r["category"], "available": False,
                          "note": NO_TRAIN})
            continue
        dep, arr = r["depart"], r["arrive"]
        overnight = arr is not None and arr < dep  # 跨零点按次日
        plans.append({
            "leg": r["leg"],
            "category": r["category"],
            "available": True,
            "train": r["train"],
            "depart": hhmm(dep),
            "arrive": hhmm(arr) + ("（+1日）" if overnight else ""),
            "origin": r.get("origin"),
            "destination": r.get("destination"),
            "duration_min": r.get("duration"),
            "price_cny": r.get("price"),
        })

    available = [p for p in plans if p["available"]]
    msg = f"查到 {std} 的 {len(available)} 条表内车次方案。"
    if not available:
        msg = f"{std}：" + NO_TRAIN
    return {"ok": True, "city": std, "disclaimer": STATIC_DISCLAIMER,
            "plans": plans, "message": msg}


def query_destination(city):
    """查询目的地语义资料：评分、理由、月份、景点、风土、车站、来源。

    不含车次数据（车次走 query_trains）。"""
    std = resolve_city(city)
    if not std:
        return {"ok": False, "message": f"资料库中未找到城市「{city}」，请检查城市名。"}

    score = _load("城市独特性评分.json")
    folk = _load("地方风土资料.json")
    route = _load("线路补充资料.json")

    entry = next((e for e in score["entries"] if e["name"] == std), None)
    profile = None
    for p in folk["profiles"]:
        if std in p["names"]:
            profile = p
            break

    route_name = "未归类线路"
    if entry and entry.get("routes"):
        try:
            route_name = score["routes"][entry["routes"][0]]["name"]
        except (IndexError, TypeError):
            pass

    # 接驳提示：从线路补充资料 rows 中找本城
    note = ""
    for r in route.get("routes", []):
        for line in (r.get("rows") or "").splitlines():
            cols = line.split("|")
            if cols and cols[0] == std and len(cols) >= 5:
                note = cols[4].strip()
                break
        if note:
            break

    result = {
        "ok": True, "city": std,
        "route": route_name,
        "zone": (entry or {}).get("zone", ""),
        "score": (entry or {}).get("score"),
        "score_note": "编者主观判断，依据稀缺性、原真性、地域辨识度。",
        "reason": (entry or {}).get("reason", "资料未覆盖。"),
        "months": (entry or {}).get("months", []),
        "sights": (entry or {}).get("sights", ""),
        "tags": (entry or {}).get("tags", []),
        "beijing_stations": (entry or {}).get("stations", []),
        "access_note": note or "资料未覆盖。",
    }
    if profile:
        result["folk"] = {k: profile[k] for k in ("geo", "history", "culture", "food", "custom")
                          if profile.get(k)}
        cl = score["climate"].get(profile.get("zone") or (entry or {}).get("zone"))
        if cl:
            result["climate"] = {"scope": cl[0], "desc": cl[1],
                                 "scope_note": cl[3] if len(cl) > 3 else ""}
    if not result.get("folk"):
        result["folk"] = {}
    return result


CITY_LIST = None


def list_cities():
    """返回全部标准城市名，供工具自检与意图识别。"""
    global CITY_LIST
    if CITY_LIST is None:
        CITY_LIST = [e["name"] for e in _load("城市独特性评分.json")["entries"]]
    return CITY_LIST
