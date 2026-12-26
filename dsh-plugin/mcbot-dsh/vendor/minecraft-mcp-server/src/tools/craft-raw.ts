import prismarineItemPkg from 'prismarine-item';
import { once } from 'node:events';
import type { Bot } from 'mineflayer';

type AnyWin = {
  id: number;
  type: string;
  slots: any[];
  selectedItem: any;
  inventoryStart: number;
  inventoryEnd: number;
  [key: string]: any;
};

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/**
 * Raw-click crafting workaround.
 *
 * mineflayer 4.39's bot.craft waits for `updateSlot:0` (result slot) after every
 * grid click. On 1.20.1/Forge placing an intermediate ingredient does not change
 * the result slot (empty -> empty), so the server never sends set_slot 0 and the
 * click times out after 20s, leaving ingredients half-placed / eaten.
 *
 * Here we send window_click packets ourselves, syncing the window (impossible
 * stateId -> full window_items resync) before each step so stateId/cursor/window
 * state are authoritative, and wait on the resync instead of the updateSlot:0
 * event. Result is shift-clicked into the inventory `count` times.
 */
export async function craftRaw(bot: Bot, recipe: any, count: number, tableBlock: any): Promise<void> {
  const Item = (prismarineItemPkg as any)(bot.registry);
  const st = { stateId: -1 };
  const client = (bot as any)._client;
  const onPacket = (p: any) => {
    if (p && typeof p.stateId === 'number') st.stateId = p.stateId;
  };
  client.on('window_items', onPacket);
  client.on('set_slot', onPacket);

  let win: AnyWin;
  let opened = false;
  try {
    if (tableBlock) {
      const openPromise = once(bot as any, 'windowOpen');
      (bot as any).activateBlock(tableBlock);
      const [openedWin] = (await openPromise) as [AnyWin];
      win = openedWin;
      opened = true;
      if (!String(win.type).startsWith('minecraft:crafting')) {
        throw new Error(`non-crafting window opened: ${win.type}`);
      }
    } else {
      win = (bot as any).inventory as AnyWin;
      if (!String(win.type).startsWith('minecraft:inventory')) {
        throw new Error('unexpected inventory window type');
      }
    }

    const sync = async () => {
      await (bot as any)._syncWindow(win);
      await sleep(30);
    };
    const rawClick = (slot: number, button: number, mode: number) => {
      client.write('window_click', {
        windowId: win.id,
        stateId: st.stateId,
        slot,
        mouseButton: button,
        mode,
        changedSlots: [],
        cursorItem: Item.toNotch(win.selectedItem ?? null)
      });
    };
    const click = async (slot: number, button: number, mode: number) => {
      rawClick(slot, button, mode);
      await sleep(120);
      await sync();
    };

    const w = tableBlock ? 3 : 2;
    const h = w;
    const cells: Array<{ slot: number; id: number; metadata: number | undefined }> = [];
    if (Array.isArray(recipe?.inShape)) {
      recipe.inShape.forEach((row: any[], y: number) => {
        if (!Array.isArray(row)) return;
        row.forEach((ing: any, x: number) => {
          if (!ing || ing.id == null || ing.id === -1) return;
          cells.push({ slot: 1 + x + w * y, id: ing.id, metadata: ing.metadata ?? undefined });
        });
      });
    } else if (Array.isArray(recipe?.ingredients)) {
      recipe.ingredients.forEach((ing: any, i: number) => {
        if (!ing || ing.id == null || ing.id === -1) return;
        cells.push({ slot: 1 + i, id: ing.id, metadata: ing.metadata ?? undefined });
      });
    }
    if (cells.length === 0) throw new Error('recipe has no ingredients');

    await sync();
    for (const cell of cells) {
      if (win.slots[cell.slot]) continue; // already in place
      if (win.selectedItem) throw new Error('cursor not empty before placing ingredient');
      let sourceIdx = -1;
      for (let i = win.inventoryStart; i < win.inventoryEnd; i++) {
        const it = win.slots[i];
        if (it && it.type === cell.id && (cell.metadata == null || it.metadata === cell.metadata) && it.count > 0) {
          sourceIdx = i;
          break;
        }
      }
      if (sourceIdx < 0) throw new Error('missing ingredient');
      await click(sourceIdx, 0, 0); // pick up the whole stack
      if (!win.selectedItem) throw new Error('pickup click was not applied');
      await click(cell.slot, 1, 0); // right click places exactly one
      if (!win.slots[cell.slot]) {
        // stateId race: one retry after fresh sync
        await click(cell.slot, 1, 0);
      }
      if (!win.slots[cell.slot]) throw new Error('failed to place ingredient in crafting grid');
      if (win.selectedItem) await click(sourceIdx, 0, 0); // put rest of the stack back
      if (win.selectedItem) throw new Error('cursor not empty after returning stack');
    }

    let crafted = 0;
    for (let i = 0; i < count; i++) {
      await sync();
      if (!win.slots[0]) throw new Error(`craft result slot empty (crafted ${crafted}/${count})`);
      await click(0, 0, 1); // shift-click result -> inventory
      crafted += 1;
    }
    if (crafted !== count) throw new Error(`only crafted ${crafted}/${count}`);

    // clear any leftover grid items
    await sync();
    for (let s = 1; s <= w * h; s++) {
      if (win.slots[s]) await click(s, 0, 1);
    }
    await sync();
  } finally {
    client.removeListener('window_items', onPacket);
    client.removeListener('set_slot', onPacket);
    try {
      if (opened) (bot as any).closeWindow(win!);
    } catch {
      // window may already be closed
    }
  }
}
