/**
 * Simulation clock. Render time and simulation time are separate:
 * pausing stops simulation time, so couriers and flow particles freeze in place.
 */
export class SimulationController {
  time = 0;
  speed = 1;
  playing = true;

  tick(realDtSec: number): number {
    const dt = Math.min(realDtSec, 0.1);
    if (!this.playing) return 0;
    const step = dt * this.speed;
    this.time += step;
    return step;
  }

  setSpeed(speed: number) {
    this.speed = speed;
  }

  setPlaying(playing: boolean) {
    this.playing = playing;
  }
}
