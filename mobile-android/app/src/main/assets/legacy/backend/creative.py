"""A per-request selection is the entire boundary of caption generation."""
import json
import os
import re

def caption(plan,data,tools):
    if data.get('consent') is not True:
        raise ValueError('需要授权本次生成')
    photo_ids=data.get('photoIds',[]);note_ids=data.get('noteIds',[])
    if any(not isinstance(ids,list) or len(ids)>30 or any(not isinstance(i,str) for i in ids) for ids in (photo_ids,note_ids)):
        raise ValueError('素材选择不正确')
    notes=plan.get('notes',[])
    lookup={n['id']:n for n in notes if n.get('id')}
    if set(note_ids)-set(lookup):
        raise ValueError('随笔不属于这次旅行')
    stops={n['id']:n.get('name','') for n in [*plan.get('stops',[]),*plan.get('branches',[])]}
    selected=[lookup[i] for i in note_ids]
    places=list(dict.fromkeys(stops[n['stopId']] for identity,n in lookup.items() if identity in set(photo_ids+note_ids) and n.get('stopId') in stops))
    facts={'city':plan.get('city') or next(iter(plan.get('cities',[])),''),'date':plan.get('date',''),'places':places,'notes':[str(n.get('text',''))[:3000] for n in selected]}
    fallback=' · '.join(str(facts[k]) for k in ('city','date') if facts[k])
    if selected:
        fallback+='\n'+'\n'.join(facts['notes'])
    image=data.get('image')
    if image and (not isinstance(image,str) or len(image)>800000 or not re.fullmatch(r'data:image/jpeg;base64,[A-Za-z0-9+/=]+',image)):
        raise ValueError('照片预览格式不正确')
    if os.environ.get('BIRD_MODEL_KEY'):
        from agent_runtime import complete
        vision=os.environ.get('BIRD_VISION_MODEL') if image else None
        try:
            result=complete('把以下本次授权的真实素材整理成一段朋友圈文案，最多200字。只表达素材中明确存在的地点、时间、事情和感受。不得补写天气、人物、活动、评价或心情。不输出标题、解释或标签。\n'+json.dumps(facts,ensure_ascii=False),[],[],tools,max_rounds=0,image=image if vision else None,model_override=vision)
            return {'text':str(result['answer'])[:500],'mode':'model'}
        except (ValueError,KeyError,TypeError):
            return {'text':fallback[:500],'mode':'records','serviceUnavailable':True}
    return {'text':fallback[:500],'mode':'records'}
