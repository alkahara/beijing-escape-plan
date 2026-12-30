"""Versioned, explicitly shared plans. Private records are never published."""
import copy
import hashlib
import json
import secrets
import time
from journey_rules import evaluate

COLORS = ["#658576", "#b57662", "#6b85aa", "#a084b4"]

def initialize(con):
    con.execute("CREATE TABLE IF NOT EXISTS shared_plans(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,body TEXT NOT NULL,invite TEXT UNIQUE)")

def read(con, room_id, uid):
    row = con.execute("SELECT * FROM shared_plans WHERE id=?", (room_id,)).fetchone()
    if not row:
        raise PermissionError("同行计划不存在")
    room = json.loads(row["body"])
    person = next((m for m in room["members"] if m["id"] == uid and not m.get("deleted")), None)
    if not person:
        raise PermissionError("你尚未加入这份同行计划")
    room["revision"] = row["revision"]
    return room

def active(room):
    return [m for m in room["members"] if not m.get("deleted")]

def public(room, uid):
    result = copy.deepcopy(room)
    members = active(result)
    needed = {m["id"] for m in members}
    for item in result["items"]:
        votes = item["votes"]
        if result.get('finalized') and 'finalKeys' in result:
            item['status']='approved' if item['key'] in result['finalKeys'] else 'disputed'
        elif any(votes.get(p) == "no" for p in needed):
            item["status"] = "disputed"
        elif any(p not in votes for p in needed):
            item["status"] = "awaiting"
        else:
            item["status"] = "approved"
    result["members"] = [{k: v for k, v in m.items() if k not in ("privateBudget", "privateConstraints")} for m in members]
    result["myBudget"] = next((m.get("privateBudget") for m in members if m["id"] == uid), None)
    result["canFinalize"] = len(members) >= 2 and any(i["status"] == "approved" for i in result["items"]) and all(all(m["id"] in item["votes"] for m in members) for item in result["items"])
    result["myId"] = uid
    return result

def key(city, node):
    return city + "|" + str(node.get("placeId") or node.get("name", "")).strip()

def import_trip(con, uid, trip_id, device_plan=None):
    if device_plan is not None:
        from shared_gateway import shared_plan
        plan=shared_plan(device_plan)
        return plan['city'],plan
    row = con.execute("SELECT data FROM records WHERE id=? AND user_id=? AND kind='trip'", (trip_id, uid)).fetchone()
    if not row:
        raise PermissionError("无法导入他人的私人计划")
    plan = json.loads(row["data"])
    cities = plan.get("cities") or [plan.get("city", "")]
    city = cities[0] if len(cities) == 1 else ""
    if not city:
        raise ValueError("同行计划须先确定同一个目的地")
    if not isinstance(plan.get("stops"), list) or not plan["stops"]:
        raise ValueError("请先添加景点")
    return city, plan

def merge(room, uid, plan):
    for node in plan["stops"]:
        identity = key(room["city"], node)
        if not str(node.get("name", "")).strip():
            raise ValueError("地点名称不能为空")
        existing = next((s for s in room["items"] if s["key"] == identity), None)
        if existing:
            existing["votes"][uid] = "yes"
        else:
            clean = {k: copy.deepcopy(node[k]) for k in ("id", "placeId", "name", "minutes", "intro", "locked", "reserved", "travelMinutes", "startAt", "windowStart", "windowEnd", "day", "longitude", "latitude", "coordinateSystem", "distanceMeters", "transport", "sources", "experience") if k in node}
            clean["id"] = secrets.token_hex(8)
            room["items"].append({"key": identity, "node": clean, "votes": {uid: "yes"}})

def save(con, room, previous_revision):
    payload = copy.deepcopy(room)
    payload.pop("revision", None)
    changed = con.execute("UPDATE shared_plans SET revision=revision+1,body=? WHERE id=? AND revision=?",
        (json.dumps(payload, ensure_ascii=False), room["id"], previous_revision)).rowcount
    return bool(changed)

def invalidate(room):
    room.pop('finalKeys',None)
    room["version"] += 1
    room["finalized"] = False
    for m in active(room):
        m["confirmed"] = None

def private_preferences(plan):
    from journey_rules import amount
    return {'privateBudget':amount(plan.get('budget')),'privateConstraints':{k:copy.deepcopy(plan[k]) for k in ('endDate','returnDeadline','returnMaximum','allowTimeIncrease','allowBudgetIncrease','budgetMaximum') if k in plan}}

def plan_for(room, uid):
    approved = public(room, uid)
    nodes = [copy.deepcopy(s["node"]) for s in approved["items"] if s["status"] == "approved"]
    for node in nodes:
        node['state'] = 'pending'
    nodes.sort(key=lambda n:n.get('day',1))
    person=next(m for m in active(room) if m['id']==uid)
    costs={}
    for item in room['costs']:
        share=item['shares'].get(uid)
        if share is not None:
            category=item.get('category','entertainment')
            costs[category]=round(costs.get(category,0)+share,2)
    return {**person.get('privateConstraints',{}), "title": room["title"], "city": room["city"], "cities": [room["city"]], "date": room.get("date", ""),
            "budget":person.get('privateBudget'),"costs":costs,"sharedCosts":copy.deepcopy(room['costs']),"stops": nodes, "status": "ready", "version": room["version"], "notes": [], "expenses": [], "sharedSource": room["id"]}

def handle(handler, con, uid, method, path, data):
    initialize(con)
    name = con.execute("SELECT username FROM users WHERE id=?", (uid,)).fetchone()[0]
    if path == "/api/collaboration" and method == "GET":
        found = []
        for row in con.execute("SELECT * FROM shared_plans"):
            room = json.loads(row["body"])
            if any(m["id"] == uid and not m.get("deleted") for m in room["members"]):
                room["revision"] = row["revision"]
                found.append(public(room, uid))
        return handler.respond({"items": found})
    if path == "/api/collaboration" and method == "POST":
        city, trip = import_trip(con, uid, data.get("tripId"), data.get('devicePlan'))
        code = secrets.token_urlsafe(12)
        room = {"id": secrets.token_hex(12), "city": city, "title": trip.get("title", city), "date": trip.get("date", ""),
                "version": 1, "finalized": False, "members": [{"id": uid, "name": name, "color": COLORS[0], "confirmed": None,**private_preferences(trip)}],
                "items": [], "comments": [], "changes": [], "locks": {}, "costs": []}
        merge(room, uid, trip)
        con.execute("INSERT INTO shared_plans VALUES(?,?,?,?)", (room["id"], 1, json.dumps(room, ensure_ascii=False), hashlib.sha256(code.encode()).hexdigest()))
        room["revision"] = 1
        return handler.respond({"room": public(room, uid), "invite": code}, 201)
    if path == "/api/collaboration/join" and method == "POST":
        row = con.execute("SELECT * FROM shared_plans WHERE invite=?", (hashlib.sha256(str(data.get("invite", "")).encode()).hexdigest(),)).fetchone()
        if not row:
            raise ValueError("邀请码无效")
        room = json.loads(row["body"])
        if room["finalized"]:
            raise ValueError("这份同行计划已定稿")
        if any(m["id"] == uid and not m.get("deleted") for m in room["members"]):
            room["revision"] = row["revision"]
            return handler.respond({"room": public(room, uid)})
        if len(active(room)) >= 4:
            raise ValueError("同行人数已满")
        city, trip = import_trip(con, uid, data.get("tripId"), data.get('devicePlan'))
        if city != room["city"]:
            raise ValueError("请选择同一个目的地的计划")
        room["members"] = [m for m in room["members"] if m["id"] != uid]
        used = {m["color"] for m in active(room)}
        room["members"].append({"id": uid, "name": name, "color": next(c for c in COLORS if c not in used), "confirmed": None,**private_preferences(trip)})
        merge(room, uid, trip)
        invalidate(room)
        if not save(con, room, row["revision"]):
            return handler.respond({"error": "计划已变化，请重试"}, 409)
        return handler.respond({"room": public(read(con, room["id"], uid), uid)})
    parts = path.strip("/").split("/")
    if len(parts) < 3:
        return handler.respond({"error": "接口不存在"}, 404)
    room = read(con, parts[2], uid)
    if method == "GET" and len(parts) == 3:
        return handler.respond({"room": public(room, uid)})
    if method != "POST" or len(parts) != 4:
        return handler.respond({"error": "不支持该操作"}, 405)
    revision = room["revision"]
    if data.get("revision") != revision:
        return handler.respond({"error": "同伴已修改计划，请刷新"}, 409)
    action = parts[3]
    now = time.time()
    room["locks"] = {k: lock for k, lock in room["locks"].items() if lock["expires"] > now}
    if action == "delete":
        if room['finalized'] and 'finalKeys' not in room:
            room['finalKeys']=[i['key'] for i in public(room,uid)['items'] if i['status']=='approved']
        for m in room["members"]:
            if m["id"] == uid:
                m["deleted"] = True
        if not active(room):
            con.execute("DELETE FROM shared_plans WHERE id=?", (room["id"],))
            return handler.respond({"ok": True})
        # Removing an entry must not revoke an already agreed shared edition.
        # Other members can still download it; existing local books stay independent.
        room['locks']={k:v for k,v in room['locks'].items() if v['owner']!=uid}
        if not room['finalized']:
            invalidate(room)
    elif room["finalized"] and action not in ("copy", "device-copy"):
        raise ValueError("计划已定稿，请使用各自的独立手册")
    elif action == "vote":
        item = next((i for i in room["items"] if i["key"] == data.get("key")), None)
        if not item or data.get("choice") not in ("yes", "maybe", "no"):
            raise ValueError("投票选项不正确")
        item["votes"][uid] = data["choice"]
        invalidate(room)
    elif action == "budget":
        from journey_rules import amount
        next(m for m in active(room) if m['id']==uid)['privateBudget']=amount(data.get('budget'))
        invalidate(room)
    elif action == "comment":
        text = str(data.get("text", "")).strip()
        if not text or len(text) > 3000:
            raise ValueError("留言须为1至3000字")
        room["comments"].append({"id": secrets.token_hex(8), "name": name, "text": text, "key": data.get("key"), "at": now})
        room["comments"] = room["comments"][-200:]
    elif action in ("lock", "unlock", "edit"):
        item = next((i for i in room["items"] if i["key"] == data.get("key")), None)
        if not item:
            raise ValueError("地点不存在")
        lock = room["locks"].get(item["key"])
        if lock and lock["owner"] != uid:
            return handler.respond({"error": "同伴正在编辑这个节点"}, 409)
        if action == "lock":
            room["locks"][item["key"]] = {"owner": uid, "expires": now + 90}
        elif action == "unlock":
            room["locks"].pop(item["key"], None)
        else:
            if not lock or lock["owner"] != uid:
                return handler.respond({"error": "请先取得节点编辑权"}, 409)
            before = copy.deepcopy(item["node"])
            patch = data.get("patch", {})
            if not isinstance(patch, dict) or set(patch) - {"minutes", "intro", "locked", "reserved", "travelMinutes", "startAt", "windowStart", "windowEnd"}:
                raise ValueError("修改字段不正确")
            item["node"].update(patch)
            evaluate({"stops": [item["node"]]})
            room["changes"].append({"key": item["key"], "name": name, "color": next(m["color"] for m in active(room) if m["id"] == uid), "before": before, "after": copy.deepcopy(item["node"])})
            room["locks"].pop(item["key"], None)
            invalidate(room)
    elif action == "date":
        from datetime import date
        date.fromisoformat(str(data.get("date", "")))
        room["date"] = data["date"]
        invalidate(room)
    elif action == "cost":
        from journey_rules import amount
        participants = data.get("participants")
        if not isinstance(participants, list) or not participants or len(set(participants)) != len(participants) or set(participants) - {m["id"] for m in active(room)}:
            raise ValueError("请明确参与分摊的成员")
        total = amount(data.get("total"))
        if total is None:
            raise ValueError("请填写总额")
        if data.get("unit", "person") not in ("person", "room", "car"):
            raise ValueError("计价单位不正确")
        cents, remainder = divmod(round(total * 100), len(participants))
        category=data.get('category','entertainment')
        if category not in ('rail','lodging','local','tickets','gifts','food','entertainment'):
            raise ValueError('费用类别不正确')
        room["costs"].append({"id": secrets.token_hex(8), "category":category, "title": str(data.get("title", ""))[:100], "total": total, "participants": participants,
                              "unit": str(data.get("unit", "person")), "shares": {p: (cents + (i < remainder)) / 100 for i, p in enumerate(participants)}})
        invalidate(room)
    elif action == "confirm":
        if not public(room, uid)["canFinalize"]:
            raise ValueError("所有成员须先完成投票")
        if data.get("version") != room["version"]:
            return handler.respond({"error": "确认版本已变化"}, 409)
        if not evaluate(plan_for(room, uid))["canFinalize"]:
            raise ValueError("共同计划仍有明确时间冲突")
        next(m for m in active(room) if m["id"] == uid)["confirmed"] = room["version"]
        if all(m["confirmed"] == room["version"] for m in active(room)):
            room['finalKeys']=[i['key'] for i in public(room,uid)['items'] if i['status']=='approved']
            room["finalized"] = True
            room["changes"] = []
    elif action in ("copy", "device-copy"):
        if not room["finalized"]:
            raise ValueError("全员确认后才能保存独立手册")
        plan = plan_for(room, uid)
        if action=='device-copy':
            return handler.respond({'plan':plan})
        existing = room.get("copies", {}).get(uid)
        if existing and con.execute("SELECT id FROM records WHERE id=? AND user_id=?", (existing, uid)).fetchone():
            return handler.respond({"id": existing, "plan": plan})
        rid = secrets.token_hex(16)
        room.setdefault("copies", {})[uid] = rid
        if not save(con, room, revision):
            return handler.respond({"error": "计划已变化，请刷新"}, 409)
        con.execute("INSERT INTO records VALUES(?,?,?,?,?,?,?)", (rid, uid, "trip", json.dumps(plan, ensure_ascii=False), "private", now, now))
        return handler.respond({"id": rid, "plan": plan}, 201)
    else:
        raise ValueError("未知操作")
    if not save(con, room, revision):
        return handler.respond({"error": "计划已变化，请刷新"}, 409)
    return handler.respond({"ok": True} if action == "delete" else {"room": public(read(con, room["id"], uid), uid)})
