'use strict';
// Translated from RED4ext.SDK include/RED4ext/Api/v1/GameStates.hpp (MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt).
// `enum class EGameStateType : uint32_t;` is only forward-declared here; it is defined in GameStates.hpp.
const L = require('../../../runtime/layout.js');
require('./GameState.js');
require('./PluginHandle.js');

class GameStates {
  constructor() {
    /**
     * Add a custom game state. bool (*Add)(PluginHandle aHandle, EGameStateType aType, GameState* aState)
     * @return true if the state is added successfully, false otherwise.
     */
    this.Add = null;
  }
}
L.struct(GameStates, 'v1::GameStates', {fields: {Add: 'bool (*)(PluginHandle aHandle, EGameStateType aType, GameState* aState)'}});

module.exports = {v1: {GameStates}};
