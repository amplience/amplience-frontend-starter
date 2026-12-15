"""Validate hand-authored Amplience Workforce flow JSON before import.

Usage: python3 validate_flow.py <dir-of-flow-json> [virtualactions.json] [--allow-models]
"""
import json,glob,collections,sys,os
FLOW_DIR=sys.argv[1] if len(sys.argv)>1 else '.'
VA_CACHE=json.load(open(sys.argv[2])) if len(sys.argv)>2 and sys.argv[2].endswith('.json') else {}
STRICT_MODEL='--allow-models' not in sys.argv
VALID={'human-review':{'accepted','rejected','expired'},'ai-decision':None,'decision':None,
       'loop':{'loop','continue','complete'},'try-catch':{'run','success','error'},
       'api-connect':{'response'}}
TRIGGERS={'webhook-trigger','form-trigger','chat-trigger','chat-message','asset-trigger'}
IMG={'image-crop','image-remove-background','image-auto-crop','image-normalize-background-color','update-image-tags'}

def is_interp(v): return isinstance(v,dict) and '$interpolate' in v

def check(node, val, path, errs):
    """Walk a declared JSON-Schema node against a supplied edge-input value."""
    if node is None: return                        # schema unknown - can't judge
    if node.get('__interpolationType'):
        if not is_interp(val): errs.append(f"{path}: declared __interpolationType, needs $interpolate")
        return
    if is_interp(val): return                      # an interpolation is valid anywhere
    t=node.get('type')
    if t=='object':
        props=node.get('properties')
        if not props:
            errs.append(f"{path}: bare object leaf in schema, so value must be $interpolate")
            return
        if not isinstance(val,dict):
            errs.append(f"{path}: expected object, got {type(val).__name__}"); return
        for k,v in val.items():
            if k in props: check(props[k], v, f"{path}.{k}", errs)
    elif t=='array':
        items=node.get('items')
        if not isinstance(val,list):
            errs.append(f"{path}: expected array or $interpolate"); return
        for i,el in enumerate(val):
            if items is None or (items.get('type')=='object' and not items.get('properties')):
                if not is_interp(el): errs.append(f"{path}[{i}]: bare item schema, needs $interpolate")
            else:
                check(items, el, f"{path}[{i}]", errs)
    # scalars: literal is fine

def input_schema(action, va_by_name):
    a=action['action']
    if a=='build-json-object':
        try: return json.loads(action['config']['schema'])
        except Exception: return None
    v=va_by_name.get(a)
    if not v: return None
    if 'inPorts' in v: return v['inPorts'].get('in',{}).get('schema')
    rel=(v.get('data') or {}).get('releases') or []
    return rel[0].get('inputSchema') if rel else None

ok=True
for f in sorted(glob.glob(os.path.join(FLOW_DIR,'*.json'))):
    d=json.load(open(f)); fl=json.loads(d['flow'])
    A={a['id']:a for a in fl['actions']}
    va_by_name={**VA_CACHE, **{v['name']:v for v in fl['virtualActions']}}
    lbl={i:(a.get('label') or a['action'][:26]) for i,a in A.items()}; errs=[]
    print("="*76); print(d['label'], f"| {len(fl['actions'])} actions, {len(fl['edges'])} edges")
    ports=collections.Counter(); indeg=collections.Counter()
    for e in fl['edges']:
        fa,fp=e['from']['actionId'],e['from']['port']; ta=e['to']['actionId']
        ports[(fa,fp)]+=1; indeg[ta]+=1
        for k in ('from','to'):
            if e[k]['actionId'] not in A: errs.append("dangling edge"); 
        if fa in A:
            act=A[fa]['action']; allowed=VALID.get(act,'DEFAULT')
            if act=='human-review-v2':
                allowed={'accepted',*(b.get('id') for b in A[fa]['config'].get('buttons',[]))}
            if allowed is None:
                if not (fp.startswith('branch-') or fp=='else'): errs.append(f"bad port {act}.{fp}")
            elif allowed=='DEFAULT':
                exp='image' if act in IMG else 'out'
                if fp!=exp: errs.append(f"bad port {lbl[fa]}.{fp} exp {exp}")
            elif fp not in allowed: errs.append(f"bad port {act}.{fp}")
        if ta not in A: continue
        tact=A[ta]['action']
        if tact in ('human-review','human-review-v2'):
            def txt(v): return v if isinstance(v,str) else (v or {}).get('value',{}).get('template','')
            inp=e.get('inputs') or {}
            if len(txt(inp.get('description')))>100: errs.append(f"review description {len(txt(inp.get('description')))} > 100 chars")
            if not txt(inp.get('label')).strip(): errs.append(f"{lbl[ta]}: review label is empty")
            continue                                # input array is the documented exception
        sch=input_schema(A[ta], va_by_name)
        if sch is None: continue
        props=(sch.get('properties') or {})
        for k,v in (e['inputs'] or {}).items():
            if k in props: check(props[k], v, f"{lbl[ta]}.{k}", errs)
    def check_rules(rs, path, errs):
        for i,r in enumerate(rs or []):
            if not isinstance(r,dict): errs.append(f"{path}[{i}]: not an object"); continue
            leaf  = {'field','operator','value'} <= set(r)
            group = {'logicGate','rules'} <= set(r)
            if not (leaf or group):
                errs.append(f"{path}[{i}]: needs field+operator+value (leaf) or logicGate+rules (group); has {sorted(r)}")
            if group: check_rules(r['rules'], f"{path}[{i}].rules", errs)
    for i,a in A.items():
        if a['action']=='decision':
            for bi,b in enumerate(a['config'].get('branches',[])):
                rules=b.get('rules')
                if not isinstance(rules,dict) or 'rules' not in rules or 'logicGate' not in rules:
                    errs.append(f"{lbl[i]}.branches[{bi}].rules: needs logicGate + rules")
                else: check_rules(rules['rules'], f"{lbl[i]}.branches[{bi}].rules.rules", errs)

    import re as _re
    refs=collections.defaultdict(set)
    for e in fl['edges']:
        for m in _re.finditer(r'([0-9a-f]{8}-[0-9a-f-]{27})\.out\.(\w+)', json.dumps(e.get('inputs') or {})):
            if m.group(1) in A: refs[m.group(1)].add(m.group(2))
    for aid,fields in refs.items():
        core={f for f in fields if f not in ('structuredContent','contentItem','asset','data','images','image')}
        if len(core)>1 and A[aid]['action'] not in TRIGGERS:
            errs.append(f"{lbl[aid]}: referenced by inconsistent output fields {sorted(core)} - one is probably stale")
    # `<trigger>.out.payload` is the WHOLE request body, not the inner `payload` object.
    # Bare content-item roots on a webhook-fed json-path mean someone assumed otherwise.
    BARE={'id','label','body','version','status','locale','workflow','contentRepositoryId',
          'deliveryId','folderId','createdBy','lastModifiedDate','publishingStatus'}
    trig={i for i,a in A.items() if a['action']=='webhook-trigger'}
    for e in fl['edges']:
        src=json.dumps((e.get('inputs') or {}).get('data') or {})
        if not any(f"{t}.out.payload" in src for t in trig): continue
        ta=A.get(e['to']['actionId'])
        if not ta or ta['action']!='json-path': continue
        for val in ta['config'].get('values',[]):
            root=val['path'].split('.')[1].split('[')[0] if val['path'].startswith('$.') else ''
            if root in BARE:
                errs.append(f"{lbl[ta['id']]}: path '{val['path']}' - out.payload is the whole "
                            f"request body, so this needs the '$.payload.' prefix")
    # transform-json requires an OBJECT on `data`. A json-path `value-N` output is a scalar and a
    # translation-agent `out.text` is an array - both fail with "Input data must be a JSON object".
    SCALARISH=('.out.value-','.out.content','.out.description','.out.answer','.out.jsonData','.out.data.')
    ARRAYISH=('.out.images','.complete.result')  # NB: translation-agent .out.text is an OBJECT
    for e in fl['edges']:
        ta=A.get(e['to']['actionId'])
        if not ta or ta['action']!='transform-json': continue
        src=((e.get('inputs') or {}).get('data') or {}).get('value',{}).get('source','')
        if any(k in src for k in SCALARISH):
            errs.append(f"{lbl[ta['id']]}: data source '{src}' is a scalar - transform-json needs an object")
        if any(src.endswith(k) for k in ARRAYISH):
            errs.append(f"{lbl[ta['id']]}: data source '{src}' is an array - transform-json needs an object")
    # An extension node's instanceId must appear in ITS OWN virtualAction's oneOf list. VAs harvested
    # from different source flows enumerate different instances, so a VA copied from flow A can reject
    # the instance flow B uses -> "Instance should be equal to constant".
    for i,a in A.items():
        inst=a['config'].get('instanceId')
        if not inst: continue
        v=va_by_name.get(a['action'])
        if not v or 'config' not in v: continue
        allowed=[o['const'] for o in v['config']['schema']['properties'].get('instanceId',{}).get('oneOf',[])]
        if allowed and inst not in allowed:
            errs.append(f"{lbl[i]}: instanceId not in its virtualAction's allowed list "
                        f"({len(allowed)} allowed) - copy the instance list from a VA of the same extension")
    # Overlapping node positions make the canvas unreadable and can wedge the editor.
    seen={}
    for i,a in A.items():
        key=(round(a['position']['x']/60), round(a['position']['y']/60))
        if key in seen: errs.append(f"position collision: '{lbl[i]}' overlaps '{lbl[seen[key]]}'")
        else: seen[key]=i
    errs += [f"FANOUT {lbl[k[0]]}.{k[1]} x{v}" for k,v in ports.items() if v>1]
    for i,a in A.items():
        if indeg[i]==0 and a['action'] not in TRIGGERS: errs.append(f"orphan {lbl[i]}")
        if a['config'].get('model') and STRICT_MODEL: errs.append("hardcoded model")
    errs += ["missing VA "+a['action'][:36] for a in fl['actions']
             if (a['action'].startswith(('template-','RXh0ZW5zaW9u')) or a['action']=='webhook-trigger')
             and a['action'] not in va_by_name]
    if len(d['description'])>512: errs.append("description too long")
    if errs: ok=False; [print("  ❌",x) for x in dict.fromkeys(errs)]
    else: print("  ✅ pass")
print("="*76); print("OVERALL:","PASS" if ok else "FAIL")
sys.exit(0 if ok else 1)
