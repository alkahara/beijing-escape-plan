"""Grounded planning calculations. Distances are geographic estimates, never navigation."""
import itertools
import math
import re


def distance(a, b):
    lon1, lat1, lon2, lat2 = map(math.radians, [*a, *b])
    h = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return 6371 * 2 * math.asin(min(1, math.sqrt(h)))


def minutes(clock):
    match = re.match(r'^(\d{1,2}):(\d{2})', str(clock))
    if not match:
        raise ValueError('时间格式应为HH:MM')
    h, m = map(int, match.groups())
    if h > 23 or m > 59:
        raise ValueError('时间超出范围')
    return h * 60 + m + (1440 if '+1' in str(clock) else 0)


def optimize(data, catalog, tools):
    lookup = {e['name']: e for e in catalog['entries']}
    cities = list(dict.fromkeys(data.get('cities', [])))
    if not cities or len(cities) > 8 or any(c not in lookup for c in cities):
        raise ValueError('请选择1—8个资料库内的城市')
    origin = str(data.get('origin', '北京'))
    budget = float(data.get('budget', 0))
    if not 0 <= budget <= 1000000:
        raise ValueError('预算超出可支持范围')
    base = catalog.get('coords', {}).get(origin, [116.4074, 39.9042])
    points = {n: lookup[n]['coords'] for n in cities}
    def route_distance(seq):
        p = [base] + [points[n] for n in seq] + [base]
        return sum(distance(a, b) for a, b in zip(p, p[1:]))
    if len(cities) <= 7:
        shortest = list(min(itertools.permutations(cities), key=route_distance))
    else:
        shortest, remaining, pos = [], set(cities), base
        while remaining:
            n = min(remaining, key=lambda x: distance(pos, points[x]))
            shortest.append(n); remaining.remove(n); pos = points[n]
    priorities = data.get('priorities', {})
    core = [n for n in cities if priorities.get(n) == '非去不可']
    relaxed = list(dict.fromkeys(core + sorted(cities, key=lambda n: distance(base, points[n]))[:1]))
    photographic = sorted(cities, key=lambda n: sum(k in str(lookup[n]) for k in ['海', '山', '古建', '草原']), reverse=True)
    limited = [n for n in shortest if n in core] if core else shortest[:1]
    variants = [('尽兴', cities, 45), ('松弛', relaxed, 120), ('少走路', limited, 90), ('摄影', photographic, 90)]
    result = []
    for name, route, blank in variants:
        outbound = tools.query_trains(route[0]).get('plans', []) if origin == '北京' else []
        returns = tools.query_trains(route[-1]).get('plans', []) if origin == '北京' else []
        outgoing = [p for p in outbound if p.get('available') and '去程' in p['leg']]
        incoming = [p for p in returns if p.get('available') and '返程' in p['leg']]
        limit = minutes(data.get('returnTime') or '20:00')
        buffer = int(data.get('homeBuffer', 60))
        if not 0 <= buffer <= 360:
            raise ValueError('到站后的返家缓冲需为0—360分钟')
        valid = [p for p in incoming if minutes(p['arrive']) + buffer <= limit]
        rank = lambda p: float(p.get('price_cny') or 10**9)
        out = min(outgoing, key=rank) if outgoing else None
        back = min(valid, key=rank) if valid else None
        rail = sum(float(p.get('price_cny') or 0) for p in [out, back] if p)
        allowances = {k: max(0, float(data.get(k, 0) or 0)) for k in ['lodging', 'food', 'localTransport', 'tickets', 'reserve']}
        known = round(rail + sum(allowances.values()), 2)
        warnings = ['车次仅为历史表内参考，不能确认当前日期可乘。', '城市间接驳与交通时间尚待核实，直线距离仅用于比较城市顺序。']
        if origin != '北京': warnings.append('现有车次表仅覆盖北京出发，当前出发地无车次证据。')
        if len(route) > 1: warnings.append('预算尚未包含城市间交通费用。')
        if not out: warnings.append('缺少表内去程记录。')
        if not back: warnings.append('没有满足返家时间和缓冲的表内返程记录，不能确认返程可行。')
        if any(v == 0 for v in allowances.values()): warnings.append('未填写的支出按0汇总，预算尚不完整。')
        if known > budget: warnings.append(f'已知及自填费用超预算 ¥{known-budget:.2f}。')
        result.append({'name': name, 'cities': route, 'blankMinutes': blank, 'distanceKm': round(route_distance(route)), 'outbound': out, 'returnTrain': back, 'returnCandidates': len(valid), 'homeBuffer': buffer, 'estimatedCost': known, 'railCost': rail, 'allowances': allowances, 'remaining': round(budget-known, 2), 'warnings': warnings, 'status': 'over_budget' if known > budget else 'historical_match' if out and back else 'unverified'})
    return {'variants': result, 'distanceNote': '城市代表点之间的直线距离，不是铁路里程或步行距离。', 'disclaimer': tools.STATIC_DISCLAIMER}
