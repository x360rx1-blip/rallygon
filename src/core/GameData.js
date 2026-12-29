// Small accessor layer over car/stage catalogues used by main.js.
import { CARS, getCar as _getCar } from '../cars/carDefinitions.js';
import { STAGES, getStage as _getStage } from '../tracks/stageDefinitions.js';

export function getCar(id) {
  return _getCar(id);
}

export function getStageSafe(id) {
  return _getStage(id);
}

export { CARS, STAGES };
