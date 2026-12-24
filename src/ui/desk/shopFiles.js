/**
 * Which copy of the baked shop this device fetches, and fetching it early.
 *
 * A phone gets a lighter one: its smaller screen does not show the difference, and it is half
 * the download and about a quarter of the graphics memory, which a phone runs out of.
 * scripts/blender/pack_shop.sh makes both.
 */

import envUrl from './shop/shop_env.hdr?url';
import envLite from './shop/shop_env_lite.hdr?url';
import glbUrl from './shop/shop.glb?url';
import glbLite from './shop/shop_lite.glb?url';
import stillUrl from './shop/shop_still.webp?url';
import { hasHardwareGl, read3d } from './render3d.js';

/** @returns {{glbUrl: string, envUrl: string, lite: boolean}} */
export function shopFiles() {
  const link = /** @type {any} */ (window.navigator).connection;
  const lite = !!window.matchMedia?.('(pointer: coarse)').matches || !!link?.saveData || /2g|3g/.test(link?.effectiveType ?? '');
  return lite ? { glbUrl: glbLite, envUrl: envLite, lite } : { glbUrl, envUrl, lite };
}

/**
 * Fetch the shop while the start menu is up, so it is there, or on its way, when the player
 * comes in. Into the browser's own cache only: nothing is decoded or built.
 */
export function fetchShopEarly() {
  const still = new window.Image();
  still.src = stillUrl;
  const choice = read3d();
  if (choice === 'off' || (choice !== 'force' && !hasHardwareGl())) return;
  const quiet = () => {};
  import('../world/stage.js').catch(quiet);
  import('./shopScene.js').catch(quiet);
  import('./bakedShop.js').catch(quiet);
  const files = shopFiles();
  for (const url of [files.glbUrl, files.envUrl]) window.fetch(url).then((r) => r.arrayBuffer()).catch(quiet);
}
