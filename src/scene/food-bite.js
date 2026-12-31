import { getActiveFoods, removeFood } from './food.js';
import { getModel }                   from './seaman-model.js';
import { setEatTarget }               from './swimming.js';
import { triggerBiteOpenness }        from './lip-sync.js';
import { onFed }                      from '../state/seaman-status.js';

const EAT_DISTANCE = 0.6;

let _cooldown = 0;

export function updateFoodBite(dt) {
  if (_cooldown > 0) { _cooldown -= dt; return; }

  const seamanPos = getModel()?.position;
  if (!seamanPos) return;

  const foods = getActiveFoods();
  for (let i = foods.length - 1; i >= 0; i--) {
    const food = foods[i];
    const dx = food.mesh.position.x - seamanPos.x;
    const dy = food.mesh.position.y - seamanPos.y;
    const dz = food.mesh.position.z - seamanPos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist < EAT_DISTANCE) {
      setEatTarget(food.mesh.position);
      triggerBiteOpenness();
      removeFood(i);
      onFed();
      _cooldown = 1.5;
      break;
    }
  }
}
