'use strict';
// Translated from RED4ext.SDK include/RED4ext/RED4ext.hpp. MIT, see docs/UPSTREAM-RED4ext-LICENSE.txt.
//
// RED4ext.hpp has no declarations of its own: it includes the headers a plugin usually needs. After
// `#include <RED4ext/RED4ext.hpp>` their declarations, and those of the headers they include in turn, are
// visible in namespace RED4ext. This module is the same list of includes and returns that namespace as an object:
//   const RED4ext = require('.../sdk/RED4ext/RED4ext.js');
//   new RED4ext.CName('Player'); RED4ext.rtti.ERTTIType.Class; RED4ext.Memory.DefaultAllocator; RED4ext.v1.SemVer
// Headers that RED4ext.hpp does not reach (the GpuApi and Rendering headers, most of Scripting/Natives, ...) are
// included as in C++, one by one: require('.../sdk/runtime/namespace.js').include('GpuApi/Buffer') adds their
// declarations to this same object.
const {RED4ext, include} = require('../runtime/namespace.js');

include('Common');
include('Version');

include('CName');
include('CNamePool');
include('CString');
include('Containers/DynArray');
include('GameApplication');
include('GameEngine');
include('GameStates');
include('Handle');
include('HashMap');
include('Hashing/CRC');
include('Hashing/FNV1a');
include('Hashing/Murmur3');
include('Memory/Allocators');
include('Memory/SharedPtr');
include('Memory/UniquePtr');

include('IO/BaseStream');

include('ISerializable');
include('Scripting/IScriptable');

include('RTTISystem');
include('RTTITypes');
include('Scripting/CProperty');
include('Scripting/Functions');
include('Scripting/Stack');
include('Scripting/Utils');

include('Mutex');
include('SharedSpinLock');
include('TweakDB');

include('InstanceType');
include('NativeTypes');

include('Api/ApiVersion');
include('Api/v1/EMainReason');
include('Api/v1/FileVer');
include('Api/v1/GameState');
include('Api/v1/GameStates');
include('Api/v1/Hooking');
include('Api/v1/Logger');
include('Api/v1/PluginHandle');
include('Api/v1/PluginInfo');
include('Api/v1/Runtime');
include('Api/v1/Scripts');
include('Api/v1/Sdk');
include('Api/v1/SemVer');
include('Api/v1/Version');

module.exports = RED4ext;
