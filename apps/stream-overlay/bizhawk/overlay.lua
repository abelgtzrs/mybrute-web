--[[
  Pokémon stream overlay - the BizHawk side.

  What it does: a few times per second it copies some bytes of the game's memory into a small
  text file, live/game.txt, next to this script. The overlay server watches that file and works out what the
  bytes mean. This script only reads memory, so it can't change your game or your save.

  How to use it: in BizHawk open your game, then Tools > Lua Console > Script > Open Script > this file.

  Adding a game later: add an entry to GAMES with its memory addresses, then teach the server to
  decode it (see src/gen3.ts).
]]

local OUTPUT = "live/game.txt"   -- BizHawk runs scripts from the folder they are in
local CHECK_EVERY = 15           -- frames between checks; the game runs at about 60 frames per second
local HEARTBEAT = 120            -- write at least this often, so the server knows we are still here

-- FireRed and LeafGreen (English, versions 1.0 and 1.1) keep all of this at the same addresses.
local FRLG = {
  -- Data that always sits in the same place: name, address, length in bytes.
  fixed = {
    { "partyCount",   0x02024029, 1 },
    { "party",        0x02024284, 600 },  -- 6 Pokémon, 100 bytes each
    { "mapSection",   0x02036E10, 1 },    -- which place name the game shows for this map
    { "battle",       0x03003529, 1 },    -- one bit of this says "a battle is running"
    { "battlerIndex", 0x02023BCE, 2 },    -- which party slot is currently fighting
  },
  -- Data inside the save blocks. The game moves those around, but always keeps a pointer to them.
  -- Name, address of the pointer, offset inside the block, length in bytes.
  pointed = {
    { "trainer",   0x0300500C, 0x000, 0x90 }, -- name, play time and Pokédex
    { "secretKey", 0x0300500C, 0xF20, 4 },    -- the game scrambles your money with this
    { "money",     0x03005008, 0x290, 4 },
    { "badges",    0x03005008, 0xFE4, 2 },
  },
}

local GAMES = { BPRE = FRLG, BPGE = FRLG } -- the four-letter code stored in every GBA cartridge

local function readBytes(address, length)
  return memory.read_bytes_as_array(address, length, "System Bus")
end

local function toHex(bytes)
  local out = {}
  for i = 1, #bytes do out[i] = string.format("%02X", bytes[i]) end
  return table.concat(out)
end

local function readPointer(address)
  local b = readBytes(address, 4)
  return b[1] + b[2] * 0x100 + b[3] * 0x10000 + b[4] * 0x1000000
end

local function gameCode()
  local b = readBytes(0x080000AC, 4)
  local code = ""
  for i = 1, 4 do
    -- anything that isn't a capital letter or digit means this isn't a normal cartridge
    if not string.char(b[i]):match("[%u%d]") then return "UNKNOWN" end
    code = code .. string.char(b[i])
  end
  return code
end

-- One "name hex" line per piece of data. Returns nil while the game is still starting up.
local function snapshot(game)
  local lines = {}
  for _, r in ipairs(game.fixed) do
    lines[#lines + 1] = r[1] .. " " .. toHex(readBytes(r[2], r[3]))
  end
  for _, r in ipairs(game.pointed) do
    local base = readPointer(r[2])
    if base < 0x02000000 or base >= 0x02040000 then return nil end
    lines[#lines + 1] = r[1] .. " " .. toHex(readBytes(base + r[3], r[4]))
  end
  return table.concat(lines, "\n")
end

local function save(code, body)
  local file = io.open(OUTPUT, "w")
  if not file then return false end
  -- The last line lets the server ignore a file it happened to read while we were still writing.
  file:write("overlay 1\ngame ", code, "\n", body, "\nend\n")
  file:close()
  return true
end

local function run()
  if emu.getsystemid() ~= "GBA" then
    console.log("Overlay: only GBA games can be read automatically so far. Use Manual mode in the control panel.")
    return
  end
  local code = gameCode()
  local game = GAMES[code]
  if not game then
    console.log("Overlay: game code " .. code .. " isn't supported yet. Use Manual mode in the control panel.")
    return
  end
  console.log("Overlay: reading " .. code .. ". You can leave this window in the background.")

  local last, framesSinceWrite, warned = nil, 0, false
  while true do
    local body = snapshot(game)
    framesSinceWrite = framesSinceWrite + CHECK_EVERY
    if body and (body ~= last or framesSinceWrite >= HEARTBEAT) then
      if save(code, body) then
        last, framesSinceWrite = body, 0
      elseif not warned then
        console.log("Overlay: couldn't write " .. OUTPUT .. ". Keep this script inside the bizhawk folder.")
        warned = true
      end
    end
    for _ = 1, CHECK_EVERY do emu.frameadvance() end
  end
end

run()
