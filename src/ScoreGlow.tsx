import {memo} from 'react';
import {AbsoluteFill, Html5Audio, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {score} from './generated';

type ScoreSystem = (typeof score.systems)[number];
type Note = ScoreSystem['notes'][number];
type Attack = {time: number; notes: Note[]};

const handColors = [
  {hand: 0, color: '#c5a8ff', ring: '#e0c8ff', core: '#f8efff'},
  {hand: 1, color: '#ffc883', ring: '#ffdc9d', core: '#fff2d5'},
];

const systems = score.systems.map((system) => ({
  ...system,
  tracks: handColors.map((track) => {
    const notes = system.notes.filter((note) => note.hand === track.hand);
    const attacks: Attack[] = [];

    for (const note of notes) {
      const previous = attacks.at(-1);
      if (previous?.time === note.time) {
        previous.notes.push(note);
      } else {
        attacks.push({time: note.time, notes: [note]});
      }
    }
    return {...track, notes, attacks};
  }),
}));

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const mix = (a: number, b: number, progress: number) => a + (b - a) * progress;

const jumpBetweenNotes = (from: Note, to: Note, progress: number) => {
  const lift = Math.min(38, 12 + Math.abs(to.x - from.x) * 0.14);
  const controlX = mix(from.x, to.x, 0.5);
  const controlY = mix(from.y, to.y, 0.5) - 2 * lift;
  const trailX = mix(from.x, controlX, progress);
  const trailY = mix(from.y, controlY, progress);
  const x = mix(trailX, mix(controlX, to.x, progress), progress);
  const y = mix(trailY, mix(controlY, to.y, progress), progress);
  return {x, y, pitch: to.pitch, trail: `M ${from.x} ${from.y} Q ${trailX} ${trailY} ${x} ${y}`, pulse: 0, opacity: 1};
};

const lightsAtTime = (attacks: Attack[], time: number) => {
  const nextIndex = attacks.findIndex((attack) => attack.time > time);
  const previous = nextIndex < 0 ? attacks.at(-1) : attacks[nextIndex - 1];
  const next = attacks[nextIndex];
  if (!previous) return [];

  const elapsed = time - previous.time;
  const travel = next ? Math.min(next.time - previous.time, 0.48) : 0;
  if (!next || time <= next.time - travel) {
    return previous.notes.map((note) => ({
      ...note,
      trail: null,
      pulse: Math.exp(-elapsed * 16),
      opacity: interpolate(time - note.release, [0, 0.23], [1, 0], clamp),
    }));
  }

  const progress = 1 - (next.time - time) / travel;
  // Pair notes by pitch order so chord branches stay in order as they leave the staff.
  return next.notes.map((note, index) => {
    const from = next.notes.length === 1
      ? previous.notes.reduce((closest, candidate) =>
        Math.abs(candidate.pitch - note.pitch) < Math.abs(closest.pitch - note.pitch) ? candidate : closest)
      : previous.notes[Math.round(index * (previous.notes.length - 1) / (next.notes.length - 1))];
    return jumpBetweenNotes(from, note, progress);
  });
};

const engraving = staticFile('generated/score.svg');
const paperTone = '#5a5251';

const EngravedScore = memo(function EngravedScore() {
  return (
    <>
      <div style={{position: 'absolute', inset: '-1200px -1700px', backgroundColor: paperTone}}/>
      <Img src={engraving} style={{display: 'block', width: score.width, height: score.height, opacity: 0.94}}/>
    </>
  );
});

const ScoreLights = ({time, visibleSystems}: {time: number; visibleSystems: typeof systems}) => (
  <svg width={score.width} height={score.height} viewBox={`0 0 ${score.width} ${score.height}`}
    style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
    <defs>
      {handColors.map(({hand, color}) => (
        <radialGradient key={hand} id={`score-halo-${hand}`}>
          <stop offset="0" stopColor={color} stopOpacity="0.78"/>
          <stop offset="0.20" stopColor={color} stopOpacity="0.44"/>
          <stop offset="0.52" stopColor={color} stopOpacity="0.16"/>
          <stop offset="1" stopColor={color} stopOpacity="0"/>
        </radialGradient>
      ))}
    </defs>
    {visibleSystems.flatMap((system) => system.tracks.map(({hand, color, ring, core, notes, attacks}) => {
      const lights = lightsAtTime(attacks, time);
      return (
        <g key={`${system.start}-${hand}`}>
          {notes.map((note) => {
            const age = time - note.time;
            if (age < 0) return null;
            const flash = Math.exp(-age * 12);
            return <ellipse key={`${note.time}-${note.pitch}`} cx={note.x} cy={note.y} rx={9.2} ry={5.9}
              transform={`rotate(-12 ${note.x} ${note.y})`} fill="none" stroke={ring}
              strokeWidth={1.8 + flash * 1.2} opacity={0.85 + flash * 0.15}/>;
          })}
          {lights.map((light) => light.trail && (
            <g key={`trail-${light.pitch}`} fill="none" strokeLinecap="round">
              <path d={light.trail} stroke={color} strokeWidth={6} opacity={0.58} style={{filter: 'blur(3px)'}}/>
              <path d={light.trail} stroke={color} strokeWidth={1.7} opacity={0.88}/>
              <path d={light.trail} stroke={core} strokeWidth={0.65} opacity={0.8}/>
            </g>
          ))}
          {lights.map((light) => (
            <g key={light.pitch} opacity={light.opacity} transform={`translate(${light.x} ${light.y})`}>
              <ellipse rx={68 + light.pulse * 22} ry={58 + light.pulse * 18} fill={`url(#score-halo-${hand})`}/>
              <ellipse rx={18} ry={15} fill={color} opacity={0.67} style={{filter: 'blur(7px)'}}/>
              <circle r={4.6 + light.pulse * 1.7} fill={core}/>
            </g>
          ))}
        </g>
      );
    }))}
  </svg>
);

const lineChangeHalfDuration = 0.36;
const cameraXAt = (system: ScoreSystem, time: number) =>
  interpolate(time + 0.18, system.cameraTimes, system.cameraX, clamp);

const ScoreScene = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const time = frame / fps;
  const activeIndex = systems.findIndex((_, index) => time < (systems[index + 1]?.start ?? Infinity));
  const activeSystem = systems[activeIndex];
  const nextSystem = systems[activeIndex + 1];
  const incomingIndex = nextSystem && nextSystem.start - time <= lineChangeHalfDuration
    ? activeIndex + 1
    : activeIndex > 0 && time - activeSystem.start < lineChangeHalfDuration ? activeIndex : -1;
  let cameraX = cameraXAt(activeSystem, time);
  let cameraY = activeSystem.centerY;
  let cameraScale = 1.28;
  let visibleSystems = [activeSystem];
  if (incomingIndex > 0) {
    const from = systems[incomingIndex - 1];
    const to = systems[incomingIndex];
    const phase = interpolate(time, [to.start - lineChangeHalfDuration, to.start + lineChangeHalfDuration], [0, 1], clamp);
    const progress = phase * phase * (3 - 2 * phase);
    cameraX = mix(cameraXAt(from, time), cameraXAt(to, time), progress);
    cameraY = mix(from.centerY, to.centerY, progress);
    cameraScale -= 0.30 * 4 * progress * (1 - progress);
    visibleSystems = [from, to];
  }

  return (
    <AbsoluteFill style={{backgroundColor: paperTone, overflow: 'hidden'}}>
      <AbsoluteFill style={{perspective: '2500px'}}>
        <div style={{position: 'absolute', left: 960, top: 550, transform: `rotateZ(-17deg) rotateX(45deg) rotateY(7deg) scale(${cameraScale})`, transformStyle: 'preserve-3d'}}>
          <div style={{position: 'absolute', width: score.width, height: score.height, translate: `${-cameraX}px ${-cameraY}px`}}>
            <EngravedScore/>
            <ScoreLights time={time} visibleSystems={visibleSystems}/>
          </div>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{
        pointerEvents: 'none',
        background: 'radial-gradient(ellipse at 51% 49%, transparent 8%, rgba(21,16,23,.09) 41%, rgba(19,14,21,.54) 100%)',
      }}/>
    </AbsoluteFill>
  );
};

export const ScoreGlow = () => (
  <AbsoluteFill>
    <ScoreScene/>
    <div style={{
      position: 'absolute', top: 56, left: 82, pointerEvents: 'none',
      color: '#f6e9d3', fontFamily: '"Segoe Script", "Apple Chancery", cursive', fontSize: 82, lineHeight: 1.12,
      textShadow: '0 2px 14px rgba(16, 10, 17, 0.6)',
    }}>{score.title}</div>
    <Html5Audio src={staticFile('generated/performance.m4a')}/>
  </AbsoluteFill>
);
