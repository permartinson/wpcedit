// Waits for the page itself instead of for a fixed time, so that a fast
// computer goes on at once and a busy one gets the time it needs.

// The fades and slides that most people see. They are turned off for the other
// tests, in playwright.config.mjs.
export const withFades = (page) => page.emulateMedia({ reducedMotion: 'no-preference' });

// A fade begins, and a list draws its DMDs, within a frame or two after the
// page has changed. A busy browser shows fewer frames per second.
const stillFrames = 5;

/**
 * Waits until nothing moves in the page, and there are canvases if `selector`
 * is given and their number has stopped growing.
 */
export async function pageIsStill(page, selector = null) {
  await page.waitForFunction(({ selector, stillFrames }) => new Promise((resolve) => {
    let count = -1;
    let frames = 0;
    const look = () => {
      const previous = count;
      count = selector ? document.querySelectorAll(selector).length : 0;
      const still = count === previous && (count > 0 || !selector) && document.getAnimations().length === 0;
      frames = still ? frames + 1 : 0;
      if (frames >= stillFrames) {
        resolve(true);
      } else {
        requestAnimationFrame(look);
      }
    };
    look();
  }), { selector, stillFrames }, { timeout: 30000 });
}
