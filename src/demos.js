import {sensorCopper} from './sensor-copper.js';
// All artwork is original. Coordinates describe the board in millimetres, viewed from above.
const LAYERS = [
  { id: 'top', name: 'Top copper', color: '#d4be74' },
  { id: 'inner1', name: 'Inner 1', color: '#9a88cc' },
  { id: 'inner2', name: 'Inner 2', color: '#75a2cb' },
  { id: 'bottom', name: 'Bottom copper', color: '#62afa2' },
];

export const DEMO_LIST = [
  { id: 'sensor-interface', name: 'Sensor interface', description: 'Four-layer microcontroller and sensor board', layers: 4, width: 84, height: 54 },
  { id: 'led-driver', name: 'LED driver', description: 'Two-layer resistor and LED circuit', layers: 2, width: 46, height: 28 },
  { id: 'photo-breakout', name: 'Photo breakout', description: 'Aligned front and back image tracing exercise', layers: 2, width: 52, height: 32 },
];

function setup(index) {
  const meta = DEMO_LIST[index];
  const project = { ...meta, layers: LAYERS.filter(l => meta.layers === 4 || ['top', 'bottom'].includes(l.id)).map(l => ({...l, visible:true})), objects: [], silk: [], holes: [], templates: [] };
  let sequence = 0;
  const track = (points, netName, layer = 'top', width = .39) => {
    project.objects.push({ id:'t' + ++sequence, type:'track', layer, width, netName, points });
  };
  const via = (x, y, netName, diameter = 1.05) => {
    project.objects.push({ id:'v' + ++sequence, type:'via', layer:'all', x, y, diameter, drill:diameter*.45, netName });
  };
  const component = (ref, value, kind, x, y, style, w, h, pads, extra = {}) => {
    const obj = {id:ref,type:'component',ref,value,kind,x,y,layer:'top',graphic:{style,w,h,...extra},pins:pads.map((p,i)=>({
      number:String(i+1), x:x+p[0], y:y+p[1], w:p[2], h:p[3], shape:p[4] || 'rect', ...(p[5] ? {through:true} : {}),
    }))};
    project.objects.push(obj);
    return obj;
  };
  const pin = (part, n) => [part.pins[n-1].x,part.pins[n-1].y];
  const label = (x,y,text,size=1.05,opt={}) => project.silk.push({x,y,text,size,...opt});
  const passive = (ref,value,x,y,vertical=false) => {
    const kind = {C:'capacitor',R:'resistor',D:'led',X:'crystal',F:'fuse'}[ref[0]] || 'resistor';
    const span = ref[0] === 'X' ? 2.5 : 1.24;
    return component(ref,value,kind,x,y,ref[0] === 'X' ? 'crystal' : (ref[0] === 'D' ? 'led' : kind),vertical?1.2:span*1.48,vertical?span*1.48:1.2,
      [-1,1].map(k=>[vertical?0:k*span,vertical?k*span:0,vertical?1.25:1,vertical?1:1.25]),{vertical});
  };
  return {project,track,via,component,pin,label,passive};
}

function sensorInterface() {
  const {project,component,label,passive} = setup(0);
  project.holes = [[3.8,3.8],[80.2,3.8],[3.8,50.2],[80.2,50.2]].map(([x,y])=>({x,y,diameter:3.15,ring:5.2}));
  const qfpPads=[];
  for(let side=0;side<4;side++) for(let k=0;k<8;k++){
    const t=(k-3.5)*1.22;
    qfpPads.push([[-7,t,2.4,.62],[t,7,.62,2.4],[7,-t,2.4,.62],[-t,-7,.62,2.4]][side]);
  }
  const mcu=component('U1','TM32F030','ic',38,25.5,'qfp',11.45,11.45,qfpPads,{mark:'TM32F030',sub:'C8T6',brand:'TM'});
  const j1=component('J1','ANALOG IN','connector',8.5,24.8,'header',3.6,21.95,Array.from({length:8},(_,i)=>[0,(i-3.5)*2.54,1.85,1.85,i===0?'rect':'circle',true]));
  const j2=component('J2','DIGITAL I/O','connector',75.2,26.6,'header',3.9,26.65,Array.from({length:10},(_,i)=>[0,(i-4.5)*2.54,1.85,1.85,i===0?'rect':'circle',true]));
  const ad=component('U2','TM-ADC10','ic',59.5,19.7,'soic',5.3,6.7,Array.from({length:10},(_,i)=>[i<5?-3.65:3.65,i<5?(i-2)*1.17:(7-i)*1.17,1.65,.66]),{mark:'ADC',sub:'1040'});
  const jpads=[]; for(let i=0;i<3;i++)for(let j=0;j<2;j++)jpads.push([(i-1)*2.54,(j-.5)*2.54,1.75,1.75,i===0&&j===0?'rect':'circle',true]);
  const debug=component('J3','SWD','connector',36,7.6,'header',8.85,5.95,jpads);
  const u3=component('U3','3V3 REG','ic',20.3,8.5,'regulator',4.2,3.5,[[-2.7,-1.08,1.7,.95],[-2.7,1.08,1.7,.95],[2.8,0,2,2.3]],{mark:'33'});
  const c1=passive('C1','10µF',13.4,8.6,true);
  const c2=passive('C2','1µF',26.5,8.6,true);
  const c3=passive('C3','100nF',49.2,12.2);
  const c4=passive('C4','100nF',57.3,11);
  const r1=passive('R1','4.7k',65.5,9.5);
  const r2=passive('R2','4.7k',65.5,12.1);
  const r3=passive('R3','330',58.8,38);
  const d1=passive('D1','STATUS',65.6,38);
  const crystal=passive('Y1','8.000 MHz',36.5,39.6);
  crystal.graphic={style:'crystal',w:7.1,h:2.8}; crystal.kind='crystal';
  crystal.pins.forEach((p,i)=>{p.x=36.5+(i?3.7:-3.7);p.w=1.2;p.h=2.4;});
  const c5=passive('C5','18pF',30.2,42.7,true);
  const c6=passive('C6','18pF',43.4,42.7,true);
  const r4=passive('R4','10k',17.1,40.8);
  const r5=passive('R5','1k',22.5,40.8);

  const filter=component('U4','Dual amplifier','ic',18.5,36.5,'soic',4.5,4.5,
    Array.from({length:8},(_,i)=>[i<4?-3.1:3.1,i<4?(i-1.5)*1.05:(5.5-i)*1.05,1.45,.57]),{mark:'TM358'});
  const r6=passive('R6','2.2k',56.2,29.8);
  const r7=passive('R7','2.2k',62.2,29.8);
  const c7=passive('C7','10nF',56.2,33.3);
  const c8=passive('C8','10nF',62.2,33.3);
  label(16.3,33.3,'U4');
  [r6,r7,c7,c8].forEach(c=>label(c.x-1.25,c.y-1.05,c.ref,.8));
  project.objects.push(...sensorCopper.map(o=>structuredClone(o)));
  label(9,12.5,'J1');label(6.0,24.9,'ANALOG IN',.96,{rotate:-90,anchor:'middle'});
  label(74.1,11.8,'J2');label(78.2,26.5,'DIGITAL I/O',.96,{rotate:90,anchor:'middle'});
  label(41.65,7.15,'J3');label(41.65,8.8,'SWD',.83);
  label(33.1,17,'U1');label(57.1,14.95,'U2');label(18.6,5.4,'U3');
  [[c1,11.65,6.1],[c2,25,5.4],[c3,47.3,10.6],[c4,55.6,9.2],[r1,69,9.8],[r2,69,12.5],
   [c5,27.0,43],[c6,45.4,43.6],[r4,15.6,39],[r5,21.2,39],[r3,57,36.35],[d1,64,36.35]].forEach(([c,x,y])=>label(x,y,c.ref,.92));
  label(34.7,42.55,'Y1',.86);label(36.8,42.55,'8 MHz',.76);
  label(63.7,40.5,'STATUS',.75);
  label(9.2,47.1,'SENSOR INTERFACE',2.35,{bold:true,spacing:.13});
  label(9.35,50.0,'TM–SI04   /   REV 1.2',1.02,{spacing:.13});
  label(61.3,46.3,'TRACE',1.72,{bold:true,spacing:.02});
  label(61.3,48.35,'MATRIX',1.72,{bold:true,spacing:.02});
  project.silk.push({shape:'logo',x:56.2,y:44.3,size:4.7});
  const diode = project.objects.find(o=>o.kind==='led');
  if(diode){
    diode.pins.reverse();
    diode.pins.forEach((p,i)=>{p.number=String(i+1);});
  }
  return project;
}

function ledDriver() {
  const {project,track,via,component,pin,passive,label}=setup(1);
  project.holes=[[3,3],[43,25]].map(([x,y])=>({x,y,diameter:2.3,ring:3.6}));
  const power=component('J1','5V input','connector',7,14,'header',3.6,7,[[0,-1.27,1.9,1.9,'rect',true],[0,1.27,1.9,1.9,'circle',true]]);
  const r=passive('R1','330 Ω',21,10.3);
  const led=passive('D1','Green LED',34,13.8);
  track([pin(power,1),[12,12.73],[14.43,10.3],pin(r,1)],'VCC','top',.7);
  track([pin(r,2),[28.6,10.3],[32.1,13.8],pin(led,1)],'LED_A','top',.7);
  track([pin(led,2),[37,13.8],[38.4,15.2],[38.4,17]],'GND','top',.65);via(38.4,17,'GND',1.35);
  track([[38.4,17],[36.1,19.3],[13.3,19.3],[9.27,15.27],pin(power,2)],'GND','bottom',.75);
  label(5.3,9,'J1');label(6,19.6,'5V / GND',.85);label(19.7,8.3,'R1');label(32.2,11.8,'D1');
  label(12,23.4,'LED DRIVER',2.05,{bold:true,spacing:.16});label(12,25.3,'TM–LED02  /  REV A',.86);
  const diode = project.objects.find(o=>o.kind==='led');
  if(diode){
    diode.pins.reverse();
    diode.pins.forEach((p,i)=>{p.number=String(i+1);});
  }
  return project;
}

function photoBreakout(){
  const {project,component,label}=setup(2);
  // Two synthetic, independently traceable grayscale scans. The backside is stored
  // camera-facing, then mirrored into the same top-view coordinate system.
  project.templates=['top','bottom'].map((layer,i)=>({
    id:'scan-'+layer,name:i?'Back scan':'Front scan',kind:'image',layer,
    src:'./assets/demos/'+(i?'photo-back.png':'photo-front.png'),x:0,y:0,width:52,height:32,
    mirrorX:i===1,opacity:i?.26:.85,threshold:128,sourceWidth:624,sourceHeight:384,
  }));
  const pads=[[0,-4,2.7,2.7,'circle',true],[0,4,2.7,2.7,'circle',true]];
  component('J1','IN','connector',9,16,'header',4.4,13,pads);
  component('J2','OUT','connector',43,16,'header',4.4,13,pads);
  label(6.8,7.2,'J1');label(41,7.2,'J2');label(18,29,'PHOTO BREAKOUT',1.2,{bold:true});
  return project;
}

export function getDemo(id='sensor-interface'){
  if(id==='led-driver') return ledDriver();
  if(id==='photo-breakout') return photoBreakout();
  return sensorInterface();
}
