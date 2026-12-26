import { CARS as ROOT_CARS, PAINT_SWATCHES } from '../../../src/data/cars.js';

export { PAINT_SWATCHES };

// Re-use the single shared cars roster from root and resolve asset paths from /BillBoardTakeover/
export const CARS = ROOT_CARS.map((car) => ({
  ...car,
  modelUrl: car.modelUrl.replace(/^\.\//, '../'),
}));

export function getCarById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}
