'use client';
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, OrthographicCamera, Vector3 } from 'three';

/** Distant sky scenery: stays behind the city and is visible from the summit. */
export default function DayNightSky({night}:{night:boolean}) {
  const body=useRef<Group>(null);
  const offset=useRef(new Vector3());
  useFrame(({camera})=>{
    if(!body.current)return;
    if(camera instanceof OrthographicCamera){
      const h=(camera.top-camera.bottom)/camera.zoom,w=(camera.right-camera.left)/camera.zoom;
      offset.current.set(-w*.34,h*.32,-Math.min(180,camera.far*.8)).applyQuaternion(camera.quaternion);
      body.current.position.copy(camera.position).add(offset.current);
      body.current.scale.setScalar(h*.027);
    }else{
      offset.current.set(-.5,.45,.72).normalize().multiplyScalar(160);
      body.current.position.copy(camera.position).add(offset.current);
      body.current.scale.setScalar(5);
    }
    body.current.quaternion.copy(camera.quaternion);
  });
  return <group ref={body}>
    <mesh position={[0,0,-.12]}>
      <planeGeometry args={[6,6]}/>
      <shaderMaterial transparent depthWrite={false} uniforms={{tint:{value:night?new Vector3(.63,.76,1):new Vector3(1,.78,.39)}}}
        vertexShader="varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }"
        fragmentShader="varying vec2 vUv;uniform vec3 tint;void main(){float r=length(vUv-.5)*2.;gl_FragColor=vec4(tint,pow(max(0.,1.-r),4.)*.23);}"/>
    </mesh>
    <mesh><sphereGeometry args={[1,32,24]}/><meshBasicMaterial color={night?'#e7edf2':'#ffe3a1'} toneMapped={false}/></mesh>
    {night&&[[-.33,.25,.22],[.3,-.2,.16],[-.1,-.5,.11],[.38,.36,.09]].map(([x,y,r],i)=><mesh key={i} position={[x,y,Math.sqrt(1-x*x-y*y)+.004]}>
      <circleGeometry args={[r,24]}/><meshBasicMaterial color="#bdcbd5" transparent opacity={.28} depthWrite={false} toneMapped={false}/>
    </mesh>)}
  </group>;
}
