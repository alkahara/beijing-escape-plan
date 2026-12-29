"""Rule-based discovery over all archived destinations, with explicit unknowns."""
from datetime import datetime
from journey_rules import amount
from knowledge import seeds

def recommend(data,catalog,tools):
    start=datetime.fromisoformat(str(data.get('startDate','')))
    end=datetime.fromisoformat(str(data.get('endDate','')))
    if end<start or (end-start).days>30:
        raise ValueError('请选择30天以内的旅行日期')
    limit=amount(data.get('budget'))
    if limit is None:
        raise ValueError('请填写预算')
    maximum=amount(data.get('budgetMaximum')) if data.get('allowBudgetIncrease') else limit
    if maximum is None or maximum<limit:
        raise ValueError('请填写有效的最高预算')
    tags=data.get('tags',[])
    if not isinstance(tags,list) or len(tags)>30 or any(not isinstance(t,str) for t in tags):
        raise ValueError('偏好格式不正确')
    allowances=data.get('allowances',{})
    if not isinstance(allowances,dict):
        raise ValueError('费用格式不正确')
    costs={k:amount(allowances.get(k)) for k in ('lodging','local','tickets','gifts','food','entertainment')}
    covers={}
    for place in seeds():
        if place.get('photos') and place['city'] not in covers:
            covers[place['city']]=place['photos'][:1]
    candidates,nearest=[],[]
    for city in catalog['entries']:
        trains=tools.query_trains(city['name']).get('plans',[])
        out=[t for t in trains if t.get('available') and '去程' in t.get('leg','')]
        back=[t for t in trains if t.get('available') and '返程' in t.get('leg','')]
        price=lambda t:amount(t.get('price_cny'))
        outbound=min((price(t) for t in out if price(t) is not None),default=None)
        inbound=min((price(t) for t in back if price(t) is not None),default=None)
        known=round(sum(v for v in [outbound,inbound,*costs.values()] if v is not None),2)
        unknown=[k for k,v in costs.items() if v is None]
        if outbound is None:unknown.append('outbound')
        if inbound is None:unknown.append('returnTrain')
        matches=[tag for tag in tags if tag in city.get('tags',[]) or tag in city.get('sights','') or tag in city.get('reason','')]
        entry={'city':city['name'],'description':city.get('reason',''),'tags':city.get('tags',[]),'photos':covers.get(city['name'],[]),
               'matchedTags':matches,'score':len(matches),'knownCost':known,'unknownCosts':unknown,
               'overBudget':round(max(0,known-limit),2),'requiresRelaxation':known>limit,'verification':'historical',
               'sourceDate':'2026-11-22','hasRoundTrip':bool(out and back),'timeVerified':False}
        if known>maximum:
            nearest.append(entry)
        else:
            candidates.append(entry)
    candidates.sort(key=lambda e:(e['requiresRelaxation'],-e['score'],not e['hasRoundTrip'],e['knownCost']))
    nearest.sort(key=lambda e:(e['knownCost']-maximum,-e['score']))
    return {'items':candidates,'nearest':nearest[:5],'total':len(catalog['entries']),
            'source':tools.STATIC_DISCLAIMER,'unknown':['currentTrains','currentWeather','localTransportTimes']}
