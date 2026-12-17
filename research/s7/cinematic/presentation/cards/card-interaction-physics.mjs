/**
 * Light-weight viewer physics for a real, extruded cardstock mesh.
 *
 * Spring/damping models angular momentum; it is deliberately presentation
 * only. There is no card-rule state, DOM, rigid-body engine or game mutation.
 */
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export const CARD_FLIP_ANGLE=Math.PI;

/** Critically damped approach with a small controlled overshoot, no snap. */
export function createCardFlipSpring({reducedMotion=false}={}){
  let angle=0,velocity=0,target=0;
  const stiffness=125,damping=20;
  const settleAngle=.006,settleSpeed=.055;
  return Object.freeze({
    get angle(){return angle;},
    get velocity(){return velocity;},
    get target(){return target;},
    get active(){return Math.abs(angle-target)>settleAngle||
      Math.abs(velocity)>settleSpeed;},
    flip(toBack){
      target=toBack?CARD_FLIP_ANGLE:0;
      if(reducedMotion){angle=target;velocity=0;}
    },
    reset(){
      target=0;angle=0;velocity=0;
    },
    step(seconds){
      if(!this.active)return angle;
      if(!Number.isFinite(seconds)||seconds<=0)return angle;
      // Fixed substeps avoid a violent impulse after a hidden tab resumes.
      let remaining=clamp(seconds,0,.064);
      while(remaining>0){
        const dt=Math.min(.008,remaining);
        velocity+=(stiffness*(target-angle)-damping*velocity)*dt;
        angle+=velocity*dt;
        remaining-=dt;
      }
      if(Math.abs(angle-target)<settleAngle&&Math.abs(velocity)<settleSpeed){
        angle=target;velocity=0;
      }
      return angle;
    },
  });
}

export function cardFitDistance({
  width,height,viewportWidth,viewportHeight,fovDegrees=38,padding=1.32,
}){
  if([width,height,viewportWidth,viewportHeight,fovDegrees,padding]
    .some(n=>!Number.isFinite(n)||n<=0))throw new RangeError("Invalid card fit dimensions");
  const tan=Math.tan(fovDegrees*Math.PI/360);
  const aspect=viewportWidth/viewportHeight;
  // Slightly conservative side allowance for foil bevel and orbit angle.
  return Math.max(
    (height*.5)/(tan),
    (width*.5)/(tan*aspect),
  )*padding;
}

/** Friction on the inspected viewpoint after letting go of the physical card. */
export function createOrbitMomentum({reducedMotion=false}={}){
  let horizontal=0,vertical=0;
  const maxSpeed=4.8,friction=7.5;
  return Object.freeze({
    get active(){return !reducedMotion&&
      (Math.abs(horizontal)>.025||Math.abs(vertical)>.025);},
    get horizontal(){return horizontal;},
    get vertical(){return vertical;},
    impart(dx,dy,seconds){
      if(reducedMotion||!(seconds>0))return;
      // The pointer rotates an orbit camera, but the result looks and feels
      // like hand-turning the physical card under the studio lights.
      horizontal=clamp(dx/seconds,-maxSpeed,maxSpeed);
      vertical=clamp(dy/seconds,-maxSpeed,maxSpeed);
    },
    stop(){horizontal=0;vertical=0;},
    step(seconds){
      if(!this.active)return {yaw:0,pitch:0};
      const dt=clamp(seconds,0,.064);
      const decay=Math.exp(-friction*dt);
      const displacement=(1-decay)/friction;
      const delta={yaw:horizontal*displacement,pitch:vertical*displacement};
      horizontal*=decay;vertical*=decay;
      if(Math.abs(horizontal)<.025)horizontal=0;
      if(Math.abs(vertical)<.025)vertical=0;
      return delta;
    },
  });
}
