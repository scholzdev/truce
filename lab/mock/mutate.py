import subprocess
F='/tmp/truce/wt-peak/src/renderers/common/RenderList.js'
good=open('good.js').read()
L="""		} else if ( a.zLayer !== b.zLayer ) {

			return a.zLayer - b.zLayer;

"""
M="""		} else if ( a.material.id !== b.material.id ) {

			return a.material.id - b.material.id;

"""
faults={
 'material before layer': (L+M,M+L),
 'no layer': (L,''),
 'null layer': ("object._effectiveZLayer || 0","object._effectiveZLayer"),
 'no occlusion fallback': ("this.occlusionQueryCount > 0 ? painterSortStable : batchSortStable","batchSortStable"),
 'depth order of materials ignored': ("material.depthTest === false ||","false ||"),
 'batch ignores renderOrder': ("			previous.renderOrder === object.renderOrder && previous.groupOrder === groupOrder;","			previous.groupOrder === groupOrder;"),
 'batch ignores groupOrder': (" && previous.groupOrder === groupOrder;",";"),
 'batch ignores layer': (" && previous.zLayer === zLayer &&"," &&"),
 'mirrored ignored': ("( isMirrored ? 4 : 0 )","0"),
}
try:
    import sys
    for n,(a,b) in faults.items():
        if len(sys.argv)>1 and n!=sys.argv[1]: continue
        assert good.count(a)==1,n
        open(F,'w').write(good.replace(a,b))
        r=subprocess.run(['./run.sh','verify.mjs','gpu'],env={'NEWONLY':'1','PATH':__import__('os').environ['PATH'],'HOME':__import__('os').environ['HOME']},capture_output=True,text=True).stdout.splitlines()
        print(n,'->',[l for l in r if l.startswith('sorted')][0].split('change')[1],'|',[l for l in r if l.startswith('equal')][-1])
finally:
    open(F,'w').write(good)
