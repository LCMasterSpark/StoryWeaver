import { z } from "zod";
import mineflayer from 'mineflayer';
import { Vec3 } from 'vec3';
import { ToolFactory } from '../tool-factory.js';

const FACES: Record<string, Vec3> = {
  up: new Vec3(0, 1, 0),
  down: new Vec3(0, -1, 0),
  north: new Vec3(0, 0, -1),
  south: new Vec3(0, 0, 1),
  east: new Vec3(1, 0, 0),
  west: new Vec3(-1, 0, 0)
};

export function registerUseTools(factory: ToolFactory, getBot: () => mineflayer.Bot): void {
  factory.registerTool(
    "use-block",
    "Right-click a block face with the currently held item (e.g. use water bucket on lava). For water/lava sources it looks at the fluid and right-clicks air, which is how filling a bucket works.",
    {
      x: z.coerce.number().describe("X coordinate"),
      y: z.coerce.number().describe("Y coordinate"),
      z: z.coerce.number().describe("Z coordinate"),
      face: z.enum(['up', 'down', 'north', 'south', 'east', 'west']).optional().describe("Face of the block to click (default: up)")
    },
    async ({ x, y, z, face = 'up' }: { x: number, y: number, z: number, face?: string }) => {
      const bot = getBot();
      const pos = new Vec3(Math.floor(x), Math.floor(y), Math.floor(z));
      const block = bot.blockAt(pos);
      if (!block || block.name === 'air') {
        return factory.createResponse(`No block found at position (${pos.x}, ${pos.y}, ${pos.z})`);
      }
      const held = bot.heldItem;
      if (!held) {
        return factory.createResponse("Not holding any item");
      }
      try {
        if (block.name.includes('water') || block.name.includes('lava')) {
          // filling a bucket: look at the fluid source and right-click air (use_item packet)
          for (let attempt = 0; attempt < 3; attempt++) {
            await bot.lookAt(pos.offset(0.5, 0.6, 0.5), true);
            await new Promise(r => setTimeout(r, 200));
            bot.activateItem();
            await new Promise(r => setTimeout(r, 600));
            if (bot.heldItem && bot.heldItem.name !== held.name) break;
          }
        } else {
          const vec = FACES[face] ?? FACES.up;
          await bot.lookAt(pos.plus(vec.scaled(0.5)).offset(0.5, 0.5, 0.5), true);
          await (bot as any)._genericPlace(block, vec, {});
          await new Promise(r => setTimeout(r, 400));
        }
        const after = bot.heldItem;
        const props = (block as any).getProperties ? JSON.stringify((block as any).getProperties()) : '?'; const meta = (block as any).metadata; return factory.createResponse(`Used ${held.name} on ${block.name} at (${pos.x}, ${pos.y}, ${pos.z}) face=${face} props=${props} meta=${meta}; held now: ${after ? after.name : 'empty'}`);
      } catch (err) {
        return factory.createResponse(`Failed to use item: ${err}`);
      }
    }
  );
}
