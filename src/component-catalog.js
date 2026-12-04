// Terminals are [label, SVG x, SVG y, outward direction]. The library uses generic PCB pad layouts.
const left=(name,x=8,y=32)=>[name,x,y,'left'];
const right=(name,x=88,y=32)=>[name,x,y,'right'];
const up=(name,x=48,y=6)=>[name,x,y,'up'];
const down=(name,x=48,y=58)=>[name,x,y,'down'];
const pair=[left('1'),right('2')];
const polarized=[left('+'),right('−')];
const diode=[right('K'),left('A')];
const transistor=[left('B'),up('C',58),down('E',58)];
const mosfet=[left('G',8,40),up('D',58),down('S',58)];
const gate=[left('A',8,22),left('B',8,42),right('Y')];
const unary=[left('A'),right('Y')];

export const componentCatalog = [
  ['Passives',[
    ['resistor','Resistor','R'], ['capacitor','Capacitor','C'],
    ['polarised-capacitor','Polarized capacitor','C',polarized],
    ['variable-capacitor','Variable capacitor','C'], ['inductor','Inductor','L'],
    ['transformer','Transformer','T',[left('P1',8,14),left('P2',8,50),right('S1',88,14),right('S2',88,50)]],
    ['crystal','Crystal','Y'], ['variable-resistor','Variable resistor','R'],
    ['potentiometer','Potentiometer','R',[left('A'),up('W'),right('B')]],
    ['thermistor','Thermistor','RT'], ['photoresistor','Photoresistor','R'],
    ['varistor','Varistor','RV'],
  ]],
  ['Semiconductors',[
    ['diode','Diode','D',diode], ['led','LED','D',diode],
    ['zener-diode','Zener diode','D',diode], ['schottky-diode','Schottky diode','D',diode],
    ['photodiode','Photodiode','D',diode],
    ['npn-transistor','NPN transistor','Q',transistor,'transistor'],
    ['pnp-transistor','PNP transistor','Q',transistor],
    ['n-channel-mosfet','N-channel MOSFET','Q',mosfet], ['p-channel-mosfet','P-channel MOSFET','Q',mosfet],
    ['diac','DIAC','D',[left('MT1'),right('MT2')]],
    ['triac','TRIAC','Q',[left('MT1'),right('MT2'),down('G',64,60)]],
    ['thyristor','Thyristor (SCR)','Q',[right('K'),left('A'),down('G',66)]],
  ]],
  ['Logic & ICs',[
    ['and-gate','AND gate','U',gate], ['nand-gate','NAND gate','U',gate],
    ['or-gate','OR gate','U',gate], ['nor-gate','NOR gate','U',gate],
    ['xor-gate','XOR gate','U',gate], ['xnor-gate','XNOR gate','U',gate],
    ['not-gate','NOT gate','U',unary], ['buffer-gate','Buffer','U',unary],
    ['op-amp','Operational amplifier','U',[left('+IN',8,20),left('−IN',8,44),right('OUT'),up('V+',48,18),down('V−',48,46)]],
  ]],
  ['Switches & protection',[
    ['spst-switch','SPST switch','SW'], ['spdt-switch','SPDT switch','SW',[left('COM'),right('THROW 1',88,20),right('THROW 2',88,44)]],
    ['dpst-switch','DPST switch','SW',[left('A1',8,20),right('A2',88,20),left('B1',8,48),right('B2',88,48)]],
    ['push-button-no','Push button · normally open','SW'], ['push-button-nc','Push button · normally closed','SW'],
    ['reed-switch','Reed switch','SW'], ['emergency-stop','Emergency stop','SW'],
    ['no-contact','Normally open contact','SW'], ['nc-contact','Normally closed contact','SW'],
    ['relay-coil','Relay coil','K',[left('A1'),right('A2')]], ['fuse','Fuse','F'],
    ['circuit-breaker','Circuit breaker','CB'], ['thermal-overload','Thermal overload','OL'],
  ]],
  ['Sources & loads',[
    ['battery','Battery','BT',polarized], ['solar-cell','Solar cell','PV',polarized],
    ['ac-voltage-source','AC voltage source','V'], ['dc-voltage-source','DC voltage source','V',polarized],
    ['current-source','Current source','I'], ['generator','Generator','G'],
    ['motor','Motor','M'], ['heater','Heater','H'], ['lamp','Lamp','DS'],
    ['buzzer','Buzzer','BZ',[left('1',8,42),right('2',88,42)]],
    ['speaker','Speaker','LS',[left('+',8,27),left('−',8,37)]],
  ]],
  ['Meters',[
    ['ammeter','Ammeter','AM',polarized], ['voltmeter','Voltmeter','VM',polarized],
    ['ohmmeter','Ohmmeter','RM'],
    ['wattmeter','Wattmeter','WM',[left('I+'),right('I−'),up('V+',48,20),down('V−',48,44)]],
  ]],
  ['Connections',[
    ['antenna','Antenna','AE',[down('RF',48,60)]],
    ['terminal','Terminal','X',pair], ['plug-and-socket','Plug and socket','J',[left('PLUG'),right('SOCKET')]],
    ['ground','Ground','GND',[up('GND')]], ['chassis-ground','Chassis ground','CH',[up('CHASSIS')]],
    ['junction','Junction','JCT',[up('NODE')]],
    ['crossing','Wire crossing','X',[left('L'),right('R'),up('T'),down('B')]],
  ]],
].flatMap(([category,entries])=>entries.map(([asset,label,prefix,terminals=pair,kind=asset])=>({id:kind,asset,label,prefix,category,terminals})));

export const catalogByKind = new Map(componentCatalog.map(entry=>[entry.id,entry]));
catalogByKind.set('npn-transistor',catalogByKind.get('transistor'));
