import {Composition, registerRoot} from 'remotion';
import {ScoreGlow} from './ScoreGlow';
import {score} from './generated';

registerRoot(() => (
  <Composition id="ScoreGlow" component={ScoreGlow} durationInFrames={score.frames}
    fps={score.fps} width={1920} height={1080}/>
));
