'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/GameState.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
const L = require('../../../runtime/layout.js');

class GameState {
  constructor() {
    /**
     * Called when the state is activated. bool (*OnEnter)(CGameApplication* aApp)
     * The return result does not matter for this event, always return true.
     */
    this.OnEnter = null;
    /**
     * Called when the state is updated. bool (*OnUpdate)(CGameApplication* aApp)
     * Return true when the state is done updating; false keeps the function being called. When called from
     * "Running" the result does not matter.
     */
    this.OnUpdate = null;
    /**
     * Called when the state is done. bool (*OnExit)(CGameApplication* aApp)
     * The return result does not matter for this event, always return true.
     */
    this.OnExit = null;
  }
}
L.struct(GameState, 'v1::GameState', {fields: {
  OnEnter: 'bool (*)(CGameApplication* aApp)',
  OnUpdate: 'bool (*)(CGameApplication* aApp)',
  OnExit: 'bool (*)(CGameApplication* aApp)',
}});

module.exports = {v1: {GameState}};
