import type { SetupParams } from './types';

/**
 * Rules of thumb for setup changes. They describe the usual direction of an
 * effect, not a guarantee: cars differ, and changes interact.
 */
export interface ParamTip {
  id: string;
  title: string;
  /** Matches setup parameter paths this tip applies to, to show which tips fit the current car. */
  match: RegExp;
  more: string;
  less: string;
  note?: string;
}

export interface SymptomTip {
  id: string;
  symptom: string;
  /** Changes to try, most common first. */
  tries: string[];
}

export const PARAM_TIPS: ParamTip[] = [
  {
    id: 'pressure',
    title: 'Tyre pressure',
    match: /(Cold|Starting)Pressure/i,
    more: 'Sharper steering response and less rolling drag, but a smaller contact patch: less grip and a hotter tread centre.',
    less: 'Bigger contact patch and more grip, up to a point. Too low feels vague and overheats the tyre shoulders.',
    note: 'Judge by hot pressures after a run, not the cold value you set.',
  },
  {
    id: 'camber',
    title: 'Camber (more negative)',
    match: /Camber/i,
    more: 'More grip mid-corner on that axle. Less grip in a straight line for braking and traction, and more heat and wear on the inner edge.',
    less: 'Better braking and traction, more even tyre wear, less peak cornering grip.',
  },
  {
    id: 'front-toe',
    title: 'Front toe-out',
    match: /Front.*Toe|Toe.*Front|^Chassis\/(Left|Right)Front\/Toe/i,
    more: 'Sharper turn-in. Less stable in a straight line, with more tyre heat and drag.',
    less: 'Calmer, more stable front end with lazier turn-in.',
  },
  {
    id: 'rear-toe',
    title: 'Rear toe-in',
    match: /Rear.*Toe|Toe.*Rear/i,
    more: 'More stable rear, especially on power and under braking. Costs some rotation and adds drag and tyre heat.',
    less: 'Freer rotation, but the rear is more nervous on power.',
  },
  {
    id: 'front-arb',
    title: 'Front anti-roll bar (stiffer)',
    match: /Front.*(AntiRollBar|Arb)|(AntiRollBar|Arb).*Front/i,
    more: 'More understeer mid-corner, quicker response to direction changes.',
    less: 'More front grip mid-corner, so less understeer. More body roll.',
  },
  {
    id: 'rear-arb',
    title: 'Rear anti-roll bar (stiffer)',
    match: /Rear.*(AntiRollBar|Arb)|(AntiRollBar|Arb).*Rear/i,
    more: 'More rotation and oversteer mid-corner, less traction on exit.',
    less: 'More rear grip and traction, so more understeer.',
  },
  {
    id: 'springs',
    title: 'Spring rate (stiffer)',
    match: /Spring(Rate)?$|SpringRate|TorsionBar/i,
    more: 'Less grip at that end (stiffer front: understeer; stiffer rear: oversteer). Steadier ride height and aero, harsher over bumps and kerbs.',
    less: 'More mechanical grip at that end and better over kerbs. More pitch and roll, and more risk of bottoming.',
  },
  {
    id: 'ride-height',
    title: 'Ride height (higher)',
    match: /RideHeight|PerchOffset|PushrodLength/i,
    more: 'Safer over bumps and kerbs. Higher centre of gravity and usually less downforce.',
    less: 'Lower centre of gravity and usually more downforce, until the car starts to bottom out.',
    note: 'Rake: raising the rear relative to the front shifts aero balance forward, giving more rotation and less high-speed stability.',
  },
  {
    id: 'rear-wing',
    title: 'Rear wing',
    match: /RearWing|WingAngle|WingSetting|Gurney/i,
    more: 'More rear grip and stability in fast corners and under braking. More drag, lower top speed, more high-speed understeer.',
    less: 'Higher top speed and more rotation in fast corners. Less stable at speed.',
  },
  {
    id: 'front-aero',
    title: 'Front wing / splitter / dive planes',
    match: /FrontWing|FrontFlap|Splitter|DivePlane|Canard/i,
    more: 'More front grip in fast corners, so less high-speed understeer. Can make the rear nervous at speed.',
    less: 'More stable in fast corners, with more high-speed understeer.',
  },
  {
    id: 'brake-bias',
    title: 'Brake bias (forward)',
    match: /Brake(Pressure)?Bias|BrakeBalance/i,
    more: 'More stable under braking. Front tyres lock first and the car understeers on corner entry.',
    less: 'More rotation on entry and shorter stops, until the rears lock and the car spins.',
  },
  {
    id: 'diff-preload',
    title: 'Differential preload / coast locking',
    match: /Preload|Coast/i,
    more: 'More stable when braking and lifting off. More understeer on entry and mid-corner.',
    less: 'Freer rotation on entry, less stable when you lift.',
  },
  {
    id: 'diff-power',
    title: 'Differential power locking',
    match: /(Drive|Power)(Ramp|Angle|Lock)|ClutchFrictionFaces|DiffClutch/i,
    more: 'Better traction out of slow corners. More understeer on power, and a sharper snap if both rears let go.',
    less: 'Turns better on throttle, but the inside rear spins up sooner.',
    note: 'Ramp angles work in reverse: a lower angle means more locking.',
  },
  {
    id: 'bump',
    title: 'Dampers: bump / compression (stiffer)',
    match: /Bump|Compression|Comp(Damping)?$|[LH]sComp/i,
    more: 'Front: less front grip on corner entry (understeer under braking). Rear: less rear grip on exit (oversteer on power).',
    less: 'Front: more bite on entry. Rear: more traction on exit. Better over bumps and kerbs.',
    note: 'Dampers shape how the car behaves while it is changing direction or speed, not steady mid-corner balance.',
  },
  {
    id: 'rebound',
    title: 'Dampers: rebound (stiffer)',
    match: /Rebound|[LH]sRbd/i,
    more: 'Front: less front grip on exit (understeer on power). Rear: less rear grip on entry (oversteer under braking).',
    less: 'Front: more front grip on exit. Rear: calmer rear on entry.',
  },
  {
    id: 'caster',
    title: 'Caster',
    match: /Caster/i,
    more: 'More camber gain as you steer, so more front grip in tight corners. Heavier steering and better straight-line stability.',
    less: 'Lighter steering, less grip gained from steering angle.',
  },
  {
    id: 'gearing',
    title: 'Gearing / final drive (shorter)',
    match: /FinalDrive|GearRatio|(First|Second|Third|Fourth|Fifth|Sixth|Seventh)Gear|GearStack/i,
    more: 'Stronger acceleration, lower top speed. Too short and you hit the limiter before the braking zone.',
    less: 'Higher top speed, slower out of corners.',
  },
  {
    id: 'tc',
    title: 'Traction control (more intervention)',
    match: /TractionControl|TcSetting|TcSlip|TcGain/i,
    more: 'Safer and easier on rear tyres over a stint. Cuts power on exit, costing lap time if set too high.',
    less: 'Faster exits if you can manage wheelspin. Rears overheat and wear sooner.',
    note: 'Check which way the numbers run: on some cars a higher number means less traction control.',
  },
  {
    id: 'abs',
    title: 'ABS (more intervention)',
    match: /Abs(Setting)?$/i,
    more: 'Harder to lock a wheel and more stable braking, with slightly longer stops.',
    less: 'Shorter stops on the limit, easier to lock up and flat-spot.',
    note: 'As with traction control, check which direction the setting runs on your car.',
  },
];

export const SYMPTOM_TIPS: SymptomTip[] = [
  {
    id: 'us-entry',
    symptom: 'Understeer on corner entry',
    tries: ['Brake bias rearward', 'Softer front anti-roll bar', 'Softer front bump damping', 'More front toe-out', 'Less differential preload / coast locking'],
  },
  {
    id: 'us-mid',
    symptom: 'Understeer mid-corner',
    tries: ['Softer front or stiffer rear anti-roll bar', 'More negative front camber', 'Softer front springs', 'Fast corners: more front aero or less rear wing'],
  },
  {
    id: 'us-exit',
    symptom: 'Understeer on exit (on power)',
    tries: ['Softer front rebound damping', 'Less differential power locking', 'Stiffer rear anti-roll bar', 'Lower the front slightly / add rake'],
  },
  {
    id: 'os-entry',
    symptom: 'Oversteer on corner entry',
    tries: ['Brake bias forward', 'More differential preload / coast locking', 'Softer rear rebound damping', 'More rear toe-in'],
  },
  {
    id: 'os-mid',
    symptom: 'Oversteer mid-corner',
    tries: ['Softer rear or stiffer front anti-roll bar', 'Softer rear springs', 'Fast corners: more rear wing or less rake'],
  },
  {
    id: 'os-exit',
    symptom: 'Oversteer on exit (on power)',
    tries: ['Softer rear bump damping', 'Softer rear anti-roll bar or springs', 'More rear toe-in', 'More traction control', 'Less rear negative camber for traction'],
  },
  {
    id: 'braking',
    symptom: 'Unstable under braking',
    tries: ['Brake bias forward', 'More differential preload / coast locking', 'More rear wing or less rake', 'Softer rear rebound damping'],
  },
  {
    id: 'kerbs',
    symptom: 'Bouncing or bottoming over bumps and kerbs',
    tries: ['Raise ride height', 'Softer springs', 'Softer bump damping'],
  },
  {
    id: 'straight',
    symptom: 'Slow on the straights',
    tries: ['Less rear wing', 'Less toe (front and rear)', 'Longer gearing if hitting the limiter', 'Slightly higher tyre pressures'],
  },
  {
    id: 'fade',
    symptom: 'Pace drops off over a stint',
    tries: ['Check hot pressures and bring them back to target', 'Less negative camber if inner edges overheat', 'Less toe to reduce tyre heat', 'More traction control to protect the rears'],
  },
];

/** Tips whose parameter exists on the given setup. */
export function tipsForSetup(params: SetupParams): Set<string> {
  const paths = Object.keys(params).filter((p) => params[p].kind === 'setting');
  return new Set(PARAM_TIPS.filter((t) => paths.some((p) => t.match.test(p))).map((t) => t.id));
}
