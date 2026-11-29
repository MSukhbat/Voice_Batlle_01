#!/usr/bin/env python3
"""Download Quick Draw sketches and Fruits-360 images into public/images.
Requires internet, requests, pillow. Does not overwrite existing images.
"""
import json, pathlib, urllib.parse, requests, io, time
from PIL import Image, ImageDraw
ROOT=pathlib.Path(__file__).resolve().parent
DATA=ROOT/'public/data/questions.json'
items=json.loads(DATA.read_text(encoding='utf-8'))
session=requests.Session();session.headers.update({'User-Agent':'VoiceBattleEducationalDataset/1.0'})

def download(url, *, timeout=30):
    """Fetch an asset with short retries for transient GitHub CDN failures."""
    last=None
    for attempt in range(4):
        try:
            response=session.get(url,timeout=timeout)
            if response.ok:return response
            if response.status_code not in (429,500,502,503,504):response.raise_for_status()
            last=requests.HTTPError(f'{response.status_code} for {url}')
        except requests.RequestException as error:
            last=error
        time.sleep(attempt+1)
    raise last

def quickdraw(q):
    # Google's official simplified NDJSON dataset: first recognized sketch from the class
    # The dataset has a "sailboat" class, not a generic "boat" class.
    name={'boat':'sailboat'}.get(q['imageSearchQuery'].lower(), q['imageSearchQuery'])
    url='https://storage.googleapis.com/quickdraw_dataset/full/simplified/'+urllib.parse.quote(name)+'.ndjson'
    with session.get(url,stream=True,timeout=35) as r:
        r.raise_for_status()
        for line in r.iter_lines():
            if line:
                item=json.loads(line)
                if item.get('recognized') and item.get('drawing'):
                    img=Image.new('RGB',(320,320),'white'); d=ImageDraw.Draw(img)
                    for stroke in item['drawing']:
                        xy=list(zip(stroke[0],stroke[1]));xy=[(int(x*1.12+16),int(y*1.12+16)) for x,y in xy]
                        if len(xy)>1:d.line(xy,fill='black',width=4,joint='curve')
                        elif xy:d.ellipse((xy[0][0]-2,xy[0][1]-2,xy[0][0]+2,xy[0][1]+2),fill='black')
                    return img
    raise RuntimeError('No recognized sketch')

def fruits_tree():
    # Official Fruits-360 GitHub repo. Listing the class directories avoids
    # GitHub's recursive-tree response is truncated for this large dataset.
    api='https://api.github.com/repos/fruits-360/fruits-360-100x100/contents/Training?ref=main'
    r=session.get(api,timeout=60)
    r.raise_for_status()
    return [t['path'] for t in r.json() if t['type']=='dir']

def fruit_image(q,paths=None):
    name={'coconut':'cocos'}.get(q['imageSearchQuery'].lower(), q['imageSearchQuery'].lower())
    # These stable class paths avoid a GitHub API request for every missing file.
    direct_folders={
        'orange':'Orange 1', 'peach':'Peach 1', 'pineapple':'Pineapple 1',
        'strawberry':'Strawberry 1', 'lime':'Limes', 'potato':'Potato 1',
        'tomato':'Tomato 1', 'cucumber':'Cucumber 1', 'onion':'Onion Red 1',
        'garlic':'Garlic 1', 'cauliflower':'Cauliflower 1', 'corn':'Corn 1',
    }
    direct_folder=direct_folders.get(name)
    if direct_folder:
        url='https://raw.githubusercontent.com/fruits-360/fruits-360-100x100/main/Training/'+urllib.parse.quote(direct_folder,safe='')+'/0_100.jpg'
        r=download(url)
        return Image.open(io.BytesIO(r.content)).convert('RGB')
    # dataset folder names can be "Apple 6", "Grape Blue", etc.
    if paths is None: paths=fruits_tree()
    candidates=[]
    for path in paths:
        folder=path.split('/')[-1].lower()
        if folder==name or folder.startswith(name+' '):candidates.append(path)
    if not candidates:raise RuntimeError('No matching Fruits-360 class found: '+name)
    folder=sorted(candidates)[0]
    files=session.get(
        'https://api.github.com/repos/fruits-360/fruits-360-100x100/contents/'+urllib.parse.quote(folder,safe='/')+'?ref=main',
        timeout=30,
    )
    files.raise_for_status()
    file=next((item for item in files.json() if item['type']=='file' and item['name'].lower().endswith(('.jpg','.jpeg','.png'))),None)
    if file is None: raise RuntimeError('No image files in Fruits-360 class: '+folder)
    url=file['download_url']
    r=download(url)
    return Image.open(io.BytesIO(r.content)).convert('RGB')

if __name__=='__main__':
    paths=None;ok=0;errors=[]
    for q in items:
        if q.get('sourceDataset') not in ('Google Quick Draw','Fruits-360'):continue
        target=ROOT/'public'/q['image'].lstrip('/')
        if target.exists():ok+=1;continue
        target.parent.mkdir(parents=True,exist_ok=True)
        try:
            if q['sourceDataset']=='Google Quick Draw':img=quickdraw(q)
            else:
                img=fruit_image(q,paths)
            img.save(target,'PNG');ok+=1;print('OK',q['image'])
        except Exception as e:
            errors.append((q['image'],str(e)));print('FAILED',q['image'],e)
        time.sleep(.1)
    print(f'Completed: {ok}/{sum(q.get("sourceDataset") in ("Google Quick Draw", "Fruits-360") for q in items)}; failures: {len(errors)}')
    if errors:print('Failed files:',errors)
