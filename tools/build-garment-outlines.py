"""Build vector silhouettes and a continuous garment mesh; never change artwork pixels."""
from pathlib import Path
import json
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.interpolate import splprep, splev
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'dist/assets/garment-shapes'


def contour(field, step=2):
    # Marching squares interpolates the isocontour, rather than selecting square cells.
    a = field[::step, ::step]
    segments = []
    pairs = {1:[(3,0)],2:[(0,1)],3:[(3,1)],4:[(1,2)],5:[(3,2),(0,1)],
             6:[(0,2)],7:[(3,2)],8:[(2,3)],9:[(0,2)],10:[(0,3),(1,2)],
             11:[(1,2)],12:[(1,3)],13:[(0,1)],14:[(3,0)]}
    bits=(a[:-1,:-1]>=0).astype(int)+2*(a[:-1,1:]>=0)+4*(a[1:,1:]>=0)+8*(a[1:,:-1]>=0)
    ys,xs=np.where((bits>0)&(bits<15))
    cells=zip(xs,ys)
    for x,y in cells:
        if x >= a.shape[1]-1 or y >= a.shape[0]-1: continue
        vals = [a[y,x],a[y,x+1],a[y+1,x+1],a[y+1,x]]
        bits = sum((1<<i) for i,v in enumerate(vals) if v>=0)
        corners = [(x,y),(x+1,y),(x+1,y+1),(x,y+1)]
        def edge(i):
            j=(i+1)%4; t=vals[i]/(vals[i]-vals[j])
            return tuple(round((corners[i][k]+t*(corners[j][k]-corners[i][k]))*step,4) for k in [0,1])
        for e1,e2 in pairs.get(bits,[]): segments.append((edge(e1),edge(e2)))
    adj={}
    for a,b in segments:
        adj.setdefault(a,[]).append(b);adj.setdefault(b,[]).append(a)
    loops=[]
    while adj:
        start=next(iter(adj));p=start;last=None;loop=[]
        while p in adj:
            loop.append(p);neighbors=adj.pop(p);nxt=next((v for v in neighbors if v != last),None)
            if nxt is None or nxt==start:break
            last,p=p,nxt
        if len(loop)>20:loops.append(loop)
    return np.array(max(loops,key=len))


def make_shape(path):
    rgba=np.asarray(Image.open(path).convert('RGBA'));h,w=rgba.shape[:2]
    labels,n=ndimage.label(rgba[:,:,3]>128)
    count=np.bincount(labels.ravel());count[0]=0
    mask=labels==count.argmax()
    mask=ndimage.binary_fill_holes(mask)
    signed=ndimage.distance_transform_edt(mask)-ndimage.distance_transform_edt(~mask)
    field=ndimage.gaussian_filter(signed,2.8)-1.5
    outline=contour(field)
    # Fit a periodic spline to remove small matte blocks without changing the tee design.
    spline,_=splprep(outline.T,s=len(outline)*.12,per=True)
    length=np.linalg.norm(np.diff(outline,axis=0),axis=1).sum()
    outline=np.array(splev(np.linspace(0,1,round(length/3.5),endpoint=False),spline)).T
    outline[:,0]=np.clip(outline[:,0],0,w-1);outline[:,1]=np.clip(outline[:,1],0,h-1)
    if np.sum(outline[:,0]*np.roll(outline[:,1],-1)-np.roll(outline[:,0],-1)*outline[:,1]) < 0:
        outline=outline[::-1]
    uv=outline/np.array([w,h])
    svgpath='M'+'L'.join(f'{x:.2f},{y:.2f}' for x,y in outline)+'Z'
    (OUT/(path.stem+'.svg')).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><path fill="white" d="{svgpath}"/></svg>')
    if not path.stem.endswith('-front'):return
    yy,xx=np.mgrid[8:h:19,8:w:19]
    inside=field[yy,xx]>9
    points=np.vstack([outline,np.column_stack([xx[inside],yy[inside]])])
    triangles=Delaunay(points).simplices
    p=points[triangles]
    samples=p.mean(axis=1)
    inside=np.zeros(len(samples),dtype=bool)
    for a,b in zip(outline,np.roll(outline,-1,axis=0)):
        crossing=((a[1]>samples[:,1]) != (b[1]>samples[:,1])) & (samples[:,0] < (b[0]-a[0])*(samples[:,1]-a[1])/(b[1]-a[1]+1e-20)+a[0])
        inside ^= crossing
    triangles=triangles[inside]
    # All perimeter edges must be continuous; no missing panels or stair-stepped islands.
    edges={}
    for tri in triangles:
        for a,b in zip(tri,np.roll(tri,-1)):
            edge=tuple(sorted([int(a),int(b)]));edges[edge]=edges.get(edge,0)+1
    boundary={e for e,n in edges.items() if n==1}
    expected={tuple(sorted([i,(i+1)%len(outline)])) for i in range(len(outline))}
    if boundary!=expected:raise RuntimeError(f'Unsealed mesh for {path.stem}: {len(boundary^expected)} edges')
    distances=ndimage.map_coordinates(field,[points[:,1],points[:,0]],order=1)
    distances[:len(outline)]=0
    # Rounded cloth volume tapers continuously into the perimeter seam.
    q=np.clip(distances/165,0,1)
    u,v=points[:,0]/w,points[:,1]/h
    sleeve=np.clip((np.abs(u-.5)-.27)/.13,0,1);sleeve=sleeve*sleeve*(3-2*sleeve)
    depth=.155*(1-sleeve)+.065*sleeve
    z=.006+depth*np.sqrt(q*(2-q))
    folds=(np.sin(u*30+v*4)*.002+np.sin(u*55-v*9)*.001)*np.sin(np.pi*np.clip(v,0,1))*np.minimum(q*5,1)
    z+=folds
    positions=np.column_stack([(u-.5)*1.8,(.5-v)*2.1,z])
    # Sample the unprinted shoulder, preserving each garment's actual fabric colour.
    sample=rgba[int(h*.18):int(h*.24),int(w*.36):int(w*.64)]
    valid=sample[sample[:,:,3]>240,:3]
    fabric=np.median(valid,axis=0).astype(int).tolist()
    payload={'outline':np.round(uv,6).tolist(),'vertices':np.round(positions,6).tolist(),
             'uv':np.round(points/np.array([w,h]),6).tolist(),'triangles':triangles.tolist(),'fabric':fabric}
    (OUT/(path.stem+'.json')).write_text(json.dumps(payload,separators=(',',':')))
    print(path.stem,len(points),'vertices',len(triangles),'faces',len(outline),'smooth boundary points')


OUT.mkdir(exist_ok=True)
for path in sorted((ROOT/'dist/assets/cutouts').glob('*.webp')):make_shape(path)
rules=['/* Smooth vector mattes are derived from the source alpha; artwork files stay untouched. */',
       'img[src*="assets/cutouts/"]{mask-size:contain;mask-position:center;mask-repeat:no-repeat;mask-origin:content-box;mask-clip:content-box;-webkit-mask-size:contain;-webkit-mask-position:center;-webkit-mask-repeat:no-repeat;-webkit-mask-origin:content-box;-webkit-mask-clip:content-box;image-rendering:auto}']
for path in sorted(OUT.glob('*.svg')):
    rules.append(f'img[src$="{path.stem}.webp"]{{mask-image:url("assets/garment-shapes/{path.name}");-webkit-mask-image:url("assets/garment-shapes/{path.name}")}}')
rules.append('.dialog-gallery canvas{padding:0;filter:drop-shadow(0 18px 16px #100b0817)}')
(ROOT/'dist/garment-edges.css').write_text('\n'.join(rules)+'\n')
