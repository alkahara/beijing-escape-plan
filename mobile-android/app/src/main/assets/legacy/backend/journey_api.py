import json
import secrets
import time
from copy import deepcopy
from journey_rules import evaluate, preview

def handle(handler, con, uid, method, path, data):
    con.execute("CREATE TABLE IF NOT EXISTS journey_proposals(id TEXT PRIMARY KEY,owner TEXT,trip TEXT,base TEXT,payload TEXT,expires REAL)")
    con.execute("DELETE FROM journey_proposals WHERE expires < ?", (time.time(),))
    if method != "POST":
        return handler.respond({"error": "不支持该操作"}, 405)
    if path == "/api/journey/evaluate":
        return handler.respond(evaluate(data.get("plan", {})))
    row = con.execute("SELECT * FROM records WHERE id=? AND user_id=? AND kind='trip'", (data.get("tripId"), uid)).fetchone()
    if not row:
        raise PermissionError("旅行不存在或无权访问")
    plan = json.loads(row["data"])
    if path == '/api/journey/caption':
        from creative import caption
        import server
        return handler.respond(caption(plan,data,server.tools))
    if path in ("/api/journey/preview", "/api/journey/edit-preview"):
        if path.endswith('/edit-preview'):
            patch = data.get('patch')
            fields = {'stops','date','endDate','budget','costs','startAt','dayStarts','returnDeparture','returnArrival','returnDeadline','returnMaximum','budgetMaximum','allowTimeIncrease','allowBudgetIncrease','outbound','returnTrain','lodging','returnBufferMinutes','returnTravelMinutes','status'}
            if not isinstance(patch,dict) or set(patch)-fields:
                raise ValueError('修改字段不正确')
            if 'status' in patch and (plan.get('status') != 'paused' or patch['status'] != 'travelling'):
                raise ValueError('旅行状态不能这样修改')
            candidate = {**deepcopy(plan), **deepcopy(patch)}
            if not candidate.get('stops'):
                raise ValueError('请至少保留一个地点')
            before, after = evaluate(plan), evaluate(candidate)
            old = {n['id']:(i,n) for i,n in enumerate(plan.get('stops',[]))}
            edits = []
            for i,node in enumerate(candidate.get('stops',[])):
                position, previous = old.get(node['id'],(-1,{}))
                if node != previous or position != i:
                    edits.append({'name':node.get('name',''),'before':('第 '+str(position+1)+' 站 · '+str(previous.get('minutes',''))+' 分钟') if previous else '未加入','after':'第 '+str(i+1)+' 站 · '+str(node.get('minutes',''))+' 分钟'})
            kept = {node['id'] for node in candidate.get('stops', [])}
            for identity, (position, node) in old.items():
                if identity not in kept:
                    edits.append({'name':node.get('name',''), 'before':'第 '+str(position+1)+' 站', 'after':'移除地点'})
            labels={'date':'出发日期','endDate':'返程日期','budget':'预算','outbound':'去程','returnTrain':'返程','lodging':'住宿','costs':'费用','startAt':'开始时间','dayStarts':'每日出发','returnDeparture':'返程发车','returnArrival':'抵达北京','returnDeadline':'返程截止','returnMaximum':'最晚返程','allowTimeIncrease':'允许延后返程','allowBudgetIncrease':'允许增加预算','budgetMaximum':'最高预算','returnTravelMinutes':'返程接驳分钟','returnBufferMinutes':'候车预留分钟'}
            for field in labels:
                if candidate.get(field) != plan.get(field):
                    edits.append({'name':labels[field], 'before':json.dumps(plan.get(field),ensure_ascii=False),'after':json.dumps(candidate.get(field),ensure_ascii=False)})
            proposal = {'candidate':candidate,'before':before,'after':after,'dropped':[],'changes':[], 'edits':edits}
        else:
            proposal = preview(plan, data.get("change", {}))
        key = secrets.token_urlsafe(24)
        con.execute("INSERT INTO journey_proposals VALUES(?,?,?,?,?,?)", (key, uid, row["id"], row["data"], json.dumps(proposal["candidate"], ensure_ascii=False), time.time() + 600))
        return handler.respond({**proposal, "proposalId": key})
    if path == "/api/journey/apply":
        proposal = con.execute("SELECT * FROM journey_proposals WHERE id=? AND owner=? AND trip=?", (data.get("proposalId"), uid, row["id"])).fetchone()
        if not proposal:
            raise ValueError("预览已失效，请重新预览")
        candidate = json.loads(proposal["payload"])
        if not evaluate(candidate)["canFinalize"]:
            return handler.respond({"error": "预约或返程冲突尚未解决"}, 409)
        changed = con.execute("UPDATE records SET data=?,updated=? WHERE id=? AND user_id=? AND data=?", (proposal["payload"], time.time(), row["id"], uid, proposal["base"])).rowcount
        if not changed:
            return handler.respond({"error": "计划已经变化，请重新预览"}, 409)
        con.execute("DELETE FROM journey_proposals WHERE id=?", (proposal["id"],))
        return handler.respond({"ok": True, "plan": candidate})
    return handler.respond({"error": "接口不存在"}, 404)
