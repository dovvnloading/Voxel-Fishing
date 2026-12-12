// A Space press belongs either to the game or to the focused native control.
// Retain ownership until keyup: focus and phase can change while reeling,
// especially when the catch receipt appears before the player releases Space.
export function createSpaceInput({getPhase,isModalOpen,isPhotoMode,act,reelStart,reelEnd}) {
  let claimed = false;
  const fighting = () => ['bite','reeling'].includes(getPhase());
  const paused = () => isModalOpen() || isPhotoMode();

  function keydown(event, nativeControl = false) {
    if (claimed && event.repeat) {
      event.preventDefault();
      return;
    }
    // A new physical press can follow a lost keyup (e.g. window blur).
    claimed = false;
    if (paused()) return;
    const activeFight = fighting();
    // During a bite or fight, gameplay wins even when the HUD has focus.
    // Otherwise Space retains its ordinary keyboard button/control behavior.
    if (!activeFight && nativeControl) return;
    event.preventDefault();
    claimed = true;
    if (event.repeat) return;
    if (activeFight) reelStart();
    else act();
  }

  function keyup(event) {
    if (event.code !== 'Space') return;
    // Never also click a focused button on release of a gameplay Space.
    // Also suppress a native press that has run into a newly active bite.
    if (claimed || (!paused() && fighting())) event.preventDefault();
    claimed = false;
    reelEnd();
  }

  function reset() {
    claimed = false;
    reelEnd();
  }

  return {keydown,keyup,reset};
}
